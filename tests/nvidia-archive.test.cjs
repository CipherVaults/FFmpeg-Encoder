'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bindArchiveDevice, readDevice } = require('../src/nvidia-archive.cjs');

const uuid = 'GPU-12345678-abcd-1234-abcd-123456789abc';
const current = uuid + ', 600.11, NVIDIA GeForce RTX 5060, 12.0';
const ada = uuid + ', 600.11, NVIDIA GeForce RTX 4060 Laptop GPU, 8.9';
const checks = async () => ({
  profiles: [{ id: 'av1-nvidia', available: true }],
  recipes: [{ id: 'archive-quality-av1-v1', available: true, supportedBitDepths: [8] },
    { id: 'archive-quality-h264-v1', available: false, supportedBitDepths: [], reason: 'trial failed' }],
});

test('only a single matching RTX identity can supplement successful per-codec trials', async () => {
  for (const [query, family] of [[current, 'Blackwell'], [ada, 'Ada']]) {
    const guard = bindArchiveDevice(checks, async () => query);
    const results = await guard.capabilities({});
    assert.equal(results.recipes[0].device.family, family);
    assert.deepEqual(results.recipes[0].supportedBitDepths, [8]);
    assert.equal(results.recipes[1].available, false);
    assert.equal(results.recipes[1].reason, 'trial failed');
    assert.ok(!JSON.stringify(results).includes(uuid));
    await guard.requireArchiveDevice();
  }
});

test('missing, ambiguous, older and future cards cannot inherit a successful recipe trial', async () => {
  for (const value of ['', current + '\n' + ada, current.replace('5060', '3060'), current.replace('5060', '6060'),
    current.replace('12.0', '8.9'), 'GPU-unknown, 601.24, NVIDIA GeForce RTX 5090, 12.0', current + ', 0']) {
    assert.ok(readDevice(value).issue);
    const guard = bindArchiveDevice(checks, async () => value);
    const results = await guard.capabilities({});
    assert.equal(results.profiles[0].available, true);
    assert.ok(results.recipes.every(recipe => !recipe.available && !recipe.supportedBitDepths.length));
    await assert.rejects(guard.requireArchiveDevice(), { code: 'ARCHIVE_DEVICE_CHANGED' });
  }
});

test('the device binding expires on driver, card, or inventory changes during and after trials', async () => {
  for (const changed of [current.replace('600.11', '600.12'), current.replace('12345678-', '98765432-'), ada, '']) {
    let reply = current;
    const race = bindArchiveDevice(() => { reply = changed; return checks(); }, async () => reply);
    assert.equal((await race.capabilities({})).recipes[0].available, false);
    reply = current;
    const guard = bindArchiveDevice(checks, async () => reply);
    await guard.capabilities({});
    reply = changed;
    await assert.rejects(guard.requireArchiveDevice(), { code: 'ARCHIVE_DEVICE_CHANGED' });
    reply = current;
    await assert.rejects(guard.requireArchiveDevice(), { code: 'ARCHIVE_DEVICE_CHANGED' });
  }
});

test('cancellation stays cancellation and a missing system utility leaves CPU and ordinary encoders alone', async () => {
  const guard = bindArchiveDevice(checks, async () => { throw new Error('missing provider'); });
  const results = await guard.capabilities({});
  assert.equal(results.recipes[0].deviceIssue, 'missing');
  assert.deepEqual(results.profiles, (await checks()).profiles);
  await assert.rejects(guard.capabilities({ signal: AbortSignal.abort() }), { code: 'CANCELLED' });
});

test('comparison reads only the last matched device and cannot grant access after a device change', async () => {
  let row = current;
  const guard = bindArchiveDevice(checks, async () => row);
  assert.equal(guard.comparisonDevice(), null);
  const caps = await guard.capabilities({});
  assert.equal(JSON.stringify(caps).includes(uuid), false);
  const snapshot = guard.comparisonDevice();
  assert.deepEqual(snapshot, { adapterIdentity: uuid, driverVersion: '600.11' });
  snapshot.driverVersion = '621.40';
  assert.equal(guard.comparisonDevice().driverVersion, '600.11');
  row = ada;
  await assert.rejects(guard.requireArchiveDevice(), { code: 'ARCHIVE_DEVICE_CHANGED' });
  assert.equal(guard.comparisonDevice(), null);
});
