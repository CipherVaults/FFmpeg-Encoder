'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { EncoderService } = require('../src/encoder-service.cjs');
const { PROFILES } = require('../src/media.cjs');
const { OPERATION_DEFAULTS } = require('../src/operation-contract.cjs');
const { observeNativeInventory } = require('../src/remux-native-checks.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { prepareRemuxItem } = require('../src/remux-workspace.cjs');
const { OperationDraft } = require('../src/operation-draft.cjs');
const { RemuxOperations } = require('../src/remux-operation.cjs');
const { MARKER_KEY, OUTPUT_ID_KEY } = require('../src/provenance.cjs');
const { element, uint } = require('./helpers/ebml-fixture.cjs');
const { matroskaFixture, TEST_AVCC } = require('./helpers/matroska-fixture.cjs');
const { raw } = require('./helpers/native-inventory-collector.cjs');

const sha = value => createHash('sha256').update(value).digest('hex');

function deferred() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

function ebmlSize(n) {
  if (n < 0x7f) return Buffer.from([0x80 | n]);
  if (n < 0x3fff) return Buffer.from([0x40 | (n >> 8), n & 0xff]);
  if (n < 0x1fffff) return Buffer.from([0x20 | (n >> 16), (n >> 8) & 0xff, n & 0xff]);
  return Buffer.from([0x10 | (n >> 24), (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
}

function ebmlElement(idHex, body) {
  return Buffer.concat([Buffer.from(idHex, 'hex'), ebmlSize(body.length), body]);
}

async function makeTempDir(t, prefix) {
  const base = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(base, prefix));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

function buildMultiClusterHevcMkv({ clusterCount = 40, framesPerCluster = 20, mutateCue = null, badKeyFrame = false } = {}) {
  const config = Buffer.alloc(22);
  config[21] = 3;
  const idr = Buffer.from([0, 0, 0, 4, 38, 1, 0, 1]);
  const nonKey = Buffer.from([0, 0, 0, 4, 2, 1, 0, 2]);
  const aac = Buffer.from([0x21, 0x10, 0x04, 0x60]);
  const u = (id, v) => element(id, uint(v));
  const s = (id, text) => element(id, Buffer.from(text));
  const joined = (id, parts) => element(id, Buffer.concat(parts));
  const ebmlHead = joined(0x1a45dfa3, [
    u(0x4286, 1), u(0x42f7, 1), u(0x42f2, 4), u(0x42f3, 8), s(0x4282, 'matroska'), u(0x4287, 4), u(0x4285, 2),
  ]);
  const durationMs = clusterCount * framesPerCluster * 20;
  const dur = Buffer.alloc(8);
  dur.writeDoubleBE(durationMs);
  const infoEl = joined(0x1549a966, [u(0x2ad7b1, 1_000_000), element(0x4489, dur)]);
  const tracksEl = joined(0x1654ae6b, [
    joined(0xae, [u(0xd7, 1), u(0x73c5, 1), u(0x83, 1), s(0x86, 'V_MPEGH/ISO/HEVC'), element(0x63a2, config)]),
    joined(0xae, [u(0xd7, 2), u(0x73c5, 2), u(0x83, 2), s(0x86, 'A_AAC'), element(0x63a2, Buffer.from([0x11, 0x90]))]),
  ]);

  const clusters = [];
  const cues = [];
  let cursor = infoEl.length + tracksEl.length;
  for (let c = 0; c < clusterCount; c++) {
    const baseTime = c * framesPerCluster * 20;
    const parts = [u(0xe7, baseTime)];
    let offset = parts[0].length;
    let blockNo = 0;
    for (let f = 0; f < framesPerCluster; f++) {
      const key = f === 0;
      const payload = key ? (badKeyFrame && c === 1 ? nonKey : idr) : nonKey;
      const hdr = Buffer.alloc(4 + payload.length);
      hdr[0] = 0x81;
      hdr.writeInt16BE(f * 20, 1);
      hdr[3] = key ? 0x80 : 0;
      payload.copy(hdr, 4);
      const blk = ebmlElement('a3', hdr);
      blockNo++;
      if (key) cues.push({ time: baseTime, clusterPos: cursor, relPos: offset, blockNo });
      parts.push(blk);
      offset += blk.length;
    }
    const aHdr = Buffer.alloc(4 + aac.length);
    aHdr[0] = 0x82;
    aHdr.writeInt16BE(0, 1);
    aHdr[3] = 0x80;
    aac.copy(aHdr, 4);
    parts.push(ebmlElement('a3', aHdr));
    const cEl = ebmlElement('1f43b675', Buffer.concat(parts));
    clusters.push(cEl);
    cursor += cEl.length;
  }

  const cuePoints = cues.map((row, index) => {
    const entry = mutateCue ? mutateCue({ ...row }, index, cues) : row;
    const posFields = [
      u(0xf7, entry.track ?? 1),
      u(0xf1, entry.clusterPos),
      u(0xf0, entry.relPos),
      u(0x5378, entry.blockNo),
    ];
    if (entry.codecState !== undefined) posFields.push(u(0xea, entry.codecState));
    if (entry.duration !== undefined) posFields.push(u(0xb2, entry.duration));
    if (entry.reference !== undefined) posFields.push(joined(0xdb, [u(0x96, entry.reference)]));
    return joined(0xbb, [u(0xb3, entry.time), joined(0xb7, posFields)]);
  });
  const cuesEl = ebmlElement('1c53bb6b', Buffer.concat(cuePoints));
  const segBody = Buffer.concat([infoEl, tracksEl, ...clusters, cuesEl]);
  const bytes = Buffer.concat([ebmlHead, ebmlElement('18538067', segBody)]);
  const probe = raw('matroska');
  probe.format.duration = (durationMs / 1000).toFixed(3);
  probe.format.size = String(bytes.length);
  probe.streams[0].codec_name = 'hevc';
  probe.streams[0].extradata_hash = 'SHA256:' + sha(config);
  probe.streams[1].extradata_hash = 'SHA256:' + sha(Buffer.from([0x11, 0x90]));
  return { bytes, probe, expectedIndexed: Array.from({ length: clusterCount }, (_, i) => i * framesPerCluster + 1) };
}

test('indexed matroskaSeeking matches exact cue coverage and preserves all cue and block-flag refusals', async t => {
  const dir = await makeTempDir(t, 'bulk-cues-');
  const valid = buildMultiClusterHevcMkv({ clusterCount: 60, framesPerCluster: 25 });
  const validFile = path.join(dir, 'valid.mkv');
  await fs.writeFile(validFile, valid.bytes, { flag: 'wx' });
  const identity = await readSourceIdentity(validFile);
  const inv = await observeNativeInventory({
    file: validFile, probe: valid.probe, family: 'matroska', target: 'mp4', identity, maxRecords: 4000, timeoutMs: 30000,
  });
  assert.deepEqual(inv.randomAccess.streams, [{ index: 0, indexed: valid.expectedIndexed }]);

  const cases = [
    ['cluster', { mutateCue: (c, i) => (i === 2 ? { ...c, clusterPos: c.clusterPos + 1 } : c) }, 'REMUX_NATIVE_CUECLUSTERPOSITION'],
    ['relative', { mutateCue: (c, i) => (i === 2 ? { ...c, relPos: c.relPos + 1 } : c) }, 'REMUX_NATIVE_CUERELATIVEPOSITION'],
    ['blockNo', { mutateCue: (c, i) => (i === 2 ? { ...c, blockNo: c.blockNo + 1 } : c) }, 'REMUX_NATIVE_CUEBLOCKNUMBER'],
    ['duplicate-time', { mutateCue: (c, i, all) => (i === 2 ? { ...c, time: all[1].time } : c) }, 'REMUX_NATIVE_CUETIME'],
    ['codec-state', { mutateCue: (c, i) => (i === 2 ? { ...c, codecState: 1 } : c) }, 'REMUX_NATIVE_CUECODECSTATE'],
    ['cue-duration', { mutateCue: (c, i) => (i === 2 ? { ...c, duration: 20 } : c) }, 'REMUX_NATIVE_CUEDURATION'],
    ['cue-ref', { mutateCue: (c, i) => (i === 2 ? { ...c, reference: 0 } : c) }, 'REMUX_NATIVE_CUEREFERENCE'],
    ['bad-keyframe', { badKeyFrame: true }, 'REMUX_NATIVE_BLOCK_FLAGS'],
  ];
  for (const [label, opts, code] of cases) {
    const mutant = buildMultiClusterHevcMkv({ clusterCount: 4, framesPerCluster: 5, ...opts });
    const file = path.join(dir, label + '.mkv');
    await fs.writeFile(file, mutant.bytes, { flag: 'wx' });
    const id = await readSourceIdentity(file);
    await assert.rejects(
      observeNativeInventory({ file, probe: mutant.probe, family: 'matroska', target: 'mp4', identity: id, maxRecords: 500, timeoutMs: 30000 }),
      { code },
      label,
    );
  }
});

test('reencodeOutputs prepares generated items with bounded concurrency, cancellation and failure cleanup', async t => {
  const dir = await makeTempDir(t, 'bulk-reencode-');
  const inputDir = path.join(dir, 'in');
  const outputDir = path.join(dir, 'out');
  const stateDir = path.join(dir, 'state');
  await fs.mkdir(inputDir);
  await fs.mkdir(outputDir);
  await fs.mkdir(stateDir);
  const files = ['a.mkv', 'b.mkv', 'c.mkv', 'd.mkv'];
  for (const name of files) await fs.writeFile(path.join(inputDir, name), Buffer.from('synthetic-' + name), { flag: 'wx' });

  const makeProbe = name => ({
    format: {
      format_name: 'matroska,webm', duration: '10.000', size: String(Buffer.byteLength('synthetic-' + name)), nb_streams: 2,
      tags: { [MARKER_KEY]: '1', [OUTPUT_ID_KEY]: '00000000-0000-4000-8000-00000000000' + (files.indexOf(name) + 1) },
    },
    chapters: [], programs: [], stream_groups: [],
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'h264', profile: 'High', width: 1920, height: 1080, pix_fmt: 'yuv420p',
        sample_aspect_ratio: '1:1', field_order: 'progressive', avg_frame_rate: '30/1', r_frame_rate: '30/1',
        color_transfer: 'bt709', color_primaries: 'bt709', color_space: 'bt709', color_range: 'tv', time_base: '1/1000', disposition: { default: 1 } },
      { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp', sample_rate: '48000',
        channels: 2, channel_layout: 'stereo', time_base: '1/1000', disposition: { default: 1 } },
    ],
  });

  let active = 0, peak = 0;
  let twoInFlight = deferred();
  let releaseWorkers = deferred();
  let gateConcurrent = false;
  let failOnName = null;
  let abortOnSecond = false;
  let service;

  service = new EncoderService({
    ffmpeg: 'fixture-ffmpeg', ffprobe: 'fixture-ffprobe', stateDir, inspectionWorkers: 2,
    capabilities: async () => ({
      versions: { ffmpeg: 'fixture', ffprobe: 'fixture' },
      profiles: PROFILES.map(profile => ({ ...profile, available: true, supportedBitDepths: [8, 10] })),
    }),
    inspect: async (file, options) => {
      const name = path.basename(file);
      if (gateConcurrent) {
        active++;
        peak = Math.max(peak, active);
        if (peak >= 2) {
          twoInFlight.release();
          if (abortOnSecond) service.controller.abort();
        }
        try {
          if (failOnName === name) throw Object.assign(new Error('Forced shared tool failure'), { code: 'SPAWN_FAILED' });
          await new Promise((resolve, reject) => {
            if (options?.signal?.aborted) return reject(Object.assign(new Error('Aborted'), { code: 'CANCELLED' }));
            const onAbort = () => reject(Object.assign(new Error('Aborted'), { code: 'CANCELLED' }));
            options?.signal?.addEventListener('abort', onAbort, { once: true });
            releaseWorkers.promise.then(() => { options?.signal?.removeEventListener('abort', onAbort); resolve(); });
          });
        } finally { active--; }
      }
      const probe = makeProbe(name);
      return {
        probe, duration: 10,
        color: { classification: 'sdr', bitDepth: 8, isHdr: false, supported: true, transfer: 'bt709', videoIndex: 0, reasons: [] },
        summary: { selectedVideoIndex: 0, durationSeconds: 10, codec: 'h264', width: 1920, height: 1080, pixelFormat: 'yuv420p', bitDepth: 8, frameRate: 30, streamCounts: { video: 1, audio: 1 } },
      };
    },
    run: () => assert.fail('No real child process expected.'),
  });
  t.after(() => service.closeOperationResources());

  const inReg = await service.registerFolder(inputDir, 'input');
  const outReg = await service.registerFolder(outputDir, 'output');
  const settings = { profileId: 'h265-cpu', preset: 'slow', quality: 25 };

  // 1. Bounded 2-worker overlap completes all 4 generated files cleanly.
  const prepared = await service.prepareBatch({ inputFolderId: inReg.id, outputFolderId: outReg.id, settings });
  assert.equal(prepared.phase, 'ready');
  const genIds = prepared.items.filter(item => item.status === 'generated').map(item => item.id);
  assert.equal(genIds.length, 4);

  gateConcurrent = true;
  const reencodePromise = service.reencodeOutputs({ planId: prepared.planId, fileIds: genIds });
  await twoInFlight.promise;
  assert.equal(peak, 2, 'reencodeOutputs must run up to inspectionWorkers (2) items concurrently');
  releaseWorkers.release();
  const ready = await reencodePromise;
  assert.equal(ready.phase, 'ready');
  assert.equal(ready.items.filter(item => item.status === 'ready' && item.reencodeAuthorized).length, 4);

  // 2. Failure in one worker aborts peer, marks phase failed (not cancelled), clears reencodeAuthorized and plan.
  gateConcurrent = false;
  const prepared2 = await service.prepareBatch({ inputFolderId: inReg.id, outputFolderId: outReg.id, settings });
  const genIds2 = prepared2.items.filter(item => item.status === 'generated').map(item => item.id);
  active = 0; peak = 0; twoInFlight = deferred(); releaseWorkers = deferred(); failOnName = 'b.mkv'; gateConcurrent = true;
  const failed = await service.reencodeOutputs({ planId: prepared2.planId, fileIds: genIds2 });
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.planId, null);
  assert.ok(failed.items.every(item => item.reencodeAuthorized === false));

  // 3. Cancellation while workers are active settles cleanly as cancelled.
  failOnName = null; gateConcurrent = false;
  const prepared3 = await service.prepareBatch({ inputFolderId: inReg.id, outputFolderId: outReg.id, settings });
  const genIds3 = prepared3.items.filter(item => item.status === 'generated').map(item => item.id);
  active = 0; peak = 0; twoInFlight = deferred(); releaseWorkers = deferred(); abortOnSecond = true; gateConcurrent = true;
  const cancelled = await service.reencodeOutputs({ planId: prepared3.planId, fileIds: genIds3 });
  assert.equal(cancelled.phase, 'cancelled');
  assert.equal(cancelled.planId, null);
  assert.ok(cancelled.items.every(item => item.reencodeAuthorized === false));
});

test('non-TS prepareRemuxItem serializes runtime observation while allowing concurrent read-only inventory', async t => {
  const dir = await makeTempDir(t, 'bulk-remux-tail-');
  const probe = raw('matroska');
  Object.assign(probe.streams[0], { avg_frame_rate: '30/1', r_frame_rate: '30/1', extradata_hash: 'SHA256:' + sha(TEST_AVCC) });
  const mkvBytes = matroskaFixture(probe);
  probe.format.size = String(mkvBytes.length);
  const files = ['one.mkv', 'two.mkv'].map(name => path.join(dir, name));
  for (const file of files) await fs.writeFile(file, mkvBytes, { flag: 'wx' });
  const identities = await Promise.all(files.map(file => readSourceIdentity(file)));

  let observeActive = 0, observePeak = 0;
  const runtimeIdentity = 'a'.repeat(64);
  const remuxOperations = new RemuxOperations({
    runtimeIdentity, policyIdentity: 'bulk-tail-test',
    policies: [{
      id: 'full-remux-matroska-matroska-v1', inputFamily: 'matroska', target: 'matroska',
      runtimeIdentity, allowAncillary: false, evidenceIds: ['synthetic-evidence'],
    }],
  });
  const items = files.map(file => ({ id: randomUUID(), name: path.basename(file), reencodeAuthorized: false }));
  const draft = new OperationDraft({
    operation: 'remux', appDefaults: { ...OPERATION_DEFAULTS, remuxTarget: 'matroska' }, appDefaultsRevision: 0,
  });
  draft.addSources(items.map(item => ({ fileId: item.id, identityRevision: 0 })));
  const host = {
    runtimeIdentity,
    operationEvidenceBudget: { sourceDecode: 'complete', timeoutMs: 120000, maxFrameBytes: 8 * 1024 * 1024, maxPcmBytes: 128 * 1024 * 1024, maxRecords: 20000, maxSpoolBytes: 32 * 1024 * 1024 },
    operationDeadlineMs: 600000,
    remuxOperations,
    operationStorage: {},
    operationRuntime: {
      async observe() {
        observeActive++;
        observePeak = Math.max(observePeak, observeActive);
        await new Promise(resolve => setTimeout(resolve, 15));
        observeActive--;
        return { token: true };
      },
      snapshot() { return { runtimeIdentity }; },
    },
    plan: {
      id: 'plan-1', operation: 'remux', draft,
      remuxGrants: new Map(), remuxCandidates: new Map(), remuxFacts: new Map(),
      remuxAudioOffers: new Map(), remuxAudioChoices: new Map(), overrides: new Map(),
    },
  };

  const results = await Promise.all(items.map((item, i) => prepareRemuxItem.call(host, item, {
    file: files[i], destination: path.join(dir, 'out-' + i + '.mkv'),
    probe, identity: identities[i], marker: { kind: 'unmarked' }, indexed: null, signal: new AbortController().signal,
  })));
  assert.equal(observePeak, 1, 'operationRuntime.observe must remain strictly serialized');
  assert.equal(results.length, 2);
  assert.ok(results.every(r => r.ready.status === 'ready'));
});
