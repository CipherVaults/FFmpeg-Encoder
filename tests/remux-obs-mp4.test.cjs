'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { cluster, element, streamingFile, uint } = require('./helpers/ebml-fixture.cjs');
const { describeRecipe } = require('../src/media.cjs');
const { classifyMarker, provenanceArgs } = require('../src/provenance.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { readNativeMetadata, ancestor } = require('../src/remux-native-reader.cjs');
const { createStage, sealStage } = require('../src/outputs.cjs');
const { atom } = require('./helpers/mov-fixture.cjs');
const { assessRemux, remuxVerificationDescription } = require('../src/remux-contract.cjs');
const { RemuxOperations, fingerprintRemuxSourceIdentity } = require('../src/remux-operation.cjs');
const { remuxProbeFingerprint, validateRemuxMediaQualification } = require('../src/remux-validation.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { REGULAR_WINDOWS_REMUX_POLICIES, REGULAR_WINDOWS_REMUX_POLICY_ID, REMUX_POLICIES } = require('../src/remux-catalog.cjs');
const { EVIDENCE_BUDGET, EXECUTION_BUDGET_MS } = require('../src/operation-controls.cjs');
const { AUDIO_RATE, AAC_UNIT, AAC_PRIMING, MAX_DURATION_MS, MAX_SOURCE_BYTES, VIDEO_SCALE,
  VIDEO_DURATION, MOVIE_SCALE, METHOD, compileClock } = require('../src/remux-obs-mp4-clock.cjs');
const { ENVELOPE, observeSource, requireObservation, writeFrameWitness, locateMoov, planRestoration, verifyObsMovieTiming } =
  require('../src/remux-obs-mp4.cjs');

const videoMs = [0, 50, 17, 33, 67, 83];
const audioMs = [0, 21, 43, 64, 85];
const segmentMs = 105;
const oldId = '00000000-0000-4000-8000-000000000001';
const newId = '00000000-0000-4000-8000-000000000002';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const videoConfig = Buffer.from([1, 1, 0x60, 0]);
const audioConfig = Buffer.from([0x11, 0x90]);
const u = (id, value) => element(id, uint(value));
const s = (id, text) => element(id, Buffer.from(text));
const joined = (id, items) => element(id, Buffer.concat(items));

async function owned(t, name, bytes) {
  const temp = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(temp, 'remux-obs-mp4-'));
  const file = path.join(directory, name);
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(directory);
  });
  if (bytes) await fs.writeFile(file, bytes, { flag: 'wx' });
  return file;
}

function block(track, time, ordinal, key) {
  const bytes = Buffer.from([128 + track, 0, 0, key ? 0x80 : 0, ordinal]);
  bytes.writeInt16BE(time, 1);
  return element(0xa3, bytes);
}

function markerTags(args) {
  return Object.fromEntries(args.flatMap((value, index) => {
    if (value !== '-metadata') return [];
    const [key, ...parts] = args[index + 1].split('=');
    return [[key, parts.join('=')]];
  }));
}

// Minimal owned headers and inert one-byte payloads. The supplied probe is
// synthetic. No tool or decoder is invoked by these parser and contract checks.
async function source(t, { audioPositions = audioMs, videoPositions = videoMs, durationMs = segmentMs,
  audioEnabled = 1, nativeDefault = 0, probeDefault = nativeDefault, generated = false } = {}) {
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE(durationMs);
  const track = (number, type, codec, config, fields) => joined(0xae,
    [u(0xd7, number), u(0x73c5, number), u(0x83, type), s(0x86, codec), element(0x63a2, config), ...fields]);
  const bytes = streamingFile([
    joined(0x1549a966, [u(0x2ad7b1, 1_000_000), element(0x4489, duration)]),
    joined(0x1654ae6b, [
      track(1, 1, 'V_MPEGH/ISO/HEVC', videoConfig, [u(0x88, 1), u(0x23e383, VIDEO_DURATION * 2)]),
      track(2, 2, 'A_AAC', audioConfig, [u(0xb9, audioEnabled), u(0x88, nativeDefault), u(0x56aa, 44_000_000), u(0x23e383, 21_333_333)]),
    ]),
    cluster([...videoPositions.map((time, index) => block(1, time, index, index === 0)),
      ...audioPositions.map((time, index) => block(2, time, index, true))]),
  ], false);
  const file = await owned(t, 'clock.mkv', bytes);
  const choice = { profileId: 'h265-nvidia', preset: 'p7', quality: 29 };
  const { codec, backend, encoder, qualityMode, args: encoderArgs } = describeRecipe(choice);
  const generation = { version: 1, ...choice, codec, backend, encoder, qualityMode, encoderArgs, bitDepth: 8,
    appVersion: '0.7.0-alpha.1', createdAt: '2026-01-01T00:00:00.000Z' };
  const probe = {
    format: { format_name: 'matroska,webm', duration: (durationMs / 1000).toFixed(6), size: String(bytes.length), nb_streams: 2,
      tags: generated ? markerTags(provenanceArgs(oldId, generation)) : {} },
    chapters: [], programs: [], stream_groups: [],
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p',
        width: 1920, height: 1080, coded_width: 1920, coded_height: 1088, time_base: '1/1000', start_pts: 0,
        avg_frame_rate: '60/1', r_frame_rate: '60/1', color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709',
        color_primaries: 'bt709', chroma_location: 'left', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9',
        disposition: { default: 1 }, extradata_hash: 'SHA256:' + hash(videoConfig) },
      { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp',
        sample_rate: String(AUDIO_RATE), channels: 2, channel_layout: 'stereo', time_base: '1/1000',
        start_pts: 0, initial_padding: AAC_PRIMING, seek_preroll: AAC_UNIT, extradata_size: audioConfig.length,
        disposition: { default: probeDefault }, extradata_hash: 'SHA256:' + hash(audioConfig) },
    ],
  };
  return { file, identity: await readSourceIdentity(file), probe, evidenceId: 'owned-synthetic-obs-clock' };
}

test('OBS MP4 observes exact native reordered video and AAC block positions', async t => {
  const input = await source(t);
  const observed = await observeSource(input);
  const { clock } = requireObservation(observed, input.identity);
  const pts = videoMs.map(value => value * VIDEO_SCALE / 1000);
  assert.deepEqual(clock.videoPts, pts);
  assert(pts[1] > pts[2], 'The original block order contains reordered video.');
  assert.equal(observed.videoPackets, videoMs.length);
  assert.equal(observed.sampleFrames, audioMs.length * AAC_UNIT - AAC_PRIMING);
  assert.equal(observed.movieEnd, segmentMs * MOVIE_SCALE / 1000);
  assert.equal(observed.tail, 8_000_001);
  assert(clock.videoPts.every((value, index) => value - index * VIDEO_DURATION + clock.lead >= VIDEO_DURATION));
  assert.throws(() => requireObservation({ ...observed }), { code: 'REMUX_OBS_MP4_UNQUALIFIED' });
});

test('OBS MP4 refuses AAC drift, a disabled audio track, and inconsistent physical default', async t => {
  for (const options of [{ audioPositions: [0, 21, 44, 64, 85] }, { audioEnabled: 0 }, { probeDefault: 1 }]) {
    await assert.rejects(observeSource(await source(t, options)), { code: 'REMUX_OBS_MP4_UNQUALIFIED' });
  }
});

test('OBS MP4 clock limits apply before a large source or overlong recording is opened', async t => {
  const input = await source(t);
  assert.throws(() => compileClock({ videoMs, audioMs, segmentMs: MAX_DURATION_MS + 1 }), { code: 'REMUX_OBS_MP4_UNQUALIFIED' });
  const missingFile = path.join(path.dirname(input.file), "never-opened.mkv");
  await assert.rejects(observeSource({ ...input, file: missingFile, identity: { ...input.identity, size: BigInt(MAX_SOURCE_BYTES) + 1n } }),
    { code: 'REMUX_OBS_MP4_LIMIT' });
  const probe = structuredClone(input.probe);
  probe.format.duration = String((MAX_DURATION_MS + 1) / 1000);
  await assert.rejects(observeSource({ ...input, probe }), { code: 'REMUX_OBS_MP4_LIMIT' });
});

const shortTails = [
  { video: 91, audio: 72, durationMs: 1536, tail: 29_000_001 },
  { video: 1428, audio: 1117, durationMs: 23829, tail: 44_000_001 },
];

function obsFixtureClocks({ video, audio, durationMs }) {
  return { videoPositions: Array.from({ length: video }, (_, index) => Math.floor(index * 1000 / 60)),
    audioPositions: Array.from({ length: audio }, (_, index) => Math.floor((index * AAC_UNIT + 24) / 48)), durationMs };
}

test('longer OBS tail requires the exact untrimmed AAC declaration and remains shorter than two frames', async t => {
  const refused = { code: 'REMUX_OBS_MP4_UNQUALIFIED', message: /qualified video-led terminal edit/ };
  for (const row of shortTails) {
    const sourceClocks = obsFixtureClocks(row);
    const observed = await observeSource(await source(t, sourceClocks));
    assert.deepEqual([observed.videoPackets, observed.audioPackets, observed.movieEnd, observed.tail],
      [row.video, row.audio, row.durationMs * 1_500_000, row.tail]);
    for (const wrong of [row.durationMs - 1, row.durationMs + 1]) {
      await assert.rejects(observeSource(await source(t, { ...sourceClocks, durationMs: wrong })), refused);
    }
  }
  const exact = obsFixtureClocks(shortTails[1]);
  const compile = (pictures, declared) => compileClock({ videoMs: pictures, audioMs: exact.audioPositions, segmentMs: declared });
  assert.throws(() => compile(exact.videoPositions, 23792), refused, 'Declared movie ends before the physical video track');
  const earlier = exact.videoPositions.map((value, index) => index > 1200 ? value - 5 : value);
  assert.throws(() => compile(earlier, exact.durationMs), refused, 'Exact AAC declaration alone cannot exceed the two-frame tail cap');
  const audioLed = exact.videoPositions.map((value, index) => index > 1200 ? value - 15 : value);
  assert.throws(() => compile(audioLed, exact.durationMs), refused, 'An audio-led timeline stays outside the permitted case');
});

function inertMuxBeforeRestoration(clock) {
  function container(type, entries) { return atom(type, Buffer.concat(entries)); }
  function durationBox(type, ticks, scale, trackId) {
    const body = Buffer.alloc(40);
    body[0] = 1;
    if (trackId) {
      body.writeUIntBE(3, 1, 3);
      body.writeUInt32BE(trackId, 20);
      body.writeBigUInt64BE(BigInt(ticks), 28);
    } else {
      body.writeUInt32BE(scale, 20);
      body.writeBigUInt64BE(BigInt(ticks), 24);
    }
    return atom(type, body);
  }
  const tracks = [false, true].map((audio, index) => {
    const handler = Buffer.alloc(24), edit = Buffer.alloc(28), timing = Buffer.alloc(16);
    const packets = audio ? clock.audioPackets : clock.videoPackets;
    const bound = audio ? clock.audioEnd : clock.videoEnd, step = audio ? AAC_UNIT : VIDEO_DURATION;
    handler.write(audio ? 'soun' : 'vide', 8);
    edit[0] = 1;
    edit.writeUInt32BE(1, 4);
    edit.writeBigUInt64BE(BigInt(bound), 8);
    edit.writeBigInt64BE(BigInt(audio ? AAC_PRIMING : clock.lead), 16);
    edit.writeUInt32BE(65536, 24);
    timing.writeUInt32BE(1, 4);
    timing.writeUInt32BE(packets, 8);
    timing.writeUInt32BE(step, 12);
    return container('trak', [durationBox('tkhd', bound, null, index + 1), container('edts', [atom('elst', edit)]),
      container('mdia', [atom('hdlr', handler), durationBox('mdhd', packets * step, audio ? AUDIO_RATE : VIDEO_SCALE),
        container('minf', [container('stbl', [atom('stts', timing)])])])]);
  });
  return Buffer.concat([atom('ftyp', Buffer.from('isom')), atom('free', Buffer.alloc(0)), atom('mdat', Buffer.from('inert')),
    container('moov', [durationBox('mvhd', clock.videoEnd, MOVIE_SCALE), ...tracks])]);
}

test('OBS restoration and the native verifier bind exact movie edits and track durations for both longer tails', async t => {
  for (const row of shortTails) {
    const input = await source(t, obsFixtureClocks(row));
    const witnessed = await observeSource(input), { clock } = requireObservation(witnessed);
    const stage = await createStage(await fs.realpath(os.tmpdir()));
    t.after(async () => { await fs.unlink(stage.file); await fs.rmdir(stage.directory); });
    const original = inertMuxBeforeRestoration(clock);
    await fs.writeFile(stage.file, original, { flag: 'wx' });
    await sealStage(stage);
    const correction = await planRestoration(stage, witnessed, undefined, 64 * 1024);
    assert.equal(correction.bytes, original.length + 20);
    assert.deepEqual(await fs.readFile(stage.file), original);
    const corrected = Buffer.concat([original.subarray(0, correction.prefixBytes), correction.tail]);
    const read = (name, bytes, withMetadata) => owned(t, name, bytes).then(file =>
      readNativeMetadata({ file, family: 'isobmff', withMetadata }));
    const check = meta => verifyObsMovieTiming(meta, clock, { id: '2', disposition: { default: 1 } });
    const positions = await read('corrected.mp4', corrected, async meta => {
      const verified = await check(meta);
      assert.equal(verified.expectedVideoHeader, row.durationMs * 1_500_000);
      assert.equal(verified.audioTrackFlags, 3);
      const [video, audio] = verified.tracks;
      const at = (type, track) => meta.nodes.find(node => node.type === type && (!track || ancestor(node, 'trak') === track)).body;
      return [at('mvhd') + 31, at('tkhd', video) + 35, at('tkhd', audio) + 35, at('mdhd', video) + 31, at('mdhd', audio) + 31,
        at('elst', video) + 15, at('elst', video) + 35, at('elst', video) + 43, at('elst', audio) + 23, at('stts', audio) + 11];
    });
    for (const [index, position] of positions.entries()) {
      const changed = Buffer.from(corrected);
      changed[position] ^= 1;
      await assert.rejects(read('changed-' + index + '.mp4', changed, check), assert.AssertionError);
    }
  }
});

test('OBS MP4 decoded frame spool demands complete presentation and exact per-frame durations', async t => {
  const { videoPts } = compileClock({ videoMs, audioMs, segmentMs });
  const sorted = [...videoPts].sort((a, b) => a - b);
  const frame = pts => 'frame|stream_index=0|best_effort_timestamp=' + pts + '|duration=' + VIDEO_DURATION + '|interlaced_frame=0\n';
  const write = async (name, frames) => writeFrameWitness(await owned(t, name), sorted, undefined, async push => {
    const bytes = Buffer.from(frames);
    await push(bytes.subarray(0, 35));
    await push(bytes.subarray(35));
    return { stdoutCapture: { totalBytes: bytes.length } };
  });
  const exact = sorted.map(frame).join('');
  const witness = await write('exact.bin', exact);
  assert.deepEqual([witness.frames, witness.bytes], [sorted.length, sorted.length * 16]);
  assert.match(witness.sha256, /^[a-f0-9]{64}$/);
  await assert.rejects(write('decode-order.bin', videoPts.map(frame).join('')), assert.AssertionError);
  await assert.rejects(write('one-tick.bin', exact.replace('duration=' + VIDEO_DURATION, 'duration=' + (VIDEO_DURATION + 1))), assert.AssertionError);
  await assert.rejects(write('incomplete.bin', sorted.slice(0, -1).map(frame).join('')), assert.AssertionError);
});

test('OBS MP4 keeps generated-source consent and validates only the exact singleton audio disclosure', async t => {
  const input = await source(t, { generated: true });
  const witnessed = await observeSource(input);
  const assessment = assessRemux({ request: { operation: 'remux', target: 'mp4', range: null,
    fileId: 'fixture', identityRevision: 1, draftRevision: 1, omissionRequestIds: [] },
    probe: input.probe, sourceFingerprint: fingerprintRemuxSourceIdentity(input.identity), obsMp4: witnessed });
  assert.equal(assessment.status, 'qualification-required');
  assert.equal(assessment.sourceAdmission.required, 'main-bound-generated-source-authorization');
  assert.equal(assessment.sourceAdmission.marker.outputId, oldId);
  assert.equal(assessment.sourceAdmission.marker.previousGeneration.quality, 29);

  const output = structuredClone(input.probe);
  output.format.format_name = 'mov,mp4,m4a,3gp,3g2,mj2';
  output.format.tags = markerTags(provenanceArgs(newId));
  output.streams[1].disposition.default = 1;
  assert.equal(classifyMarker(output).outputId, newId);

  const digest = hash('synthetic validation receipt');
  const clockFields = ['videoPackets', 'audioPackets', 'sampleFrames', 'movieEnd', 'tail'];
  const evidence = {
    version: 1, runtimeIdentity: REGULAR_WINDOWS_PAIR, outputId: newId, complete: true, streams: [],
    sourceFingerprint: assessment.sourceFingerprint, sourceEvidenceFingerprint: assessment.sourceEvidenceFingerprint,
    outputFileSha256: digest, verificationMethod: METHOD, verificationClaim: remuxVerificationDescription(METHOD, 'matroska'),
    obsMp4Copy: {
      sourceSha256: witnessed.sourceSha256, outputSha256: digest,
      ...Object.fromEntries(clockFields.map(field => [field, witnessed[field]])),
      videoPacketSha256: digest, audioPacketSha256: digest, pcmSha256: digest,
      frameWitness: { frames: witnessed.videoPackets, bytes: witnessed.videoPackets * 16, sha256: digest },
      seek: [0, 8_500_000, 16_500_000].map(at => ({ at,
        frames: Array.from({ length: 4 }, (_, index) => ({ pts: at + index, hash: digest })) })),
      audioDisposition: { sourceEnabled: 1, sourceDefault: 0, outputTrackFlags: 3, outputDefault: 1 },
    },
  };
  const exact = { numerator: '0', denominator: '1' };
  const check = (probe = output, proof = evidence) => validateRemuxMediaQualification({
    assessment, runtimeIdentity: REGULAR_WINDOWS_PAIR, outputId: newId, cellId: 'owned-obs-mp4-fixture',
    outputProbe: probe, essenceEvidence: { ...proof, outputEvidenceFingerprint: remuxProbeFingerprint(probe) },
    maxTimestampError: exact, maxChapterError: exact,
  });
  const accepted = check();
  assert.deepEqual(accepted.errors, []);
  assert.equal(accepted.executionReady, false);
  assert.deepEqual(accepted.warnings.map(warning => warning.code), ['REMUX_OBS_MP4_SINGLETON_AUDIO_DEFAULT']);
  assert.equal(accepted.verificationClaim.interiorVideoDecoded, true);
  assert.equal(accepted.verificationClaim.completeAudioDecoded, true);
  for (const flags of [1, 2, 7]) {
    const wrong = structuredClone(evidence);
    wrong.obsMp4Copy.audioDisposition.outputTrackFlags = flags;
    assert.match(check(output, wrong).errors.join('\n'), /native default representation/);
  }
  const extraDisposition = structuredClone(output);
  extraDisposition.streams[1].disposition.forced = 1;
  assert.match(check(extraDisposition).errors.join('\n'), /dispositions changed/);
  const priorGeneration = structuredClone(output);
  const generationKey = Object.keys(input.probe.format.tags).find(key => key.endsWith('_GENERATION'));
  assert(generationKey);
  priorGeneration.format.tags[generationKey] = input.probe.format.tags[generationKey];
  assert.match(check(priorGeneration).errors.join('\n'), /Prior encode settings/);
  const reusedId = structuredClone(output);
  reusedId.format.tags = markerTags(provenanceArgs(oldId));
  assert.match(check(reusedId).errors.join('\n'), /Fresh normal application provenance/);
});

test('OBS MP4 native movie location accepts small and extended media boxes exactly', async t => {
  const box = (type, body, extended = false) => {
    const header = Buffer.alloc(extended ? 16 : 8);
    header.writeUInt32BE(extended ? 1 : header.length + body.length);
    header.write(type, 4, 'ascii');
    if (extended) header.writeBigUInt64BE(BigInt(header.length + body.length), 8);
    return Buffer.concat([header, body]);
  };
  const ftyp = box('ftyp', Buffer.from('isom')), moov = box('moov', Buffer.alloc(12));
  for (const extended of [false, true]) {
    const prefix = Buffer.concat([ftyp, ...(extended ? [] : [box('free', Buffer.alloc(0))]),
      box('mdat', Buffer.from('inert-payload'), extended)]);
    const bytes = Buffer.concat([prefix, moov]);
    const file = await owned(t, 'clock.mp4', bytes);
    const handle = await fs.open(file, 'r');
    try {
      assert.deepEqual(await locateMoov(handle, bytes.length), { offset: prefix.length, size: moov.length });
      await assert.rejects(locateMoov(handle, bytes.length - 1), { code: 'REMUX_OBS_MP4_UNQUALIFIED' });
    } finally { await handle.close(); }
  }
});

test('OBS MP4 stays in the exact regular Windows catalog envelope', () => {
  assert.equal(REMUX_POLICIES.some(row => row.verificationMethod === METHOD), false);
  const rows = REGULAR_WINDOWS_REMUX_POLICIES.filter(row => row.sourceEnvelope === ENVELOPE);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].inputFamily, rows[0].target, rows[0].runtimeIdentity, rows[0].verificationMethod],
    ['matroska', 'mp4', REGULAR_WINDOWS_PAIR, METHOD]);
  assert.equal(rows[0].allowAncillary, false);
  assert.equal(rows[0].allowRotation90, false);
});

test('OBS terminal-tail catalogue binds both measured reports and refuses predecessor plans and observations', async t => {
  const input = await source(t);
  const runtimeIdentity = REGULAR_WINDOWS_PAIR;
  const route = REGULAR_WINDOWS_REMUX_POLICIES.find(row => row.sourceEnvelope === ENVELOPE);
  const { obsLongEvidenceId, ...shortRoute } = route;
  const oldRoute = { ...shortRoute, id: 'full-remux-matroska-obs-hevc-aac-mp4-windows-9.1-prospect-v1',
    evidenceIds: shortRoute.evidenceIds.slice(2).filter(id => id !== obsLongEvidenceId) };
  const previous = new RemuxOperations({ runtimeIdentity, policies: [oldRoute],
    policyIdentity: 'full-remux-windows-9.1-obs-mp4-prospect:2026-12-02' });
  const current = new RemuxOperations({ runtimeIdentity, policies: [route], policyIdentity: REGULAR_WINDOWS_REMUX_POLICY_ID });
  const request = { operation: 'remux', target: 'mp4', range: null, fileId: 'fixture',
    identityRevision: 1, draftRevision: 1, omissionRequestIds: [] };
  const sourceIdentity = input.identity;
  const preparation = obsMp4 => {
    const assessment = assessRemux({ request, probe: input.probe, sourceFingerprint: fingerprintRemuxSourceIdentity(sourceIdentity), obsMp4 });
    return { request, assessment, sourceIdentity, input: input.file, output: path.join(path.dirname(input.file), 'saved.mp4'), outputId: newId };
  };
  const bind = plan => ({ plan, sourceIdentity, sourceProbeFingerprint: plan.sourceProbeFingerprint, settings: null,
    environment: null, runtimeIdentity, budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS });
  const previousEvidence = await previous.observeObsMp4(input);
  const previousPlan = previous.prepare(preparation(previousEvidence));
  const previousSelection = previous.select(bind(previousPlan));
  assert.throws(() => current.prepare(preparation(previousEvidence)), { code: 'REMUX_QUALIFICATION_REQUIRED' });
  const currentEvidence = await current.observeObsMp4(input);
  const currentPlan = current.prepare(preparation(currentEvidence));
  const currentBinding = bind(currentPlan);
  const currentSelection = current.select(currentBinding);
  const qualification = current.requireCurrent(currentSelection, currentBinding);
  assert.equal(qualification.policyIdentity, REGULAR_WINDOWS_REMUX_POLICY_ID);
  assert.equal(qualification.qualification.cellId, route.id);
  assert.equal(qualification.qualification.evidenceId, currentEvidence.evidenceId);
  assert.deepEqual(qualification.evidenceIds, route.evidenceIds);
  assert.notEqual(previousEvidence.evidenceId, currentEvidence.evidenceId);
  assert.notEqual(previousPlan.planFingerprint, currentPlan.planFingerprint);
  assert.throws(() => current.requireCurrent(previousSelection, bind(previousPlan)), { code: 'REMUX_OPERATION_STALE' });
  assert.throws(() => current.requireCurrent(currentSelection, bind(structuredClone(previousPlan))), { code: 'REMUX_OPERATION_STALE' });
  assert.throws(() => current.resolveInvocation(previousPlan, { output: path.join(path.dirname(input.file), 'stage.mp4') }),
    { code: 'REMUX_OPERATION_PLAN_REQUIRED' });
});
