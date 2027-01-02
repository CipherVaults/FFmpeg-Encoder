'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { ToolError } = require('./process-runner.cjs');
const { readNativeMetadata, ancestor } = require('./remux-native-reader.cjs');
const { isoSeeking } = require('./remux-native-samples.cjs');
const { readSourceIdentity, sameIdentity } = require('./source-identity.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');
const { assertObsProbe } = require('./remux-obs-copy.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { readSealedStageContent } = require('./outputs.cjs');
const { trackPackets, compareInterleaved } = require('./remux-obs-source-index.cjs');
const { compareHeldPayloads } = require('./remux-obs-held-packets.cjs');
const { orderedVideoPts, compareDecodedFrames } = require('./remux-obs-paged-presentation.cjs');
const { planMovieTail } = require('./remux-obs-paged-tail.cjs');
const { METHOD, VIDEO_SCALE, VIDEO_DURATION: FRAME, MOVIE_SCALE, AUDIO_RATE: AUDIO_SCALE, AAC_UNIT: AAC_DURATION,
  AAC_PRIMING: PRIMING, MAX_RECORDS, MAX_SOURCE_BYTES, MAX_DURATION_MS, MAX_MOOV_BYTES, compileClock } = require('./remux-obs-mp4-clock.cjs');

const ENVELOPE = 'windows-obs-hevc-aac-mp4-presentation-v1';
const OBS_AUDIO_TRACK_FLAGS = 0x000003; // track_enabled | track_in_movie
const observations = new WeakMap();
const sha = data => createHash('sha256').update(data).digest('hex');

function requireCondition(ok, reason) {
  if (!ok) throw new ToolError('REMUX_OBS_MP4_UNQUALIFIED', reason);
}

function requireObservation(witness, identity) {
  const observation = observations.get(witness);
  requireCondition(observation && (!observation.longOwner || observation.longOwner.current(observation.ticket))
    && (identity === undefined || sameIdentity(identity, observation.identity)),
    'The exact main-owned OBS MP4 source observation is required.');
  return observation;
}

function checkHeld(stat, identity) {
  requireCondition(stat.isFile() && stat.nlink === 1n && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs']
    .every(key => String(stat[key]) === identity[key]), 'A held OBS MP4 media file changed.');
}

async function recheckSource(witness, signal, onProgress) {
  const { identity, file, sourceSha256 } = requireObservation(witness);
  const handle = await fs.open(file, 'r');
  try {
    checkHeld(await handle.stat({ bigint: true }), identity);
    const buffer = Buffer.alloc(1 << 20), digest = createHash('sha256'), size = Number(identity.size);
    for (let offset = 0; offset < size;) {
      const length = Math.min(buffer.length, size - offset);
      await readExact(handle, buffer, offset, length, signal);
      digest.update(buffer.subarray(0, length));
      offset += length;
      onProgress?.(offset);
    }
    checkHeld(await handle.stat({ bigint: true }), identity);
    requireCondition(sameIdentity(identity, await readSourceIdentity(file, { signal })) && digest.digest('hex') === sourceSha256,
      'The complete held OBS source changed.');
  } finally { await handle.close(); }
}

function compactRanges(rows, start, end) {
  const result = new Float64Array(rows.length * 2);
  for (const [i, row] of rows.entries()) {
    result[i * 2] = row[start]; result[i * 2 + 1] = row[end];
  }
  return result;
}

async function inspectNativeObsShape(meta, probe) {
  requireCondition(/^[a-f0-9]{64}$/.test(meta.contentSha256 || ''), 'The held source lacks a complete digest for later currentness checks.');
  assert.ok(!meta.nodes.some(node => ['TrackTimestampScale', 'TrackOffset', 'ContentEncodings', 'DiscardPadding', 'BlockAdditions'].includes(node.name)));
  async function scalar(nodes, name) {
    const matches = nodes.filter(node => node.name === name);
    assert.equal(matches.length, 1, name);
    const { body, end } = matches[0];
    assert.ok(end - body >= 1 && end - body <= 1024);
    return meta.read(body, end - body);
  }
  const unsigned = async (nodes, name, optional = false) => {
    if (optional && !nodes.some(node => node.name === name)) return null;
    const value = await scalar(nodes, name);
    assert.ok(value.length <= 6);
    return value.readUIntBE(0, value.length);
  };
  const tracks = meta.nodes.filter(node => node.name === 'TrackEntry').map(node => node.children);
  assert.equal(tracks.length, 2);
  const [v, a] = tracks;
  assert.equal(await unsigned(meta.nodes, 'TimestampScale'), 1000000);
  assert.equal(await unsigned(v, 'TrackNumber'), 1);
  assert.equal(await unsigned(v, 'TrackType'), 1);
  assert.equal(await unsigned(a, 'TrackNumber'), 2);
  assert.equal(await unsigned(a, 'TrackType'), 2);
  // Matroska defaults both elements to 1 when absent. Default eligibility
  // is distinct from whether this single audio track is playable.
  const audioEnabled = (await unsigned(a, 'FlagEnabled', true)) ?? 1;
  const audioDefault = (await unsigned(a, 'FlagDefault', true)) ?? 1;
  requireCondition(audioEnabled === 1 && [0, 1].includes(audioDefault)
    && String(probe.streams[1].disposition?.default) === String(audioDefault),
  'The sole OBS audio track must be enabled and its physical default flag must agree with inspection.');
  assert.equal((await scalar(v, 'CodecID')).toString('ascii'), 'V_MPEGH/ISO/HEVC');
  assert.equal((await scalar(a, 'CodecID')).toString('ascii'), 'A_AAC');
  assert.equal(await unsigned(v, 'DefaultDuration'), FRAME * 2);
  assert.equal(await unsigned(a, 'CodecDelay'), 44000000);
  assert.ok([null, 21333333].includes(await unsigned(a, 'DefaultDuration', true)));
  assert.ok([null, 0].includes(await unsigned(a, 'SeekPreRoll', true)));
  assert.ok([null, 2].includes(await unsigned(v, 'FlagInterlaced', true)));
  assert.deepEqual(meta.ebmlWalk.paddings, []);
  assert.equal(meta.ebmlWalk.references, 0);
  const duration = await scalar(meta.nodes, 'Duration');
  assert.ok([4, 8].includes(duration.length));
  const segmentMs = duration.length === 4 ? duration.readFloatBE() : duration.readDoubleBE();
  assert.ok(Number.isSafeInteger(segmentMs));
  const durationText = /^([0-9]+)(?:\.([0-9]{1,6}))?$/.exec(probe.format.duration || '');
  assert.ok(durationText);
  assert.equal(BigInt(durationText[1]) * 1_000_000n + BigInt((durationText[2] || '').padEnd(6, '0')), BigInt(segmentMs) * 1_000n);
  const configs = [sha(await scalar(v, 'CodecPrivate')), sha(await scalar(a, 'CodecPrivate'))];
  assert.deepEqual(probe.streams.map(stream => stream.extradata_hash), configs.map(hash => 'SHA256:' + hash));
  return { segmentMs, configs, audioEnabled, audioDefault };
}

async function observeSource({ file, identity, probe, evidenceId, signal, longOwner, longEvidenceId }) {
  if (longOwner) requireCondition(require('./remux-obs-long-preparation.cjs').isObsLongPreparation(longOwner),
    'The paged OBS clock requires main-owned preparation.');
  if (longEvidenceId && longOwner?.allows(identity, probe)) {
    const { proof, budget, ticket } = await longOwner.prepare({ file, identity, probe, signal });
    const { timeline } = proof;
    const witness = Object.freeze({ file, sourceSha256: proof.sourceSha256, evidenceId: longEvidenceId, videoFilter: proof.videoFilter,
      audioFilter: proof.audioFilter, videoPackets: Number(timeline.videoCount), audioPackets: Number(timeline.audioCount),
      sampleFrames: Number(timeline.presentedAudioSamples), movieEnd: Number(timeline.movieEnd), tail: Number(timeline.tail),
      audioEnabled: proof.audioEnabled, audioDefault: proof.audioDefault });
    const clock = { videoPackets: witness.videoPackets, audioPackets: witness.audioPackets, movieEnd: witness.movieEnd,
      videoEnd: Number(timeline.videoEnd), audioEnd: Number(timeline.audioEnd), lead: Number(timeline.lead), terminalEmpty: witness.tail };
    observations.set(witness, { ...proof, file, identity, clock, longOwner, budget, ticket });
    return witness;
  }
  if (Number(identity.size) > MAX_SOURCE_BYTES || Number(probe.format.duration) > MAX_DURATION_MS / 1000)
    throw new ToolError('REMUX_OBS_MP4_LIMIT', 'This recording is outside the size and duration range currently verified for an MP4 stream copy.');
  assertObsProbe(probe, MAX_SOURCE_BYTES, MAX_DURATION_MS / 1000);
  requireCondition(typeof evidenceId === 'string' && evidenceId.length > 0 && Number(identity.size) <= MAX_SOURCE_BYTES
    && Number(probe.format.size) === Number(identity.size), 'OBS MP4 needs a qualified native profile and its actual bounded source file.');
  requireCondition(sameIdentity(identity, await readSourceIdentity(file, { signal })), 'The inspected source changed before reading its complete clock.');
  try {
    const native = await readNativeMetadata({ file: identity.canonicalPath, identity, signal, family: 'matroska', seekRecords: true,
      maxRecords: Math.min(MAX_RECORDS, Math.ceil(Number(probe.format.duration) * 110) + 4096), timeoutMs: 180000,
      completeContent: { maxBytes: MAX_SOURCE_BYTES, maxNodes: 32768, maxElements: MAX_RECORDS * 6 + 32768, matroskaReadAhead: true },
      async withMetadata(meta) {
        const { segmentMs, configs, audioEnabled, audioDefault } = await inspectNativeObsShape(meta, probe);
        assert.ok(meta.ebmlWalk.packets.every(row => row.lacing === 0 && row.duration === null));
        const video = meta.ebmlWalk.packets.filter(row => row.trackId === '1');
        const audio = meta.ebmlWalk.packets.filter(row => row.trackId === '2');
        const clock = compileClock({ videoMs: video.map(row => Number(row.pts)), audioMs: audio.map(row => Number(row.pts)), segmentMs });
        assert.equal(meta.ebmlWalk.packets.length, clock.videoPackets + clock.audioPackets);
        return { file, identity, sourceSha256: meta.contentSha256, evidenceId, clock, configs, audioEnabled, audioDefault,
          videoKeys: Uint8Array.from(video.map(row => Number(row.key))),
          ranges: [video, audio].map(rows => compactRanges(rows, 'body', 'end')) };
      },
    });
    const witness = Object.freeze({ file, sourceSha256: native.sourceSha256, evidenceId: native.evidenceId, videoFilter: native.clock.videoFilter,
      audioFilter: native.clock.audioFilter, videoPackets: native.clock.videoPackets, audioPackets: native.clock.audioPackets,
      sampleFrames: native.clock.presentedAudioSamples, movieEnd: native.clock.movieEnd, tail: native.clock.terminalEmpty,
      audioEnabled: native.audioEnabled, audioDefault: native.audioDefault });
    observations.set(witness, native);
    return witness;
  } catch (error) {
    if (signal?.aborted || error.code === 'REMUX_OBS_MP4_UNQUALIFIED') throw error;
    throw new ToolError('REMUX_OBS_MP4_UNQUALIFIED', 'The exact native OBS clock could not be verified.', { cause: error });
  }
}

function equalClock(plan, nativeVideo, nativeAudio) {
  assert.equal(nativeVideo.length, plan.clock.videoPackets);
  assert.equal(nativeAudio.length, plan.clock.audioPackets);
  for (const [index, row] of nativeVideo.entries()) {
    assert.equal(row.dts, BigInt(index * FRAME));
    assert.equal(row.pts, BigInt(plan.clock.videoPts[index] + plan.clock.lead));
    assert.equal(row.duration, BigInt(FRAME));
  }
  for (const [index, row] of nativeAudio.entries()) {
    assert.equal(row.dts, BigInt(index * AAC_DURATION));
    assert.equal(row.pts, row.dts);
    assert.equal(row.duration, BigInt(AAC_DURATION));
  }
}

async function verifyObsMovieTiming(meta, clock, audio) {
  const { nodes } = meta;
  function only(type, track) {
    const matches = nodes.filter(node => node.type === type && (!track || ancestor(node, 'trak') === track));
    assert.equal(matches.length, 1, type);
    return matches[0];
  }
  async function integer(node, offset, width, signed = false) {
    assert.ok(offset >= 0 && node.body + offset + width <= node.end);
    const bytes = await meta.read(node.body + offset, width);
    if (width === 8) return signed ? bytes.readBigInt64BE() : bytes.readBigUInt64BE();
    return BigInt(signed ? bytes.readIntBE(0, width) : bytes.readUIntBE(0, width));
  }
  async function durationHeader(node, scaled) {
    const version = await integer(node, 0, 1);
    assert.ok([0n, 1n].includes(version));
    const offset = version ? 20 : 12;
    if (scaled) assert.equal(await integer(node, offset, 4), BigInt(scaled));
    return integer(node, offset + (scaled ? 4 : 8), version ? 8 : 4);
  }
  const tracks = nodes.filter(node => node.type === 'trak');
  assert.equal(tracks.length, 2);
  const expectedVideoHeader = clock.movieEnd;
  assert.equal(await durationHeader(only('mvhd'), MOVIE_SCALE), BigInt(expectedVideoHeader));
  assert.equal(await durationHeader(only('tkhd', tracks[0])), BigInt(expectedVideoHeader));
  const audioTrack = only('tkhd', tracks[1]);
  assert.equal(await durationHeader(audioTrack), BigInt(clock.audioEnd));
  const audioTrackId = await integer(audioTrack, (await integer(audioTrack, 0, 1)) === 1n ? 20 : 12, 4);
  const audioTrackFlags = Number(await integer(audioTrack, 1, 3));
  assert.equal(audioTrackId, 2n);
  assert.equal(audioTrackId, BigInt(audio.id));
  assert.equal(audioTrackFlags, OBS_AUDIO_TRACK_FLAGS, 'Expected the sole MP4 audio track enabled in the movie.');
  assert.equal(String(audio.disposition?.default), '1', 'Pinned inspection must report the sole MP4 audio track as default.');
  assert.equal(await durationHeader(only('mdhd', tracks[0]), VIDEO_SCALE), BigInt(clock.videoPackets * FRAME));
  assert.equal(await durationHeader(only('mdhd', tracks[1]), AUDIO_SCALE), BigInt(clock.audioPackets * AAC_DURATION));
  for (const [index, track] of tracks.entries()) {
    const stts = only('stts', track);
    assert.equal(stts.end - stts.body, 16);
    assert.equal(await integer(stts, 0, 4), 0n);
    assert.equal(await integer(stts, 4, 4), 1n);
    assert.equal(await integer(stts, 8, 4), BigInt(index === 0 ? clock.videoPackets : clock.audioPackets));
    assert.equal(await integer(stts, 12, 4), BigInt(index === 0 ? FRAME : AAC_DURATION));
    const edit = only('elst', track), version = await integer(edit, 0, 1);
    assert.ok([0n, 1n].includes(version));
    const width = version === 1n ? 8 : 4;
    const appendTail = index === 0 && clock.terminalEmpty > 0;
    const editCount = appendTail ? 2 : 1;
    assert.equal(edit.end - edit.body, 8 + editCount * (2 * width + 4));
    assert.equal(await integer(edit, 1, 3), 0n);
    assert.equal(await integer(edit, 4, 4), BigInt(editCount));
    assert.equal(await integer(edit, 8, width), BigInt(index === 0 ? clock.videoEnd : clock.audioEnd));
    assert.equal(await integer(edit, 8 + width, width, true), BigInt(index === 0 ? clock.lead : PRIMING));
    assert.equal(await integer(edit, 8 + width * 2, 4), 65536n);
    if (appendTail) {
      const next = 8 + width * 2 + 4;
      assert.equal(await integer(edit, next, width), BigInt(clock.terminalEmpty));
      assert.equal(await integer(edit, next + width, width, true), -1n);
      assert.equal(await integer(edit, next + width * 2, 4), 65536n);
    }
  }
  return { tracks, integer, expectedVideoHeader, audioTrackFlags, only };
}

async function observeOutput(file, plan, probe, { budget, signal, onProgress }) {
  const identity = await readSourceIdentity(file, { signal });
  assert.equal(probe.format?.format_name, 'mov,mp4,m4a,3gp,3g2,mj2');
  assert.equal(probe.streams.length, 2);
  assert.deepEqual([probe.chapters, probe.programs, probe.stream_groups], [[], [], []]);
  const [video, audio] = probe.streams;
  assert.deepEqual([video.index, video.codec_name, video.width, video.height, video.pix_fmt, video.sample_aspect_ratio,
    video.color_space, video.color_range, video.color_transfer, video.color_primaries, video.time_base],
  [0, 'hevc', 1920, 1080, 'yuv420p', '1:1', 'bt709', 'tv', 'bt709', 'bt709', '1/' + VIDEO_SCALE]);
  assert.deepEqual([audio.index, audio.codec_name, audio.profile, audio.sample_rate, audio.channels, audio.channel_layout, audio.time_base],
    [1, 'aac', 'LC', '48000', 2, 'stereo', '1/' + AUDIO_SCALE]);
  assert.deepEqual([video.extradata_hash, audio.extradata_hash], plan.configs.map(hash => 'SHA256:' + hash));
  const witness = await readNativeMetadata({ file: identity.canonicalPath, identity, signal, family: 'isobmff', seekRecords: true,
    maxRecords: Math.min(plan.budget?.maxRecords ?? MAX_RECORDS, budget.maxRecords), timeoutMs: Math.min(budget.timeoutMs, plan.budget?.timeoutMs ?? 300000),
    ...(plan.indexes && onProgress ? { onContentProgress: completed => onProgress({ stage: 'obs-mp4-output-native-hash', completed }) } : {}),
    completeContent: { maxBytes: budget.maxOutputBytes, maxNodes: 32768, maxElements: (plan.budget?.maxRecords ?? MAX_RECORDS) * 6 + 32768 },
    async withMetadata(meta) {
      const { nodes } = meta;
      const ftyp = nodes.find(node => node.type === 'ftyp');
      assert.ok(ftyp && (await meta.read(ftyp.body, 4)).toString('ascii') === 'isom');
      assert.ok(!nodes.some(node => ['moof', 'traf', 'sinf', 'tmcd', 'tref', 'chap'].includes(node.type)));
      const { tracks, integer, expectedVideoHeader, audioTrackFlags, only } = await verifyObsMovieTiming(meta, plan.clock, audio);
      if (plan.indexes) {
        const config = only('hvcC', tracks[0]);
        assert.ok(config.end - config.body <= 65536);
        const hevcConfig = await meta.read(config.body, config.end - config.body);
        assert.equal(sha(hevcConfig), plan.configs[0]);
        let completed = 0;
        const packetCheck = await compareHeldPayloads({ source: plan.identity, output: identity, hevcConfig, signal, async compare(readPayload) {
          const cursors = tracks.map((track,i) => trackPackets({meta,track,index:plan.indexes[i],timeline:plan.timeline,signal}));
          await compareInterleaved(cursors, async packet => {
            await readPayload(packet);
            if (++completed % 1024 === 0) onProgress?.({ stage: 'obs-mp4-paged-packets', completed, total: plan.clock.videoPackets + plan.clock.audioPackets });
          }, signal);
        } });
        return { sourceSha256: plan.sourceSha256, stageSha256: meta.contentSha256, pictureCount: plan.clock.videoPackets,
          audioCount: plan.clock.audioPackets, movieEndTicks: expectedVideoHeader, tailTicks: plan.clock.terminalEmpty, audioTrackFlags,
          packetHashes: [packetCheck.videoPacketSha256, packetCheck.audioPacketSha256] };
      }
      const seek = await isoSeeking({ meta, integer, tracks: [video, audio].map((stream, index) =>
        ({ stream, index, trackId: BigInt(stream.id), kind: stream.codec_type, node: tracks[index], selected: true })) });
      const [picture, sound] = [...seek.states.values()].map(state => state.packets);
      equalClock(plan, picture, sound);
      for (const [index, row] of picture.entries()) assert.equal(Number(row.key), plan.videoKeys[index], 'Key seek anchor changed.');
      return { sourceSha256: plan.sourceSha256, stageSha256: meta.contentSha256,
        pictureCount: picture.length, audioCount: sound.length, movieEndTicks: expectedVideoHeader,
        tailTicks: plan.clock.terminalEmpty, audioTrackFlags, ranges: [picture, sound].map(stream => compactRanges(stream, 'start', 'end')) };
    },
  });
  const { ranges, ...compact } = witness;
  return { ...compact, identity, ranges };
}

function boxes(bytes, from, to) {
  const result = [];
  for (let at = from; at < to;) {
    assert.ok(at + 8 <= to);
    const size = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8);
    assert.ok(size >= 8 && size <= to - at, 'Only bounded ordinary 32-bit box extents are in this proof.');
    result.push({ type, start: at, body: at + 8, end: at + size });
    at += size;
  }
  return result;
}

function appendTailToMovie(clean, plan) {
  assert.ok(clean.length > 0 && clean.length + 20 <= MAX_MOOV_BYTES);
  assert.ok(plan.movieEnd - plan.videoEndMovie === plan.movieTail && plan.movieTail > 0
    && plan.videoEndMovie >= plan.audioEndMovie);
  const get = (entries, type) => {
    const matches = entries.filter(row => row.type === type);
    assert.equal(matches.length, 1, type);
    return matches[0];
  };
  const children = parent => boxes(clean, parent.body, parent.end);
  const root = boxes(clean, 0, clean.length);
  assert.deepEqual(root.map(box => box.type), ['moov']);
  const movie = get(root, 'moov');
  const tracks = children(movie).filter(box => box.type === 'trak');
  assert.equal(tracks.length, 2);
  const video = tracks[0];
  const handler = get(children(get(children(video), 'mdia')), 'hdlr');
  assert.equal(clean.toString('ascii', handler.body + 8, handler.body + 12), 'vide');
  const header = get(children(movie), 'mvhd'), track = get(children(video), 'tkhd'), owner = get(children(video), 'edts');
  const edits = get(children(owner), 'elst');
  for (const atom of [header, track, edits]) assert.equal(clean[atom.body], 1);
  assert.equal(clean.readUInt32BE(header.body + 20), MOVIE_SCALE);
  assert.equal(clean.readBigUInt64BE(header.body + 24), BigInt(plan.videoEndMovie));
  assert.equal(clean.readBigUInt64BE(track.body + 28), BigInt(plan.videoEndMovie));
  assert.equal(clean.readUInt32BE(edits.body + 4), 1);
  assert.equal(edits.end - edits.body, 28);
  assert.equal(clean.readBigUInt64BE(edits.body + 8), BigInt(plan.videoEndMovie));
  assert.equal(clean.readBigInt64BE(edits.body + 16), BigInt(plan.lead));
  assert.equal(clean.readUInt32BE(edits.body + 24), 65536);

  const result = Buffer.alloc(movie.end - movie.start + 20), insertion = edits.end;
  assert.ok(header.end <= insertion && track.end <= insertion && owner.end === insertion);
  clean.copy(result, 0, movie.start, insertion);
  clean.copy(result, insertion + 20 - movie.start, insertion);
  result.writeBigUInt64BE(BigInt(plan.movieTail), insertion - movie.start);
  result.writeBigInt64BE(-1n, insertion + 8 - movie.start);
  result.writeUInt32BE(65536, insertion + 16 - movie.start);
  result.writeBigUInt64BE(BigInt(plan.movieEnd), header.body + 24 - movie.start);
  result.writeBigUInt64BE(BigInt(plan.movieEnd), track.body + 28 - movie.start);
  result.writeUInt32BE(2, edits.body + 4 - movie.start);
  for (const outer of [movie, video, owner, edits]) {
    assert.ok(outer.start < insertion);
    result.writeUInt32BE(outer.end - outer.start + 20, outer.start - movie.start);
  }
  return result;
}

async function locateMoov(handle, length, signal) {
  const header = Buffer.alloc(16), sequence = [];
  let extendedMdat = false;
  for (let offset = 0; offset < length;) {
    requireCondition(length - offset >= 8 && sequence.length < 4, 'The owned MP4 box layout exceeds its finite structural limits.');
    await readExact(handle, header, offset, Math.min(16, length - offset), signal);
    let size = header.readUInt32BE();
    const type = header.toString('ascii', 4, 8);
    let headerBytes = 8;
    if (size === 1) {
      requireCondition(length - offset >= 16, 'The extended MP4 box is truncated.');
      size = Number(header.readBigUInt64BE(8)); headerBytes = 16;
    }
    requireCondition(Number.isSafeInteger(size) && size >= headerBytes && size <= length - offset, 'An MP4 box extends outside the sealed file.');
    sequence.push(type);
    if (type === 'mdat') extendedMdat = headerBytes === 16;
    if (type === 'moov') {
      requireCondition(headerBytes === 8 && offset + size === length && size + 20 <= MAX_MOOV_BYTES
        && sequence.join('/') === (extendedMdat ? 'ftyp/mdat/moov' : 'ftyp/free/mdat/moov'), 'The MP4 movie box is oversized or has an unsupported physical layout.');
      return { offset, size };
    }
    offset += size;
  }
  throw new ToolError('REMUX_OBS_MP4_UNQUALIFIED', 'The MP4 stage lacks a final movie box.');
}

async function planRestoration(stage, witness, signal, maxOutputBytes, onProgress) {
  const { clock, timeline } = requireObservation(witness);
  if (!witness.tail) return null;
  const seal = await readSealedStageContent(stage, { signal, onProgress, progressStage: 'obs-mp4-muxer-stage-hash' });
  const length = Number(seal.identity.size);
  requireCondition(Number.isSafeInteger(length) && length > 0 && length + 20 <= maxOutputBytes, 'The sealed OBS MP4 exceeds the output budget.');
  const handle = await fs.open(stage.file, 'r');
  try {
    checkHeld(await handle.stat({ bigint: true }), seal.identity);
    if (timeline) {
      const rewrite = await planMovieTail({ length, movieEnd: timeline.movieEnd, videoEnd: timeline.videoEnd,
        audioEnd: timeline.audioEnd, tail: timeline.tail, lead: timeline.lead, maxOutputBytes, signal,
        async read(at,n) { const bytes=Buffer.alloc(n); await readExact(handle,bytes,at,n,signal); return bytes; } });
      checkHeld(await handle.stat({ bigint: true }), seal.identity);
      return { rewrite, originalIdentity: seal.identity, bytes: rewrite.outputBytes };
    }
    const { offset, size } = await locateMoov(handle, length, signal);
    const bytes = Buffer.alloc(size);
    await readExact(handle, bytes, offset, size, signal);
    checkHeld(await handle.stat({ bigint: true }), seal.identity);
    const tail = appendTailToMovie(bytes, { movieEnd: clock.movieEnd, videoEndMovie: clock.videoEnd, audioEndMovie: clock.audioEnd,
      movieTail: clock.terminalEmpty, lead: clock.lead });
    return { prefixBytes: offset, tail, originalIdentity: seal.identity, bytes: length + 20 };
  } finally { await handle.close(); }
}

async function readExact(handle, buffer, position, length, signal) {
  for (let offset = 0; offset < length;) {
    signal?.throwIfAborted();
    const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
    requireCondition(bytesRead > 0, 'The complete owned media payload could not be read.');
    offset += bytesRead;
  }
}

async function comparePayloads(source, output, outputPath, signal) {
  const files = [source.file, outputPath];
  const handles = [];
  const hashes = [createHash('sha256'), createHash('sha256')];
  const buffers = [Buffer.alloc(1 << 20), Buffer.alloc(1 << 20)];
  try {
    for (const [index, file] of files.entries()) {
      const held = await fs.open(file, 'r');
      handles.push(held);
      checkHeld(await held.stat({ bigint: true }), index === 0 ? source.identity : output.identity);
    }
    for (const [track, input] of source.ranges.entries()) {
      const destination = output.ranges[track];
      assert.equal(input.length, destination.length);
      for (let i = 0; i < input.length; i += 2) {
        const size = input[i + 1] - input[i];
        assert.equal(size, destination[i + 1] - destination[i]);
        assert.ok(size > 0);
        for (let at = 0; at < size;) {
          const count = Math.min(size - at, buffers[0].length);
          await readExact(handles[0], buffers[0], input[i] + at, count, signal);
          await readExact(handles[1], buffers[1], destination[i] + at, count, signal);
          const left = buffers[0].subarray(0, count), right = buffers[1].subarray(0, count);
          assert.ok(left.equals(right), 'An ordered OBS coded packet changed.');
          hashes[track].update(left); at += count;
        }
      }
    }
    for (const [i, file] of files.entries()) assert.ok(sameIdentity(i === 0 ? source.identity : output.identity, await readSourceIdentity(file, { signal })));
  } finally { await Promise.all(handles.map(handle => handle.close())); }
  return hashes.map(hash => hash.digest('hex'));
}

async function writeFrameWitness(file, sortedPts, signal, read) {
  const spool = await fs.open(file, 'wx');
  const page = Buffer.alloc(64 << 10), digest = createHash('sha256');
  let pending = '', count = 0, used = 0, seenBytes = 0;
  async function flush() {
    signal?.throwIfAborted();
    for (let offset = 0; offset < used;) {
      const { bytesWritten } = await spool.write(page, offset, used - offset);
      assert.ok(bytesWritten > 0); offset += bytesWritten;
    }
    digest.update(page.subarray(0, used)); used = 0;
  }
  async function push(chunk) {
    seenBytes += chunk.length;
    pending += chunk.toString('ascii');
    let start = 0;
    for (let end = pending.indexOf('\n', start); end >= 0; end = pending.indexOf('\n', start)) {
      signal?.throwIfAborted();
      const fields = pending.slice(start, end).trimEnd().split('|');
      assert.equal(fields.shift(), 'frame');
      const row = Object.fromEntries(fields.map(part => part.split('=')));
      const pts = Number(row.best_effort_timestamp), duration = Number(row.duration);
      assert.deepEqual([row.stream_index, pts, duration, row.interlaced_frame], ['0', sortedPts[count], FRAME, '0']);
      if (used + 16 > page.length) await flush();
      page.writeBigInt64BE(BigInt(pts), used); page.writeBigInt64BE(BigInt(duration), used + 8);
      count++; used += 16; start = end + 1;
    }
    pending = pending.slice(start);
    assert.ok(pending.length <= 1024);
  }
  try {
    const result = await read(push);
    assert.equal(result.stdoutCapture.totalBytes, seenBytes);
    assert.equal(pending, '');
    assert.equal(count, sortedPts.length);
    await flush();
    await spool.sync();
    assert.equal((await spool.stat()).size, count * 16);
    return { frames: count, bytes: count * 16, sha256: digest.digest('hex') };
  } finally { await spool.close(); }
}

function hashSeekFrames(text) {
  const time = /^#tb 0: (\d+)\/(\d+)/m.exec(text);
  assert.ok(time);
  const [, n, d] = time;
  return text.split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(line => {
    const [index, , pts, , size, hash] = line.split(',').map(part => part.trim());
    assert.equal(index, '0');
    const scaled = BigInt(pts) * BigInt(n) * BigInt(VIDEO_SCALE);
    assert.equal(scaled % BigInt(d), 0n);
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(Number(size), 3110400);
    return { pts: Number(scaled / BigInt(d)), hash };
  });
}

async function collectObsMp4(options, witness) {
  const { assessment, outputId, runtimeIdentity, sourceProbe, outputProbe, sourcePath, outputPath, stageDirectory,
    run, signal, budget, ffmpeg, ffprobe, onProgress } = options;
  const source = requireObservation(witness);
  requireCondition(assessment.target === 'mp4' && runtimeIdentity === REGULAR_WINDOWS_PAIR && assessment.inputFamily === 'matroska'
    && options.sourceEnvelope === ENVELOPE && options.verificationMethod === METHOD && source.file === sourcePath
    && (options.maxConcurrentChildren ?? 1) === 1, 'OBS MP4 verification requires its exact prepared Windows invocation.');
  const { remuxProbeFingerprint, REMUX_VALIDATION_VERSION } = require('./remux-validation.cjs');
  const { remuxVerificationDescription } = require('./remux-contract.cjs');
  const sourceProbeFingerprint = remuxProbeFingerprint(sourceProbe), outputProbeFingerprint = remuxProbeFingerprint(outputProbe);
  assert.equal(sourceProbeFingerprint, assessment.sourceEvidenceFingerprint);
  await assertOrdinaryPath(stageDirectory, 'directory');
  const directory = await fs.mkdtemp(path.join(stageDirectory, 'remux-obs-mp4-evidence-'));
  const verificationClaim = remuxVerificationDescription(METHOD, 'matroska');
  const receipt = { version: 1, verificationMethod: METHOD, verificationClaim, sourcePath, outputPath,
    sourceProbeFingerprint, outputProbeFingerprint, directory, calls: [] };
  async function invoke(role, binary, args, stdoutLimit, onStdoutChunk) {
    onProgress?.({ stage: role, completed: receipt.calls.length, total: 9 });
    const call = { role, started: Date.now() };
    receipt.calls.push(call);
    try {
      const result = await run(binary, args, { signal, stdoutLimit, timeoutMs: budget.timeoutMs, stderrLimit: 64 * 1024,
        ...(onStdoutChunk ? { onStdoutChunk } : {}) });
      call.exitCode = result.exitCode;
      requireCondition(result.exitCode === 0 && result.stderr === '' && result.stderrCapture?.truncated === false
        && !result.stdoutCapture?.truncated, 'An OBS MP4 verification child did not close cleanly.');
      if (onStdoutChunk) requireCondition(result.stdout === '' && result.stdoutCapture.streamed === true,
        'The bounded PCM stream was not consumed completely.');
      return result;
    } finally { call.ended = Date.now(); }
  }
  try {
    await recheckSource(witness, signal, completed => onProgress?.({ stage: 'obs-mp4-source-hash-before-validation', completed }));
    const output = await observeOutput(outputPath, source, outputProbe, { budget, signal, onProgress });
    const [videoPacketSha256, audioPacketSha256] = output.packetHashes ?? await comparePayloads(source, output, outputPath, signal);
    const sortedPts = source.indexes ? null : [...source.clock.videoPts].sort((a, b) => a - b);
    const witnessPath = path.join(directory, 'decoded-presentation.bin');
    const readFrames = push => invoke('obs-mp4-complete-picture-clock', ffprobe, ['-v', 'error', '-threads', '4', '-protocol_whitelist', 'file,pipe',
      '-format_whitelist', 'mov', '-select_streams', 'v:0', '-show_frames', '-show_entries',
      'frame=stream_index,best_effort_timestamp,duration,interlaced_frame', '-of', 'compact=p=1:nk=0', '-i', outputPath],
      Math.min(budget.maxTextBytes, witness.videoPackets * 512), push);
    let frameWitness;
    if (source.indexes) {
      const spool = await fs.open(witnessPath, 'wx');
      let progressed = 0;
      try {
        frameWitness = await compareDecodedFrames({ index: source.indexes[0], signal, read: readFrames, async write(bytes) {
          for(let at=0;at<bytes.length;) {
            const {bytesWritten}=await spool.write(bytes,at,bytes.length-at);
            assert.ok(bytesWritten>0);at+=bytesWritten;
          }
          progressed += bytes.length / 16;
          onProgress?.({stage:'obs-mp4-paged-presentation',completed:progressed,total:witness.videoPackets});
        } });
        await spool.sync();
        assert.equal((await spool.stat()).size, frameWitness.bytes);
      } finally { await spool.close(); }
    } else frameWitness = await writeFrameWitness(witnessPath, sortedPts, signal, readFrames);
    const readPcm = async (file, family) => {
      let bytes = 0;
      const digest = createHash('sha256');
      const result = await invoke('obs-mp4-' + family + '-pcm', ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-xerror',
        '-threads', '1', '-protocol_whitelist', 'file,pipe', '-format_whitelist', family, '-i', file, '-map', '0:a:0',
        '-c:a:0', 'pcm_f32le', '-f', 'f32le', 'pipe:1'], budget.maxPcmBytes, chunk => {
          digest.update(chunk); bytes += chunk.length;
          if (source.indexes && bytes % (1 << 20) < chunk.length) onProgress?.({stage:'obs-mp4-'+family+'-pcm-bytes',completed:bytes,total:witness.sampleFrames*8});
        });
      assert.equal(bytes, result.stdoutCapture.totalBytes);
      assert.equal(bytes, witness.sampleFrames * 8);
      return digest.digest('hex');
    };
    const pcmSha256 = await readPcm(sourcePath, 'matroska');
    assert.equal(await readPcm(outputPath, 'mov'), pcmSha256, 'Complete presented AAC samples changed.');
    const seekRead = async (file, family, at) => hashSeekFrames((await invoke('obs-mp4-' + family + '-seek', ffmpeg,
      ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-copyts', '-protocol_whitelist', 'file,pipe', '-format_whitelist', family,
        '-seek_timestamp', '1', '-ss', (at / VIDEO_SCALE).toFixed(3), '-i', file, '-map', '0:v:0', '-frames:v', '4',
        '-c:v:0', 'rawvideo', '-pix_fmt', 'yuv420p', '-fps_mode:v:0', 'passthrough', '-enc_time_base:v:0', 'demux',
        '-hash', 'sha256', '-f', 'framehash', 'pipe:1'], 1 << 20)).stdout);
    const seek = [], starts = [0, Math.floor(witness.videoPackets / 2), witness.videoPackets - 4];
    const windows = starts.map(i => sortedPts?.slice(i, i + 4) ?? []);
    if (source.indexes) {
      let ordinal = 0;
      for await (const point of orderedVideoPts(source.indexes[0], signal)) {
        for (const [index, start] of starts.entries()) if (ordinal >= start && ordinal < start + 4) windows[index].push(Number(point));
        ordinal++;
      }
    }
    for (const window of windows) {
      assert.equal(window.length, 4);
      const at = window[0];
      const inputFrames = await seekRead(sourcePath, 'matroska', at);
      assert.deepEqual(inputFrames.map(row => row.pts), window);
      assert.deepEqual(await seekRead(outputPath, 'mov', at), inputFrames, 'The selected exact seek presentation changed.');
      seek.push({ at, frames: inputFrames });
    }
    await recheckSource(witness, signal, completed => onProgress?.({ stage: 'obs-mp4-source-hash-after-validation', completed }));
    const finalIdentity = await readSourceIdentity(outputPath, { signal });
    assert.ok(sameIdentity(finalIdentity, output.identity));
    const audioDisposition = { sourceEnabled: source.audioEnabled, sourceDefault: source.audioDefault,
      outputTrackFlags: output.audioTrackFlags, outputDefault: 1 };
    const copy = { audioDisposition, sourceSha256: source.sourceSha256, outputSha256: output.stageSha256, videoPackets: witness.videoPackets,
      audioPackets: witness.audioPackets, sampleFrames: witness.sampleFrames, movieEnd: witness.movieEnd, tail: witness.tail,
      videoPacketSha256, audioPacketSha256, pcmSha256, frameWitness, seek };
    Object.assign(receipt, { status: 'completed', sourceBefore: source.identity, sourceAfter: source.identity,
      outputBefore: output.identity, outputAfter: finalIdentity,
      essenceEvidence: { version: REMUX_VALIDATION_VERSION, complete: true, runtimeIdentity, outputId: outputId.toLowerCase(),
        sourceFingerprint: assessment.sourceFingerprint, sourceEvidenceFingerprint: sourceProbeFingerprint,
        outputEvidenceFingerprint: outputProbeFingerprint, outputFileSha256: output.stageSha256, verificationMethod: METHOD,
        verificationClaim, streams: [], obsMp4Copy: copy } });
    signal?.throwIfAborted();
    await fs.writeFile(path.join(directory, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    receipt.status = signal?.aborted ? 'cancelled' : 'failed';
    receipt.essenceEvidence = null;
    receipt.failure = { code: error.code || 'REMUX_OBS_MP4_UNVERIFIED', message: error.message };
    try { await fs.writeFile(path.join(directory, 'failure.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' }); }
    catch { receipt.persistenceFailed = true; }
  }
  return receipt;
}

async function requirePublication(witness, sealedStage, receipt, signal, onProgress) {
  const checked = receipt?.essenceEvidence?.obsMp4Copy;
  requireCondition(checked?.sourceSha256 === witness.sourceSha256 && checked.outputSha256 === sealedStage.sha256,
    'The checked OBS MP4 stage seal changed before publication.');
  await recheckSource(witness, signal, onProgress);
}

module.exports = { ENVELOPE, METHOD, OBS_AUDIO_TRACK_FLAGS, inspectNativeObsShape, observeSource, requireObservation, recheckSource, planRestoration, verifyObsMovieTiming, collectObsMp4, requirePublication, writeFrameWitness, locateMoov };
