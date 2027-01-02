'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'), path=require('node:path');
const { tmpdir } = require('node:os');
const {flatTrackSamples,PAGE_BYTES}=require('../src/remux-obs-paged-mp4.cjs');
const {planMovieTail,writeMovieTail}=require('../src/remux-obs-paged-tail.cjs');
const {walkMatroskaMetadata}=require('../src/remux-ebml-reader.cjs');
const {sourceWriter,trackPackets,compareInterleaved}=require('../src/remux-obs-source-index.cjs');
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
async function readFlatTrack({onSample, ...options}) {
  const samples=flatTrackSamples(options);
  try {
    while(true){
      const row=await samples.next();
      if(row.done)return row.value;
      await onSample(row.value);
    }
  } finally {await samples.return();}
}
async function compareTrack({readPayload,...options}) {
  for await(const packet of trackPackets(options))await readPayload(packet);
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

test('end-to-end >30-minute paged OBS MP4 restoration, collection, validation, publication, and negative controls', async t => {
  const { createHash } = require('node:crypto');
  const { createObsLongPreparation } = require('../src/remux-obs-long-preparation.cjs');
  const { observeNativeInventory } = require('../src/remux-native-checks.cjs');
  const { ENVELOPE, METHOD, requireObservation, planRestoration, collectObsMp4, requirePublication } = require('../src/remux-obs-mp4.cjs');
  const { VIDEO_SCALE, VIDEO_DURATION, MOVIE_SCALE, AUDIO_RATE, AAC_UNIT, AAC_PRIMING } = require('../src/remux-obs-mp4-clock.cjs');
  const { RemuxOperations, fingerprintRemuxSourceIdentity, deriveRemuxAssessmentBudget } = require('../src/remux-operation.cjs');
  const { assessRemux } = require('../src/remux-contract.cjs');
  const { collectRemuxEvidence } = require('../src/remux-evidence.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const { REGULAR_WINDOWS_REMUX_POLICIES, REGULAR_WINDOWS_REMUX_POLICY_ID } = require('../src/remux-catalog.cjs');
  const { EVIDENCE_BUDGET, EXECUTION_BUDGET_MS } = require('../src/operation-controls.cjs');
  const { provenanceArgs } = require('../src/provenance.cjs');
  const { readSourceIdentity } = require('../src/source-identity.cjs');
  const { createStage, sealStage, copyStageWithReplacedTail, requireRestoredStage, cleanupStage } = require('../src/outputs.cjs');
  const { element, uint } = require('./helpers/matroska-fixture.cjs');

  // Control disk-space admission on small CI volumes while exercising real on-disk index files.
  t.mock.method(fs, 'statfs', async () => ({ bavail: 100n * 1024n ** 3n, bsize: 1n }));

  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  const u = (id, value) => element(id, uint(value));
  const str = (id, text) => element(id, Buffer.from(text, 'utf8'));
  const f64 = value => { const b = Buffer.alloc(8); b.writeDoubleBE(value); return b; };
  const markerTags = args => Object.fromEntries(args.flatMap((value, index) => {
    if (value !== '-metadata') return [];
    const [key, ...rest] = args[index + 1].split('=');
    return [[key, rest.join('=')]];
  }));

  const durationMs = 1_800_084;
  const videoCount = 108_005;
  const audioCount = 84_378;
  const gopSize = 120;

  // Real 23-byte ISO/IEC 14496-15 HEVCDecoderConfigurationRecord (4-byte NAL length prefix).
  const videoConfig = Buffer.from([
    0x01, 0x01, 0x60, 0x00, 0x00, 0x00, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x7b, 0xf0, 0x00, 0xfc, 0xfd, 0xf8, 0xf8, 0x00, 0x00, 0x0f, 0x00,
  ]);
  const audioConfig = Buffer.from([0x11, 0x90]);

  // Build reordered 60 fps HEVC display timestamps and exact 48 kHz AAC block timestamps.
  const baseVideoMs = k => Math.floor(k * 1000 / 60);
  const videoMs = new Int32Array(videoCount);
  const videoTypes = new Uint8Array(videoCount); // 19=IDR_W_RADL (key), 1=TRAIL_R (ref), 0=TRAIL_N (non-ref)
  for (let i = 0; i < videoCount; i++) {
    videoMs[i] = baseVideoMs(i);
    videoTypes[i] = i % gopSize === 0 ? 19 : 1;
  }
  for (let i = 1; i + 1 < videoCount; i += 3) {
    if (i % gopSize !== 0 && (i + 1) % gopSize !== 0) {
      const a = videoMs[i], b = videoMs[i + 1];
      videoMs[i] = b;
      videoMs[i + 1] = a;
      videoTypes[i] = 1;
      videoTypes[i + 1] = 0;
    }
  }
  const audioMs = new Int32Array(audioCount);
  for (let i = 0; i < audioCount; i++) audioMs[i] = Math.floor((i * AAC_UNIT + 24) / 48);

  let minDelta = 0n, latestVideoPts = 0n;
  for (let i = 0; i < videoCount; i++) {
    const pts = BigInt(videoMs[i]) * 500_000n;
    const delta = pts - BigInt(i) * BigInt(VIDEO_DURATION);
    if (delta < minDelta) minDelta = delta;
    if (pts > latestVideoPts) latestVideoPts = pts;
  }
  const frameTicks = BigInt(VIDEO_DURATION);
  const lead = (frameTicks > -minDelta ? frameTicks : -minDelta) + frameTicks;
  const videoEnd = (latestVideoPts + frameTicks) * 3n;
  const audioEnd = (BigInt(audioCount) * BigInt(AAC_UNIT) - BigInt(AAC_PRIMING)) * 31_250n;
  const movieEnd = BigInt(durationMs) * 1_500_000n;
  const tail = movieEnd - videoEnd;
  assert.ok(tail > 0n && tail < 25_000_000n && videoEnd >= audioEnd);

  // Build valid 7-byte HEVC length-prefixed NAL payloads and 4-byte AAC payloads.
  const videoPayloads = Buffer.alloc(videoCount * 7);
  for (let i = 0; i < videoCount; i++) {
    const off = i * 7;
    videoPayloads.writeUInt32BE(3, off);
    videoPayloads[off + 4] = videoTypes[i] << 1;
    videoPayloads[off + 5] = 0x01;
    videoPayloads[off + 6] = (i * 31 + 7) & 0xff;
  }
  const audioPayloads = Buffer.alloc(audioCount * 4);
  for (let i = 0; i < audioCount; i++) {
    const off = i * 4;
    audioPayloads[off] = 0x21;
    audioPayloads[off + 1] = (i >> 8) & 0xff;
    audioPayloads[off + 2] = i & 0xff;
    audioPayloads[off + 3] = 0xaa;
  }

  // Construct synthetic Matroska (>30-minute) with SeekHead, Info, Tracks, 901 Clusters, and 901 Cues.
  const infoElem = element(0x1549a966, Buffer.concat([u(0x2ad7b1, 1_000_000), element(0x4489, f64(durationMs))]));
  const tracksElem = element(0x1654ae6b, Buffer.concat([
    element(0xae, Buffer.concat([
      u(0xd7, 1), u(0x73c5, 1), u(0x83, 1), u(0x88, 1), u(0x23e383, VIDEO_DURATION * 2),
      str(0x86, 'V_MPEGH/ISO/HEVC'), element(0x63a2, videoConfig),
      element(0xe0, Buffer.concat([u(0xb0, 1920), u(0xba, 1080), u(0x9a, 2)])),
    ])),
    element(0xae, Buffer.concat([
      u(0xd7, 2), u(0x73c5, 2), u(0x83, 2), u(0xb9, 1), u(0x88, 0),
      u(0x56aa, 44_000_000), u(0x23e383, 21_333_333),
      str(0x86, 'A_AAC'), element(0x63a2, audioConfig),
      element(0xe1, Buffer.concat([element(0xb5, f64(AUDIO_RATE)), u(0x9f, 2)])),
    ])),
  ]));

  const seekEntry = (idHex, pos) => {
    const posBuf = Buffer.alloc(4);
    posBuf.writeUInt32BE(pos);
    return element(0x4dbb, Buffer.concat([element(0x53ab, Buffer.from(idHex, 'hex')), element(0x53ac, posBuf)]));
  };
  const seekHeadSize = element(0x114d9b74, Buffer.concat([
    seekEntry('1549a966', 0), seekEntry('1654ae6b', 0), seekEntry('1f43b675', 0), seekEntry('1c53bb6b', 0),
  ])).length;
  const infoPos = seekHeadSize;
  const tracksPos = infoPos + infoElem.length;
  const cluster0Pos = tracksPos + tracksElem.length;

  const clusterCount = Math.ceil(videoCount / gopSize);
  const clusterBuffers = [];
  const cuePoints = [];
  let clusterCursor = cluster0Pos;
  let audioIndex = 0;

  for (let c = 0; c < clusterCount; c++) {
    const vStart = c * gopSize;
    const vEnd = Math.min(vStart + gopSize, videoCount);
    const clusterMs = videoMs[vStart];
    const nextClusterMs = vEnd < videoCount ? videoMs[vEnd] : durationMs + 1;
    const tsElem = element(0xe7, uint(clusterMs));
    const blocks = [tsElem];
    for (let v = vStart; v < vEnd; v++) {
      const sb = Buffer.alloc(13);
      sb[0] = 0xa3; sb[1] = 0x80 | 11; // SimpleBlock, length 11 (4-byte header + 7-byte HEVC NAL)
      sb[2] = 0x81; // track 1
      sb.writeInt16BE(videoMs[v] - clusterMs, 3);
      sb[5] = videoTypes[v] === 19 ? 0x80 : videoTypes[v] === 0 ? 0x01 : 0x00;
      videoPayloads.copy(sb, 6, v * 7, v * 7 + 7);
      blocks.push(sb);
    }
    while (audioIndex < audioCount && (c === clusterCount - 1 || audioMs[audioIndex] < nextClusterMs)) {
      const sb = Buffer.alloc(10);
      sb[0] = 0xa3; sb[1] = 0x80 | 8; // SimpleBlock, length 8 (4-byte header + 4-byte AAC payload)
      sb[2] = 0x82; // track 2
      sb.writeInt16BE(audioMs[audioIndex] - clusterMs, 3);
      sb[5] = 0x80;
      audioPayloads.copy(sb, 6, audioIndex * 4, audioIndex * 4 + 4);
      blocks.push(sb);
      audioIndex++;
    }
    const clusterBuf = element(0x1f43b675, Buffer.concat(blocks));
    clusterBuffers.push(clusterBuf);
    cuePoints.push(element(0xbb, Buffer.concat([
      u(0xb3, clusterMs),
      element(0xb7, Buffer.concat([u(0xf7, 1), u(0xf1, clusterCursor), u(0xf0, tsElem.length), u(0x5378, 1)])),
    ])));
    clusterCursor += clusterBuf.length;
  }
  assert.equal(audioIndex, audioCount);

  const cuesPos = clusterCursor;
  const cuesElem = element(0x1c53bb6b, Buffer.concat(cuePoints));
  const seekHeadElem = element(0x114d9b74, Buffer.concat([
    seekEntry('1549a966', infoPos),
    seekEntry('1654ae6b', tracksPos),
    seekEntry('1f43b675', cluster0Pos),
    seekEntry('1c53bb6b', cuesPos),
  ]));
  assert.equal(seekHeadElem.length, seekHeadSize);

  const ebmlHeader = element(0x1a45dfa3, Buffer.concat([
    u(0x4286, 1), u(0x42f7, 1), u(0x42f2, 4), u(0x42f3, 8), str(0x4282, 'matroska'), u(0x4287, 4), u(0x4285, 2),
  ]));
  const mkvBytes = Buffer.concat([
    ebmlHeader,
    element(0x18538067, Buffer.concat([seekHeadElem, infoElem, tracksElem, ...clusterBuffers, cuesElem])),
  ]);

  // Construct matching pre-restoration MP4 stage with real hvcC, co64, version-1 mvhd/tkhd/mdhd/elst, ctts, stss, stsz, stsc.
  const ftypBox = box('ftyp', Buffer.from('isom\0\0\x02\0isomiso2mp41'));
  const freeBox = box('free');
  const mdatBodyOffset = ftypBox.length + freeBox.length + 8;
  const mdatBox = box('mdat', videoPayloads, audioPayloads);

  const mvhdBody = Buffer.alloc(108);
  mvhdBody[0] = 1;
  mvhdBody.writeUInt32BE(MOVIE_SCALE, 20);
  mvhdBody.writeBigUInt64BE(videoEnd, 24);
  mvhdBody.writeUInt32BE(0x00010000, 32);
  mvhdBody.writeUInt16BE(0x0100, 36);
  [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].forEach((v, i) => mvhdBody.writeUInt32BE(v, 48 + i * 4));
  mvhdBody.writeUInt32BE(3, 104);

  const makeTkhd = (trackId, durationTicks, isAudio) => {
    const b = Buffer.alloc(96);
    b[0] = 1;
    b.writeUIntBE(3, 1, 3);
    b.writeUInt32BE(trackId, 20);
    b.writeBigUInt64BE(durationTicks, 28);
    if (isAudio) b.writeUInt16BE(0x0100, 48);
    [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].forEach((v, i) => b.writeUInt32BE(v, 52 + i * 4));
    if (!isAudio) { b.writeUInt32BE(1920 << 16, 88); b.writeUInt32BE(1080 << 16, 92); }
    return box('tkhd', b);
  };
  const makeMdhd = (scale, durationTicks) => {
    const b = Buffer.alloc(36);
    b[0] = 1;
    b.writeUInt32BE(scale, 20);
    b.writeBigUInt64BE(durationTicks, 24);
    b.writeUInt16BE(0x55c4, 32);
    return box('mdhd', b);
  };
  const makeHdlr = handler => {
    const b = Buffer.alloc(24);
    b.write(handler, 8, 'ascii');
    return box('hdlr', b);
  };

  // Video sample tables
  const hvc1Prefix = Buffer.alloc(78);
  hvc1Prefix.writeUInt16BE(1, 6);
  hvc1Prefix.writeUInt16BE(1920, 24);
  hvc1Prefix.writeUInt16BE(1080, 26);
  hvc1Prefix.writeUInt32BE(0x00480000, 28);
  hvc1Prefix.writeUInt32BE(0x00480000, 32);
  hvc1Prefix.writeUInt16BE(1, 40);
  hvc1Prefix.writeUInt16BE(24, 74);
  hvc1Prefix.writeInt16BE(-1, 76);
  const videoStsd = box('stsd', u32(0, 1), box('hvc1', hvc1Prefix, box('hvcC', videoConfig)));
  const videoStts = box('stts', u32(0, 1, videoCount, VIDEO_DURATION));
  const cttsBuf = Buffer.alloc(8 + videoCount * 8);
  cttsBuf.writeUInt32BE(videoCount, 4);
  for (let i = 0; i < videoCount; i++) {
    const offset = Number(BigInt(videoMs[i]) * 500_000n + lead - BigInt(i) * frameTicks);
    cttsBuf.writeUInt32BE(1, 8 + i * 8);
    cttsBuf.writeUInt32BE(offset, 12 + i * 8);
  }
  const videoCtts = box('ctts', cttsBuf);
  const stssBuf = Buffer.alloc(8 + clusterCount * 4);
  stssBuf.writeUInt32BE(clusterCount, 4);
  for (let c = 0; c < clusterCount; c++) stssBuf.writeUInt32BE(c * gopSize + 1, 8 + c * 4);
  const videoStss = box('stss', stssBuf);
  const videoStszBuf = Buffer.alloc(12 + videoCount * 4);
  videoStszBuf.writeUInt32BE(videoCount, 8);
  for (let i = 0; i < videoCount; i++) videoStszBuf.writeUInt32BE(7, 12 + i * 4);
  const videoStsz = box('stsz', videoStszBuf);
  const videoStsc = box('stsc', u32(0, 2, 1, gopSize, 1, clusterCount, videoCount - (clusterCount - 1) * gopSize, 1));
  const videoCo64Buf = Buffer.alloc(8 + clusterCount * 8);
  videoCo64Buf.writeUInt32BE(clusterCount, 4);
  for (let c = 0; c < clusterCount; c++) videoCo64Buf.writeBigUInt64BE(BigInt(mdatBodyOffset + c * gopSize * 7), 8 + c * 8);
  const videoCo64 = box('co64', videoCo64Buf);

  const videoTrak = box('trak',
    makeTkhd(1, videoEnd, false),
    box('edts', box('elst', u32(0x01000000, 1), u64(videoEnd, lead), u32(65536))),
    box('mdia', makeMdhd(VIDEO_SCALE, BigInt(videoCount) * frameTicks), makeHdlr('vide'),
      box('minf', box('stbl', videoStsd, videoStts, videoCtts, videoStss, videoStsz, videoStsc, videoCo64))),
  );

  // Audio sample tables
  const mp4aPrefix = Buffer.alloc(28);
  mp4aPrefix.writeUInt16BE(1, 6);
  mp4aPrefix.writeUInt16BE(2, 16);
  mp4aPrefix.writeUInt16BE(16, 18);
  mp4aPrefix.writeUInt32BE(AUDIO_RATE * 65536, 24);
  const audioStsd = box('stsd', u32(0, 1), box('mp4a', mp4aPrefix));
  const audioStts = box('stts', u32(0, 1, audioCount, AAC_UNIT));
  const audioStszBuf = Buffer.alloc(12 + audioCount * 4);
  audioStszBuf.writeUInt32BE(audioCount, 8);
  for (let i = 0; i < audioCount; i++) audioStszBuf.writeUInt32BE(4, 12 + i * 4);
  const audioStsz = box('stsz', audioStszBuf);
  const audioChunkSize = 93;
  const audioChunks = Math.ceil(audioCount / audioChunkSize);
  const audioLastChunk = audioCount - (audioChunks - 1) * audioChunkSize;
  const audioStsc = box('stsc', u32(0, 2, 1, audioChunkSize, 1, audioChunks, audioLastChunk, 1));
  const audioCo64Buf = Buffer.alloc(8 + audioChunks * 8);
  audioCo64Buf.writeUInt32BE(audioChunks, 4);
  const audioMdatStart = mdatBodyOffset + videoPayloads.length;
  for (let c = 0; c < audioChunks; c++) audioCo64Buf.writeBigUInt64BE(BigInt(audioMdatStart + c * audioChunkSize * 4), 8 + c * 8);
  const audioCo64 = box('co64', audioCo64Buf);

  const audioTrak = box('trak',
    makeTkhd(2, audioEnd, true),
    box('edts', box('elst', u32(0x01000000, 1), u64(audioEnd, BigInt(AAC_PRIMING)), u32(65536))),
    box('mdia', makeMdhd(AUDIO_RATE, BigInt(audioCount) * BigInt(AAC_UNIT)), makeHdlr('soun'),
      box('minf', box('stbl', audioStsd, audioStts, audioStsz, audioStsc, audioCo64))),
  );

  const preRestorationMp4 = Buffer.concat([ftypBox, freeBox, mdatBox, box('moov', box('mvhd', mvhdBody), videoTrak, audioTrak)]);

  // Isolated temp workspace under os.tmpdir() with deterministic cleanup.
  const tempRoot = await fs.mkdtemp(path.join(await fs.realpath(tmpdir()), 'obs-paged-e2e-'));
  const stateDir = path.join(tempRoot, 'state');
  const stageRoot = path.join(tempRoot, 'stages');
  const evidenceRoot = path.join(tempRoot, 'evidence');
  await Promise.all([fs.mkdir(stateDir), fs.mkdir(stageRoot), fs.mkdir(evidenceRoot)]);
  const sourceFile = path.join(tempRoot, 'obs-30m-synthetic.mkv');
  const finalOutputPath = path.join(tempRoot, 'obs-30m-final.mp4');
  await fs.writeFile(sourceFile, mkvBytes, { flag: 'wx' });

  const longOwner = createObsLongPreparation(stateDir);
  const ops = new RemuxOperations({
    runtimeIdentity: REGULAR_WINDOWS_PAIR,
    policies: REGULAR_WINDOWS_REMUX_POLICIES,
    policyIdentity: REGULAR_WINDOWS_REMUX_POLICY_ID,
    obsLongPreparation: longOwner,
  });
  let muxerStage = null, restoredStage = null;
  t.after(async () => {
    ops.invalidate();
    await ops.drainPreparationEvidence();
    for (const stage of [restoredStage, muxerStage]) if (stage) await cleanupStage(stage).catch(() => {});
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  const sourceIdentity = await readSourceIdentity(sourceFile);
  const sourceProbe = {
    format: { format_name: 'matroska,webm', duration: (durationMs / 1000).toFixed(6), size: String(mkvBytes.length), nb_streams: 2, tags: {} },
    chapters: [], programs: [], stream_groups: [],
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p', field_order: 'progressive',
        width: 1920, height: 1080, coded_width: 1920, coded_height: 1088, time_base: '1/1000', start_pts: 0,
        avg_frame_rate: '60/1', r_frame_rate: '60/1', color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709',
        color_primaries: 'bt709', chroma_location: 'left', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9',
        extradata_size: videoConfig.length, disposition: { default: 1 }, extradata_hash: 'SHA256:' + sha(videoConfig) },
      { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp',
        sample_rate: String(AUDIO_RATE), channels: 2, channel_layout: 'stereo', time_base: '1/1000',
        start_pts: 0, initial_padding: AAC_PRIMING, seek_preroll: AAC_UNIT, extradata_size: audioConfig.length,
        disposition: { default: 0 }, extradata_hash: 'SHA256:' + sha(audioConfig) },
    ],
  };

  // 1. observeSource (via RemuxOperations.observeObsMp4 + createObsLongPreparation)
  const route = REGULAR_WINDOWS_REMUX_POLICIES.find(row => row.sourceEnvelope === ENVELOPE);
  const witness = await ops.observeObsMp4({ file: sourceFile, identity: sourceIdentity, probe: sourceProbe });
  assert.equal(witness.evidenceId, route.obsLongEvidenceId);
  assert.equal(witness.videoPackets, videoCount);
  assert.equal(witness.audioPackets, audioCount);
  assert.equal(witness.sampleFrames, audioCount * AAC_UNIT - AAC_PRIMING);
  assert.equal(witness.movieEnd, Number(movieEnd));
  assert.equal(witness.tail, Number(tail));
  const internal = requireObservation(witness, sourceIdentity);
  assert.equal(internal.indexes.length, 2);
  assert.equal(internal.cueLocators.count, videoCount);

  // 2. observeNativeInventory (paged Matroska inventory + Cues + SeekHead)
  const nativeInventory = await observeNativeInventory({
    file: sourceFile, probe: sourceProbe, family: 'matroska', target: 'mp4',
    identity: sourceIdentity, sourceEnvelope: ENVELOPE, obsMp4Observation: witness,
  });
  assert.equal(nativeInventory.randomAccess.complete, true);
  assert.deepEqual(nativeInventory.randomAccess.streams, [{ index: 0, indexedCount: clusterCount }]);

  // 3. assessRemux + deriveRemuxAssessmentBudget + prepare/select/resolveInvocation
  const outputId = '00000000-0000-4000-8000-000000000701';
  const request = { operation: 'remux', target: 'mp4', range: null, fileId: 'paged-obs-e2e',
    identityRevision: 1, draftRevision: 1, omissionRequestIds: [] };
  const assessment = assessRemux({ request, probe: sourceProbe,
    sourceFingerprint: fingerprintRemuxSourceIdentity(sourceIdentity), obsMp4: witness });
  const costs = deriveRemuxAssessmentBudget(assessment, sourceIdentity.size, METHOD);
  assert.equal(costs.budget.maxSpoolBytes, videoCount * 16 + 36 * 1024 * 1024);
  assert.equal(costs.resources.evidenceReserveBytes, costs.budget.maxSpoolBytes);

  const plan = ops.prepare({ request, assessment, sourceIdentity, input: sourceFile, output: finalOutputPath, outputId });
  const binding = { plan, sourceIdentity, sourceProbeFingerprint: plan.sourceProbeFingerprint, settings: null,
    environment: null, runtimeIdentity: REGULAR_WINDOWS_PAIR, budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS };
  const selection = ops.select(binding);
  const qualified = ops.requireCurrent(selection, binding);
  assert.equal(qualified.qualification.evidenceId, route.obsLongEvidenceId);

  muxerStage = await createStage(stageRoot);
  ops.resolveInvocation(plan, { output: muxerStage.file });
  await fs.writeFile(muxerStage.file, preRestorationMp4, { flag: 'wx' });
  await sealStage(muxerStage);

  // 4. planRestoration + copyStageWithReplacedTail + bindRestoredStage
  const restoration = await planRestoration(muxerStage, witness, undefined, qualified.budget.maxOutputBytes);
  assert.ok(restoration?.rewrite);
  assert.equal(restoration.bytes, preRestorationMp4.length + 20);
  restoredStage = await createStage(stageRoot);
  await copyStageWithReplacedTail(restoredStage, muxerStage, {
    originalIdentity: restoration.originalIdentity,
    rewrite: restoration.rewrite,
    maxOutputBytes: qualified.budget.maxOutputBytes,
  });
  ops.bindRestoredStage(plan, muxerStage, restoredStage);
  const sealedRestored = requireRestoredStage(restoredStage, muxerStage);
  assert.equal((await fs.stat(restoredStage.file)).size, preRestorationMp4.length + 20);

  // 5. collectObsMp4 (via collectRemuxEvidence with injected run) + RemuxOperations.validate + requirePublication
  const outputProbe = structuredClone(sourceProbe);
  outputProbe.format.format_name = 'mov,mp4,m4a,3gp,3g2,mj2';
  outputProbe.format.size = String(preRestorationMp4.length + 20);
  outputProbe.format.tags = markerTags(provenanceArgs(outputId));
  outputProbe.streams[0].id = '0x1';
  outputProbe.streams[0].time_base = '1/' + VIDEO_SCALE;
  outputProbe.streams[1].id = '0x2';
  outputProbe.streams[1].time_base = '1/' + AUDIO_RATE;
  outputProbe.streams[1].disposition.default = 1;

  // Precompute ordered display PTS (matching baseVideoMs(k) * 500_000n) and deterministic seek windows.
  const orderedPts = Array.from({ length: videoCount }, (_, k) => baseVideoMs(k) * 500_000);
  const pcmBlock = Buffer.alloc(1 << 20, 0x3c);
  const seekHash = pts => sha('paged-seek-frame-' + pts);

  const injectedRun = async (_binary, args, opts) => {
    if (args.includes('-show_frames')) {
      let totalBytes = 0;
      let chunkLines = [];
      let chunkLen = 0;
      for (let k = 0; k < videoCount; k++) {
        const line = `frame|stream_index=0|best_effort_timestamp=${orderedPts[k]}|duration=${VIDEO_DURATION}|interlaced_frame=0\n`;
        chunkLines.push(line);
        chunkLen += line.length;
        if (chunkLen >= 60 * 1024 || k === videoCount - 1) {
          const buf = Buffer.from(chunkLines.join(''), 'ascii');
          totalBytes += buf.length;
          await opts.onStdoutChunk(buf);
          chunkLines = [];
          chunkLen = 0;
        }
      }
      return { exitCode: 0, stderr: '', stderrCapture: { truncated: false },
        stdout: '', stdoutCapture: { truncated: false, streamed: true, totalBytes } };
    }
    if (args.includes('pcm_f32le')) {
      const totalBytes = witness.sampleFrames * 8;
      for (let remaining = totalBytes; remaining > 0;) {
        const take = Math.min(remaining, pcmBlock.length);
        await opts.onStdoutChunk(pcmBlock.subarray(0, take));
        remaining -= take;
      }
      return { exitCode: 0, stderr: '', stderrCapture: { truncated: false },
        stdout: '', stdoutCapture: { truncated: false, streamed: true, totalBytes } };
    }
    if (args.includes('framehash')) {
      const ss = args[args.indexOf('-ss') + 1];
      const startIndex = orderedPts.findIndex(pts => (pts / VIDEO_SCALE).toFixed(3) === ss);
      assert.ok(startIndex >= 0 && startIndex + 4 <= orderedPts.length, 'Unexpected seek timestamp ' + ss);
      const lines = ['#tb 0: 1/' + VIDEO_SCALE];
      for (let j = 0; j < 4; j++) {
        const pts = orderedPts[startIndex + j];
        lines.push(`0, ${pts}, ${pts}, ${VIDEO_DURATION}, 3110400, ${seekHash(pts)}`);
      }
      return { exitCode: 0, stderr: '', stderrCapture: { truncated: false },
        stdout: lines.join('\n') + '\n', stdoutCapture: { truncated: false } };
    }
    assert.fail('Unexpected injected child invocation: ' + args.join(' '));
  };

  const progressStages = new Set();
  const baseCollectOptions = {
    assessment, outputId, runtimeIdentity: REGULAR_WINDOWS_PAIR, sourceProbe, outputProbe,
    sourcePath: sourceFile, outputPath: restoredStage.file, stageDirectory: evidenceRoot,
    ffmpeg: 'injected-ffmpeg', ffprobe: 'injected-ffprobe', run: injectedRun,
    budget: qualified.budget, sourceEnvelope: ENVELOPE, verificationMethod: METHOD, maxConcurrentChildren: 1,
    onProgress: event => progressStages.add(event.stage),
  };
  const receipt = await collectRemuxEvidence(baseCollectOptions);
  assert.equal(receipt.status, 'completed', receipt.failure?.message);
  assert.equal(receipt.calls.length, 9);
  assert.equal(receipt.essenceEvidence.obsMp4Copy.videoPackets, videoCount);
  assert.equal(receipt.essenceEvidence.obsMp4Copy.audioPackets, audioCount);
  assert.equal(receipt.essenceEvidence.obsMp4Copy.outputSha256, sealedRestored.sha256);
  assert.equal(receipt.essenceEvidence.obsMp4Copy.frameWitness.frames, videoCount);
  assert.equal(receipt.essenceEvidence.obsMp4Copy.frameWitness.bytes, videoCount * 16);
  assert.ok(progressStages.has('obs-mp4-paged-packets'));
  assert.ok(progressStages.has('obs-mp4-paged-presentation'));

  const validated = ops.validate(plan, outputProbe, receipt, { outputFileSha256: sealedRestored.sha256 });
  assert.equal(validated.valid, true);
  assert.deepEqual(validated.errors, []);
  assert.deepEqual(validated.warnings.map(w => w.code), ['REMUX_OBS_MP4_SINGLETON_AUDIO_DEFAULT']);

  await requirePublication(witness, sealedRestored, receipt);
  await assert.rejects(requirePublication(witness, { ...sealedRestored, sha256: '0'.repeat(64) }, receipt),
    { code: 'REMUX_OBS_MP4_UNQUALIFIED' });

  // 6. Negative control A: 1 flipped coded video byte in mdat (chunk 2) must fail with /ordered coded packet changed/
  const restoredBytes = await fs.readFile(restoredStage.file);
  const tamperedMdatBytes = Buffer.from(restoredBytes);
  tamperedMdatBytes[mdatBodyOffset + gopSize * 7 + 6] ^= 0x01; // Flip payload byte of chunk-2 keyframe packet
  const tamperedMdatPath = path.join(tempRoot, 'tampered-mdat.mp4');
  await fs.writeFile(tamperedMdatPath, tamperedMdatBytes, { flag: 'wx' });
  const badMdatReceipt = await collectObsMp4({ ...baseCollectOptions, outputPath: tamperedMdatPath }, witness);
  assert.equal(badMdatReceipt.status, 'failed');
  assert.equal(badMdatReceipt.essenceEvidence, null);
  assert.equal(badMdatReceipt.calls.length, 0);
  assert.match(badMdatReceipt.failure.message, /ordered coded packet changed/);
  assert.throws(() => ops.validate(plan, outputProbe, badMdatReceipt));

  // 7. Negative control B: 1 flipped hvcC byte in moov must fail during native hvcC verification
  const tamperedHvccBytes = Buffer.from(restoredBytes);
  const moovStart = ftypBox.length + freeBox.length + mdatBox.length;
  const hvccTag = tamperedHvccBytes.indexOf(Buffer.from('hvcC', 'ascii'), moovStart);
  assert.ok(hvccTag > moovStart);
  tamperedHvccBytes[hvccTag + 4 + 1] ^= 0x01; // Flip 1 byte inside hvcC body (keeping outputProbe unchanged)
  const tamperedHvccPath = path.join(tempRoot, 'tampered-hvcc.mp4');
  await fs.writeFile(tamperedHvccPath, tamperedHvccBytes, { flag: 'wx' });
  const badHvccReceipt = await collectObsMp4({ ...baseCollectOptions, outputPath: tamperedHvccPath }, witness);
  assert.equal(badHvccReceipt.status, 'failed');
  assert.equal(badHvccReceipt.essenceEvidence, null);
  assert.equal(badHvccReceipt.calls.length, 0);
  assert.match(badHvccReceipt.failure.message, new RegExp(sha(videoConfig)));
  assert.throws(() => ops.validate(plan, outputProbe, badHvccReceipt));
});

test('>4 GiB and 12-hour OBS sources stay within safe integer bounds across budgetForSource and deriveRemuxAssessmentBudget', () => {
  const { createHash } = require('node:crypto');
  const { budgetForSource } = require('../src/remux-obs-long-preparation.cjs');
  const { METHOD, AUDIO_RATE, AAC_UNIT, AAC_PRIMING } = require('../src/remux-obs-mp4-clock.cjs');
  const { assessRemux } = require('../src/remux-contract.cjs');
  const { deriveRemuxAssessmentBudget } = require('../src/remux-operation.cjs');

  const sha = value => createHash('sha256').update(value).digest('hex');
  const videoHash = 'SHA256:' + sha('synthetic-hvcc');
  const audioHash = 'SHA256:' + sha('synthetic-aac');
  const sourceFingerprint = sha('synthetic-source-identity');
  const request = { operation: 'remux', target: 'mp4', range: null, fileId: 'budget-bounds',
    identityRevision: 1, draftRevision: 1, omissionRequestIds: [] };

  const makeProbe = (bytes, duration, includeVideoExtradataSize = true) => ({
    format: { format_name: 'matroska,webm', duration, size: String(bytes), nb_streams: 2, tags: {} },
    chapters: [], programs: [], stream_groups: [],
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p', field_order: 'progressive',
        width: 1920, height: 1080, coded_width: 1920, coded_height: 1088, time_base: '1/1000', start_pts: 0,
        avg_frame_rate: '60/1', r_frame_rate: '60/1', color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709',
        color_primaries: 'bt709', chroma_location: 'left', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9',
        ...(includeVideoExtradataSize ? { extradata_size: 23 } : {}),
        disposition: { default: 1 }, extradata_hash: videoHash },
      { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp',
        sample_rate: String(AUDIO_RATE), channels: 2, channel_layout: 'stereo', time_base: '1/1000',
        start_pts: 0, initial_padding: AAC_PRIMING, seek_preroll: AAC_UNIT, extradata_size: 2,
        disposition: { default: 0 }, extradata_hash: audioHash },
    ],
  });

  const cases = [
    { label: '>4 GiB within 30 min', bytes: 4 * 1024 ** 3 + 1, duration: '1500.000000', withSize: true },
    { label: '>4 GiB past 30 min', bytes: 5 * 1024 ** 3, duration: '1800.084000', withSize: true },
    { label: '12-hour nominal', bytes: 3_366_113_023, duration: '43498.267000', withSize: true },
    { label: '12-hour >4 GiB with extradata_size', bytes: 16 * 1024 ** 3 + 7, duration: '43498.267000', withSize: true },
    { label: '12-hour >4 GiB worst-case 8 MiB header fallback', bytes: 16 * 1024 ** 3 + 7, duration: '43498.267000', withSize: false },
  ];

  const assertAllSafePositive = (obj, label) => {
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'number') {
        assert.ok(Number.isSafeInteger(value) && value > 0, `${label}.${key} must be a positive safe integer, got ${value}`);
      }
    }
  };

  for (const row of cases) {
    const probe = makeProbe(row.bytes, row.duration, row.withSize);
    const prepBudget = budgetForSource({ size: String(row.bytes) }, probe);
    assert.ok(prepBudget, `${row.label}: expected paged preparation budget`);
    assertAllSafePositive(prepBudget, `${row.label}.prepBudget`);
    assert.equal(prepBudget.maxSourceBytes, row.bytes);
    assert.ok(Number.isSafeInteger(prepBudget.maxRecords * 256 + 8_388_608));
    assert.ok(Number.isSafeInteger(prepBudget.maxRecords * 6 + 32_768));
    assert.ok(Number.isSafeInteger(prepBudget.maxRecords * 8_333_333));
    assert.ok(Number.isSafeInteger(prepBudget.maxDurationMs * 1_500_000));

    const assessment = assessRemux({ request, probe, sourceFingerprint });
    const derived = deriveRemuxAssessmentBudget(assessment, String(row.bytes), METHOD);
    assertAllSafePositive(derived.budget, `${row.label}.budget`);
    assertAllSafePositive(derived.resources, `${row.label}.resources`);
    assert.ok(Number.isSafeInteger(derived.executionBudgetMs) && derived.executionBudgetMs > 0);
    assert.equal(derived.budget.maxSourceBytes, row.bytes);
    assert.ok(derived.budget.maxOutputBytes >= row.bytes + 20);
    assert.ok(derived.budget.maxRecords >= prepBudget.maxRecords);
    assert.ok(derived.budget.maxPcmBytes >= Math.ceil(Number(row.duration) * AUDIO_RATE) * 8);
    assert.ok(derived.resources.outputReserveBytes > derived.budget.maxOutputBytes);
  }

  // Overflow refusal checks confirm neither budget path silently rounds past MAX_SAFE_INTEGER.
  const twelveHourProbe = makeProbe(3_366_113_023, '43498.267000', true);
  const twelveHourAssessment = assessRemux({ request, probe: twelveHourProbe, sourceFingerprint });
  assert.throws(
    () => deriveRemuxAssessmentBudget(twelveHourAssessment, String(BigInt(Number.MAX_SAFE_INTEGER) + 1n), METHOD),
    { code: 'REMUX_PROPORTIONAL_BUDGET' },
  );
  assert.equal(budgetForSource({ size: String(Number.MAX_SAFE_INTEGER) }, makeProbe(Number.MAX_SAFE_INTEGER, '43498.267000')), null);
  assert.equal(budgetForSource({ size: '1024' }, makeProbe(1024, '6005000.000000')), null);
});


test('physical ordering preserves both tracks, refuses overlap and closes both cursors on failure', async () => {
  const run = async (video,audio,stop) => {
    const seen = [], closed = [], controller = new AbortController();
    async function* cursor(kind, offsets) {
      try {
        for (const start of offsets) yield {kind,output:{start,end:start+3}};
      } finally { closed.push(kind); }
    }
    try {
      await compareInterleaved([cursor('video',video),cursor('audio',audio)], async packet=>{
        seen.push(packet.kind[0]+packet.output.start);
        if(stop && seen.length===2) controller.abort(new Error('Stop both'));
      }, controller.signal);
    } finally { assert.deepEqual(closed.sort(),['audio','video']); }
    return seen;
  };
  assert.deepEqual(await run([8,12,21],[1,5,15,18]),['a1','a5','v8','v12','a15','a18','v21']);
  await assert.rejects(run([41,47],[40,50]),/extents overlap/);
  await assert.rejects(run([1,7],[4,10],true),/Stop both/);
});

test('held comparison checks copied bytes across page edges and noncontiguous source positions', async t => {
  const storage = await fs.mkdtemp(path.join(await fs.realpath(tmpdir()),'obs-pages-'));
  const paths = ['source.bin','stage.bin'].map(n=>path.join(storage,n));
  t.after(async()=>{
    for (const name of paths) await fs.unlink(name);
    await fs.rmdir(storage);
  });
  const page = 128 * 1024;
  const hevcConfig = Buffer.alloc(22);
  hevcConfig[21] = 3;
  const frame = Buffer.from([0,0,0,3,38,1,9]);
  const sound = Buffer.alloc(page+13,70);
  const bytes = [Buffer.alloc(page*4+1), Buffer.alloc(page*11+1)];
  const positions = [[7,page-2],[page*2-43,page*9]];
  for(const i of [0,1]) {
    frame.copy(bytes[i], positions[0][i]);
    sound.copy(bytes[i], positions[1][i]);
    await fs.writeFile(paths[i],bytes[i],{flag:'wx'});
  }
  const identify = async file => {
    const s = await fs.stat(file,{bigint:true});
    const keys=['dev','ino','birthtimeNs','ctimeNs','mtimeNs','size'];
    return {canonicalPath:file,...Object.fromEntries(keys.map(k=>[k,String(s[k])]))};
  };
  const run = async (key=true, stop=false) => {
    const controller = new AbortController();
    return compareHeldPayloads({source:await identify(paths[0]),output:await identify(paths[1]),hevcConfig,signal:controller.signal,
      async compare(fn){
        for(const [i,[a,b]] of positions.entries()) {
          const n=i?sound.length:frame.length;
          await fn({source:{start:a,end:a+n},output:{start:b,end:b+n,declaredKey:key,dependency:null},kind:i?'audio':'video'});
          if(stop)controller.abort(new Error('Cancel ready page'));
        }
      }});
  };
  const digest = b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const proof = await run();
  assert.equal(proof.audioPacketSha256,digest(sound));
  assert.equal(proof.videoPacketSha256,digest(frame));
  await assert.rejects(run(false),/sync sample declaration/);
  await assert.rejects(run(true,true),/Cancel ready page/);
  const handle=await fs.open(paths[1],'r+');
  try { await handle.write(Buffer.from([1]),0,1,positions[1][1]+sound.length-1); }
  finally { await handle.close(); }
  await assert.rejects(run(),/ordered coded packet changed/);
});
