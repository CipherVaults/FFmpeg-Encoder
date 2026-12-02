'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createHash}=require('node:crypto');
const {ROW,PAGE}=require('./remux-obs-source-index.cjs');
const {FRAME,HISTORY}=require('./remux-obs-bounded-clock.cjs');

const SPAN=0x7fff_ffffn-FRAME;
const STAMP=['dev','ino','birthtimeNs','ctimeNs','mtimeNs','size','nlink'];
const same=(a,b)=>STAMP.every(k=>a[k]===b[k]);

function minimumHeap() {
  const data=[];
  function push(value) {
    let slot=data.length;
    while(slot>0) {
      const parent=(slot-1)>>1;
      if(data[parent]<=value)break;
      data[slot]=data[parent];slot=parent;
    }
    data[slot]=value;
  }
  function pop(){
    const first=data[0],last=data.pop();
    if(!data.length)return first;
    let i=0;
    while(i*2+1<data.length){
      let next=i*2+1;
      if(next+1<data.length&&data[next+1]<data[next])next++;
      if(data[next]>=last)break;
      data[i]=data[next];i=next;
    }
    data[i]=last;
    return first;
  }
  return {push,pop,get first(){return data[0];},get length(){return data.length;}};
}

async function* orderedVideoPts(index, signal) {
  assert.equal(index.kind,'video');
  const input=await fs.open(index.file,'r'), page=Buffer.alloc(PAGE), hash=createHash('sha256');
  const pending=minimumHeap();
  let maxDelta=0n, last=-1n, count=0;
  function take() {
    const value=pending.pop();
    assert.ok(value>last,'The complete video presentation order is not unique.');
    last=value;
    return value;
  }
  try {
    const before=await input.stat({bigint:true});
    assert.ok(same(before,index.stat)&&before.nlink===1n);
    while(count<index.count){
      signal?.throwIfAborted();
      const rows=Math.min(index.count-count,PAGE/ROW),limit=rows*ROW;
      for(let offset=0;offset<limit;){
        const {bytesRead}=await input.read(page,offset,limit-offset,count*ROW+offset);
        assert.ok(bytesRead>0);offset+=bytesRead;
      }
      hash.update(page.subarray(0,limit));
      for(let row=0;row<rows;row++){
        signal?.throwIfAborted();
        const pts=page.readBigInt64BE(row*ROW+16)*500_000n;
        const decode=BigInt(count+row)*FRAME;
        const delta=pts-decode;
        if(delta>maxDelta)maxDelta=delta;
        pending.push(pts);
        assert.ok(pending.length<=HISTORY+1,'The exact reorder witness exceeded its fixed window.');
        // No later sample can have delta < maxDelta - SPAN without exceeding
        // the already-qualified fixed-decode-clock composition window.
        const nextFloor=decode+FRAME+maxDelta-SPAN;
        while(pending.length&&pending.first<nextFloor)yield take();
      }
      count+=rows;
    }
    while(pending.length)yield take();
    assert.equal(hash.digest('hex'),index.digest,'The whole ordered presentation index changed.');
    assert.ok(same(before,await input.stat({bigint:true}))&&same(before,await fs.lstat(index.file,{bigint:true})));
  } finally {await input.close();}
}

async function compareDecodedFrames({index,read,write,signal}) {
  const expected=orderedVideoPts(index,signal)[Symbol.asyncIterator]();
  const scratch=Buffer.alloc(65536),digest=createHash('sha256');
  let used=0, seenBytes=0, count=0, remainder='';
  async function flush() {
    if(!used)return;
    const part=scratch.subarray(0,used);
    await write(part);
    digest.update(part);
    used=0;
  }
  try {
    const result=await read(async chunk=>{
      signal?.throwIfAborted();
      seenBytes+=chunk.length;
      remainder+=chunk.toString('ascii');
      let at=0;
      for(let end=remainder.indexOf('\n');end>=0;end=remainder.indexOf('\n',at)){
        const text=remainder.slice(at,end).trimEnd();
        at=end+1;
        assert.ok(text.length<=1024,'Invalid decoded presentation row extent.');
        const parts=text.split('|');
        assert.equal(parts.shift(),'frame');
        const fields=Object.fromEntries(parts.map(part=>part.split('=')));
        const next=await expected.next();
        assert.ok(!next.done);
        assert.equal(fields.stream_index,'0');
        assert.ok(/^[0-9]+$/.test(fields.best_effort_timestamp));
        assert.equal(BigInt(fields.best_effort_timestamp),next.value);
        assert.equal(fields.duration,String(FRAME));
        assert.equal(fields.interlaced_frame,'0');
        if(used+16>scratch.length)await flush();
        scratch.writeBigInt64BE(next.value,used);
        scratch.writeBigInt64BE(FRAME,used+8);
        used+=16;count++;
      }
      remainder=remainder.slice(at);
      assert.ok(remainder.length<=1024);
    });
    assert.equal(result.stdoutCapture.totalBytes,seenBytes);
    assert.equal(remainder,'');
    assert.equal(count,index.count);
    assert.equal((await expected.next()).done,true);
    await flush();
    return {frames:count,bytes:count*16,sha256:digest.digest('hex')};
  } finally {await expected.return();}
}

module.exports={orderedVideoPts,compareDecodedFrames};
