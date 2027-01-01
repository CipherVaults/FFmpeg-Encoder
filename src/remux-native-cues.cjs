'use strict';
const {ToolError}=require('./process-runner.cjs'),{packetSync}=require('./remux-native-sync.cjs');
const fail=(field,why)=>{throw new ToolError('REMUX_NATIVE_'+(field==='BlockFlags'?'BLOCK_FLAGS':field.toUpperCase()),'Matroska '+field+': '+why);};
async function verifySegmentSeekHeads({meta,integer,hasCluster}) {
  const nodes=meta.nodes,all=type=>nodes.filter(n=>n.type===type);
  const one=(p,type,field)=>{const a=p.children.filter(n=>n.type===type);if(a.length!==1)fail(field,'required unique native index field is missing or duplicated.');return a[0];};
  const segments=all('0x18538067');if(segments.length!==1)fail('SeekHead','one segment is required for native seek offsets.');const segment=segments[0],top=segment.children;
  const seekHeads=all('0x114d9b74');
  let topByOffset=null;
  if(seekHeads.length){
    topByOffset=new Map();
    for(const n of top){const offset=BigInt(n.start-segment.body);if(!topByOffset.has(offset))topByOffset.set(offset,n);}
  }
  for(const head of seekHeads){const seeks=head.children.filter(n=>n.type==='0x4dbb');if(!seeks.length)fail('SeekHead','a native seek head must contain a seek entry.');
    for(const seek of seeks){if(seek.children.filter(n=>n.type==='0x53ab').length!==1||seek.children.filter(n=>n.type==='0x53ac').length!==1)fail('Seek','one ID and one position are required.');}
    for(const seek of seeks){
    const id=one(seek,'0x53ab','SeekID',true),position=await integer(one(seek,'0x53ac','SeekPosition'));if(id.end-id.body<1||id.end-id.body>4)fail('SeekID','invalid target element ID extent.');
    const bytes=await meta.read(id.body,id.end-id.body),type='0x'+bytes.toString('hex'),target=topByOffset.get(position);
    if (!target && hasCluster && await hasCluster(BigInt(segment.body) + position)) {
      if (type !== '0x1f43b675') fail('SeekID','does not name the element at its native seek position.');
    } else {
      if (!target) fail('SeekPosition','does not resolve to the start of a segment child.');
      if (target.type !== type) fail('SeekID','does not name the element at its native seek position.');
    }
  }}
  return { segment, top };
}

async function matroskaSeeking({meta,tracks,integer,subtitleIndexes=[]}){
  const selectedSubtitles=new Set(subtitleIndexes);
  const nodes=meta.nodes,all=type=>nodes.filter(n=>n.type===type),one=(p,type,field,required=false)=>{const a=p.children.filter(n=>n.type===type);if(a.length>1||required&&!a.length)fail(field,'required unique native index field is missing or duplicated.');return a[0];};
  const value=async(p,type,field,required=false,fallback=0n)=>{const n=one(p,type,field,required);return n?integer(n):fallback;};
  const { segment, top } = await verifySegmentSeekHeads({ meta, integer });
  const packets=meta.ebmlWalk.packets,byTrack=new Map(),keyPacketsByTrackAndCluster=new Map(),indexed=new Map(),trackById=new Map();
  for(const t of tracks){
    if(!byTrack.has(t.trackId)){byTrack.set(t.trackId,[]);keyPacketsByTrackAndCluster.set(t.trackId,new Map());}
    if(!indexed.has(t.trackId))indexed.set(t.trackId,new Set());
    if(!trackById.has(t.trackId))trackById.set(t.trackId,t);
  }
  for(const packet of packets){
    const trackPackets=byTrack.get(packet.trackId);
    if(!trackPackets)continue;
    trackPackets.push(packet);
    if(packet.key){
      const byCluster=keyPacketsByTrackAndCluster.get(packet.trackId);
      let clusterPackets=byCluster.get(packet.cluster);
      if(!clusterPackets){clusterPackets=[];byCluster.set(packet.cluster,clusterPackets);}
      clusterPackets.push(packet);
    }
  }
  for(const t of tracks){
    if(t.kind!=='video')continue;
    const p=byTrack.get(t.trackId);
    const privateNode=t.node.children.find(n=>n.type==='0x63a2');if(privateNode&&privateNode.end-privateNode.body>65536)fail('CodecPrivate','access-point configuration exceeds its explicit full-extent budget.');
    const config=privateNode?await meta.read(privateNode.body,privateNode.end-privateNode.body):null;
    for(const packet of p){if(packet.lacing)fail('BlockFlags','video lacing has no verified native packet ordinal mapping.');const coded=await packetSync({codec:t.stream.codec_name,config,read:meta.read,start:packet.body,end:packet.end,code:'REMUX_NATIVE_BLOCK_FLAGS',details:true});
      if(packet.key!==coded.key)fail('BlockFlags','keyframe declaration differs from the coded picture.');if(packet.discardable&&coded.reference!==false)fail('BlockFlags','discardable permission is not proved by a non-reference coded picture.');}
  }
  const cues=all('0x1c53bb6b');if(cues.length>1)fail('Cues','multiple cue tables have no unique seek selection.');
  const clusterByOffset=new Map();
  if(cues.length){
    for(const n of top){
      if(n.type!=='0x1f43b675')continue;
      const offset=BigInt(n.start-segment.body);
      if(!clusterByOffset.has(offset))clusterByOffset.set(offset,n);
    }
  }
  const previous=new Map();
  for(const table of cues)for(const point of table.children.filter(n=>n.type==='0xbb')){
    if(point.children.filter(n=>n.type==='0xb3').length!==1)fail('CuePoint','one cue time is required.');
    const time=await value(point,'0xb3','CueTime',true),positions=point.children.filter(n=>n.type==='0xb7');if(!positions.length)fail('CuePoint','no native track positions.');const pointTracks=new Set();
    for(const position of positions){if(position.children.filter(n=>n.type==='0xf7').length!==1||position.children.filter(n=>n.type==='0xf1').length!==1)fail('CueTrackPositions','one track and one cluster position are required.');
      const track=String(await value(position,'0xf7','CueTrack',true)),cluster=await value(position,'0xf1','CueClusterPosition',true),candidateTrack=trackById.get(track);
      if(!candidateTrack)fail('CueTrack','does not identify a native admitted track.');if(pointTracks.has(track))fail('CueTrackPositions','duplicate native cue track.');pointTracks.add(track);
      // Omitted audio still needs exact native locators, but contributes no
      // target seek coverage. Probe kind alone cannot authorize another native
      // TrackType. The measured selected SubRip track binds every cue below.
      const subtitle=selectedSubtitles.has(candidateTrack.index)&&candidateTrack.kind==='subtitle'&&candidateTrack.selected;
      if(candidateTrack.kind!=='video'&&!subtitle&&!(candidateTrack.kind==='audio'&&candidateTrack.selected===false
        &&await value(candidateTrack.node,'0x83','CueTrack',true)===2n))fail('CueTrack','non-video cue packet ordinals have no proved target index/trim mapping.');
      const clusterNode=clusterByOffset.get(cluster);if(!clusterNode)fail('CueClusterPosition','does not resolve to the start of a cluster.');
      let choices=keyPacketsByTrackAndCluster.get(track)?.get(clusterNode.start)||[];
      const relative=one(position,'0xf0','CueRelativePosition',subtitle);if(relative){const offset=await integer(relative);choices=choices.filter(p=>BigInt(p.start-p.clusterBody)===offset);if(!choices.length)fail('CueRelativePosition','does not locate a keyframe block of the declared track.');}
      const number=one(position,'0x5378','CueBlockNumber');if(number){const ordinal=await integer(number);choices=choices.filter(p=>BigInt(p.number)===ordinal);if(!choices.length)fail('CueBlockNumber','does not locate the declared track block in the cluster.');}
      choices=choices.filter(p=>BigInt(p.pts)===time);if(choices.length!==1)fail('CueTime','does not uniquely identify a keyframe at this native timestamp.');const packet=choices[0];
      if(previous.has(track)&&time<=previous.get(track))fail('CueTime','native cue times are duplicated or run backwards.');previous.set(track,time);
      if(await value(position,'0xea','CueCodecState')!==0n)fail('CueCodecState','only the initial codec state has a verified target mapping.');
      const duration=one(position,'0xb2','CueDuration',subtitle);if(duration&&(!packet.duration||await integer(duration)!==BigInt(packet.duration)))fail('CueDuration','does not equal the native indexed block duration.');
      if(position.children.some(n=>n.type==='0xdb'))fail('CueReference','dependent cue reference graphs have no proved rewritten target mapping.');
      indexed.get(track).add(packet.ordinal);
    }
  }
  for(const index of selectedSubtitles){
    const subtitle=tracks.find(t=>t.index===index&&t.kind==='subtitle'&&t.selected);
    if(!subtitle||indexed.get(subtitle.trackId).size!==byTrack.get(subtitle.trackId).length)
      fail('CueTrack','each measured subtitle track needs exactly one located cue for every timed packet.');
  }
  return{streams:tracks.filter(t=>t.selected&&(t.kind==='video'||selectedSubtitles.has(t.index))).map(t=>({index:t.index,indexed:[...indexed.get(t.trackId)]}))};
}
module.exports={matroskaSeeking,verifySegmentSeekHeads};
