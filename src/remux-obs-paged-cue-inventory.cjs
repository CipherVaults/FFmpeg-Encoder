'use strict';

const { ToolError } = require('./process-runner.cjs');
const { verifySegmentSeekHeads } = require('./remux-native-cues.cjs');

function fail(field, reason) {
  throw new ToolError('REMUX_NATIVE_' + field.toUpperCase(), 'Matroska ' + field + ': ' + reason);
}

function one(parent, type, field, required = false) {
  const matches = parent.children.filter(node => node.type === type);
  if (matches.length > 1 || (required && !matches.length)) {
    fail(field, 'required unique native index field is missing or duplicated.');
  }
  return matches[0];
}

async function readInteger(read, node) {
  const count = node.end - node.body;
  if (count < 0 || count > 8) fail(node.name, 'invalid native scalar extent.');
  if (count === 0) {
    const row = require('./remux-native-inventory.cjs').MATROSKA_SCHEMA.find(field => field.id === node.type);
    return BigInt(row?.default ?? 0);
  }
  let n = 0n;
  for (const byte of await read(node.body, count)) n = n * 256n + BigInt(byte);
  return n;
}

function createCueInventory({ locate, hasCluster }) {
  let previous = null, indexedCount = 0;

  async function observe(point, read) {
    const segment = point.parent?.parent;
    if (segment?.type !== '0x18538067') fail('CuePoint', 'the cue does not belong to a native segment.');
    const time = await readInteger(read, one(point, '0xb3', 'CueTime', true));
    const positions = point.children.filter(node => node.type === '0xb7');
    if (!positions.length) fail('CuePoint', 'no native track positions.');
    let seenVideo = false;

    for (const position of positions) {
      const track = await readInteger(read, one(position, '0xf7', 'CueTrack', true));
      const cluster = await readInteger(read, one(position, '0xf1', 'CueClusterPosition', true));
      if (track !== 1n && track !== 2n) fail('CueTrack', 'does not identify a native admitted track.');
      if (track !== 1n) fail('CueTrack', 'non-video cue packet ordinals have no proved target index/trim mapping.');
      if (seenVideo) fail('CueTrackPositions', 'duplicate native cue track.');
      seenVideo = true;
      const absolute = BigInt(segment.body) + cluster;
      const packet = await locate(time);
      if (packet?.cluster !== absolute && !await hasCluster(absolute)) {
        fail('CueClusterPosition', 'does not resolve to the start of a cluster.');
      }
      const match = packet && packet.cluster === absolute ? packet : null;
      const relative = one(position, '0xf0', 'CueRelativePosition');
      if (relative && (!match || match.relative !== await readInteger(read, relative))) {
        fail('CueRelativePosition', 'does not locate a keyframe block of the declared track.');
      }
      const number = one(position, '0x5378', 'CueBlockNumber');
      if (number && (!match || match.number !== await readInteger(read, number))) {
        fail('CueBlockNumber', 'does not locate the declared track block in the cluster.');
      }
      if (!match) fail('CueTime', 'does not uniquely identify a keyframe at this native timestamp.');
      if (previous !== null && time <= previous) fail('CueTime', 'native cue times are duplicated or run backwards.');
      const state = one(position, '0xea', 'CueCodecState');
      if (state && await readInteger(read, state) !== 0n) {
        fail('CueCodecState', 'only the initial codec state has a verified target mapping.');
      }
      // The genuine paged source proof rejects all native BlockDuration
      // fields. A cue duration therefore cannot match any admitted packet.
      if (one(position, '0xb2', 'CueDuration')) fail('CueDuration', 'does not equal the native indexed block duration.');
      if (position.children.some(node => node.type === '0xdb')) {
        fail('CueReference', 'dependent cue reference graphs have no proved rewritten target mapping.');
      }
      previous = time;
      indexedCount++;
    }
  }

  async function finish({ meta, integer, tracks }) {
    if (meta.nodes.filter(node => node.type === '0x1c53bb6b').length > 1) {
      fail('Cues', 'multiple cue tables have no unique seek selection.');
    }
    await verifySegmentSeekHeads({ meta, integer, hasCluster });
    if (tracks.length !== 2 || tracks[0].trackId !== '1' || tracks[0].kind !== 'video' || !tracks[0].selected
      || tracks[1].trackId !== '2' || tracks[1].kind !== 'audio' || !tracks[1].selected) {
      fail('CueTrack', 'the exact held OBS tracks must be selected.');
    }
    return { streams: [{ index: tracks[0].index, indexedCount }], complete: true };
  }

  return { observe, finish };
}

module.exports = { createCueInventory };
