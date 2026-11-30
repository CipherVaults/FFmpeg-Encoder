'use strict';

const { createHash } = require('node:crypto');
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

function need(condition, message) {
  if (!condition) throw new ToolError(evidenceCode, message);
}

function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, 'Resolve Remux requires exactly one native ' + type + ' in the expected location.');
  return matches[0];
}

function describeSource(probe) {
  const description = describeResolveRemuxPreservationSource(probe);
  const [video, audio, timed] = probe.streams;
  const [group] = probe.stream_groups ?? [];
  need(description && audio.codec_tag_string === 'mp4a'
    && probe.streams.every((stream, index) => stream.index === index && stream.id === '0x' + (index + 1))
    && group?.index === 0 && group.id === timed.id && String(group.nb_streams) === '2'
    && timed.time_base === '1/15360' && String(timed.start_pts) === '0' && String(timed.nb_frames) === '1'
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
  return { entry, samples };
}

async function checkTimecode(meta, track, timed, reference, clock, movieData) {
  const edge = one(reference.children, 'tmcd');
  need(reference.children.length === 1 && edge.end - edge.body === 4
    && (await meta.read(edge.body, 4)).readUInt32BE() === 3,
  'The Resolve video must link once to the original native timecode track ID.');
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

async function checkAvDescriptions(meta, video, audio, streams) {
  const color = one(video.children, 'colr');
  need(color.end - color.body === colorRecord.length && (await meta.read(color.body, colorRecord.length)).equals(colorRecord),
    'Resolve Remux requires the exact native limited-range BT.709 declaration.');
  const integer = async (node, start, length) => BigInt((await meta.read(node.body + start, length)).readUIntBE(0, length));
  for (const [entry, config, stream] of [[video, 'hvcC', streams[0]], [audio, 'esds', streams[1]]]) {
    const r = { code: evidenceCode, field: entry.type };
    await isoValue({ r: { ...r, check: 'iso-sample-entry' }, n: entry, stream, meta, target: 'mp4', integer });
    const node = one(entry.children, config);
    need(node.end > node.body && (config !== 'hvcC' || node.end - node.body === Number(stream.extradata_size)),
      'The native codec configuration is empty or differs from its inspected extent.');
    await isoValue({ r: { ...r, field: config, check: 'iso-config' }, n: node, stream, meta, target: 'mp4', integer });
  }
}

async function inspectLayout({ file, identity, probe, source, description, signal }) {
  need(identity?.canonicalPath === file && sameIdentity(identity, identity),
    'The Resolve observation needs the current main-owned file identity.');
  await readNativeMetadata({ file, identity, signal, family: 'isobmff', maxRecords: 4096, timeoutMs: 15000,
    async withMetadata(meta) {
      const roots = meta.nodes.filter(node => !node.parent);
      const brand = one(roots, 'ftyp'), movie = one(roots, 'moov');
      const movieData = one(roots, 'mdat');
      const nativeTracks = movie.children.filter(node => node.type === 'trak');
      need(brand.end - brand.body >= 8 && (brand.end - brand.body) % 4 === 0
        && (await meta.read(brand.body, 4)).toString('latin1') === 'isom' && movieData.end > movieData.body
        && !meta.seenTypes.has('mvex') && !meta.seenTypes.has('moof')
        && nativeTracks.length === probe.streams.length
        && meta.nodes.filter(node => node.type === 'trak').length === nativeTracks.length,
      'The file must have the measured flat isom movie and exact native track membership.');

      const observed = [];
      for (const [index, track] of nativeTracks.entries()) observed.push(await nativeTrackEntry(meta, track, index));
      await checkAvDescriptions(meta, observed[0].entry, observed[1].entry, probe.streams);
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
  const { configurations } = witnesses.get(sourceWitness);
  need(output.format.tags?.major_brand === 'isom' && output.streams.length === 2 && !output.stream_groups?.length
    && output.mediaEvidence.container.relationships.state === 'known' && !output.chapters.length && !output.programs?.length
    && video.codec_type === 'video' && video.codec_name === 'hevc' && video.codec_tag_string === 'hvc1'
    && audio.codec_type === 'audio' && audio.codec_name === 'aac' && audio.codec_tag_string === 'mp4a'
    && output.streams.every((stream, index) => stream.index === index && stream.id === '0x' + (index + 1)
      && stream.extradata_hash === configurations[index]),
  'The output must carry only the original ordered HEVC and AAC configurations.');
  need([output.format, video, audio].every(item => !Object.keys(item.tags || {}).some(key => key.toLowerCase() === 'timecode')),
    'A starting-timecode tag remained after the explicit omission.');
  await inspectLayout({ file, identity, probe: output, source: false, signal });
}

module.exports = { observeResolveRemuxSource, requireResolveRemuxSource, verifyResolveRemuxNativeOutput };
