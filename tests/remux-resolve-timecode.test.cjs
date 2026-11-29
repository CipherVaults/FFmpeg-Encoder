'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { atom } = require('./helpers/native-inventory-collector.cjs');
const { source } = require('./fixtures/encode-preservation-source.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { observeResolveRemuxSource, requireResolveRemuxSource, verifyResolveRemuxNativeOutput } = require('../src/remux-resolve-timecode.cjs');

const videoConfig = Buffer.from([1, 2, 3]);
const aacConfig = Buffer.from('1190', 'hex');
const aacDescriptor = Buffer.from('000000000380808022000200048080801440150000000004e2000004e20005808080021190068080800102', 'hex');
const timecodeConfig = Buffer.from('000000000000000000003c00000002001e000000', 'hex');
const hash = value => 'SHA256:' + createHash('sha256').update(value).digest('hex');

function probe() {
  const value = source();
  const [video, audio, timed] = value.streams;
  value.format.tags = { major_brand: 'isom' };
  Object.assign(video, { codec_name: 'hevc', codec_tag_string: 'hvc1', r_frame_rate: '30/1', avg_frame_rate: '30/1',
    chroma_location: 'left', nb_frames: '180', extradata_size: videoConfig.length, extradata_hash: hash(videoConfig) });
  Object.assign(audio, { codec_tag_string: 'mp4a', time_base: '1/48000', start_pts: 0,
    extradata_size: aacConfig.length, extradata_hash: hash(aacConfig) });
  Object.assign(timed, { nb_frames: '1', extradata_size: timecodeConfig.length, extradata_hash: hash(timecodeConfig) });
  return value;
}

const word = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value); return bytes; };
const box = (name, ...parts) => atom(name, Buffer.concat(parts));

function nativeFile({ output = false, target = 3, relationOwner = 1, extraRelation = false, relationExtent = 4,
  timedId = 3, handler = 'tmcd', sampleCount = 1, referenceIndex = 1, config = videoConfig,
  descriptor = aacDescriptor, matrix = 1 } = {}) {
  const relation = box('tref', atom('tmcd', word(target).subarray(0, relationExtent)),
    ...(extraRelation ? [box('tmcd', word(target))] : []));
  const track = (id, kind, entry, ...tables) => box('trak',
    box('tkhd', Buffer.alloc(12), word(id), Buffer.alloc(8)),
    ...(relationOwner === id ? [relation] : []),
    box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from(kind)),
      box('minf', box('dinf', box('dref', word(0), word(1), box('url ', word(1)))),
        box('stbl', box('stsd', word(0), word(1), entry), ...tables))));

  const video = Buffer.alloc(78);
  video.writeUInt16BE(referenceIndex, 6);
  video.writeUInt16BE(1920, 24);
  video.writeUInt16BE(1080, 26);
  video.writeUInt16BE(1, 40);
  const audio = Buffer.alloc(28);
  audio.writeUInt16BE(1, 6);
  audio.writeUInt16BE(2, 16);
  audio.writeUInt16BE(16, 18);
  audio.writeUInt32BE(48000 * 65536, 24);
  return Buffer.concat([box('ftyp', Buffer.from('isom'), word(0)), box('mdat', Buffer.alloc(4)),
    box('moov', track(1, 'vide', box('hvc1', video, atom('hvcC', config),
      atom('colr', Buffer.from([110, 99, 108, 120, 0, 1, 0, 1, 0, matrix, 0])))),
    track(2, 'soun', box('mp4a', audio, atom('esds', descriptor))),
    ...(output ? [] : [track(timedId, handler, box('tmcd', word(0), word(1), timecodeConfig),
      box('stsz', word(0), word(4), word(sampleCount)))]))]);
}

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'resolve-remux-evidence-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return async (name, contents) => {
    const file = path.join(root, name);
    await fs.writeFile(file, contents, { flag: 'wx' });
    return { file, identity: await readSourceIdentity(file) };
  };
}

test('the exact held timecode relation binds only the original file and inspected tracks', async t => {
  const create = await fixture(t);
  const input = await create('source.mp4', nativeFile()), observed = probe();
  const binding = { ...input, probe: observed };
  const witness = await observeResolveRemuxSource(binding);
  assert.ok(Object.isFrozen(witness));
  assert.equal(requireResolveRemuxSource(witness, binding).streamIndex, 2);
  assert.throws(() => requireResolveRemuxSource({ ...witness }, binding), /current Resolve source/);
  const other = await create('other.mp4', nativeFile());
  assert.throws(() => requireResolveRemuxSource(witness, { ...other, probe: observed }), /current Resolve source/);
  await fs.appendFile(input.file, box('free', word(1)));
  const rewritten = await readSourceIdentity(input.file);
  assert.throws(() => requireResolveRemuxSource(witness, { identity: rewritten, probe: observed }), /current Resolve source/);
  await assert.rejects(observeResolveRemuxSource(binding), { code: 'REMUX_NATIVE_STRUCTURE' });
  observed.streams[0].tags.title = 'Changed observation';
  assert.throws(() => requireResolveRemuxSource(witness, binding), /streams or relationship changed/);
});

test('foreign, duplicate, misplaced and malformed timecode links and tracks refuse', async t => {
  const create = await fixture(t);
  const cases = [
    [{ target: 0 }, /link once/], [{ target: 1 }, /link once/], [{ target: 2 }, /link once/],
    [{ target: 4 }, /link once/], [{ relationOwner: 2 }, /one direct track reference/],
    [{ relationOwner: 0 }, /one direct track reference/], [{ extraRelation: true }, /exactly one native tmcd/],
    [{ relationExtent: 3 }, /link once/], [{ timedId: 2 }, /track IDs and order/],
    [{ handler: 'meta' }, /native handler/], [{ sampleCount: 2 }, /four-byte sample/],
    [{ referenceIndex: 2 }, /single self-contained reference/],
  ];
  for (const [index, [changes, message]] of cases.entries()) {
    const input = await create('bad-source-' + index + '.mp4', nativeFile(changes));
    await assert.rejects(observeResolveRemuxSource({ ...input, probe: probe() }), message);
  }
  const input = await create('wrong-probed-link.mp4', nativeFile());
  const missing = probe();
  delete missing.stream_groups;
  await assert.rejects(observeResolveRemuxSource({ ...input, probe: missing }), { code: 'REMUX_RESOLVE_TIMECODE_EVIDENCE' });
  const observed = probe();
  observed.stream_groups[0].id = '0x2';
  await assert.rejects(observeResolveRemuxSource({ ...input, probe: observed }), /single linked Resolve timecode track/);
});

test('output removes timecode and keeps source-bound native color and decoder configurations', async t => {
  const create = await fixture(t);
  const input = await create('source.mp4', nativeFile()), sourceProbe = probe();
  const sourceWitness = await observeResolveRemuxSource({ ...input, probe: sourceProbe });
  const getOutputProbe = () => {
    const output = probe();
    output.streams.pop();
    delete output.streams[0].tags.timecode;
    output.stream_groups = [];
    output.format.nb_streams = 2;
    output.format.nb_stream_groups = 0;
    return output;
  };
  async function verify(name, changes = {}, inspected = getOutputProbe()) {
    const output = await create(name, nativeFile({ output: true, relationOwner: 0, ...changes }));
    await verifyResolveRemuxNativeOutput({ ...output, probe: inspected, sourceWitness, sourceIdentity: input.identity, sourceProbe });
  }
  await verify('av-only.mp4');
  await assert.rejects(verify('with-link.mp4', { relationOwner: 1 }), /timecode track or link remained/);
  await assert.rejects(verify('with-track.mp4', { output: false }), /exact native track membership/);
  await assert.rejects(verify('wrong-color.mp4', { matrix: 2 }), /limited-range BT.709/);
  await assert.rejects(verify('wrong-hvcc.mp4', { config: Buffer.from([1, 2, 4]) }), /codec configuration disagrees/);
  const descriptor = Buffer.from(aacDescriptor);
  descriptor[descriptor.indexOf(aacConfig)] ^= 1;
  await assert.rejects(verify('wrong-asc.mp4', { descriptor }), /decoder-specific bytes disagree/);
  const missing = getOutputProbe();
  delete missing.stream_groups;
  await assert.rejects(verify('missing-groups.mp4', {}, missing), { code: 'REMUX_RESOLVE_TIMECODE_EVIDENCE' });
  const inconsistent = getOutputProbe();
  inconsistent.format.nb_stream_groups = 1;
  await assert.rejects(verify('inconsistent-groups.mp4', {}, inconsistent), { code: 'REMUX_RESOLVE_TIMECODE_EVIDENCE' });
  const labels = getOutputProbe();
  labels.format.tags.TIMECode = '01:02:03:04';
  await assert.rejects(verify('with-timecode-tag.mp4', {}, labels), /starting-timecode tag remained/);
  const configs = getOutputProbe();
  configs.streams[1].extradata_hash = hash(Buffer.from('dead', 'hex'));
  await assert.rejects(verify('wrong-probe-asc.mp4', {}, configs), /original ordered HEVC and AAC configurations/);
});
