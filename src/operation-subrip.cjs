'use strict';

// Read one explicitly selected S_TEXT/UTF8 track. Cue text and native clocks
// stay bound to complete bytes before any clipping or stage comparison.
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { walkMatroskaMetadata } = require('./remux-ebml-reader.cjs');
const { MATROSKA_SCHEMA } = require('./remux-native-inventory.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { readFileStamp, sameStamp } = require('./source-identity.cjs');
const { resolveTimeRange } = require('./operation-contract.cjs');

const LIMITS = Object.freeze({ sourceBytes: 4 * 1024 * 1024, elements: 65536, metadata: 16384,
  packets: 32768, tracks: 32, cues: 4096, cueBytes: 16384, textBytes: 512 * 1024 });
const MAX_COMPLETE_FILE_BYTES = 512 * 1024 * 1024;
const WINDOWS_SUBRIP_FAMILY = 'windows-91-subrip-range-v1';
const NATIVE_CODECS = Object.freeze({ h264: [1n, 'V_MPEG4/ISO/AVC'], hevc: [1n, 'V_MPEGH/ISO/HEVC'],
  flac: [2n, 'A_FLAC'], subrip: [17n, 'S_TEXT/UTF8'] });
const observations = new WeakSet();
const clipSources = new WeakMap();
const fileRangePlans = new WeakMap();
const fail = (code,message) => { throw Object.assign(new Error(message),{code:'SUBRIP_'+code}); };
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};
const utf8 = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
function decode(bytes,code) {
  try { return utf8.decode(bytes); } catch { fail(code,'Invalid UTF-8 in subtitle evidence.'); }
}
// XML 1.0 NameStartChar / NameChar (W3C 2.3) include colon, non-Latin
// letters, and supplementary code points. Only match tag-shaped tokens,
// not spaced comparison prose. This does not parse or interpret XML.
const xmlNameStart = String.raw`:A-Z_a-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02ff\u0370-\u037d\u037f-\u1fff\u200c-\u200d\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}`;
const xmlName = `[${xmlNameStart}][${xmlNameStart}0-9.\\-\\u00b7\\u0300-\\u036f\\u203f-\\u2040]*`;
const xmlWs = String.raw`[\t\r\n ]`;
const xmlTag = new RegExp(`<${xmlName}(?:${xmlWs}+${xmlName}${xmlWs}*=${xmlWs}*(?:"[^"<]*"|'[^'<]*'))*${xmlWs}*/?>`,'u');
function cueText(bytes) {
  const text = decode(bytes,'TEXT_UNSUPPORTED');
  // Preserve ordinary comparison signs, ampersands, multilingual prose and
  // CRLF/LF exactly. No HTML/entity, ASS override, MicroDVD styling, blank
  // separator line or position-control interpretation is established here.
  if (!text.trim() || /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\ufeff]/u.test(text)
      || /\r(?!\n)|(?:^|\n)[ \t]*(?:\r?\n|$)/u.test(text)
      || xmlTag.test(text) || /<\s*[/!?A-Za-z_][^<>]*>|<\/?\d+[^<>]*>|\{\s*(?:\\|[A-Za-z]:)|\\[Nnh]|&(?:#[xX]?\w+|[A-Za-z]\w*);/u.test(text)) {
    fail('TEXT_UNSUPPORTED','A subtitle cue is not in the verified plain-text envelope.');
  }
  return text;
}
const clusterNames = new Set(['Cluster','Timestamp','Position','PrevSize','SimpleBlock','BlockGroup','Block','BlockDuration','ReferenceBlock']);
const unsupportedCluster = new Set(MATROSKA_SCHEMA.filter(e=>e.path.includes('\\Cluster') && !clusterNames.has(e.name)).map(e=>e.id));
const trackFields = new Set(['CRC-32','Void','TrackNumber','TrackUID','TrackType','CodecID','Name','Language','LanguageBCP47',
  'FlagEnabled','FlagDefault','FlagForced','FlagOriginal','FlagHearingImpaired','FlagVisualImpaired','FlagTextDescriptions',
  'FlagCommentary','FlagLacing','MaxBlockAdditionID']);
const infoFields = new Set(['CRC-32','Void','TimestampScale','MuxingApp','WritingApp','SegmentUUID','Duration','DateUTC','Title']);

// The caller must obtain expectedSha256 from its own held-source/selection
// boundary. A matching self-supplied hash is content consistency, not proof
// of pathname identity, provenance, cancellation, or playback readiness.
// Primitive canonical base64 avoids mutable buffers/getters across awaits.
async function observeSubRip(snapshotBase64,expectedSha256,trackNumber) {
  if (typeof snapshotBase64 !== 'string' || !snapshotBase64.length) fail('SNAPSHOT_INVALID','Expected immutable base64 source bytes.');
  if (snapshotBase64.length > 4*Math.ceil(LIMITS.sourceBytes/3)) fail('LIMIT','Source exceeds the bounded component snapshot.');
  const file = Buffer.from(snapshotBase64,'base64');
  if (file.length > LIMITS.sourceBytes) fail('LIMIT','Source exceeds the bounded component snapshot.');
  if (file.toString('base64') !== snapshotBase64) fail('SNAPSHOT_INVALID','Subtitle snapshot is not canonical base64.');
  const sourceSha256 = createHash('sha256').update(file).digest('hex');
  if (sourceSha256 !== expectedSha256) fail('SOURCE_CHANGED','Subtitle source does not match the expected byte identity.');
  const nodes = [], typeCounts = new Map();
  let nElements=0;
  const read = (at, size) => file.subarray(at, at + size);
  const walk = await walkMatroskaMetadata({
    end:file.length, maxRecords:LIMITS.packets, seekRecords:true, stop(){},
    read,
    add(type,body,end,path,parent) {
      if (nodes.length>=LIMITS.metadata) fail('LIMIT','Too many Matroska metadata elements.');
      const node={type,body,end,path,parent,children:[]}; nodes.push(node); if(parent) parent.children.push(node); return node;
    },
    seenTypes:{add(type) {
      if (++nElements>LIMITS.elements) fail('LIMIT','Too many Matroska elements in the complete source.');
      typeCounts.set(type,(typeCounts.get(type)||0)+1);
    }},
  });
  return interpretSubRip({ sourceSha256, trackNumber, nodes, typeCounts, walk, read, stop() {} });
}

async function observeSubRipFile({ file, identity, trackNumber, videoTrackNumber, streams, expectedSha256, signal, timeoutMs }) {
  if (signal?.aborted) throw Object.assign(new Error('Subtitle observation cancelled.'), { code: 'CANCELLED' });
  const current = await readFileStamp(file);
  if (!sameStamp(current, identity)) fail('SOURCE_CHANGED', 'The Matroska file no longer matches its selected identity.');
  return readNativeMetadata({ file: current.canonicalPath, identity: current,
    completeContent: { maxBytes: MAX_COMPLETE_FILE_BYTES, maxElements: LIMITS.elements, maxNodes: LIMITS.metadata },
    maxRecords: LIMITS.packets, family: 'matroska', seekRecords: true, signal, timeoutMs,
    async withMetadata({ fileBytes, contentSha256, nodes, typeCounts, ebmlWalk, read, stop }) {
      if (expectedSha256 !== undefined && expectedSha256 !== contentSha256)
        fail('SOURCE_CHANGED', 'The complete native read no longer matches the expected SHA-256.');
      return interpretSubRip({ sourceSha256: contentSha256, fileBytes, trackNumber, videoTrackNumber, streams,
        nodes, typeCounts, walk: ebmlWalk, read, stop });
    } });
}

async function interpretSubRip({ sourceSha256, fileBytes, trackNumber, videoTrackNumber, streams, nodes, typeCounts, walk, read, stop }) {
  if (streams === undefined && (typeof trackNumber !== 'string' || !/^[1-9]\d{0,19}$/.test(trackNumber))) fail('TRACK_INVALID','Expected an exact native Matroska track number.');
  function one(parent,name,code,required=false) {
    const found=parent.children.filter(n=>n.name===name);
    if (found.length>1 || (required&&!found.length)) fail(code,'A required or unique '+name+' field is missing or ambiguous.');
    return found[0];
  }
  async function number(node,code) {
    const size=node.end-node.body;
    if (size<1 || size>8) fail(code,'Invalid native integer width.');
    return BigInt('0x'+(await read(node.body,size)).toString('hex'));
  }
  async function label(node,code,max) {
    if (node.end-node.body>max) fail('LIMIT','Subtitle metadata exceeds the bounded text limit.');
    return decode(await read(node.body,node.end-node.body),code);
  }
  const roots=nodes.filter(node=>!node.parent);
  const doc={children:roots}, header=one(doc,'EBML','CONTAINER_UNSUPPORTED',true), segment=one(doc,'Segment','CONTAINER_UNSUPPORTED',true);
  if (roots.indexOf(header)>roots.indexOf(segment) || await label(one(header,'DocType','CONTAINER_UNSUPPORTED',true),'CONTAINER_UNSUPPORTED',32)!=='matroska')
    fail('CONTAINER_UNSUPPORTED','Only native Matroska subtitle packets are observed.');
  for (const [key,maximum] of [['EBMLReadVersion',1n],['DocTypeReadVersion',4n],['EBMLMaxIDLength',4n],['EBMLMaxSizeLength',8n]]) {
    const f=one(header,key,'CONTAINER_UNSUPPORTED');if(f){const x=await number(f,'CONTAINER_UNSUPPORTED');if(x<1n||x>maximum)fail('CONTAINER_UNSUPPORTED','Unsupported Matroska reader declaration.');}
  }
  if (header.children.some(n=>!['CRC-32','Void','EBMLVersion','EBMLReadVersion','EBMLMaxIDLength','EBMLMaxSizeLength','DocType','DocTypeVersion','DocTypeReadVersion'].includes(n.name))
      || segment.children.some(n=>!['CRC-32','Void','Info','Tracks','SeekHead','Cues','Tags','Cluster','Attachments'].includes(n.name)))
    fail('TIMELINE_UNSUPPORTED','Linked, chapter-driven or extended presentation has no verified subtitle clock here.');
  const info=one(segment,'Info','CLOCK_INVALID',true);
  if (info.children.some(n=>!infoFields.has(n.name))) fail('TIMELINE_UNSUPPORTED','Non-local segment controls are unverified.');
  const scaleNode=one(info,'TimestampScale','CLOCK_INVALID'), scale=scaleNode?await number(scaleNode,'CLOCK_INVALID'):1000000n;
  if (!scale || segment.children.some(n=>n.name==='Cluster'&&n.blocksSeen&&n.timestamp===undefined)) fail('CLOCK_INVALID','Native packet clock is missing or zero.');
  const total = type => typeCounts.get(type) || 0;
  if (total('0xa0')!==total('0xa1') || (total('0xa1')+total('0xa3'))!==walk.packets.length || [...typeCounts.keys()].some(t=>unsupportedCluster.has(t)))
    fail('PACKET_UNSUPPORTED','Block grouping or supplemental packet presentation cannot be applied safely.');

  const entries=one(segment,'Tracks','TRACK_INVALID',true).children.filter(n=>n.name==='TrackEntry');
  if (entries.length>LIMITS.tracks) fail('LIMIT','Too many tracks in the bounded observation.');
  if (streams && (streams.length !== entries.length || streams.length < 2 || streams.length > 3))
    fail('TRACK_INVALID', 'The complete native track set must match the inspected Matroska streams.');
  const numbers=new Set(), uids=new Set(), nativeKinds=[]; let entry,uid,video;
  for (const [index,t] of entries.entries()) {
    const n=(await number(one(t,'TrackNumber','TRACK_INVALID',true),'TRACK_INVALID')).toString();
    const id=(await number(one(t,'TrackUID','TRACK_INVALID',true),'TRACK_INVALID')).toString();
    if(n==='0'||id==='0'||numbers.has(n)||uids.has(id)) fail('TRACK_INVALID','Native track identity is ambiguous.');
    if (streams) {
      const stream=streams[index], codec=NATIVE_CODECS[stream.codec_name];
      const kind=await number(one(t,'TrackType','TRACK_INVALID',true),'TRACK_INVALID');
      if (!codec || stream.index!==index || kind!==codec[0] || await label(one(t,'CodecID','TRACK_INVALID',true),'TRACK_INVALID',64)!==codec[1]
          || stream.id!==undefined && stream.id!=='N/A' && (!/^(?:[1-9]\d{0,19}|0x[0-9a-f]{1,16})$/i.test(stream.id) || BigInt(stream.id)!==BigInt(n)))
        fail('TRACK_INVALID', 'The inspected stream and its ordered native Matroska track disagree.');
      if (kind===1n) videoTrackNumber=n;
      if (kind===17n) trackNumber=n;
      nativeKinds.push(kind);
    }
    numbers.add(n);uids.add(id); if(n===trackNumber){entry=t;uid=id;}
    if(n===videoTrackNumber)video={number:n,uid:id,entry:t};
    if(!streams&&videoTrackNumber!==undefined)nativeKinds.push(await number(one(t,'TrackType','TRACK_INVALID',true),'TRACK_INVALID'));
  }
  if (!entry || walk.blockTrackIds.some(n=>!numbers.has(n))) fail('TRACK_INVALID','A native track reference does not resolve.');
  if (await number(one(entry,'TrackType','TRACK_INVALID',true),'TRACK_INVALID')!==17n
      || await label(one(entry,'CodecID','TRACK_INVALID',true),'TRACK_INVALID',64)!=='S_TEXT/UTF8')
    fail('CODEC_UNSUPPORTED','Only plain SubRip is observed; styled ASS/SSA, bitmap and other codecs are not transformed.');
  if (entry.children.some(n=>!trackFields.has(n.name))) fail('TRACK_CONTROL','Unverified subtitle codec, timing or track controls.');
  function scalar(name,fallback) {const n=one(entry,name,'TRACK_CONTROL');return n?number(n,'TRACK_CONTROL'):fallback;}
  async function flag(name,defaultValue) {
    const value=await scalar(name,BigInt(defaultValue)); if(value!==0n&&value!==1n)fail('TRACK_CONTROL','Invalid subtitle disposition.');return value===1n;
  }
  if (!await flag('FlagEnabled',1) || await scalar('MaxBlockAdditionID',0n)!==0n) fail('TRACK_CONTROL','Disabled or supplemental subtitle presentations are unverified.');
  await flag('FlagLacing',1); // capability alone is not an actually laced packet.
  function trackText(key,max,fallback) {const n=one(entry,key,'TRACK_CONTROL');return n?label(n,'TRACK_CONTROL',max):fallback;}
  const language=await trackText('Language',64,'eng'), languageBCP47=await trackText('LanguageBCP47',128,null), name=await trackText('Name',512,null);
  if (!/^[a-z]{3}$/.test(language) || (languageBCP47!==null && !/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(languageBCP47))
      || (name!==null && /[\u0000-\u001f\u007f]/u.test(name))) fail('TRACK_CONTROL','Unsupported track language or name.');
  if (languageBCP47!==null) {
    try { Intl.getCanonicalLocales(languageBCP47); } catch { fail('TRACK_CONTROL','Malformed or unsupported BCP 47 subtitle language.'); }
  }
  // BCP 47 takes precedence over the legacy field; do not normalize either.
  const track={number:trackNumber,uid,codec:'S_TEXT/UTF8',language,languageBCP47,effectiveLanguage:languageBCP47??language,name,default:await flag('FlagDefault',1),forced:await flag('FlagForced',0),
    original:await flag('FlagOriginal',0),hearingImpaired:await flag('FlagHearingImpaired',0),visualImpaired:await flag('FlagVisualImpaired',0),
    descriptions:await flag('FlagTextDescriptions',0),commentary:await flag('FlagCommentary',0)};
  const cues=[];let bytes=0,previous=null;
  for(const p of walk.packets){
    if(p.trackId!==trackNumber)continue;
    const length=p.end-p.body;
    if(cues.length>=LIMITS.cues || length>LIMITS.cueBytes || (bytes+=length)>LIMITS.textBytes) fail('LIMIT','Complete subtitle evidence exceeds its bounded budget.');
    if(p.lacing || !p.key || p.discardable || p.duration===null || BigInt(p.duration)<=0n) fail('PACKET_UNSUPPORTED','Each cue requires its own plain block and exact positive duration.');
    const start=BigInt(p.pts);if(previous!==null&&start<previous)fail('ORDER_UNSUPPORTED','Subtitle cues must already be in presentation order.');
    stop(); previous=start; cues.push({ordinal:p.ordinal,startTicks:p.pts,endTicks:String(start+BigInt(p.duration)),text:cueText(await read(p.body,length))});
  }
  let videoTimeline;
  if (videoTrackNumber !== undefined) {
    const code = 'VIDEO_TIMELINE';
    if (!video || video.number === trackNumber || await number(one(video.entry,'TrackType',code,true),code) !== 1n)
      fail(code, 'A separate selected native video track is required for the subtitle range.');
    if (nativeKinds.filter(kind=>kind===1n).length!==1 || nativeKinds.filter(kind=>kind===17n).length!==1)
      fail(code, 'This range needs one unambiguous native video track and one native subtitle track.');
    const codec = await label(one(video.entry,'CodecID',code,true),code,64);
    if (!['V_MPEG4/ISO/AVC','V_MPEGH/ISO/HEVC'].includes(codec)) fail(code, 'The video codec needs a verified Matroska presentation clock.');
    const blocked = ['TrackTimestampScale', 'TrackOffset', 'CodecDelay', 'SeekPreRoll', 'ContentEncodings'];
    if (video.entry.children.some(node=>blocked.includes(node.name))) fail(code, 'The video track changes the native Segment presentation clock.');
    const enabled = one(video.entry,'FlagEnabled',code);
    if (enabled && await number(enabled,code) !== 1n) fail(code, 'The selected video track is disabled.');
    const stepNs = await number(one(video.entry,'DefaultDuration',code,true),code);
    if (stepNs < 1n || stepNs % scale) fail(code, 'The video frame interval is not exact on the native Segment grid.');
    const positions = [];
    for (const packet of walk.packets) if (packet.trackId === video.number) {
      stop();
      if (packet.lacing || packet.discardable || packet.end <= packet.body
          || packet.duration !== null && BigInt(packet.duration) * scale !== stepNs)
        fail(code, 'A selected video block has an unverified presentation interval.');
      positions.push(BigInt(packet.pts) * scale);
    }
    positions.sort((left,right)=>left<right?-1:left>right?1:0);
    if (!positions.length || positions.some((value,index)=>index>0&&value-positions[index-1]!==stepNs))
      fail(code, 'The complete video timeline contains a gap, duplicate time or changing frame interval.');
    const startNs = positions[0], endNs = positions.at(-1) + stepNs;
    videoTimeline = { trackNumber:video.number, trackUid:video.uid, codec, count:positions.length,
      startNs:String(startNs), endNs:String(endNs), stepNs:String(stepNs) };
  }
  const result=freeze({sourceSha256,track,timestampScaleNs:String(scale),cues,
    ...(fileBytes === undefined ? {} : { fileBytes }), ...(videoTimeline ? { videoTimeline } : {})});
  observations.add(result); return result;
}

// Accept only this module's fully inspected observations, never caller-built
// cue arrays. Rational seconds on the native Segment clock, not display time.
// Output has millisecond ticks (the SubRip time grid); refuse any surviving
// rebased edge not exactly representable, instead of silently rounding.
function clipSubRip(observation,currentSourceSha256,startSeconds,endSeconds) {
  if (!observations.has(observation)) fail('OBSERVATION_INVALID','Expected an original bounded subtitle observation.');
  if (currentSourceSha256!==observation.sourceSha256) fail('SOURCE_CHANGED','The held source no longer matches the subtitle observation.');
  function rational(s) {
    if(typeof s!=='string'||s.length>82||!/^(-?\d{1,40})\/([1-9]\d{0,39})$/.test(s)) fail('RANGE_INVALID','Expected bounded exact numerator/denominator seconds.');
    const [n,d]=s.split('/').map(BigInt);return {n,d};
  }
  const cmp=(a,b)=>a.n*b.d-b.n*a.d, start=rational(startSeconds), end=rational(endSeconds);
  if(cmp(end,start)<=0n)fail('RANGE_INVALID','Expected a nonempty start-inclusive/end-exclusive interval.');
  const scale=BigInt(observation.timestampScaleNs), time=t=>({n:BigInt(t)*scale,d:1000000000n});
  function outputMs(t) {
    const n=cmp(t,start)*1000n,d=t.d*start.d;
    if(n%d)fail('BOUNDARY_INEXACT','A surviving subtitle boundary is not exactly representable in output milliseconds.');
    return String(n/d);
  }
  const cues=[],clipped=[],omitted=[];
  for(const c of observation.cues){
    const s=time(c.startTicks),e=time(c.endTicks);
    if(cmp(e,start)<=0n || cmp(s,end)>=0n){omitted.push(c.ordinal);continue;}
    const left=cmp(s,start)<0n,right=cmp(e,end)>0n;
    if(left||right)clipped.push({ordinal:c.ordinal,start:left,end:right});
    cues.push({ordinal:c.ordinal,startMs:outputMs(left?start:s),endMs:outputMs(right?end:e),text:c.text});
  }
  const clip = freeze({sourceSha256:observation.sourceSha256,track:observation.track,timeBase:'1/1000',cues,clipped,omitted});
  clipSources.set(clip, observation);
  return clip;
}

function ebmlElement(id, body) {
  let width = 1;
  const size = BigInt(body.length);
  while (size >= (1n << BigInt(7 * width)) - 1n) width++;
  let encoded = size | (1n << BigInt(7 * width));
  const bytes = Buffer.alloc(width);
  for (let index = width - 1; index >= 0; index--) {
    bytes[index] = Number(encoded & 255n);
    encoded >>= 8n;
  }
  return Buffer.concat([Buffer.from(id, 'hex'), bytes, body]);
}

function ebmlNumber(id, number) {
  const hex = BigInt(number).toString(16);
  return ebmlElement(id, Buffer.from(hex.length % 2 ? '0' + hex : hex, 'hex'));
}

function requireCarrierSource(clip, currentSourceSha256) {
  const source = clipSources.get(clip);
  if (!source) fail('CLIP_INVALID', 'Expected an original bounded subtitle clip.');
  if (currentSourceSha256 !== source.sourceSha256) fail('SOURCE_CHANGED', 'The current source does not match the subtitle clip.');
  if (!clip.cues.length) fail('CARRIER_EMPTY', 'An empty subtitle carrier has not been qualified.');
  return source;
}

// A binary, subtitle-only input retains payloads that FFmpeg's SRT demuxer
// can reinterpret as timestamps, normalize or deduplicate. The carrier is
// a temporary input, with source metadata and final output proof owned by
// its eventual caller. It grants no workbench admission or execution.
function buildSubRipRangeCarrier(clip, currentSourceSha256) {
  const source = requireCarrierSource(clip, currentSourceSha256);

  const master = (id, children) => ebmlElement(id, Buffer.concat(children));
  const text = (id, value) => ebmlElement(id, Buffer.from(value, 'utf8'));
  const header = master('1a45dfa3', [ebmlNumber('4286', 1), ebmlNumber('42f7', 1), ebmlNumber('42f2', 4),
    ebmlNumber('42f3', 8), text('4282', 'matroska'), ebmlNumber('4287', 4), ebmlNumber('4285', 2)]);
  const info = master('1549a966', [ebmlNumber('2ad7b1', 1000000),
    text('4d80', 'FFmpeg Encoder'), text('5741', 'FFmpeg Encoder')]);
  const tracks = master('1654ae6b', [master('ae', [ebmlNumber('d7', 1), ebmlNumber('73c5', 1),
    ebmlNumber('83', 17), ebmlNumber('9c', 0), text('86', 'S_TEXT/UTF8')])]);
  const clusters = clip.cues.map(cue => {
    const start = BigInt(cue.startMs), end = BigInt(cue.endMs);
    if (end * 1000000n > 0x7fff_ffff_ffff_ffffn) fail('CARRIER_CLOCK', 'The rebased subtitle exceeds the signed nanosecond clock.');
    // Track number 1, relative time 0, and no lacing or other block flags.
    const block = ebmlElement('a1', Buffer.concat([Buffer.from([0x81, 0, 0, 0]), Buffer.from(cue.text, 'utf8')]));
    return master('1f43b675', [ebmlNumber('e7', start), master('a0', [block, ebmlNumber('9b', end - start)])]);
  });
  const bytes = Buffer.concat([header, master('18538067', [info, tracks, ...clusters])]);
  const byOriginal = new Map(source.cues.map(cue => [cue.ordinal, cue]));
  const byClipped = new Map(clip.cues.map(cue => [cue.ordinal, cue]));
  const changes = clip.clipped.map(change => {
    const before = byOriginal.get(change.ordinal), after = byClipped.get(change.ordinal);
    return { ...change,
      original: { startTicks: before.startTicks, endTicks: before.endTicks, timestampScaleNs: source.timestampScaleNs },
      output: { startMs: after.startMs, endMs: after.endMs } };
  });
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex'), changes: freeze(changes) };
}

// Compare independently observed native output to the original clip. The
// caller owns source/output handles and the output-track mapping. Container
// track numbers and UIDs can change when the two inputs are muxed together.
function verifySubRipRangeTranscript(clip, currentSourceSha256, staged, stagedSha256) {
  const source = requireCarrierSource(clip, currentSourceSha256);
  if (!observations.has(staged) || staged.sourceSha256 !== stagedSha256)
    fail('OUTPUT_UNBOUND', 'Expected a native subtitle observation bound to the current stage.');

  const metadataKeys = Object.keys(source.track).filter(key => key !== 'number' && key !== 'uid');
  if (metadataKeys.some(key => staged.track[key] !== source.track[key]))
    fail('OUTPUT_TRACK', 'The staged subtitle track changed its language, name, codec or disposition.');
  if (staged.cues.length !== clip.cues.length)
    fail('OUTPUT_COUNT', 'The staged subtitle event count differs from the prepared clip.');
  const scale = BigInt(staged.timestampScaleNs);
  for (const [i, expected] of clip.cues.entries()) {
    const actual = staged.cues[i];
    if (BigInt(actual.startTicks) * scale !== BigInt(expected.startMs) * 1000000n
        || BigInt(actual.endTicks) * scale !== BigInt(expected.endMs) * 1000000n)
      fail('OUTPUT_CLOCK', 'A staged subtitle interval differs from the prepared clip at cue ' + (i + 1) + '.');
    if (actual.text !== expected.text) fail('OUTPUT_TEXT', 'The staged subtitle text differs from the prepared clip at cue ' + (i + 1) + '.');
  }
  return freeze({ sourceSha256: source.sourceSha256, stagedSha256, stageTrackNumber: staged.track.number,
    cueCount: staged.cues.length, clippedOrdinals: clip.clipped.map(cue => cue.ordinal), omittedOrdinals: [...clip.omitted] });
}

async function prepareSubRipFileRange({ file, identity, trackNumber, videoTrackNumber, streams, range, probeFingerprint, signal }) {
  if (!range || (!videoTrackNumber&&!streams)) fail('RANGE_INVALID', 'A subtitle export needs a Time Range and one selected native video track.');
  const selected = { file, identity: { ...identity }, trackNumber, videoTrackNumber,
    ...(streams?{streams:streams.map(({index,codec_name,id})=>({index,codec_name,id}))}:{}) };
  const source = await observeSubRipFile({ ...selected, signal });
  const timeline = source.videoTimeline;
  if (!timeline) fail('VIDEO_TIMELINE','The selected file has no native video timeline.');
  const known = value => ({ state: 'known', value });
  const resolved = resolveTimeRange({ timeline: {
    timeBase: known({ numerator: '1', denominator: '1000000000' }), startPts: known(timeline.startNs),
    durationTicks: known(String(BigInt(timeline.endNs) - BigInt(timeline.startNs))),
  } }, range);
  const rational = time => `${time.numerator}/${time.denominator}`;
  const clip = clipSubRip(source, source.sourceSha256, rational(resolved.absoluteStart), rational(resolved.absoluteEnd));
  const stepNs = BigInt(timeline.stepNs);
  const requestedOffset = BigInt(resolved.resolved.startUs) * 1000n;
  const requestedEnd = BigInt(resolved.resolved.endUs) * 1000n;
  const first = (requestedOffset + stepNs - 1n) / stepNs, afterLast = (requestedEnd + stepNs - 1n) / stepNs;
  if (afterLast <= first) fail('VIDEO_TIMELINE', 'The requested subtitle range contains no native video frame.');
  const videoOutput = { count:Number(afterLast-first), startNs:String(first*stepNs-requestedOffset),
    endNs:String(afterLast*stepNs-requestedOffset), stepNs:String(stepNs) };
  const { sha256, changes } = buildSubRipRangeCarrier(clip, source.sourceSha256);
  const plan = freeze({ range: resolved, videoTimeline: timeline, sourceSha256: source.sourceSha256, carrierSha256: sha256,
    videoOutput, subtitleTrack: source.track, cueCount: clip.cues.length, changes });
  fileRangePlans.set(plan, { selected, clip, probeFingerprint });
  return plan;
}

function requireFileRangePlan(plan) {
  const owned = fileRangePlans.get(plan);
  if (!owned) fail('RANGE_PLAN_INVALID', 'Use the original selected file’s prepared subtitle range.');
  return owned;
}

function buildSubRipFileRangeCarrier(plan) {
  const { clip } = requireFileRangePlan(plan);
  return buildSubRipRangeCarrier(clip, plan.sourceSha256);
}

function requireSubRipFileRangeBinding(plan, { input, range, probeFingerprint }) {
  const { selected, probeFingerprint: expected } = requireFileRangePlan(plan);
  if (selected.file !== input || typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)
      || expected !== probeFingerprint || !isDeepStrictEqual(plan.range.requested, range)) {
    fail('RANGE_PLAN_INVALID', 'The prepared subtitle range must match this source, inspected streams and requested interval.');
  }
}

async function requireCurrentSubRipFileRange(plan, signal) {
  const { selected } = requireFileRangePlan(plan);
  return observeSubRipFile({ ...selected, expectedSha256: plan.sourceSha256, signal });
}

async function verifySubRipFileRange({ plan, output, outputIdentity, trackNumber, videoTrackNumber, streams, expectedSha256, signal }) {
  const { selected, clip } = requireFileRangePlan(plan);
  if ((!videoTrackNumber&&!streams) || typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(expectedSha256)
      || !outputIdentity || selected.identity.dev === outputIdentity.dev && selected.identity.ino === outputIdentity.ino) {
    fail('OUTPUT_UNBOUND', 'Subtitle verification needs a separate output and its independent complete-file seal.');
  }
  const source = await requireCurrentSubRipFileRange(plan, signal);
  let stage;
  try { stage = await observeSubRipFile({ file: output, identity: outputIdentity, trackNumber, videoTrackNumber, streams, expectedSha256, signal }); }
  catch (error) {
    if (error.code === 'SUBRIP_SOURCE_CHANGED') fail('OUTPUT_UNBOUND', 'The subtitle stage no longer matches its independent file seal.');
    throw error;
  }
  if (!stage.videoTimeline || Object.keys(plan.videoOutput).some(key=>plan.videoOutput[key]!==stage.videoTimeline[key]))
    fail('OUTPUT_VIDEO_CLOCK', 'The staged native video grid does not match the selected presentation frames.');
  return verifySubRipRangeTranscript(clip, source.sourceSha256, stage, expectedSha256);
}

module.exports={observeSubRip,observeSubRipFile,clipSubRip,buildSubRipRangeCarrier,verifySubRipRangeTranscript,cueText,LIMITS,
  WINDOWS_SUBRIP_FAMILY,prepareSubRipFileRange,requireSubRipFileRangeBinding,requireCurrentSubRipFileRange,buildSubRipFileRangeCarrier,verifySubRipFileRange};
