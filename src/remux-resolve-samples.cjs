'use strict';

const { ToolError } = require('./process-runner.cjs');
const { normalizeProbe } = require('./inspection.cjs');
const { MAX_RESOLVE_FRAMES } = require('./encode-resolve-color.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { isoSeeking } = require('./remux-native-samples.cjs');
const { requireResolveRemuxSource, verifyResolveRemuxNativeOutput } = require('./remux-resolve-timecode.cjs');
const { assertIdentityMatches, readSourceIdentity } = require('./source-identity.cjs');

const AUDIO_SCALE = 48000n;
const AUDIO_STEP = 1024n;

function need(ok, message) {
  if (!ok) throw new ToolError('REMUX_RESOLVE_SAMPLE_TABLES', message);
}

function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, 'Resolve Remux requires exactly one native ' + type + ' table.');
  return matches[0];
}

function exact(value, limit) {
  need(/^(0|[1-9][0-9]{0,9})$/.test(String(value)), 'The inspected Resolve count or clock is incomplete.');
  const n = BigInt(value);
  need(n <= limit, 'The inspected Resolve count or clock exceeds its bounded table scope.');
  return n;
}

function layout(normalized, clock) {
  const [video, audio, timecode] = normalized.streams;
  const videoCount = exact(video.nb_frames, BigInt(MAX_RESOLVE_FRAMES));
  const videoStep = BigInt(clock.step);
  const maxAudioPackets = Math.ceil(MAX_RESOLVE_FRAMES * 48000 / clock.rate / Number(AUDIO_STEP)) + 2;
  const audioCount = exact(audio.nb_frames, BigInt(maxAudioPackets));
  need(videoCount > 0n && audioCount > 0n && video.time_base === `1/${clock.scale}` && audio.time_base === '1/48000'
    && video.r_frame_rate === `${clock.rate}/1` && video.avg_frame_rate === `${clock.rate}/1`
    && String(video.start_pts) === '0' && String(audio.start_pts) === '0',
  'The measured Resolve tracks must carry the original video and AAC time bases and start at zero.');
  const specs = [
    { kind: 'video', scale: BigInt(clock.scale), count: videoCount, step: videoStep,
      duration: exact(video.duration_ts, videoStep * videoCount) },
    { kind: 'audio', scale: AUDIO_SCALE, count: audioCount, step: AUDIO_STEP,
      duration: exact(audio.duration_ts, AUDIO_STEP * audioCount) },
  ];
  need(specs[0].duration === videoStep * videoCount && specs[1].duration > 0n,
    'The inspected Resolve file must carry complete video and positive audio clocks.');
  if (timecode) specs.push({ kind: 'data', scale: BigInt(clock.scale), count: 1n, step: specs[0].duration, duration: specs[0].duration });
  return specs;
}

function integerReader(meta) {
  return async (atom, offset, length, signed = false) => {
    need(offset >= 0 && [1, 2, 3, 4, 8].includes(length) && atom.body + offset + length <= atom.end,
      'A Resolve native timestamp or index extends beyond its atom.');
    const bytes = await meta.read(atom.body + offset, length);
    if (length === 8) return signed ? bytes.readBigInt64BE() : bytes.readBigUInt64BE();
    return BigInt(signed ? bytes.readIntBE(0, length) : bytes.readUIntBE(0, length));
  };
}

async function timeHeader(node, integer) {
  const version = await integer(node, 0, 1);
  need(version <= 1n && await integer(node, 1, 3) === 0n, 'The Resolve native time header has unsupported flags or version.');
  const expected = node.type === 'mvhd' ? [100, 112] : [24, 36];
  need(node.end - node.body === expected[Number(version)], 'A Resolve native time header has a noncanonical extent.');
  const offset = version === 0n ? 12 : 20;
  return { scale: await integer(node, offset, 4), duration: await integer(node, offset + 4, version === 0n ? 4 : 8) };
}

async function trackInterval(track, integer, spec, movieScale) {
  const media = one(track.children, 'mdia');
  const header = await timeHeader(one(media.children, 'mdhd'), integer);
  const edit = one(one(track.children, 'edts').children, 'elst');
  const version = await integer(edit, 0, 1);
  const size = version === 0n ? 4 : 8;
  need(version <= 1n && await integer(edit, 1, 3) === 0n && await integer(edit, 4, 4) === 1n
    && edit.end - edit.body === 12 + size * 2 && await integer(edit, 8 + size * 2, 4) === 65536n,
  'Each measured Resolve track must have a single unity-rate native edit.');
  const editDuration = await integer(edit, 8, size);
  const start = await integer(edit, 8 + size, size, true);
  const roundedDuration = (spec.duration * movieScale + spec.scale - 1n) / spec.scale;
  need(header.scale === spec.scale && header.duration === spec.count * spec.step && editDuration === roundedDuration
    && start >= 0n && (spec.kind === 'video' || start + spec.duration <= header.duration),
  'The original Resolve edit and complete media sample clock must agree.');
  return { editDuration, mediaStart: start, mediaScale: header.scale, mediaDuration: header.duration };
}

function requireLocalTables(meta, tracks) {
  const parents = new Set(tracks.map(track => one(one(one(track.children, 'mdia').children, 'minf').children, 'stbl')));
  const kinds = new Set(['stsd', 'stts', 'ctts', 'stsz', 'stz2', 'stsc', 'stco', 'co64', 'stss', 'sdtp', 'stps']);
  need(meta.nodes.every(node => !kinds.has(node.type) || parents.has(node.parent)),
    'A Resolve sample table is outside its own native stbl.');
}

async function observeSide(side, signal, source, clock) {
  const probe = side.probe;
  const specs = layout(probe, clock);
  const count = specs.reduce((sum, spec) => sum + Number(spec.count), 0);
  const observation = await readNativeMetadata({ file: side.file, identity: side.identity, family: 'isobmff',
    maxRecords: count, timeoutMs: 60000, signal, async withMetadata(meta) {
      const integer = integerReader(meta);
      need(!['sidx', 'ssix', 'mfra', 'tfra'].some(type => meta.seenTypes.has(type)),
        'The measured flat Resolve route does not carry a separate native seek index.');
      const movie = one(meta.nodes.filter(node => !node.parent), 'moov');
      const movieClock = await timeHeader(one(movie.children, 'mvhd'), integer);
      need(movieClock.scale === BigInt(clock.scale),
        'The Resolve movie must retain the exact bound native edit scale.');
      const trackNodes = movie.children.filter(node => node.type === 'trak');
      need(trackNodes.length === specs.length, 'Native sample tables disagree with the inspected track membership.');
      const inputs = trackNodes.map((node, index) => ({ node, index, trackId: index + 1,
        selected: true, kind: specs[index].kind, stream: probe.streams[index] }));
      requireLocalTables(meta, trackNodes);
      const intervals = [];
      for (const [index, track] of trackNodes.entries()) intervals.push(await trackInterval(track, integer, specs[index], movieClock.scale));
      const longestEdit = intervals.reduce((longest, interval) => interval.editDuration > longest ? interval.editDuration : longest, 0n);
      // The measured Resolve original declares the video endpoint in mvhd.
      // The output declares the longest retained edit, including carried audio.
      need(movieClock.duration === longestEdit || source && movieClock.duration === intervals[0].editDuration,
        'The native movie duration disagrees with its edited track endpoints.');
      const sampleMap = await isoSeeking({ meta, tracks: inputs, integer });
      need(sampleMap.packets.length === count, 'The native sample counts are incomplete.');
      const orderedExtents = sampleMap.packets.slice().sort((a, b) => a.start - b.start);
      need(orderedExtents.every((packet, index) => index === 0 || orderedExtents[index - 1].end <= packet.start),
        'Two Resolve native samples overlap in the file.');

      const tracks = specs.map((spec, index) => {
        const interval = intervals[index], state = sampleMap.states.get(index + 1);
        need(state && BigInt(state.packets.length) === spec.count, 'The native count differs from the inspected Resolve track.');
        const rows = state.packets.map((packet, ordinal) => {
          need(packet.duration === spec.step && packet.dts === BigInt(ordinal) * spec.step,
            'The native Resolve decode clock left its measured sample grid.');
          const pts = packet.pts - interval.mediaStart, dts = packet.dts - interval.mediaStart;
          if (spec.kind !== 'video') need(pts === dts, 'A non-video sample has an unexpected composition time.');
          return Object.freeze({ offset: packet.start, size: packet.end - packet.start, pts, dts, duration: packet.duration, key: packet.key });
        });
        const indexRows = [...state.indexed];
        if (spec.kind === 'video') {
          const ordered = rows.map(row => row.pts).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
          need(indexRows.length > 0 && ordered.every((pts, ordinal) => pts === BigInt(ordinal) * spec.step),
            'The original Resolve presentation grid or native HEVC access points are incomplete.');
        }
        return Object.freeze({ interval: Object.freeze(interval), index: index + 1, indexRows: Object.freeze(indexRows), rows: Object.freeze(rows) });
      });
      return { tracks, movieDuration: movieClock.duration };
    } });
  assertIdentityMatches(side.identity, await readSourceIdentity(side.file, { signal }),
    { digest: true, stage: 'resolve-remux-sample-tables', message: 'The Resolve file changed during sample-table verification.' });
  return observation;
}

function equalRecord(before, after) {
  return Object.keys(before).every(key => before[key] === after[key]);
}

// Establish each file's own extents and edited sample clocks. The caller's
// complete payload and decoded seek checks still bind what those extents carry.
async function observeResolveRemuxSamplePair({ source, output, sourceWitness, signal }) {
  const snapshot = side => ({ file: side.file, identity: structuredClone(side.identity), probe: normalizeProbe(side.probe) });
  const input = snapshot(source), stage = snapshot(output);
  const { videoClock } = requireResolveRemuxSource(sourceWitness, input);
  await verifyResolveRemuxNativeOutput({ ...stage, sourceWitness, sourceIdentity: input.identity, sourceProbe: input.probe, signal });
  const originalMovie = await observeSide(input, signal, true, videoClock);
  const savedMovie = await observeSide(stage, signal, false, videoClock);
  const before = originalMovie.tracks, after = savedMovie.tracks;
  for (const [i, current] of after.entries()) {
    const original = before[i];
    need(equalRecord(original.interval, current.interval) && original.rows.length === current.rows.length
      && original.indexRows.length === current.indexRows.length && original.indexRows.every((ordinal, index) => ordinal === current.indexRows[index]),
    'Resolve Remux changed a native edit, media clock or indexed access point.');
    for (const [index, row] of current.rows.entries()) {
      const { offset: _oldOffset, ...old } = original.rows[index];
      const { offset: _newOffset, ...now } = row;
      need(equalRecord(old, now), 'Resolve Remux changed a native sample size, edited clock or access point.');
    }
  }
  await Promise.all([input, stage].map(async side => assertIdentityMatches(side.identity, await readSourceIdentity(side.file, { signal }),
    { digest: true, stage: 'resolve-remux-sample-pair', message: 'The Resolve file changed during the paired comparison.' })));
  return Object.freeze({ source: Object.freeze(before), output: Object.freeze(after), videoClock,
    durationSummary: Object.freeze({ source: originalMovie.movieDuration, output: savedMovie.movieDuration, scale: BigInt(videoClock.scale) }) });
}

module.exports = { observeResolveRemuxSamplePair };
