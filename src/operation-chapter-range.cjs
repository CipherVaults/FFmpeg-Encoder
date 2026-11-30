'use strict';

const { createHash } = require('node:crypto');
const { isDeepStrictEqual, TextDecoder } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ToolError } = require('./process-runner.cjs');
const { normalizeProbe } = require('./inspection.cjs');
const { resolveTimeRange } = require('./operation-contract.cjs');
const { clipChapters } = require('./operation-chapters.cjs');
const { readMatroskaProbeChapters } = require('./operation-chapter-probe.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { readFileStamp, sameStamp } = require('./source-identity.cjs');
const { assertOwnedEvidenceReservation } = require('./operation-storage.cjs');
const { describeFreshServiceStage, readSealedStageContent } = require('./outputs.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');

const WINDOWS_CHAPTER_RANGE = 'windows-flat-chapter-range-v1';
const WINDOWS_CHAPTER_FLAC_RANGE = 'windows-flat-chapter-flac-range-v1';
const FLAC_SAMPLE_RATE = 48000;
const FLAC_SAMPLES_PER_MS = 48;
const FLAC_BLOCK_SAMPLES = 4096;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_EXTENT_MS = 120000;
const NS_PER_MS = 1000000n;
const MAX_UID = (1n << 63n) - 1n;
const MAX_CHAPTERS = 32;
const MAX_TITLE_BYTES = 384;
const CODE = 'ENCODE_CHAPTER_RANGE_UNQUALIFIED';
const plans = new WeakMap(), carriers = new WeakMap(), proofs = new WeakMap();
const sha = value => createHash('sha256').update(value).digest('hex');
const need = (ok, message, code = CODE) => { if (!ok) throw new ToolError(code, message); };

function scope(parent, names) {
  need(parent.children.every(child => names.includes(child.name)), 'Unqualified native chapter or track control.');
}
function only(parent, name, optional = false) {
  const nodes = parent.children.filter(node => node.name === name);
  need(nodes.length === 1 || optional && nodes.length === 0, 'Missing or ambiguous native ' + name + '.');
  return nodes[0];
}

const roundFlacTicks = samples => Math.floor((samples + 24) / FLAC_SAMPLES_PER_MS);

function matchesFlacTerminalDuration(duration, samples, defaultSamples) {
  const ticks = roundFlacTicks(samples);
  return ticks > 0 && (duration === ticks || duration === null && ticks === roundFlacTicks(defaultSamples));
}

function isChapterFlacStream(stream) {
  return stream?.index === 1 && stream.codec_type === 'audio' && stream.codec_name === 'flac'
    && stream.sample_fmt === 's16' && stream.sample_rate === '48000' && stream.channels === 2
    && stream.channel_layout === 'stereo' && stream.time_base === '1/1000';
}

function requireChapterFlacFrame(clock, ordinal, cursor, samples, tick, position, size, phase = 0) {
  const block = clock.blocks[ordinal], last = ordinal === clock.blocks.length - 1;
  need(block && Number.isSafeInteger(samples) && samples >= 1 && samples <= 65535
    && Number.isSafeInteger(cursor) && cursor >= 0 && cursor + samples <= clock.sampleCount
    && tick === block.tick && block.tick === roundFlacTicks(cursor + phase)
    && position === block.position && size === block.size
    && (last ? cursor + samples === clock.sampleCount
      && matchesFlacTerminalDuration(block.duration, samples, clock.defaultSamples)
      : cursor + samples < clock.sampleCount && block.duration === null && samples === clock.defaultSamples),
  'A decoded FLAC block differs from the exact native sample clock.', 'ENCODE_CHAPTER_FLAC_CLOCK');
}

function requireChapterFlacPrepareFrames(clock, raw) {
  let frames;
  try { ({ frames } = JSON.parse(raw)); } catch { throw new ToolError(CODE, 'The complete source FLAC frame transcript was invalid.'); }
  need(Array.isArray(frames) && frames.length === clock.blocks.length, 'The complete decoded source FLAC transcript is required.');
  let cursor = 0;
  for (const [ordinal, frame] of frames.entries()) {
    need(frame?.media_type === 'audio' && frame.stream_index === 1 && frame.side_data_list === undefined
      && frame.sample_fmt === 's16' && frame.channels === 2 && frame.channel_layout === 'stereo',
      'Only the selected FLAC stream and its ordinary decoded frames are qualified.');
    requireChapterFlacFrame(clock, ordinal, cursor, frame.nb_samples, frame.pts, Number(frame.pkt_pos), Number(frame.pkt_size));
    cursor += frame.nb_samples;
  }
}

async function observeChapterFlac(track, videoUid, packets, { number, text, bytes }) {
  scope(track, ['TrackNumber', 'TrackUID', 'FlagLacing', 'Language', 'FlagDefault', 'FlagForced', 'FlagEnabled',
    'CodecID', 'TrackType', 'DefaultDuration', 'Audio', 'MaxBlockAdditionID', 'CodecPrivate', 'CRC-32', 'Void']);
  const uid = await number(track, 'TrackUID');
  need(uid > 0n && uid !== videoUid && await number(track, 'TrackNumber') === 2n && await number(track, 'TrackType') === 2n
    && await number(track, 'FlagLacing') === 0n && await text(track, 'CodecID', 16) === 'A_FLAC'
    && (!only(track, 'Language', true) || await text(track, 'Language', 3) === 'und')
    && (!only(track, 'FlagEnabled', true) || await number(track, 'FlagEnabled') === 1n)
    && (!only(track, 'MaxBlockAdditionID', true) || await number(track, 'MaxBlockAdditionID') === 0n),
  'Only the measured enabled second native FLAC track is qualified.');
  for (const name of ['FlagDefault', 'FlagForced']) {
    if (only(track, name, true)) need(await number(track, name) <= 1n, 'Invalid native FLAC disposition.');
  }
  const audio = only(track, 'Audio');
  scope(audio, ['Channels', 'SamplingFrequency', 'BitDepth']);
  const frequency = await bytes(only(audio, 'SamplingFrequency'), 8);
  need(frequency.length === 8 && frequency.readDoubleBE() === FLAC_SAMPLE_RATE
    && await number(audio, 'Channels') === 2n && await number(audio, 'BitDepth') === 16n,
  'The native audio must be 48 kHz signed 16-bit stereo FLAC.');
  const privateBytes = await bytes(only(track, 'CodecPrivate'), 42);
  need(privateBytes.length === 42 && privateBytes.subarray(0, 8).toString('hex') === '664c614380000022',
    'Only a single native FLAC STREAMINFO block is qualified.');
  const packed = privateBytes.readBigUInt64BE(18);
  const sampleCount = Number(packed & ((1n << 36n) - 1n)), defaultSamples = privateBytes.readUInt16BE(10);
  need(packed >> 44n === BigInt(FLAC_SAMPLE_RATE) && (packed >> 41n & 7n) === 1n && (packed >> 36n & 31n) === 15n
    && sampleCount > 0 && sampleCount <= MAX_EXTENT_MS * FLAC_SAMPLES_PER_MS && defaultSamples >= 16
    && privateBytes.readUInt16BE(8) === defaultSamples
    && await number(track, 'DefaultDuration') === BigInt(defaultSamples) * 1000000000n / BigInt(FLAC_SAMPLE_RATE),
  'The native FLAC STREAMINFO and default block clock must agree.');
  need(packets.length > 0 && packets.length === Math.ceil(sampleCount / defaultSamples), 'The native FLAC block count differs from STREAMINFO.');
  const tailSamples = sampleCount - defaultSamples * (packets.length - 1);
  const defaultMs = roundFlacTicks(defaultSamples);
  const blocks = packets.map((row, ordinal) => {
    const last = ordinal === packets.length - 1;
    const tick = Number(row.pts), duration = row.duration === null ? null : Number(row.duration);
    need(row.lacing === 0 && row.key && !row.discardable && row.end > row.body && Number.isSafeInteger(tick) && tick >= 0
      && (last ? matchesFlacTerminalDuration(duration, tailSamples, defaultSamples) : duration === null),
    'Only complete independently coded FLAC blocks with a verified terminal duration are qualified.');
    return Object.freeze({ tick, duration, position: row.blockBody, size: row.end - row.body });
  });
  const last = blocks.at(-1);
  const endMs = last.tick + (last.duration ?? defaultMs);
  return Object.freeze({ uid: String(uid), sampleCount, defaultSamples, endMs, blocks: Object.freeze(blocks) });
}

async function observeChapters(file, identity, signal, codec, seal, hasFlac = false, probeAudioFrames) {
  const bound = { maxBytes: MAX_BYTES, maxElements: 96000, maxNodes: 48000 };
  return readNativeMetadata({ file, identity, signal, family: 'matroska', seekRecords: true, maxRecords: 10000,
    timeoutMs: 30000, completeContent: bound, async withMetadata(meta) {
      need(!seal || meta.contentSha256 === seal, 'The exact sealed chapter file changed.');
      const bytes = async (node, max) => {
        need(node.end > node.body && node.end - node.body <= max, 'Unqualified native chapter or track field width.');
        return meta.read(node.body, node.end - node.body);
      };
      const number = async (parent, name) => BigInt('0x' + (await bytes(only(parent, name), 8)).toString('hex'));
      const text = async (parent, name, max) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await bytes(only(parent, name), max));
      const doc = { children: meta.nodes.filter(node => !node.parent) };
      scope(doc, ['EBML', 'Segment']);
      const header = only(doc, 'EBML'), segment = only(doc, 'Segment');
      scope(header, ['CRC-32', 'Void', 'EBMLVersion', 'EBMLReadVersion', 'EBMLMaxIDLength', 'EBMLMaxSizeLength',
        'DocType', 'DocTypeVersion', 'DocTypeReadVersion']);
      need(doc.children[0] === header && await text(header, 'DocType', 32) === 'matroska',
        'Only a single native Matroska document is qualified.');
      for (const [name, maximum] of [['EBMLVersion', 1n], ['EBMLReadVersion', 1n], ['EBMLMaxIDLength', 4n],
        ['EBMLMaxSizeLength', 8n], ['DocTypeVersion', 4n], ['DocTypeReadVersion', 4n]]) {
        if (!only(header, name, true)) continue;
        const value = await number(header, name);
        need(value >= 1n && value <= maximum, 'Unsupported Matroska reader declaration.');
      }
      scope(segment, ['CRC-32', 'Void', 'SeekHead', 'Info', 'Tracks', 'Chapters', 'Tags', 'Cluster', 'Cues']);
      const info = only(segment, 'Info');
      const infoFields = ['TimestampScale', 'MuxingApp', 'WritingApp', 'SegmentUUID', 'Duration', 'DateUTC', 'Title'];
      scope(info, ['CRC-32', 'Void', ...infoFields]);
      for (const name of infoFields) only(info, name, true);
      need(await number(info, 'TimestampScale') === NS_PER_MS, 'The measured chapter route requires 1 ms Matroska block ticks.');
      const duration = await bytes(only(info, 'Duration'), 8);
      need(duration.length === 8, 'The measured Matroska duration must use its exact 64-bit representation.');
      const durationMs = duration.readDoubleBE();
      need(Number.isSafeInteger(durationMs) && durationMs > 0 && durationMs <= MAX_EXTENT_MS, 'The native video duration exceeds the qualified bound.');

      const tracks = only(segment, 'Tracks');
      scope(tracks, ['TrackEntry', 'CRC-32', 'Void']);
      const entries = tracks.children.filter(node => node.name === 'TrackEntry'), [track, audioTrack] = entries;
      need(entries.length === (hasFlac ? 2 : 1), 'The held native track count differs from the measured chapter layout.');
      scope(track, ['TrackNumber', 'TrackUID', 'FlagLacing', 'Language', 'FlagDefault', 'FlagForced', 'FlagEnabled',
        'CodecID', 'TrackType', 'DefaultDuration', 'Video', 'MaxBlockAdditionID', 'CodecPrivate', 'CRC-32', 'Void']);
      const trackUid = await number(track, 'TrackUID'), codecPrivate = only(track, 'CodecPrivate');
      need(trackUid > 0n && codecPrivate.end > codecPrivate.body, 'The video needs a unique native track ID and decoder configuration.');
      if (only(track, 'Language', true)) need(await text(track, 'Language', 3) === 'und', 'Unqualified native video language.');
      for (const name of ['FlagDefault', 'FlagForced']) {
        if (only(track, name, true)) need(await number(track, name) <= 1n, 'Invalid native video disposition.');
      }
      need(await number(track, 'TrackNumber') === 1n && await number(track, 'TrackType') === 1n
        && await number(track, 'FlagLacing') === 0n && await text(track, 'CodecID', 32) === codec
        && await number(track, 'DefaultDuration') === 33333333n
        && (!only(track, 'FlagEnabled', true) || await number(track, 'FlagEnabled') === 1n)
        && (!only(track, 'MaxBlockAdditionID', true) || await number(track, 'MaxBlockAdditionID') === 0n),
      'Only the measured single, enabled 30 fps video track is qualified.');
      const video = only(track, 'Video');
      scope(video, ['PixelWidth', 'PixelHeight', 'FlagInterlaced', 'Colour']);
      const width = Number(await number(video, 'PixelWidth')), height = Number(await number(video, 'PixelHeight'));
      need(width >= 2 && width <= 1920 && height >= 2 && height <= 1080 && await number(video, 'FlagInterlaced') === 2n,
        'Only progressive native video geometry up to 1920 x 1080 is qualified.');
      const colour = only(video, 'Colour');
      const fields = { TransferCharacteristics: 1n, MatrixCoefficients: 1n, Primaries: 1n, Range: 1n,
        ChromaSitingHorz: 1n, ChromaSitingVert: 2n };
      scope(colour, Object.keys(fields));
      for (const [name, value] of Object.entries(fields)) need(await number(colour, name) === value, 'Native SDR colour or chroma placement differs.');
      const packets = meta.ebmlWalk.packets;
      need(meta.ebmlWalk.paddings.length === 0 && packets.every(row => row.trackId === '1' || hasFlac && row.trackId === '2'),
        'No extra native blocks or discard padding are qualified.');
      const videoPackets = packets.filter(row => row.trackId === '1');
      need(videoPackets.length > 0 && videoPackets.length <= 3600
        && videoPackets.every(row => row.lacing === 0 && row.duration === null && !row.discardable && row.end > row.body),
      'The measured video track must have complete non-laced blocks.');
      const ticks = videoPackets.map(row => Number(row.pts)).sort((a, b) => a - b);
      const videoEndMs = ticks.at(-1) + 33;
      const audio = hasFlac ? await observeChapterFlac(audioTrack, trackUid, packets.filter(row => row.trackId === '2'), { number, text, bytes }) : null;
      need(ticks.every(tick => Number.isSafeInteger(tick) && tick >= 0) && Math.max(videoEndMs, audio?.endMs ?? 0) === durationMs,
        'Native video/audio presentation and stored end do not agree.');

      const chapters = only(segment, 'Chapters', true), rows = [];
      const tags = only(segment, 'Tags', true);
      if (tags) {
        scope(tags, ['Tag', 'CRC-32', 'Void']);
        for (const tag of tags.children.filter(child => child.name === 'Tag')) {
          scope(tag, ['Targets', 'SimpleTag']);
          const target = only(tag, 'Targets');
          scope(target, ['TagTrackUID']);
          if (only(target, 'TagTrackUID', true)) {
            const uid = await number(target, 'TagTrackUID');
            need(uid === trackUid || String(uid) === audio?.uid, 'A tag addresses a different native track.');
          }
        }
      }
      if (chapters) {
        scope(chapters, ['EditionEntry', 'CRC-32', 'Void']);
        const edition = only(chapters, 'EditionEntry');
        scope(edition, ['EditionFlagDefault', 'ChapterAtom']);
        need(!only(edition, 'EditionFlagDefault', true) || await number(edition, 'EditionFlagDefault') === 1n, 'Only the default chapter edition is qualified.');
        const atoms = edition.children.filter(node => node.name === 'ChapterAtom');
        need(atoms.length > 0 && atoms.length <= MAX_CHAPTERS, 'Unqualified number of flat chapters.');
        let previousEnd = 0n;
        const ids = new Set();
        for (const atom of atoms) {
          scope(atom, ['ChapterUID', 'ChapterTimeStart', 'ChapterTimeEnd', 'ChapterDisplay']);
          const id = await number(atom, 'ChapterUID'), start = await number(atom, 'ChapterTimeStart'), end = await number(atom, 'ChapterTimeEnd');
          const display = only(atom, 'ChapterDisplay');
          scope(display, ['ChapString', 'ChapLanguage']);
          const title = await text(display, 'ChapString', MAX_TITLE_BYTES);
          need(id > 0n && id <= MAX_UID && !ids.has(id) && start >= previousEnd && end > start
            && title.trim().length > 0 && !title.includes('\0') && await text(display, 'ChapLanguage', 3) === 'und',
          'Use distinct signed-64 chapter IDs, ordered non-overlapping intervals and one explicit und title.');
          previousEnd = end; ids.add(id);
          rows.push({ id: String(id), start: String(start), end: String(end), title });
        }
      }
      if (probeAudioFrames) requireChapterFlacPrepareFrames(audio, await probeAudioFrames());
      return { sourceSha256: meta.contentSha256, rows, durationMs, videoEndMs, ticks, width, height, audio };
    } });
}

function observedRows(raw) {
  return readMatroskaProbeChapters(raw).map(row => {
    need(row.time_base === '1/1000000000' && Object.keys(row.tags || {}).join(',') === 'title'
      && typeof row.tags.title === 'string', 'The probe must show exact native chapter clocks and the single title.');
    return { id: row.id, start: row.start, end: row.end, title: row.tags.title };
  });
}

function heldChapterVideoEvidence(evidence, durationMs) {
  need(evidence?.timeline?.timeBase.state === 'known' && evidence.timeline.timeBase.value.numerator === '1'
    && evidence.timeline.timeBase.value.denominator === '1000', 'The video needs a known 1 ms filter time base.');
  const result = structuredClone(evidence);
  for (const [key, expected] of [['startPts', '0'], ['durationTicks', String(durationMs)]]) {
    const reported = result.timeline[key];
    need(reported.state === 'unknown' || reported.state === 'known' && String(reported.value) === expected,
      'A reported timestamp contradicts the held native video.', 'RANGE_TIMELINE_CONFLICT');
    result.timeline[key] = { state: 'known', value: expected };
  }
  return result;
}

function requireChapterRangePlan(plan) {
  const state = plans.get(plan);
  need(state, 'Use an original main-owned chapter range.', 'ENCODE_CHAPTER_RANGE_STALE');
  return state;
}
function requireChapterRangeBinding(plan, { file, requestRange, probeFingerprint, runtimeIdentity }) {
  const state = requireChapterRangePlan(plan);
  need(state.file === file && plan.runtimeIdentity === runtimeIdentity && plan.probeFingerprint === probeFingerprint
    && isDeepStrictEqual(plan.range.requested, requestRange),
  'The chapter range belongs to another file, runtime, probe or request.', 'ENCODE_CHAPTER_RANGE_STALE');
}

async function prepareChapterRange({ file, identity, probe, rawChapters, probeAudioFrames, requestRange, runtimeIdentity, signal }) {
  need(identity?.canonicalPath === file && runtimeIdentity === REGULAR_WINDOWS_PAIR, 'Use the inspected Windows source and paired runtime.');
  const normalized = normalizeProbe(probe), [video, audio] = normalized.streams;
  const hasFlac = typeof probeAudioFrames === 'function';
  need(normalized.format.format_name === 'matroska,webm' && normalized.streams.length === (hasFlac ? 2 : 1)
    && (!hasFlac || isChapterFlacStream(audio))
    && video.index === 0 && video.codec_type === 'video' && video.codec_name === 'h264' && video.profile === 'High'
    && video.pix_fmt === 'yuv420p' && video.field_order === 'progressive' && video.sample_aspect_ratio === '1:1'
    && video.avg_frame_rate === '30/1' && video.r_frame_rate === '30/1'
    && [video.color_primaries, video.color_space, video.color_transfer].every(value => value === 'bt709')
    && video.color_range === 'tv' && video.chroma_location === 'left' && !normalized.programs?.length && !normalized.stream_groups?.length,
  'Chapter Time Range needs the measured H.264 BT.709 Matroska layout.');
  const observed = await observeChapters(file, identity, signal, 'V_MPEG4/ISO/AVC', null, hasFlac, probeAudioFrames);
  need(observed.rows.length > 0 && isDeepStrictEqual(observed.rows, observedRows(rawChapters))
    && normalized.chapters.length === observed.rows.length && observed.width === video.width && observed.height === video.height
    && observed.ticks.every((tick, index) => tick === Math.round(index * 1000 / 30))
    && BigInt(observed.rows.at(-1).end) <= BigInt(observed.videoEndMs) * NS_PER_MS,
  'The complete source chapters, frame grid or native geometry disagree with the inspected file.');
  const range = resolveTimeRange(heldChapterVideoEvidence(normalized.mediaEvidence.streams[0], observed.videoEndMs), requestRange);
  need(range.kind === 'range', 'An explicit Time Range is required.');
  const { startUs, endUs } = range.resolved;
  need(endUs - startUs >= 200000 && endUs - startUs <= 30000000, 'The qualified chapter range spans 0.2 to 30 seconds.');
  const source = observed.rows.map(row => ({ id: row.id, time_base: '1/1000000000', start: row.start, end: row.end, tags: { title: row.title } }));
  const clip = clipChapters({ chapters: source, interval: { absoluteStart: range.absoluteStart, absoluteEnd: range.absoluteEnd },
    targetTimeBase: '1/1000000000' });
  const kept = clip.chapters.map(row => Object.freeze({ id: row.id, start: row.start, end: row.end, title: row.tags.title }));
  const selectedTicks = observed.ticks.filter(tick => tick * 1000 >= startUs && tick * 1000 < endUs).map(tick => tick - Math.round(startUs / 1000));
  need(selectedTicks.length > 0, 'The range must contain decoded video frames.');
  const selectedDurationMs = selectedTicks.at(-1) + 33;
  need(kept.every(chapter => BigInt(chapter.end) <= BigInt(selectedDurationMs) * NS_PER_MS),
    'A clipped chapter extends beyond the last video frame. Adjust the range end.');
  let audioSelection;
  if (hasFlac) {
    const start = Math.ceil(startUs * FLAC_SAMPLES_PER_MS / 1000);
    const end = Math.ceil(endUs * FLAC_SAMPLES_PER_MS / 1000);
    const origin = Math.round(startUs * FLAC_SAMPLES_PER_MS / 1000);
    need(end <= observed.audio.sampleCount && start < end, 'The selected video interval needs a complete matching FLAC interval.');
    const samples = end - start, tail = samples % FLAC_BLOCK_SAMPLES;
    // An implicit sub-half-millisecond tail inherits the whole default FLAC
    // block duration in the pinned Matroska muxer. Reblock without padding so
    // the final coded block is full or has a positive stored duration.
    const blockSamples = tail > 0 && tail < 24 ? Math.ceil(samples / Math.ceil(samples / FLAC_BLOCK_SAMPLES)) : FLAC_BLOCK_SAMPLES;
    audioSelection = Object.freeze({ source: observed.audio, start, end, origin, phase: start - origin, blockSamples });
  }
  const plan = Object.freeze({ sourceSha256: observed.sourceSha256, probeFingerprint: sha(JSON.stringify(normalized)), runtimeIdentity, range,
    durationMs: observed.videoEndMs, completeVideoFrames: observed.ticks.length, chapters: Object.freeze(kept), clip,
    ...(audioSelection ? { audio: audioSelection } : {}) });
  plans.set(plan, { file, identity: Object.freeze({ ...identity }), selectedTicks, selectedDurationMs });
  return plan;
}

function element(id, ...parts) {
  const body = Buffer.concat(parts);
  need(body.length < 16383, 'The chapter carrier exceeds its bounded element size.', 'ENCODE_CHAPTER_CARRIER');
  const size = body.length < 127 ? Buffer.from([body.length | 128])
    : Buffer.from([(body.length >> 8) | 64, body.length & 255]);
  return Buffer.concat([Buffer.from(id, 'hex'), size, body]);
}
function integer(id, value) {
  const hex = BigInt(value).toString(16);
  return element(id, Buffer.from(hex.length % 2 ? '0' + hex : hex, 'hex'));
}
const text = (id, value) => element(id, Buffer.from(value, 'utf8'));

function buildChapterRangeCarrier(plan) {
  requireChapterRangePlan(plan);
  if (!plan.chapters.length) return null;
  const header = element('1a45dfa3', integer('4286', 1), integer('42f7', 1), integer('42f2', 4),
    integer('42f3', 8), text('4282', 'matroska'), integer('4287', 4), integer('4285', 2));
  const info = element('1549a966', integer('2ad7b1', 1000000), text('4d80', 'FFmpeg Encoder'), text('5741', 'FFmpeg Encoder'));
  // The unselected subtitle track makes this an ordinary finite Matroska
  // input. Only its chapter table is mapped, never a media stream or a tag.
  const track = element('1654ae6b', element('ae', integer('d7', 1), integer('73c5', 1), integer('83', 17),
    integer('9c', 0), text('86', 'S_TEXT/UTF8')));
  const chapters = element('1043a770', element('45b9', ...plan.chapters.map(row => element('b6', integer('73c4', row.id),
    integer('91', row.start), integer('92', row.end), element('80', text('85', row.title), text('437c', 'und'))))));
  const cluster = element('1f43b675', integer('e7', 0),
    element('a0', element('a1', Buffer.from([0x81, 0, 0, 0, 0x2e])), integer('9b', 1)));
  return Buffer.concat([header, element('18538067', info, track, chapters, cluster)]);
}

function requireChapterSourceIdentity(plan, identity) {
  need(sameStamp(requireChapterRangePlan(plan).identity, identity),
    'The collector must read the original prepared chapter source.', 'ENCODE_CHAPTER_RANGE_STALE');
}

async function requireCurrentChapterRange(plan, signal) {
  const { file, identity } = requireChapterRangePlan(plan);
  await observeChapters(file, identity, signal, 'V_MPEG4/ISO/AVC', plan.sourceSha256, Boolean(plan.audio));
}

async function requireCurrentChapterCarrier(plan, token, signal) {
  const binding = carriers.get(token);
  need(binding && binding.plan === plan, 'Use the original carrier from this chapter operation.', 'ENCODE_CHAPTER_CARRIER');
  await assertOwnedEvidenceReservation(binding.storage, binding.reservation);
  if (signal?.aborted) throw new ToolError('CANCELLED', 'Chapter carrier check cancelled.');
  if (!binding.file) return;
  const before = await readFileStamp(binding.file);
  need(sameStamp(before, binding.identity), 'The chapter carrier was replaced.', 'ENCODE_CHAPTER_CARRIER');
  const handle = await fs.open(binding.file, 'r');
  try {
    const sameHandle = stat => stat.nlink === 1n && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs']
      .every(key => String(stat[key]) === before[key]);
    need(sameHandle(await handle.stat({ bigint: true })), 'The chapter carrier was replaced.', 'ENCODE_CHAPTER_CARRIER');
    const current = Buffer.alloc(binding.length);
    const { bytesRead } = await handle.read(current, 0, current.length, 0);
    need(bytesRead === binding.length && sha(current) === binding.sha256 && sameHandle(await handle.stat({ bigint: true }))
      && sameStamp(before, await readFileStamp(binding.file)), 'The chapter carrier changed.', 'ENCODE_CHAPTER_CARRIER');
  } finally { await handle.close(); }
}

async function createOwnedChapterCarrier(plan, { storage, reservation, signal }) {
  const state = requireChapterRangePlan(plan);
  need(!state.carrierReserved, 'A prepared chapter range may reserve only one carrier.', 'ENCODE_CHAPTER_CARRIER');
  state.carrierReserved = true;
  await assertOwnedEvidenceReservation(storage, reservation);
  const bytes = buildChapterRangeCarrier(plan);
  const binding = { plan, storage, reservation, file: null, stage: null };
  if (bytes) {
    const file = path.join(reservation.directory, 'chapter-range-carrier.mkv');
    const handle = await fs.open(file, 'wx');
    try {
      const before = await handle.stat({ bigint: true }), current = await fs.lstat(file, { bigint: true });
      need(before.isFile() && current.isFile() && before.nlink === 1n && current.nlink === 1n
        && before.dev > 0n && before.ino > 0n && current.dev === before.dev && current.ino === before.ino
        && current.birthtimeNs === before.birthtimeNs, 'The chapter carrier does not occupy its reservation.', 'ENCODE_CHAPTER_CARRIER');
      await assertOwnedEvidenceReservation(storage, reservation);
      await handle.writeFile(bytes, { signal });
      await handle.sync();
      binding.identity = await readFileStamp(file);
      const after = await handle.stat({ bigint: true });
      need(after.nlink === 1n && after.size === BigInt(bytes.length) && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs']
        .every(key => String(after[key]) === binding.identity[key]), 'The prepared chapter carrier changed.', 'ENCODE_CHAPTER_CARRIER');
    } finally { await handle.close(); }
    Object.assign(binding, { file, length: bytes.length, sha256: sha(bytes) });
  }
  const token = Object.freeze({});
  carriers.set(token, binding);
  await requireCurrentChapterCarrier(plan, token, signal);
  return token;
}

async function consumeChapterRangeCarrier(plan, token, { stage, outputFolder, signal }) {
  const binding = carriers.get(token);
  need(binding && binding.plan === plan && binding.stage === null, 'Use the original unconsumed chapter carrier.', 'ENCODE_CHAPTER_CARRIER');
  describeFreshServiceStage(stage, outputFolder);
  binding.stage = stage;
  await requireCurrentChapterCarrier(plan, token, signal);
  return Object.freeze({ file: binding.file, directory: binding.reservation.directory });
}

async function verifyChapterRangeStage(plan, token, { stage, rawChapters, signal }) {
  const binding = carriers.get(token), state = requireChapterRangePlan(plan);
  need(binding && binding.plan === plan && binding.stage === stage, 'Use the sealed stage from the exact chapter job.', 'ENCODE_CHAPTER_CARRIER');
  const seal = await readSealedStageContent(stage, { signal });
  const readback = await observeChapters(stage.file, seal.identity, signal, 'V_MPEGH/ISO/HEVC', seal.sha256, Boolean(plan.audio));
  need(isDeepStrictEqual(readback.rows, plan.chapters) && isDeepStrictEqual(observedRows(rawChapters), plan.chapters)
    && readback.videoEndMs === state.selectedDurationMs && isDeepStrictEqual(readback.ticks, state.selectedTicks)
    && (!plan.audio || readback.audio.sampleCount === plan.audio.end - plan.audio.start
      && readback.audio.defaultSamples === plan.audio.blockSamples),
  'The saved chapter IDs, titles, absolute ticks or video presentation differ from the held range.', 'ENCODE_CHAPTER_STAGE');
  const proof = Object.freeze({ sha256: seal.sha256, identity: Object.freeze({ ...seal.identity }), durationMs: readback.durationMs,
    videoEndMs: readback.videoEndMs, frames: readback.ticks.length, chapters: plan.chapters,
    ...(readback.audio ? { audio: readback.audio } : {}) });
  proofs.set(proof, { plan, file: stage.file });
  return proof;
}

function requireChapterStageProof(plan, proof, file) {
  const binding = proofs.get(proof);
  need(binding && binding.plan === plan && (file === undefined || file === binding.file), 'Use the exact sealed chapter stage proof.', 'ENCODE_CHAPTER_STAGE');
  return proof;
}

module.exports = { WINDOWS_CHAPTER_RANGE, WINDOWS_CHAPTER_FLAC_RANGE, isChapterFlacStream, requireChapterFlacFrame,
  prepareChapterRange, heldChapterVideoEvidence, requireChapterRangeBinding,
  buildChapterRangeCarrier, requireChapterSourceIdentity, requireCurrentChapterRange, createOwnedChapterCarrier,
  requireCurrentChapterCarrier, consumeChapterRangeCarrier, verifyChapterRangeStage, requireChapterStageProof };
