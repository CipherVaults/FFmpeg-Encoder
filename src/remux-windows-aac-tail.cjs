'use strict';

const { ToolError } = require('./process-runner.cjs');
const { copyStageWithReplacedTail } = require('./outputs.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { isoSeeking } = require('./remux-native-samples.cjs');
const { readFileStamp, sameStamp } = require('./source-identity.cjs');

const sourceTimings = new WeakMap();
const restorations = new WeakMap();
const AAC_STEP = 1024;
const AAC_SCALE = 48000;
const MAX_MOVIE_BYTES = 8 * 1024 ** 2;
const TOP_LEVEL = new Set(['ftyp', 'free', 'mdat', 'moov']);
// This is the closed muxer's admitted flat stage layout. Anything with an
// external or relative data reference cannot follow the fixed mdat prefix.
const STAGE_ATOMS = new Set(`ftyp free mdat moov mvhd trak tkhd edts elst mdia mdhd hdlr minf vmhd dinf dref stbl
  stsd avc1 avcC colr pasp btrt stts stss ctts stsc stsz stco co64 smhd mp4a esds sgpd sbgp udta meta keys ilst mdta-item data`
  .split(/\s+/).concat('url '));

function need(condition, message) {
  if (!condition) throw new ToolError('REMUX_AAC_TAIL_UNVERIFIED', message);
}

function one(nodes, type) {
  const matches = nodes.filter(node => node.type === type);
  need(matches.length === 1, `The finite AAC tail path requires one ${type} box.`);
  return matches[0];
}

async function header(meta, node, size) {
  need(node.end - node.body === size, `Unsupported native ${node.type} extent for AAC tail preservation.`);
  const bytes = await meta.read(node.body, size);
  need(bytes.readUInt32BE(0) === 0, `Unsupported native ${node.type} flags or version for AAC tail preservation.`);
  return bytes;
}

async function verifyStageReferences(meta, track, index) {
  const minf = one(one(track.children, 'mdia').children, 'minf');
  const references = one(one(minf.children, 'dinf').children, 'dref');
  const url = one(references.children, 'url ');
  const samples = one(minf.children, 'stbl');
  const entry = one(samples.children, 'stsd');
  const type = index === 0 ? 'avc1' : 'mp4a';
  need(references.children.length === 1 && references.end - references.body >= 8
    && (await meta.read(references.body, 8)).readBigUInt64BE() === 1n
    && url.end - url.body === 4 && (await meta.read(url.body, 4)).readUInt32BE() === 1
    && entry.children.length === 1 && entry.children[0].type === type && entry.end - entry.body >= 8
    && (await meta.read(entry.body, 8)).readBigUInt64BE() === 1n
    && entry.children[0].end - entry.children[0].body >= 8
    && (await meta.read(entry.children[0].body + 6, 2)).readUInt16BE() === 1,
  'The stage contains a nonlocal or unverified sample data reference.');
}

async function readTiming(meta, { stage = false, maxRecords }) {
  const top = meta.nodes.filter(node => !node.parent);
  const movie = one(top, 'moov');
  const payload = one(top, 'mdat');
  const brand = one(top, 'ftyp');
  need(top.every(node => TOP_LEVEL.has(node.type)) && brand === top[0] && brand.end - brand.body >= 8
    && (await meta.read(brand.body, 4)).toString('ascii') === 'isom' && !meta.seenTypes.has('mvex'),
  'AAC tail preservation requires one flat ISO MP4 movie.');
  if (stage) need(payload.end <= movie.start && movie.end === meta.fileBytes
    && meta.nodes.every(node => STAGE_ATOMS.has(node.type)), 'The muxer did not produce the measured self-contained MP4 stage layout.');
  const tracks = movie.children.filter(node => node.type === 'trak');
  need(tracks.length === 2, 'The finite AAC tail path requires ordinary video followed by one audio track.');
  for (const [index, track] of tracks.entries()) {
    const tkhd = one(track.children, 'tkhd');
    need(tkhd.end - tkhd.body === 84 && (await meta.read(tkhd.body + 12, 4)).readUInt32BE() === index + 1,
      'The AAC tail probe needs the complete ordered native track IDs.');
    if (stage) await verifyStageReferences(meta, track, index);
  }
  const track = tracks[1];
  const media = one(track.children, 'mdia');
  const mediaInfo = one(media.children, 'minf');
  const samples = one(mediaInfo.children, 'stbl');
  const audioEntry = one(one(samples.children, 'stsd').children, 'mp4a');
  need(audioEntry.end - audioEntry.body >= 28 && (await meta.read(audioEntry.body + 6, 2)).readUInt16BE() === 1,
    'The AAC sample entry must select the self-contained data reference.');
  const duration = one(media.children, 'mdhd');
  const clock = await header(meta, duration, 24);
  const movieClock = await header(meta, one(movie.children, 'mvhd'), 100);
  const edit = await header(meta, one(one(track.children, 'edts').children, 'elst'), 20);
  const size = one(samples.children, 'stsz');
  need(size.end - size.body >= 12, 'The AAC sample-size table is truncated.');
  const sizes = await meta.read(size.body, 12);
  const count = sizes.readUInt32BE(8);
  const timeline = one(samples.children, 'stts');
  const length = timeline.end - timeline.body;
  need([16, 24].includes(length), 'The AAC timing table must contain one full run and at most one shorter terminal unit.');
  const timing = await header(meta, timeline, length);
  const runs = timing.readUInt32BE(4);
  need(runs === (length - 8) / 8, 'The declared AAC timing runs do not match their native extent.');
  const tail = runs === 1 ? AAC_STEP : timing.readUInt32BE(20);
  const mediaDuration = clock.readUInt32BE(16);
  const visible = BigInt(edit.readUInt32BE(8)) * BigInt(AAC_SCALE);
  const movieScale = BigInt(movieClock.readUInt32BE(12));
  const fullDuration = (count - 1) * AAC_STEP + tail;
  need(count > 1 && count <= maxRecords && sizes.readUInt32BE(0) === 0
    && size.end - size.body === 12 + (sizes.readUInt32BE(4) ? 0 : count * 4)
    && (runs === 1 || timing.readUInt32BE(16) === 1)
    && timing.readUInt32BE(8) === count - (runs - 1) && timing.readUInt32BE(12) === AAC_STEP
    && tail > 0 && (runs === 1 || tail < AAC_STEP) && mediaDuration === fullDuration
    && clock.readUInt32BE(12) === AAC_SCALE && edit.readUInt32BE(4) === 1 && edit.readInt32BE(12) === AAC_STEP
    && edit.readUInt32BE(16) === 65536 && movieScale > 0n && visible > 0n && visible % movieScale === 0n,
  'The AAC sample count, priming edit or native duration is outside the exact tail proof.');
  return { count, tail, mediaDuration, visibleSamples: Number(visible / movieScale), movie, timeline, duration, tracks };
}

async function observeAacTailSource({ file, identity, maxRecords, signal, timeoutMs }) {
  const value = await readNativeMetadata({ file, identity, maxRecords, signal, timeoutMs, family: 'isobmff',
    withMetadata: meta => readTiming(meta, { maxRecords: meta.maxRecords }) });
  need(value.visibleSamples === value.mediaDuration - AAC_STEP, 'The held AAC source edit does not end at its exact native tail.');
  const witness = Object.freeze({ count: value.count, tail: value.tail, visibleSamples: value.visibleSamples });
  sourceTimings.set(witness, Object.freeze({ ...identity }));
  return witness;
}

function requireAacTailSource(witness, identity) {
  const bound = sourceTimings.get(witness);
  need(bound && sameStamp(bound, identity), 'The AAC tail does not belong to the held source.');
}

async function planAacTailRestoration({ original, witness, sourceIdentity, maxRecords, timeoutMs, signal }) {
  requireAacTailSource(witness, sourceIdentity);
  if (witness.tail === AAC_STEP) return null;
  const originalIdentity = await readFileStamp(original.file);
  const changed = await readNativeMetadata({ file: original.file, identity: originalIdentity, maxRecords, timeoutMs, signal, family: 'isobmff',
    async withMetadata(meta) {
      const { count, tail, visibleSamples, movie, timeline, duration, tracks } = await readTiming(meta, { stage: true, maxRecords: meta.maxRecords });
      need(count === witness.count && visibleSamples === witness.visibleSamples,
        'The muxer stage changed the AAC sample count or visible edit.');
      if (tail === witness.tail) return null;
      need(tail === AAC_STEP, 'The muxer stage has a different short AAC unit.');
      const layout = tracks.map((node, index) => ({ node, index, selected: true, trackId: index + 1,
        kind: index === 0 ? 'video' : 'audio', stream: { codec_name: index === 0 ? 'h264' : 'aac' } }));
      const { packets } = await isoSeeking({ meta, tracks: layout, async integer(node, offset, width) {
        need(offset >= 0 && width > 0 && node.body + offset + width <= node.end, 'A native sample reference exceeds its table.');
        const bytes = await meta.read(node.body + offset, width);
        return BigInt(bytes.readUIntBE(0, width));
      } });
      packets.sort((left, right) => left.start - right.start);
      need(packets.length > count && packets.every((packet, index) => !index || packets[index - 1].end <= packet.start),
        'The closed muxer stage needs complete non-overlapping media sample extents.');
      const movieLength = movie.end - movie.start;
      need(movieLength <= MAX_MOVIE_BYTES, 'The muxer movie table exceeds the bounded restoration size.');
      const bytes = Buffer.alloc(movieLength);
      for (let offset = 0; offset < bytes.length; offset += 65536) {
        const chunk = await meta.read(movie.start + offset, Math.min(65536, bytes.length - offset));
        chunk.copy(bytes, offset);
      }
      for (let atom = timeline; atom; atom = atom.parent) {
        const offset = atom.start - movie.start;
        need(atom.body - atom.start === 8 && bytes.readUInt32BE(offset) === atom.end - atom.start,
          'Only exact ordinary atom lengths can be retained in the restored movie.');
        bytes.writeUInt32BE(atom.end - atom.start + 8, offset);
      }
      bytes.writeUInt32BE(witness.visibleSamples + AAC_STEP, duration.body + 16 - movie.start);
      bytes.writeUInt32BE(2, timeline.body + 4 - movie.start);
      bytes.writeUInt32BE(count - 1, timeline.body + 8 - movie.start);
      const terminalRun = Buffer.alloc(8);
      terminalRun.writeUInt32BE(1);
      terminalRun.writeUInt32BE(witness.tail, 4);
      const insertion = timeline.end - movie.start;
      return { prefixBytes: movie.start, tail: Buffer.concat([bytes.subarray(0, insertion), terminalRun, bytes.subarray(insertion)]) };
    } });
  if (!changed) return null;
  const plan = Object.freeze({ bytes: changed.prefixBytes + changed.tail.length });
  restorations.set(plan, { original, originalIdentity, ...changed });
  return plan;
}

async function restoreAacTailStage({ plan, original, stage, maxOutputBytes, signal, onProgress }) {
  const change = restorations.get(plan);
  need(change && change.original === original, 'The restoration was not prepared for this muxer stage.');
  restorations.delete(plan);
  await copyStageWithReplacedTail(stage, original, { ...change, maxOutputBytes, signal, onProgress });
}

module.exports = { observeAacTailSource, requireAacTailSource, planAacTailRestoration, restoreAacTailStage };
