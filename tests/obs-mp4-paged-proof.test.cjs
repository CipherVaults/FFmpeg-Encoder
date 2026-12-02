'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'), path=require('node:path');
const { tmpdir } = require('node:os');
const {readFlatTrack,PAGE_BYTES}=require('../src/remux-obs-paged-mp4.cjs');
const {planMovieTail,writeMovieTail}=require('../src/remux-obs-paged-tail.cjs');
const {walkMatroskaMetadata}=require('../src/remux-ebml-reader.cjs');
const {sourceWriter,compareTrack}=require('../src/remux-obs-source-index.cjs');
const {compareHeldPayloads}=require('../src/remux-obs-held-packets.cjs');
const {orderedVideoPts,compareDecodedFrames}=require('../src/remux-obs-paged-presentation.cjs');
const frame=8_333_333, movieScale=1_500_000_000;

function u32(...values){
  const buffer=Buffer.alloc(values.length*4);
  values.forEach((v,i)=>buffer.writeUInt32BE(v,i*4));
  return buffer;
}
function u64(...values) {
  const buffer=Buffer.alloc(values.length*8);
  values.forEach((v,i)=>buffer.writeBigUInt64BE(v,i*8));
  return buffer;
}
function box(name,...values){
  const content=Buffer.concat(values),head=Buffer.alloc(8);
  head.writeUInt32BE(8+content.length);head.write(name,4,'ascii');
  return Buffer.concat([head,content]);
}
function virtualTrack(count,{size=11,duration=frame,offset=4_294_968_000n,
  composition=[count,20], keys=null, samplesPerChunk=count, malformedTiming=false}={}) {
  let nextAddress=0,largestRead=0;
  const track={type:'trak'};
  const file={type:'mdat',body:16,end:Number(offset)+count*size+1};
  const nodes=[track,file],pageMap=[];
  const add=(type,bytes)=>{
    const node={type,body:nextAddress,end:nextAddress+bytes.length,parent:track};
    nextAddress=node.end;
    nodes.push(node);pageMap.push({node,bytes});return node;
  };
  const timing=add('stts',u32(0,1,malformedTiming?count-1:count,duration));
  add('stsz',u32(0,size,count));
  add('stsd',u32(0,1));
  add('stsc',u32(0,1,1,samplesPerChunk,1));
  add('co64',Buffer.concat([u32(0,1),u64(offset)]));
  if(composition)add('ctts',u32(0,composition.length/2,...composition));
  if(keys)add('stss',u32(0,keys.length,...keys));
  return {timing,track,meta:{nodes,maxRecords:count,async read(at,n){
    largestRead=Math.max(largestRead,n);
    const entry=pageMap.find(x=>at>=x.node.body&&at+n<=x.node.end);
    assert.ok(entry);
    return entry.bytes.subarray(at-entry.node.body,at+n-entry.node.body);
  }},stats:()=>largestRead};
}

test('45-minute stock-shaped flat MP4 table cursors account for every sample and CO64 address', async()=>{
  const duration=2700, video=duration*60, audio=Math.floor(duration*48000/1024);
  for(const [kind,count,step,comp] of [['video',video,frame,[video,20]],['audio',audio,1024,null]]){
    const spec=virtualTrack(count,{duration:step,composition:comp});
    let last;
    const proof=await readFlatTrack({meta:spec.meta,track:spec.track,kind,expectedCount:count,onSample(row){last=row;}});
    assert.deepEqual(proof,{sampleCount:count,dtsEnd:BigInt(count)*BigInt(step),widestOffset:'co64'});
    assert.equal(last.ordinal,count);
    assert.equal(last.start,4_294_968_000+(count-1)*11);
    assert.equal(last.pts,last.dts+BigInt(comp?20:0));
    assert.ok(spec.stats()<=PAGE_BYTES);
  }
});

test('rejects truncated timing, unsafe address, missing map extent, and pre-aborted reads', async()=>{
  const options=[{malformedTiming:true},{offset:BigInt(Number.MAX_SAFE_INTEGER)}, {samplesPerChunk:3}];
  for(const option of options){
    const {meta,track}=virtualTrack(4,option);
    await assert.rejects(readFlatTrack({meta,track,kind:'video',expectedCount:4,onSample(){}}));
  }
  const {meta,track}=virtualTrack(4);
  const stopped=AbortSignal.abort(Error('Cancel index'));
  await assert.rejects(readFlatTrack({meta,track,kind:'video',expectedCount:4,signal:stopped,onSample(){assert.fail();}}),/Cancel index/);
});

function elem(id,bytes) {
  assert.ok(bytes.length<127);
  return Buffer.concat([Buffer.from(id,'hex'),Buffer.from([0x80|bytes.length]),bytes]);
}
function cluster(){const blocks=[[1,0],[2,0],[1,33],[2,21],[1,17],[2,43],[1,50],[2,64]].map(([track,ms],i)=>
  elem('a3',Buffer.from([0x80|track,0,ms,track===2||i===0?0x80:0,1,2,3])));
  return elem('1f43b675',Buffer.concat([elem('e7',Buffer.from([0])),...blocks]));
}

test('verified EBML packet callbacks and source sidecar pair every retained native clock without holding packet arrays', async()=>{
  const storage=await fs.mkdtemp(path.join(await fs.realpath(tmpdir()),'obs-proof-'));
  try {
    const writer=await sourceWriter({directory:storage,segmentMs:67n,maxRecords:8,maxSourceBytes:128});
    const file=elem('18538067',cluster());
    const config={end:file.length,maxRecords:8,seekRecords:true,read:async(at,n)=>file.subarray(at,at+n),seenTypes:new Set(),stop(){},
      add(type,body,end,name,parent){return {type,body,end,name,parent};}};
    const retained=await walkMatroskaMetadata(config);
    const streamed=await walkMatroskaMetadata({...config,onPacket:writer.push});
    assert.equal(retained.packets.length,8);
    assert.equal(streamed.packetCount,8);
    assert.deepEqual(streamed.packets,[]);
    assert.equal(retained.blockHeaderBytesRead,streamed.blockHeaderBytesRead);
    await assert.rejects(walkMatroskaMetadata({...config,maxRecords:7,onPacket(){}}),{code:'REMUX_NATIVE_SEEK_BUDGET'});
    await assert.rejects(walkMatroskaMetadata({...config,onPacket(){throw Error('Cancelled sink');}}),/Cancelled sink/);
    const p=await writer.finish();
    assert.equal(p.timeline.videoCount,4n);
    assert.equal(p.timeline.audioCount,4n);
    const comp=retained.packets.filter(x=>x.trackId==='1').flatMap((x,n)=>[1,Number(BigInt(x.pts)*500_000n+p.timeline.lead-BigInt(n)*BigInt(frame))]);
    const video=virtualTrack(4,{size:3,composition:comp,keys:[1]});
    let called=0;
    await compareTrack({meta:video.meta,track:video.track,index:p.indexes[0],timeline:p.timeline,readPayload({source,output}){
      assert.equal(source.end-source.start,3);
      assert.equal(output.end-output.start,3);
      assert.equal(source.start,retained.packets.filter(x=>x.trackId==='1')[called++].body);
    }});
    assert.equal(called,4);
    const ordered=[];
    const index=p.indexes[0];
    for await(const point of orderedVideoPts(index))ordered.push(point);
    assert.deepEqual(ordered,[0n,8_500_000n,16_500_000n,25_000_000n]);
    const lines=ordered.map(pts=>'frame|stream_index=0|best_effort_timestamp='+pts+'|duration=8333333|interlaced_frame=0').join('\n')+'\n';
    const bytes=Buffer.from(lines), sizes=[];
    const decode=await compareDecodedFrames({index,write:async b=>sizes.push(b.length),async read(onChunk){
      await onChunk(bytes.subarray(0,31));await onChunk(bytes.subarray(31));
      return {stdoutCapture:{totalBytes:bytes.length}};
    }});
    assert.deepEqual(sizes,[64]);
    assert.equal(decode.frames,4);
    await assert.rejects(compareDecodedFrames({index,write(){assert.fail();},async read(onChunk){
      await onChunk(Buffer.from(lines.replace('8500000','8500001')));
    }}));
    await fs.appendFile(p.indexes[0].file,Buffer.from([1]));
    await assert.rejects(compareTrack({meta:video.meta,track:video.track,index:p.indexes[0],timeline:p.timeline,readPayload(){assert.fail();}}));
  } finally {
    for(const leaf of ['obs-video.idx','obs-audio.idx']) await fs.unlink(path.join(storage,leaf)).catch(()=>{});
    await fs.rmdir(storage);
  }
});

function buildMoov() {
  const videoEnd=65_249_999_999_999n, movieEnd=videoEnd+13n, audioEnd=videoEnd-13n, lead=16_833_332n;
  const mvhd=box('mvhd',u32(0x01000000,0,0,0,0,movieScale),u64(videoEnd));
  const tkhd=box('tkhd',u32(0x01000003,0,0,0,0,1,0),u64(videoEnd));
  const elst=box('elst',u32(0x01000000,1),u64(videoEnd,lead),u32(65536));
  const hdlr=box('hdlr',u32(0,0),Buffer.from('vide'));
  const offset=box('co64',u32(0,1),u64(4_294_968_000n));
  const vide=box('trak',tkhd,box('edts',elst),box('mdia',hdlr,box('minf',box('stbl',offset))));
  return {movieEnd,videoEnd,audioEnd,lead, tail:13n,
    moov:box('moov',mvhd,vide,box('trak',box('tkhd',u32(0x01000003,0,0,0,0,2,0),u64(audioEnd))))};
}
test('12-hour version-1 timing and an extended mdat yield a bounded tail plan with intact CO64',async()=>{
  const {moov,...clock}=buildMoov();
  const ftyp=box('ftyp',Buffer.from('isom'));
  const mdatSize=4_294_969_000n, mdat=Buffer.alloc(16);
  mdat.writeUInt32BE(1);mdat.write('mdat',4);mdat.writeBigUInt64BE(mdatSize,8);
  const moovAt=ftyp.length+Number(mdatSize),length=moovAt+moov.length;
  let examined=0;
  const virtual=async(at,n)=>{
    examined+=n;
    if(at>=moovAt)return moov.subarray(at-moovAt,at-moovAt+n);
    if(at===0)return ftyp.subarray(0,n);
    if(at>=ftyp.length&&at+n<=ftyp.length+mdat.length)return mdat.subarray(at-ftyp.length,at-ftyp.length+n);
    assert.fail('A metadata plan tried to read the large mdat');
  };
  const plan=await planMovieTail({...clock,length,read:virtual,maxOutputBytes:length+20});
  assert.ok(examined<400);
  assert.equal(plan.outputBytes,length+20);
  assert.equal(plan.edits.length,8);
  assert.ok(plan.edits.every(x=>x.at>=moovAt));
  const source=Buffer.concat([ftyp,box('free'),box('mdat',Buffer.from([0xc0,0xde])),moov]);
  const plans=await planMovieTail({...clock,length:source.length,read:async(at,n)=>source.subarray(at,at+n),maxOutputBytes:source.length+20});
  const outputs=[];
  await writeMovieTail({plan:plans,read:async(at,n)=>source.subarray(at,at+n),write:async b=>outputs.push(Buffer.from(b))});
  const rewritten=Buffer.concat(outputs);
  assert.equal(rewritten.length,source.length+20);
  const at=rewritten.indexOf('co64');
  assert.equal(rewritten.readBigUInt64BE(at+12),4_294_968_000n);
  assert.deepEqual(rewritten.subarray(0,ftyp.length+18),source.subarray(0,ftyp.length+18));
  assert.equal(rewritten.readBigUInt64BE(rewritten.indexOf('elst')+32),13n);
});

test('held payload comparison refuses changed coded bytes before collecting success',async()=>{
  const folder=await fs.mkdtemp(path.join(await fs.realpath(tmpdir()),'obs-payload-'));
  try {
    const files=['left.bin','right.bin'].map(x=>path.join(folder,x));
    for(const [n,file] of files.entries())await fs.writeFile(file,Buffer.from([0,1,n]),{flag:'wx'});
    async function identity(file){
      const stat=await fs.stat(file,{bigint:true});
      return {canonicalPath:file,...Object.fromEntries(['dev','ino','birthtimeNs','ctimeNs','mtimeNs','size'].map(k=>[k,String(stat[k])]))};
    }
    await assert.rejects(compareHeldPayloads({source:await identity(files[0]),output:await identity(files[1]),hevcConfig:Buffer.from([1]),
      compare:fn=>fn({source:{start:0,end:3},output:{start:0,end:3,declaredKey:true,dependency:null},kind:'audio'})}),/ordered coded packet changed/);
  } finally {
    for(const leaf of ['left.bin','right.bin'])await fs.unlink(path.join(folder,leaf)).catch(()=>{});
    await fs.rmdir(folder);
  }
});

test('normal stage authority accepts the paged tail and preserves an existing destination',async()=>{
  const {createStage,sealStage,readSealedStageContent,copyStageWithReplacedTail,markStageValidated,publishOutput,
    requireRestoredStage,cleanupStage}=require('../src/outputs.cjs');
  const folder=await fs.mkdtemp(path.join(await fs.realpath(tmpdir()),'obs-owned-tail-'));
  const old=await createStage(folder), repaired=await createStage(folder), cancelled=await createStage(folder);
  const {moov,...clock}=buildMoov();
  const bytes=Buffer.concat([box('ftyp',Buffer.from('isom')),box('free'),box('mdat',Buffer.from('held')),moov]);
  const collision=path.join(folder,'existing.mp4');
  try {
    await fs.writeFile(old.file,bytes,{flag:'wx'});
    await sealStage(old);
    const original=await readSealedStageContent(old);
    const rewrite=await planMovieTail({...clock,length:bytes.length,read:async(at,n)=>bytes.subarray(at,at+n),maxOutputBytes:bytes.length+20});
    const stop=AbortSignal.abort(Error('expected stop'));
    await assert.rejects(copyStageWithReplacedTail(cancelled,old,{originalIdentity:original.identity,rewrite,maxOutputBytes:bytes.length+20,signal:stop}),{code:'CANCELLED'});
    await assert.rejects(fs.lstat(cancelled.file),{code:'ENOENT'});
    await copyStageWithReplacedTail(repaired,old,{originalIdentity:original.identity,rewrite,maxOutputBytes:bytes.length+20});
    assert.ok(requireRestoredStage(repaired,old).sha256);
    assert.deepEqual(await fs.readFile(old.file),bytes);
    assert.equal((await fs.stat(repaired.file)).size,bytes.length+20);
    await markStageValidated(repaired);
    await fs.writeFile(collision,'held prior output',{flag:'wx'});
    assert.equal(await publishOutput(repaired,collision,{atomicOnly:true}),false);
    assert.equal(await fs.readFile(collision,'utf8'),'held prior output');
    assert.deepEqual(await fs.readFile(old.file),bytes);
  }finally{
    await fs.unlink(collision).catch(()=>{});
    for(const stage of [old,repaired,cancelled])await cleanupStage(stage).catch(()=>{});
  }
});

test('the paged budget comes from actual size, duration and representable counters', () => {
  const { budgetForSource } = require('../src/remux-obs-long-preparation.cjs');
  const bounds = (bytes,duration) => budgetForSource({size:String(bytes)}, {format:{size:String(bytes),duration}});
  assert.equal(bounds(1024,'1800.000'),null);
  const beyondShort = bounds(1024,'1800.001');
  const twelveHours = bounds(3_366_113_023,'43498.267');
  const fourGiB = bounds(4 * 1024 ** 3 + 1,'1500.000');
  assert.deepEqual([beyondShort.maxDurationMs,twelveHours.maxDurationMs,fourGiB.maxSourceBytes],
    [1_800_001,43_498_267,4_294_967_297]);
  assert.ok(twelveHours.maxRecords>4_500_000 && twelveHours.maxIndexBytes<800_000_000);
  assert.equal(twelveHours.maxIndexBytes,(twelveHours.maxRecords+twelveHours.maxCueRecords)*24+twelveHours.maxClusterRecords*8);
  assert.ok(twelveHours.timeoutMs>beyondShort.timeoutMs);
  assert.equal(bounds(200,'1800.000001'),null);
  assert.equal(bounds(200,'6005000.000'),null);
  assert.equal(bounds(Number.MAX_SAFE_INTEGER,'43498.267'),null);
  assert.equal(budgetForSource({size:'1000'}, {format:{size:'999',duration:'43498.267'}}),null);
});

test('the paged exact clock keeps the two qualified longer AAC-declared endings', () => {
  const { buildClockObserver } = require('../src/remux-obs-bounded-clock.cjs');
  const { compileClock } = require('../src/remux-obs-mp4-clock.cjs');
  for (const [duration,audioCount,videoCount] of [[1536,72,91],[23829,1117,1428]]) {
    const audio = Array.from({length:audioCount}, (_,i)=>Math.floor((i*1024+24)/48));
    // Reconstruct the admissible final display point directly from the
    // integer AAC declaration, including more than one frame of empty tail.
    const finalPts=duration-38;
    const video = Array.from({length:videoCount},(_,i)=>Math.round(i*finalPts/(videoCount-1)));
    const streaming = buildClockObserver(BigInt(duration));
    for (const ms of video) streaming.addVideo(BigInt(ms));
    for (const ms of audio) streaming.addAudio(BigInt(ms));
    const expected = compileClock({ videoMs:video,audioMs:audio,segmentMs:duration });
    assert.ok(expected.terminalEmpty>25_000_000);
    assert.equal(streaming.finish().tail,BigInt(expected.terminalEmpty));
    const invalid = buildClockObserver(BigInt(duration+1));
    for (const ms of video) invalid.addVideo(BigInt(ms));
    for (const ms of audio) invalid.addAudio(BigInt(ms));
    assert.throws(()=>invalid.finish(),/exact video-led edit/);
  }
});

test('movie repair streams a 72 MiB metadata box and leaves CO64 media offsets untouched', async () => {
  const { moov, ...timing } = buildMoov();
  for (const extended of [false,true]) {
    const head = Buffer.alloc(extended?16:8);
    const tail = Buffer.alloc(8);
    const moviePayload = moov.subarray(8);
    const paddingBytes = 72 * 1024 ** 2;
    const movieBytes = head.length + moviePayload.length + paddingBytes;
    head.writeUInt32BE(extended?1:movieBytes);
    head.write('moov',4);
    if (extended) head.writeBigUInt64BE(BigInt(movieBytes),8);
    tail.writeUInt32BE(paddingBytes);tail.write('free',4);
    const ftyp=box('ftyp',Buffer.from('isom'));
    const mdat=Buffer.concat([u32(1),Buffer.from('mdat'),u64(4_294_969_000n)]);
    const moovAt=ftyp.length+Number(mdat.readBigUInt64BE(8));
    const length=moovAt+movieBytes;
    const spans=[[0,ftyp],[ftyp.length,mdat],[moovAt,head],[moovAt+head.length,moviePayload],
      [moovAt+head.length+moviePayload.length,tail]];
    const page=Buffer.alloc(1<<20);
    let largest=0,planned=0;
    async function read(at,count) {
      largest=Math.max(largest,count);
      const end=at+count;
      for(const [offset,bytes] of spans){
        if(at>=offset&&end<=offset+bytes.length)return bytes.subarray(at-offset,end-offset);
      }
      const out=page.subarray(0,count);
      out.fill(0);
      for(const [offset,bytes] of spans){
        const left=Math.max(offset,at),right=Math.min(end,offset+bytes.length);
        if(right>left)bytes.copy(out,left-at,left-offset,right-offset);
      }
      return out;
    }
    const plan=await planMovieTail({...timing,length,maxOutputBytes:length+20,async read(at,count){
      planned+=count;return read(at,count);
    }});
    assert.ok(planned<400);
    assert.equal(plan.outputBytes,length+20);
    assert.ok(plan.edits.every(edit=>edit.at>=moovAt));
    assert.deepEqual(plan.edits[0],{at:moovAt+(extended?8:0),remove:extended?8:4,insert:extended?8:4});
    await assert.rejects(writeMovieTail({plan:structuredClone(plan),read,write:assert.fail}),/genuine planned/);
    await assert.rejects(planMovieTail({...timing,length,maxOutputBytes:length+19,read:assert.fail}),/current output allocation/);
    const targetOffset=moovAt+head.length+moviePayload.indexOf('co64')+12+20;
    const samples=Buffer.alloc(8),newHeader=Buffer.alloc(head.length);
    let written=0;
    const signal=new AbortController();
    await writeMovieTail({plan,read,signal:signal.signal,async write(bytes){
      const from=written;written+=bytes.length;
      for(const [start,dest] of [[moovAt,newHeader],[targetOffset,samples]]){
        const l=Math.max(start,from),r=Math.min(start+dest.length,written);
        if(r>l)bytes.copy(dest,l-start,l-from,r-from);
      }
    }});
    assert.equal(written,length+20);
    assert.equal(samples.readBigUInt64BE(),4_294_968_000n);
    assert.equal(extended?newHeader.readBigUInt64BE(8):BigInt(newHeader.readUInt32BE()),BigInt(movieBytes+20));
    assert.equal(largest,1<<20);
    await assert.rejects(writeMovieTail({plan,read,signal:AbortSignal.abort(new Error('stop')),write:assert.fail}),/stop/);
  }
});


test('the protected stage path rewrites an on-disk movie box larger than 32 MiB', async () => {
  const { createStage, sealStage, readSealedStageContent, copyStageWithReplacedTail, requireRestoredStage, cleanupStage } = require('../src/outputs.cjs');
  const { createHash } = require('node:crypto');
  const folder = await fs.mkdtemp(path.join(await fs.realpath(tmpdir()), 'obs-long-moov-'));
  const old = await createStage(folder), next = await createStage(folder);
  const { moov, ...clock } = buildMoov();
  const ftyp = box('ftyp',Buffer.from('isom')), mdat = box('mdat',Buffer.from('held payload'));
  const fillerBytes = 33 * 1024 ** 2;
  const free = Buffer.concat([u32(fillerBytes),Buffer.from('free')]);
  const direct = Buffer.concat([ftyp,mdat,moov,free]);
  const movieAt = ftyp.length + mdat.length;
  direct.writeUInt32BE(moov.length+fillerBytes,movieAt);
  const length = direct.length + fillerBytes - 8;
  try {
    const file = await fs.open(old.file,'wx');
    try { await file.writeFile(direct); await file.truncate(length); }
    finally { await file.close(); }
    await sealStage(old);
    const previous = await readSealedStageContent(old);
    const input = await fs.open(old.file, 'r');
    let recognized = 0, plan;
    try {
      plan = await planMovieTail({...clock,length,maxOutputBytes:length+20,async read(offset,count) {
        recognized += count;
        const result = Buffer.alloc(count);
        assert.equal((await input.read(result,0,count,offset)).bytesRead,count);
        return result;
      }});
    } finally { await input.close(); }
    assert.ok(recognized<400);
    await assert.rejects(copyStageWithReplacedTail(next,old,{originalIdentity:previous.identity,rewrite:structuredClone(plan),maxOutputBytes:length+20}),
      {code:'INVALID_STAGE_RESTORATION'});
    await assert.rejects(fs.lstat(next.file),{code:'ENOENT'});
    await copyStageWithReplacedTail(next,old,{originalIdentity:previous.identity,rewrite:plan,maxOutputBytes:length+20});
    assert.equal((await fs.stat(next.file)).size,length+20);
    const changed = await readSealedStageContent(next);
    const expected = createHash('sha256');
    let consumed=0;
    const payloadPrefix=Buffer.concat([ftyp,mdat]);
    const source=await fs.open(old.file,'r');
    try {
      await writeMovieTail({plan,async read(at,count){
        const bytes=Buffer.alloc(count);
        assert.equal((await source.read(bytes,0,count,at)).bytesRead,count);
        return bytes;
      },async write(bytes){
        if(consumed<payloadPrefix.length)assert.deepEqual(bytes.subarray(0,payloadPrefix.length-consumed),payloadPrefix.subarray(consumed));
        expected.update(bytes);consumed+=bytes.length;
      }});
    } finally { await source.close(); }
    assert.equal(consumed,length+20);
    assert.equal(changed.sha256,expected.digest('hex'));
    assert.equal(requireRestoredStage(next,old).sha256,changed.sha256);
    assert.equal((await readSealedStageContent(old)).sha256,previous.sha256);
  } finally {
    await cleanupStage(next);
    await cleanupStage(old);
    await fs.rmdir(folder);
  }
});

test('restarted and overlapping preparation owners isolate their indexes from orphaned or foreign files', async t => {
  const { createObsLongPreparation } = require('../src/remux-obs-long-preparation.cjs');
  const { readSourceIdentity } = require('../src/source-identity.cjs');
  const modulePath = require.resolve('../src/remux-obs-paged-source.cjs');
  const sourceModule = require(modulePath);
  // This test controls admission capacity while exercising real on-disk ownership.
  t.mock.method(fs, 'statfs', async () => ({ bavail: 100n * 1024n ** 3n, bsize: 1n }));
  const originalBuilder = sourceModule.buildSourceProof;
  const folder = await fs.mkdtemp(path.join(await fs.realpath(tmpdir()), 'obs-paging-owner-'));
  const sources = path.join(folder, 'sources'), state = path.join(folder, 'state');
  await fs.mkdir(sources);
  await fs.mkdir(state);
  const orphan = await fs.mkdtemp(path.join(state, 'obs-long-preparation-'));
  const oldIndex = path.join(orphan, 'retained.idx');
  await fs.writeFile(oldIndex, 'last session retained', { flag: 'wx' });
  const request = async name => {
    const file = path.join(sources, name);
    await fs.writeFile(file, 'ordinary test sample', { flag: 'wx' });
    const identity = await readSourceIdentity(file);
    return {file,identity,probe:{format:{size:identity.size,duration:'43498.267'}}};
  };
  const first = await request('first.bin'), second = await request('second.bin'), pending = await request('pending.bin');
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  let foreign = null;
  // Exercise the real owner and filesystem lifecycle without needing media
  // tools. Only the small source-proof producer is substituted.
  sourceModule.buildSourceProof = async ({ file, directory, onIndexCreated }) => {
    for (const name of ['obs-video.idx', 'obs-audio.idx']) {
      const index = path.join(directory, name);
      const handle = await fs.open(index, 'wx');
      try {
        onIndexCreated(index, await handle.stat({ bigint: true }));
        await handle.writeFile(path.basename(file));
      } finally { await handle.close(); }
    }
    if (file === pending.file) {
      started.resolve(directory);
      await resume.promise;
    }
    return { directory };
  };
  const active = createObsLongPreparation(state), restarted = createObsLongPreparation(state);
  t.after(async () => {
    sourceModule.buildSourceProof = originalBuilder;
    resume.resolve();
    active.invalidate();
    restarted.invalidate();
    await Promise.allSettled([active.drain(),restarted.drain()]);
    if (foreign) await fs.unlink(foreign);
    const dirs = (await fs.readdir(state)).filter(name=>name !== path.basename(orphan));
    for (const name of dirs) { // only this test's isolated state
      const root=path.join(state,name);
      for (const leaf of await fs.readdir(root)) {
        const data=path.join(root,leaf);
        await fs.unlink(path.join(data,'obs-video.idx'));
        await fs.unlink(path.join(data,'obs-audio.idx'));
        await fs.rmdir(data);
      }
      await fs.rmdir(root);
    }
    await fs.unlink(oldIndex);
    await fs.rmdir(orphan);
    for(const x of [first,second,pending]) await fs.unlink(x.file);
    await fs.rmdir(sources);
    await fs.rmdir(state);
    await fs.rmdir(folder);
  });

  const [a,b] = await Promise.all([active.prepare(first),restarted.prepare(second)]);
  const aRoot = path.dirname(a.proof.directory), bRoot = path.dirname(b.proof.directory);
  assert.equal(new Set([aRoot,bRoot,orphan]).size,3);
  assert.ok(active.current(a.ticket) && !restarted.current(a.ticket));
  assert.ok(restarted.current(b.ticket) && !active.current(b.ticket));
  assert.equal(await fs.readFile(oldIndex,'utf8'),'last session retained');
  active.invalidate();
  await active.drain();
  await assert.rejects(fs.lstat(aRoot),{code:'ENOENT'});
  assert.ok(restarted.current(b.ticket));

  const opening = active.prepare(pending);
  await started.promise;
  active.invalidate();
  let draining = false;
  const waitForClose = active.drain().then(()=>{draining=true;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(draining,false);
  resume.resolve();
  await assert.rejects(opening,{code:'STALE_PLAN'});
  await waitForClose;
  assert.equal((await fs.readdir(state)).length,2);
  foreign = path.join(b.proof.directory,'unexpected.idx');
  await fs.writeFile(foreign,'foreign file',{flag:'wx'});
  restarted.invalidate();
  await assert.rejects(restarted.drain(),{code:'REMUX_OBS_MP4_PREPARATION_SPACE'});
  assert.equal(await fs.readFile(foreign,'utf8'),'foreign file');
  assert.equal(await fs.readFile(path.join(b.proof.directory,'obs-video.idx'),'utf8'),'second.bin');
  assert.equal(await fs.readFile(oldIndex,'utf8'),'last session retained');
});

test('the native cue lookup remains bounded across a multi-million-record video index', async () => {
  const { locateVideoCue } = require('../src/remux-obs-paged-cue-index.cjs');
  const videoCount = 2_610_000, lead = 16_833_332n;
  const packet = ordinal => BigInt(Math.round(ordinal * 1000 / 60));
  let widest = 0, reads = 0, key = true;
  const readVideo = async (offset, bytes) => {
    assert.ok(offset % 24 === 0 && bytes % 24 === 0);
    widest = Math.max(widest, bytes);
    reads++;
    const start = offset / 24, result = Buffer.alloc(bytes);
    for (let n = 0; n < bytes / 24; n++) {
      result.writeUInt32BE(key && (start+n) % 120 === 0 ? 1 : 0, n*24+12);
      result.writeBigInt64BE(packet(start+n), n*24+16);
    }
    return result;
  };
  const readLocator = async(offset,bytes) => {
    assert.equal(bytes,24);
    const result=Buffer.alloc(bytes), ordinal=offset/24;
    result.writeBigUInt64BE(4_294_967_316n+BigInt(ordinal)*200n);
    result.writeBigUInt64BE(128n,8);result.writeUInt32BE(2,16);
    return result;
  };
  for (const ordinal of [0,120,1_300_200,2_609_880]) {
    const choice = await locateVideoCue({time:packet(ordinal),videoCount,lead,readVideo,readLocator});
    assert.equal(choice.ordinal,ordinal+1);
    assert.equal(choice.cluster,4_294_967_316n+BigInt(ordinal)*200n);
    assert.equal(choice.relative,128n);
    assert.equal(choice.number,2n);
  }
  assert.equal(reads,4);
  assert.ok(widest<=258*24);
  key=false;
  assert.equal(await locateVideoCue({time:packet(2_609_880),videoCount,lead,readVideo,readLocator}),null);
  assert.equal(await locateVideoCue({time:packet(3_000_000),videoCount,lead,readVideo,readLocator}),null);
  await assert.rejects(locateVideoCue({time:0n,videoCount,lead,readVideo,readLocator,signal:AbortSignal.abort(new Error('cancelled'))}),/cancelled/);
});

test('streamed OBS Cues require exact native relative position, block ordinal, time and cluster', async () => {
  const { createCueInventory } = require('../src/remux-obs-paged-cue-inventory.cjs');
  const segment={ type:'0x18538067',body:40,children:[] };
  const cues={ type:'0x1c53bb6b',start:900,parent:segment,children:[] };
  segment.children.push(cues);
  const tracks=[{trackId:'1',index:0,kind:'video',selected:true},{trackId:'2',index:1,kind:'audio',selected:true}];
  const lookup={locate:async(time)=>time===17n?{ordinal:2,cluster:160n,relative:7n,number:2n}:null,
   hasCluster:async(at)=>[160n,170n].includes(at)};
  const nodes=[segment,cues];
  const integer=async(n)=>BigInt(n.body);
  const field=(type,n)=>({type,body:n,end:n+1,children:[]});
  const make=({time=17,track=1,cluster=120,relative=7,number=2}={})=>({parent:cues,children:[field('0xb3',time),{
    type:'0xb7',children:[field('0xf7',track),field('0xf1',cluster),field('0xf0',relative),field('0x5378',number)]
  }]});
  const read=async(n)=>Buffer.from([n]);
  const valid=createCueInventory(lookup);
  await valid.observe(make(),read);
  assert.deepEqual(await valid.finish({meta:{nodes},integer,tracks}),{streams:[{index:0,indexedCount:1}],complete:true});
  await assert.rejects(valid.observe(make(),read),{code:'REMUX_NATIVE_CUETIME'});
  for(const [patch,code] of [[{cluster:126},'CUECLUSTERPOSITION'],[{relative:8},'CUERELATIVEPOSITION'],[{number:3},'CUEBLOCKNUMBER'],
    [{track:2},'CUETRACK'],[{time:18},'CUERELATIVEPOSITION']]){
    await assert.rejects(createCueInventory(lookup).observe(make(patch),read),{code:'REMUX_NATIVE_'+code});
  }
});

test('EBML inventory emits one transient CuePoint while retaining the exact Cues root for SeekHead', async () => {
  const leaf=elem('bb',Buffer.concat([elem('b3',Buffer.from([0])),elem('b7',Buffer.concat([
    elem('f7',Buffer.from([1])),elem('f1',Buffer.from([0])),elem('f0',Buffer.from([3]))
  ]))]));
  const bytes=elem('18538067',Buffer.concat([cluster(),elem('1c53bb6b',leaf)]));
  const retained=[], transient=[], positions=[];
  const walk=await walkMatroskaMetadata({ end:bytes.length,maxRecords:24,seekRecords:true,
    read:async(at,n)=>bytes.subarray(at,at+n), stop(){}, seenTypes:new Set(), onPacket(){},
    onCuePoint(point){ transient.push({type:point.type,count:point.children.length,positionChildren:point.children[1].children.length}); },
    onCluster(at){positions.push(at);},
    add(type,body,end,name,parent) {
      const node={type,body,end,name,parent,children:[]};
      retained.push(node);
      parent?.children.push(node);
      return node;
    },
  });
  assert.equal(walk.packets.length,0);
  assert.equal(walk.packetCount,8);
  assert.deepEqual(positions,[5]);
  assert.deepEqual(transient,[{type:'0xbb',count:2,positionChildren:3}]);
  assert.deepEqual(retained.map(n=>n.type),['0x18538067','0x1c53bb6b']);
  assert.equal(retained[0].children[0],retained[1]);
  assert.equal(retained[1].children.length,0);
});
