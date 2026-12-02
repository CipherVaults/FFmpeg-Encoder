'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { observeNativeInventory } = require('../src/remux-native-checks.cjs');
const { readNativeMetadata } = require('../src/remux-native-reader.cjs');
const { ENVELOPE } = require('../src/remux-obs-mp4.cjs');
const { element, matroskaFixture } = require('./helpers/matroska-fixture.cjs');
const { children, cluster, segmentParts } = require('./helpers/ebml-fixture.cjs');
const { raw } = require('./helpers/native-inventory-collector.cjs');

async function owned(t, { codedHeader = 38, codedLength = 3 } = {}) {
  const probe = raw('matroska');
  const config = Buffer.alloc(22);
  config[21] = 3;
  Object.assign(probe.streams[0], { codec_name: 'hevc', extradata_hash: 'SHA256:' + createHash('sha256').update(config).digest('hex') });
  const { prefix, parts } = segmentParts(matroskaFixture(probe));
  const header = parts.find(part => part.id === 0x1654ae6b);
  const [video, audio] = children(header.body).map(node => header.body.subarray(node.body, node.end));
  const tracks = element(0x1654ae6b, Buffer.concat([element(0xae, Buffer.concat([video, element(0x63a2, config)])), element(0xae, audio)]));
  const first = element(0xa3, Buffer.from([0x81, 0, 0, 0x80, 0, 0, 0, 3, 38, 1, 0]));
  const second = element(0xa3, Buffer.from([0x81, 0, 10, 0x80, 0, 0, 0, codedLength, codedHeader, 1, 0]));
  const segment = element(0x18538067, Buffer.concat([parts[0].bytes, tracks, cluster([first, second])]));
  const base = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(base, 'obs-native-inventory-test-'));
  const file = path.join(directory, 'owned.mkv');
  await fs.writeFile(file, Buffer.concat([prefix, segment]), { flag: 'wx' });
  t.after(async () => { await fs.unlink(file); await fs.rmdir(directory); });
  const identity = await readSourceIdentity(file);
  return { probe, file: identity.canonicalPath, identity, family: 'matroska', target: 'mp4' };
}

test('OBS inventory read-ahead preserves the same complete coded packet and random access result', async t => {
  const source = await owned(t);
  const original = await observeNativeInventory({ ...source, maxRecords: 2 });
  const cached = await observeNativeInventory({ ...source, maxRecords: 2, sourceEnvelope: ENVELOPE });
  assert.deepEqual(cached, original);
  assert.ok(cached.metadataBytesRead > 0);
  assert.equal(cached.randomAccess.streams[0].index, 0);
  await assert.rejects(observeNativeInventory({ ...source, sourceEnvelope: ENVELOPE, maxRecords: 1 }),
    { code: 'REMUX_NATIVE_SEEK_BUDGET' });
});

test('OBS read-ahead does not bypass coded keyframe or coded length refusals', async t => {
  for (const options of [{ codedHeader: 2 }, { codedLength: 255 }]) {
    const source = await owned(t, options);
    const fault = async sourceEnvelope => {
      try { await observeNativeInventory({ ...source, sourceEnvelope }); assert.fail('Expected malformed coded header to be refused'); }
      catch (error) { assert.equal(error.code, 'REMUX_NATIVE_BLOCK_FLAGS'); return error.message; }
    };
    assert.equal(await fault(undefined), await fault(ENVELOPE));
  }
});

test('OBS packet read-ahead is identity-bound, cancellable on hits, and closes with its reader', async t => {
  const source = await owned(t);
  const controller = new AbortController();
  const options = { file: source.file, identity: source.identity, seekRecords: true, family: 'matroska',
    matroskaReadAheadMaxBytes: Number(source.identity.size) };
  let heldRead;
  await assert.rejects(readNativeMetadata({ ...options, signal: controller.signal, async withMetadata(meta) {
    heldRead = meta.readPacketHeaders;
    const start = meta.ebmlWalk.packets[0].body;
    await heldRead(start, 4);
    setImmediate(() => controller.abort());
    for (let i = 0; i < 2048; i++) await heldRead(start, 4);
  } }), { code: 'CANCELLED' });
  await assert.rejects(heldRead(0, 2), { code: 'REMUX_NATIVE_STRUCTURE', message: 'Native metadata handle is closed.' });
  await assert.rejects(readNativeMetadata({ ...options, identity: undefined, withMetadata: assert.fail }),
    { code: 'REMUX_NATIVE_STRUCTURE' });
  await readNativeMetadata({ ...options, matroskaReadAheadMaxBytes: Number(source.identity.size) - 1, withMetadata(meta) {
    assert.equal(meta.readPacketHeaders, undefined);
  } });
});
