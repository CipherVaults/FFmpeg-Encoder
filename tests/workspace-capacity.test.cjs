'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { WorkspaceCapacity } = require('../src/workspace-capacity.cjs');

function fixture() {
  const encode = path.resolve(__dirname, '../fake-encode');
  const remux = path.resolve(__dirname, '../fake-remux');
  const evidence = path.resolve(__dirname, '../fake-evidence');
  const entries = new Map([[encode, { dev: 1n, ino: 1n }], [remux, { dev: 1n, ino: 2n }], [evidence, { dev: 2n, ino: 3n }]]);
  const available = new Map([[1n, 100n], [2n, 100n]]);
  const io = {
    async lstat(file) {
      return { ...entries.get(file), birthtimeNs: 1n, isDirectory: () => true, isSymbolicLink: () => false };
    },
    async realpath(file) { return file; },
    async statfs(file) { return { bavail: available.get(entries.get(file).dev), bsize: 1n }; },
  };
  return { capacity: new WorkspaceCapacity({ io, floorBytes: 25n }), io, entries, available, encode, remux, evidence };
}

test('same-volume claims serialize before reserving and cannot separately spend the floor', async () => {
  const { capacity, encode, remux } = fixture();
  const [first, second] = await Promise.allSettled([
    capacity.reserve([{ directory: encode, bytes: 50n }]),
    capacity.reserve([{ directory: remux, bytes: 30n }]),
  ]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'rejected');
  assert.equal(second.reason.code, 'WORKSPACE_STORAGE_ADMISSION');
  await capacity.release(first.value);
  await capacity.release(await capacity.reserve([{ directory: remux, bytes: 30n }]));
  await capacity.close();
});

test('claims on distinct observed volumes leave each volume its own floor', async () => {
  const { capacity, encode, evidence } = fixture();
  const a = await capacity.reserve([{ directory: encode, bytes: 70n }]);
  const b = await capacity.reserve([{ directory: evidence, bytes: 70n }]);
  await capacity.verify(a);
  await assert.rejects(capacity.verify({}), { code: 'WORKSPACE_STORAGE_INVALID' });
  await assert.rejects(capacity.close(), { code: 'WORKSPACE_STORAGE_UNSETTLED' });
  await assert.rejects(capacity.reserve([{ directory: encode, bytes: 1n }]), { code: 'SHUTTING_DOWN' });
  await capacity.release(a);
  await capacity.release(b);
  await capacity.close();
});

test('failed cross-volume reserve leaves no partial charge and rechecks swapped roots', async () => {
  const { capacity, encode, evidence, entries } = fixture();
  await assert.rejects(capacity.reserve([{ directory: encode, bytes: 60n }, { directory: evidence, bytes: 90n }]),
    { code: 'WORKSPACE_STORAGE_ADMISSION' });
  const a = await capacity.reserve([{ directory: encode, bytes: 75n }]);
  entries.set(encode, { dev: 1n, ino: 42n });
  await assert.rejects(capacity.verify(a), { code: 'WORKSPACE_STORAGE_CHANGED' });
  await capacity.release(a);
  await capacity.close();
});

test('fresh low free space blocks verification before further admission', async () => {
  const { capacity, encode, remux, available } = fixture();
  const a = await capacity.reserve([{ directory: encode, bytes: 50n }]);
  available.set(1n, 70n);
  await assert.rejects(capacity.verify(a), { code: 'WORKSPACE_STORAGE_ADMISSION' });
  await assert.rejects(capacity.reserve([{ directory: remux, bytes: 1n }]), { code: 'WORKSPACE_STORAGE_ADMISSION' });
  await capacity.release(a);
  await capacity.close();
});

test('closing while a filesystem observation is pending creates no late lease', async () => {
  const { capacity, encode, io } = fixture();
  const stat = io.statfs;
  io.statfs = async file => {
    capacity.closeAdmission();
    return stat(file);
  };
  await assert.rejects(capacity.reserve([{ directory: encode, bytes: 10n }]), { code: 'SHUTTING_DOWN' });
  await capacity.close();
});

