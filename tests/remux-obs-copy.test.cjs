'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { OBS_MKV, OBS_METHOD, assertObsProbe, packetSink } = require('../src/remux-obs-copy.cjs');
const { REGULAR_WINDOWS_REMUX_POLICIES } = require('../src/remux-catalog.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { RemuxOperations } = require('../src/remux-operation.cjs');

const hash = 'a'.repeat(64);
const padding = '|side_datum/skip_samples:side_data_type=Skip Samples|side_datum/skip_samples:skip_samples=2112|side_datum/skip_samples:discard_padding=0';
const packet = (stream, pts, dts, extra = '') => `packet|stream_index=${stream}|pts=${pts}|dts=${dts}|duration=${stream === 0 ? 17 : 21}|size=100|flags=K__|data_hash=SHA256:${hash}${extra}\n`;
const stream = () => [packet(0,0,'N/A'), packet(1,-44,-44,padding), packet(0,50,0), packet(1,-23,-23),
  packet(0,17,17), packet(1,-1,-1), packet(1,20,20)].join('');

function probe() {
  return { format: { format_name: 'matroska,webm', duration: '190.378000', size: '28861070' }, chapters: [], programs: [], stream_groups: [],
    streams: [{ index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p', width: 1920, height: 1080,
      coded_width: 1920, coded_height: 1088, time_base: '1/1000', start_pts: 0, avg_frame_rate: '60/1', r_frame_rate: '60/1',
      color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709', chroma_location: 'left',
      sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9', extradata_hash: 'SHA256:' + hash },
    { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp', sample_rate: '48000',
      channels: 2, channel_layout: 'stereo', time_base: '1/1000', start_pts: 0, initial_padding: 2112,
      seek_preroll: 1024, extradata_size: 2, extradata_hash: 'SHA256:' + hash }] };
}

test('OBS exact source policy rejects unmeasured layout, title-independent clocks, HDR and other containers', () => {
  assert.doesNotThrow(() => assertObsProbe(probe()));
  for (const edit of [p => { p.streams[1].initial_padding = 1024; }, p => { p.streams[1].channels = 1; },
    p => { p.streams[0].color_transfer = 'smpte2084'; }, p => { p.format.format_name = 'mov'; },
    p => { p.streams[0].field_order = 'tt'; }, p => { p.format.duration = '661'; },
    p => { p.streams.push(p.streams[1]); }, p => { p.programs = undefined; }]) {
    const item = probe(); edit(item);
    assert.throws(() => assertObsProbe(item), { code: 'REMUX_OBS_SOURCE_UNQUALIFIED' });
  }
});

test('packet transcript handles chunk splits and commits exact timing, coded data and AAC trim', () => {
  const a = packetSink(7), b = packetSink(7), c = packetSink(7);
  const text = stream();
  for (let i = 0; i < text.length; i += 37) a.push(Buffer.from(text.slice(i, i + 37)));
  b.push(Buffer.from(text.replaceAll('\n','\r\n')));
  c.push(Buffer.from(text.replace('pts=17|dts=17', 'pts=18|dts=17')));
  const first = a.finish(), second = b.finish(), third = c.finish();
  assert.equal(first.videoPackets, 3);
  assert.equal(first.audioPackets, 4);
  assert.deepEqual(first, second);
  assert.notEqual(first.videoTimelineSha256, third.videoTimelineSha256);
  assert.equal(first.audioTimelineSha256, third.audioTimelineSha256);
  for (const malformed of [text.replace(padding,''), text.replace('discard_padding=0', 'discard_padding=16'),
    text.replace('duration=17','duration=33'), text.replace('dts=N/A','dts=-17')]) {
    assert.throws(() => packetSink(7).push(Buffer.from(malformed)), { code: 'REMUX_OBS_COPY_UNVERIFIED' });
  }
  assert.throws(() => packetSink(6).push(Buffer.from(text)), { code: 'REMUX_OBS_COPY_UNVERIFIED' });
});

test('default catalog binds OBS to only the verified Windows Matroska route and retained evidence', () => {
  const rows = REGULAR_WINDOWS_REMUX_POLICIES.filter(policy => policy.sourceEnvelope === OBS_MKV);
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row.target, 'matroska');
  assert.equal(row.verificationMethod, OBS_METHOD);
  assert.equal(row.runtimeIdentity, REGULAR_WINDOWS_PAIR);
  assert.match(row.evidenceIds[0], /^obs-mkv-prospective:sha256:[a-f0-9]{64}$/);
  const make = policy => new RemuxOperations({ runtimeIdentity: REGULAR_WINDOWS_PAIR, policyIdentity: 'controlled', policies: [policy] });
  assert.doesNotThrow(() => make(row));
  assert.throws(() => make({ ...row, target: 'mp4' }), { code: 'INVALID_REMUX_OPERATION' });
  assert.throws(() => make({ ...row, runtimeIdentity: hash }), { code: 'INVALID_REMUX_OPERATION' });
});
