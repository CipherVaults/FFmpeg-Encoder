'use strict';
// Native parsing uses exact metadata extents. Never open a media file for
// writing or use coded payload as an atom scanner.
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { setImmediate: yieldToEventLoop } = require('node:timers/promises');
const { ToolError } = require('./process-runner.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');
const { INVENTORY } = require('./remux-native-inventory.cjs');
const ISO_TYPES=new Set(INVENTORY.filter(r=>r.container==='isobmff').map(r=>r.atom).filter(Boolean));
const FIELDS = ['dev','ino','size','nlink','mtimeNs','ctimeNs','birthtimeNs'];
const MATROSKA_READ_AHEAD_BYTES = 64 * 1024;
const MATROSKA_READ_BATCH = 1024;
const need = (v, text) => { if (!v) throw new ToolError('REMUX_NATIVE_STRUCTURE', text); };
async function readNativeMetadata({file,identity,maxRecords=20000,timeoutMs=120000,signal,family,seekRecords=false,completeContent,matroskaReadAheadMaxBytes,onMatroskaPacket,onContentProgress,onMatroskaCuePoint,onMatroskaCluster}) {
  need(Number.isSafeInteger(maxRecords)&&maxRecords>0&&Number.isSafeInteger(maxRecords*256+8388608), 'Invalid native metadata budget.');
  need(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&Number.isSafeInteger(Date.now()+timeoutMs), 'Invalid native metadata deadline.');
  if (completeContent !== undefined) need(['matroska', 'isobmff'].includes(family) && completeContent && identity?.canonicalPath === file
    && [completeContent.maxBytes, completeContent.maxElements, completeContent.maxNodes]
      .every(value => Number.isSafeInteger(value) && value > 0)
    && (completeContent.matroskaReadAhead !== true || family === 'matroska'),
    'A complete native observation needs a bound identity and a finite file size.');
  if (matroskaReadAheadMaxBytes !== undefined) need(family === 'matroska' && seekRecords && identity?.canonicalPath === file
    && Number.isSafeInteger(matroskaReadAheadMaxBytes) && matroskaReadAheadMaxBytes > 0,
  'Matroska read-ahead needs bound source identity and a finite file size.');
  if (onMatroskaPacket !== undefined) need(family === 'matroska' && seekRecords && completeContent
    && typeof onMatroskaPacket === 'function', 'Streaming native packets require a bounded complete Matroska observation.');
  if (onMatroskaCuePoint || onMatroskaCluster) need(onMatroskaPacket &&
    (!onMatroskaCuePoint || typeof onMatroskaCuePoint === 'function') && (!onMatroskaCluster || typeof onMatroskaCluster === 'function'),
  'Streaming native locators require the bounded complete packet walk.');
  const deadline=Date.now()+timeoutMs,limit=maxRecords*256+8388608;
  const stop=()=>{if(signal?.aborted)throw new ToolError('CANCELLED','Native metadata inspection cancelled.');
    if(Date.now()>deadline)throw new ToolError('REMUX_NATIVE_TIMEOUT','Native metadata inspection exceeded its deadline.');};stop();
  await assertOrdinaryPath(file);const named=await fs.lstat(file,{bigint:true}),handle=await fs.open(file,'r');
  let held = true;
  try{
    const before=await handle.stat({bigint:true});need(before.isFile()&&before.nlink===1n&&before.size>0n&&before.size<=BigInt(Number.MAX_SAFE_INTEGER)
      &&FIELDS.every(k=>before[k]===named[k])&&(!identity||FIELDS.filter(k=>k!=='nlink').every(k=>String(before[k])===identity[k])), 'Native metadata file identity changed.');
    if (completeContent && (!before.dev || !before.ino || before.size > BigInt(completeContent.maxBytes))) {
      throw new ToolError('REMUX_NATIVE_CONTENT_LIMIT', 'The complete native content read exceeds its bound or the file has no reliable identity.');
    }
    const fileBytes = Number(before.size);
    let bytesRead=0,count=0;const nodes=[],seenTypes=new Set();
    const typeCounts = completeContent ? new Map() : undefined;
    async function readExtent(buffer, start, length) {
      let offset = 0;
      while (offset < length) {
        const { bytesRead: fetched } = await handle.read(buffer, offset, length - offset, start + offset);
        stop();
        need(fetched > 0, 'Truncated native metadata.');
        offset += fetched;
      }
    }
    function chargeMetadataRead(at, length) {
      stop();
      need(Number.isSafeInteger(at) && Number.isSafeInteger(length) && at >= 0 && length >= 0 && length <= 65536
        && at + length <= fileBytes && (bytesRead += length) <= limit, 'Native metadata byte/extent budget exceeded.');
    }
    async function read(at, length) {
      chargeMetadataRead(at, length);
      const bytes = Buffer.alloc(length);
      await readExtent(bytes, at, length);
      return bytes;
    }
    function readAheadPass(page) {
      let pageStart = -1, pageEnd = -1, remaining = fileBytes, readsSinceYield = 0;
      // Serve only the charged extent and bound page fills to one file's
      // worth of bytes per pass even when a check jumps back to an old page.
      return async (at, length) => {
        need(held, 'Native metadata handle is closed.');
        chargeMetadataRead(at, length);
        if (++readsSinceYield === MATROSKA_READ_BATCH) {
          readsSinceYield = 0;
          await yieldToEventLoop();
          stop();
        }
        const bytes = Buffer.alloc(length);
        const end = at + length;
        for (let offset = at; offset < end;) {
          if (offset < pageStart || offset >= pageEnd) {
            const start = Math.floor(offset / page.length) * page.length;
            const pageLength = Math.min(page.length, fileBytes - start);
            if (pageLength > remaining) {
              await readExtent(bytes.subarray(offset - at), offset, end - offset);
              break;
            }
            remaining -= pageLength;
            await readExtent(page, start, pageLength);
            pageStart = start;
            pageEnd = start + pageLength;
          }
          const next = Math.min(end, pageEnd);
          page.copy(bytes, offset - at, offset - pageStart, next - pageStart);
          offset = next;
        }
        return bytes;
      };
    }
    const add=(type,body,end,path,parent)=>{
      need(++count<=(completeContent?.maxNodes ?? maxRecords*16+8192),'Native metadata element count exceeded.');
      if (family === 'isobmff' && completeContent) {
        need(count <= completeContent.maxElements, 'The complete file exceeds its native element limit.');
        typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
      }
      seenTypes.add(type);
      const node={type,body,end,path,parent,children:[]};if(parent)parent.children.push(node);nodes.push(node);return node;};
    const isoMasters=new Set(['moov','trak','mdia','minf','stbl','edts','tapt','dinf','udta','wave','mvex','moof','traf','mfra','tref','sinf','schi','iprp','ipco','ilst','sv3d','proj']);
    async function iso(start,end,depth,parent=null){need(depth<=12,'Native atom depth exceeded.');for(let at=start;at<end;){
      need(end-at>=8,'Truncated native atom header.');const h=await read(at,8);let n=BigInt(h.readUInt32BE()),size=8,type=h.toString('latin1',4,8),keyIndex=null;
      if(n===1n){need(end-at>=16,'Truncated extended native atom.');n=(await read(at+8,8)).readBigUInt64BE();size=16;}if(!n)n=BigInt(end-at);
      need(n>=BigInt(size)&&n<=BigInt(end-at),'Native atom exceeds its parent.');
      if(parent?.type==='ilst'&&h.readUInt32BE(4)<=4096){keyIndex=h.readUInt32BE(4);if(!keyIndex)throw new ToolError('REMUX_NATIVE_META_INDEX','Metadata item index zero is not a declared key.');type='mdta-item';}
      if(!ISO_TYPES.has(type))throw new ToolError('REMUX_NATIVE_UNCLASSIFIED','isobmff: unclassified native type '+JSON.stringify(type)+'; its playback meaning has not been verified.');
      const node=add(type,at+size,at+Number(n),(parent?.path||'')+'/'+type,parent);node.keyIndex=keyIndex;node.start=at;
      if(isoMasters.has(type))await iso(node.body,node.end,depth+1,node);
      else if(type==='meta'){
        // mov.c mov_read_meta finds hdlr after either no prefix (QuickTime)
        // or one FullBox word (ISO). Keep every child in the classified walk;
        // never scan past an unlisted child while searching for a handler.
        const length=node.end-node.body;
        if(length){need(length>=4,'Truncated native meta framing.');const head=await read(node.body,Math.min(length,12));
          const raw=head.length>=8&&head.toString('latin1',4,8)==='hdlr',prefixed=head.length>=12&&head.toString('latin1',8,12)==='hdlr';
          const prefix=!raw&&(prefixed||head.readUInt32BE(0)===0)?4:0;
          await iso(node.body+prefix,node.end,depth+1,node);
        }
      }
      else if(type==='stsd'||type==='dref'){need(node.end-node.body>=8,'Truncated native entry table.');await iso(node.body+8,node.end,depth+1,node);}
      else if(parent?.type==='ilst'&&!['free','skip','wide'].includes(type))await iso(node.body,node.end,depth+1,node);
      else if(parent?.type==='stsd'){
        const track=ancestor(node,'trak'),handler=track&&nodes.find(n=>ancestor(n,'trak')===track&&n.type==='hdlr'&&n.parent?.type==='mdia');
        // Sample-entry framing is defined by its registered type. Do not use
        // minf's QuickTime data-reference handler, or depend on mdia child order.
        const kind=['avc1','avc3','hvc1','hev1','av01','vp09','mp4v'].includes(type)?'vide':
          ['mp4a','alac','Opus','fLaC','ac-3','ec-3'].includes(type)?'soun':
          handler&&handler.end-handler.body>=12?(await read(handler.body+8,4)).toString('ascii'):null;
        let prefix=kind==='vide'?78:kind==='soun'?28:null;
        if(kind==='soun'){need(node.end-node.body>=28,'Truncated native sound entry.');const version=(await read(node.body+8,2)).readUInt16BE();need([0,1,2].includes(version),'Unknown native sound-entry version.');prefix=[28,44,64][version];}
        if(prefix!==null){need(node.end-node.body>=prefix,'Truncated native sample entry.');await iso(node.body+prefix,node.end,depth+1,node);}
      }
      // Data payloads remain leaves. Numeric item IDs are a declared key-index
      // family, validated against keys by the native metadata comparison.
      at=node.end;
    }}
    let ebmlWalk, readPacketHeaders;
    if(family==='isobmff')await iso(0,Number(before.size),0);
    else if(family==='matroska'){
      let elements = 0;
      const seen = typeCounts ? { add(type) {
        need(++elements <= completeContent.maxElements, 'The complete file exceeds its native element limit.');
        seenTypes.add(type); typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
      } } : seenTypes;
      const readAheadBound = completeContent?.matroskaReadAhead === true ? completeContent.maxBytes : matroskaReadAheadMaxBytes;
      const canPrefetch = readAheadBound && before.dev && before.ino && fileBytes <= readAheadBound;
      const page = canPrefetch ? Buffer.alloc(Math.min(fileBytes, MATROSKA_READ_AHEAD_BYTES)) : null;
      const walkingRead = page ? readAheadPass(page) : read;
      ebmlWalk=await require('./remux-ebml-reader.cjs').walkMatroskaMetadata({end:fileBytes,maxRecords,read:walkingRead,add,seenTypes:seen,stop,seekRecords,
        ...(onMatroskaPacket ? { onPacket: packet => onMatroskaPacket(packet, { nodes, read: walkingRead }) } : {}),
        ...(onMatroskaCuePoint ? { onCuePoint: point => onMatroskaCuePoint(point, walkingRead) } : {}),
        onCluster: onMatroskaCluster});
      // Packet header corroboration runs later, after the walk is done. It
      // reuses the page with a fresh bound and its own sequential access phase.
      if (page && matroskaReadAheadMaxBytes !== undefined) readPacketHeaders = readAheadPass(page);
    }
    else need(false,'Unknown native metadata family.');
    let contentSha256;
    if (completeContent) {
      // Hash the complete file through the same held handle as the native walk.
      // Payload bytes are streamed independently of the bounded metadata reads.
      const digest = createHash('sha256'), scratch = Buffer.alloc(Math.min(Number(before.size), 1024 * 1024));
      for (let offset = 0; offset < Number(before.size);) {
        stop();
        const { bytesRead } = await handle.read(scratch, 0, Math.min(scratch.length, Number(before.size) - offset), offset);
        need(bytesRead > 0, 'Truncated complete native file read.');
        digest.update(scratch.subarray(0, bytesRead));
        offset += bytesRead;
        onContentProgress?.(offset);
      }
      contentSha256 = digest.digest('hex');
    }
    // An opted-in complete walk can bind each declared coded packet to
    // its physical bytes. Do not raise the metadata or per-read limits.
    let digestPacket;
    if (completeContent?.packetDigests === true) {
      const block = Buffer.alloc(65536);
      let remaining = fileBytes, busy = false;
      digestPacket = async (start, size, prefix) => {
        stop();
        need(!busy && Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(size)
          && size > 0 && start <= fileBytes - size && size <= remaining, 'Invalid complete packet read.');
        remaining -= size;
        busy = true;
        try {
          const digest = createHash('sha256');
          if (prefix !== undefined) {
            need(family === 'matroska' && Buffer.isBuffer(prefix) && prefix.length <= 129, 'Invalid AV1 sequence prefix.');
            digest.update(prefix);
          }
          for (let at = 0; at < size; at += block.length) {
            const chunk = block.subarray(0, Math.min(block.length, size - at));
            await readExtent(chunk, start + at, chunk.length);
            digest.update(chunk);
          }
          return digest.digest('hex');
        } finally { busy = false; }
      };
    }
    const result=await arguments[0].withMetadata({nodes,seenTypes,typeCounts,read,readPacketHeaders,bytesRead:()=>bytesRead,stop,ebmlWalk,fileBytes:Number(before.size),maxRecords,contentSha256,
      ...(digestPacket ? { digestPacket } : {})});
    if (completeContent) await assertOrdinaryPath(file);
    stop();const after=await handle.stat({bigint:true}),namedAfter=await fs.lstat(file,{bigint:true});need(FIELDS.every(k=>before[k]===after[k]&&after[k]===namedAfter[k]),'Native metadata changed during inspection.');
    // Read callbacks cannot outlive the identity-bound handle. Consumers run
    // inside withMetadata; no writable or unbranded file capability is exposed.
    return result;
  }finally{held = false;await handle.close();}
}
function ancestor(node,type){for(let p=node.parent;p;p=p.parent)if(p.type===type)return p;return null;}
module.exports={readNativeMetadata,ancestor};
