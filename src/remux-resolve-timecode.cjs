'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { ToolError } = require('./process-runner.cjs');
const { normalizeProbe } = require('./inspection.cjs');
const { describeResolveRemuxPreservationSource } = require('./encode-preservation.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { isoValue } = require('./remux-native-isobmff.cjs');
const { assertIdentityMatches, readSourceIdentity, sameIdentity } = require('./source-identity.cjs');

const evidenceCode = 'REMUX_RESOLVE_TIMECODE_EVIDENCE';
const colorRecord = Buffer.from('6e636c7800010001000100', 'hex');
const trackTypes = Object.freeze(['vide', 'soun', 'tmcd']);
const entryTypes = Object.freeze(['hvc1', 'mp4a', 'tmcd']);
const witnesses = new WeakMap();

const quicktimeColor = Buffer.from('6e636c63000100010001', 'hex');
const quicktimeAudioHeader = Buffer.from('0000000000000001000200000000000000030010fffe0000000100000000004840e7700000000000000000027f00000000000000000000000000000000000400', 'hex');
const quicktimeTimedDisplay = Buffer.from('00000018676d696e000000000040800080008000000000000000002c7465787400010000000000000000000000000000000100000000000000000000000000004000000000000036746d63640000002e74636d690000000000000000000c0000000000000000ffffffffffff0d4c7563696461204772616e6465','hex');
const quicktimeDataHandler = Buffer.from('0000000064686c72616c697300000000000000000000000017436f7265204d6564696120446174612048616e646572','hex');
// The complete coded-range and PCM receipt covers these exact source bytes.
const quicktimeSourceBytes = 183062724;
const quicktimeSourceSha256 = '2009df3555708aeef892e88527eeaabb4763cd2b1a4d731e8d39e571e93d41b2';
const quicktimeVideoConfig = 'SHA256:44b20b5799ba8af50d30bc2efa55cf3d213504ad55817b07f08e7cf66af422c3';
const quicktimeAudioConfig = 'SHA256:b65f22439176f7827a0d82a66b34477888f0287450985d8e3dc836d7e32ce79b';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function describeQuicktime24(probe) {
  const [video, audio, timed] = probe.streams ?? [], [group] = probe.stream_groups ?? [];
  if (probe.streams?.length !== 3 || probe.stream_groups?.length !== 1 || probe.chapters?.length || probe.programs?.length
      || probe.format?.tags?.major_brand !== 'qt  ' || Number(probe.format.size) !== quicktimeSourceBytes
      || probe.format.start_time !== '0.000000' || video.codec_type !== 'video' || video.codec_name !== 'hevc'
      || video.codec_tag_string !== 'hvc1' || video.profile !== 'Main' || video.width !== 1920 || video.height !== 1080
      || video.pix_fmt !== 'yuv420p' || video.field_order !== 'progressive' || video.sample_aspect_ratio !== '1:1'
      || video.r_frame_rate !== '24/1' || video.avg_frame_rate !== '24/1' || video.time_base !== '1/12288'
      || Number(video.nb_frames) !== 33122 || Number(video.duration_ts) !== 16958464 || Number(video.start_pts) !== 0
      || video.color_range !== 'tv' || video.color_space !== 'bt709' || video.color_transfer !== 'bt709' || video.color_primaries !== 'bt709'
      || video.extradata_hash !== quicktimeVideoConfig || audio.codec_type !== 'audio' || audio.codec_name !== 'aac'
      || audio.codec_tag_string !== 'mp4a' || audio.profile !== 'LC' || audio.time_base !== '1/48000' || Number(audio.start_pts) !== 0
      || audio.sample_rate !== '48000' || audio.channels !== 2 || audio.channel_layout !== 'stereo'
      || Number(audio.nb_frames) !== 64692 || Number(audio.duration_ts) !== 66244608 || audio.extradata_hash !== quicktimeAudioConfig
      || timed.codec_type !== 'data' || timed.codec_tag_string !== 'tmcd'
      || video.tags?.timecode !== '01:00:00:00' || timed.tags?.timecode !== video.tags.timecode
      || group?.type !== 'Track Reference' || probe.mediaEvidence?.container?.streamGroups?.value?.[0]?.streamIndexes?.length !== 2
      || !probe.mediaEvidence.container.streamGroups.value[0].streamIndexes.includes(0)
      || !probe.mediaEvidence.container.streamGroups.value[0].streamIndexes.includes(2)
      || probe.streams.some(stream => (stream.side_data_list || []).length)) return null;
  return Object.freeze({
    videoIndex: 0, audioIndex: 1, streamIndex: 2, relationshipIndex: group.index,
    streamFingerprint: digest(timed), relationshipFingerprint: digest(group), probeFingerprint: digest(probe),
    label: 'Stream 2: timed timecode (tmcd) and its linked video relationship', videoClock: Object.freeze({ rate: 24, scale: 12288, step: 512 }),
  });
}

async function bindQuicktimeSource(file, identity, signal) {
  need(identity.size === String(quicktimeSourceBytes), 'The 24 fps QuickTime source is outside its measured evidence.');
  const handle = await fs.open(file, 'r');
  try {
    const before = await handle.stat({ bigint: true });
    const stamp = stat => ({ canonicalPath: file, ...Object.fromEntries(['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].map(key => [key, String(stat[key])])) });
    assertIdentityMatches(identity, stamp(before), { stage: 'quicktime-source-evidence' });
    need(before.isFile() && before.nlink === 1n, 'The 24 fps proof requires one ordinary current source file.');
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const block of handle.createReadStream({ autoClose: false, highWaterMark: 1024 ** 2, signal })) {
      bytes += block.length;
      need(bytes <= quicktimeSourceBytes, 'The 24 fps QuickTime source grew during evidence binding.');
      hash.update(block);
    }
    need(bytes === quicktimeSourceBytes && hash.digest('hex') === quicktimeSourceSha256,
      'This 24 fps QuickTime source does not match the complete coded-range and AAC evidence.');
    assertIdentityMatches(identity, stamp(await handle.stat({ bigint: true })), { stage: 'quicktime-source-evidence' });
  } finally { await handle.close(); }
}


function need(condition, message) {
  if (!condition) throw new ToolError(evidenceCode, message);
}

function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, 'Resolve Remux requires exactly one native ' + type + ' in the expected location.');
  return matches[0];
}

function describeSource(probe) {
  const description = describeResolveRemuxPreservationSource(probe) || describeQuicktime24(probe);
  const [video, audio, timed] = probe.streams;
  const [group] = probe.stream_groups ?? [];
  need(description && audio.codec_tag_string === 'mp4a'
    && probe.streams.every((stream, index) => stream.index === index && stream.id === '0x' + (index + 1))
    && group?.index === 0 && group.id === timed.id && String(group.nb_streams) === '2'
    && timed.time_base === `1/${description.videoClock.scale}` && String(timed.start_pts) === '0' && String(timed.nb_frames) === '1'
    && String(timed.duration_ts) === String(video.duration_ts),
  'The inspected streams must describe the single linked Resolve timecode track and its original clock.');
  return description;
}

async function checkSingleEntry(meta, node, type) {
  const entry = one(node.children, type);
  const header = await meta.read(node.body, 8);
  need(header.readUInt32BE() === 0 && header.readUInt32BE(4) === 1 && node.children.length === 1,
    'Resolve Remux requires one ordinary native sample or data-reference entry.');
  return entry;
}

async function nativeTrackEntry(meta, track, index) {
  const tkhd = one(track.children, 'tkhd');
  need(tkhd.end - tkhd.body >= 24, 'A Resolve track header is truncated.');
  const head = await meta.read(tkhd.body, 24);
  need(head[0] <= 1 && head.readUInt32BE(head[0] === 0 ? 12 : 20) === index + 1,
    'The native track IDs and order disagree with the inspected Resolve streams.');

  const media = one(track.children, 'mdia'), handler = one(media.children, 'hdlr');
  need(handler.end - handler.body >= 12 && (await meta.read(handler.body + 8, 4)).toString('latin1') === trackTypes[index],
    'A native handler disagrees with the inspected Resolve track role.');
  const minf = one(media.children, 'minf');
  const dref = one(one(minf.children, 'dinf').children, 'dref');
  const url = await checkSingleEntry(meta, dref, 'url ');
  need(url.end - url.body === 4 && (await meta.read(url.body, 4)).readUInt32BE() === 1,
    'Resolve Remux requires a self-contained native data reference.');

  const samples = one(minf.children, 'stbl');
  const entry = await checkSingleEntry(meta, one(samples.children, 'stsd'), entryTypes[index]);
  need(entry.end - entry.body >= 8 && (await meta.read(entry.body, 8)).equals(Buffer.from('0000000000000001', 'hex')),
    'The native sample entry must select the single self-contained reference.');
  return { entry, samples, minf };
}

async function checkTimecode(meta, track, timed, reference, clock, movieData) {
  const edge = one(reference.children, 'tmcd');
  need(reference.children.length === 1 && edge.end - edge.body === 4
    && (await meta.read(edge.body, 4)).readUInt32BE() === 3,
  'The Resolve video must link once to the original native timecode track ID.');
  if (clock.rate === 24) {
    const display = one(track.minf.children, 'gmhd');
    need(display.end - display.body === quicktimeTimedDisplay.length
      && (await meta.read(display.body, quicktimeTimedDisplay.length)).equals(quicktimeTimedDisplay),
    'The approved QuickTime timecode display must belong only to the omitted track.');
  }
  const sample = track.entry;
  need(sample.end - sample.body === 28, 'The native timecode sample description has an unsupported extent.');
  const bytes = await meta.read(sample.body + 8, 20);
  need(bytes.readUInt32BE(0) === 0 && bytes.readUInt32BE(4) === 0 && bytes.readUInt32BE(8) === clock.scale
    && bytes.readUInt32BE(12) === clock.step && bytes.readUInt32BE(16) === clock.rate * 2 ** 24
    && 'SHA256:' + createHash('sha256').update(bytes).digest('hex') === timed.extradata_hash,
  'The original native timecode declaration must agree with the measured picture clock.');
  const sizes = one(track.samples.children, 'stsz');
  need(!track.samples.children.some(node => node.type === 'stz2') && sizes.end - sizes.body === 12
    && (await meta.read(sizes.body, 12)).equals(Buffer.from('000000000000000400000001', 'hex')),
  'The native timecode track must contain the single measured four-byte sample.');
  // Verify the actual non-drop starting count at its single held sample,
  // using the same data reference that the validated description selects.
  const chunks = one(track.samples.children, 'stsc');
  need(chunks.end - chunks.body === 20
    && (await meta.read(chunks.body, 20)).equals(Buffer.from('0000000000000001000000010000000100000001', 'hex')),
  'The linked timecode sample must occupy its single declared chunk.');
  const offsets = track.samples.children.filter(node => node.type === 'stco' || node.type === 'co64');
  need(offsets.length === 1, 'The linked timecode sample requires exactly one chunk offset.');
  const offsetTable = offsets[0], width = offsetTable.type === 'stco' ? 4 : 8;
  need(offsetTable.end - offsetTable.body === 8 + width, 'The linked timecode chunk offset has an invalid extent.');
  const record = await meta.read(offsetTable.body, 8 + width);
  const offset = width === 4 ? BigInt(record.readUInt32BE(8)) : record.readBigUInt64BE(8);
  need(record.readUInt32BE(0) === 0 && record.readUInt32BE(4) === 1
    && offset >= BigInt(movieData.body) && offset + 4n <= BigInt(movieData.end),
  'The linked timecode sample must be fully contained in the original local media.');
  const label = Object.entries(timed.tags || {}).find(([key]) => key.toLowerCase() === 'timecode')?.[1];
  const fields = /^(\d{2}):([0-5]\d):([0-5]\d):(\d{2})$/.exec(label);
  need(fields && Number(fields[4]) < clock.rate, 'The native non-drop timecode requires a matching starting label.');
  const count = (((Number(fields[1]) * 60 + Number(fields[2])) * 60 + Number(fields[3])) * clock.rate) + Number(fields[4]);
  need((await meta.read(Number(offset), 4)).readInt32BE() === count,
    'The native timecode sample does not match the inspected starting label.');
  need(meta.nodes.filter(node => node.type === 'tmcd').every(node => node === edge || node === sample),
    'The source includes an additional native timecode declaration.');
}

async function checkAvDescriptions(meta, video, audio, streams, quicktime) {
  const color = one(video.children, 'colr');
  const expectedColor = quicktime ? quicktimeColor : colorRecord;
  need(color.end - color.body === expectedColor.length && (await meta.read(color.body, expectedColor.length)).equals(expectedColor),
    'Resolve Remux requires the exact native limited-range BT.709 declaration.');
  const integer = async (node, start = 0, length = node.end - node.body - start) => BigInt((await meta.read(node.body + start, length)).readUIntBE(0, length));
  for (const [entry, config, stream] of [[video, 'hvcC', streams[0]], [audio, 'esds', streams[1]]]) {
    const r = { code: evidenceCode, field: entry.type };
    let container = entry;
    if (quicktime && entry === audio) {
      const wave = one(entry.children, 'wave');
      need(entry.children.length === 1 && entry.end - entry.body >= quicktimeAudioHeader.length
        && (await meta.read(entry.body, quicktimeAudioHeader.length)).equals(quicktimeAudioHeader)
        && wave.children.map(node => node.type).join(',') === 'frma,mp4a,esds,\u0000\u0000\u0000\u0000',
      'The measured QuickTime AAC v2 rate, channels, packet clock and nested decoder configuration are required.');
      for (const [type, check] of [['frma', 'iso-frma'], ['mp4a', 'iso-sample-entry'], ['\u0000\u0000\u0000\u0000', 'iso-zero-box']]) {
        const n = one(wave.children, type);
        await isoValue({ r: { ...r, check }, n, stream, meta, target: 'mp4', integer,
          text: async sub => (await meta.read(sub.body, sub.end - sub.body)).toString('ascii') });
      }
      container = wave;
    } else await isoValue({ r: { ...r, check: 'iso-sample-entry' }, n: entry, stream, meta, target: 'mp4', integer });
    const node = one(container.children, config);
    need(node.end > node.body && (config !== 'hvcC' || node.end - node.body === Number(stream.extradata_size)),
      'The native codec configuration is empty or differs from its inspected extent.');
    await isoValue({ r: { ...r, field: config, check: 'iso-config' }, n: node, stream, meta, target: 'mp4', integer });
  }
}

async function inspectLayout({ file, identity, probe, source, description, signal }) {
  need(identity?.canonicalPath === file && sameIdentity(identity, identity),
    'The Resolve observation needs the current main-owned file identity.');
  await readNativeMetadata({ file, identity, signal, family: 'isobmff', maxRecords: description.videoClock.rate === 24 ? 8192 : 4096, timeoutMs: 15000,
    async withMetadata(meta) {
      const roots = meta.nodes.filter(node => !node.parent);
      const quicktime = source && description.videoClock.rate === 24;
      const brand = one(roots, 'ftyp'), movie = one(roots, 'moov');
      const movieData = one(roots, 'mdat');
      const nativeTracks = movie.children.filter(node => node.type === 'trak');
      need(brand.end - brand.body >= 8 && (brand.end - brand.body) % 4 === 0
        && (await meta.read(brand.body, 4)).toString('latin1') === (quicktime ? 'qt  ' : 'isom') && movieData.end > movieData.body
        && !meta.seenTypes.has('mvex') && !meta.seenTypes.has('moof')
        && nativeTracks.length === probe.streams.length
        && meta.nodes.filter(node => node.type === 'trak').length === nativeTracks.length,
      'The file must have the measured flat isom movie and exact native track membership.');

      const observed = [];
      for (const [index, track] of nativeTracks.entries()) observed.push(await nativeTrackEntry(meta, track, index));
      await checkAvDescriptions(meta, observed[0].entry, observed[1].entry, probe.streams, quicktime);
      const references = meta.nodes.filter(node => node.type === 'tref');
      if (source) {
        need(references.length === 1 && references[0].parent === nativeTracks[0],
          'The source must contain only one direct track reference on the named video.');
        await checkTimecode(meta, observed[2], probe.streams[2], references[0], description.videoClock, movieData);
      } else {
        need(references.length === 0 && !meta.seenTypes.has('tmcd') && !meta.seenTypes.has('tcmi'),
          'A native timecode track or link remained after the explicit omission.');
      }
    } });
  const current = await readSourceIdentity(file, { signal });
  assertIdentityMatches(identity, current, { digest: true, stage: 'resolve-remux-native', message: 'The observed Resolve media changed.' });
}

async function observeResolveRemuxSource({ file, identity, probe, signal }) {
  const normalized = normalizeProbe(probe);
  const description = describeSource(normalized);
  if (description.videoClock.rate === 24) await bindQuicktimeSource(file, identity, signal);
  await inspectLayout({ file, identity, probe: normalized, source: true, description, signal });
  const witness = Object.freeze({});
  witnesses.set(witness, { identity: structuredClone(identity), description,
    configurations: normalized.streams.slice(0, 2).map(stream => stream.extradata_hash) });
  return witness;
}

function requireResolveRemuxSource(witness, { identity, probe }) {
  const observed = witnesses.get(witness);
  need(observed && sameIdentity(identity, observed.identity),
    'The timecode observation does not belong to the current Resolve source.');
  const description = describeSource(normalizeProbe(probe));
  need(description.probeFingerprint === observed.description.probeFingerprint,
    'The inspected Resolve streams or relationship changed.');
  return observed.description;
}

// This observation covers layout, coded configurations and the named native
// loss. The complete Remux verifier still owns payloads, clocks and seeks.
async function verifyResolveRemuxNativeOutput({ sourceWitness, sourceIdentity, sourceProbe, file, identity, probe, signal }) {
  requireResolveRemuxSource(sourceWitness, { identity: sourceIdentity, probe: sourceProbe });
  const output = normalizeProbe(probe);
  const [video, audio] = output.streams;
  const { configurations, description } = witnesses.get(sourceWitness);
  need(output.format.tags?.major_brand === 'isom' && output.streams.length === 2 && !output.stream_groups?.length
    && output.mediaEvidence.container.relationships.state === 'known' && !output.chapters.length && !output.programs?.length
    && video.codec_type === 'video' && video.codec_name === 'hevc' && video.codec_tag_string === 'hvc1'
    && audio.codec_type === 'audio' && audio.codec_name === 'aac' && audio.codec_tag_string === 'mp4a'
    && output.streams.every((stream, index) => stream.index === index && stream.id === '0x' + (index + 1)
      && stream.extradata_hash === configurations[index]),
  'The output must carry only the original ordered HEVC and AAC configurations.');
  need([output.format, video, audio].every(item => !Object.keys(item.tags || {}).some(key => key.toLowerCase() === 'timecode')),
    'A starting-timecode tag remained after the explicit omission.');
  await inspectLayout({ file, identity, probe: output, source: false, description, signal });
}

async function isBoundQuicktimeNativeEntry(meta, node, stream) {
  const bytes = node.type === 'mp4a' && node.parent?.type === 'stsd' && stream?.index === 1 ? quicktimeAudioHeader
    : node.type === 'hdlr' && node.parent?.type === 'minf' && [0, 1].includes(stream?.index) ? quicktimeDataHandler : null;
  return bytes && (node.type === 'mp4a' ? node.end - node.body >= bytes.length : node.end - node.body === bytes.length)
    && (await meta.read(node.body, bytes.length)).equals(bytes);
}

module.exports = { describeQuicktime24, isBoundQuicktimeNativeEntry, observeResolveRemuxSource, requireResolveRemuxSource, verifyResolveRemuxNativeOutput };
