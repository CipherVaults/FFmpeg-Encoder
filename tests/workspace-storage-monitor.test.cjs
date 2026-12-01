'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { WorkspaceStorageMonitor } = require('../src/workspace-storage-monitor.cjs');

const GIB = 1024n ** 3n;

function setup({ separate = false, free = 40n * GIB, intervalMs = 60000 } = {}) {
  const output = kind => path.join(path.parse(__filename).root, 'fixture', kind);
  const dirs = { encode: output('encode'), remux: output('remux'), auxiliary: output('evidence') };
  const stage = { directory: path.join(dirs.remux, '.ffmpeg-encoder-test') };
  stage.file = path.join(stage.directory, 'encoded.mkv');
  const directory = (dev, ino) => ({ dev, ino, birthtimeNs: 1n, isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false });
  const stats = new Map([[dirs.encode, directory(1n, 1n)], [dirs.remux, directory(separate ? 2n : 1n, 2n)], [dirs.auxiliary, directory(1n, 3n)]]);
  const freeByVolume = new Map([[1n, free], [2n, 40n * GIB]]);
  const io = {
    async realpath(file) { return file; },
    async lstat(file) {
      if (stats.has(file)) return stats.get(file);
      throw Object.assign(new Error('absent test path'), { code: 'ENOENT' });
    },
    async statfs(file) { return { bavail: freeByVolume.get(stats.get(file).dev), bsize: 1n }; },
  };
  const monitor = new WorkspaceStorageMonitor({ io, intervalMs });
  function enter(operation) {
    return monitor.enter({ operation, outputDirectory: dirs[operation], auxiliaryDirectory: dirs.auxiliary,
      remux: operation !== 'remux' ? null : { outputReserveBytes: Number(6n * GIB), maxOutputBytes: Number(4n * GIB),
        evidenceReserveBytes: Number(GIB), restoration: false }, signal: new AbortController().signal });
  }
  return { monitor, dirs, enter, stage, freeByVolume,
    setStage(size, ino = 4n) { stats.set(stage.file, { ...directory(stats.get(dirs.remux).dev, ino), size, isFile: () => true, isDirectory: () => false }); } };
}

for (const [first, second] of [['encode', 'remux'], ['remux', 'encode']]) {
  test(`shared volume admits ${second} while ${first} holds its writer`, async () => {
    const { monitor, enter } = setup();
    const firstGuard = await enter(first);
    const secondGuard = await enter(second);
    await firstGuard.beforePublish();
    await secondGuard.beforePublish();
    assert.equal(firstGuard.signal.aborted, false);
    assert.equal(secondGuard.signal.aborted, false);
    await secondGuard.close();
    await firstGuard.beforePublish();
    await firstGuard.close();
    await monitor.close();
  });
}

test('failed mixed admission does not abort a previously admitted solitary job', async () => {
  const { monitor, enter } = setup({ free: 37n * GIB });
  const encode = await enter('encode');
  await assert.rejects(enter('remux'), { code: 'WORKSPACE_STORAGE_ADMISSION' });
  assert.equal(encode.signal.aborted, false);
  await encode.beforePublish();
  await encode.close();
  await monitor.close();
});

test('Remux receives credit only for its measured stage and pressure forbids both publications', async () => {
  const { monitor, enter, stage, freeByVolume, setStage } = setup();
  const encode = await enter('encode');
  const remux = await enter('remux');
  await remux.onStage(stage);
  setStage(3n * GIB);
  freeByVolume.set(1n, 37n * GIB);
  await remux.beforePublish();
  freeByVolume.set(1n, 35n * GIB);
  await assert.rejects(encode.beforePublish(), { code: 'WORKSPACE_STORAGE_PRESSURE' });
  assert.equal(encode.signal.aborted, true);
  assert.equal(remux.signal.aborted, true);
  await encode.close();
  await assert.rejects(remux.beforePublish(), { code: 'WORKSPACE_STORAGE_PRESSURE' });
  await remux.close();
  await monitor.close();
});

test('live pressure is polled without a publication event and checks each volume separately', async () => {
  const { monitor, enter, freeByVolume } = setup({ separate: true, free: 30n * GIB, intervalMs: 5 });
  const remux = await enter('remux');
  const encode = await enter('encode');
  const timer = setTimeout(() => {}, 1000);
  try {
    const pressure = new Promise(resolve => encode.signal.addEventListener('abort', resolve, { once: true }));
    freeByVolume.set(2n, 34n * GIB);
    await pressure;
    assert.equal(remux.failure.code, 'WORKSPACE_STORAGE_PRESSURE');
    assert.equal(encode.failure, remux.failure);
  } finally {
    clearTimeout(timer);
    await encode.close();
    await remux.close();
    await monitor.close();
  }
});

test('stage substitution with matching path trips the shared guard', async () => {
  const { monitor, enter, stage, setStage } = setup();
  const encode = await enter('encode');
  const remux = await enter('remux');
  setStage(GIB);
  await remux.onStage(stage);
  setStage(GIB, 42n);
  await assert.rejects(remux.beforePublish(), { code: 'WORKSPACE_STORAGE_PRESSURE' });
  assert.equal(encode.signal.aborted, true);
  await encode.close();
  await remux.close();
  await monitor.close();
});
