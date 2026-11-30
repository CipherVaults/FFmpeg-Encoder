'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { createHash } = require('node:crypto');
const { ToolError } = require('./process-runner.cjs');
const { normalizeProbe } = require('./inspection.cjs');
const { resolveTimeRange } = require('./operation-contract.cjs');
const { assertOwnedEvidenceReservation } = require('./operation-storage.cjs');
const { planAacPacketRange, buildAacPacketRangeCarrier, verifyAacPacketRangeFile, PACKET_LIMIT } = require('./operation-packet-range.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { isoSeeking } = require('./remux-native-samples.cjs');
const { isoValue } = require('./remux-native-isobmff.cjs');
const { assertIdentityMatches, readFileStamp, sameStamp } = require('./source-identity.cjs');
const { describeFreshServiceStage, readSealedStageContent } = require('./outputs.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');

const WINDOWS_AAC_PACKET_RANGE = 'windows-sdr-aac-packet-range-v1';
const AAC_PACKET_RANGE_CLOCK = 'matroska-aac-packet-range';
const AAC_PACKET_RANGE_SOURCE_LIMIT = Object.freeze({ maxSourceBytes: 128 * 1024 * 1024,
  maxRecords: 20000, maxCarrierBytes: 8 * 1024 * 1024, timeoutMs: 120000 });
const SOURCE_CODE = 'PACKET_RANGE_AAC_SOURCE';
const STALE_CODE = 'PACKET_RANGE_AAC_STALE';
const CARRIER_CODE = 'PACKET_RANGE_AAC_CARRIER';
const VIDEO_RATE = 15360n, VIDEO_STEP = 512n, AUDIO_RATE = 48000n, AUDIO_STEP = 1024n;
const COLOR = Buffer.from('6e636c7800010001000100', 'hex');
const MATRIX = Buffer.from('000100000000000000000000000000000001000000000000000000000000000040000000', 'hex');
const FLAT_ATOMS = new Set(['ftyp', 'moov', 'mvhd', 'trak', 'tkhd', 'edts', 'elst', 'mdia', 'mdhd', 'hdlr',
  'minf', 'vmhd', 'smhd', 'dinf', 'dref', 'url ', 'stbl', 'stsd', 'avc1', 'avcC', 'colr', 'pasp', 'btrt',
  'stts', 'ctts', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'mp4a', 'esds', 'sgpd', 'sbgp',
  'udta', 'meta', 'ilst', '©nam', '©too', 'data', 'free', 'mdat']);
const SAMPLE_TABLES = new Set(['stsd', 'stts', 'ctts', 'stss', 'stsc', 'stsz', 'stco', 'co64', 'sgpd', 'sbgp']);
const sourcePlans = new WeakMap();
const carriers = new WeakMap();
const stageProofs = new WeakMap();
const digest = value => createHash('sha256').update(value).digest('hex');
const probeHash = probe => digest(JSON.stringify(probe));

function need(value, message, code = SOURCE_CODE) {
  if (!value) throw new ToolError(code, message);
}
function cancelled(signal) {
  need(!signal?.aborted, 'AAC packet-range work was cancelled.', 'CANCELLED');
}
function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, 'A unique native ' + type + ' is required.');
  return matches[0];
}
function integer(value) {
  need((typeof value === 'string' || Number.isSafeInteger(value)) && /^(0|[1-9]\d{0,17})$/.test(String(value)),
    'The inspected source clock or count is missing or inexact.');
  return BigInt(value);
}
function budgetOf(input) {
  const keys = ['maxSourceBytes', 'maxRecords', 'maxCarrierBytes', 'timeoutMs'];
  need(input && keys.every(key => Number.isSafeInteger(input[key]) && input[key] > 0)
    && input.maxRecords <= PACKET_LIMIT && input.maxCarrierBytes <= 32 * 1024 * 1024,
  'A finite source, record, carrier and time budget is required.');
  return Object.freeze(Object.fromEntries(keys.map(key => [key, input[key]])));
}
function readOptions(state, signal) {
  const { file, identity, budget } = state;
  return { file, identity, family: 'isobmff', signal, timeoutMs: budget.timeoutMs, maxRecords: budget.maxRecords,
    completeContent: { maxBytes: budget.maxSourceBytes, maxNodes: 4096, maxElements: 4096 } };
}
function readFields(meta) {
  const bytes = (node, start, size) => {
    need(start >= 0 && size > 0 && node.body + start + size <= node.end, 'Native field exceeds its own atom.');
    return meta.read(node.body + start, size);
  };
  const int = async (node, start, size, signed = false) => {
    const data = await bytes(node, start, size);
    if (size === 8) return signed ? data.readBigInt64BE() : data.readBigUInt64BE();
    return BigInt(signed ? data.readIntBE(0, size) : data.readUIntBE(0, size));
  };
  return { bytes, int };
}
async function timeHeader(node, int) {
  const v = Number(await int(node, 0, 1));
  const extent = (node.type === 'mvhd' ? 100 : 24) + 12 * v;
  need((v === 0 || v === 1) && node.end - node.body === extent && await int(node, 1, 3) === 0n,
    'The native time header has an unsupported version, flags or extent.');
  const offset = v ? 20 : 12;
  return { scale: await int(node, offset, 4), duration: await int(node, offset + 4, v ? 8 : 4), v };
}
async function trackEdit(node, int) {
  const v = Number(await int(node, 0, 1)), width = v ? 8 : 4;
  need((v === 0 || v === 1) && node.end - node.body === 12 + width * 2 && await int(node, 1, 3) === 0n
    && await int(node, 4, 4) === 1n && await int(node, 8 + width * 2, 4) === 65536n,
  'Each native track requires one unity-rate media edit.');
  return { duration: await int(node, 8, width), start: await int(node, 8 + width, width, true) };
}
function nativeCheck(meta, int, stream, node, check) {
  return isoValue({ r: { code: SOURCE_CODE, field: node.type, check }, n: node,
    stream, meta, target: 'matroska', integer: int });
}

async function readTrack(meta, node, stream, { bytes, int }, movie) {
  const video = stream.index === 0;
  const header = one(node.children, 'tkhd');
  const version = Number(await int(header, 0, 1));
  const shift = version ? 12 : 0;
  need((version === 0 || version === 1) && header.end - header.body === 84 + shift && await int(header, 1, 3) === 3n
    && await int(header, version ? 20 : 12, 4) === BigInt(stream.id)
    && await int(header, 32 + shift, 2) === 0n
    && await int(header, 34 + shift, 2) === (video ? 0n : 1n)
    && await int(header, 36 + shift, 2) === (video ? 0n : 256n)
    && (await bytes(header, 40 + shift, 36)).equals(MATRIX)
    && await int(header, 76 + shift, 4) === (video ? 1920n << 16n : 0n)
    && await int(header, 80 + shift, 4) === (video ? 1080n << 16n : 0n),
  'The native track ID, enablement, dimensions or playback controls differ from inspection.');
  const edit = await trackEdit(one(one(node.children, 'edts').children, 'elst'), int);
  const liveDuration = integer(stream.duration_ts);
  const scale = video ? VIDEO_RATE : AUDIO_RATE;
  need(edit.start >= 0n && edit.duration * scale === liveDuration * movie.scale
    && edit.duration === await int(header, version ? 28 : 20, version ? 8 : 4)
    && edit.duration <= movie.duration, 'The inspected track clock differs from its native movie edit.');

  const media = one(node.children, 'mdia');
  const handler = one(media.children, 'hdlr');
  need(await int(handler, 0, 8) === 0n && (await bytes(handler, 8, 4)).toString('ascii') === (video ? 'vide' : 'soun')
    && (await bytes(handler, 12, 12)).every(byte => byte === 0),
  'The native track role or media handler controls differ from inspection.');
  const clock = await timeHeader(one(media.children, 'mdhd'), int);
  need(clock.scale === scale, 'The native media time base differs from the inspected time base.');
  const minf = one(media.children, 'minf'), table = one(minf.children, 'stbl');
  const contentHeader = one(minf.children, video ? 'vmhd' : 'smhd');
  const neutral = video ? '000000010000000000000000' : '0000000000000000';
  need(contentHeader.end - contentHeader.body === neutral.length / 2
    && (await bytes(contentHeader, 0, neutral.length / 2)).toString('hex') === neutral
    && !minf.children.some(child => child.type === (video ? 'smhd' : 'vmhd')),
  'The native sound balance or video compositing controls are not neutral.');
  const ref = one(one(minf.children, 'dinf').children, 'dref');
  await nativeCheck(meta, int, stream, ref, 'iso-dref');
  await nativeCheck(meta, int, stream, one(ref.children, 'url '), 'iso-self-entry');
  const samples = one(table.children, 'stsd');
  await nativeCheck(meta, int, stream, samples, 'iso-stsd');
  const entry = one(samples.children, video ? 'avc1' : 'mp4a');
  await nativeCheck(meta, int, stream, entry, 'iso-sample-entry');
  await nativeCheck(meta, int, stream, one(entry.children, video ? 'avcC' : 'esds'), 'iso-config');
  if (video) {
    const colr = one(entry.children, 'colr'), pasp = one(entry.children, 'pasp');
    need(colr.end - colr.body === COLOR.length && (await bytes(colr, 0, COLOR.length)).equals(COLOR)
      && pasp.end - pasp.body === 8 && await int(pasp, 0, 8) === 4294967297n,
    'The native video requires the measured SDR declaration and square pixels.');
  }
  return { node, index: stream.index, trackId: Number(BigInt(stream.id)), kind: video ? 'video' : 'audio',
    selected: true, stream, liveDuration, clock, edit, table };
}

function sourceShape(probe) {
  const [video, audio] = probe.streams;
  const matches = (stream, expected) => Object.entries(expected).every(([key, value]) => String(stream?.[key]) === value);
  need(probe.streams.length === 2 && !probe.chapters.length && !probe.programs?.length && !probe.stream_groups?.length
    && probe.format.format_name === 'mov,mp4,m4a,3gp,3g2,mj2' && probe.format.tags?.major_brand === 'isom'
    && probe.streams.every(stream => !stream.side_data_list?.length && /^SHA256:[a-f0-9]{64}$/.test(stream.extradata_hash || ''))
    && matches(video, { index: '0', id: '0x1', codec_type: 'video', codec_name: 'h264', codec_tag_string: 'avc1', profile: 'High',
      width: '1920', height: '1080', pix_fmt: 'yuv420p', field_order: 'progressive', sample_aspect_ratio: '1:1',
      color_range: 'tv', color_transfer: 'bt709', color_space: 'bt709', color_primaries: 'bt709', avg_frame_rate: '30/1',
      r_frame_rate: '30/1', start_pts: '0', time_base: '1/15360' })
    && matches(audio, { index: '1', id: '0x2', codec_type: 'audio', codec_name: 'aac', codec_tag_string: 'mp4a', profile: 'LC',
      channels: '2', channel_layout: 'stereo', sample_rate: '48000', start_pts: '0', time_base: '1/48000' }),
  'This packet-range source needs the measured zero-origin 1080p30 SDR AVC and stereo AAC MP4 shape.');
  return { video, audio };
}

async function prepareAacPacketRangeSource({ file, identity, probe, requestRange, runtimeIdentity, budget, signal }) {
  need(runtimeIdentity === REGULAR_WINDOWS_PAIR && identity?.canonicalPath === file, 'Use the current reviewed Windows pair and selected file identity.');
  const normalized = normalizeProbe(probe);
  const { audio } = sourceShape(normalized);
  const state = { file, identity: Object.freeze({ ...identity }), budget: budgetOf(budget),
    probeFingerprint: probeHash(normalized), writing: false };
  const range = resolveTimeRange(normalized.mediaEvidence.streams[0], requestRange);
  need(range.kind === 'range', 'An explicit video-relative Time Range is required.');
  const observed = await readNativeMetadata({ ...readOptions(state, signal), async withMetadata(meta) {
    const fields = readFields(meta), { int, bytes } = fields;
    need([...meta.seenTypes].every(type => FLAT_ATOMS.has(type)), 'The native MP4 contains an unqualified playback structure.');
    const boxes = meta.nodes.filter(node => !node.parent);
    need(boxes.every(node => ['ftyp', 'free', 'mdat', 'moov'].includes(node.type)),
      'The native MP4 has unsupported top-level structure.');
    const ftyp = one(boxes, 'ftyp');
    need((await bytes(ftyp, 0, 4)).toString('ascii') === 'isom', 'The native MP4 does not match the measured isom envelope.');
    one(boxes, 'mdat');
    const movieBox = one(boxes, 'moov'), header = one(movieBox.children, 'mvhd');
    const movie = await timeHeader(header, int);
    const offset = movie.v ? 32 : 20;
    need(movie.scale > 0n && await int(header, offset, 4) === 65536n && await int(header, offset + 4, 2) === 256n
      && (await bytes(header, offset + 6, 10)).every(byte => byte === 0)
      && (await bytes(header, offset + 16, 36)).equals(MATRIX)
      && (await bytes(header, offset + 52, 24)).every(byte => byte === 0),
    'The native movie playback header is not neutral.');
    const nodes = movieBox.children.filter(node => node.type === 'trak');
    need(nodes.length === 2 && meta.typeCounts.get('trak') === 2, 'The native source requires exactly two movie tracks.');
    const tracks = [];
    for (const [index, node] of nodes.entries()) tracks.push(await readTrack(meta, node, normalized.streams[index], fields, movie));
    const [videoTrack, audioTrack] = tracks;
    need(movie.duration === videoTrack.edit.duration && movie.duration === audioTrack.edit.duration,
      'The movie and native track endpoints disagree.');
    const tables = new Set(tracks.map(track => track.table));
    need(meta.nodes.every(node => !SAMPLE_TABLES.has(node.type) || tables.has(node.parent)), 'A sample table does not belong to its own track.');
    const group = one(audioTrack.table.children, 'sgpd'), members = one(audioTrack.table.children, 'sbgp');
    const count = integer(audio.nb_frames);
    need(count > 1n && count <= BigInt(state.budget.maxRecords)
      && group.end - group.body === 18 && (await bytes(group, 0, 18)).toString('hex') === '01000000726f6c6c0000000200000001ffff'
      && members.end - members.body === 20 && (await bytes(members, 0, 12)).toString('hex') === '00000000726f6c6c00000001'
      && await int(members, 12, 4) === count && await int(members, 16, 4) === 1n
      && !videoTrack.table.children.some(node => node.type === 'sgpd' || node.type === 'sbgp'),
    'Only the inspected one-packet AAC roll context is supported.');
    const map = await isoSeeking({ meta, tracks, integer: int });
    const byOffset = [...map.packets].sort((a, b) => a.start - b.start);
    need(byOffset.every((row, index) => !index || row.start >= byOffset[index - 1].end), 'Two source sample extents overlap.');
    const video = map.states.get(1).packets, coded = map.states.get(2).packets;
    const videoPts = video.map(row => row.pts - videoTrack.edit.start).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    need(BigInt(video.length) === integer(videoTrack.stream.nb_frames) && video.length > 0
      && videoTrack.clock.duration === BigInt(video.length) * VIDEO_STEP && videoTrack.liveDuration === videoTrack.clock.duration
      && video.every((row, i) => row.dts === BigInt(i) * VIDEO_STEP && row.duration === VIDEO_STEP)
      && videoPts.every((pts, i) => pts === BigInt(i) * VIDEO_STEP),
    'The native AVC decode or presentation grid differs from the measured 30 fps source.');

    const extent = count * AUDIO_STEP;
    const audibleEnd = audioTrack.edit.start + audioTrack.liveDuration;
    need(BigInt(coded.length) === count && audioTrack.edit.start === AUDIO_STEP && audioTrack.clock.duration === extent
      && audibleEnd <= extent && audibleEnd > extent - AUDIO_STEP
      && coded.every((row, index) => row.pts === row.dts && row.dts === BigInt(index) * AUDIO_STEP && row.duration === AUDIO_STEP),
    'The native AAC grid, leading skip or exact terminal edit differs from the measured source.');
    const rows = coded.map((row, index) => ({
      pts: String(row.pts - audioTrack.edit.start),
      duration: String(index === coded.length - 1 ? audibleEnd - row.dts : AUDIO_STEP),
      flags: index === 0 ? 'KD_' : 'K__',
    }));
    const packetPlan = planAacPacketRange({ packets: rows, interval: { absoluteStart: range.absoluteStart, absoluteEnd: range.absoluteEnd },
      configurationSha256: audio.extradata_hash.slice(7) });
    const selected = coded.slice(packetPlan.contextPacket, packetPlan.lastPacket + 1).map(row => {
      const size = row.end - row.start;
      need(size > 0 && size <= 4096, 'A native AAC access unit exceeds its measured size bound.');
      return { offset: row.start, size };
    });
    need(selected.reduce((total, row) => total + row.size + 64, 512) <= state.budget.maxCarrierBytes,
      'The native AAC carrier would exceed its owned byte budget.');
    return { packetPlan, selected, sourceSha256: meta.contentSha256, sourceVideoFrames: video.length,
      sourceAudioSampleFrames: Number(audioTrack.liveDuration) };
  } });
  const plan = Object.freeze({ sourceSha256: observed.sourceSha256, probeFingerprint: state.probeFingerprint, range,
    audio: observed.packetPlan, sourceVideoFrames: observed.sourceVideoFrames, sourceAudioSampleFrames: observed.sourceAudioSampleFrames, runtimeIdentity });
  sourcePlans.set(plan, { ...state, selected: observed.selected });
  return plan;
}

function requireAacPacketRangeIdentity(plan, identity) {
  const original = sourcePlans.get(plan);
  need(original && sameStamp(original.identity, identity), 'The audio range must observe the exact prepared source.', STALE_CODE);
}

function requireAacPacketRangeBinding(plan, { file, requestRange, probeFingerprint, runtimeIdentity }) {
  const original = sourcePlans.get(plan);
  need(original && original.file === file && plan.runtimeIdentity === runtimeIdentity && plan.probeFingerprint === probeFingerprint
    && isDeepStrictEqual(plan.range.requested, requestRange), 'The AAC carrier plan belongs to a different source, runtime or range.', STALE_CODE);
  return plan;
}

async function requireCurrentSourceStamp(state) {
  need(sameStamp(await readFileStamp(state.file), state.identity),
    'The selected source identity changed after AAC range preparation.', STALE_CODE);
}
async function readCurrentAacSource(plan, signal, inspect) {
  const state = sourcePlans.get(plan);
  need(state, 'The original prepared AAC source plan is required.', STALE_CODE);
  await requireCurrentSourceStamp(state);
  return readNativeMetadata({ ...readOptions(state, signal), withMetadata(meta) {
    need(meta.contentSha256 === plan.sourceSha256, 'The complete source changed after AAC range preparation.', STALE_CODE);
    return inspect?.(meta, state);
  } });
}
async function requireCurrentAacPacketRangeSource(plan, signal) {
  await readCurrentAacSource(plan, signal);
  return plan;
}

async function createOwnedAacPacketRangeCarrier(plan, { storage, reservation, signal }) {
  const state = sourcePlans.get(plan);
  need(state && !state.writing, 'An AAC carrier can be created once for its original source plan.', CARRIER_CODE);
  // Set before the first yield so concurrent Start attempts cannot claim the
  // same source plan. Failure leaves its stage retained and requires Prepare.
  state.writing = true;
  await assertOwnedEvidenceReservation(storage, reservation);
  // Prepare keeps offsets and counts. Only a job with its own storage
  // reservation loads the selected payload bytes, from the fully rechecked handle.
  const accessUnits = await readCurrentAacSource(plan, signal, async (meta, source) => {
    const packets = [];
    for (const row of source.selected) packets.push(await meta.read(row.offset, row.size));
    return packets;
  });
  const { bytes, evidence } = buildAacPacketRangeCarrier(plan.audio, accessUnits, state.budget.maxCarrierBytes);
  const file = path.join(reservation.directory, 'aac-packet-range-carrier.mka');
  await assertOwnedEvidenceReservation(storage, reservation);
  cancelled(signal);
  const handle = await fs.open(file, 'wx');
  let identity;
  try {
    const opened = await handle.stat({ bigint: true });
    const named = await fs.lstat(file, { bigint: true });
    need(opened.isFile() && named.isFile() && opened.nlink === 1n && named.nlink === 1n
      && opened.dev > 0n && opened.ino > 0n && opened.dev === named.dev && opened.ino === named.ino
      && opened.birthtimeNs === named.birthtimeNs,
    'The exclusive AAC carrier is no longer at its reserved name.', CARRIER_CODE);
    await assertOwnedEvidenceReservation(storage, reservation);
    await handle.writeFile(bytes, { signal });
    await handle.sync();
    identity = await readFileStamp(file);
    const held = await handle.stat({ bigint: true });
    need(identity.dev === String(held.dev) && identity.ino === String(held.ino) && held.size === BigInt(bytes.length),
      'The written AAC carrier changed before seal.', CARRIER_CODE);
  } finally { await handle.close(); }
  const token = Object.freeze({});
  carriers.set(token, { plan, storage, reservation, file, identity, evidence, used: false });
  await requireCurrentAacPacketRangeCarrier(plan, token, signal);
  return token;
}

async function requireCurrentAacPacketRangeCarrier(plan, token, signal) {
  const carrier = carriers.get(token);
  need(carrier?.plan === plan, 'Use the original owned AAC carrier for this job.', CARRIER_CODE);
  await assertOwnedEvidenceReservation(carrier.storage, carrier.reservation);
  assertIdentityMatches(carrier.identity, await readFileStamp(carrier.file), {
    stage: 'aac-range-carrier', message: 'The owned AAC carrier changed.',
  });
  const { budget } = sourcePlans.get(plan);
  await verifyAacPacketRangeFile({ file: carrier.file, identity: carrier.identity, evidence: carrier.evidence,
    audioTrackNumber: '1', stageSha256: carrier.evidence.sha256, maxBytes: budget.maxCarrierBytes, maxRecords: budget.maxRecords,
    timeoutMs: budget.timeoutMs, signal });
}

async function consumeAacPacketRangeCarrier(plan, token, { stage, outputFolder, signal }) {
  const carrier = carriers.get(token);
  need(carrier?.plan === plan && !carrier.used, 'The AAC invocation needs the original unused carrier.', CARRIER_CODE);
  describeFreshServiceStage(stage, outputFolder);
  carrier.used = true;
  carrier.stage = stage;
  await requireCurrentAacPacketRangeCarrier(plan, token, signal);
  await requireCurrentSourceStamp(sourcePlans.get(plan));
  cancelled(signal);
  return carrier.file;
}

async function verifyAacPacketRangeStage(plan, token, { stage, maxBytes, signal, verifyVideo = false }) {
  const carrier = carriers.get(token);
  need(carrier?.plan === plan && carrier.used && carrier.stage === stage
    && Number.isSafeInteger(maxBytes) && maxBytes > 0,
  'The exact sealed stage from the prepared AAC job and its budget are required.', CARRIER_CODE);
  const current = await readFileStamp(stage.file);
  need(BigInt(current.size) <= BigInt(maxBytes), 'The completed stage exceeds its owned proof budget.', CARRIER_CODE);
  const seal = await readSealedStageContent(stage, { signal });
  assertIdentityMatches(current, seal.identity, { stage: 'aac-range-stage', message: 'The AAC output changed before native proof.' });
  const { budget } = sourcePlans.get(plan);
  const native = await verifyAacPacketRangeFile({ file: stage.file, identity: seal.identity, stageSha256: seal.sha256,
    maxBytes, evidence: carrier.evidence, audioTrackNumber: '2', timeoutMs: budget.timeoutMs, maxRecords: budget.maxRecords, signal,
    ...(verifyVideo ? { videoRange: plan.range } : {}) });
  const proof = Object.freeze({ ...native, identity: Object.freeze({ ...seal.identity }) });
  stageProofs.set(proof, { plan, file: stage.file });
  return proof;
}

function requireAacPacketRangeStageProof(plan, proof, file) {
  const binding = stageProofs.get(proof);
  need(binding?.plan === plan && sourcePlans.has(plan) && proof.video
    && (file === undefined || file === binding.file), 'Use the complete proof from the exact sealed packet-range stage.', CARRIER_CODE);
  return proof;
}

module.exports = { prepareAacPacketRangeSource, requireAacPacketRangeBinding, requireAacPacketRangeIdentity, requireCurrentAacPacketRangeSource,
  createOwnedAacPacketRangeCarrier, consumeAacPacketRangeCarrier, requireCurrentAacPacketRangeCarrier, verifyAacPacketRangeStage, requireAacPacketRangeStageProof,
  WINDOWS_AAC_PACKET_RANGE, AAC_PACKET_RANGE_CLOCK, AAC_PACKET_RANGE_SOURCE_LIMIT };
