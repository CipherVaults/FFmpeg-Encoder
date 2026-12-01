'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { WorkspaceCapacity } = require('./workspace-capacity.cjs');

const GIB = 1024n ** 3n;
const MIB = 1024n ** 2n;
const WORKSPACE_STORAGE_INTERVAL_MS = 200;

function failure(code, message, cause) { return Object.assign(new Error(message, { cause }), { code }); }

// Mixed work keeps the existing Remux 25 GiB floor, plus 2 GiB for Encode
// growth and abort settlement. This margin is fallible live protection. The
// ordinary encoder's VBR output is deliberately not represented by a hard cap.
class WorkspaceStorageMonitor {
  #capacity;
  #io;
  #growthMargin;
  #interval;
  #active = new Map();
  #reservation;
  #timer;
  #queuedWatch = false;
  #closed = false;
  #tail = Promise.resolve();

  constructor({ io = fs, growthMarginBytes = 2n * GIB, floorBytes = 25n * GIB, intervalMs = WORKSPACE_STORAGE_INTERVAL_MS } = {}) {
    this.#io = io;
    this.#capacity = new WorkspaceCapacity({ io, floorBytes });
    this.#growthMargin = growthMarginBytes;
    this.#interval = intervalMs;
  }

  #serial(work) {
    const result = this.#tail.then(work);
    this.#tail = result.catch(() => {});
    return result;
  }

  async #written(writer) {
    let bytes = 0n;
    for (const stage of writer.stages.values()) {
      let current;
      try { current = await this.#io.lstat(stage.file, { bigint: true }); }
      catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      if (!current.isFile() || current.isSymbolicLink() || current.dev === 0n || current.ino === 0n
          || stage.identity && (current.dev !== stage.identity.dev || current.ino !== stage.identity.ino || current.birthtimeNs !== stage.identity.birthtimeNs)) {
        throw failure('WORKSPACE_STORAGE_CHANGED', 'An owned Remux stage changed while measuring shared volume capacity.');
      }
      stage.identity ||= current;
      bytes += current.size;
    }
    return bytes;
  }

  async #claims(writer) {
    const output = await this.#io.realpath(writer.outputDirectory);
    const auxiliary = await this.#io.realpath(writer.auxiliaryDirectory);
    if ((process.platform === 'win32' ? output.toLowerCase() !== writer.outputDirectory.toLowerCase() : output !== writer.outputDirectory))
      throw failure('WORKSPACE_STORAGE_CHANGED', 'The prepared output directory has changed.');
    if (writer.operation === 'encode') return [
      { directory: output, bytes: this.#growthMargin },
      { directory: auxiliary, bytes: BigInt(writer.evidenceReserveBytes) + 64n * MIB },
    ];
    // One bounded muxer output, optional restored AAC stage and native
    // publication copy. The existing per-job stage/evidence checks still run.
    const { outputReserveBytes, evidenceReserveBytes, maxOutputBytes, restoration } = writer.remux;
    if (![outputReserveBytes, evidenceReserveBytes, maxOutputBytes].every(value => Number.isSafeInteger(value) && value > 0)
        || outputReserveBytes < maxOutputBytes) throw failure('WORKSPACE_STORAGE_INVALID', 'Current Remux storage bounds were unavailable.');
    return [
      { directory: output, bytes: BigInt(outputReserveBytes) + BigInt(maxOutputBytes) * (restoration ? 2n : 1n), usedBytes: () => this.#written(writer) },
      { directory: auxiliary, bytes: BigInt(evidenceReserveBytes) },
    ];
  }

  async #verify() {
    if (!this.#reservation) return;
    try { await this.#capacity.verify(this.#reservation); }
    catch (cause) {
      const error = failure('WORKSPACE_STORAGE_PRESSURE', 'Shared storage no longer had enough room to continue both operations safely.', cause);
      for (const writer of this.#active.values()) {
        writer.error ||= error;
        writer.controller.abort(error);
      }
      throw error;
    }
  }

  #startWatch() {
    this.#timer = setInterval(() => {
      if (this.#queuedWatch) return;
      this.#queuedWatch = true;
      void this.#serial(() => this.#verify()).catch(() => {}).finally(() => { this.#queuedWatch = false; });
    }, this.#interval);
    this.#timer.unref();
  }

  enter({ operation, outputDirectory, auxiliaryDirectory, remux, signal, evidenceReserveBytes = 0 }) {
    return this.#serial(async () => {
      if (!['encode', 'remux'].includes(operation) || !path.isAbsolute(outputDirectory) || !path.isAbsolute(auxiliaryDirectory)
          || (operation === 'remux') !== Boolean(remux) || this.#active.has(operation)
          || !Number.isSafeInteger(evidenceReserveBytes) || evidenceReserveBytes < 0) {
        throw failure('WORKSPACE_STORAGE_INVALID', 'One current writer per workspace is required.');
      }
      if (this.#closed || signal.aborted) throw failure('CANCELLED', 'The operation ended before shared storage admission.');
      const writer = { operation, outputDirectory, auxiliaryDirectory, remux, evidenceReserveBytes, controller: new AbortController(), stages: new Map(), error: null };
      const peer = this.#active.get(operation === 'encode' ? 'remux' : 'encode');
      if (peer) {
        if (peer.error) throw peer.error;
        // A refusal to join leaves the previously admitted writer alone.
        const claims = [...await this.#claims(peer), ...await this.#claims(writer)];
        const reservation = await this.#capacity.reserve(claims);
        if (this.#closed || signal.aborted) {
          await this.#capacity.release(reservation);
          throw failure('CANCELLED', 'The operation ended during shared storage admission.');
        }
        this.#reservation = reservation;
        this.#startWatch();
      }
      this.#active.set(operation, writer);
      const monitor = this;
      return {
        signal: writer.controller.signal,
        get failure() { return writer.error; },
        onStage(stage) {
          return monitor.#serial(async () => {
            if (writer.error) throw writer.error;
            if (path.dirname(stage.directory) !== writer.outputDirectory || path.dirname(stage.file) !== stage.directory)
              throw failure('WORKSPACE_STORAGE_CHANGED', 'The stage is outside the prepared output directory.');
            if (writer.remux) writer.stages.set(stage.file, { file: stage.file });
            await monitor.#verify();
          });
        },
        beforePublish() {
          return monitor.#serial(async () => { if (writer.error) throw writer.error; await monitor.#verify(); });
        },
        close() { return monitor.#serial(() => monitor.#release(writer)); },
      };
    });
  }

  async #release(writer) {
    if (this.#active.get(writer.operation) !== writer) return;
    if (this.#reservation) {
      clearInterval(this.#timer);
      await this.#capacity.release(this.#reservation);
      this.#reservation = null;
    }
    this.#active.delete(writer.operation);
  }

  closeAdmission() { this.#closed = true; this.#capacity.closeAdmission(); }

  close() {
    this.closeAdmission();
    return this.#serial(async () => {
      if (this.#active.size) throw failure('WORKSPACE_STORAGE_UNSETTLED', 'One or more workspace writers have not settled.');
      await this.#capacity.close();
    });
  }
}

module.exports = { WorkspaceStorageMonitor };
