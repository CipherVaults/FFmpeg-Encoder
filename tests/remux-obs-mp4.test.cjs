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
const { assessRemux, remuxVerificationDescription } = require('../src/remux-contract.cjs');
const { fingerprintRemuxSourceIdentity } = require('../src/remux-operation.cjs');
const { remuxProbeFingerprint, validateRemuxMediaQualification } = require('../src/remux-validation.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { REGULAR_WINDOWS_REMUX_POLICIES, REMUX_POLICIES } = require('../src/remux-catalog.cjs');
const { AUDIO_RATE, AAC_UNIT, AAC_PRIMING, MAX_DURATION_MS, MAX_SOURCE_BYTES, VIDEO_SCALE,
  VIDEO_DURATION, MOVIE_SCALE, METHOD, compileClock } = require('../src/remux-obs-mp4-clock.cjs');
const { ENVELOPE, observeSource, requireObservation, writeFrameWitness, locateMoov } = require('../src/remux-obs-mp4.cjs');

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
async function source(t, { audioPositions = audioMs, audioEnabled = 1, nativeDefault = 0, probeDefault = nativeDefault, generated = false } = {}) {
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE(segmentMs);
  const track = (number, type, codec, config, fields) => joined(0xae,
    [u(0xd7, number), u(0x73c5, number), u(0x83, type), s(0x86, codec), element(0x63a2, config), ...fields]);
  const bytes = streamingFile([
    joined(0x1549a966, [u(0x2ad7b1, 1_000_000), element(0x4489, duration)]),
    joined(0x1654ae6b, [
      track(1, 1, 'V_MPEGH/ISO/HEVC', videoConfig, [u(0x88, 1), u(0x23e383, VIDEO_DURATION * 2)]),
      track(2, 2, 'A_AAC', audioConfig, [u(0xb9, audioEnabled), u(0x88, nativeDefault), u(0x56aa, 44_000_000), u(0x23e383, 21_333_333)]),
    ]),
    cluster([...videoMs.map((time, index) => block(1, time, index, index === 0)),
      ...audioPositions.map((time, index) => block(2, time, index, true))]),
  ], false);
  const file = await owned(t, 'clock.mkv', bytes);
  const choice = { profileId: 'h265-nvidia', preset: 'p7', quality: 29 };
  const { codec, backend, encoder, qualityMode, args: encoderArgs } = describeRecipe(choice);
  const generation = { version: 1, ...choice, codec, backend, encoder, qualityMode, encoderArgs, bitDepth: 8,
    appVersion: '0.7.0-alpha.1', createdAt: '2026-01-01T00:00:00.000Z' };
  const probe = {
    format: { format_name: 'matroska,webm', duration: '0.105000', size: String(bytes.length), nb_streams: 2,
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
