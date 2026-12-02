'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const test = require('node:test');
const { readNativeMetadata } = require('../src/remux-native-reader.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { element, cluster, streamingFile } = require('./helpers/ebml-fixture.cjs');

const PAGE = 64 * 1024;
const temporary = os.tmpdir();
const first = size => element(0xa3, Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), Buffer.alloc(size, 5)]));
const marker = Buffer.from([0x81, 0, 1, 0x80, 0xfe]);
const crossing = element(0xa3, marker);
const short = size => element(0xa3, Buffer.concat([Buffer.from([0x81, 0, 2, 0x80]), Buffer.alloc(size, 91)]));
const media = entries => streamingFile([cluster(entries)]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture(t, bytes) {
  await fs.mkdir(temporary, { recursive: true });
  const directory = await fs.mkdtemp(path.join(temporary, 'read-ahead-'));
  const file = path.join(directory, 'owned.mkv');
  await fs.writeFile(file, bytes, { flag: 'wx' });
  t.after(async () => { await fs.unlink(file); await fs.rmdir(directory); });
  const identity = await readSourceIdentity(file);
  return { file: identity.canonicalPath, identity, family: 'matroska', seekRecords: true, maxRecords: 4600,
    completeContent: { maxBytes: 8 * 1024 * 1024, maxElements: 30000, maxNodes: 4096 } };
}

function options(base, enabled) {
  return { ...base, completeContent: { ...base.completeContent, matroskaReadAhead: enabled } };
}

async function countReads(t, file, run, intercept = ({ read }) => read()) {
  const open = fs.open, counts = { calls: 0, bytes: 0, largest: 0, closed: 0 };
  const mock = t.mock.method(fs, 'open', async (...args) => {
    const handle = await open(...args);
    if (args[0] !== file || args[1] !== 'r') return handle;
    const read = handle.read.bind(handle), close = handle.close.bind(handle);
    handle.read = async (buffer, offset, length, at) => {
      counts.calls++;
      counts.largest = Math.max(counts.largest, length);
      const result = await intercept({ counts, length, at, read: (cap = length) => read(buffer, offset, cap, at) });
      counts.bytes += result.bytesRead;
      return result;
    };
    handle.close = async () => { counts.closed++; await close(); };
    return handle;
  });
  const start = performance.now();
  try {
    const result = await run();
    return { result, counts, elapsedMs: Math.round(performance.now() - start) };
  } finally { mock.mock.restore(); assert.equal(counts.closed, 1); }
}

async function summarize(meta) {
  const { nodes, ebmlWalk, seenTypes, typeCounts, contentSha256 } = meta;
  const scalar = nodes.find(node => node.name === 'DocType');
  const docType = await meta.read(scalar.body, scalar.end - scalar.body);
  const unchanged = Buffer.from(docType);
  docType.fill(0);
  assert.deepEqual(await meta.read(scalar.body, scalar.end - scalar.body), unchanged);
  return { contentSha256, ebmlWalk, seen: [...seenTypes], counts: [...typeCounts],
    nodes: nodes.map(node => [node.name, node.start, node.body, node.end]), docType: unchanged, logicalBytes: meta.bytesRead() };
}

test('cache preserves the full native walk, crossing-page block, digest, metadata and logical budgets', async t => {
  const apparentStart = media([first(PAGE), crossing]).indexOf(marker);
  const bytes = media([first(2 * PAGE - 1 - apparentStart), crossing,
    ...Array.from({ length: 4096 }, (_, index) => short(400 + index % 97))]);
  assert.equal(bytes.indexOf(marker), PAGE - 1, 'Fixture must straddle two cache pages in a block header');
  const base = await fixture(t, bytes);
  const observe = enabled => readNativeMetadata({ ...options(base, enabled), withMetadata: summarize });
  const baseline = await countReads(t, base.file, () => observe(false));
  const cache = await countReads(t, base.file, () => observe(true));
  assert.deepEqual(cache.result, baseline.result);
  assert.equal(cache.result.contentSha256, sha(bytes));
  assert.equal(cache.result.ebmlWalk.packets.length, 4098);
  assert.equal(cache.result.ebmlWalk.packets[1].blockBody, PAGE - 1);
  assert.ok(cache.counts.calls < baseline.counts.calls / 20);
  assert.ok(cache.counts.bytes <= 2 * bytes.length + cache.result.logicalBytes);
  t.diagnostic(JSON.stringify({ fixtureBytes: bytes.length, packets: cache.result.ebmlWalk.packets.length,
    logicalBytes: cache.result.logicalBytes, sha256: cache.result.contentSha256,
    uncached: { ...baseline.counts, elapsedMs: baseline.elapsedMs }, cached: { ...cache.counts, elapsedMs: cache.elapsedMs } }));
});

test('read-ahead handles ordinary short reads and closes on cancellation, deadline and truncation', async t => {
  const bytes = media([first(PAGE), crossing, short(100)]);
  const base = await fixture(t, bytes), cached = options(base, true);
  const shortRead = await countReads(t, base.file, () => readNativeMetadata({ ...cached, withMetadata: summarize }),
    ({ read, length }) => read(Math.min(8192, length)));
  assert.equal(shortRead.result.contentSha256, sha(bytes));
  assert.equal(shortRead.result.ebmlWalk.packets.length, 3);
  for (const failure of ['CANCELLED', 'REMUX_NATIVE_TIMEOUT', 'REMUX_NATIVE_STRUCTURE']) {
    const controller = new AbortController();
    let now = 0;
    const clock = t.mock.method(Date, 'now', () => now);
    try {
      await countReads(t, base.file, () => assert.rejects(readNativeMetadata({ ...cached, timeoutMs: 100, signal: controller.signal,
        withMetadata: () => assert.fail('A failed cache fill must not run the metadata consumer') }), { code: failure }),
      ({ read }) => {
        if (failure === 'CANCELLED') controller.abort();
        if (failure === 'REMUX_NATIVE_TIMEOUT') now = 101;
        return failure === 'REMUX_NATIVE_STRUCTURE' ? { bytesRead: 0 } : read();
      });
    } finally { clock.mock.restore(); }
  }
});

test('cache hits yield to pending cancellation before reaching the next disk page', async t => {
  const base = await fixture(t, media(Array.from({ length: 2400 }, () => short(1))));
  assert.ok(Number(base.identity.size) < PAGE);
  const controller = new AbortController();
  const result = await countReads(t, base.file, () => assert.rejects(readNativeMetadata({ ...options(base, true),
    signal: controller.signal, withMetadata: () => assert.fail('Cancelled cache hits must not reach the metadata consumer') }),
  { code: 'CANCELLED' }), async ({ counts, read }) => {
    const bytes = await read();
    if (counts.calls === 1) setImmediate(() => controller.abort());
    return bytes;
  });
  assert.equal(result.counts.calls, 1, 'Cancellation ran before another physical read or the complete digest');
});

test('read-ahead preserves bounded refusals and rejects a same-size held source mutation', async t => {
  const bytes = media([first(PAGE), crossing, short(100)]);
  const base = await fixture(t, bytes);
  await assert.rejects(readNativeMetadata({ ...options(base, true), maxRecords: 2, withMetadata: summarize }),
    { code: 'REMUX_NATIVE_SEEK_BUDGET' });
  const malformed = await fixture(t, media([crossing, element(0xaf, Buffer.alloc(0))]));
  for (const enabled of [false, true]) await assert.rejects(
    readNativeMetadata({ ...options(malformed, enabled), withMetadata: summarize }), { code: 'REMUX_NATIVE_ENCRYPTEDBLOCK' });
  await assert.rejects(readNativeMetadata({ ...options(base, true), withMetadata: async meta => {
    assert.equal(meta.contentSha256, sha(bytes));
    const changed = Buffer.from(bytes);
    changed[bytes.indexOf(marker) + marker.length - 1] = 0xfd;
    await fs.writeFile(base.file, changed, { flag: 'r+' });
    await fs.utimes(base.file, new Date(0), new Date(0));
    return 'unadmitted';
  } }), { code: 'REMUX_NATIVE_STRUCTURE', message: 'Native metadata changed during inspection.' });
});
