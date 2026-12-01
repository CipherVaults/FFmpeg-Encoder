'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const GIB = 1024n ** 3n;
const MAX_BYTES = 64n * 1024n * GIB;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function volumeClaim(request) {
  if (!request || ![Object.prototype, null].includes(Object.getPrototypeOf(request))
      || Reflect.ownKeys(request).some(key => !['directory', 'bytes', 'usedBytes'].includes(key))) {
    fail('WORKSPACE_STORAGE_INVALID', 'Storage requires a bounded main-owned folder claim.');
  }
  const directory = Object.getOwnPropertyDescriptor(request, 'directory')?.value;
  const bytes = Object.getOwnPropertyDescriptor(request, 'bytes')?.value;
  const usedBytes = Object.getOwnPropertyDescriptor(request, 'usedBytes')?.value;
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || path.resolve(directory) !== directory
      || typeof bytes !== 'bigint' || bytes < 1n || bytes > MAX_BYTES
      || (Object.hasOwn(request, 'usedBytes') && typeof usedBytes !== 'function')) {
    fail('WORKSPACE_STORAGE_INVALID', 'Storage requires a canonical folder and a bounded byte count.');
  }
  return { directory, bytes, usedBytes };
}

function samePath(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function sameDirectory(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.birthtimeNs === b.birthtimeNs;
}

class WorkspaceCapacity {
  #io;
  #floor;
  #tail = Promise.resolve();
  #leases = new Map();
  #admissionClosed = false;

  constructor({ io = fs, floorBytes = 25n * GIB } = {}) {
    if (typeof floorBytes !== 'bigint' || floorBytes < 0n || floorBytes > MAX_BYTES) {
      throw new TypeError('A bounded filesystem floor is required.');
    }
    this.#io = io;
    this.#floor = floorBytes;
  }

  #serial(work) {
    const pending = this.#tail.then(work);
    this.#tail = pending.catch(() => {});
    return pending;
  }

  async #inspect(root) {
    try {
      const { directory } = root;
      const before = await this.#io.lstat(directory, { bigint: true });
      if (!before.isDirectory() || before.isSymbolicLink() || typeof before.dev !== 'bigint' || before.dev === 0n
          || typeof before.ino !== 'bigint' || before.ino === 0n
          || typeof before.birthtimeNs !== 'bigint'
          || !samePath(await this.#io.realpath(directory), directory)
          || root.identity && !sameDirectory(before, root.identity)) {
        fail('WORKSPACE_STORAGE_CHANGED', 'A reserved storage directory has changed identity.');
      }
      const used = root.usedBytes ? await root.usedBytes() : 0n;
      if (typeof used !== 'bigint' || used < 0n || used > root.bytes) {
        fail('WORKSPACE_STORAGE_INVALID', 'Reserved storage growth could not be accounted for.');
      }
      const free = await this.#io.statfs(directory, { bigint: true });
      const after = await this.#io.lstat(directory, { bigint: true });
      if (!sameDirectory(before, after) || !after.isDirectory() || after.isSymbolicLink()) {
        fail('WORKSPACE_STORAGE_CHANGED', 'A reserved storage directory changed during observation.');
      }
      if (typeof free.bavail !== 'bigint' || typeof free.bsize !== 'bigint' || free.bavail < 0n || free.bsize <= 0n) {
        fail('WORKSPACE_STORAGE_UNAVAILABLE', 'Available filesystem capacity could not be observed.');
      }
      return { ...root, identity: root.identity || {
        dev: before.dev, ino: before.ino, birthtimeNs: before.birthtimeNs,
      }, freeBytes: free.bavail * free.bsize, remainingBytes: root.bytes - used };
    } catch (error) {
      if (String(error.code).startsWith('WORKSPACE_STORAGE_')) throw error;
      throw Object.assign(new Error('The reserved storage directory could not be observed.', { cause: error }),
        { code: 'WORKSPACE_STORAGE_UNAVAILABLE' });
    }
  }

  async #check(additions = []) {
    const volumes = new Map();
    const roots = [...Array.from(this.#leases.values()).flat(), ...additions];
    const observed = [];
    for (const root of roots) {
      const current = await this.#inspect(root);
      const key = current.identity.dev;
      const existing = volumes.get(key);
      const bytes = (existing?.bytes || 0n) + current.remainingBytes;
      const freeBytes = existing && existing.freeBytes < current.freeBytes ? existing.freeBytes : current.freeBytes;
      volumes.set(key, { bytes, freeBytes });
      observed.push(current);
    }
    for (const { bytes, freeBytes } of volumes.values()) {
      if (bytes + this.#floor > freeBytes) {
        fail('WORKSPACE_STORAGE_ADMISSION', 'The volume cannot cover the active workspace reservations and its free-space floor.');
      }
    }
    return observed.slice(roots.length - additions.length);
  }

  reserve(requests) {
    if (!Array.isArray(requests) || requests.length < 1 || requests.length > 4) {
      return Promise.reject(Object.assign(new Error('Storage requires one to four main-owned folder claims.'),
        { code: 'WORKSPACE_STORAGE_INVALID' }));
    }
    let additions;
    try { additions = Array.from(requests, volumeClaim); }
    catch (error) { return Promise.reject(error); }
    return this.#serial(async () => {
      if (this.#admissionClosed) fail('SHUTTING_DOWN', 'Storage admission is closed.');
      const observed = await this.#check(additions);
      if (this.#admissionClosed) fail('SHUTTING_DOWN', 'Storage admission closed during observation.');
      const token = Object.freeze({});
      this.#leases.set(token, observed.map(({ directory, bytes, identity, usedBytes }) => ({ directory, bytes, identity, usedBytes })));
      return token;
    });
  }

  verify(token) {
    return this.#serial(async () => {
      if (!this.#leases.has(token)) fail('WORKSPACE_STORAGE_INVALID', 'A current workspace storage reservation is required.');
      await this.#check();
    });
  }

  release(token) {
    return this.#serial(() => this.#leases.delete(token));
  }

  closeAdmission() { this.#admissionClosed = true; }

  close() {
    this.closeAdmission();
    return this.#serial(() => {
      if (this.#leases.size) {
        fail('WORKSPACE_STORAGE_UNSETTLED', 'Workspace storage still belongs to unsettled operations.');
      }
    });
  }
}

module.exports = { WorkspaceCapacity };

