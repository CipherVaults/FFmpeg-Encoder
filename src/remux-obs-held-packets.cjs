'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { packetSync } = require('./remux-native-sync.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');

const ID_FIELDS=['dev','ino','birthtimeNs','ctimeNs','mtimeNs','size'];
function requireIdentity(stat, identity) {
  assert.ok(stat.isFile()&&stat.nlink===1n&&ID_FIELDS.every(k=>String(stat[k])===identity[k]),
    'The held remux source or stage changed.');
}
async function readAt(handle,into,length,position,signal) {
  for(let at=0;at<length;) {
    signal?.throwIfAborted();
    const {bytesRead}=await handle.read(into,at,length-at,position+at);
    assert.ok(bytesRead>0,'Truncated held coded sample.');
    at+=bytesRead;
  }
}

// During the full, sealed packet comparison only, each side owns a private
// window. Both video and audio walk forward together. No page is shared with
// inspection or another job. Keep the old 1 MiB per handle ceiling, including
// one scratch page for cross-page headers and the sparse-read fallback.
const PAGE = 128 * 1024;
function heldReader(handle, identity, signal) {
  const length = Number(identity.size);
  assert.ok(Number.isSafeInteger(length) && length > 0);
  const pages = Array.from({length:7}, () => ({at:-1, bytes:Buffer.alloc(PAGE)}));
  const scratch = Buffer.alloc(PAGE);
  let remaining = length;
  // Consume a returned slice before the next read on this handle.
  return async function read(at, count) {
    signal?.throwIfAborted();
    assert.ok(Number.isSafeInteger(at) && at >= 0 && Number.isSafeInteger(count)
      && count > 0 && count <= PAGE && at <= length - count, 'Invalid held packet extent.');
    const number = Math.floor(at / PAGE), start = number * PAGE, offset = at - start;
    const slot = pages[number % pages.length];
    if (offset + count <= PAGE) {
      const n = Math.min(PAGE, length - start);
      if (slot.at !== start && n <= remaining) {
        slot.at = -1;
        await readAt(handle, slot.bytes, n, start, signal);
        slot.at = start;
        remaining -= n;
      }
      if (slot.at === start) return slot.bytes.subarray(offset, offset + count);
    }
    // Limit prefetch to one file length even with widely separated tracks.
    await readAt(handle, scratch, count, at, signal);
    return scratch.subarray(0, count);
  };
}

async function compareHeldPayloads({source,output,hevcConfig,signal,compare}) {
  assert.ok(Buffer.isBuffer(hevcConfig)&&hevcConfig.length>0&&hevcConfig.length<=65536);
  assert.notEqual(source.canonicalPath,output.canonicalPath);
  assert.ok(source.dev!==output.dev||source.ino!==output.ino);
  const candidates=[source,output], handles=[];
  let processed = 0;
  const digests={video:createHash('sha256'),audio:createHash('sha256')};
  try {
    for(const entry of candidates) {
      await assertOrdinaryPath(entry.canonicalPath);
      const handle=await fs.open(entry.canonicalPath,'r');
      handles.push(handle);
      requireIdentity(await handle.stat({bigint:true}),entry);
    }
    const readSource = heldReader(handles[0], source, signal);
    const readStage = heldReader(handles[1], output, signal);
    const result=await compare(async ({source:from,output:to,kind})=>{
      // Cache hits need no filesystem turn. Still service cancellation.
      if (++processed % 1024 === 0) await new Promise(resolve => setImmediate(resolve));
      signal?.throwIfAborted();
      const size=from.end-from.start;
      assert.ok(size>0&&to.end-to.start===size);
      for(let at=0;at<size;) {
        const count=Math.min(size-at,PAGE-((from.start+at)%PAGE),PAGE-((to.start+at)%PAGE));
        const left=await readSource(from.start+at,count);
        const right=await readStage(to.start+at,count);
        assert.ok(left.equals(right),'An ordered coded packet changed.');
        digests[kind].update(left);
        at+=count;
      }
      const info=kind==='audio'?{key:true,reference:false,leading:2}:
        await packetSync({codec:'hevc',config:hevcConfig,start:to.start,end:to.end,details:true,
          code:'REMUX_OBS_MP4_UNQUALIFIED',read:readStage});
      assert.equal(to.declaredKey,info.key,'Output sync sample declaration differs from its coded picture.');
      if(to.dependency!==null) {
        const value=to.dependency,depends=value>>4&3,depended=value>>2&3,leading=value>>6;
        assert.ok(!(value&3)&&depended!==3&&depends!==3&&(!leading||leading===info.leading)
          &&(!depended||info.reference!==undefined&&depended===(info.reference?1:2))
          &&(depends===0||depends===(info.key?2:1)),'Output dependency declaration changes coded access semantics.');
      }
    });
    for(const [i,entry] of candidates.entries()) {
      await assertOrdinaryPath(entry.canonicalPath);
      requireIdentity(await handles[i].stat({bigint:true}),entry);
      requireIdentity(await fs.lstat(entry.canonicalPath,{bigint:true}),entry);
    }
    return {result,videoPacketSha256:digests.video.digest('hex'),audioPacketSha256:digests.audio.digest('hex')};
  } finally {await Promise.all(handles.map(handle=>handle.close()));}
}
module.exports={compareHeldPayloads};
