'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { FRAME } = require('./remux-obs-bounded-clock.cjs');

const RECORD_BYTES = 24;
const MAX_COMPOSITION_OFFSET = 0x7fff_ffffn;
const VIDEO_TICKS_PER_MS = 500_000n;
const STAMP_FIELDS = ['dev', 'ino', 'birthtimeNs', 'ctimeNs', 'mtimeNs', 'size', 'nlink'];

function sameFile(a, b) {
  return a.isFile() && b.isFile() && a.nlink === 1n && b.nlink === 1n
    && a.dev !== 0n && a.ino !== 0n && STAMP_FIELDS.every(key => a[key] === b[key]);
}

async function exactRead(handle, at, count, signal) {
  const buffer = Buffer.alloc(count);
  for (let used = 0; used < count;) {
    signal?.throwIfAborted();
    const { bytesRead } = await handle.read(buffer, used, count - used, at + used);
    assert.ok(bytesRead > 0, 'Incomplete cue index read.');
    used += bytesRead;
  }
  return buffer;
}

async function createDiskIndex({ directory, signal, onIndexCreated, maxRecords }, leaf, width, encode) {
  const name = path.join(directory, leaf);
  const handle = await fs.open(name, 'wx', 0o600);
  let closed = false;
  async function close() {
    if (!closed) { closed = true; await handle.close(); }
  }
  try {
    if (onIndexCreated) onIndexCreated(name, await handle.stat({ bigint: true }));
  } catch (error) { await close(); throw error; }
  const page = Buffer.alloc(width * 2048), digest = createHash('sha256');
  let used = 0, count = 0;
  async function flush() {
    if (!used) return;
    for (let at = 0; at < used;) {
      signal?.throwIfAborted();
      const { bytesWritten } = await handle.write(page, at, used - at);
      assert.ok(bytesWritten > 0, 'Incomplete cue index write.');
      at += bytesWritten;
    }
    digest.update(page.subarray(0, used));
    used = 0;
  }
  async function push(row) {
    signal?.throwIfAborted();
    assert.ok(!closed && ++count <= maxRecords);
    if (used === page.length) await flush();
    encode(row, page, used, count);
    used += width;
  }
  async function finish() {
    await flush();
    await handle.sync();
    const stat = await handle.stat({ bigint: true });
    assert.ok(stat.isFile() && stat.nlink === 1n && stat.size === BigInt(count * width));
    return { file: name, stat, count, digest: digest.digest('hex') };
  }
  return { push, finish, close };
}

function createCueLocators(options) {
  return createDiskIndex(options, 'obs-cue-locators.idx', RECORD_BYTES, (packet, page, at, count) => {
    assert.equal(packet.ordinal, count);
    const { cluster, clusterBody, start, number } = packet;
    assert.ok([cluster, clusterBody, start, number].every(Number.isSafeInteger)
      && cluster >= 0 && clusterBody > cluster && start >= clusterBody && number > 0 && number <= 0xffff_ffff);
    page.writeBigUInt64BE(BigInt(cluster), at);
    page.writeBigUInt64BE(BigInt(start - clusterBody), at + 8);
    page.writeUInt32BE(number, at + 16);
  });
}

function createClusterLocators(options) {
  let last = -1;
  return createDiskIndex(options, 'obs-cluster-locators.idx', 8, (position, page, at) => {
    assert.ok(Number.isSafeInteger(position) && position > last);
    last = position;
    page.writeBigUInt64BE(BigInt(position), at);
  });
}

async function hasClusterOffset(position, count, read) {
  let low = 0, high = count;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const current = (await read(middle * 8, 8)).readBigUInt64BE();
    if (current === position) return true;
    if (current < position) low = middle + 1;
    else high = middle;
  }
  return false;
}

// The clock proof requires FRAME <= PTS + lead - ordinal * FRAME <= INT32_MAX.
// A playback cue can therefore search at most 258 adjacent sample records,
// regardless of the complete recording's packet or cue count.
async function locateVideoCue({ time, videoCount, lead, readVideo, readLocator, signal }) {
  signal?.throwIfAborted();
  assert.ok(typeof time === 'bigint' && time >= 0n && typeof lead === 'bigint' && lead >= FRAME
    && Number.isSafeInteger(videoCount) && videoCount > 0);
  const shifted = time * VIDEO_TICKS_PER_MS + lead;
  const min = shifted <= MAX_COMPOSITION_OFFSET ? 0n : (shifted - MAX_COMPOSITION_OFFSET + FRAME - 1n) / FRAME;
  const max = (shifted - FRAME) / FRAME;
  if (min >= BigInt(videoCount) || max < min) return null;
  const stop = max < BigInt(videoCount) ? max : BigInt(videoCount) - 1n;
  const records = Number(stop - min + 1n);
  assert.ok(records > 0 && records <= 258);
  const video = await readVideo(Number(min) * RECORD_BYTES, records * RECORD_BYTES);
  assert.equal(video.length, records * RECORD_BYTES);
  let found = -1;
  for (let n = 0; n < records; n++) {
    const at = n * RECORD_BYTES;
    if (video.readUInt32BE(at + 12) === 1 && video.readBigInt64BE(at + 16) === time) {
      assert.equal(found, -1, 'A native cue time identifies multiple key samples.');
      found = Number(min) + n;
    }
  }
  if (found < 0) return null;
  const locator = await readLocator(found * RECORD_BYTES, RECORD_BYTES);
  assert.equal(locator.length, RECORD_BYTES);
  return { ordinal: found + 1, cluster: locator.readBigUInt64BE(), relative: locator.readBigUInt64BE(8),
    number: BigInt(locator.readUInt32BE(16)) };
}

async function withCueLookup(source, signal, consumer) {
  const [video] = source.indexes;
  const locator = source.cueLocators;
  const clusters = source.clusterLocators;
  assert.equal(video.count, locator.count);
  const opened = [];
  try {
    for (const item of [video, locator, clusters]) {
      const parent = await fs.lstat(item.file, { bigint: true });
      assert.ok(sameFile(item.stat, parent));
      const handle = await fs.open(item.file, 'r');
      opened.push({ item, handle });
      assert.ok(sameFile(item.stat, await handle.stat({ bigint: true })));
    }
    const read = i => (offset,size) => exactRead(opened[i].handle, offset, size, signal);
    const result = await consumer({ locate: time => locateVideoCue({ time, videoCount: video.count, lead: source.timeline.lead,
      readVideo: read(0), readLocator: read(1), signal }),
      hasCluster: offset => hasClusterOffset(offset, clusters.count, read(2)) });
    for (const { item, handle } of opened) {
      assert.ok(sameFile(item.stat, await handle.stat({ bigint: true }))
        && sameFile(item.stat, await fs.lstat(item.file, { bigint: true })));
    }
    return result;
  } finally {
    await Promise.all(opened.map(({ handle }) => handle.close()));
  }
}

module.exports = { createCueLocators, createClusterLocators, locateVideoCue, withCueLookup, RECORD_BYTES };
