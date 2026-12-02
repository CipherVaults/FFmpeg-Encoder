'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { inspectNativeObsShape } = require('./remux-obs-mp4.cjs');
const { assertObsProbe } = require('./remux-obs-copy.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { readSourceIdentity, sameIdentity } = require('./source-identity.cjs');
const { sourceWriter } = require('./remux-obs-source-index.cjs');
const { createCueLocators, createClusterLocators } = require('./remux-obs-paged-cue-index.cjs');
const { ToolError } = require('./process-runner.cjs');
const { packetSync } = require('./remux-native-sync.cjs');

const EXACT = BigInt(Number.MAX_SAFE_INTEGER);
function timedBounds(probe, budget) {
  const {maxSourceBytes,maxRecords,maxDurationMs,timeoutMs,maxNodes,maxIndexBytes,maxCueRecords,maxClusterRecords}=budget;
  const {size,duration}=probe.format;
  const fields=[maxSourceBytes,maxRecords,maxDurationMs,timeoutMs,maxNodes,maxIndexBytes,maxCueRecords,maxClusterRecords];
  assert.ok(fields.every(x=>Number.isSafeInteger(x)&&x>0));
  assert.ok(maxRecords<=0xffff_ffff&&maxCueRecords<=maxRecords&&((maxRecords+maxCueRecords)*24+maxClusterRecords*8)<=maxIndexBytes);
  const text=/^([0-9]+)(?:\.([0-9]{1,6}))?$/.exec(duration);
  assert.ok(text);
  const us=BigInt(text[1])*1_000_000n+BigInt((text[2]||'').padEnd(6,'0'));
  const segmentMs=us/1000n;
  assert.ok(us%1000n===0n&&segmentMs>0n&&segmentMs<=BigInt(maxDurationMs));
  assert.ok(segmentMs*1_500_000n<=EXACT&&BigInt(maxRecords)*8_333_333n<=EXACT,
    'The timeline cannot be evaluated exactly by the admitted FFmpeg timestamp expression.');
  assert.ok(/^[1-9]\d*$/.test(size)&&BigInt(size)<=BigInt(maxSourceBytes));
  const elements=maxRecords*16+8192;
  return {segmentMs,elements};
}

async function buildSourceProof({file,identity,probe,budget,directory,signal,onIndexCreated}) {
  const {segmentMs,elements}=timedBounds(probe,budget);
  assertObsProbe(probe,budget.maxSourceBytes,budget.maxDurationMs/1000);
  assert.ok(path.isAbsolute(file)&&identity.canonicalPath===file&&probe.format.size===identity.size);
  assert.ok(sameIdentity(identity,await readSourceIdentity(file,{signal})));
  const writer=await sourceWriter({directory,segmentMs,maxRecords:budget.maxRecords,maxSourceBytes:Number(identity.size),signal,onIndexCreated});
  let cues, clusters, hevcConfig;
  try {
    cues=await createCueLocators({directory,signal,onIndexCreated,maxRecords:budget.maxCueRecords});
    clusters=await createClusterLocators({directory,signal,onIndexCreated,maxRecords:budget.maxClusterRecords});
    const native=await readNativeMetadata({file,identity,family:'matroska',seekRecords:true,signal,
      timeoutMs:budget.timeoutMs,maxRecords:budget.maxRecords,
      completeContent:{maxBytes:budget.maxSourceBytes,maxNodes:budget.maxNodes,maxElements:elements,matroskaReadAhead:true},
      onMatroskaCluster:clusters.push,
      async onMatroskaPacket(packet, {nodes, read}) {
        await writer.push(packet);
        if (packet.trackId !== '1') return;
        if (!hevcConfig) {
          const firstTrack = nodes.find(node => node.name === 'TrackEntry');
          const config = firstTrack?.children.filter(node => node.name === 'CodecPrivate');
          assert.ok(config?.length === 1 && config[0].end - config[0].body <= 1024,
            'Video sample appears before its exact native HEVC configuration.');
          hevcConfig = await read(config[0].body, config[0].end - config[0].body);
        }
        const coded = await packetSync({codec:'hevc',config:hevcConfig,read,start:packet.body,end:packet.end,
          code:'REMUX_NATIVE_BLOCK_FLAGS',details:true});
        if (packet.key!==coded.key) throw new ToolError('REMUX_NATIVE_BLOCK_FLAGS', 'Matroska BlockFlags: keyframe declaration differs from the coded picture.');
        if (packet.discardable&&coded.reference!==false) throw new ToolError('REMUX_NATIVE_BLOCK_FLAGS',
          'Matroska BlockFlags: discardable permission is not proved by a non-reference coded picture.');
        await cues.push(packet);
      },
      async withMetadata(meta) {
        const shape=await inspectNativeObsShape(meta,probe);
        assert.equal(BigInt(shape.segmentMs),segmentMs);
        assert.equal(meta.ebmlWalk.packets.length,0);
        return {...shape,packetCount:meta.ebmlWalk.packetCount,sourceSha256:meta.contentSha256};
      }
    });
    const proof=await writer.finish();
    const [cueLocators,clusterLocators]=await Promise.all([cues.finish(),clusters.finish()]);
    const {timeline}=proof;
    assert.equal(BigInt(cueLocators.count),timeline.videoCount);
    assert.equal(BigInt(native.packetCount),timeline.videoCount+timeline.audioCount);
    return {identity,...native,...proof,cueLocators,clusterLocators,
      videoFilter:'setts=time_base=1/500000000:prescale=1:pts=PTS:dts=N*8333333-'+timeline.lead+':duration=8333333',
      audioFilter:'setts=time_base=1/48000:prescale=1:ts=N*1024-2112:duration=1024'};
  } finally {await Promise.all([writer.close(),cues?.close(),clusters?.close()]);}
}

module.exports={buildSourceProof,timedBounds};
