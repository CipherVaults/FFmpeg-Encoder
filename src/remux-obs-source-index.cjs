'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { buildClockObserver } = require('./remux-obs-bounded-clock.cjs');
const { flatTrackSamples } = require('./remux-obs-paged-mp4.cjs');

const ROW = 24, PAGE = ROW * 2048;
const name = kind => 'obs-' + kind + '.idx';
const fields = ['dev','ino','birthtimeNs','ctimeNs','mtimeNs','size','nlink'];
function sameStamp(left,right) { return fields.every(key => left[key]===right[key]); }

async function readExactly(handle, into, length, at, signal) {
  for(let offset=0;offset<length;){
    signal?.throwIfAborted();
    const {bytesRead}=await handle.read(into,offset,length-offset,at+offset);
    assert.ok(bytesRead>0,'Incomplete held content.');
    offset+=bytesRead;
  }
}
async function writeExactly(handle, from, length, signal) {
  for(let offset=0;offset<length;){
    signal?.throwIfAborted();
    const {bytesWritten}=await handle.write(from,offset,length-offset);
    assert.ok(bytesWritten>0,'Incomplete proof index.');
    offset+=bytesWritten;
  }
}

async function sourceWriter({directory, segmentMs, maxRecords, maxSourceBytes, signal, onIndexCreated}) {
  assert.ok(path.isAbsolute(directory) && Number.isSafeInteger(maxRecords) && maxRecords>0);
  assert.ok(Number.isSafeInteger(maxSourceBytes) && maxSourceBytes>0);
  assert.equal(await fs.realpath(directory),directory);
  const clock=buildClockObserver(segmentMs);
  const states=[];
  let count=0, closed=false;
  try {
    for(const kind of ['video','audio']) {
      const file=path.join(directory,name(kind));
      const handle=await fs.open(file,'wx',0o600);
      states.push({kind,file,handle,buffer:Buffer.alloc(PAGE),used:0,count:0,digest:createHash('sha256')});
      if (onIndexCreated) onIndexCreated(file, await handle.stat({ bigint: true }));
    }
  } catch(error) {
    await Promise.all(states.map(s=>s.handle.close()));
    throw error;
  }

  async function flush(state) {
    if(!state.used)return;
    await writeExactly(state.handle,state.buffer,state.used,signal);
    state.digest.update(state.buffer.subarray(0,state.used));
    state.used=0;
  }

  async function push(row) {
    signal?.throwIfAborted();
    assert.ok(!closed && ++count<=maxRecords,'Complete source index budget exhausted.');
    assert.ok(['1','2'].includes(row.trackId) && row.lacing===0 && row.duration===null,
      'Source block is outside the fixed exact-copy shape.');
    const state = states[Number(row.trackId)-1];
    assert.equal(row.ordinal,++state.count);
    assert.ok(Number.isSafeInteger(row.body) && Number.isSafeInteger(row.end)
      && row.body>=0 && row.end<=maxSourceBytes
      && row.end>row.body && row.end-row.body<=0xffff_ffff,'Invalid native sample extent.');
    const pts=BigInt(row.pts);
    if(state.kind==='video')clock.addVideo(pts);
    else clock.addAudio(pts);
    if(state.used===PAGE)await flush(state);
    const i=state.used;
    state.buffer.writeBigUInt64BE(BigInt(row.body),i);
    state.buffer.writeUInt32BE(row.end-row.body,i+8);
    state.buffer.writeUInt32BE(Number(!!row.key),i+12);
    state.buffer.writeBigInt64BE(pts,i+16);
    state.used+=ROW;
  }

  async function close() {
    if(!closed) {
      closed=true;
      await Promise.all(states.map(s=>s.handle.close()));
    }
  }

  async function finish() {
    assert.ok(!closed);
    try {
      const timeline=clock.finish();
      const indexes=[];
      for(const s of states){
        await flush(s);
        await s.handle.sync();
        const stat=await s.handle.stat({bigint:true});
        assert.ok(stat.isFile() && stat.nlink===1n && stat.size===BigInt(s.count*ROW));
        indexes.push({kind:s.kind,file:s.file,stat,count:s.count,digest:s.digest.digest('hex')});
      }
      return {timeline,indexes};
    } finally {await close();}
  }

  return {push,finish,close};
}

async function* trackPackets({meta, track, index, timeline, signal}) {
  const held=await fs.open(index.file,'r');
  const records=Buffer.alloc(PAGE), hash=createHash('sha256');
  let available=0, first=0, loadedBytes=0;
  try {
    const before=await held.stat({bigint:true});
    assert.ok(sameStamp(before,index.stat) && before.nlink===1n);
    for await (const output of flatTrackSamples({meta,track,kind:index.kind,expectedCount:index.count,signal})) {
      const ordinal=output.ordinal-1;
      if(ordinal===first+available){
        first=ordinal;
        available=Math.min(PAGE/ROW,index.count-ordinal);
        const bytes=available*ROW;
        await readExactly(held,records,bytes,first*ROW,signal);
        hash.update(records.subarray(0,bytes));
        loadedBytes+=bytes;
      }
      assert.ok(ordinal>=first&&ordinal<first+available);
      const at=(ordinal-first)*ROW;
      const start=Number(records.readBigUInt64BE(at));
      const size=records.readUInt32BE(at+8);
      const key=records.readUInt32BE(at+12);
      const sourceMs=records.readBigInt64BE(at+16);
      assert.equal(output.end-output.start,size,'A staged sample extent changed.');
      if(index.kind==='video') {
        assert.equal(output.pts,sourceMs*500_000n+timeline.lead,'Native display point changed.');
        assert.equal(output.dts,BigInt(ordinal)*8_333_333n,'The derived MP4 video decode clock changed.');
        assert.equal(output.duration,8_333_333n);
        assert.equal(Number(output.declaredKey),key,'Video key sample declaration changed.');
      } else {
        assert.equal(output.dts,BigInt(ordinal)*1024n);
        assert.equal(output.pts,output.dts);
        assert.equal(output.duration,1024n);
      }
      // The caller must read and compare complete coded bytes from the held
      // source and stage here, and verify output coded sync/dependency flags.
      yield {source:{start,end:start+size,key},output,kind:index.kind};
    }
    assert.equal(loadedBytes,index.count*ROW);
    assert.equal(hash.digest('hex'),index.digest,'The whole held source index changed.');
    assert.ok(sameStamp(before,await held.stat({bigint:true}))
      &&sameStamp(before,await fs.lstat(index.file,{bigint:true})));
  } finally {await held.close();}
}

// Independent cursors retain one pending sample per track. Compare in
// physical MP4 order so the same held pages serve audio and video. Each
// cursor still visits its own complete index in original sample order.
async function compareInterleaved(cursors, readPayload, signal) {
  assert.equal(cursors.length, 2);
  try {
    const next = [await cursors[0].next(), await cursors[1].next()];
    let end = 0;
    while (!next[0].done || !next[1].done) {
      signal?.throwIfAborted();
      const i = next[1].done || (!next[0].done && next[0].value.output.start < next[1].value.output.start) ? 0 : 1;
      const packet = next[i].value;
      assert.ok(packet.output.start >= end, 'Audio and video packet extents overlap.');
      await readPayload(packet);
      end = packet.output.end;
      next[i] = await cursors[i].next();
    }
  } finally {
    const closed = await Promise.allSettled(cursors.map(cursor => cursor.return()));
    for (const outcome of closed) if (outcome.status === 'rejected') throw outcome.reason;
  }
}

module.exports={sourceWriter,trackPackets,compareInterleaved,ROW,PAGE};
