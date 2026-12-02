'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { ToolError } = require('./process-runner.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');
const { sameIdentity } = require('./source-identity.cjs');
const { LIMITS } = require('./operation-storage.cjs');
const { MAX_SOURCE_BYTES, MAX_DURATION_MS } = require('./remux-obs-mp4-clock.cjs');

const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MTIME_KEYS = ['dev', 'ino', 'birthtimeNs'];
const owners = new WeakSet();

function sameDirectoryObject(a, b) {
  return Boolean(a?.dev && a.ino && b?.dev && b.ino && MTIME_KEYS.every(key => a[key] === b[key]));
}

function need(ok, code, message) {
  if (!ok) throw new ToolError(code, message);
}

function sizeOrDuration(identity, probe) {
  const durationText = probe?.format?.duration;
  const sizeText = identity?.size;
  if (typeof durationText !== 'string' || typeof sizeText !== 'string' || sizeText !== probe.format.size
      || !/^[1-9]\d{0,15}$/.test(sizeText)) return null;
  const duration = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(durationText);
  if (!duration) return null;
  const size = BigInt(sizeText);
  const us = BigInt(duration[1]) * 1_000_000n + BigInt((duration[2] || '').padEnd(6, '0'));
  if (size > SAFE - 20n || us === 0n || us % 1_000n !== 0n) return null;
  return { bytes: size, durationMs: us / 1_000n };
}

function budgetForSource(identity, probe) {
  const facts = sizeOrDuration(identity, probe);
  if (!facts || (facts.bytes <= BigInt(MAX_SOURCE_BYTES) && facts.durationMs <= BigInt(MAX_DURATION_MS))) return null;
  const { bytes, durationMs } = facts;
  // Exact PTS stay inside the held segment. The fixed DTS schedule and
  // nonnegative signed-32-bit MP4 composition window limit video count.
  // AAC runs at exactly 46.875 access units/s, with 2,112 leading samples.
  const video = (durationMs * 500_000n + 0x7fff_ffffn) / 8_333_333n + 1n;
  const audio = (durationMs * 48n + 2_112n + 1_023n) / 1_024n;
  const records = video + audio;
  if (durationMs * 1_500_000n > SAFE || records > 0xffff_ffffn || records * 8_333_333n > SAFE) return null;
  // Charge every native row as well as the complete source-byte read.
  // Both read and callback work remain cancellable while these bounds run.
  const clusterRecords = records * 16n + 8192n;
  const indexBytes = (records + video) * 24n + clusterRecords * 8n;
  const timeout = 300_000n + records * 2n + (bytes + 8_388n - 1n) / 8_388n;
  if (timeout > SAFE - BigInt(Date.now())) return null;
  return Object.freeze({ maxSourceBytes: Number(bytes), maxDurationMs: Number(durationMs), maxRecords: Number(records),
    maxIndexBytes: Number(indexBytes), maxCueRecords: Number(video), maxClusterRecords: Number(clusterRecords), maxNodes: 32768, timeoutMs: Number(timeout) });
}

function createObsLongPreparation(stateDir) {
  let root = null;
  const ticketsByFile = new Map();
  const live = new WeakSet();
  let rootIdentity = null;
  let reservedBytes = 0n;
  let revision = 0;
  let operations = Promise.resolve();
  let cleanup = Promise.resolve();
  let cleanupFailure = null;

  function requireOwnedIndex(ok) {
    need(ok, 'REMUX_OBS_MP4_PREPARATION_SPACE',
      'A preparation index changed or was left by a previous run. Its contents were kept.');
  }

  function serialize(operation) {
    const next = operations.then(operation);
    operations = next.catch(() => {});
    return next;
  }

  async function checkedDirectory(file) {
    await assertOrdinaryPath(file, 'directory');
    const stat = await fs.lstat(file, { bigint: true });
    requireOwnedIndex(stat.isDirectory() && !stat.isSymbolicLink() && stat.dev !== 0n && stat.ino !== 0n);
    return stat;
  }

  async function removeIndex(ticket) {
    if (ticket.directory) {
      const directory = await checkedDirectory(ticket.directory);
      requireOwnedIndex(sameDirectoryObject(directory, ticket.identityOfDirectory)
        && sameDirectoryObject(await checkedDirectory(root), rootIdentity));
      const entries = await fs.readdir(ticket.directory, { withFileTypes: true });
      requireOwnedIndex(entries.length === ticket.indexIdentities.size);
      for (const entry of entries) {
        const file = path.join(ticket.directory, entry.name);
        const stat = await fs.lstat(file, { bigint: true });
        requireOwnedIndex(entry.isFile() && !entry.isSymbolicLink() && stat.isFile()
          && stat.nlink === 1n && sameDirectoryObject(stat, ticket.indexIdentities.get(file)));
      }
      for (const entry of entries) {
        const file = path.join(ticket.directory, entry.name);
        const stat = await fs.lstat(file, { bigint: true });
        requireOwnedIndex(sameDirectoryObject(directory, await checkedDirectory(ticket.directory))
          && stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1n
          && sameDirectoryObject(stat, ticket.indexIdentities.get(file)));
        await fs.unlink(file);
      }
      requireOwnedIndex(sameDirectoryObject(directory, await checkedDirectory(ticket.directory)));
      await fs.rmdir(ticket.directory);
    }
    reservedBytes -= ticket.reservation;
    if (rootIdentity && !reservedBytes && !ticketsByFile.size) {
      requireOwnedIndex(sameDirectoryObject(await checkedDirectory(root), rootIdentity));
      await fs.rmdir(root);
      rootIdentity = null;
      root = null;
    }
  }

  function discardTicket(ticket) {
    if (!live.delete(ticket)) return;
    ticketsByFile.delete(ticket.identity.canonicalPath);
    cleanup = cleanup.then(async () => {
      await ticket.work.catch(() => {});
      try { await serialize(() => removeIndex(ticket)); }
      catch (error) { cleanupFailure ??= error; }
    });
  }

  function invalidate() {
    revision++;
    for (const ticket of ticketsByFile.values()) discardTicket(ticket);
  }

  async function drain() {
    await cleanup;
    if (cleanupFailure) throw cleanupFailure;
  }

  async function prepare({ file, identity, probe, signal }) {
    const observedRevision = revision;
    await drain();
    signal?.throwIfAborted();
    need(revision === observedRevision, 'STALE_PLAN', 'The recording preparation changed.');
    const budget = budgetForSource(identity, probe);
    need(budget && identity.canonicalPath === file, 'REMUX_OBS_MP4_LIMIT',
      'This recording is outside the size and duration range currently verified for an MP4 stream copy.');
    need(!ticketsByFile.has(file), 'STALE_PLAN', 'A current preparation already owns this recording.');
    const ticket = { identity, directory: null, identityOfDirectory: null, indexIdentities: new Map(), reservation: 0n, work: null };
    ticketsByFile.set(file, ticket);
    live.add(ticket);

    ticket.work = (async () => {
      await serialize(async () => {
        signal?.throwIfAborted();
        need(live.has(ticket), 'STALE_PLAN', 'The recording preparation changed.');
        await checkedDirectory(stateDir);
        const space = await fs.statfs(stateDir, { bigint: true });
        const retained = BigInt(budget.maxIndexBytes);
        need(space.bavail * space.bsize >= BigInt(LIMITS.minFreeBytes) + reservedBytes + retained,
          'REMUX_OBS_MP4_PREPARATION_SPACE', 'There is too little space to verify this long OBS recording.');
        if (!rootIdentity) {
          // A restarted service has no cleanup authority over earlier session
          // directories. Their physical usage is reflected in statfs already.
          root = await fs.mkdtemp(path.join(stateDir, 'obs-long-preparation-'));
          rootIdentity = await checkedDirectory(root);
        } else requireOwnedIndex(sameDirectoryObject(await checkedDirectory(root), rootIdentity));
        ticket.directory = await fs.mkdtemp(path.join(root, 'source-'));
        ticket.identityOfDirectory = await checkedDirectory(ticket.directory);
        ticket.reservation = retained;
        reservedBytes += retained;
      });
      const { buildSourceProof } = require('./remux-obs-paged-source.cjs');
      const proof = await buildSourceProof({ file, identity, probe, budget, directory: ticket.directory, signal,
        onIndexCreated(indexFile, stat) {
          requireOwnedIndex(stat.isFile() && stat.nlink === 1n && stat.dev !== 0n && stat.ino !== 0n);
          ticket.indexIdentities.set(indexFile, stat);
        },
      });
      signal?.throwIfAborted();
      need(live.has(ticket), 'STALE_PLAN', 'The recording preparation changed.');
      return { proof, budget, ticket };
    })();

    try { return await ticket.work; }
    catch (error) {
      discardTicket(ticket);
      await drain();
      if (signal?.aborted || error instanceof ToolError) throw error;
      throw new ToolError('REMUX_OBS_MP4_UNQUALIFIED', 'The complete native clock could not be verified for this recording.', { cause: error });
    }
  }

  const owner = Object.freeze({ allows: (identity, probe) => Boolean(budgetForSource(identity, probe)),
    prepare, invalidate, drain, current: ticket => live.has(ticket),
    discard(identity) {
      const ticket = ticketsByFile.get(identity?.canonicalPath);
      if (ticket && sameIdentity(identity, ticket.identity)) discardTicket(ticket);
    },
  });
  owners.add(owner);
  return owner;
}

function isObsLongPreparation(value) { return owners.has(value); }

module.exports = { createObsLongPreparation, isObsLongPreparation, budgetForSource };
