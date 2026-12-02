'use strict';

const assert = require('node:assert/strict');
const MOVIE_SCALE = 1_500_000_000;
const plannedEdits = new WeakMap();

async function planMovieTail({length, read, movieEnd, videoEnd, audioEnd, tail, lead, maxOutputBytes, signal}) {
  assert.ok(Number.isSafeInteger(length + 20) && length > 0 && Number.isSafeInteger(maxOutputBytes)
    && length + 20 <= maxOutputBytes, 'The restored file does not fit its current output allocation.');
  assert.ok([movieEnd, videoEnd, audioEnd, tail, lead].every(n => typeof n === 'bigint' && n >= 0n));
  assert.ok(movieEnd-videoEnd === tail && tail > 0n && videoEnd >= audioEnd);
  async function bytes(at, count) {
    signal?.throwIfAborted();
    assert.ok(Number.isSafeInteger(at) && at >= 0 && at + count <= length);
    const result = await read(at, count);
    assert.ok(Buffer.isBuffer(result) && result.length === count);
    return result;
  }
  async function scan(start, end, bound) {
    const children = [];
    let at = start;
    while (at < end) {
      assert.ok(children.length < bound && end-at >= 8, 'MP4 structure exceeds its bound.');
      const header = await bytes(at, 8);
      let size = header.readUInt32BE(), width = 8;
      const type = header.toString('ascii', 4, 8);
      if (size === 1) {
        assert.ok(end-at >= 16, 'Truncated extended MP4 atom.');
        const extended = (await bytes(at+8, 8)).readBigUInt64BE();
        assert.ok(extended <= BigInt(Number.MAX_SAFE_INTEGER));
        size = Number(extended);
        width = 16;
      }
      assert.ok(size >= width && size <= end-at);
      children.push({type,start:at,body:at+width,end:at+size,width});
      at += size;
    }
    return children;
  }
  function one(entries, type) {
    const matches = entries.filter(row => row.type === type);
    assert.equal(matches.length, 1, type);
    return matches[0];
  }
  const root = await scan(0,length,4);
  const atoms = root.map(n=>n.type).join('/');
  one(root, 'mdat');
  assert.ok(['ftyp/mdat/moov', 'ftyp/free/mdat/moov'].includes(atoms), 'The movie must be last to preserve all chunk offsets.');
  const movie = one(root, 'moov');
  assert.equal(movie.end, length);
  const movieBoxes = await scan(movie.body,movie.end,24);
  const movieHeader = one(movieBoxes, 'mvhd');
  const tracks = movieBoxes.filter(n=>n.type==='trak');
  assert.equal(tracks.length,2);
  const video = tracks[0];
  const body = await scan(video.body,video.end,16);
  const media = one(body,'mdia');
  const handler = one(await scan(media.body,media.end,16),'hdlr');
  assert.ok(handler.body+12 <= handler.end);
  assert.equal((await bytes(handler.body+8,4)).toString('ascii'),'vide');
  const videoHeader = one(body,'tkhd');
  const edts = one(body,'edts');
  const elst = one(await scan(edts.body,edts.end,4),'elst');
  assert.ok(movieHeader.body+32<=movieHeader.end && videoHeader.body+36<=videoHeader.end);
  assert.ok(movieHeader.end<=elst.end && videoHeader.end<=elst.end && elst.end===edts.end);
  const movieFields = await bytes(movieHeader.body,32);
  const videoFields = await bytes(videoHeader.body,36);
  const editFields = await bytes(elst.body,28);
  assert.equal(elst.end-elst.body,28);
  assert.equal(movieFields[0],1);
  assert.equal(videoFields[0],1);
  assert.equal(editFields.readUInt32BE(),0x01000000);
  assert.equal(movieFields.readUInt32BE(20),MOVIE_SCALE);
  assert.equal(movieFields.readBigUInt64BE(24),videoEnd);
  assert.equal(videoFields.readBigUInt64BE(28),videoEnd);
  assert.equal(editFields.readUInt32BE(4),1);
  assert.equal(editFields.readBigUInt64BE(8),videoEnd);
  assert.equal(editFields.readBigInt64BE(16),lead);
  assert.equal(editFields.readUInt32BE(24),65536);
  const u32 = n=>{const b=Buffer.alloc(4); b.writeUInt32BE(n); return b;};
  const u64 = n=>{const b=Buffer.alloc(8); b.writeBigUInt64BE(n); return b;};
  const newEdit=Buffer.alloc(20);
  newEdit.writeBigUInt64BE(tail);
  newEdit.writeBigInt64BE(-1n,8);
  newEdit.writeUInt32BE(65536,16);
  const edits = [
    ...[movie, video, edts, elst].map(node => {
      const size = node.end - node.start + 20;
      if (node.width === 16) return { at: node.start + 8, remove: 8, bytes: u64(BigInt(size)) };
      assert.ok(size <= 0xffff_ffff, 'The atom cannot grow in its 32-bit header.');
      return { at: node.start, remove: 4, bytes: u32(size) };
    }),
    {at:movieHeader.body+24,remove:8,bytes:u64(movieEnd)},
    {at:videoHeader.body+28,remove:8,bytes:u64(movieEnd)},
    {at:elst.body+4,remove:4,bytes:u32(2)},
    {at:elst.end,remove:0,bytes:newEdit}
  ].sort((a,b)=>a.at-b.at);
  const plan = Object.freeze({ sourceBytes: length, outputBytes: length + 20,
    edits: Object.freeze(edits.map(({ at, remove, bytes }) => Object.freeze({ at, remove, insert: bytes.length }))) });
  plannedEdits.set(plan, edits);
  return plan;
}

async function writeMovieTail({plan,read,write,signal}) {
  const edits = plannedEdits.get(plan);
  assert.ok(edits, 'The genuine planned movie rewrite is required.');
  let cursor=0, emitted=0;
  async function range(to) {
    assert.ok(Number.isSafeInteger(to) && to>=cursor && to<=plan.sourceBytes);
    while(cursor<to){
      signal?.throwIfAborted();
      const n=Math.min(to-cursor,1<<20), b=await read(cursor,n);
      assert.ok(Buffer.isBuffer(b) && b.length===n);
      await write(b);
      emitted+=n;cursor+=n;
    }
  }
  for(const {at,remove,bytes} of edits){
    await range(at);
    signal?.throwIfAborted();
    assert.ok(Buffer.isBuffer(bytes) && cursor+remove<=plan.sourceBytes);
    await write(bytes);cursor+=remove;emitted+=bytes.length;
  }
  await range(plan.sourceBytes);
  assert.equal(emitted,plan.outputBytes);
}

function isMovieTailPlan(plan) { return plannedEdits.has(plan); }

module.exports = { planMovieTail, writeMovieTail, isMovieTailPlan };
