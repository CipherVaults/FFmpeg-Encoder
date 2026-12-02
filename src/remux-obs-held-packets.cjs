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

async function compareHeldPayloads({source,output,hevcConfig,signal,compare}) {
  assert.ok(Buffer.isBuffer(hevcConfig)&&hevcConfig.length>0&&hevcConfig.length<=65536);
  assert.notEqual(source.canonicalPath,output.canonicalPath);
  assert.ok(source.dev!==output.dev||source.ino!==output.ino);
  const candidates=[source,output], handles=[];
  const scratch=[Buffer.alloc(1<<20),Buffer.alloc(1<<20)];
  const digests={video:createHash('sha256'),audio:createHash('sha256')};
  try {
    for(const entry of candidates) {
      await assertOrdinaryPath(entry.canonicalPath);
      const handle=await fs.open(entry.canonicalPath,'r');
      handles.push(handle);
      requireIdentity(await handle.stat({bigint:true}),entry);
    }
    const result=await compare(async ({source:from,output:to,kind})=>{
      const size=from.end-from.start;
      assert.ok(size>0&&to.end-to.start===size);
      for(let at=0;at<size;) {
        const count=Math.min(size-at,scratch[0].length);
        await readAt(handles[0],scratch[0],count,from.start+at,signal);
        await readAt(handles[1],scratch[1],count,to.start+at,signal);
        const left=scratch[0].subarray(0,count),right=scratch[1].subarray(0,count);
        assert.ok(left.equals(right),'An ordered coded packet changed.');
        digests[kind].update(left);
        at+=count;
      }
      const info=kind==='audio'?{key:true,reference:false,leading:2}:
        await packetSync({codec:'hevc',config:hevcConfig,start:to.start,end:to.end,details:true,
          code:'REMUX_OBS_MP4_UNQUALIFIED',read:async(at,length)=>{
            const view=Buffer.alloc(length);
            await readAt(handles[1],view,length,at,signal);
            return view;
          }});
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
