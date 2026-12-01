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
const { observeResolveRemuxSamplePair } = require('../src/remux-resolve-samples.cjs');

const videoConfig = Buffer.from([1, 2, 3]);
const aacConfig = Buffer.from('1190', 'hex');
const aacDescriptor = Buffer.from('000000000380808022000200048080801440150000000004e2000004e20005808080021190068080800102', 'hex');
const timecodeConfig = rate => Buffer.concat([Buffer.alloc(8), word(15360), word(15360 / rate), word(rate * 2 ** 24)]);
const timecodeCount = rate => ((60 + 2) * 60 + 3) * rate + 4;
const hash = value => 'SHA256:' + createHash('sha256').update(value).digest('hex');

function probe(rate = 30) {
  const value = source();
  const [video, audio, timed] = value.streams;
  value.format.tags = { major_brand: 'isom' };
  Object.assign(video, { codec_name: 'hevc', codec_tag_string: 'hvc1', r_frame_rate: rate + '/1', avg_frame_rate: rate + '/1',
    chroma_location: 'left', nb_frames: String(6 * rate), extradata_size: videoConfig.length, extradata_hash: hash(videoConfig) });
  Object.assign(audio, { codec_tag_string: 'mp4a', time_base: '1/48000', start_pts: 0,
    extradata_size: aacConfig.length, extradata_hash: hash(aacConfig) });
  const timedConfig = timecodeConfig(rate);
  Object.assign(timed, { nb_frames: '1', extradata_size: timedConfig.length, extradata_hash: hash(timedConfig) });
  return value;
}

const word = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value); return bytes; };
const box = (name, ...parts) => atom(name, Buffer.concat(parts));

function nativeFile({ output = false, target = 3, relationOwner = 1, extraRelation = false, relationExtent = 4,
  timedId = 3, handler = 'tmcd', sampleCount = 1, referenceIndex = 1, config = videoConfig,
  descriptor = aacDescriptor, matrix = 1, movieHeads = [], trackHeads = [[], [], []], sampleTables = [[], [], []],
  rate = 30, media = word(timecodeCount(rate)), mediaHeadSuffix = Buffer.alloc(4) } = {}) {
  const relation = box('tref', atom('tmcd', word(target).subarray(0, relationExtent)),
    ...(extraRelation ? [box('tmcd', word(target))] : []));
  const track = (id, kind, entry, ...tables) => box('trak',
    box('tkhd', Buffer.alloc(12), word(id), Buffer.alloc(8)),
    ...(relationOwner === id ? [relation] : []), ...trackHeads[id - 1],
    box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from(kind)),
      ...(trackHeads[id - 1].length ? [box('mdhd', Buffer.alloc(12), word(kind === 'soun' ? 48000 : 15360), word(1024), mediaHeadSuffix)] : []),
      box('minf', box('dinf', box('dref', word(0), word(1), box('url ', word(1)))),
        box('stbl', box('stsd', word(0), word(1), entry), ...tables, ...sampleTables[id - 1]))));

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
  return Buffer.concat([box('ftyp', Buffer.from('isom'), word(0)), box('mdat', media),
    box('moov', ...movieHeads, track(1, 'vide', box('hvc1', video, atom('hvcC', config),
      atom('colr', Buffer.from([110, 99, 108, 120, 0, 1, 0, 1, 0, matrix, 0])))),
    track(2, 'soun', box('mp4a', audio, atom('esds', descriptor))),
    ...(output ? [] : [track(timedId, handler, box('tmcd', word(0), word(1), timecodeConfig(rate)),
      box('stsz', word(0), word(4), word(sampleCount)),
      ...(sampleTables[timedId - 1].length ? [] : [table('stco', 0, 1, 24), table('stsc', 0, 1, 1, 1, 1)]))]))]);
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
    [{ media: word(0) }, /sample does not match the inspected starting label/],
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

test('exact 60 fps Resolve clocks are Remux-only and must match the held starting timecode', async t => {
  const { describeEncodePreservationSource } = require('../src/encode-preservation.cjs');
  const create = await fixture(t);
  const input = await create('resolve-sixty.mp4', nativeFile({ rate: 60 })), observed = probe(60);
  const binding = { ...input, probe: observed };
  const witness = await observeResolveRemuxSource(binding);
  assert.deepEqual(requireResolveRemuxSource(witness, binding).videoClock, { rate: 60, scale: 15360, step: 256 });
  assert.equal(describeEncodePreservationSource(observed), null);
  await assert.rejects(observeResolveRemuxSource({ ...input, probe: probe() }), /declaration must agree/);
  const invalidLabel = probe(60);
  invalidLabel.streams[0].tags.timecode = '01:02:03:60';
  invalidLabel.streams[2].tags.timecode = '01:02:03:60';
  await assert.rejects(observeResolveRemuxSource({ ...input, probe: invalidLabel }), /matching starting label/);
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

function table(name, ...words) {
  return box(name, ...words.map(word));
}

function sampleMovie({ output = false, offset = 0, overlap = false, wrongEdit = false, wrongKey = false,
  shortMovie = false, shortMedia = false, misplacedTable = false, alternateIndex = false, shortSummary = false } = {}) {
  const config = Buffer.alloc(22);
  config[21] = 3;
  const inspected = probe();
  const [video, audio, timed] = inspected.streams;
  Object.assign(video, { nb_frames: '2', duration_ts: 1024, extradata_size: config.length, extradata_hash: hash(config) });
  Object.assign(audio, { nb_frames: '1', duration_ts: 1024 });
  timed.duration_ts = 1024;
  if (output) {
    inspected.streams.pop();
    delete video.tags.timecode;
    inspected.stream_groups = [];
    inspected.format.nb_streams = 2;
    inspected.format.nb_stream_groups = 0;
  }
  const first = Buffer.concat([word(2), Buffer.from([38, 1])]);
  const second = Buffer.concat([word(2), Buffer.from([2, 1])]);
  const videoOffset = 24 + offset, audioOffset = videoOffset + first.length + second.length, timedOffset = audioOffset + 4;
  const edit = (duration, mediaStart) => [box('edts', table('elst', 0, 1, duration, mediaStart, 65536))];
  const offsets = (start, samples) => [table('stco', 0, 1, start), table('stsc', 0, 1, 1, samples, 1)];
  const bytes = nativeFile({ output, relationOwner: output ? 0 : 1, config,
    media: Buffer.concat([Buffer.alloc(offset), first, second, Buffer.alloc(4), ...(output ? [] : [word(timecodeCount(30))])]),
    movieHeads: [box('mvhd', ...[0, 0, 0, 15360, shortSummary ? 328 : 1024].map(word), Buffer.alloc(shortMovie ? 0 : 80)),
      ...(misplacedTable ? [box('udta', table('stco', 0, 0))] : []),
      ...(alternateIndex ? [table('sidx', 0)] : [])],
    mediaHeadSuffix: Buffer.alloc(shortMedia ? 0 : 4),
    trackHeads: [edit(1024, 512), edit(wrongEdit ? 327 : 328, 0), edit(1024, 0)],
    sampleTables: [
      [...offsets(videoOffset, 2), table('stsz', 0, 6, 2), table('stts', 0, 1, 2, 512),
        table('ctts', 0, 1, 2, 512), table('stss', 0, 1, wrongKey ? 2 : 1)],
      [...offsets(overlap ? videoOffset : audioOffset, 1), table('stsz', 0, 4, 1), table('stts', 0, 1, 1, 1024)],
      [...offsets(timedOffset, 1), table('stts', 0, 1, 1, 1024)],
    ],
  });
  return { bytes, probe: inspected };
}

test('native sample joins preserve signed edited clocks and key ordinals across different file offsets', async t => {
  const create = await fixture(t);
  async function bind(name, options) {
    const clip = sampleMovie(options);
    return { ...await create(name, clip.bytes), probe: clip.probe };
  }
  const input = await bind('samples-source.mp4', {});
  const sourceWitness = await observeResolveRemuxSource(input);
  const output = await bind('samples-av.mp4', { output: true, offset: 8 });
  const pair = await observeResolveRemuxSamplePair({ source: input, output, sourceWitness });
  assert.deepEqual(pair.source.map(track => track.rows.length), [2, 1, 1]);
  assert.deepEqual(pair.output.map(track => track.rows.length), [2, 1]);
  assert.deepEqual(pair.output[0].indexRows, [1]);
  assert.deepEqual(pair.output[0].rows.map(row => [row.pts, row.dts, row.duration, row.key]),
    [[0n, -512n, 512n, true], [512n, 0n, 512n, false]]);
  assert.equal(pair.output[1].interval.editDuration, 328n);
  assert.deepEqual(pair.durationSummary, { source: 1024n, output: 1024n, scale: 15360n });
  assert.equal(pair.output[0].rows[0].offset, pair.source[0].rows[0].offset + 8);
  assert.ok(Object.isFrozen(pair.output[0].rows[0]));

  for (const [name, changes, pattern] of [
    ['overlap', { overlap: true }, /native samples overlap/],
    ['bad-edit', { wrongEdit: true }, /original Resolve edit/],
    ['bad-key', { wrongKey: true }, /sync sample declaration/],
    ['short-movie', { shortMovie: true }, /noncanonical extent/],
    ['short-media', { shortMedia: true }, /noncanonical extent/],
    ['misplaced-table', { misplacedTable: true }, /outside its own native stbl/],
    ['alternate-index', { alternateIndex: true }, /separate native seek index/],
    ['short-summary', { shortSummary: true }, /movie duration disagrees/],
  ]) {
    const output = await bind(name + '.mp4', { output: true, ...changes });
    await assert.rejects(observeResolveRemuxSamplePair({ source: input, output, sourceWitness }), pattern);
  }
});
test('the named Resolve choice is bound to exact runtime, file, track, link and revision before planning', async t => {
  const { assessRemux, getRemuxAssessmentSource, buildRemuxQualificationArgs } = require('../src/remux-contract.cjs');
  const { RemuxOperations, fingerprintRemuxSourceIdentity } = require('../src/remux-operation.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const { observeResolveRemuxConsent, RESOLVE_TIMECODE_ENVELOPE, RESOLVE_TIMECODE_METHOD, RESOLVE_TIMECODE_ACTION } = require('../src/remux-resolve-consent.cjs');
  const create = await fixture(t), item = sampleMovie();
  const input = await create('consent.mp4', item.bytes), probe = item.probe;
  probe.format.tags.TIMECODE = probe.streams[0].tags.timecode;
  probe.streams[0].tags.title = 'Keep this title';
  const observation = await observeResolveRemuxConsent({ ...input, probe, target: 'mp4', runtimeIdentity: REGULAR_WINDOWS_PAIR });
  assert.equal(await observeResolveRemuxConsent({ ...input, probe, target: 'mp4', runtimeIdentity: '1'.repeat(64) }), null);
  assert.equal(await observeResolveRemuxConsent({ ...input, probe, target: 'mov', runtimeIdentity: REGULAR_WINDOWS_PAIR }), null);
  const description = requireResolveRemuxSource(observation.witness, { ...input, probe });
  const request = { fileId: 'da1a0822-e5a3-449d-b687-97d0ac4b4915', identityRevision: 0, draftRevision: 1, operation: 'remux', target: 'mp4', range: null,
    omissionRequestIds: [] };
  const sourceFingerprint = fingerprintRemuxSourceIdentity(input.identity);
  const before = { probe, request, sourceFingerprint, resolveTimecodeObservation: observation };
  const offer = assessRemux(before);
  assert.equal(offer.status, 'blocked');
  assert.equal(offer.blockers[0].code, 'REMUX_RESOLVE_TIMECODE_CHOICE_REQUIRED');
  assert.equal(offer.decisionsNeeded.length, 1);
  const grant = { id: 'resolve-grant', fileId: request.fileId, identityRevision: 0, draftRevision: 1, sourceFingerprint,
    target: 'mp4', operation: 'remux', streamIndex: description.streamIndex, streamFingerprint: description.streamFingerprint,
    action: RESOLVE_TIMECODE_ACTION, runtimeIdentity: REGULAR_WINDOWS_PAIR, relationshipFingerprint: description.relationshipFingerprint };
  const selected = { ...request, omissionRequestIds: [grant.id] };
  const assessment = assessRemux({ ...before, request: selected, resolveOmission: () => grant });
  assert.equal(assessment.status, 'qualification-required');
  assert.deepEqual(getRemuxAssessmentSource(assessment).stream_groups.length, 1);
  assert.deepEqual(assessment.expectedOutput.streams.map(row => row.inputIndex), [0, 1]);
  assert.equal(assessment.expectedOutput.relationships.removedTimecode.streamIndex, 2);
  assert.equal(assessment.expectedOutput.streams[0].metadata.preserved.timecode, undefined);
  assert.equal(assessment.expectedOutput.streams[0].metadata.preserved.title, 'Keep this title');
  assert.equal(assessment.expectedOutput.metadata.preserved.TIMECODE, undefined);
  const otherLabel = structuredClone(probe);
  otherLabel.format.tags.TIMECODE = '02:00:00:00';
  const extra = await observeResolveRemuxConsent({ ...input, probe: otherLabel, target: 'mp4', runtimeIdentity: REGULAR_WINDOWS_PAIR });
  assert.throws(() => assessRemux({ ...before, probe: otherLabel, resolveTimecodeObservation: extra }),
    { code: 'REMUX_RESOLVE_TIMECODE_EVIDENCE' });
  for (const patch of [{ identityRevision: 2 }, { draftRevision: 2 }, { fileId: 'other' }, { target: 'mov' }, { streamIndex: 1 },
    { action: 'omit-stream', runtimeIdentity: undefined, relationshipFingerprint: undefined }, { runtimeIdentity: '2'.repeat(64) },
    { relationshipFingerprint: '3'.repeat(64) }]) {
    const altered = Object.fromEntries(Object.entries({ ...grant, ...patch }).filter(([, value]) => value !== undefined));
    assert.equal(assessRemux({ ...before, request: selected, resolveOmission: () => altered }).status, 'blocked');
  }
  assert.equal(assessRemux({ probe, sourceFingerprint, request: selected, resolveOmission: () => grant }).status, 'blocked');
  const output = path.join(path.dirname(input.file), 'prospective.mp4');
  const outputId = 'f857e306-88e6-481c-9a7b-2678e48e9b28';
  assert.throws(() => buildRemuxQualificationArgs({ assessment, input: input.file, output, outputId }), { code: 'REMUX_NOT_PLANNABLE' });
  const operations = new RemuxOperations({ runtimeIdentity: REGULAR_WINDOWS_PAIR, policyIdentity: 'resolve-test',
    policies: [{ id: 'resolve-lab', inputFamily: 'isobmff', target: 'mp4', runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false,
      verificationMethod: RESOLVE_TIMECODE_METHOD, sourceEnvelope: RESOLVE_TIMECODE_ENVELOPE, evidenceIds: ['resolve-test'] }] });
  const plan = operations.prepare({ assessment, request: selected, input: input.file, output, outputId, sourceIdentity: input.identity });
  assert.equal(plan.sourceEnvelope, RESOLVE_TIMECODE_ENVELOPE);
  const { EncoderService } = require('../src/encoder-service.cjs');
  const fileId = selected.fileId;
  const ready = { id: fileId, status: 'ready', outputName: 'prospective.mp4' };
  const entry = { remux: true, remuxRequest: selected, remuxAssessment: assessment, operationPlan: plan, preparedPlanId: 'a4661281-35b9-42b4-8ea5-9c77bb29d023' };
  const owner = { id: entry.preparedPlanId, operation: 'remux', entries: new Map([[fileId, entry]]), remuxGrants: new Map(),
    draft: { snapshot: () => ({ revision: selected.draftRevision }) } };
  entry.remuxOwner = owner;
  const start = { plan: owner, state: { phase: 'ready', items: [ready] }, requireIdle() {}, requirePreparedEncodeControls() {},
    requireNativeStart() { assert.fail('A missing Resolve grant must stop before queueing'); } };
  assert.throws(() => EncoderService.prototype.startBatch.call(start, { planId: owner.id, fileIds: [fileId] }),
    { code: 'REMUX_OMISSION_STALE' });
  assert.equal(ready.status, 'ready');
  assert.equal(plan.verificationMethod, RESOLVE_TIMECODE_METHOD);
  const { REGULAR_WINDOWS_REMUX_POLICIES } = require('../src/remux-catalog.cjs');
  const stock = new RemuxOperations({ runtimeIdentity: REGULAR_WINDOWS_PAIR, policyIdentity: 'current-stock', policies: REGULAR_WINDOWS_REMUX_POLICIES });
  assert.equal(operations.allowsResolveTimecode('mp4', '60/1'), false);
  assert.equal(stock.allowsResolveTimecode('mp4'), true);
  assert.equal(stock.allowsResolveTimecode('mp4', '60/1'), true);
  assert.equal(stock.allowsResolveTimecode('mp4', '60000/1001'), false);
  assert.equal(stock.allowsResolveTimecode('mov', '60/1'), false);
  const stockPlan = stock.prepare({ assessment, request: selected, input: input.file, output, outputId, sourceIdentity: input.identity });
  assert.equal(stockPlan.sourceEnvelope, RESOLVE_TIMECODE_ENVELOPE);
  assert.deepEqual(stockPlan.args, plan.args);
  assert.deepEqual(plan.args.flatMap((value, index) => value === '-map' ? [plan.args[index + 1]] : []), ['0:0', '0:1']);
  for (const [option, expected] of [['-movie_timescale', '15360'], ['-video_track_timescale', '15360'],
    ['-metadata:s:0', 'timecode='], ['-metadata', 'TIMECODE='], ['-write_tmcd', '0'], ['-use_editlist', '1']]) {
    assert.ok(plan.args.some((value, index) => value === option && plan.args[index + 1] === expected), option);
  }
});

test('only the recorded QuickTime geometry, effective AAC and linked 24 fps clock enter classification', async t => {
  const { normalizeProbe } = require('../src/inspection.cjs');
  const { describeQuicktime24 } = require('../src/remux-resolve-timecode.cjs');
  const { observeResolveRemuxConsent } = require('../src/remux-resolve-consent.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const input = probe();
  input.format.size = '183062724';
  input.format.start_time = '0.000000';
  input.format.tags = { major_brand: 'qt  ' };
  const [video, audio, timed] = input.streams;
  Object.assign(video, { r_frame_rate: '24/1', avg_frame_rate: '24/1', time_base: '1/12288', nb_frames: '33122',
    duration_ts: 16958464, start_pts: 0, tags: { timecode: '01:00:00:00' },
    extradata_hash: 'SHA256:44b20b5799ba8af50d30bc2efa55cf3d213504ad55817b07f08e7cf66af422c3' });
  Object.assign(audio, { nb_frames: '64692', duration_ts: 66244608,
    extradata_hash: 'SHA256:b65f22439176f7827a0d82a66b34477888f0287450985d8e3dc836d7e32ce79b' });
  Object.assign(timed, { time_base: '1/12288', duration_ts: 16958464, tags: { timecode: '01:00:00:00' } });
  const description = describeQuicktime24(normalizeProbe(input));
  assert.deepEqual(description.videoClock, { rate: 24, scale: 12288, step: 512 });
  assert.ok(Object.isFrozen(description.videoClock));
  for (const change of [
    value => { value.format.tags.major_brand = 'isom'; },
    value => { value.streams[0].avg_frame_rate = '24000/1001'; },
    value => { value.streams[0].color_range = 'pc'; },
    value => { value.streams[1].channels = 3; },
    value => { value.streams[1].duration_ts++; },
    value => { value.streams[1].extradata_hash = hash(aacConfig); value.streams[1].extradata_hash += '0'; },
    value => { value.streams[2].tags.timecode = '01:00:00:01'; },
    value => { value.stream_groups = []; },
  ]) {
    const changed = structuredClone(input);
    change(changed);
    assert.equal(describeQuicktime24(normalizeProbe(changed)), null);
  }
  const create = await fixture(t);
  const other = await create('different-quicktime.mov', nativeFile());
  const normalized = normalizeProbe(input);
  await assert.rejects(observeResolveRemuxConsent({ ...other, probe: normalized, target: 'mp4', runtimeIdentity: REGULAR_WINDOWS_PAIR }),
    { code: 'REMUX_RESOLVE_TIMECODE_EVIDENCE', message: /outside its measured evidence/ });
});

test('the 24 fps Resolve admission uses a distinct catalog ID and cannot replace 30 or 60 fps evidence', () => {
  const { RemuxOperations } = require('../src/remux-operation.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const { REGULAR_WINDOWS_REMUX_POLICIES } = require('../src/remux-catalog.cjs');
  const { RESOLVE_TIMECODE_ENVELOPE } = require('../src/remux-resolve-consent.cjs');
  const route = REGULAR_WINDOWS_REMUX_POLICIES.find(p => p.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE);
  const create = policy => new RemuxOperations({ runtimeIdentity: REGULAR_WINDOWS_PAIR, policyIdentity: 'quicktime-24-test', policies: [policy] });
  const { resolve24EvidenceId, ...without24 } = route;
  const first = create({ ...without24, evidenceIds: route.evidenceIds.filter(id => id !== resolve24EvidenceId) });
  assert.equal(first.allowsResolveTimecode('mp4', '24/1'), false);
  assert.equal(first.allowsResolveTimecode('mp4', '30/1'), true);
  assert.equal(first.allowsResolveTimecode('mp4', '60/1'), true);
  assert.throws(() => create({ ...route, resolve24EvidenceId: route.resolve60EvidenceId }), /own distinct retained evidence/);
  const second = create({ ...route, resolve24EvidenceId: 'reviewed-quicktime-twenty-four',
    evidenceIds: [...route.evidenceIds, 'reviewed-quicktime-twenty-four'] });
  assert.equal(second.allowsResolveTimecode('mp4', '24/1'), true);
  assert.equal(second.allowsResolveTimecode('mov', '24/1'), false);
  assert.equal(second.allowsResolveTimecode('mp4', '24000/1001'), false);
});
