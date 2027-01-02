'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { expectedHeader, bindPictures, FILTER } = require('../src/remux-av1-header.cjs');
const { requireMkvAacClock, observeMkvAacClock, MAX_AV1_BYTES } = require('../src/remux-mkv-aac-clock.cjs');
const { REGULAR_WINDOWS_REMUX_POLICIES } = require('../src/remux-catalog.cjs');
const { RemuxOperations } = require('../src/remux-operation.cjs');

const captures = [
  [640, 360, '81010c000a0e0000000cc4ff6700866404040410', '81010d000a0e0000000cc4ff6700866404040490'],
  [1920, 1080, '81090c000a0e0000004aabbfc370086640404041', '81090d000a0e0000004aabbfc370086640404049'],
  [3840, 2160, '810c0c000a0f00000062efbfe1bc02199010101040', '810c0d000a0f00000062efbfe1bc02199010101240'],
];
const sha = data => createHash('sha256').update(data).digest('hex');
const refuse = { code: 'REMUX_MKV_AAC_CLOCK_UNQUALIFIED' };

test('AV1 copies bind one precise change in both MP4 configuration and every repeated sequence', async () => {
  assert.equal(FILTER, 'av1_metadata=chroma_sample_position=vertical');
  for (const [width, height, before, after] of captures) {
    const source = Buffer.from(before, 'hex'), target = Buffer.from(after, 'hex');
    assert.deepEqual(expectedHeader(source, {width, height}), target);
    assert.equal(source.toString('hex'), before);
    const picture = Buffer.from([0x32, 3, 10, 42, 64]);
    const key = Buffer.concat([source.subarray(4), picture]);
    const data = Buffer.concat([key, picture, key]);
    const meta = {
      read: async (pos, len) => data.subarray(pos, pos + len),
      digestPacket: async (pos, len, prefix = Buffer.alloc(0)) =>
        sha(Buffer.concat([prefix, data.subarray(pos, pos + len)])),
    };
    const packets = [{body: 0, end: key.length, key: true},
      {body: key.length, end: key.length + picture.length, key: false},
      {body: key.length + picture.length, end: data.length, key: true}];
    const check = () => bindPictures(meta, {width, height}, source, packets);
    const witness = await check();
    assert.ok(Object.isFrozen(witness.pictures[0]));
    const changed = sha(Buffer.concat([target.subarray(4), picture]));
    assert.equal(witness.outputConfig, sha(target));
    assert.deepEqual(witness.pictures.map(p => p.data), [changed, sha(picture), changed]);
    data[data.length - 1] ^= 1;
    assert.notEqual((await check()).pictures[2].data, changed);
    data[packets[2].body + 5] ^= 1;
    await assert.rejects(check, refuse);
    packets[0].key = false;
    await assert.rejects(check, refuse);
  }
});

test('AV1 copy refuses ambiguous records, altered dimensions, already positioned chroma and torn sequences', () => {
  for (const [width, height, before, after] of captures) {
    const source = Buffer.from(before, 'hex');
    const check = s => expectedHeader(s, {width, height});
    assert.throws(() => check(Buffer.from(after, 'hex')), refuse);
    assert.throws(() => expectedHeader(source, {width: width + 2, height}), refuse);
    for (const at of [0, 1, 2, 3, 4, 5, 6, 7, 8, source.length - 2, source.length - 1]) {
      const changed = Buffer.from(source);
      // Target color-description bits, not the unrelated UV delta flag.
      changed[at] ^= at === source.length - 2 ? 0x80 : at === source.length - 1 && width === 1920 ? 8 : 1;
      assert.throws(() => check(changed), refuse);
    }
    if (width === 3840) {
      const changed = Buffer.from(source), preserved = Buffer.from(after, 'hex');
      changed[19] ^= 1;
      preserved[19] ^= 1;
      assert.deepEqual(check(changed), preserved);
    }
    for (let i = 0; i < source.length; i++) assert.throws(() => check(source.subarray(0, i)), refuse);
  }
});

test('The AV1 receipt cannot stand in for a held clock or for another source or target', async () => {
  const policies = REGULAR_WINDOWS_REMUX_POLICIES.filter(item => item.verificationMethod === 'aac-sample-clock-v1');
  const av1 = policies.find(item => item.sourceEnvelope === 'av1-sdr-aac-aligned-windows-v1');
  const make = items => new RemuxOperations({ policies: items, runtimeIdentity: av1.runtimeIdentity, policyIdentity: 'test-av1' });
  assert.equal(policies.length, 2);
  assert.equal(make([...policies].reverse()).allowsMkvAacClock('mp4'), true);
  for (const patch of [{ target: 'mov' }, { allowRotation90: true }, { verificationMethod: 'packet-identity-v1' },
    { audio: 'explicitly-omitted-only' }, { sourceEnvelope: 'bogus' }]) {
    assert.throws(() => make([{ ...av1, ...patch }]));
  }
  assert.throws(() => make([av1, { ...av1, id:'duplicate-av1' }]));
  assert.throws(() => requireMkvAacClock({ av1: { pictures: [] } }));
  const video = { index:0, codec_type:'video', codec_name:'av1', profile:'Main', width:1920, height:1080,
    pix_fmt:'yuv420p', field_order:'progressive', sample_aspect_ratio:'1:1', color_range:'tv', chroma_location:'left',
    color_space:'bt709', color_primaries:'bt709', color_transfer:'bt709', time_base:'1/1000',
    r_frame_rate:'60/1', avg_frame_rate:'60/1', start_pts:0, extradata_hash:'SHA256:' + 'a'.repeat(64) };
  const preflight = (patch = {}, start = 0, size = 10) => observeMkvAacClock({ file:'test.mkv',
    identity:{canonicalPath:'test.mkv', size:String(size)}, probe:{ streams:[{ ...video, ...patch }, { start_pts:start }] } });
  for (const patch of [{ chroma_location:undefined }, { width:3840 }, { start_pts:1 }, { color_space:'unknown' },
    { r_frame_rate:'60000/1001' }, { avg_frame_rate:'30/1' }, { pix_fmt:'yuv420p10le' }]) {
    await assert.rejects(preflight(patch), refuse);
  }
  await assert.rejects(preflight({}, 64), refuse);
  await assert.rejects(preflight({}, 0, MAX_AV1_BYTES + 1), refuse);
});
