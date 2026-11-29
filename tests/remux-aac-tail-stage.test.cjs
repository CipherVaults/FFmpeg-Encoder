'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createStage, sealStage, copyStageWithReplacedTail, requireRestoredStage, markStageValidated,
  cleanupStage } = require('../src/outputs.cjs');
const { readFileStamp } = require('../src/source-identity.cjs');
const { compareRemuxPackets } = require('../src/remux-evidence.cjs');
const { WINDOWS_ISO_MP4_AAC } = require('../src/remux-operation.cjs');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'remux-aac-stage-'));
  const original = await createStage(folder), corrected = await createStage(folder);
  const bytes = Buffer.from('original-media-and-movie');
  await fs.writeFile(original.file, bytes, { flag: 'wx' });
  t.after(async () => {
    for (const stage of [original, corrected]) {
      try { await fs.unlink(stage.file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      try { await fs.rmdir(stage.directory); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    await fs.rmdir(folder);
  });
  await sealStage(original);
  const tail = Buffer.from('restored-movie');
  const prefixBytes = 14;
  const expected = Buffer.concat([bytes.subarray(0, prefixBytes), tail]);
  const options = { originalIdentity: await readFileStamp(original.file), prefixBytes, tail, maxOutputBytes: expected.length };
  return { original, corrected, bytes, expected, options, copy: overrides => copyStageWithReplacedTail(corrected, original, { ...options, ...overrides }) };
}

test('stage restoration creates and seals a separate exact copy and keeps the baseline bytes', async t => {
  const { original, corrected, bytes, expected, copy } = await fixture(t);
  const progress = [];
  await copy({ onProgress: completed => progress.push(completed) });
  assert.deepEqual(await fs.readFile(original.file), bytes);
  assert.deepEqual(await fs.readFile(corrected.file), expected);
  assert.deepEqual(progress, [14, expected.length]);
  assert.equal(requireRestoredStage(corrected, original).sha256, digest(expected));
  assert.throws(() => requireRestoredStage(corrected, { ...original }), { code: 'INVALID_STAGE_RESTORATION' });
  await markStageValidated(corrected);
});

test('stage restoration refuses a forged stage, mismatched stamp or over-budget replacement before writing', async t => {
  const { original, corrected, options, copy } = await fixture(t);
  await assert.rejects(copyStageWithReplacedTail({ ...corrected }, original, options), { code: 'INVALID_STAGE' });
  await assert.rejects(copy({ originalIdentity: { ...options.originalIdentity, size: '1' } }), { code: 'INVALID_STAGE_RESTORATION' });
  await assert.rejects(copy({ maxOutputBytes: options.maxOutputBytes - 1 }), { code: 'INVALID_STAGE_RESTORATION' });
  await assert.rejects(fs.stat(corrected.file), { code: 'ENOENT' });
});

test('an occupied second stage remains untouched and cannot gain restoration authority', async t => {
  const { original, corrected, bytes, copy } = await fixture(t);
  await fs.link(original.file, corrected.file);
  await assert.rejects(copy(), { code: 'STAGE_CHANGED' });
  assert.deepEqual(await fs.readFile(original.file), bytes);
  assert.deepEqual(await fs.readFile(corrected.file), bytes);
  assert.throws(() => requireRestoredStage(corrected, original), { code: 'INVALID_STAGE_RESTORATION' });
});

test('cancellation after the first exclusive write preserves both objects without sealing the partial stage', async t => {
  const { original, corrected, bytes, copy } = await fixture(t);
  const controller = new AbortController();
  await assert.rejects(copy({ signal: controller.signal, onProgress: () => controller.abort() }), { code: 'CANCELLED' });
  assert.deepEqual(await fs.readFile(original.file), bytes);
  assert.deepEqual(await fs.readFile(corrected.file), bytes.subarray(0, 14));
  await assert.rejects(markStageValidated(corrected), { code: 'STAGE_NOT_SEALED' });
  assert.equal((await cleanupStage(corrected)).retained, true);
});

test('replacing the path after admitted writes cannot bind the final restoration', async t => {
  const { original, corrected, copy } = await fixture(t);
  const open = fs.open;
  t.mock.method(fs, 'open', async (file, flags, ...args) => {
    const handle = await open(file, flags, ...args);
    if (file === corrected.file && flags === 'wx+') {
      const close = handle.close.bind(handle);
      handle.close = async () => {
        await close();
        await fs.unlink(file);
        await fs.writeFile(file, 'substitute', { flag: 'wx' });
      };
    }
    return handle;
  });
  await assert.rejects(copy(), { code: 'STAGE_CHANGED' });
  assert.deepEqual(await fs.readFile(corrected.file), Buffer.from('substitute'));
  assert.throws(() => requireRestoredStage(corrected, original), { code: 'INVALID_STAGE_RESTORATION' });
});

test('stage restoration keeps an unsealed copy when the seal inspection cannot close successfully', async t => {
  const { original, corrected, expected, copy } = await fixture(t);
  const open = fs.open;
  t.mock.method(fs, 'open', async (file, flags, ...args) => {
    const handle = await open(file, flags, ...args);
    if (file === corrected.file && flags === 'r') {
      const close = handle.close.bind(handle);
      handle.close = async () => {
        await close();
        throw Object.assign(new Error('Controlled inspection closure failure'), { code: 'EIO' });
      };
    }
    return handle;
  });
  await assert.rejects(copy(), { code: 'EIO' });
  assert.deepEqual(await fs.readFile(corrected.file), expected);
  assert.throws(() => requireRestoredStage(corrected, original), { code: 'INVALID_STAGE_RESTORATION' });
  assert.equal((await cleanupStage(corrected)).retained, true);
});

test('single-AAC MP4 refuses a DTS-only shift inside the generic packet tolerance', async () => {
  const original = { size: 8, hash: 'a'.repeat(64), key: true, discard: false, sideSha256: 'b'.repeat(64),
    pts: { numerator: '0', denominator: '1' }, dts: { numerator: '0', denominator: '1' },
    duration: { numerator: '1', denominator: '30' } };
  const changed = { ...original, dts: { numerator: '1', denominator: '15360' } };
  async function* row(packet) { yield packet; }
  await compareRemuxPackets(1, 1, row(original), row(changed));
  await assert.rejects(compareRemuxPackets(1, 1, row(original), row(changed), { exactTiming: WINDOWS_ISO_MP4_AAC }),
    { code: 'REMUX_PACKET_TIMING' });
});
