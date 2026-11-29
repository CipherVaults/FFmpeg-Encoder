'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readFileStamp } = require('../src/source-identity.cjs');
const { buildEncodeOperation, fingerprintEncodeSource, withEncodeOperationTelemetry, createEncodeSubRipCarrier,
  requireCurrentEncodeSubRipCarrier, resolveEncodeSubRipInvocation } = require('../src/encode-operation.cjs');
const { openEvidenceStorage } = require('../src/operation-storage.cjs');
const { createOperationTelemetry, assertTelemetryReady, closeOperationTelemetry } = require('../src/operation-telemetry.cjs');
const { resolveFileRequest } = require('../src/operation-contract.cjs');
const { classifyColor } = require('../src/media.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { observeSubRip, observeSubRipFile, clipSubRip, buildSubRipRangeCarrier, verifySubRipRangeTranscript, LIMITS,
  prepareSubRipFileRange, buildSubRipFileRangeCarrier, verifySubRipFileRange } = require('../src/operation-subrip.cjs');
const { element: el, uint } = require('./helpers/matroska-fixture.cjs');
const u = (id,n) => el(id,uint(n)), s = (id,v) => el(id,Buffer.from(v));
const master = (id,children) => el(id,Buffer.concat(children));
const sha = b => createHash('sha256').update(b).digest('hex');
const UID = '18446744073709551614';
function track(num, opts={}) {
  return master(0xae,[u(0xd7,num),u(0x73c5,opts.uid ?? UID),u(0x83,opts.kind ?? 17),
    s(0x86,opts.codec ?? 'S_TEXT/UTF8'), ...(opts.lang===null?[]:[s(0x22b59c,opts.lang??'ara')]),
    s(0x536e,'Captions'),u(0x55aa,1),...(opts.extra??[])]);
}
function block(start,end,text,number=1,opts={}) {
  const h=Buffer.from([128+number,0,0,opts.flags??0]); h.writeInt16BE(start,1);
  const payload=el(opts.simple?0xa3:0xa1,Buffer.concat([h,Buffer.from(text)]));
  return opts.simple?payload:master(0xa0,[payload,...(end===null?[]:[u(0x9b,end-start)]),...(opts.extra??[])]);
}
function file(blocks,opts={}) {
  return Buffer.concat([master(0x1a45dfa3,[s(0x4282,opts.doc??'matroska')]),
    master(0x18538067,[master(0x1549a966,[...(opts.scale===null?[]:[u(0x2ad7b1,opts.scale??1000000)]),...(opts.info??[])]),
      master(0x1654ae6b,opts.tracks??[track(1)]),master(0x1f43b675,[...(opts.clock===null?[]:[u(0xe7,opts.clock??0)]),...blocks]),...(opts.extra??[])])]);
}
const observe = (b,n='1') => observeSubRip(b.toString('base64'),sha(b),n);
const clipped = (o,a,b) => clipSubRip(o,o.sourceSha256,a,b);
const refusals = c=>({code:c});

async function checkedSubtitleFixture(t) {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'subrip-complete-file-'));
  const files = [];
  t.after(async () => {
    for (const file of files) await fs.unlink(file);
    await fs.rmdir(dir);
  });
  return async (name, bytes) => {
    const file = path.join(dir, name);
    await fs.writeFile(file, bytes, { flag: 'wx' });
    files.push(file);
    return { file, identity: await readFileStamp(file), expectedSha256: sha(bytes) };
  };
}

const nativeVideo = extra => track(1, { kind: 1, codec: 'V_MPEG4/ISO/AVC', uid: 101,
  extra: [u(0x23e383, 40000000), ...(extra ?? [])] });
const videoBlock = at => block(at, null, 'opaque video fixture bytes', 1, { simple: true, flags: 128 });

test('a held SubRip file range beyond the snapshot limit binds exact video bounds, carrier and a separate stage', async t => {
  const save = await checkedSubtitleFixture(t);
  const make = (packets, language = 'ara') => file(packets, { tracks: [nativeVideo(), track(2, { lang: language })] });
  const padding = el(0xec, Buffer.alloc(LIMITS.sourceBytes));
  const source = await save('source.mkv', Buffer.concat([make([videoBlock(0), videoBlock(40), videoBlock(80),
    block(5,55,'First line',2), block(65,110,'آخر',2)]), padding]));
  const stage = await save('stage.mkv', Buffer.concat([make([videoBlock(0), block(0,15,'First line',2), block(25,40,'آخر',2)]), padding]));
  const selection = { ...source, trackNumber: '2', videoTrackNumber: '1' };
  const plan = await prepareSubRipFileRange({ ...selection, range: { startUs: 40000, endUs: 80000 } });
  assert.equal(plan.sourceSha256, source.expectedSha256);
  assert.deepEqual(plan.videoTimeline, { trackNumber: '1', trackUid: '101', codec: 'V_MPEG4/ISO/AVC', count: 3,
    startNs: '0', endNs: '120000000', stepNs: '40000000' });
  assert.deepEqual(plan.changes.map(c=>[c.ordinal,c.output.startMs,c.output.endMs]), [[1,'0','15'],[2,'25','40']]);
  assert.equal(JSON.stringify(plan).includes('First line'), false);
  const carrier = buildSubRipFileRangeCarrier(plan);
  assert.equal(carrier.sha256, plan.carrierSha256);
  assert.deepEqual((await observe(carrier.bytes)).cues.map(c=>c.text), ['First line','آخر']);
  const verify = (target, overrides) => verifySubRipFileRange({ plan, output: target.file, outputIdentity: target.identity,
    trackNumber: '2', videoTrackNumber: '1', expectedSha256: target.expectedSha256, ...overrides });
  assert.equal((await verify(stage)).cueCount, 2);
  assert.equal((await observeSubRipFile({ ...stage, trackNumber: '2', videoTrackNumber: '1' })).videoTimeline.endNs, '40000000');
  await assert.rejects(verify(stage, { plan: { ...plan } }), refusals('SUBRIP_RANGE_PLAN_INVALID'));
  await assert.rejects(verify(source), refusals('SUBRIP_OUTPUT_UNBOUND'));
  await assert.rejects(verify(stage, { expectedSha256: source.expectedSha256 }), refusals('SUBRIP_OUTPUT_UNBOUND'));
  const otherLanguage = await save('wrong-language.mkv', make([videoBlock(0), block(0,15,'First line',2), block(25,40,'آخر',2)], 'eng'));
  await assert.rejects(verify(otherLanguage), refusals('SUBRIP_OUTPUT_TRACK'));
  const longerStage = await save('wrong-video.mkv', make([videoBlock(0),videoBlock(40),block(0,15,'First line',2),block(25,40,'آخر',2)]));
  await assert.rejects(verify(longerStage), refusals('SUBRIP_OUTPUT_VIDEO_CLOCK'));
  await assert.rejects(prepareSubRipFileRange({ ...selection, range:{startUs:1000,endUs:39000} }), refusals('SUBRIP_VIDEO_TIMELINE'));
  await fs.appendFile(source.file, el(0xec, Buffer.alloc(2)));
  await assert.rejects(verify(stage), refusals('SUBRIP_SOURCE_CHANGED'));
});

test('held subtitle selection refuses absent video evidence, discontinuous native clocks and cancellation', async t => {
  const save = await checkedSubtitleFixture(t);
  const source = await save('gap.mkv', file([videoBlock(0), videoBlock(80), block(15,30,'line',2)], { tracks: [nativeVideo(),track(2)] }));
  for (const videoTrackNumber of ['1','2','3']) {
    await assert.rejects(observeSubRipFile({ ...source, trackNumber: '2', videoTrackNumber }), refusals('SUBRIP_VIDEO_TIMELINE'));
  }
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(observeSubRipFile({ ...source, trackNumber: '2', signal: controller.signal }), refusals('CANCELLED'));
});

test('the held subtitle carrier resolves only for its exact Encode plan and evidence reservation', async t => {
  const save = await checkedSubtitleFixture(t);
  const source = await save('source.mkv', file([videoBlock(0), videoBlock(40), videoBlock(80), block(5,110,'Cue text stays private',2)],
    { tracks:[nativeVideo(),track(2)] }));
  const probe = { format:{ format_name:'matroska,webm', duration:'0.120', start_time:'0', size:source.identity.size,
    nb_streams:2, nb_programs:0, nb_stream_groups:0 }, programs:[], stream_groups:[], chapters:[], streams:[
    { index:0, id:'0x1', codec_type:'video', codec_name:'h264', width:160, height:96, pix_fmt:'yuv420p', field_order:'progressive',
      color_transfer:'bt709', color_primaries:'bt709', color_space:'bt709', color_range:'tv', sample_aspect_ratio:'1:1',
      display_aspect_ratio:'5:3', avg_frame_rate:'25/1', r_frame_rate:'25/1', time_base:'1/1000', start_pts:0, start_time:'0', disposition:{default:1} },
    { index:1, id:'0x2', codec_type:'subtitle', codec_name:'subrip', time_base:'1/1000',
      tags:{language:'ara',title:'Captions'}, disposition:{ default:1, forced:1 } },
  ] };
  const request = resolveFileRequest({ fileId:'owned-subrip', identityRevision:1, draftRevision:1, operation:'encode',
    overrides:{ range:{startUs:40000,endUs:80000} } });
  const subRipRange = await prepareSubRipFileRange({ ...source, trackNumber:'2', videoTrackNumber:'1', range:request.range,
    probeFingerprint:fingerprintEncodeSource(probe) });
  const options = { input:source.file, output:path.join(path.dirname(source.file),'output.mkv'),
    settings:{profileId:'h265-cpu',preset:'slow',quality:25}, inspection:{probe,color:classifyColor(probe)},
    request, runtimeIdentity:REGULAR_WINDOWS_PAIR, subRipRange };
  const plan = withEncodeOperationTelemetry(buildEncodeOperation(options));
  assert.throws(() => buildEncodeOperation({ ...options, subRipRange:{...subRipRange} }), refusals('SUBRIP_RANGE_PLAN_INVALID'));
  assert.equal(plan.args[plan.args.indexOf('-map_metadata:s:1')+1], '0:s:1');
  assert.ok(plan.args.includes('1:0'));
  assert.equal(JSON.stringify(plan).includes('Cue text stays private'), false);
  const temp = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temp,'subrip-storage-check-'));
  const storage = await openEvidenceStorage({ root, minFreeBytes:0 });
  const held = [];
  t.after(async () => {
    for (const telemetry of held) await closeOperationTelemetry(telemetry,{childClosed:true});
    await storage.close();
    assert.equal(path.dirname(await fs.realpath(root)), temp);
    assert.ok(path.basename(root).startsWith('subrip-storage-check-'));
    await fs.rm(root,{recursive:true,force:true});
  });
  const reservation = await storage.admit({forecastBytes:4096});
  const unrelated = await storage.admit({forecastBytes:4096});
  const telemetryFor = async location => {
    const telemetry = await createOperationTelemetry({stageDirectory:location.directory,runtimeIdentity:REGULAR_WINDOWS_PAIR,
      planFingerprint:plan.planFingerprint,streams:plan.instrumentation.streams});
    held.push(telemetry);
    await assertTelemetryReady(telemetry);
    return telemetry;
  };
  const telemetry = await telemetryFor(reservation), other = await telemetryFor(unrelated);
  await assert.rejects(createEncodeSubRipCarrier(plan,{ storage:{assertReservation:async()=>true},reservation }), refusals('OPERATION_STORAGE_PATH'));
  const subRipCarrier = await createEncodeSubRipCarrier(plan,{storage,reservation});
  const bind = (token, instrument) => resolveEncodeSubRipInvocation(plan,{output:options.output,telemetry:instrument,subRipCarrier:token});
  await assert.rejects(bind({...subRipCarrier}, telemetry), refusals('ENCODE_SUBTITLE_CARRIER_UNBOUND'));
  await assert.rejects(bind(subRipCarrier, other), refusals('TELEMETRY_INVALID'));
  const command = await bind(subRipCarrier, telemetry);
  const carrierFile = path.join(reservation.directory,'subrip-range-carrier.mkv');
  assert.ok(command.includes(carrierFile));
  assert.equal((await readFileStamp(carrierFile)).size, String(buildSubRipFileRangeCarrier(subRipRange).bytes.length));
  await assert.rejects(bind(subRipCarrier, telemetry), refusals('ENCODE_SUBTITLE_CARRIER_UNBOUND'));
  await fs.appendFile(carrierFile, el(0xec,Buffer.alloc(1)));
  await assert.rejects(requireCurrentEncodeSubRipCarrier(plan,subRipCarrier), refusals('SUBRIP_SOURCE_CHANGED'));
});

test('exact half-open range; changed, omitted and surviving source ordinals; text and track remain intact',async()=>{
  const bytes=file([[0,500,'gone'],[250,750,'يسار'],[500,1500,'A\nB'],[1250,1750,'right'],[1500,1700,'gone']].map(args=>block(...args)));
  const o=await observe(bytes); const r=clipped(o,'1/2','3/2');
  assert.deepEqual(r.cues.map(c=>[c.ordinal,c.startMs,c.endMs,c.text]),[[2,'0','250','يسار'],[3,'0','1000','A\nB'],[4,'750','1000','right']]);
  assert.deepEqual(r.omitted,[1,5]); assert.deepEqual(r.clipped,[{ordinal:2,start:true,end:false},{ordinal:4,start:false,end:true}]);
  assert.equal(r.track.uid,UID);assert.equal(r.track.number,'1');assert.equal(r.track.language,'ara');assert.equal(r.track.name,'Captions');assert.equal(r.track.forced,true);
  assert.ok(Object.isFrozen(r.cues[0]));assert.ok(Object.isFrozen(o.cues));assert.ok(Object.isFrozen(r.clipped[0]));assert.equal(o.sourceSha256,sha(bytes));
});
test('overlap, simultaneous start and both-edge clipping preserve original physical order',async()=>{
  const o=await observe(file([block(100,900,'one'),block(100,800,'two'),block(400,700,'three')]));
  assert.deepEqual(clipped(o,'1/5','1/2').clipped,[{ordinal:1,start:true,end:true},{ordinal:2,start:true,end:true},{ordinal:3,start:false,end:true}]);
  assert.deepEqual(clipped(o,'1/5','1/2').cues.map(c=>c.text),['one','two','three']);
});

test('the binary range carrier preserves literal and duplicate packets and exposes exact changed intervals', async () => {
  const source = await observe(file([
    block(10, 30, 'before'), block(35, 50, '42'), block(50, 65, 'line\r\nمرحبا'),
    block(60, 75, '00:00:00,100 --> 00:00:00,105'), block(75, 80, 'x'.repeat(4100)),
    block(85, 95, 'identical'), block(85, 95, 'identical'), block(95, 115, 'after'),
  ]));
  const plan = clipped(source, '1/50', '1/10');
  const carrier = buildSubRipRangeCarrier(plan, source.sourceSha256);
  const replay = await observe(carrier.bytes);
  assert.equal(carrier.sha256, sha(carrier.bytes));
  assert.deepEqual(carrier.bytes, buildSubRipRangeCarrier(plan, source.sourceSha256).bytes);
  assert.deepEqual(replay.cues.map(({ startTicks, endTicks, text }) => [startTicks, endTicks, text]),
    [['0','10','before'], ['15','30','42'], ['30','45','line\r\nمرحبا'],
      ['40','55','00:00:00,100 --> 00:00:00,105'], ['55','60','x'.repeat(4100)],
      ['65','75','identical'], ['65','75','identical'], ['75','80','after']]);
  assert.deepEqual(carrier.changes, [
    { ordinal: 1, start: true, end: false, original: { startTicks: '10', endTicks: '30', timestampScaleNs: '1000000' }, output: { startMs: '0', endMs: '10' } },
    { ordinal: 8, start: false, end: true, original: { startTicks: '95', endTicks: '115', timestampScaleNs: '1000000' }, output: { startMs: '75', endMs: '80' } },
  ]);
  assert(Object.isFrozen(carrier.changes[0].original));
  assert.throws(() => buildSubRipRangeCarrier({ ...plan }, source.sourceSha256), refusals('SUBRIP_CLIP_INVALID'));
  assert.throws(() => buildSubRipRangeCarrier(plan, '0'.repeat(64)), refusals('SUBRIP_SOURCE_CHANGED'));
  assert.throws(() => buildSubRipRangeCarrier(clipped(source, '1/1', '2/1'), source.sourceSha256), refusals('SUBRIP_CARRIER_EMPTY'));
});
test('native scale and cluster timestamp, nonzero origin, rational equivalent edges; no implicit source-zero assumption',async()=>{
  const o=await observe(file([block(-3,3,'test')],{scale:2000000,clock:500}));
  assert.deepEqual(clipped(o,'1990/2000','2004/2000').cues,[{ordinal:1,startMs:'0',endMs:'7',text:'test'}]);
  const hi=await observe(file([block(1,2,'big')],{clock:9007199254740993n}));
  assert.deepEqual(clipped(hi,'9007199254740994/1000','9007199254740995/1000').cues,[{ordinal:1,startMs:'0',endMs:'1',text:'big'}]);
  const unrepresentable = clipped(hi, '0/1', '9007199254740995/1000');
  assert.throws(() => buildSubRipRangeCarrier(unrepresentable, hi.sourceSha256), refusals('SUBRIP_CARRIER_CLOCK'));
});

test('native output verification binds the full ordered cue transcript and original track properties', async () => {
  const source = await observe(file([
    block(0, 40, 'left'), block(30, 60, 'middle'), block(50, 90, 'equal-time first'),
    block(50, 90, 'equal-time second'), block(90, 110, 'outside'),
  ]));
  const plan = clipped(source, '1/50', '2/25');
  const rows = [[0, 20, 'left'], [10, 40, 'middle'], [30, 60, 'equal-time first'], [30, 60, 'equal-time second']];
  async function stage(cues, trackOptions = {}) {
    // Independently write an equivalent 2 ms native clock and new track IDs.
    return observe(file(cues.map(([start,end,text]) => block(start / 2, end / 2, text, 2)),
      { tracks: [track(2, { uid: 5, ...trackOptions })], scale: 2000000 }), '2');
  }
  const actual = await stage(rows);
  const verify = output => verifySubRipRangeTranscript(plan, source.sourceSha256, output, output.sourceSha256);
  const proof = verify(actual);
  assert.deepEqual(proof, { sourceSha256: source.sourceSha256, stagedSha256: actual.sourceSha256,
    stageTrackNumber: '2', cueCount: 4, clippedOrdinals: [1, 3, 4], omittedOrdinals: [5] });
  assert(Object.isFrozen(proof.clippedOrdinals));
  assert.throws(() => verify({ ...actual }), refusals('SUBRIP_OUTPUT_UNBOUND'));
  assert.throws(() => verifySubRipRangeTranscript(plan, '0'.repeat(64), actual, actual.sourceSha256), refusals('SUBRIP_SOURCE_CHANGED'));
  assert.throws(() => verifySubRipRangeTranscript(plan, source.sourceSha256, actual, '0'.repeat(64)), refusals('SUBRIP_OUTPUT_UNBOUND'));
  assert.throws(() => verifySubRipRangeTranscript({ ...plan }, source.sourceSha256, actual, actual.sourceSha256), refusals('SUBRIP_CLIP_INVALID'));
  assert.throws(() => verifySubRipRangeTranscript(clipped(source, '1/1', '2/1'), source.sourceSha256, actual, actual.sourceSha256),
    refusals('SUBRIP_CARRIER_EMPTY'));
  const fewer = await stage(rows.slice(0, -1));
  const reordered = await stage([rows[0], rows[1], rows[3], rows[2]]);
  const shifted = await stage([[0, 18, 'left'], ...rows.slice(1)]);
  const language = await stage(rows, { lang: 'eng' });
  const disposition = await stage(rows, { extra: [u(0x88,0)] });
  assert.throws(() => verify(fewer), refusals('SUBRIP_OUTPUT_COUNT'));
  assert.throws(() => verify(reordered), refusals('SUBRIP_OUTPUT_TEXT'));
  assert.throws(() => verify(shifted), refusals('SUBRIP_OUTPUT_CLOCK'));
  assert.throws(() => verify(language), refusals('SUBRIP_OUTPUT_TRACK'));
  assert.throws(() => verify(disposition), refusals('SUBRIP_OUTPUT_TRACK'));
});
test('no whole output millisecond: refuse rather than round; empty intersections explicit',async()=>{
  const o=await observe(file([block(0,1,'fine')],{scale:100000}));
  assert.throws(()=>clipped(o,'0/1','1/1'),refusals('SUBRIP_BOUNDARY_INEXACT'));
  assert.deepEqual(clipped(o,'2/1','3/1').omitted,[1]); assert.deepEqual(clipped(o,'2/1','3/1').cues,[]);
});
test('ordinary Unicode, number/comparison prose, multiline / CRLF and default Matroska language',async()=>{
  const txt='2 < 3 & 5 > 4\r\nCafé مرحباً 🎬';const o=await observe(file([block(1,2,txt)],{tracks:[track(1,{lang:null})],scale:null}));
  assert.equal(o.cues[0].text,txt);assert.equal(o.track.language,'eng');
});
test('selection ties exact native numbers and UIDs to the right text; other tracks explicitly not assessed',async()=>{
  const o=await observe(file([block(0,30,'one'),block(10,40,'deux',2),block(40,60,'three')],{tracks:[track(1),track(2,{uid:12,lang:'fra'})]}),'2');
  assert.equal(o.track.uid,'12');assert.equal(o.track.language,'fra');assert.deepEqual(o.cues.map(c=>c.text),['deux']);
});
test('reject stale or mutable bytes, noncanonical encoding, oversized input, copied observation and changing selection',async()=>{
  const b=file([block(1,5,'a')]), o=await observe(b);
  await assert.rejects(observeSubRip(b,sha(b),'1'),refusals('SUBRIP_SNAPSHOT_INVALID'));
  await assert.rejects(observeSubRip(b.toString('base64')+'\n',sha(b),'1'),refusals('SUBRIP_SNAPSHOT_INVALID'));
  await assert.rejects(observeSubRip(b.toString('base64'),'0'.repeat(64),'1'),refusals('SUBRIP_SOURCE_CHANGED'));
  await assert.rejects(observeSubRip('a'.repeat(Math.ceil(LIMITS.sourceBytes/3)*4+1),sha(b),'1'),refusals('SUBRIP_LIMIT'));
  assert.throws(()=>clipSubRip({...o},sha(b),'0/1','1/1'),refusals('SUBRIP_OBSERVATION_INVALID'));
  assert.throws(()=>clipSubRip(o,'0'.repeat(64),'0/1','1/1'),refusals('SUBRIP_SOURCE_CHANGED'));
  await assert.rejects(observe(b,'2'),refusals('SUBRIP_TRACK_INVALID'));
});
test('unsupported presentation is refused even on cues entirely outside the intended range',async()=>{
  for(const text of ['<i>x</i>','< b>x','{\\an8}x','{Y:i}x','x\\Ny','&#65;','&nbsp;','a\x00b','\ufeffx','a\n\nb','a\rb',Buffer.from([0xc3,0x28]),' '.repeat(8)]){
    await assert.rejects(observe(file([block(0,1,'plain'),block(100,200,text)])),refusals('SUBRIP_TEXT_UNSUPPORTED'));
  }
});
test('ASS/SSA, bitmap and non-subtitle tracks never become plain text; unsupported native track controls rejected',async()=>{
  for(const [codec,kind] of [['S_TEXT/ASS',17],['S_TEXT/SSA',17],['S_HDMV/PGS',17],['V_VP9',1]]){
    await assert.rejects(observe(file([block(0,1,'value')],{tracks:[track(1,{codec,kind})]})),refusals('SUBRIP_CODEC_UNSUPPORTED'));
  }
  for(const extra of [[el(0x63a2,Buffer.from('header'))],[u(0x56aa,100)],[u(0x55ee,1)],[u(0xb9,0)]]){
    await assert.rejects(observe(file([block(0,1,'value')],{tracks:[track(1,{extra})]})),refusals('SUBRIP_TRACK_CONTROL'));
  }
});
test('ambiguous native identities, clock, missing/zero duration, lacing and ordering refused',async()=>{
  for(const [b,code] of [
    [file([block(0,1,'x')],{tracks:[track(1),track(1,{uid:1})]}),'SUBRIP_TRACK_INVALID'],
    [file([block(0,1,'x')],{tracks:[track(1),track(2)]}),'SUBRIP_TRACK_INVALID'],
    [file([block(0,1,'x')],{doc:'webm'}),'SUBRIP_CONTAINER_UNSUPPORTED'],
    [file([block(0,1,'x')],{clock:null}),'SUBRIP_CLOCK_INVALID'],
    [file([block(0,1,'x')],{info:[u(0x2ad7b1,2)]}),'SUBRIP_CLOCK_INVALID'],
    [file([block(0,null,'x')]),'SUBRIP_PACKET_UNSUPPORTED'],[file([block(0,0,'x')]),'SUBRIP_PACKET_UNSUPPORTED'],
    [file([block(0,1,'x',1,{flags:2})]),'SUBRIP_PACKET_UNSUPPORTED'],
    [file([block(10,20,'x'),block(1,2,'y')]),'SUBRIP_ORDER_UNSUPPORTED'],
    [file([block(0,1,'x',2)]),'SUBRIP_TRACK_INVALID'],
  ])await assert.rejects(observe(b),refusals(code));
});
test('bounded source and target inputs; no coercing a rational object, float, enormous clock or cue',async()=>{
  const o=await observe(file([block(0,1,'one')]));
  for(const [a,b] of [[0.1,'1/1'],['0/1','0/1'],['3/1','1/1'],['1/0','1/1'],['0/1','1'.repeat(64)+'/1'],[{toString(){throw Error('read')}},'1/1']]){
    assert.throws(()=>clipped(o,a,b),refusals('SUBRIP_RANGE_INVALID'));
  }
  await assert.rejects(observe(file([block(1,5,'x'.repeat(LIMITS.cueBytes+1))])),refusals('SUBRIP_LIMIT'));
});
test('unclosed comparison signs are literal prose; actual markup is still refused',async()=>{
  assert.equal((await observe(file([block(0,1,'x<y; left < right')]))).cues[0].text,'x<y; left < right');
  for(const text of ['<FONT size=12>Title</FONT>','< b >v','{c:$0011}v'])await assert.rejects(observe(file([block(0,1,text)])),refusals('SUBRIP_TEXT_UNSUPPORTED'));
});
test('language precedence is explicit; malformed BCP47 cannot masquerade as a valid selection',async()=>{
  const good=await observe(file([block(0,1,'ok')],{tracks:[track(1,{extra:[s(0x22b59d,'ar-EG')]})]}));
  assert.equal(good.track.language,'ara');assert.equal(good.track.languageBCP47,'ar-EG');assert.equal(good.track.effectiveLanguage,'ar-EG');
  await assert.rejects(observe(file([block(0,1,'ok')],{tracks:[track(1,{extra:[s(0x22b59d,'en-a')]})]})),refusals('SUBRIP_TRACK_CONTROL'));
});
test('explicit per-track, cue-count and aggregate-text caps; no partial result',async()=>{
  const t=Array.from({length:33},(_,i)=>track(i+1,{uid:i+1}));await assert.rejects(observe(file([block(0,2,'one')],{tracks:t})),refusals('SUBRIP_LIMIT'));
  const cue=block(0,1,'x'),full=Array.from({length:LIMITS.cues},()=>cue);assert.equal((await observe(file(full))).cues.length,LIMITS.cues);
  await assert.rejects(observe(file([...full,cue])),refusals('SUBRIP_LIMIT'));
  const large=block(0,2,'x'.repeat(LIMITS.cueBytes)), max=Array(LIMITS.textBytes/LIMITS.cueBytes).fill(large);
  assert.equal((await observe(file(max))).cues.length,max.length);
  await assert.rejects(observe(file([...max,cue])),refusals('SUBRIP_LIMIT'));
});
test('no inferred duration from a following cue, no unbound BlockGroup, no foreign presentation timeline',async()=>{
  await assert.rejects(observe(file([block(0,null,'a'),block(2,4,'b')])),refusals('SUBRIP_PACKET_UNSUPPORTED'));
  await assert.rejects(observe(file([block(0,1,'x'),master(0xa0,[u(0x9b,2)])])),refusals('SUBRIP_PACKET_UNSUPPORTED'));
  await assert.rejects(observe(file([block(0,1,'x')],{extra:[master(0x1043a770,[])]})),refusals('SUBRIP_TIMELINE_UNSUPPORTED'));
});
test('independent discrete membership oracle across touching, disjoint, nested, overlapping and equal starts',async()=>{
  const range=[[-2,1],[-2,4],[1,3],[2,4],[3,5],[5,7]];
  const o=await observe(file(range.map(([a,b],i)=>block(a,b,String(i)))));
  for(let a=-3;a<8;a++)for(let b=a+1;b<=8;b++){
    const r=clipped(o,a+'/1000',b+'/1000');const active=[];
    range.forEach(([s,e],i)=>{const keep=[];for(let t=a;t<b;t++)if(t>=s&&t<e)keep.push(t-a);if(keep.length)active.push([i+1,keep[0],keep.at(-1)+1]);});
    assert.deepEqual(r.cues.map(c=>[c.ordinal,Number(c.startMs),Number(c.endMs)]),active);
  }
});
test('XML NameStart tags are formatted even for Unicode and colon; comparison prose stays plain',async()=>{
  for(const text of ['<色/>','<:label />','<𐐀/>','<色 属性="plain > still an attribute" />','<:label lang="ar">caption']){
    await assert.rejects(observe(file([block(0,1,text)])),refusals('SUBRIP_TEXT_UNSUPPORTED'));
  }
  for(const text of ['α < β and γ > δ','x<γ and δ > y','The city: القاهرة','2 < 3 & 5 > 4']){
    assert.equal((await observe(file([block(0,1,text)]))).cues[0].text,text);
  }
});
