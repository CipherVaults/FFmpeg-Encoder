'use strict';

const assert = require('node:assert/strict');
const { ancestor } = require('./remux-native-reader.cjs');

const PAGE_BYTES = 65536;
const seekable = ['stco','co64'];
function need(condition, reason) { assert.ok(condition, 'Paged MP4 samples: ' + reason); }

async function readU32(meta, node, offset) {
  need(offset >= 0 && node.body + offset + 4 <= node.end, 'truncated table header');
  return (await meta.read(node.body + offset, 4)).readUInt32BE();
}

// No row or buffer returned from a table outlives its page. The caller reads
// a small scalar/tuple before advancing. Counts and extents are bound first.
function table(meta, node, count, width, prefix) {
  need(Number.isSafeInteger(count) && count <= meta.maxRecords && count >= 0
    && node.end-node.body === prefix+width*count, node.type+' table extent or budget');
  const rowsPerPage = Math.floor(PAGE_BYTES / width);
  let data = null, first = 0, last = 0;
  async function row(index) {
    need(Number.isSafeInteger(index) && index >= 0 && index < count, node.type+' row index');
    if (index < first || index >= last) {
      first = index;
      last = Math.min(count, index + rowsPerPage);
      data = await meta.read(node.body + prefix + index*width, (last-first)*width);
      need(data.length === (last-first)*width, node.type+' physical page extent');
    }
    const offset = (index - first) * width;
    return data.subarray(offset, offset + width);
  }
  return {count,row};
}
async function counted(meta, node, width) {
  const flags = await readU32(meta, node, 0);
  need(flags === 0 || (node.type === 'ctts' && flags === 0x01000000), node.type+' version and flags');
  return table(meta, node, await readU32(meta, node, 4), width, 8);
}

async function readFlatTrack({meta, track, kind, expectedCount, onSample, signal}) {
  need(['video','audio'].includes(kind) && typeof onSample === 'function' && expectedCount > 0, 'invalid witness consumer');
  const nodes = meta.nodes;
  need(!nodes.some(n => ['moof','mvex','traf','trex','sinf'].includes(n.type)), 'fragment or protection outside the flat route');
  const media = nodes.filter(n => n.type === 'mdat');
  need(media.length === 1, 'expected one media data box');
  function find(types, required = true) {
    const matches = nodes.filter(n => types.includes(n.type) && ancestor(n, 'trak') === track);
    need(matches.length === 1 || (!required && matches.length === 0), 'expected unique '+types.join('/'));
    return matches[0];
  }
  const sampleDesc = find(['stsd']);
  need(await readU32(meta, sampleDesc, 0) === 0 && await readU32(meta, sampleDesc, 4) === 1,
    'single bound sample entry required');
  need(!find(['stps','stz2'], false), 'partial sync or packed sample sizes outside the flat route');
  const sizeNode = find(['stsz']);
  const sizeCount = await readU32(meta, sizeNode, 8);
  const uniformSize = await readU32(meta, sizeNode, 4);
  need(await readU32(meta, sizeNode, 0) === 0 && sizeCount === expectedCount && sizeCount <= meta.maxRecords,
    'sample sizes do not cover the exact source track count');
  const sizes = table(meta, sizeNode, uniformSize ? 0 : sizeCount, 4, 12);

  const offsetNode = find(seekable);
  const offsets = await counted(meta, offsetNode, offsetNode.type === 'co64' ? 8 : 4);
  const maps = await counted(meta, find(['stsc']), 12);
  const times = await counted(meta, find(['stts']), 8);
  const compNode = find(['ctts'], false);
  const signedComposition = compNode && (await readU32(meta, compNode, 0) === 0x01000000);
  const compositions = compNode && await counted(meta, compNode, 8);
  const keyNode = find(['stss'], false);
  const keys = keyNode && await counted(meta, keyNode, 4);
  const flagsNode = find(['sdtp'], false);
  if (flagsNode) need(await readU32(meta, flagsNode, 0) === 0, 'dependency flags version');
  const dependencies = flagsNode && table(meta, flagsNode, sizeCount, 1, 4);

  const mapRow = async i => {
    const b = await maps.row(i);
    const first = b.readUInt32BE();
    const samples = b.readUInt32BE(4);
    need(first > 0 && first <= offsets.count && samples > 0 && b.readUInt32BE(8) === 1, 'invalid chunk mapping');
    return {first,samples};
  };
  need(offsets.count && maps.count && times.count, 'incomplete flat sample tables');
  let mapIndex = 0, active = await mapRow(0), next = maps.count > 1 ? await mapRow(1) : null;
  need(active.first === 1, 'chunk map does not start at its first chunk');

  function runs(rows, signed, timing) {
    let i = 0, left = 0, scalar = 0;
    async function take(remaining) {
      if (!rows) return 0;
      if (left === 0) {
        const b = await rows.row(i++);
        left = b.readUInt32BE();
        scalar = signed ? b.readInt32BE(4) : b.readUInt32BE(4);
        need(left > 0 && left <= remaining && (!timing || scalar > 0), 'invalid timing run');
      }
      left--;
      return scalar;
    }
    return {take,complete:()=>!rows || i===rows.count && left===0};
  }
  const duration = runs(times, false, true);
  const composition = runs(compositions, signedComposition, false);
  let keyIndex = 0, key = keys?.count ? (await keys.row(0)).readUInt32BE() : null;
  if (key !== null) need(key > 0 && key <= sizeCount, 'invalid first sync sample');

  let sample = 0, lastEnd = BigInt(media[0].body), dts = 0n;
  for (let chunk = 1; chunk <= offsets.count; chunk++) {
    signal?.throwIfAborted();
    if (next && next.first <= chunk) {
      need(next.first === chunk && next.first > active.first, 'chunk map order');
      active = next;
      mapIndex++;
      next = mapIndex + 1 < maps.count ? await mapRow(mapIndex+1) : null;
      need(!next || next.first > active.first, 'chunk map regression');
    }
    const b = await offsets.row(chunk-1);
    let position = b.length === 8 ? b.readBigUInt64BE() : BigInt(b.readUInt32BE());
    need(position >= lastEnd, 'a chunk overlaps or regresses within its own track');
    for (let i = 0; i < active.samples; i++) {
      signal?.throwIfAborted();
      const remaining = sizeCount - sample;
      need(remaining > 0, 'chunk map adds unaccounted samples');
      const size = uniformSize || (await sizes.row(sample)).readUInt32BE();
      const end = position + BigInt(size);
      const ticks = BigInt(await duration.take(remaining));
      const pts = dts + BigInt(await composition.take(remaining));
      need(size > 0 && end <= BigInt(media[0].end) && end <= BigInt(Number.MAX_SAFE_INTEGER), 'sample escapes the held media data extent');
      const declaredKey = !keys || key === sample + 1;
      if (keys && declaredKey) {
        keyIndex++;
        key = keyIndex < keys.count ? (await keys.row(keyIndex)).readUInt32BE() : null;
        need(key === null || key > sample+1 && key <= sizeCount, 'sync samples not strictly ordered');
      }
      if (kind === 'audio') need(declaredKey, 'AAC sample not independently framed');
      const dependency = dependencies ? (await dependencies.row(sample))[0] : null;
      await onSample({ ordinal:sample+1, start:Number(position), end:Number(end), dts, pts,
        duration:ticks, declaredKey, dependency });
      dts += ticks;
      position = end;
      sample++;
    }
    lastEnd = position;
  }
  need(sample === sizeCount && mapIndex+1 === maps.count && duration.complete() && composition.complete()
    && (!keys || keyIndex === keys.count), 'flat sample tables did not close together');
  return {sampleCount:sample, dtsEnd:dts, widestOffset:offsetNode.type};
}

module.exports = { readFlatTrack, PAGE_BYTES };
