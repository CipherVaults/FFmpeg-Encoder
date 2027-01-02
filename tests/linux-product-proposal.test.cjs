'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
test('internal qualification binds exact accepted evidence while native/release acceptance stays pending', () => {
 const q=require('../linux-blue/product-linux-qualification.cjs').loadQualification();
 assert.equal(q.scope,'internal-opt-in-four-family-candidate');assert.equal(q.nativeProof,null);assert.equal(q.productIntegrationReview,null);
 assert.equal(q.internalCandidateDecision.distributionReady,false);assert(q.supportingEvidence.precisionAudit.bytes>0);assert.match(q.supportingEvidence.precisionAudit.sha256,/^[a-f0-9]{64}$/);
});
test('compact calibration record carries measured values, not runtime approval flags', () => {
  const r = require('../linux-blue/product-linux-qualification.json');
  assert.equal(r.rawCalibration.sizeBytes,78526);
  assert.equal(r.family.qualification.tolerances.sampleCount,0);
  assert.equal(r.nativeProof,null); assert.equal(r.productIntegrationReview,null);
  assert.equal(Object.hasOwn(r, 'approved'),false);
});
test('product factory uses relative runtime root and no raw report path', () => {
 const s = fs.readFileSync(path.join(root,'linux-blue/product-linux-shell.cjs'),'utf8');
 assert.ok(s.includes("path.join(runtimeRoot, 'ffmpeg')"));
 assert.ok(!s.includes('REPORT')); assert.ok(!s.includes('artifacts'));
});
test('main opt-in is Linux only and uses app-data state by default', () => {
 const s=fs.readFileSync(path.join(root,'main.js'),'utf8');
 assert.ok(s.includes("process.platform === 'linux' && app.commandLine.hasSwitch('linux-product-candidate')"));
 assert.ok(s.includes("path.join(app.getPath('appData'), 'FFmpegEncoder-Linux-Candidate')"));
 assert.match(s,/else \{\n    \/\/ Only the reviewed regular Windows engine/);
});

const vm = require('node:vm'), os = require('node:os'), {createRequire}=require('node:module');
function injected(file, substitutions={}, dirname=path.dirname(file), hostProcess=process) {
 const m={exports:{}}, original=createRequire(file);
 vm.runInThisContext('(function(require,module,exports,__dirname,process){'+fs.readFileSync(file,'utf8')+'\n})')(
  n=>Object.hasOwn(substitutions,n)?substitutions[n]:original(n),m,m.exports,dirname,hostProcess);
 return m.exports;
}
const qualificationFile=path.join(root,'linux-blue/product-linux-qualification.cjs');
// These fixtures inject every runtime invocation; use the same inspected Linux semantics on either test host.
const linuxInjected=(file,overrides)=>injected(file,{'node:path':path.posix,...overrides},path.dirname(file),
  {platform:'linux',arch:'x64',env:{}});
test('bounded compact record is recursively immutable and has a real source closure',()=>{
 const q=require(qualificationFile),v=q.readCompactQualification();assert(Object.isFrozen(v.family.qualification.tolerances));
 assert(q.verifyProductSources().files>100);assert.equal(q.verifyProductSources().usableForEncoding,false);
});
test('ordinary compact reader refuses oversized, modified, linked and nonregular files before approval',t=>{
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'product-record-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const dest=path.join(temp,'product-linux-qualification.json'),bytes=fs.readFileSync(path.join(root,'linux-blue/product-linux-qualification.json'));
 const q=injected(qualificationFile,{},temp);
 fs.writeFileSync(dest,bytes);assert.equal(q.readCompactQualification().nativeProof,null);
 fs.writeFileSync(dest,Buffer.alloc(16385));assert.throws(()=>q.readCompactQualification(),{code:'LINUX_PRODUCT_QUALIFICATION_CHANGED'});
 fs.writeFileSync(dest,Buffer.from(bytes.toString().replace('internal-opt-in-four-family-candidate','changed')));assert.throws(()=>q.readCompactQualification());
 fs.unlinkSync(dest);fs.symlinkSync(path.join(root,'linux-blue/product-linux-qualification.json'),dest);assert.throws(()=>q.readCompactQualification());
 fs.unlinkSync(dest);fs.mkdirSync(dest);assert.throws(()=>q.readCompactQualification());
});
test('changed product source is refused instead of an unchecked provenance flag',t=>{
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'product-source-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 fs.mkdirSync(path.join(temp,'linux-blue'));fs.writeFileSync(path.join(temp,'main.js'),'changed');
 const q=injected(qualificationFile,{},path.join(temp,'linux-blue'));
 assert.throws(()=>q.verifyProductSources(),{code:'LINUX_PRODUCT_SOURCE_CHANGED'});
});
function shellFixture({fail=false}={}) {
 const events=[],runtime={close:async()=>events.push('runtime-close')};
 const service={getCapabilities:async()=>({profiles:[{id:'h265-cpu',quality:{}},{id:'nvenc'}],recipes:['x'],vendorProfiles:['x']}),getPreferences:async()=>({}),closeOperationResources:async()=>runtime.close()};
 const shell=linuxInjected(path.join(root,'linux-blue/product-linux-shell.cjs'),{
  './product-linux-qualification.cjs':{loadQualification:()=>{events.push('qualification');return {}; }},
  './candidate-calibration-runtime.cjs':{openCandidateCalibrationRuntime:async()=>{events.push('runtime-open');return runtime;}},
  './product-linux-service.cjs':{createLinuxProductService:async o=>{assert.equal(o.verifiedRuntime,runtime);events.push('service');if(fail)throw new Error('service failed');return service;}}
 });return {shell,events,service};
}
test('injected positive shell composes only one CPU profile and drains owned runtime',async()=>{
 const f=shellFixture(),s=await f.shell.createLinuxProductShell({stateDir:'/inert-state',runtimeRoot:'/inert-runtime'});
 assert.deepEqual(f.events,['qualification','runtime-open','service']);
 const c=await s.getCapabilities();assert.deepEqual(c.profiles.map(x=>x.id),['h265-cpu']);assert.deepEqual(c.recipes,[]);assert.equal(c.profiles[0].quality.min,25);
 assert.equal(s.linuxRemuxStatus.available,false);await s.closeOperationResources();assert.equal(f.events.at(-1),'runtime-close');
});
test('injected shell construction failure closes runtime; fake OutputAccess refuses',async()=>{
 const f=shellFixture({fail:true});await assert.rejects(f.shell.createLinuxProductShell({stateDir:'/inert-state',runtimeRoot:'/inert-runtime'}),/service failed/);assert.equal(f.events.at(-1),'runtime-close');
 await assert.rejects(f.shell.createLinuxProductShell({stateDir:'/inert-state',runtimeRoot:'/inert-runtime',outputAccess:{openPath(){}}}),{code:'CANDIDATE_WORKBENCH_OPTIONS'});
});
function serviceFixture({badHandle=false,badDependencies=false,realSelector=false,activation=true}={}){
 const events=[],file=path.join(root,'linux-blue/product-linux-service.cjs'),source=fs.readFileSync(file,'utf8');
 const dependencies=JSON.parse(source.match(/const DEPENDENCIES = (\[[\s\S]*?\n\]);/)[1]);
 const candidate={runtimeIdentity:'dfbae18ef79bdec94db9cb75260816cd5cddade19f411ca3ff985d37f1d48d13',dependencies:badDependencies?[]:dependencies,pins:{ffmpeg:{path:'/inert/ffmpeg'},ffprobe:{path:'/inert/ffprobe'}},requireCurrent:async()=>events.push('current'),createRunner:()=>()=>{throw Error('must not execute');},close:async()=>events.push('candidate-close')};
 class Base {constructor(o){this.options=o;this.state={items:[]};this.plan={entries:new Map()};} snapshot(){return {items:this.state.items};}closeAdmission(){events.push('admission-close');this.admissionClosed=true;}emitState(){}async cancelCurrent(){events.push('cancel-drain');}async closeOperationResources(){events.push('service-close');}}
 const api=linuxInjected(file,{
  './candidate-calibration-runtime.cjs':{requireCandidateCalibrationRuntime:h=>{if(badHandle||h!==candidate)throw Error('private handle');return candidate;}},
  './product-linux-qualification.cjs':{verifyProductSources:()=>events.push('sources'),loadQualification:()=>{events.push('qualification');const q=structuredClone(require('../linux-blue/product-linux-qualification.json'));q.runtimeSuccessor.measuredActivation=activation;return q;}},
  './workbench-trim-candidate.cjs':{CandidateTrimService:Base},
  './workbench-long-range-service.cjs':{clockGuardedRunner:x=>x,ClockQualifiedFamilySelector:realSelector ? require('../linux-blue/workbench-long-range-service.cjs').ClockQualifiedFamilySelector : class {constructor(o){this.options=o;}}},
  '../src/operation-runtime.cjs':{OperationRuntimeObserver:class {async close(){events.push('observer-close');}}}
 });return {api,candidate,events};
}
test('injected positive service verifies source twice, restricts admission, cancels then drains',async()=>{
 const f=serviceFixture(),s=await f.api.createLinuxProductService({verifiedRuntime:f.candidate,stateDir:'/inert'});
 assert.equal(f.events.filter(x=>x==='sources').length,2);assert.equal(s.options.inspectionWorkers,1);
 s.state.items=[{id:'unsupported',status:'ready'}];assert.equal(s.snapshot().items[0].status,'unsupported');
 await s.cancelCurrent();assert.deepEqual(f.events.slice(-2),['admission-close','cancel-drain']);
 await s.closeOperationResources();assert.deepEqual(f.events.slice(-2),['service-close','candidate-close']);
});
test('private handle and dependency mismatch cannot compose a product service',async()=>{
 let f=serviceFixture({badHandle:true});await assert.rejects(f.api.createLinuxProductService({verifiedRuntime:{},stateDir:'/inert'}),/private handle/);
 f=serviceFixture({badDependencies:true});await assert.rejects(f.api.createLinuxProductService({verifiedRuntime:f.candidate,stateDir:'/inert'}),{code:'LINUX_PRODUCT_SCOPE'});assert.equal(f.events.at(-1),'candidate-close');
});
test('Windows construction binds the reviewed regular engine entry point',()=>{
 const current=fs.readFileSync(path.join(root,'main.js'),'utf8');
 const begin=current.indexOf('  // Only the reviewed regular Windows engine'),end=current.indexOf('  await service.initializeDiagnostics();');
 assert(begin>=0&&end>begin);
 const branch=current.slice(begin,end).replace(/\n  }\s*$/,'').trim();
 // The verified pair must precede composition. The shell keeps all desktop
 // actions. Each operation opts in to earlier-source checks only on Windows.
 const composition=fs.readFileSync(path.join(root,'src/windows-workspace.cjs'),'utf8');
 const digest=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
 assert(branch.includes('await verifyRegularWindowsRuntime('));
 assert(branch.indexOf('createWindowsWorkspace(')>branch.indexOf('await verifyRegularWindowsRuntime('));
 assert.doesNotMatch(composition,/require\(['"]electron['"]\)|shell\.|BrowserWindow/);
 const optIn=",\n    backgroundEncode: process.platform === 'win32'";
 assert.equal(composition.split(optIn).length,2);
 assert.equal(digest(branch),'25eb725195182367058e8bba67747ae7f8bb8e1ad7a5a3a3930e48d7bab8938e');
 const remuxOptIn="\n    backgroundRemux: process.platform === 'win32',";
 assert.equal(composition.split(remuxOptIn).length,2);
 assert(composition.indexOf(remuxOptIn)>composition.indexOf('const remux = new EncoderService('));
 assert.equal(digest(composition),'482d911615b53e724c1963b7d94ed71261adbfe851c6d29c2132168738ab2afc');
 const beforeRemux=composition.replace(remuxOptIn,'');
 assert.equal(digest(beforeRemux),'eecb54c67305b337981092473009b6cd38c615377f33e5d194457bef8d667a2e');
 assert.equal(digest(beforeRemux.replace(optIn,'')),'520d8ce64ae028cfea161c4d8fd84c3952a5d2113fd51b7fbab8064188366c98');
 assert(current.includes('let nativeFilesFailure = null;'));
});

test('five candidate families keep separate exact qualifiers without changing the range record', async()=>{
 const f=serviceFixture(),s=await f.api.createLinuxProductService({verifiedRuntime:f.candidate,stateDir:'/inert'});
 const families=s.options.operationQualifications.options.families;
 assert.equal(families.length,5);assert.equal(families[4].id,'short-sdr-range-v1');
 assert.equal(families[0].id,'cfr-sdr-range-resize1440-flac-v1');
 assert.equal(families[1].id,'cfr-sdr-full-resize-copy-v1');
 assert.equal(families[2].id,'cfr-sdr-range-resize-flac-v1');
 assert.equal(families[2].resourcePolicy,'cfr1080p30-to720p-flac-resources-v1');
 assert.equal(families[1].qualification.containerDuration,'matroska-copy-end-plus-codec-delay');
 assert.equal(families[1].qualification.tolerances.sampleCount,0);
 assert.deepEqual(families[0].settings,families[1].settings);
 assert.equal(s.snapshot().developerProduct.enabled,true);
 assert.match(s.snapshot().developerProduct.notice,/has not undergone native publication testing/);
 await s.closeOperationResources();
});
test('compact Full-copy record rejects widened geometry, settings, clocks and false native approval',t=>{
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'full-copy-record-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const dest=path.join(temp,'product-linux-qualification.json'); const q=injected(qualificationFile,{},temp);
 const base=JSON.parse(fs.readFileSync(path.join(root,'linux-blue/product-linux-qualification.json'),'utf8'));
 for(const change of [v=>v.fullCopy.family.geometry.sourceWidth=2560,v=>v.fullCopy.family.settings.quality=24,
  v=>v.fullCopy.family.qualification.tolerances.sampleCount=1024,v=>v.fullCopy.nativeProof={passed:true},
  v=>v.fullCopy.family.timingQualification.audioTimelineUs=22000,v=>v.fullCopy.family.resourcePolicy='anything']){
  const value=structuredClone(base);change(value);fs.writeFileSync(dest,JSON.stringify(value,null,2)+'\n');
  assert.throws(()=>q.readCompactQualification(),{code:'LINUX_PRODUCT_QUALIFICATION_CHANGED'});
 }
});
test('new product metadata is presentation only and uses existing explicit per-file controls',()=>{
 const s=fs.readFileSync(path.join(root,'ui/renderer.js'),'utf8');
 assert(s.includes('next.developerProduct?.enabled ? next.developerProduct'));
 const service=fs.readFileSync(path.join(root,'linux-blue/product-linux-service.cjs'),'utf8');
 assert(service.includes("need(token !== null, 'Choose an explicitly qualified product family; compatibility fallback is unavailable.');"));
 assert(!service.includes('createCandidateFullCopyService'));assert(!service.includes('bkus3x'));
});

function productProbe(seconds = 150, tick = 15360) {
  return { streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', profile: 'High', width: 1920, height: 1080,
    pix_fmt: 'yuv420p', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9', field_order: 'progressive', avg_frame_rate: '30/1', r_frame_rate: '30/1',
    color_transfer: 'bt709', color_primaries: 'bt709', color_space: 'bt709', color_range: 'tv', chroma_location: 'left', time_base: `1/${tick}`,
    start_pts: 0, start_time: '0', duration_ts: seconds * tick, duration: String(seconds), disposition: { default: 1 }, side_data_list: [{ side_data_type: 'Display Matrix', rotation: 0, displaymatrix: '00000000: 65536 0 0\n00000001: 0 65536 0\n00000002: 0 0 1073741824' }] },
  { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp', sample_rate: '48000', channels: 2, channel_layout: 'stereo',
    time_base: '1/48000', start_pts: 0, start_time: '0', duration_ts: seconds * 48000, duration: String(seconds), disposition: { default: 1 } }],
  format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: String(seconds), start_time: '0', size: '100000000',
    nb_streams: 2, nb_programs: 0, nb_stream_groups: 0, tags: { major_brand: 'qt  ' } }, programs: [], stream_groups: [], chapters: [] };
}

test('real combined selector admits only the four explicit families, with no cross-family fallback',async()=>{
 const f=serviceFixture({realSelector:true}),s=await f.api.createLinuxProductService({verifiedRuntime:f.candidate,stateDir:'/inert'});
 const selector=s.options.operationQualifications;
 const {buildEncodeOperation,fingerprintEncodeSource}=require('../src/encode-operation.cjs');
 const {resolveFileRequest}=require('../src/operation-contract.cjs');
 const {classifyColor}=require('../src/media.cjs');
 const settings={profileId:'h265-cpu',preset:'slow',quality:25};
 function bindings({range=null,audioPolicy='copy',width=1920,resolution='720',quality=25,pcm=false,mutateSource=()=>{}}={}){
  const source=productProbe(11); source.streams[0].width=width;source.streams[0].height=width===3840?2160:width===2560?1440:1080;
  if(width===2560||width===3840||pcm){source.streams[1].codec_name='pcm_s16le';source.streams[1].sample_fmt='s16';delete source.streams[1].profile;}
  mutateSource(source);
  const identity={canonicalPath:'/synthetic-product/input.mov',dev:'1',ino:'2',size:source.format.size,mtimeNs:'1000',ctimeNs:'1001',birthtimeNs:'900',sparseDigest:`sha256-sparse-v1:${'b'.repeat(64)}`};
  const config={...settings,quality};
  const request=resolveFileRequest({fileId:'synthetic',identityRevision:1,draftRevision:1,operation:'encode',overrides:{range,resolution,audioPolicy}});
  const plan=buildEncodeOperation({input:identity.canonicalPath,output:'/synthetic-product/output.mkv',settings:config,inspection:{probe:source,color:classifyColor(source),duration:11},request,runtimeIdentity:f.candidate.runtimeIdentity});
  return {plan,settings:config,sourceIdentity:identity,sourceProbeFingerprint:fingerprintEncodeSource(source),runtimeIdentity:f.candidate.runtimeIdentity,environment:null,budget:null,executionBudgetMs:120000};
 }
 for(const args of [...['1440','1080','720'].map(resolution=>({width:3840,resolution,audioPolicy:'precision-flac'})),{},{pcm:true,range:{startUs:413000,endUs:8621000},audioPolicy:'precision-flac'},{width:2560,range:{startUs:413000,endUs:8621000},audioPolicy:'precision-flac'}]){
  const b=bindings(args),token=selector.select(b);assert(token);assert(selector.requireCurrent(token,b).controlsRequired);
 }
 for(const args of [{width:3840,audioPolicy:'copy'},{width:3840,audioPolicy:'precision-flac',range:{startUs:0,endUs:1000000}},{width:3840,audioPolicy:'precision-flac',resolution:'source'},{width:4096,audioPolicy:'precision-flac'},{width:2560},{range:{startUs:413000,endUs:8621000}},{audioPolicy:'precision-flac'},{range:{startUs:413000,endUs:8621000},audioPolicy:'precision-flac'},{pcm:true,range:{startUs:413000,endUs:8621000}},{resolution:'source'},{quality:24}])assert.throws(()=>selector.select(bindings(args)));
 for(const mutateSource of [p=>p.streams[0].avg_frame_rate='30000/1001',p=>p.streams[0].color_transfer='smpte2084',p=>p.streams[1].channels=1,p=>p.streams[1].sample_rate='44100',p=>p.streams[0].profile='Main']){
  assert.throws(()=>selector.select(bindings({pcm:true,range:{startUs:413000,endUs:8621000},audioPolicy:'precision-flac',mutateSource})));
 }
 await s.closeOperationResources();
});
test('altered Full-copy producer fails the same bounded source-closure gate',t=>{
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'fullcopy-source-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const pins=JSON.parse(fs.readFileSync(qualificationFile,'utf8').match(/const SOURCE_PINS = (\{[\s\S]*?\n\});/)[1]);
 for(const name of Object.keys(pins)){const to=path.join(temp,name);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(root,name),to);}
 const q=injected(qualificationFile,{},path.join(temp,'linux-blue'));assert(q.verifyProductSources().files>100);
 const victim=path.join(temp,'linux-blue/candidate-full-copy-calibration.cjs');
 const bytes=fs.readFileSync(victim);bytes[0]^=1;fs.writeFileSync(victim,bytes);
 assert.throws(()=>q.verifyProductSources(),{code:'LINUX_PRODUCT_SOURCE_CHANGED'});
});

test('1080 range compact record preserves original clocks and refuses mutated scope',t=>{
 const q=require('../linux-blue/product-linux-qualification.cjs').loadQualification();
 assert.equal(q.range1080.rawCalibration.sha256,'a2f7a2d143f7b7f1063550da7443a7c96177a8894f2809ad0f8787f9847320fc');
 assert.equal(q.range1080.rawCalibration.sizeBytes,75744);assert.equal(q.range1080.nativeProof,null);
 assert.deepEqual(q.range1080.family.qualification.tolerances,q.family.qualification.tolerances);
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'range1080-record-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const loader=injected(qualificationFile,{},temp);
 for(const mutate of [x=>x.range1080.nativeProof={passed:true},x=>x.range1080.family.geometry.sourceWidth=2560,x=>x.range1080.family.qualification.tolerances.sampleCount=1,x=>x.range1080.family.timingQualification.aac={}]){
 const v=structuredClone(q);mutate(v);fs.writeFileSync(path.join(temp,'product-linux-qualification.json'),JSON.stringify(v,null,2)+'\n');assert.throws(()=>loader.readCompactQualification(),{code:'LINUX_PRODUCT_QUALIFICATION_CHANGED'});
 }
});

test('historical 97 pins remain intact with explicitly reviewed current source deltas',()=>{
 const crypto=require('node:crypto');
 const source=fs.readFileSync(path.join(root,'linux-blue/candidate-resize-service.cjs'),'utf8');
 const original=JSON.parse(source.match(/const PRODUCERS = Object.freeze\((\{[\s\S]*?\n\})\);/)[1]);
 const pins=JSON.parse(fs.readFileSync(qualificationFile,'utf8').match(/const SOURCE_PINS = (\{[\s\S]*?\n\});/)[1]);
 assert.equal(Object.keys(original).length,97);
 const {SERVICE_SUCCESSOR: successor, AAC_SERVICE_SUCCESSOR: aac}=require(qualificationFile);
 assert.equal(successor.nativeProof,null);
 assert.deepEqual(aac.priorCurrentSource,successor.currentEncoderService);
 assert.equal(aac.nativeProof,null);
 // Preserve the AAC-era tuple (396ee0a). The reviewed Jobs commit 3fe20d4
 // (encoder-service SHA-256 prefix c89a3288) and H.265 commit 6d00b6b changed
 // these source bytes without updating or requalifying the historical evidence.
 assert.deepEqual(aac.currentSource,{bytes:164039,sha256:'b5327f15fd378d11475239cc8c00a6875f04b4d01efbc94b28ae7827fa3788b2'});
 // Regular 115's H265-era 164340-byte/e11071880c11efd21f20e6f8175817db67bc09a505f201bce31d0709a3b8ea33 product is historical; the later shared stage handoff does not requalify its native receipt.
 // Checkpoint 118: 165421 bytes, 8180faf446c800832a2258b39f20e04e8cf816341f08a1bc303eb6dc65e8c7f7. A diagnostic-only discovery path is not a new native receipt.
 // At 122 the diagnostic-only MP3 encoder-service source was {bytes:166659,sha256:'28730ffa6adc0f7026380ccab681e6e1abc893bab76fb30726fa40ba4a26817a'}.
 // Moving Linux readiness binding earlier does not requalify either historical native witness.
 // 123 issued Ready before its inspection journal awaited: {bytes:167146,sha256:'742e8f411148557ef924fde0ba38a4a504c3b8046fbfda9091a976400a7eb4ae'}.
 // Deferring one host's Ready through that await is a source-only change.
 // Checkpoint 137 retained the 168722-byte d7e0218e shared service. The
 // reviewed Linux Remux diagnostic handles actual Cancel during receipt
 // settlement; this current identity does not requalify historical evidence.
 // Current per-file Remux journal settlement does not requalify the old source.
 // Windows integration changes current shared bytes without replacing the old Linux proof.
 const regularWindowsSourceDeltas={
   'src/encode-preservation-catalog.cjs': ['1bce9f0b0c9a79a18e6d1c89fb181200ee366603dfe28097f1ace3d809bbf17f',11531,'09ed9935ad46d4dcab9de5d86176b3f02cdd35b7c51680e4e925fd6f84e036a7'],
   'src/encode-preservation-workspace.cjs': ['30031b818ca362ea71c79a4cab6b6038e3b29ecaa5bc8efef00ce5fa5017bda9',7556,'9559d7748d80e005169f451bddd5536a5102945cc43e99db9f7dc3e3b4ccf22a'],
   'src/encode-preservation.cjs': ['7de7fde7f20544f6b8480ca14b275865694163d3ed5608891c91c2be7aaabab4',17816,'d084a290ce4e1605fa1628731d756599e3a8736ec6f776e99b0a1d7b7992324f'],
   'src/remux-native-reader.cjs': ['b9df0fcb3638d9ff251c70f57d94b040598d465d5b7731c28638b45a8fe436d1',9274,'cc8fcbc03c2cb862d2cf4da765a27fcaeba276ba041ad19b35fdbbaf91ec4767'],
   'src/operation-telemetry.cjs': ['ef1f30ac5d311224cb8b0e79f60f55f55c69c0610d920d17e5f9c7e191a55814',18261,'40d74011b1e9cc0433c17a6af53c7e9e5f7a7f4a54e4f18f597631bfde9fac02'],
   'src/operation-storage.cjs': ['fb9bcf00b2bf1fac3fe70f5421355a1aea0a2ded5358a38f41f7fd28fe7b1226',29159,'559710d2ac546e0783b9019a6c4bd4807047a33cce28986008862e33aa210511'],
   'src/capabilities.cjs': ['88b697955e5f938c98455faf0f2b98e51b98295cf0237da7dab9ecd360f31aca',13289,'d7784aeae2535d49a8619ded8aee8ccbcfd3fd41662493952018c9d91e7c0be0'],
   'src/container-clock.cjs': ['b823f1e41c4cca19a0b06d82dadf1941f4e0a0326b6d16bd910691c702763857',14888,'0d573c1aa622a8838adba224026cc1119120963924e5abdbc62595cb2f9d95e7'],
   'src/operation-evidence.cjs': ['5ec5452881d01789f7f181e4540cfcca268371f13f6abdd7f59fa9ad57e8b8d4',69437,'9916a4d88a39f28390b21cdab8854e9e4d96c003065c186d848439cc97515c7b'],
   'src/operation-resource-budget.cjs': ['9a328f902ee4203465083da4afd477ad86d045654104fe33409cb571cd02d3f6',9983,'c51380a23ca77ff139d86dcf77457ee18c2c23618b28a2d47851ace9174aee82'],
   'src/operation-family.cjs': ['3e27335e4228969d670545b0fb6aeb77a6fd9303529c248ae7560d0c9e4fade3',82044,'15dddaf33a30a4f24b6200682a57c8fae1a48792dc5216e636ecf12d2e1a9c3a'],
   'src/candidate-runtime.cjs': ['9566a7691feab7cb65f5c739a723f99c48833064aea2edfe8cf410cc5dc0d712',11835,'92b8b5169302bfe0225ea5d5ca4802cec62c239b367605ce6f400f19eb0b50a9'],
   'src/encode-operation.cjs': ['aae37c5479897a13f9ee66b1ea1a8a9a6a46d2c57f76d36bdebdedf21569a5de',79017,'e85e1bfcadc891182e9a8145df847b46acb4790737cb1b92c2c59a7ad375d07c'],
   'src/inspection-cache.cjs': ['a8df2a0b65a4c4117e1efb903710ff159335424d4f3645adb53b99b278e55de1',14110,'b95d74134e14e08343ddfbe901e3e13bb8ebeb6d02189da9454d51a9490bb17f'],
   'src/encoder-service.cjs': ['5f1d0ed985bb82166f52b8498f69e72e30e018973f7c1ee361f745a26e643dc7',196228,'fd099a73a11f7a8b25707dd96fecf5575f411fb9d1f3cc4fc1172228eeb4bf68'],
   'src/inspection.cjs': ['948559c31919629326f02ebabe30a3a6918677c91cf9bba338bf382b3401c491',35855,'c21b94fb7a27b0617c67c00c39f64283d1dd1e9d0fc857e6c0a3768bf3d97ca6'],
   'src/media.cjs': ['79f040a7e136b2b06235090675360996e12d7ff815ea776eb800fd479ce9a7e7',25990,'302f405f817109afb1865925767564ab363d10fd4de701764b57cb0a5499bb07'],
   'src/operation-controls.cjs': ['bd0977641d5fe62b182a70e58d9f89a69f4af4564daeea0c616dcb066238f59f',18317,'5ea6cf0706c415e4977878d5d6048fa062b07c851ab428081d77994f302bb19f'],
   'src/operation-runtime.cjs': ['95285842847006e2fbcad43d46bbca7bc3823c3378fdc33a755ee82398681b79',26818,'c36afde86f4a1ff4c685d2e951e1498e783081a547c41b019d49b4af1333008c'],
   'src/process-runner.cjs': ['257ae0ce717d086635a133535df9a73afd2609b83ad231ea8ed0798b3596395c',18389,'8c2395eb2e2d7d32d8c11e756e3762d3ce04c926185b4b66d6b89df2f587af1f'],
   'src/remux-catalog.cjs': ['ba299093370dd87e7e154cbeba22cd9f9fe8bc5246eb64266dff193ad21093ec',12947,'ea13e23d5d180b928e516e6f8c602acad6e8aa22ea376d38da2219d49f02f0eb'],
   'src/remux-contract.cjs': ['f420e73a9a95b310459c4dd7adb5b4e5657ea819d1b6f61a405ef72531c284da',43703,'353e175dfee7c864b9bb131fb3186bed7a18d6ba2274a6acde95ae697e252581'],
   'src/remux-transport.cjs': ['cd99370b3971d80cc917fa63c374005b3a895d25775b5084a91f9c6740b27c5e',29746,'135e7fb9e46fa2825fa61105fa628c495545d374afd72f2b328167fc7bcf0c78'],
   'src/remux-edit-lists.cjs': ['2c43bcd88ee7772470abddc232d428751e37b95a072e4f989189a5a4178a99de',31574,'8c8026b9220ed11bf040d87ed2ef9f43d918b0b3ad3ae8e08540c1923907e19b'],
   'src/remux-ebml-reader.cjs': ['693f3f6fc8a1e22630691ccdbc99c5b82aaa5fbef0070f38215a1846a4005bd3',12806,'3d75bb67e8e7f12942ce007e175e71553632351d1545c3250bbc34f2453b9f6e'],
   'src/remux-evidence.cjs': ['76ed8963119b7217b3d94cf6058bcf9afca081cadf0d51f6166be5fbdd408a75',174909,'14b04260a10eebd5c84edf2cb1a7fd02d3a9d0ed55730ebc9c003a72a04ca2b1'],
   'src/remux-native-checks.cjs': ['70764d731e52a6b648b902147cdd2492bc153b22d877d56510902120a97ff3c7',36888,'1ffea8e7fca0a2c697d26985f796afb458d8ec77f97e5b238c26f00c1fb8df3b'],
   // Before timed SubRip, the Windows Remux current cue reader was 6456 bytes, 93c30683ba9cb5efa6b1537f86b759ddaf84a9562d98d67a964ff5bb110a06cd.
   'src/remux-native-cues.cjs': ['fe894c5ab1f7f413dd62e824a89398fed5c6ff3d487c3c4590b736de4ef279dd',7045,'40082ac9bd3a1c5c2b3efadc2a3f6c8ea66795a128bb4132bc61eb397f175a31'],
   'src/remux-operation.cjs': ['62715bdbb137e3f0938d26d7394172b6818e4f950f0bc5b7331f18769f51dcac',61863,'e1952d0ecf980e8a5c29075eace13c422ae60108bd4ba241b6bc685f5909a56a'],
   'src/remux-transport-evidence.cjs': ['529e67c24200cc216c7f3578f9984d383714de6990c249bf6f3a8453a724b62a',31157,'8ac91db7dbaebe3a4d63eedfe4ffe51e2d298f76a9e771dc62247d69d7dbc1d3'],
   'src/remux-validation.cjs': ['6166b0e226b5755a0dfa1ca8b9333a1401c3186e21f6f31ad30cdf1266a6f810',45465,'23b6a1eb6c31b6f01e15e4df76a1622e496657b6b4cdb919fde3901be8399207'],
   'src/remux-workspace.cjs': ['7430f312bfcbabce39ae942ceeac7c0231ebaf7c387d21b7bc8d64d9de7f5260',27890,'6b62acd5995f4729a4c57c7ef7407d041f0925105ab426b32fd85f38f05f1af2'],
   'src/vendor-encode.cjs': ['4ace2e31776981382f86fa742f5caca2a8874314c61bf9d6ea1cde069980dd74',11018,'71a10e6d08c293ed681bb5e1f7bbc176361204bd8d98cce14ddc18577827f71f'],
 };
 // The Windows OBS and Resolve additions change these shared source inputs.
 // These source identities do not replace the historical native evidence.
 const windowsRemuxSourceDeltas={
   'src/encoder-service.cjs': [196671,'29c01e10a0050979c77824a4ef700a0a9430a7a272d3cc8a59b251d05ecd441d'],
   'src/remux-catalog.cjs': [13825,'55795a24138086423ec9a69a46c6ceb499bc95842dfa8172233e31d9b0bf997b'],
   'src/remux-contract.cjs': [44165,'627349d0e49fd93407c182741b84d66506406bdb6ebb8273b9ff36d24bc1a1da'],
   'src/remux-evidence.cjs': [175553,'d8ae60fe2a3883e26bcff13e4d7ab01088d9bbc51b7a006b308d1e28b8dcdc5e'],
   'src/remux-native-checks.cjs': [37746,'46c249c7096d57404f1fe62dd0446164881f44361eb31a1e58d9db0f2f14f2b3'],
   'src/remux-obs-copy.cjs': [17104,'5d5fb1e60942371c04c4ca1c141e5337f037c0f4f06de34b3df652037cbd96a6'],
   'src/remux-operation.cjs': [63659,'cec348a066994867c2c922f7ae01c2873fc00dc624a9d2690641322bdc843b0f'],
   'src/remux-resolve-consent.cjs': [1789,'26e6c58a1b9261a3afe52b111c36fcf410de0d8c8b1a34ce268fb78c60bedb12'],
   'src/remux-resolve-evidence.cjs': [19031,'d8f60100a576a58576b85606ddbea460a596400990400d0ac22bcde69afa6003'],
   'src/remux-resolve-samples.cjs': [11653,'6bf0aa0bfe923aeab3039932f5c4092229e2f156ebd65f2d34d559ceaf2198fe'],
   'src/remux-resolve-timecode.cjs': [19971,'137fd87a031b8ae708e9b587825e8423619f45a499f2585505de5f3ebba49436'],
   'src/remux-validation.cjs': [46771,'02f9fea5409113aaa2144c745d100eed76dbad0cc8820fbb25d5bcdb209900f9'],
   'src/remux-workspace.cjs': [27972,'3d31c39d3cda3e7917adba7a4bd169de64f5fc47d837ed3f5e544f486479b960'],
 };
 // Current shared workbench source binds independently of the earlier Remux overlay.
 const currentWorkbenchSourceDeltas={
   'src/native-file-controls.cjs': [34422,'59e5a7fa60f0af1b8658f8a84f2fbaae540eded69c120725f6e2c2f7adddca80'],
   'src/source-catalog-seals.cjs': [2737,'aa68184c5290a1481b0b27ba2207a29bcd407b42788fc72cc930f8662dfe7eda'],
   'src/encode-preservation-catalog.cjs': [13891,'324cd7c49c89449e641a52b70156ed6b3a82833b92826477800130ee7567cb6f'],
   'src/encoder-service.cjs': [205453,'888243214c70f9e158d1757e413ecc92a623fae2ff301789c82d36ccc3eeb268'],
   'src/media.cjs': [26830,'d11d4030e2148dca3d2ac50a146b853ac7e7078acf80fd494fb15d51612c44e6'],
   'src/capabilities.cjs': [13680,'7fa55d1dbdcf25352bf1fc686b31ce4a407feba78f596a61c900b41cdf984ca4'],
   'src/operation-controls.cjs': [18579,'a549ebd4d48b4cbc4621bd640858df2a3de3ae7de6b19e0645e9cfa0bf2f6208'],
   'src/diagnostics.cjs': [49557,'401a64f88efe7b070ce286ad8691b96865bd8fafb6db650576101acb29ee3bf4'],
 };
 // The ARIA-only source review changes the shared Windows catalog identity.
 // Preserve the exact earlier Workbench pin and the historical producer map.
 const currentAccessiblePanelSourceDeltas={
   'src/encode-preservation-catalog.cjs': [14194,'fa3d76cab9b2c3d51c16743cb70e7220e2c9ae3ea1013432302f57ee9a3d44b0'],
 };
 // Current integration bytes leave the historical native evidence intact.
 const currentOwnerWorkflowSourceDeltas={
   'src/remux-native-reader.cjs': [12374,'8d4514f7e42b3cf013a6e28da4b4e460aa2c20319369ad9c41857af932e52615'],
   'src/remux-native-checks.cjs': [38284,'65c7ea09044bb11bfe0b0df7f4b6068e85e344c016a318365ce296a04401a49e'],
   'src/encoder-service.cjs': [207416,'8823da94e20e11025e1857325d76a53a244ad752b4e55c3472898f7a6b8712d6'],
   'src/preferences.cjs': [11845,'d497ed746f5c9ac32a84c86acbb2aac91d2006032f7f18c7b78c556266e2c8db'],
   'src/remux-catalog.cjs': [14774,'2d12769c2b719992c75077306087c7bbbc269d507d64c52b375c426c28647c2f'],
   'src/remux-contract.cjs': [45614,'6152378b7ae275fa9cc57c16ef3adb379905797e4e3fd5a9d36e8918dd71ce38'],
   'src/remux-evidence.cjs': [176319,'d08784a66d72876edb86419f9589d57c6e78446f9e4c661d52f5ce096c105250'],
   'src/remux-operation.cjs': [66553,'88dcda52ebb45e78912088eb5d86bb1857b5b9e5108f42a669ff32ab5fa57f08'],
   'src/remux-validation.cjs': [50529,'b158fd1dfac5d2d256517789626a3c40b8a8699da9e3cc3b7f2e724081a6903e'],
   'src/remux-workspace.cjs': [29035,'1c5d3eb3d31bbf02e65501c45db0a90c3bb062766de05bb984f2fbde5a0cc471'],
   'src/vendor-preferences.cjs': [6901,'17ee8b330ab397121cd46bd20b8daab42d63587f88d51fb43261d422b5d9993b'],
 };
// The Windows paged OBS verifier adds no Linux media route; current byte pins are separate from the earlier native proof.
 const currentPagedObsSourceDeltas={
   'src/encoder-service.cjs': [208889,'88460f829023b6b3e5aab08b7171936381e2945fa16786bfac6584a803aa3953'],
   'src/operation-controls.cjs': [18845,'a589ce4c8d6cac910549a2378b6dbd407ed92db0f437d68bd8d93961acdd3373'],
   'src/outputs.cjs': [31572,'42225119ed876322f541037b024689024f57ff23d0521f00b1c70893b9e5d383'],
   'src/remux-catalog.cjs': [14985,'741b2c069b667fd47a2f0f5abb82588a8193b5ba4d008e47942a55e0db0445d4'],
   'src/remux-ebml-reader.cjs': [13086,'da9a814ea6e809d0b7547f61b74cae567eb669ad069cfc9ca87e99d9fb7ef998'],
   'src/remux-native-reader.cjs': [12696,'fe508bd1c75aba0dd550badd306ac0978414b0ae9597f0ffad091a0d1dd72e73'],
   'src/remux-operation.cjs': [68460,'ea967a150803c449a3babc36c45d407d507d5a989725e0f6a4ad41bd10da4d6e'],
   'src/remux-validation.cjs': [50712,'5cf17e38e8d91178f8d1c8cc18576701a04f9b6b36c14d02cf078d823bd5ee8c'],
   'src/remux-workspace.cjs': [29079,'4d54e2cf55eda865de49a072d558282b5a9b141f105e87e9d42435e27cffdae7'],
 };
 // Paged OBS inventory is bound to current shared source and leaves earlier Linux native proof intact.
 const currentObsInventorySourceDeltas={
   'src/remux-ebml-reader.cjs': [13692,'98651f055d54437c76f396c189eb774b86c804d811f64e434ed161bfecc0a3f6'],
   'src/remux-native-reader.cjs': [13289,'29594d95517d295f4e459c618d06cfc3bd94daf683dbd1cef0f8f643d3b0f13c'],
   'src/remux-native-cues.cjs': [7715,'e439694360b55b60f94ec395d2df6eeae39b5a5dfdefe4b24b432bad50306162'],
   'src/remux-native-checks.cjs': [39506,'cb00aa5464096e350a3edbf22be5a0bb1a8e755c01fe25004e8c6389b0af194d'],
   'src/remux-workspace.cjs': [29135,'98767f7350d0605357f317b3344adccd7d0459f2ceb5a11d956b9e0d9f88ef3b'],
 };
 // Bulk Remux folder inspection indexing/concurrency leaves earlier Linux native proof intact.
 const currentBulkInspectionSourceDeltas={
   'src/encoder-service.cjs': [210022,'c1d791dab828cdc7b820e5bad728d29fee5a68f4030668a4f3114e526b511f07'],
   'src/remux-native-checks.cjs': [40112,'5ad52c3237a4cf5b09409608f595af4bfa1b8e43a1ac2d4e47da8ff4e3c47321'],
   'src/remux-native-cues.cjs': [8789,'708bbd616054280cf34478fe74d1444dae781adf089019e5ced30b3c3bfaddcc'],
   'src/remux-workspace.cjs': [29595,'0501358ab6d421fdb7fed40e143cc03dd49c40909d6cf68eeb4e2421ac61b46b'],
 };
 // A Windows-only intake option updates the shared service. The original
 // calibration and the previous bulk inspection record remain unchanged.
 const currentEncodeIntakeDeltas={
   'src/encoder-service.cjs': [216875,'f0b2725f5c3dc4ff3dee3ed1864bddccebaef07936f1cf74169d8f82af2b377a'],
 };
 // The latency pass changes only progress delivery in the shared service
 // and bounded metadata scheduling in the cache and diagnostic journal.
 const currentProgressDeltas={
   'src/diagnostics.cjs': [50001,'efff81becb66b9208db34a82bd056ff4deee8584e0c41ad82e0518d9f91b3c80'],
   'src/inspection-cache.cjs': [14699,'6109f239811a95f50021172811bb1721fd5e2edb4946058c4cffd5c7f1c736ad'],
   'src/encoder-service.cjs': [217391,'a1c55dadd3e038ad065bdb8a4adeb3d62932888e82983c440a5547375d6abff3'],
 };
 // 59ebfd5 protects alternate angles, final probe errors and checked saves.
 // The audio shift is a typed history fact. No native Linux proof is issued.
 const betaThreeSources={
   'src/encode-preservation-catalog.cjs': [20813,'253d7316022e31f6112a2c8f1dc67a185c43aeacc89e249022cf9694c8c18115'],
   'src/encode-preservation.cjs': [18079,'5d0652bd50ea94eb31bcc8cf069d568d1a0aa2f2f619890f4872f23eb19fea23'],
   'src/source-catalog-seals.cjs': [2762,'ad8615574d13b8c7174492291311338a6545569c7df0b167f1867ef7bef434bd'],
   'src/remux-evidence.cjs': [131300,'4d133e3175846e2f74180d700b798d029f06c5f59d192ad00a312668d20df27c'],
   'src/remux-transport-evidence.cjs': [30981,'ee7defaa8e2c77a52fab00b1a1a4a8f7b56c9714c6d9320f3b874db27730fb81'],
   'src/encode-operation.cjs': [79014,'7fd37a67ecdaa58fd3bf14ed2ba6480b7dca6bc3d772c7250d64a1351bf86725'],
   'src/operation-storage.cjs': [613,'68177447295b4e0e7a960204c792ba86ab71c4c0b08cd71688a62feecccf264e'],
   'src/remux-catalog.cjs': [15549,'5f0dfebb5ba316dcc2af295a013832cb887e1171941d8eb91841469a179bc5ff'],
   'src/remux-contract.cjs': [45703,'03fa1f701b827865175175ebd09d698682d90283c221a693c3b93b96a56c2b68'],
   'src/remux-native-checks.cjs': [41054,'1a79346c71cbf3be5ac0df9427704cf0346c36c39ebe7cf467346296e99e8ef0'],
   'src/remux-native-reader.cjs': [14572,'184d1b9ea7c8b5819025e2a124348d9efccfbbbf55ec060bbb7fa1f05f8caa65'],
   'src/remux-operation.cjs': [69472,'7ac9b3b6f04021c76bbd298213f83426b3e993a152cfcb4a04fec99f9092a728'],
   'src/remux-workspace.cjs': [29753,'f34048e3ba700f068b094715eec59ba345efc1019febd482e1b81fdbfcf67e2f'],
   'src/app-settings.cjs': [19774,'f1ac0fe1992b774023f41e788e55ed9318a97f881474fc1cee63b89c3d93842a'],
   'src/container-clock.cjs': [15208,'6c85d82a507d83cb379ca85cd07454f6614c5277807f73cf1326e45681ad51e9'],
   'src/operation-contract.cjs': [29675,'372a386dae5ab822a97b6a53d8565c3f7a6f5a8e7c7c52066fad62c146059a74'],
   'src/operation-controls.cjs': [19177,'a80f2d63682f333f65132e308c42943357f05bc21cb83775a2292b1203b7c2df'],
   'src/operation-evidence.cjs': [71191,'dbd5c7fdaf2ac77f45caa712042800df3e3d13fb1b4c598f1ec76591a371a842'],
   'src/operation-family.cjs': [87711,'15a08cd89afeadbae87cbb30b66655f135376289353bbe9382bade91d36aa1c5'],
   'src/operation-draft.cjs': [10036,'cf58d4771a62a7aeffcb07b04816341d63683c03f916573f31f0d41f31398bc5'],
  'src/native-file-controls.cjs': [34685,'ca331c917bd06a1f0d1318daaed92e105685f83a128a1f0af9327d72f83e89ae'],
  // The bounded startup cursor, single-observer queue and reserved result records.
  'src/diagnostics.cjs': [55409,'1e943217aa84dd908725d13a20052525f1dc6da5a3e34278cd3851365c693abc'],
  'src/encoder-service.cjs': [233126,'0cb8e768e9c0c31bc4e26d3d71b436026a95c5ebe2ca5a396cbf3e25932d3cda'],
  'src/preferences.cjs': [15370,'5ee768b6a3074a4bcf1f5cf167198081dbd19b799699c9f57fab3ed7faed1347'],
  'src/provenance.cjs': [38704,'c440826aff06aba6783dde56129c1cd5c127abc6a2bfa5b1b297712658e7bbde'],
   'src/media.cjs': [26908,'d3b06f7e83515c8f1b566563781670d710f2ca50646427bae120fa61e7bf7418'],
   'src/outputs.cjs': [35962,'650bdb1a5d499dd57c9dff37faec969fa7eeaa6d6f8a3c265890735753f31088'],
   'src/remux-validation.cjs': [50777,'ead2f5c811963516626c5584855fa594d873ec8f0e29c5d7476649839183f24f'],
 };
 let changed=0, historicalOnly=0;
 for(const [name,hash] of Object.entries(original)){
  const bytes=fs.readFileSync(path.join(root,name));
  const actual=crypto.createHash('sha256').update(bytes).digest('hex');
  if(name==='scripts/v07-sdr-flac-range-calibration.cjs'){
   // The owned Windows calibration CLI stays exact historical source, not
   // part of the current Linux application or its active source gate.
   assert.equal(hash,'623973624f0ff72a92d8d684ba4d19a31d2fb4abc017d3f5cc0e078b2146ec28');
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:44169,sha256:hash});
   assert.equal(Object.hasOwn(pins,name),false);
   historicalOnly++;
   continue;
  }else if(name==='package.json'){
   // Beta 3 changes only the version. Keep the original calibration identity
   // and compare the two exact inputs, including the full dependency list.
   const prior=fs.readFileSync(path.join(__dirname,'fixtures','resolve-alpha1-manifest.json'));
   assert.equal(hash,'b5678dc133c1e5fb8da250bfe828c9da55f50d89dac3728af1f0870693e69a82');
   assert.equal(crypto.createHash('sha256').update(prior).digest('hex'),hash);
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:990,sha256:'551d1abefba9c49b826dbe06bfa9ff854e98d7f81cbe8011a2b8fe8be5aa6975'});
   assert.deepEqual(JSON.parse(bytes),{...JSON.parse(prior),version:'0.7.0-beta.3'});
   changed++;
  }else if(name==='linux-blue/workbench-long-range-calibration.cjs'){
   // Only the import changed to a pathless copy of the same arithmetic.
   // Do not re-seal the historical producer map or requalify its results.
   assert.equal(hash,'ee8d48e294f098ed9f47e7b6e1e75edd5a4661d460ee6b00bb2a375010692afc');
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:33448,sha256:'63914e348d426d40566086a6a58aea87209d0e420197b7fab53de9306e1ac903'});
   changed++;
  }else if(name==='src/vendor-capabilities.cjs'){
   // Preserve the frozen producer identity; the explicit copy overlay is not historical hardware evidence.
   assert.equal(hash,'a48712b3b93c792c1aab7298b37f576a5eb8859504ffe95aec9ccd3bbfa20fea');
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:13443,sha256:'ccfdbd2e35825a77919f25af06553f0bd7b744a1f219860854630600cdb5ac62'});
   changed++;
  }else if(name==='src/outputs.cjs'){
   // The H.265 publication helper at 115 was {bytes:23755,sha256:'37953bf5b9f2faa62cf3bbf88414854a6019b864805a6c19cb8d40b5c42527b1'}.
   // The later Windows restoration adds a new exclusive stage while leaving the historical source tuple intact.
   assert.equal(hash,'0871e35adb50b7fca7c177b6beb34c5533df8bac98751b55c8af31b8e422ca96');
   // The prior bounded restoration source was 30330 bytes, ca628313e864121f6da4b46c23cf8f541d6f971cb98410d736c8229ef356838b.
   const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/diagnostics.cjs'){
   assert.equal(hash,'fa785aaca639324959339acceefbeaf7bfa1dfce4d38d27598b20c4d82df7901');
  const [bytesExpected,shaExpected]=betaThreeSources[name];
  assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
  changed++;
 }else if(name==='src/provenance.cjs'){
  assert.equal(hash,'3fcce843cbc995086adda7b45444c23acedce9d54813c01b92123d97cfcff894');
  const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/operation-draft.cjs'){
   assert.equal(hash,'9c4a25e65021be52bff887830a5cbdf5db07c03720be69b0352020437707251a');
   const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/app-settings.cjs'){
   assert.equal(hash,'b0e9a2c7da8a21ccc4f5a7223fb6176777aa14e4d02875c3d324bcb318aae970');
   const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/operation-contract.cjs'){
   assert.equal(hash,'e87c0bd40a27e9bc4309cfff489a3270899edc6505face10a9c4461272bb343d');
   const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/native-file-controls.cjs'){
   assert.equal(hash,'c8f9edab25393bf4944df0e07da239923b97a16f13fc5115842887efb97f81d6');
  const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(name==='src/source-catalog-seals.cjs'){
   assert.equal(hash,'87bfdd9f0f72a3d3c124a3f1befc8fe07a26daa727c18ba1c2fd77573c9404e7');
   assert.deepEqual(currentWorkbenchSourceDeltas[name],[2737,'aa68184c5290a1481b0b27ba2207a29bcd407b42788fc72cc930f8662dfe7eda']);
   const [bytesExpected,shaExpected]=betaThreeSources[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else if(regularWindowsSourceDeltas[name]){
   const [historicalHash,priorBytes,priorHash]=regularWindowsSourceDeltas[name];
   const [currentBytes,currentHash]=betaThreeSources[name] || currentProgressDeltas[name] || currentEncodeIntakeDeltas[name] || currentBulkInspectionSourceDeltas[name] || currentObsInventorySourceDeltas[name] || currentPagedObsSourceDeltas[name] || currentOwnerWorkflowSourceDeltas[name] || currentAccessiblePanelSourceDeltas[name] || currentWorkbenchSourceDeltas[name]
      || windowsRemuxSourceDeltas[name] || [priorBytes,priorHash];
   assert.equal(hash,historicalHash);
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:currentBytes,sha256:currentHash});
   changed++;
  }else if(successor.uhdSourceDeltas[name]){
   assert.equal(hash,successor.uhdSourceDeltas[name].historicalSha256);
   assert.equal(actual,successor.uhdSourceDeltas[name].currentSha256);
   changed++;
  }else if(["src/preferences.cjs","src/vendor-preferences.cjs"].includes(name)){
  const [bytesExpected,shaExpected]=betaThreeSources[name] || currentOwnerWorkflowSourceDeltas[name];
   assert.deepEqual({bytes:bytes.length,sha256:actual},{bytes:bytesExpected,sha256:shaExpected});
   changed++;
  }else assert.equal(actual,hash,name);
  assert.deepEqual(pins[name],{bytes:bytes.length,sha256:actual},name);
 }
 assert.equal(changed,46);
 assert.equal(historicalOnly,1);
});

test('successor activation remains gated by current evidence rather than historical runtime authority',async()=>{
 const q=require('../linux-blue/product-linux-qualification.cjs').loadQualification();
 assert.equal(q.runtimeSuccessor.measuredActivation,true);assert.equal(q.runtimeSuccessor.lateRangeEvidence.selectedFrames,1200);
 const f=serviceFixture({activation:false});await assert.rejects(f.api.createLinuxProductService({verifiedRuntime:f.candidate,stateDir:'/inert'}),/requires the reviewed current evidence/);
 assert.equal(f.events.at(-1),'candidate-close');
 const old=JSON.parse(fs.readFileSync(path.join(root,q.runtimeSuccessor.historicalRecord.path)));assert.notEqual(old.runtimeIdentity,q.runtimeIdentity);
});
