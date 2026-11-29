'use strict';

const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { assertIdentityMatches, readFileStamp, sameStamp } = require('./source-identity.cjs');

const RESOLVE_SOURCE_CLASS = 'isom-hevc-main8-1080p30-bt709-aac48-stereo-linked-tmcd-v1';
const RESOLVE_COLOR_FILTER = 'setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
const colorRecord = Buffer.from('6e636c7800010001000100', 'hex');
const allowedSideData = 'H.26[45] User Data Unregistered SEI message';
const colorFields = ['color_primaries', 'color_transfer', 'color_space'];
const unknownColors = new Set([undefined, 'unknown', 'unspecified']);
const nativeWitnesses = new WeakMap();
const mediaWitnesses = new WeakMap();
const comparisons = new WeakMap();
const MAX_RESOLVE_FRAMES = 65536;

const need = (condition, message) => {
  if (!condition) throw Object.assign(new Error(message), { code: 'ENCODE_RESOLVE_EVIDENCE' });
};

function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, 'The Resolve input needs exactly one native ' + type + ' record in the selected track.');
  return matches[0];
}

async function verifyResolveContainerColor({ file, identity, video, signal }) {
  need(identity?.canonicalPath === file && /^0x[0-9a-f]{1,8}$/i.test(video.id),
    'The selected video must have a current native track identity.');
  await readNativeMetadata({ file, identity, signal, family: 'isobmff', maxRecords: 4096, timeoutMs: 15000,
    async withMetadata(meta) {
      const roots = meta.nodes.filter(node => !node.parent);
      const brand = one(roots, 'ftyp'), movie = one(roots, 'moov');
      need(brand.end - brand.body >= 8 && (await meta.read(brand.body, 4)).toString('ascii') === 'isom'
        && !meta.nodes.some(node => node.type === 'moof' || node.type === 'mvex'),
      'The Resolve color route requires a self-contained, non-fragmented isom MP4.');
      const tracks = movie.children.filter(node => node.type === 'trak');
      need(tracks.length === 3, 'The Resolve color route requires exactly three native tracks.');
      const selectedId = Number.parseInt(video.id, 16);
      const ids = new Set();
      let selected;
      for (const track of tracks) {
        const header = one(track.children, 'tkhd');
        need(header.end - header.body >= 24, 'The native track header is truncated.');
        const bytes = await meta.read(header.body, 24);
        need(bytes[0] === 0 || bytes[0] === 1, 'The native track header version is unsupported.');
        const id = bytes.readUInt32BE(bytes[0] === 0 ? 12 : 20);
        need(id > 0 && !ids.has(id), 'The native tracks need distinct nonzero identifiers.');
        ids.add(id);
        if (id === selectedId) selected = track;
      }
      need(selected, 'The selected video identifier does not exist in the native track table.');
      const media = one(selected.children, 'mdia');
      const handler = one(media.children, 'hdlr');
      need(handler.end - handler.body >= 12 && (await meta.read(handler.body + 8, 4)).toString('ascii') === 'vide',
        'The selected native track must be video.');
      const minf = one(media.children, 'minf');
      const dref = one(one(minf.children, 'dinf').children, 'dref');
      const ref = one(dref.children, 'url ');
      need(dref.children.length === 1 && ref.end - ref.body === 4 && (await meta.read(ref.body, 4)).readUInt32BE() === 1,
        'The selected native video must use a self-contained data reference.');
      const descriptions = one(one(minf.children, 'stbl').children, 'stsd');
      const sample = one(descriptions.children, 'hvc1');
      need(descriptions.children.length === 1 && (await meta.read(descriptions.body, 8)).readUInt32BE(4) === 1,
        'The selected video must have one HEVC sample description.');
      const configuration = one(sample.children, 'hvcC');
      const color = one(sample.children, 'colr');
      need(configuration.end - configuration.body > 0 && color.end - color.body === colorRecord.length
        && (await meta.read(color.body, colorRecord.length)).equals(colorRecord),
      'The selected HEVC sample entry must explicitly declare limited-range BT.709 in one native nclx record.');
    } });
  const witness = Object.freeze({});
  nativeWitnesses.set(witness, { identity: structuredClone(identity), videoId: video.id });
  return witness;
}

function requireResolveContainerColor(witness, identity, videoId) {
  const observed = nativeWitnesses.get(witness);
  need(observed && observed.videoId === videoId && sameStamp(identity, observed.identity),
    'The Resolve color repair needs the current native declaration for this exact source and track.');
}

function exactInteger(value, name) {
  need(typeof value === 'string' && /^-?(0|[1-9][0-9]{0,14})$/.test(value), 'Missing or unsafe ' + name + '.');
  return BigInt(value);
}

function timeBase(stream) {
  need(/^[1-9][0-9]{0,8}\/[1-9][0-9]{0,8}$/.test(stream.time_base), 'A measured stream time base is required.');
  return stream.time_base.split('/').map(BigInt);
}

function parts(row) {
  return [exactInteger(row.pts, 'presentation timestamp'), exactInteger(row.duration, 'coded duration')];
}

const FRAME_FIELDS = ['media_type', 'stream_index', 'pts', 'duration', 'width', 'height', 'pix_fmt', 'interlaced_frame',
  'sample_aspect_ratio', 'chroma_location', 'color_range', ...colorFields, 'side_data_type'];
const AUDIO_FIELDS = ['media_type', 'stream_index', 'pts', 'duration', 'data_hash', 'nb_samples', 'sample_fmt',
  'side_data_type', 'skip_samples', 'discard_padding'];
const guards = ['-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm'];

async function scan(run, ffprobe, argv, consume, maxRows, signal) {
  const { lineSink } = require('./operation-evidence.cjs');
  let rows = 0, bytes = 0;
  const sink = lineSink(line => {
    need(++rows <= maxRows, 'The Resolve evidence exceeds its declared row budget.');
    consume(line);
  }, { maxBytes: maxRows * 1024, maxRecords: maxRows, signal });
  const result = await run(ffprobe, argv, { signal, timeoutMs: 30000 + maxRows * 20, stderrLimit: 65536,
    stdoutLimit: maxRows * 1024, onStdoutChunk: async chunk => { bytes += chunk.length; await sink.push(chunk); } });
  need(result.exitCode === 0 && result.stderr === '' && result.stdout === '' && result.stdoutCapture?.streamed === true
    && result.stdoutCapture.truncated === false && result.stdoutCapture.totalBytes === bytes && rows > 0,
  'The complete Resolve evidence child did not close with clean, untruncated observations.');
  await sink.finish();
}

async function collectResolveEncodeMedia({ file, identity, video, audio, frameCount, source, ffprobe, run, signal }) {
  need(Number.isSafeInteger(video?.index) && Number.isSafeInteger(audio?.index) && video.index !== audio.index
    && Number.isSafeInteger(frameCount) && frameCount > 0 && frameCount <= MAX_RESOLVE_FRAMES,
    'The Resolve route needs a bounded, complete declared video frame count.');
  const stamp = async () => assertIdentityMatches(identity, await readFileStamp(file), {
    message: 'The held Resolve input or output changed during complete verification.', stage: 'resolve-source-verification',
  });
  await stamp();
  const { compactRow } = require('./operation-evidence.cjs');
  const frames = [], packets = [], decodedAudio = [];
  let audioHeader;
  await scan(run, ffprobe, [...guards, '-select_streams', String(video.index), '-show_frames', '-show_entries',
    'frame=' + FRAME_FIELDS.slice(0, -1).join(',') + ':frame_tags=:frame_side_data=side_data_type',
    '-of', 'compact=p=1:nk=0:escape=c', '-i', file], line => {
    const row = compactRow(line, 'frame', FRAME_FIELDS);
    const sameColor = colorFields.every(key => row[key] === 'bt709');
    const missingColor = colorFields.every(key => unknownColors.has(row[key]));
    need(row.media_type === 'video' && row.stream_index === String(video.index) && row.width === '1920' && row.height === '1080'
      && row.pix_fmt === 'yuv420p' && row.interlaced_frame === '0' && row.sample_aspect_ratio === '1:1'
      && row.chroma_location === 'left' && row.color_range === 'tv' && (sameColor || source && missingColor)
      && (row.side_data_type === undefined || row.side_data_type === allowedSideData),
    'A complete decoded picture has incompatible or conflicting color, geometry or side data.');
    const time = parts(row);
    need(time[1] > 0n && (!frames.length ? time[0] === 0n : time[0] > frames.at(-1)[0]),
      'Complete Resolve picture timestamps must begin at zero and increase.');
    if (source) need(video.time_base === '1/15360' && time[0] === BigInt(frames.length) * 512n && time[1] === 512n,
      'The complete Resolve source does not match the measured 30 fps frame clock.');
    frames.push(time);
  }, frameCount, signal);
  need(frames.length === frameCount, 'Complete Resolve video did not match the declared frame count.');
  await stamp();
  await scan(run, ffprobe, [...guards, '-select_streams', String(audio.index), '-show_packets', '-show_frames', '-show_streams', '-show_data_hash', 'sha256',
    '-show_entries', 'packet=stream_index,pts,duration,data_hash:packet_tags=:packet_side_data=side_data_type,skip_samples,discard_padding'
      + ':frame=media_type,stream_index,pts,nb_samples,sample_fmt:frame_tags=:frame_side_data='
      + ':stream=index,extradata_hash:stream_tags=:stream_disposition=',
    '-of', 'compact=p=1:nk=0:escape=c', '-i', file], line => {
    if (line.startsWith('stream|')) {
      const row = compactRow(line, 'stream', ['index', 'extradata_hash']);
      need(audioHeader === undefined && row.index === String(audio.index) && /^SHA256:[a-f0-9]{64}$/i.test(row.extradata_hash),
        'The copied AAC stream needs one exact decoder-configuration digest.');
      audioHeader = row.extradata_hash.toLowerCase();
    } else if (line.startsWith('packet|')) {
      const row = compactRow(line, 'packet', AUDIO_FIELDS);
      need(row.stream_index === String(audio.index) && /^SHA256:[a-f0-9]{64}$/i.test(row.data_hash), 'A copied AAC packet is missing exact payload evidence.');
      const padding = [row.side_data_type, row.skip_samples, row.discard_padding];
      need(padding.every(value => value === undefined) || padding[0] === 'Skip Samples'
        && padding.slice(1).every(value => typeof value === 'string' && /^(0|[1-9][0-9]{0,3})$/.test(value)),
      'The copied AAC packet has unresolved padding or side data.');
      const time = parts(row);
      need(time[1] > 0n, 'The copied AAC packet has no positive duration.');
      packets.push({ time, hash: row.data_hash.toLowerCase(), padding: padding.join(':') });
    } else {
      const row = compactRow(line, 'frame', AUDIO_FIELDS);
      need(row.media_type === 'audio' && row.stream_index === String(audio.index) && row.sample_fmt === 'fltp',
        'The decoded copied AAC frame has an unexpected stream or sample format.');
      const samples = exactInteger(row.nb_samples, 'decoded AAC sample count');
      need(samples > 0n && samples <= 1024n, 'The decoded AAC frame has an invalid sample count.');
      decodedAudio.push([exactInteger(row.pts, 'decoded AAC presentation timestamp'), samples]);
    }
  }, frameCount * 5 + 64, signal);
  await stamp();
  need(audioHeader && packets.length > 0 && decodedAudio.length > 0, 'Complete Resolve audio evidence is required.');
  const witness = Object.freeze({});
  mediaWitnesses.set(witness, { frames, packets, decodedAudio, audioHeader, videoBase: timeBase(video), audioBase: timeBase(audio), source, file });
  return witness;
}

function compareResolveEncodeMedia(sourceWitness, outputWitness, { plan, outputProbe }) {
  const source = mediaWitnesses.get(sourceWitness), output = mediaWitnesses.get(outputWitness);
  need(source?.source === true && output?.source === false && source.file !== output.file,
    'Resolve verification requires the complete, separately held source and stage observations.');
  const delta = (a, b, [an, ad], [bn, bd]) => {
    const difference = a * an * bd - b * bn * ad;
    return (difference < 0n ? -difference : difference) * 1000n <= ad * bd;
  };
  const pair = (a, b, ab, bb) => delta(a[0], b[0], ab, bb) && delta(a[1], b[1], ab, bb);
  need(output.videoBase[0] === 1n && output.videoBase[1] === 1000n
    && output.audioBase[0] === 1n && output.audioBase[1] === 1000n,
  'The verified Matroska output needs its measured 1 ms clocks.');
  need(source.frames.length === output.frames.length && source.frames.every((row, index) => pair(row, output.frames[index], source.videoBase, output.videoBase)),
    'The output picture timestamps or durations differ by more than one Matroska tick.');
  need(source.audioHeader === output.audioHeader, 'The copied AAC decoder configuration changed.');
  need(source.packets.length === output.packets.length && source.packets.every((row, index) => {
    const matched = output.packets[index];
    return row.hash === matched.hash && row.padding === matched.padding && pair(row.time, matched.time, source.audioBase, output.audioBase);
  }), 'The copied AAC packets, padding or timestamps changed.');
  need(source.decodedAudio.length === output.decodedAudio.length && source.decodedAudio.every(([pts, samples], index) => {
    const [matchedPts, matchedSamples] = output.decodedAudio[index];
    return samples === matchedSamples && delta(pts, matchedPts, source.audioBase, output.audioBase);
  }), 'The copied AAC decoded sample counts or timestamps changed.');
  const { fingerprintEncodeSource } = require('./encode-operation.cjs');
  const verified = Object.freeze({ frames: source.frames.length, packets: source.packets.length,
    samples: Number(source.decodedAudio.reduce((sum, [, samples]) => sum + samples, 0n)) });
  comparisons.set(verified, { plan, outputFingerprint: fingerprintEncodeSource(outputProbe) });
  return verified;
}

function requireResolveEncodeEvidence(verified, plan, outputProbe) {
  const observed = comparisons.get(verified);
  const { fingerprintEncodeSource } = require('./encode-operation.cjs');
  need(observed?.plan === plan && observed.outputFingerprint === fingerprintEncodeSource(outputProbe),
    'Complete Resolve picture and copied AAC evidence is required for this exact output.');
  return verified;
}

module.exports = { RESOLVE_SOURCE_CLASS, RESOLVE_COLOR_FILTER, MAX_RESOLVE_FRAMES, verifyResolveContainerColor, requireResolveContainerColor,
  collectResolveEncodeMedia, compareResolveEncodeMedia, requireResolveEncodeEvidence };
