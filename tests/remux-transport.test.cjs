'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { ToolError, runTool } = require('../src/process-runner.cjs');
const { assessRemux } = require('../src/remux-contract.cjs');
const { REMUX_POLICIES, REMUX_POLICY_ID } = require('../src/remux-catalog.cjs');
const { RemuxOperations, fingerprintRemuxSourceIdentity, deriveRemuxAssessmentBudget } = require('../src/remux-operation.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { EVIDENCE_BUDGET, EXECUTION_BUDGET_MS } = require('../src/operation-controls.cjs');
const { collectRemuxEvidence, compareRemuxPackets, createRemuxHeaderSink } = require('../src/remux-evidence.cjs');
const { prepareTransport, getTransportPreparation, initialization, scanTransportPackets } = require('../src/remux-transport-evidence.cjs');
const { canonicalTransportVideo, describeCanonicalAvcc, hashCanonicalAnnexB, canonicalTransportAudio, transportNals, dumpBytes,
  transportClock, createTransportIntegrity } = require('../src/remux-transport.cjs');
const admission = require('./helpers/remux-admission-fixture.cjs');
const { ffmpeg, ffprobe } = require('../src/candidate-runtime.cjs').resolveCandidateRuntime({ root: path.resolve(__dirname, '..') });
const route = REMUX_POLICIES.find(p => p.inputFamily === 'mpegts'), runtimeIdentity = route.runtimeIdentity;
const request = { fileId: 'ts', identityRevision: 0, draftRevision: 0, operation: 'remux', target: 'mp4', range: null, omissionRequestIds: [] };
async function temp(t) { const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'remux-ts-unit-'));
  t.after(async () => { assert.equal(path.dirname(dir), os.tmpdir()); assert.ok(path.basename(dir).startsWith('remux-ts-unit-')); await fs.rm(dir, { recursive: true }); }); return dir; }
async function probe(file) { return JSON.parse((await runTool(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-show_programs', '-show_stream_groups', '-show_chapters', '-show_data_hash', 'sha256', '-of', 'json', file])).stdout); }
async function fixture(t, { audio = true, offset = false, bframes = true, vfr = false, twoAudio = false, stereo = false, language = false } = {}) {
  const dir = await temp(t), file = path.join(dir, 'input.ts');
  const args = ['-v', 'error', '-nostdin', '-n', '-f', 'lavfi', '-i', 'testsrc2=s=128x72:r=30:d=1'];
  if (audio) args.push('-f', 'lavfi', '-i', 'sine=r=48000:d=1');
  args.push('-map', '0:v:0'); if (audio) args.push('-map', '1:a:0'); if (twoAudio) args.push('-map', '1:a:0');
  args.push('-vf', 'setsar=1,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709' + (vfr ? ',setpts=PTS+floor(N/7)*0.033333333/TB' : ''), '-fps_mode', 'passthrough',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '1', '-pix_fmt', 'yuv420p',
    '-x264-params', 'keyint=6:min-keyint=6:scenecut=0:open-gop=0:bframes=' + (bframes ? '2' : '0'),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv');
  if (audio) args.push('-c:a', 'aac', '-ar:a', '48000', '-ac:a', stereo ? '2' : '1');
  if(language)args.push('-metadata:s:a:0','language=eng');
  if (offset) args.push('-output_ts_offset', '4');
  args.push('-f', 'mpegts', file); await runTool(ffmpeg, args);
  const raw = await probe(file), identity = await readSourceIdentity(file);
  const assessment = assessRemux({ request, probe: raw, sourceFingerprint: fingerprintRemuxSourceIdentity(identity) });
  assert.equal(assessment.status, 'qualification-required', JSON.stringify(assessment.blockers));
  return { dir, file, raw, identity, assessment };
}
function owner(qualified = true) { return new RemuxOperations({ runtimeIdentity, policyIdentity: REMUX_POLICY_ID,
  policies: qualified ? REMUX_POLICIES : [{ ...route, evidenceIds: [] }] }); }
async function prepare(f, run = runTool, signal) { return prepareTransport({ file: f.file, probe: f.raw, identity: f.identity,
  ffprobe, run, signal, budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget }); }
test('a complete but disagreeing binary projection falls back after closure and proves the same source transcript', async t => {
  const f = await fixture(t, { audio: false });
  const original = await prepare(f);
  const stat = await fs.lstat(f.file, { bigint: true });
  const stamp = Object.fromEntries(['dev', 'ino', 'size', 'nlink', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].map(key => [key, String(stat[key])]));
  const baseline = getTransportPreparation(original, f.file, f.raw, stamp);
  let altered = false, closed = false, fallbackCalls = 0;
  const token = await prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    run(file, args, options) {
      if (args.includes('-show_packets') && args.includes('-show_data')) {
        assert.equal(closed, true);
        fallbackCalls++;
      }
      if (file !== ffmpeg) return runTool(file, args, options);
      return runTool(file, args, { ...options, onChild(child) {
        child.once('close', () => { closed = true; });
        options.onChild?.(child);
      }, onStdoutChunk(chunk) {
        if (altered) return options.onStdoutChunk(chunk);
        const changed = Buffer.from(chunk);
        changed[0] ^= 1;
        altered = true;
        return options.onStdoutChunk(changed);
      } });
    },
  });
  const result = getTransportPreparation(token, f.file, f.raw, stamp);
  assert.equal(altered, true);
  assert.equal(closed, true);
  assert.equal(fallbackCalls, 1);
  assert.equal(result.sourceAcquisition.method, 'demux-packet-dump');
  assert.equal(result.sourceAcquisition.fallback.code, 'REMUX_TS_BINARY_PROJECTION');
  assert.deepEqual([...result.entries].map(([index, entry]) => [index, entry.record]),
    [...baseline.entries].map(([index, entry]) => [index, entry.record]));
});

test('native PES projection preserves the independently demuxed source records without data children', async t => {
  const f = await fixture(t, { stereo: true });
  const stat = await fs.lstat(f.file, { bigint: true });
  const stamp = Object.fromEntries(['dev', 'ino', 'size', 'nlink', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].map(key => [key, String(stat[key])]));
  const expected = getTransportPreparation(await prepare(f), f.file, f.raw, stamp);
  const calls = [];
  const token = await prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    run(file, argv, options) { calls.push([file, argv]); return runTool(file, argv, options); } });
  const actual = getTransportPreparation(token, f.file, f.raw, stamp);
  assert.equal(actual.sourceAcquisition.method, 'packet-hash-and-native-pes');
  assert.equal(actual.sourceAcquisition.bytesRead, Number(stat.size));
  assert.equal(calls.length, 2);
  assert(calls.every(([file]) => file === ffprobe));
  assert.deepEqual([...actual.entries].map(([index, entry]) => [index, entry.record]),
    [...expected.entries].map(([index, entry]) => [index, entry.record]));
});
test('native PES sink preserves complete proof across borrowed and split packets', async t => {
  const f = await fixture(t, { stereo: true });
  const baselineToken = await prepare(f);
  const sourceStamp = await fs.lstat(f.file, { bigint: true });
  const stamp = Object.fromEntries(['dev', 'ino', 'size', 'nlink', 'mtimeNs', 'ctimeNs', 'birthtimeNs']
    .map(key => [key, String(sourceStamp[key])]));
  const baseline = getTransportPreparation(baselineToken, f.file, f.raw, stamp);
  const capture = await runTool(ffprobe, ['-v', 'error', '-show_packets', '-show_data', '-of', 'json', f.file],
    { stdoutLimit: 4 * 1024 * 1024 });
  const rows = JSON.parse(capture.stdout).packets;
  const observed = await scanTransportPackets({
    file: f.file, probe: f.raw, budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    async invoke(args, maximum, sink) {
      const result = await runTool(ffprobe, args, { stdoutLimit: maximum, onStdoutChunk: chunk => sink.push(chunk) });
      assert.equal(result.exitCode, 0);
      assert.equal(result.stderr, '');
      await sink.finish();
    },
    async readSourcePayloads(streams, sinks) {
      for (const stream of streams) {
        const packets = rows.filter(row => row.stream_index === stream.index)
          .map(row => dumpBytes(row.data, row.size));
        assert(packets.length > 2 && packets[0].length > 7);
        const windows = [packets[0].subarray(0, 7), Buffer.concat([packets[0].subarray(7), packets[1]]), ...packets.slice(2)];
        const window = Buffer.alloc(Math.max(...windows.map(chunk => chunk.length)));
        for (const chunk of windows) {
          chunk.copy(window);
          await sinks.get(stream.index).push(window.subarray(0, chunk.length));
          window.fill(0);
        }
      }
    },
  });
  const proof = entries => [...entries].map(([index, entry]) => [index, entry.record, entry.firstClip, entry.lastClip]);
  assert.deepEqual(proof(observed.entries), proof(baseline.entries));
});

test('native payload mismatch closes its held source before one binary retry', async t => {
  const f = await fixture(t, { audio: false });
  const stat = await fs.lstat(f.file, { bigint: true });
  const stamp = Object.fromEntries(['dev', 'ino', 'size', 'nlink', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].map(key => [key, String(stat[key])]));
  const expected = getTransportPreparation(await prepare(f), f.file, f.raw, stamp);
  const originalOpen = fs.open;
  let sourceOpens = 0, mutated = false, projectionClosed = false;
  const pid = Number(f.raw.streams[0].id);
  t.mock.method(fs, 'open', async (...args) => {
    const fd = await originalOpen(...args);
    if (args[0] !== f.file || ++sourceOpens !== 2) return fd;
    const read = fd.read.bind(fd), close = fd.close.bind(fd);
    fd.read = async (buffer, offset, length, position) => {
      const result = await read(buffer, offset, length, position);
      if (!mutated) for (let at = offset; at + 188 <= offset + result.bytesRead; at += 188) {
        if ((((buffer[at + 1] & 31) << 8) | buffer[at + 2]) !== pid || !(buffer[at + 1] & 64)) continue;
        const pes = at + (buffer[at + 3] & 32 ? 5 + buffer[at + 4] : 4);
        const payload = pes + 9 + buffer[pes + 8];
        if (payload >= at + 188) continue;
        buffer[payload] ^= 1;
        mutated = true;
        break;
      }
      return result;
    };
    fd.close = async () => { await close(); projectionClosed = true; };
    return fd;
  });
  let metadataCalls = 0, binaryCalls = 0;
  const token = await prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    run(file, argv, options) {
      if (argv.includes('-show_data_hash')) metadataCalls++;
      if (file === ffmpeg) { assert(projectionClosed); binaryCalls++; }
      assert(!(argv.includes('-show_packets') && argv.includes('-show_data')));
      return runTool(file, argv, options);
    } });
  const actual = getTransportPreparation(token, f.file, f.raw, stamp);
  assert(mutated);
  assert.equal(metadataCalls, 1);
  assert.equal(binaryCalls, 1);
  assert.equal(actual.sourceAcquisition.method, 'packet-hash-and-binary-demux');
  assert.equal(actual.sourceAcquisition.nativeFallback.code, 'REMUX_TS_BINARY_PROJECTION');
  assert.equal(actual.sourceAcquisition.nativeFallback.bytesRead, Number(stat.size));
  assert.deepEqual([...actual.entries].map(([index, entry]) => [index, entry.record]),
    [...expected.entries].map(([index, entry]) => [index, entry.record]));
});

test('native packet hash disagreement drains before binary and legacy fallback', async t => {
  const f = await fixture(t, { audio: false });
  const stat = await fs.lstat(f.file, { bigint: true });
  const stamp = Object.fromEntries(['dev', 'ino', 'size', 'nlink', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].map(key => [key, String(stat[key])]));
  const expected = getTransportPreparation(await prepare(f), f.file, f.raw, stamp);
  const calls = [];
  let binaryClosed = false;
  const token = await prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    run(file, argv, options) {
      if (argv.includes('-show_data_hash')) {
        calls.push('independent packet metadata');
        return replayMutant(file, argv, options, json => { json.packets[0].data_hash = 'SHA256:' + 'a'.repeat(64); });
      }
      if (file === ffmpeg) {
        calls.push('binary');
        return runTool(file, argv, { ...options, onChild(child) {
          child.once('close', () => { binaryClosed = true; });
          options.onChild?.(child);
        } });
      }
      calls.push('complete packet dump');
      assert.equal(binaryClosed, true);
      return runTool(file, argv, options);
    } });
  const actual = getTransportPreparation(token, f.file, f.raw, stamp);
  assert.deepEqual(calls, ['independent packet metadata', 'binary', 'complete packet dump']);
  assert.equal(actual.sourceAcquisition.method, 'demux-packet-dump');
  assert.equal(actual.sourceAcquisition.nativeFallback.code, 'REMUX_TS_BINARY_PROJECTION');
  assert.equal(actual.sourceAcquisition.fallback.code, 'REMUX_TS_BINARY_PROJECTION');
  assert.deepEqual([...actual.entries].map(([index, entry]) => [index, entry.record]),
    [...expected.entries].map(([index, entry]) => [index, entry.record]));
});

test('late metadata failure wins after the overlapping native projection has closed', async t => {
  const f = await fixture(t, { audio: false });
  const { promise: nativeClosed, resolve: markNativeClosed } = Promise.withResolvers();
  const originalOpen = fs.open;
  let sourceOpens = 0, payloadReads = 0;
  t.mock.method(fs, 'open', async (...args) => {
    const fd = await originalOpen(...args);
    if (args[0] !== f.file || ++sourceOpens !== 2) return fd;
    const read = fd.read.bind(fd), close = fd.close.bind(fd);
    fd.read = async (...values) => { payloadReads++; return read(...values); };
    fd.close = async () => { await close(); markNativeClosed(); };
    return fd;
  });
  let metadataCalls = 0;
  await assert.rejects(prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    async run(file, argv, options) {
      assert(file === ffprobe && argv.includes('-show_packets') && argv.includes('-show_data_hash'));
      metadataCalls++;
      const captured = await replayMutant(file, argv, options, json => {
        json.packets[0].data_hash = 'SHA256:' + 'a'.repeat(64);
      });
      let timer;
      try {
        await Promise.race([nativeClosed, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Native projection did not close during metadata capture.')), 2000);
        })]);
      } finally { clearTimeout(timer); }
      return { ...captured, stderr: 'Late independent probe warning.' };
    },
  }), { code: 'REMUX_TS_DEMUX' });
  assert.equal(metadataCalls, 1);
  assert.equal(sourceOpens, 2);
  assert(payloadReads > 0);
});

test('a recoverable metadata cap cannot hide a native handle-close failure', async t => {
  const f = await fixture(t, { audio: false });
  const originalOpen = fs.open;
  let sourceOpens = 0, handleReleased = false, metadataCalls = 0;
  t.mock.method(fs, 'open', async (...args) => {
    const fd = await originalOpen(...args);
    if (args[0] !== f.file || ++sourceOpens !== 2) return fd;
    const close = fd.close.bind(fd);
    fd.close = async () => {
      await close();
      handleReleased = true;
      throw Object.assign(new Error('Injected source close failure'), { code: 'EIO' });
    };
    return fd;
  });
  await assert.rejects(prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    async run(file, argv) {
      assert(file === ffprobe && argv.includes('-show_packets') && argv.includes('-show_data_hash'));
      metadataCalls++;
      throw Object.assign(new Error('Injected recoverable metadata cap'), { code: 'REMUX_TS_BINARY_PROJECTION' });
    },
  }), { code: 'EIO' });
  assert.equal(metadataCalls, 1);
  assert.equal(sourceOpens, 2);
  assert.equal(handleReleased, true);
});

test('cancel during the held native source read closes it without fallback', async t => {
  const f = await fixture(t, { audio: false }), controller = new AbortController();
  const originalOpen = fs.open;
  let sourceOpens = 0, projectionClosed = false, metadataCalls = 0;
  t.mock.method(fs, 'open', async (...args) => {
    const fd = await originalOpen(...args);
    if (args[0] !== f.file || ++sourceOpens !== 2) return fd;
    const read = fd.read.bind(fd), close = fd.close.bind(fd);
    fd.read = async (...values) => {
      const result = await read(...values);
      controller.abort();
      return result;
    };
    fd.close = async () => { await close(); projectionClosed = true; };
    return fd;
  });
  await assert.rejects(prepareTransport({ file: f.file, probe: f.raw, identity: f.identity, ffmpeg, ffprobe, nativePayload: true,
    signal: controller.signal, budget: deriveRemuxAssessmentBudget(f.assessment, f.identity.size, 'packet-identity-v1').budget,
    run(file, argv, options) {
      assert(file === ffprobe && argv.includes('-show_packets') && argv.includes('-show_data_hash'));
      metadataCalls++;
      return runTool(file, argv, options);
    } }), { code: 'CANCELLED' });
  assert.equal(metadataCalls, 1);
  assert(projectionClosed);
});

async function complete(t, shape = {}, mutant = null) {
  const f = await fixture(t, shape), api = owner(), output = path.join(f.dir, 'out.mp4'), outputId = randomUUID();
  const plan = api.prepare({ assessment: f.assessment, request, input: f.file, output, outputId, sourceIdentity: f.identity });
  assert.equal(plan.args[plan.args.indexOf('-movie_timescale')+1],'90000');
  assert.equal(plan.args[plan.args.indexOf('-video_track_timescale')+1],'90000');
  const selection = api.select({ plan, settings: null, sourceIdentity: f.identity, sourceProbeFingerprint: plan.sourceProbeFingerprint,
    runtimeIdentity, environment: null, budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS });
  assert.ok(selection); const transportPreparation = await prepare(f);
  await runTool(ffmpeg, api.resolveInvocation(plan, { output }));
  if (mutant?.native) {
    const bytes = await fs.readFile(output), edited = mutant.native(bytes);
    await fs.writeFile(output, Buffer.isBuffer(edited) ? edited : bytes);
  }
  const outputProbe = await probe(output);
  const controller=new AbortController();let opened=0,closed=0;
  const calls = [], run = async (file, args, opts) => {
    calls.push(args);
    await mutant?.beforeRun?.(args, controller);
    const cancel=mutant?.cancelAt&&(mutant.cancelAt==='packets'?args.includes('-show_packets'):
      mutant.cancelAt==='headers'?args.some(a=>a.includes('h264_metadata')):args.includes('rawvideo'));
    if(cancel)return runTool(file,args,{...opts,onChild(child){opened++;child.once('close',()=>{closed++;});opts.onChild?.(child);controller.abort();}});
    if(mutant?.run) return mutant.run(file, args, opts, () => runTool(file, args, opts));
    if(mutant?.change && args.includes('-show_packets')) return replayMutant(file,args,opts,mutant.change);
    return runTool(file, args, opts);
  };
  const evidence = await collectRemuxEvidence({ assessment: f.assessment, runtimeIdentity: mutant?.runtimeIdentity || runtimeIdentity, outputId, sourceProbe: f.raw, outputProbe,
    sourcePath: f.file, outputPath: output, stageDirectory: f.dir, ffmpeg, ffprobe, run, budget: EVIDENCE_BUDGET,
    verificationMethod: 'packet-identity-v1', transportPreparation: mutant?.missingTransportPreparation ? undefined : transportPreparation,
    maxConcurrentChildren: 2, signal: controller.signal,
    isGroupPeerFailure: mutant?.isGroupPeerFailure });
  if (mutant?.collectOnly) return { ...f, evidence };
  if(mutant){assert.equal(evidence.status,mutant.cancelAt?'cancelled':'failed');assert.equal(evidence.failure.code,mutant.code,JSON.stringify(evidence.failure));
    if(mutant.cancelAt){assert.ok(opened>0);assert.equal(closed,opened);}
    assert.throws(()=>api.validate(plan,outputProbe,evidence),{code:'REMUX_EVIDENCE_RECEIPT_REQUIRED'});return {...f,evidence};}
  assert.equal(evidence.status, 'completed', JSON.stringify(evidence.failure));
  const result = api.validate(plan, outputProbe, evidence); assert.equal(result.valid, true, JSON.stringify(result));
  assert.equal(evidence.verificationClaim.completeAudioDecoded, false);
  const videoComparison=evidence.comparisons.find(c=>Object.hasOwn(c,'sourceBFrames'));
  assert.equal(videoComparison.sourceBFrames,videoComparison.outputBFrames);
  if(shape.bframes!==false)assert.equal(videoComparison.sourceBFrames,2);
  assert.deepEqual(evidence.transport.nalMovements, []); assert.equal(evidence.transport.headDroppedPackets, 0);
  assert.deepEqual(evidence.readAccounting.completeOperations.map(c => [c.side, c.operation]), [
    ['source', 'transport-integrity'], ['source', 'packet-probe-during-preparation'],
    ['output', 'output-all-packets'], ['output', 'output-0-complete-parameters'], ['output', 'output-seal']
  ]);
  assert.equal(evidence.readAccounting.physicalIOBytes, null);
  assert.equal(evidence.readAccounting.partialOperations.filter(c => c.operation === 'native-edit-list-metadata').length, 1);
  assert.equal(calls.filter(a => a.includes('-show_packets')).length, 1);
  assert.ok(calls.every(a => !a.includes('-show_frames') && !a.includes('pcm_f32le')));
  return { ...f, api, plan, evidence, output, outputProbe };
}
for (const outcome of ['success', 'sync failure', 'cancel at endpoint check', 'cancel at terminal sync']) test('regular Windows TS joins overlapped evidence sync through ' + outcome, async t => {
  const open = fs.open.bind(fs), entering = Promise.withResolvers(), release = Promise.withResolvers();
  let opened = 0, live = 0, closed = 0, syncs = 0, peak = 0, observedBeforeDecode = false;
  let jobController, terminalSyncReached = false;
  const watchdog = setTimeout(() => { entering.resolve(false); release.resolve(); }, 12000);
  t.mock.method(fs, 'open', async (file, flags, ...args) => {
    const handle = await open(file, flags, ...args);
    if (flags !== 'r+' || !path.basename(path.dirname(file)).startsWith('remux-evidence-')) return handle;
    const first = ++opened === 1;
    live++; peak = Math.max(peak, live);
    const sync = handle.sync.bind(handle), close = handle.close.bind(handle);
    handle.sync = async () => {
      syncs++;
      if (first) {
        entering.resolve(true);
        await release.promise;
        if (outcome === 'sync failure') throw Object.assign(Error('injected stream durability failure'), { code: 'EIO' });
      }
      if (outcome === 'cancel at terminal sync' && /^child-[45]\.stdout$/.test(path.basename(file))) {
        terminalSyncReached = true;
        jobController.abort();
      }
      await sync();
    };
    handle.close = async () => { await close(); live--; closed++; };
    return handle;
  });
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async beforeRun(args, controller) {
      if (!args.includes('rawvideo') || jobController) return;
      jobController = controller;
      try {
        assert(await entering.promise, 'Deferred sync did not start before endpoint decoding.');
        assert(live > 0);
        observedBeforeDecode = true;
        if (outcome === 'cancel at endpoint check') controller.abort();
      } finally { release.resolve(); }
    },
  }).finally(() => { clearTimeout(watchdog); release.resolve(); });
  assert(observedBeforeDecode);
  assert.equal(live, 0);
  assert.equal(opened, closed);
  assert.ok(peak <= 8);
  if (outcome === 'success') {
    assert.equal(evidence.status, 'completed', JSON.stringify(evidence.failure));
    assert.equal(syncs, evidence.profile.deferredSyncs);
    assert.equal(syncs, 8);
    assert(evidence.profile.overlappedSyncWallMs > 0);
  } else {
    if (outcome === 'cancel at terminal sync') assert(terminalSyncReached);
    assert.equal(evidence.status, outcome.startsWith('cancel') ? 'cancelled' : 'failed');
    assert.equal(evidence.failure.code, outcome.startsWith('cancel') ? 'CANCELLED' : 'EIO');
    assert.equal(evidence.essenceEvidence, null);
    assert(!evidence.artifacts.some(item => path.basename(item.path) === 'receipt.json'));
  }
});

test('regular Windows joins the independent raw headers and held native inventory before packet checks', async t => {
  const open = fs.open.bind(fs);
  const reading = Promise.withResolvers(), headerStarted = Promise.withResolvers();
  const watchdog = setTimeout(() => { reading.resolve(false); headerStarted.resolve(false); }, 5000);
  let outputHandles = 0, inventoryClosed = false, headersClosed = false;
  t.mock.method(fs, 'open', async (file, flags, ...rest) => {
    const handle = await open(file, flags, ...rest);
    if (flags !== 'r' || path.basename(file) !== 'out.mp4' || ++outputHandles !== 2) return handle;
    const read = handle.read.bind(handle), close = handle.close.bind(handle);
    handle.read = async (...args) => {
      reading.resolve(true);
      assert(await headerStarted.promise, 'The raw-header child should start while the native reader is live.');
      return read(...args);
    };
    handle.close = async () => { await close(); inventoryClosed = true; };
    return handle;
  });
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async run(file, args, opts, run) {
      if (args.includes('-show_streams')) {
        assert(await reading.promise, 'The native reader should start before waiting on the header child.');
        return runTool(file, args, { ...opts, onChild(child) {
          child.once('close', () => { headersClosed = true; });
          opts.onChild?.(child);
          headerStarted.resolve(true);
        } });
      }
      assert(inventoryClosed && headersClosed, 'No packet, CBS or endpoint child before both observations settle.');
      return run();
    },
  }).finally(() => clearTimeout(watchdog));
  assert.equal(evidence.status, 'completed', JSON.stringify(evidence.failure));
  assert.equal(evidence.invocations.filter(call => call.label === 'output-stream-headers').length, 1);
});

for (const boundary of ['prepared source', 'held stage']) test('regular Windows refuses an invalid ' + boundary + ' before the raw-header child', async t => {
  if (boundary === 'held stage') {
    const open = fs.open.bind(fs);
    let changed = false;
    t.mock.method(fs, 'open', async (file, flags, ...rest) => {
      const handle = await open(file, flags, ...rest);
      if (flags !== 'r' || path.basename(file) !== 'out.mp4' || changed) return handle;
      changed = true;
      const stat = handle.stat.bind(handle);
      handle.stat = async (...args) => { const current = await stat(...args); current.ino += 1n; return current; };
      return handle;
    });
  }
  const { evidence } = await complete(t, {}, { collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    missingTransportPreparation: boundary === 'prepared source' });
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, boundary === 'prepared source' ? 'REMUX_TS_PREPARATION_REQUIRED' : 'REMUX_EVIDENCE_CHANGED');
  assert.equal(evidence.invocations.length, 0);
  assert.equal(evidence.essenceEvidence, null);
});

test('an unclassified native output atom remains the refusal when the raw-header child also fails', async t => {
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    native: bytes => Buffer.concat([bytes, Buffer.from('000000087a7a7a7a', 'hex')]),
    async run(_file, args) {
      assert(args.includes('-show_streams') && args.includes('-show_data'));
      throw new ToolError('TOOL_FAILED', 'Independent raw-header acquisition failed.');
    },
  });
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, 'REMUX_NATIVE_UNCLASSIFIED');
  assert.deepEqual(evidence.invocations.map(call => [call.label, call.status]), [['output-stream-headers', 'failed']]);
  assert.equal(evidence.essenceEvidence, null);
});

test('Cancel during raw-header acquisition joins the native inventory and closes the header child', async t => {
  let controller, attempts = 0, closed = 0;
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    beforeRun(_args, current) { controller = current; },
    async run(file, args, opts) {
      assert(args.includes('-show_streams') && args.includes('-show_data'));
      return runTool(file, args, { ...opts, onChild(child) {
        attempts++;
        child.once('close', () => { closed++; });
        opts.onChild?.(child);
        controller.abort();
      } });
    },
  });
  assert.deepEqual([attempts, closed], [1, 1]);
  assert.equal(evidence.status, 'cancelled');
  assert.equal(evidence.failure.code, 'CANCELLED');
  assert.equal(evidence.invocations.length, 1);
  assert.equal(evidence.essenceEvidence, null);
});

test('regular Windows starts both output checks and joins them before endpoint decoding', async t => {
  const ready = Promise.withResolvers();
  const running = new Set(), finished = new Set();
  const watchdog = setTimeout(() => ready.resolve(), 5000);
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async run(_file, args, _opts, run) {
      const role = args.includes('-show_packets') ? 'packets' : args.some(arg => arg.includes('h264_metadata')) ? 'coded headers' : null;
      if (!role) {
        if (args.includes('rawvideo')) assert.equal(finished.size, 2, 'The endpoint child cannot borrow a still-live check slot.');
        return run();
      }
      running.add(role);
      if (running.size === 2) ready.resolve();
      await ready.promise;
      assert.equal(running.size, 2, 'Both independent checks should start before either finishes.');
      const result = await run();
      finished.add(role);
      return result;
    },
  }).finally(() => clearTimeout(watchdog));
  assert.equal(evidence.status, 'completed', JSON.stringify(evidence.failure));
  assert.equal(finished.size, 2);
  assert.equal(evidence.profile.peakChildren, 2);
});

for (const failingRole of ['packets', 'coded headers']) test('regular Windows reports the causal ' + failingRole + ' failure after the peer settles', async t => {
  const started = Promise.withResolvers(), roles = new Set();
  const primary = new ToolError(failingRole === 'packets' ? 'REMUX_PACKET_PAYLOAD' : 'TOOL_FAILED', 'First owned invocation failure.');
  const peer = new ToolError('INVALID_REMUX_RUNTIME_GROUP', 'The peer lost its slot after the group failed.');
  const watchdog = setTimeout(() => started.resolve(), 5000);
  let peerSettled = false;
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    isGroupPeerFailure(error) { return error === peer; },
    async run(_file, args, _opts, run) {
      const role = args.includes('-show_packets') ? 'packets' : args.some(arg => arg.includes('h264_metadata')) ? 'coded headers' : null;
      if (!role) {
        assert(!args.includes('rawvideo'), 'No endpoint child is allowed after a paired check failed.');
        return run();
      }
      roles.add(role);
      if (roles.size === 2) started.resolve();
      await started.promise;
      assert.equal(roles.size, 2);
      if (role === failingRole) throw primary;
      await new Promise(resolve => setImmediate(resolve));
      peerSettled = true;
      throw peer;
    },
  }).finally(() => clearTimeout(watchdog));
  assert(peerSettled);
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, failingRole === 'packets' ? 'REMUX_PACKET_PAYLOAD' : 'REMUX_H264_HEADER_SYNTAX');
  assert.equal(evidence.essenceEvidence, null);
  assert.equal(evidence.invocations.filter(call => call.status === 'failed').length, 2);
  assert(!evidence.artifacts.some(artifact => path.basename(artifact.path) === 'receipt.json'));
});

test('regular Windows still refuses an independently probed packet mismatch after the coded-header check', async t => {
  let checked = false;
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async run(file, args, opts, run) {
      assert(!args.includes('rawvideo'));
      if (args.includes('-show_packets')) return replayMutant(file, args, opts, payload => {
        const video = payload.packets.find(packet => packet.codec_type === 'video');
        assert(video);
        video.data_hash = 'SHA256:' + 'a'.repeat(64);
      });
      const result = await run();
      if (args.some(arg => arg.includes('h264_metadata'))) checked = true;
      return result;
    },
  });
  assert(checked);
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, 'REMUX_PACKET_PAYLOAD');
  assert(!evidence.essenceEvidence);
});

test('an independent packet clock mismatch remains primary when the paired coded-header check also fails', async t => {
  const packetCapture = Promise.withResolvers();
  const watchdog = setTimeout(() => packetCapture.resolve(false), 5000);
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async run(file, args, opts, run) {
      assert(!args.includes('rawvideo'));
      if (args.includes('-show_packets')) {
        const result = await replayMutant(file, args, opts, data => {
          const video = data.packets.find(packet => packet.codec_type === 'video');
          video.pts++;
          delete video.pts_time;
        });
        packetCapture.resolve(true);
        return result;
      }
      if (args.some(arg => arg.includes('h264_metadata'))) {
        assert(await packetCapture.promise, 'The independent metadata read must complete.');
        throw new ToolError('TOOL_FAILED', 'Independent coded-header failure.');
      }
      return run();
    },
  }).finally(() => clearTimeout(watchdog));
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, 'REMUX_TS_PACKET_IDENTITY');
  assert.equal(evidence.invocations.find(call => call.label.endsWith('-complete-parameters')).status, 'failed');
  assert(!evidence.essenceEvidence);
});

test('regular Windows Cancel during the paired output checks closes both owned children', async t => {
  let controller, started = 0, closed = 0;
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    beforeRun(_args, current) { controller = current; },
    async run(file, args, opts, run) {
      assert(!args.includes('rawvideo'));
      if (!args.includes('-show_packets') && !args.some(arg => arg.includes('h264_metadata'))) return run();
      return runTool(file, args, { ...opts, onChild(child) {
        child.once('close', () => { closed++; });
        opts.onChild?.(child);
        if (++started === 2) controller.abort();
      } });
    },
  });
  assert.deepEqual([started, closed], [2, 2]);
  assert.equal(evidence.status, 'cancelled');
  assert.equal(evidence.failure.code, 'CANCELLED');
  assert(!evidence.essenceEvidence);
});

test('regular Windows refuses incomplete independent stream headers before starting either output check', async t => {
  const { evidence } = await complete(t, {}, {
    collectOnly: true, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    async run(file, args, opts) {
      assert(args.includes('-show_streams') && args.includes('-show_data'));
      return replayMutant(file, args, opts, payload => { payload.streams.pop(); });
    },
  });
  assert.equal(evidence.status, 'failed');
  assert.equal(evidence.failure.code, 'REMUX_CODEC_PARAMETERS');
  assert.equal(evidence.invocations.length, 1);
});

for (const [name, shape] of Object.entries({ 'H264 plus ADTS AAC': {}, 'video only': { audio: false },
  'non-zero start': { offset: true }, 'B frames': { bframes: true }, 'stereo AAC': { stereo: true }, 'ISO639 language': {language:true}, 'variable timestamps': { audio: false, vfr: true } }))
  test('generated TS packet-identity: ' + name, async t => { await complete(t, shape); });
test('six production routes are evidenced while an injected empty-evidence TS route still refuses preparation', async t => {
  const f = await fixture(t); assert.equal(REMUX_POLICIES.length, 6); assert.ok(REMUX_POLICIES.every(p => p.evidenceIds.length));
  assert.deepEqual(route.evidenceIds, ['ts-mp4', 'ts-video-mp4', 'ts-offset-mp4', 'ts-long-mp4', 'ts-refused', 'ts-refused-cut']
    .map(label => '1865c531-2809-4170-870e-29f56dfc97a3:' + label));
  assert.throws(() => owner(false).prepare({ assessment: f.assessment, request, input: f.file,
    output: path.join(f.dir, 'never.mp4'), outputId: randomUUID(), sourceIdentity: f.identity }), { code: 'REMUX_QUALIFICATION_REQUIRED' });
  assert.equal((await fs.readdir(f.dir)).length, 1);
});
function dump(data){const lines=[];for(let at=0;at<data.length;at+=16){const hex=data.subarray(at,at+16).toString('hex').match(/.{1,4}/g).join(' ');
  lines.push(at.toString(16).padStart(8,'0')+': '+hex.padEnd(39,' ')+'  .');}return '\n'+lines.join('\n')+'\n';}
async function replayMutant(file,args,opts,change){
  const r=await runTool(file,args,{...opts,onStdoutChunk:undefined,stdoutLimit:32*1024*1024});const p=JSON.parse(r.stdout);change(p);
  const bytes=Buffer.from(JSON.stringify(p));await opts.onStdoutChunk(bytes);
  return {...r,stdout:'',stdoutCapture:{streamed:true,truncated:false,totalBytes:bytes.length}};
}
test('complete TS verifier kills ordered NAL, AAC, sample-description and exact-clock mutants',async t=>{
  const changeNals=edit=>p=>{const packet=p.packets.find(s=>s.codec_type==='video'),ns=transportNals(dumpBytes(packet.data,Number(packet.size)),'avcc').map(n=>Buffer.from(n));
    const data=admission.avcNals(edit(ns));packet.data=dump(data);packet.size=String(data.length);};
  const cases=[
    {name:'one NAL payload byte',code:'REMUX_PACKET_PAYLOAD',change:changeNals(ns=>{ns.at(-1)[ns.at(-1).length-1]^=1;return ns;})},
    {name:'SPS NAL dropped',code:'REMUX_PACKET_PAYLOAD',change:changeNals(ns=>ns.filter(n=>(n[0]&31)!==7))},
    {name:'NAL reordered',code:'REMUX_PACKET_PAYLOAD',change:changeNals(ns=>[ns[1],ns[0],...ns.slice(2)])},
    {name:'AUD removed',code:'REMUX_PACKET_PAYLOAD',change:changeNals(ns=>ns.filter(n=>(n[0]&31)!==9))},
    {name:'SEI removed',code:'REMUX_PACKET_PAYLOAD',change:changeNals(ns=>ns.filter(n=>(n[0]&31)!==6))},
    {name:'SPS differs in band',code:'REMUX_TS_PARAMETER_CHANGE',change:changeNals(ns=>{const s=ns.find(n=>(n[0]&31)===7);s[s.length-1]^=1;return ns;})},
    {name:'sample description differs',code:'REMUX_TS_PARAMETER_CHANGE',change:p=>{const s=p.streams.find(s=>s.codec_type==='video'),b=dumpBytes(s.extradata,s.extradata_size);
      let at=6;for(let i=0;i<(b[5]&31);i++)at+=2+b.readUInt16BE(at);at++;const size=b.readUInt16BE(at);at+=2;b[at+size-1]^=1;s.extradata=dump(b);}},
    {name:'one AAC payload byte',code:'REMUX_PACKET_PAYLOAD',change:p=>{const a=p.packets.find(s=>s.codec_type==='audio'),b=dumpBytes(a.data,Number(a.size));b[b.length-1]^=1;a.data=dump(b);}},
    {name:'shifted PTS',code:'REMUX_TS_PACKET_IDENTITY',change:p=>{const v=p.packets.find(s=>s.codec_type==='video');v.pts++;delete v.pts_time;}},
    {name:'changed AV offset',code:'REMUX_TS_PACKET_IDENTITY',change:p=>{for(const a of p.packets.filter(s=>s.codec_type==='audio')){a.pts++;a.dts++;delete a.pts_time;delete a.dts_time;}}},
  ];
  for(const mutant of cases) await t.test(mutant.name,async t=>{await complete(t,{},mutant);});
});

test('complete verifier inspects sealed native video and audio edit rates beyond demuxed packet identity', async t => {
  for (const [name, track] of [['video', 0], ['audio', 1]]) await t.test(name + ' rate 0x00020000', async t => {
    await complete(t, {}, { code: 'REMUX_EDIT_RATE_UNSUPPORTED', native: b => {
      let at = -1;
      for (let i = 0; i <= track; i++) at = b.indexOf(Buffer.from('elst'), at + 1);
      assert.ok(at > 0); assert.equal(b[at + 4], 0);
      const count = b.readUInt32BE(at + 8); assert.equal(count, 2);
      b.writeUInt32BE(0x00020000, at + 12 + (count - 1) * 12 + 8);
    } });
  });
});

test('complete collector refuses every native playback-control and header-duration mutant', async t => {
  const cases = [
    ['audio track volume zero', 'tkhd', 1, 36, 2, 0, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['audio track disabled', 'tkhd', 1, 1, 3, 0, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['video track volume nonzero', 'tkhd', 0, 36, 2, 256, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['track layer', 'tkhd', 0, 32, 2, 1, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['track matrix', 'tkhd', 0, 40, 4, 131072, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['video display width', 'tkhd', 0, 76, 4, 32 * 65536, 'REMUX_TRACK_GEOMETRY_UNSUPPORTED'],
    ['video display height', 'tkhd', 0, 80, 4, 32 * 65536, 'REMUX_TRACK_GEOMETRY_UNSUPPORTED'],
    ['audio balance', 'smhd', 0, 4, 2, 256, 'REMUX_SOUND_BALANCE_UNSUPPORTED'],
    ['movie volume zero', 'mvhd', 0, 24, 2, 0, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['movie rate 2.0', 'mvhd', 0, 20, 4, 131072, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['movie matrix', 'mvhd', 0, 36, 4, 131072, 'REMUX_OUTPUT_PLAYBACK_UNEXPECTED'],
    ['movie duration one tick', 'mvhd', 0, 16, 4, 1, 'REMUX_MOVIE_DURATION_UNEXPECTED'],
    ['video media duration one tick', 'mdhd', 0, 16, 4, 1, 'REMUX_MEDIA_DURATION_UNEXPECTED'],
    ['track duration one tick off', 'tkhd', 0, 20, 4, null, 'REMUX_TRACK_DURATION_UNEXPECTED'],
  ];
  for (const [name, type, occurrence, offset, width, value, code] of cases) await t.test(name, async t => {
    await complete(t, {}, { code, native: b => {
      let at = -1; for (let i = 0; i <= occurrence; i++) at = b.indexOf(Buffer.from(type), at + 1);
      assert.ok(at > 0); const target = at + 4 + offset; assert.equal(b[at + 4], 0);
      b.writeUIntBE(value ?? b.readUIntBE(target, width) + 1, target, width);
    } });
  });
});
test('mid-stream ADTS header changes refuse during preparation',async t=>{
  const f=await fixture(t);
  await assert.rejects(prepare(f,(file,args,opts)=>replayMutant(file,args,opts,p=>{
    const a=p.packets.filter(s=>s.codec_type==='audio')[1],b=dumpBytes(a.data,Number(a.size));b[2]^=4;a.data=dump(b);
  })),{code:'REMUX_TS_ADTS_CONFIG'});
});
test('TS verification cancellation closes the packet, header and boundary-decoder child before refusing authority',async t=>{
  for(const cancelAt of ['packets','headers','windows'])await complete(t,{}, {cancelAt,code:'CANCELLED',change:()=>{}});
});
test('incomplete initialization, changed source and unknown transport side metadata fail closed',async t=>{
  assert.throws(()=>initialization(nals().slice(0,1),stream()),{code:'REMUX_TS_INITIALIZATION'});
  const f=await fixture(t);
  await assert.rejects(prepare({...f,identity:{...f.identity,size:'1'}}),{code:'REMUX_TS_SOURCE_CHANGED'});
  for(const entry of [{side_data_type:'MPEGTS Stream ID',id:999},{side_data_type:'Unknown functional data',id:224}])
    await assert.rejects(prepare(f,(file,args,opts)=>replayMutant(file,args,opts,p=>{p.packets[0].side_data_list=[entry];})),{code:'REMUX_TS_PACKET_SIDE_DATA'});
  for(const value of [null,{},Array(17).fill({side_data_type:'MPEGTS Stream ID',id:224})])
    await assert.rejects(prepare(f,(file,args,opts)=>replayMutant(file,args,opts,p=>{p.packets[0].side_data_list=value;})),{code:'REMUX_TS_PACKET_SIDE_DATA'});
});
test('two audio TS is refused before preparation', async t => {
  const dir = await temp(t); // fixture() deliberately asserts positive admission, so generate directly.
  const file = path.join(dir, 'two.ts'); await runTool(ffmpeg, ['-v','error','-f','lavfi','-i','color=s=128x72:r=30:d=0.2',
    '-f','lavfi','-i','sine=r=48000:d=0.2','-map','0:v','-map','1:a','-map','1:a','-c:v','libx264','-threads','1',
    '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-c:a','aac','-f','mpegts',file]);
  const p = await probe(file), a = assessRemux({ request, probe: p, sourceFingerprint: 'a'.repeat(64) });
  assert.ok(a.blockers.some(b => b.code === 'REMUX_TS_AUDIO_COUNT'));
});

test('native TS language audio-type selection is refused during preparation before Ready',async t=>{
  const f=await fixture(t,{language:true}),bytes=await fs.readFile(f.file),pattern=Buffer.from([10,4,101,110,103,0]);let changed=0;
  for(let at=0;at+188<=bytes.length;at+=188){const pid=((bytes[at+1]&31)<<8)|bytes[at+2];if(pid!==f.raw.programs[0].pmt_pid)continue;
    const pos=bytes.subarray(at,at+188).indexOf(pattern);if(pos>=0){bytes[at+pos+5]=2;changed++;}}
  assert.ok(changed>0);await fs.writeFile(f.file,bytes);f.identity=await readSourceIdentity(f.file);
  await assert.rejects(prepare(f),{code:require('../src/remux-native-inventory.cjs').INVENTORY.find(r=>r.tag===10).code});
});
test('transport preparation cannot be replaced with a serialized token', async t => {
  const f = await complete(t); const { getTransportPreparation } = require('../src/remux-transport-evidence.cjs');
  assert.throws(() => getTransportPreparation({ kind:'main-owned-ts-packet-preparation-v1' }, f.file, f.raw, f.evidence.sourceBefore), { code: 'REMUX_TS_PREPARATION_REQUIRED' });
});

function stream() { return { index: 0, codec_type: 'video', codec_name: 'h264', profile: 'High', level:40, width: 2,height:2,
  pix_fmt:'yuv420p',field_order:'progressive',
  sample_aspect_ratio:'1:1',color_range:'tv',color_primaries:'bt709',color_transfer:'bt709',color_space:'bt709' }; }
const nals = () => [admission.sps({width:2,height:2,level:40}), admission.pps(), admission.sei(), admission.packet(0).subarray(4)];
const annex = ns => Buffer.concat(ns.flatMap(n => [Buffer.from([0,0,0,1]),n]));
test('canonical AVC keeps AUD, SPS/PPS, filler and all ordered payloads', () => {
  const ns = nals(), admitted = initialization(ns, stream()), all = [Buffer.from([9,240]),...ns,Buffer.from([12,255,128])];
  const a = canonicalTransportVideo(annex(all),'annexb',admitted,true), b = canonicalTransportVideo(a.data,'avcc',admitted,true);
  assert.equal(a.sha256,b.sha256); assert.deepEqual(a.units.map(n=>n.type),[9,7,8,6,5,12]);
  for (const mutate of [values => { const v = values.map(n=>Buffer.from(n)); v[4][v[4].length-1]^=1; return v; },
    values=>values.filter((_,i)=>i!==3), values=>[values[1],values[0],...values.slice(2)], values=>values.slice(0,-1)]) {
    const b=canonicalTransportVideo(annex(mutate(all)),'annexb',admitted,true); assert.notEqual(a.sha256,b.sha256);
  }
  const changed=all.map(n=>Buffer.from(n)); changed[1][4]^=1;
  assert.throws(()=>canonicalTransportVideo(annex(changed),'annexb',admitted,true),{code:'REMUX_TS_PARAMETER_CHANGE'});
  assert.throws(()=>canonicalTransportVideo(annex([Buffer.from([65,128])]),'annexb',admitted,true),{code:'REMUX_TS_HEAD_NOT_KEYFRAME'});
});
test('native Annex B hashing and header checks match materialized AVCC', async () => {
  const source = stream(), admitted = initialization(nals(), source);
  const limits = { maxBytes: 1024, maxUnits: 32 };
  const direct = createRemuxHeaderSink(admitted, source, limits, 'avcc');
  const packed = createRemuxHeaderSink(admitted, source, limits, 'avcc');
  const packets = [
    annex(nals()),
    Buffer.concat([Buffer.from([0, 0, 0, 0, 1, 9, 240, 0, 0, 1]), admission.packet(1).subarray(4),
      Buffer.from([0, 0, 1, 12, 255, 128, 0, 0])]),
  ];
  for (let index = 0; index < packets.length; index++) {
    const bytes = packets[index], first = index === 0;
    const canonical = canonicalTransportVideo(bytes, 'annexb', admitted, first);
    const hashed = hashCanonicalAnnexB(bytes, admitted, first);
    assert.equal(hashed.size, canonical.data.length);
    assert.equal(hashed.sha256, canonical.sha256);
    assert.deepEqual(hashed.units, canonical.units);
    await direct.pushCompleteAvccPacket(hashed.nals);
    await packed.push(canonical.data);
    direct.endPacket();
    packed.endPacket();
  }
  assert.deepEqual(await direct.finish(), await packed.finish());

  const unsupported = annex([Buffer.from([13, 128])]);
  const hashed = hashCanonicalAnnexB(unsupported, admitted, false);
  const canonical = canonicalTransportVideo(unsupported, 'annexb', admitted);
  for (const [maxBytes, code] of [[5, 'REMUX_PROPORTIONAL_BUDGET'], [32, 'REMUX_H264_PARAMETER_EXTENSION']]) {
    const budget = { ...limits, maxBytes };
    await assert.rejects(createRemuxHeaderSink(admitted, source, budget, 'avcc').pushCompleteAvccPacket(hashed.nals), { code });
    await assert.rejects(createRemuxHeaderSink(admitted, source, budget, 'avcc').push(canonical.data), { code });
  }
  const partial = createRemuxHeaderSink(admitted, source, limits, 'avcc');
  await partial.push(Buffer.from([0, 0]));
  await assert.rejects(partial.pushCompleteAvccPacket(hashed.nals), { code: 'REMUX_H264_HEADER_SYNTAX' });
});

test('held four-byte AVC keeps the canonical NAL transcript and the same refusals', () => {
  const ns = nals(), admitted = initialization(ns, stream());
  const all = [Buffer.from([9, 240]), ...ns, Buffer.from([12, 255, 128])];
  const packet = (units, width = 4) => Buffer.concat(units.flatMap(nal => {
    const length = Buffer.alloc(width); length.writeUIntBE(nal.length, 0, width);
    return [length, nal];
  }));
  const held = packet(all), expected = canonicalTransportVideo(annex(all), 'annexb', admitted, true);
  assert.deepEqual(held, expected.data);
  assert.deepEqual(describeCanonicalAvcc(held, admitted, true), expected.units);
  for (const width of [1, 2]) {
    assert.deepEqual(canonicalTransportVideo(packet(all, width), 'avcc', admitted, true, width), expected);
  }
  const changed = all.map(nal => Buffer.from(nal)); changed[1][4] ^= 1;
  for (const [bytes, code] of [
    [held.subarray(0, held.length - 1), 'REMUX_TS_NAL_FRAMING'],
    [Buffer.from([0, 0, 0, 0]), 'REMUX_TS_NAL_FRAMING'],
    [packet([Buffer.from([0xe5, 128])]), 'REMUX_TS_NAL_FRAMING'],
    [packet(Array(1025).fill(Buffer.from([9, 240]))), 'REMUX_TS_NAL_LIMIT'],
    [packet(changed), 'REMUX_TS_PARAMETER_CHANGE'],
    [packet([Buffer.from([65, 128])]), 'REMUX_TS_HEAD_NOT_KEYFRAME'],
  ]) {
    assert.throws(() => describeCanonicalAvcc(bytes, admitted, true), { code });
    assert.throws(() => canonicalTransportVideo(bytes, 'avcc', admitted, true), { code });
  }
});

function adts(payload=Buffer.from([1,2,3])) { const n=payload.length+7;return Buffer.concat([Buffer.from([255,241,76,64|(n>>11),(n>>3)&255,((n&7)<<5)|31,252]),payload]); }
test('ADTS payload identity and configuration mutants',()=>{
  const a=adts(), s={channels:1}, asc=Buffer.from([17,136]); const parsed=canonicalTransportAudio(a,'adts',asc,s);
  assert.deepEqual(parsed.data,Buffer.from([1,2,3]));assert.equal(parsed.sha256,canonicalTransportAudio(parsed.data,'raw',asc,s).sha256);
  const b=Buffer.from(a);b[b.length-1]^=1;assert.notEqual(parsed.sha256,canonicalTransportAudio(b,'adts',asc,s).sha256);
  const changed=Buffer.from(a);changed[2]^=4;assert.throws(()=>canonicalTransportAudio(changed,'adts',asc,s),{code:'REMUX_TS_ADTS_CONFIG'});
  for(const [at,mask] of [[1,8],[2,2],[3,4],[3,8],[3,16],[3,32]]){const b=Buffer.from(a);b[at]|=mask;
    assert.throws(()=>canonicalTransportAudio(b,'adts',asc,s),{code:'REMUX_TS_ADTS_CONFIG'});}
  const crc=Buffer.from(a);crc[1]&=254;assert.throws(()=>canonicalTransportAudio(crc,'adts',asc,s),{code:'REMUX_TS_ADTS_CRC'});
  const multi=Buffer.from(a);multi[6]|=1;assert.throws(()=>canonicalTransportAudio(multi,'adts',asc,s),{code:'REMUX_TS_ADTS_FRAME'});
  assert.throws(()=>canonicalTransportAudio(a.subarray(0,8),'adts',asc,s),{code:'REMUX_TS_ADTS_FRAME'});
  assert.throws(()=>canonicalTransportAudio(a,'untrusted',asc,s),{code:'REMUX_TS_AAC_FRAMING'});
  assert.throws(()=>canonicalTransportAudio(a,'raw',Buffer.alloc(0),s),{code:'REMUX_TS_AAC_FRAMING'});
});
test('TS clock refuses missing, backwards, wrap and audio gaps with specific codes',()=>{
  const s={codec_type:'video',time_base:'1/90000'};const clock=transportClock(s);clock({pts:9000,dts:6000});
  assert.throws(()=>clock({pts:12000}),{code:'REMUX_TS_TIMESTAMPS_MISSING'});
  assert.throws(()=>clock({pts:12000,dts:5999}),{code:'REMUX_TS_DTS_BACKWARDS'});
  assert.throws(()=>clock({pts:8589934592,dts:8589934592}),{code:'REMUX_TS_TIMESTAMP_WRAP'});
  assert.throws(()=>transportClock({...s,time_base:'1/1000'})({pts:0,dts:0}),{code:'REMUX_TS_TIME_BASE'});
  const audio=transportClock({...s,codec_type:'audio'});audio({pts:0,dts:0});assert.throws(()=>audio({pts:2000,dts:2000}),{code:'REMUX_TS_DISCONTINUITY'});
});
test('Annex B recognizes mixed start code lengths and excludes only framing and padding', () => {
  const packet = Buffer.from([0, 0, 0, 1, 0x67, 2, 0, 0, 1, 0x68, 0, 3, 0, 0, 0, 1, 0x65, 4, 0, 0]);
  assert.deepEqual(transportNals(packet).map(unit => [...unit]), [[0x67, 2], [0x68, 0, 3], [0x65, 4]]);
  const dirtyLead = Buffer.from(packet);
  dirtyLead[0] = 2;
  assert.throws(() => transportNals(dirtyLead), { code: 'REMUX_TS_NAL_FRAMING' });
});

test('NAL framing and packet dump bounds fail closed',()=>{
  for(const value of [Buffer.from([1]),Buffer.from([0,0,1]),Buffer.from([0,0,0,10,1])]) assert.throws(()=>transportNals(value,'avcc'),{code:'REMUX_TS_NAL_FRAMING'});
  assert.throws(()=>dumpBytes('\n00000001: 00                                      .\n',1),{code:'REMUX_TS_PACKET_BYTES'});
  for(const value of [{valueOf(){throw Error('must not coerce');}},'0x20','1e3',NaN,8388609])
    assert.throws(()=>dumpBytes('',value),{code:'REMUX_TS_PACKET_BYTES'});
});
test('exact packet timing catches a shifted timestamp and changed A/V offset',async()=>{
  const row={packetIndex:0,size:'1',hash:'a'.repeat(64),key:true,discard:false,sideSha256:'b'.repeat(64),pts:{numerator:'1',denominator:'1'},dts:{numerator:'1',denominator:'1'},duration:{numerator:'1',denominator:'30'}};
  async function* rows(v){yield v;}
  for(const field of ['pts','dts']){const changed=structuredClone(row);changed[field]={numerator:'90001',denominator:'90000'};
    await assert.rejects(compareRemuxPackets(1,1,rows(row),rows(changed),{exactTiming:true}),{code:'REMUX_TS_PACKET_IDENTITY'});}
});
test('raw transport refuses framing, discontinuity, continuity loss and partial head',()=>{
  const streams=[{id:'0x100'}],packet=Buffer.alloc(188,255);packet.set([71,1,0,16]);
  assert.throws(()=>createTransportIntegrity([{id:'unknown'}]),{code:'REMUX_TS_PID'});
  assert.throws(()=>createTransportIntegrity(streams).push(packet),{code:'REMUX_TS_PARTIAL_HEAD'});
  const corrupt=Buffer.from(packet);corrupt[0]=0;assert.throws(()=>createTransportIntegrity(streams).push(corrupt),{code:'REMUX_TS_FRAMING'});
  for(const [at,mask] of [[1,128],[3,64],[3,128]]){const b=Buffer.from(packet);b[at]|=mask;
    assert.throws(()=>createTransportIntegrity(streams).push(b),{code:'REMUX_TS_FRAMING'});}
  const adaptation=Buffer.from(packet);adaptation[3]=32;adaptation[4]=182;
  assert.throws(()=>createTransportIntegrity(streams).push(adaptation),{code:'REMUX_TS_FRAMING'});
  const discontinuous=Buffer.from(packet);discontinuous[3]=48;discontinuous[4]=1;discontinuous[5]=128;
  assert.throws(()=>createTransportIntegrity(streams).push(discontinuous),{code:'REMUX_TS_DISCONTINUITY'});
  const other=Buffer.from(packet);other[1]=0;other[2]=32;const checker=createTransportIntegrity(streams);checker.push(other);
  assert.throws(()=>checker.push(other),{code:'REMUX_TS_CONTINUITY'});
  const truncated=createTransportIntegrity(streams);truncated.push(Buffer.from([71]));assert.throws(()=>truncated.finish(),{code:'REMUX_TS_FRAMING'});
});
test('hostile 8 MiB Annex B and AVCC packets stop before allocating excess NAL views',()=>{
  for(const framing of ['annexb','avcc']){
    const data=Buffer.alloc(8*1024*1024);data.fill(framing==='annexb'?Buffer.from([0,0,1,9]):Buffer.from([0,0,0,1,9]));
    let views=0,furthest=0,reads=0;const sub=data.subarray,read=data.readUIntBE;
    data.subarray=function(a,b){views++;furthest=Math.max(furthest,b??data.length);return sub.call(this,a,b);};
    data.readUIntBE=function(a,n){reads++;furthest=Math.max(furthest,a+n);return read.call(this,a,n);};
    assert.throws(()=>transportNals(data,framing),{code:'REMUX_TS_NAL_LIMIT'});
    assert.ok(views<=1025&&reads<=1024&&furthest<8192,JSON.stringify({views,reads,furthest}));
  }
});
test('native TS packet offsets preserve bounded checks across reused unaligned input chunks', async t => {
  const f = await fixture(t, { stereo: true });
  const bytes = await fs.readFile(f.file);
  const read = (input, chunkBytes) => {
    const check = createTransportIntegrity(f.raw.streams, f.raw.programs, { packetSize: 188 });
    const window = Buffer.alloc(chunkBytes);
    for (let at = 0; at < input.length; at += window.length) {
      const count = input.copy(window, 0, at, Math.min(input.length, at + window.length));
      check.push(window.subarray(0, count));
    }
    return check.finish();
  };

  const whole = read(bytes, bytes.length);
  assert.equal(whole.packets, bytes.length / 188);
  assert(whole.randomAccessCount > 0);
  assert.deepEqual(read(bytes, 509), whole);

  const malformed = Buffer.from(bytes), at = 7 * 188;
  malformed[at + 3] |= 32;
  malformed[at + 4] = 184;
  assert.throws(() => read(malformed, malformed.length), { code: 'REMUX_TS_FRAMING' });
  assert.throws(() => read(malformed, 509), { code: 'REMUX_TS_FRAMING' });
});

test('PCR base/extension are monotonic, bounded and tied to the declared PID and PES clock',()=>{
  const streams=[{id:'0x100',codec_type:'video'}],programs=[{pmt_pid:4096,pcr_pid:256}];
  const pcr=(base,extension=0,pid=256)=>{const b=Buffer.alloc(188,255);b.set([71,pid>>8,pid&255,32,183,16]);const v=BigInt(base);
    b[6]=Number(v>>25n);b[7]=Number(v>>17n&255n);b[8]=Number(v>>9n&255n);b[9]=Number(v>>1n&255n);
    b[10]=Number(v&1n)*128+126+(extension>>8);b[11]=extension&255;return b;};
  const check=createTransportIntegrity(streams,programs,{packetSize:188});check.push(pcr(90000,1));check.push(pcr(90000,299));check.push(pcr(90001));check.push(pcr(180001));
  for(const [values,code] of [
    [[pcr(90000),pcr(89999)],'REMUX_TS_PCR_BACKWARDS'],[[pcr(90000),pcr(180001)],'REMUX_TS_PCR_DISCONTINUITY'],
    [[pcr(8589934591n,299),pcr(0)],'REMUX_TS_PCR_WRAP'],[[pcr(90000,300)],'REMUX_TS_PCR_INVALID'],
    [[pcr(90000,0,257)],'REMUX_TS_PCR_PID'],
  ])assert.throws(()=>{const c=createTransportIntegrity(streams,programs,{packetSize:188});for(const b of values)c.push(b);},{code});
  const bad=pcr(90000);bad[10]&=~2;assert.throws(()=>createTransportIntegrity(streams,programs,{packetSize:188}).push(bad),{code:'REMUX_TS_PCR_INVALID'});
  assert.throws(()=>createTransportIntegrity(streams,[{pmt_pid:4096,pcr_pid:8191}]),{code:'REMUX_TS_PCR_PID'});
  const pes=Buffer.alloc(188,255);pes.set([71,65,0,16,0,0,1,224,0,0,128,128,5,33,0,1,0,1]);
  const mismatch=createTransportIntegrity(streams,programs,{packetSize:188});mismatch.push(pcr(1800000));
  assert.throws(()=>mismatch.push(pes),{code:'REMUX_TS_PCR_PES_MISMATCH'});
  const table=(pid,id)=>{const b=Buffer.alloc(188,255);b.set([71,64|(pid>>8),pid&255,16,0,id,176,id===2?13:9,0,1,193,0,0]);if(id===2)b.set([225,0,240,0,0,0,0,0],13);else b.fill(0,13,17);return b;};
  const missing=createTransportIntegrity(streams,programs);missing.push(Buffer.concat([table(0,0),table(4096,2),pes]));
  assert.throws(()=>missing.finish(),{code:'REMUX_TS_PCR_MISSING'});
});
test('review PCR XOR 0x40 mutant and a source changed during preparation are refused',async t=>{
  const f=await fixture(t),bytes=await fs.readFile(f.file);let count=0;
  for(let at=0;at+188<=bytes.length;at+=188)if((bytes[at+3]&32)&&bytes[at+4]>=7&&(bytes[at+5]&16))if(++count===3)bytes[at+6]^=64;
  assert.ok(count>=3);const changed=path.join(f.dir,'pcr-jump.ts');await fs.writeFile(changed,bytes,{flag:'wx'});
  await assert.rejects(prepare({...f,file:changed,identity:await readSourceIdentity(changed)}),{code:'REMUX_TS_PCR_DISCONTINUITY'});
  await assert.rejects(prepare(f,async(file,args,opts)=>{const r=await runTool(file,args,opts);await fs.appendFile(f.file,Buffer.alloc(188));return r;}),{code:'REMUX_TS_SOURCE_CHANGED'});
});
test('each TS source-envelope refusal has a named reason for the window', async t => {
  const f = await fixture(t);
  const cases = [
    ['REMUX_TS_PROGRAM', p => { p.programs=[];p.format.nb_programs=0; }],
    ['REMUX_TS_VIDEO_COUNT', p => { const v=structuredClone(p.streams[0]);v.index=2;v.disposition.default=0;p.streams[0].disposition.default=1;p.streams.push(v); }],
    ['REMUX_TS_VIDEO_CODEC', p => { p.streams[0].codec_name='hevc'; }],
    ['REMUX_TS_VIDEO_CODEC', p => { p.streams[0].codec_name='mpeg2video'; }],
    ['REMUX_TS_INTERLACED', p => { p.streams[0].field_order='tt'; }],
    ['REMUX_TS_VIDEO_PRECISION', p => { p.streams[0].pix_fmt='yuv420p10le'; }],
    ['REMUX_TS_SDR', p => { p.streams[0].color_transfer='smpte2084'; }],
    ...['ac3','mp2','aac_latm'].map(codec=>['REMUX_TS_AUDIO_CODEC',p=>{p.streams[1].codec_name=codec;}]),
    ['REMUX_TS_AUDIO_CODEC',p=>{p.streams[1].profile='HE-AAC';}],
    ['REMUX_TS_AUDIO_LAYOUT',p=>{p.streams[1].sample_rate='44100';}],
    ['REMUX_TS_AUDIO_LAYOUT',p=>{p.streams[1].channels=6;p.streams[1].channel_layout='5.1';}],
    ...[['subtitle','dvb_teletext'],['subtitle','dvb_subtitle'],['data','scte_35'],['data','bin_data']].map(([type,codec])=>
      ['REMUX_TS_OTHER_STREAM',p=>{p.streams.push({index:2,codec_type:type,codec_name:codec});}]),
    ['REMUX_TS_SERVICE_METADATA',p=>{p.format.tags={service_name:'one'};p.programs[0].tags={service_name:'two'};}],
    ['REMUX_TS_RELATIONSHIPS',p=>{p.chapters=[{id:0,time_base:'1/90000',start:0,end:9000}];}],
  ];
  for(const [code,mutate] of cases){ const p=structuredClone(f.raw);mutate(p);p.format.nb_streams=p.streams.length;
    if(p.programs.length===1){p.programs[0].nb_streams=p.streams.length;p.programs[0].streams=p.streams.map(s=>({index:s.index}));}
    const a=assessRemux({request,probe:p,sourceFingerprint:'a'.repeat(64)});
    assert.ok(a.blockers.some(b=>b.code===code&&b.message.length>15),code);
  }
  for(const [r,code] of [[{...request,target:'matroska'},'REMUX_TS_TARGET'],[{...request,omissionRequestIds:['fake']},'REMUX_TS_OMISSION']])
    assert.ok(assessRemux({request:r,probe:f.raw,sourceFingerprint:'a'.repeat(64)}).blockers.some(b=>b.code===code));
});
test('TS audio clocks cannot round onto a different MP4 sample grid',()=>{
  assert.throws(()=>transportClock({codec_type:'audio',time_base:'1/90000'})({pts:1,dts:1}),{code:'REMUX_TS_AUDIO_CLOCK'});
});
test('raw program-table and partial audio head guards refuse their own mutants',()=>{
  const streams=[{id:'0x100',codec_type:'video'}],programs=[{pmt_pid:4096,pcr_pid:256}];
  const table=(pid,id,cc=0)=>{const b=Buffer.alloc(188,255);b.set([71,64|(pid>>8),pid&255,16|cc,0,id,176,id===2?13:9,0,1,193,0,0]);if(id===2)b.set([225,0,240,0,0,0,0,0],13);else b.fill(0,13,17);return b;};
  assert.throws(()=>createTransportIntegrity(streams,[{pmt_pid:256}]),{code:'REMUX_TS_PROGRAM'});
  const check=createTransportIntegrity(streams,programs,{packetSize:188});check.push(table(0,0));check.push(table(4096,2));
  const changed=table(4096,2,1);changed[10]=195;assert.throws(()=>check.push(changed),{code:'REMUX_TS_PROGRAM_CHANGED'});
  const bad=table(0,0);bad[4]=255;assert.throws(()=>createTransportIntegrity(streams,programs,{packetSize:188}).push(bad),{code:'REMUX_TS_PSI'});
  const pes=Buffer.alloc(188,255);pes.set([71,65,0,16,0,0,1,192,0,0,128,128,5,33,0,1,0,1]);
  assert.throws(()=>createTransportIntegrity([{id:'0x100',codec_type:'audio'}]).push(pes),{code:'REMUX_TS_PARTIAL_AUDIO_HEAD'});
  const malformed=Buffer.from(pes);malformed[6]=0;assert.throws(()=>createTransportIntegrity([{id:'0x100'}]).push(malformed),{code:'REMUX_TS_PES'});
});
test('source header sniff and full preparation refuse a generated cut before any output',async t=>{
  const f=await fixture(t),cut=path.join(f.dir,'cut.ts');
  const {cutTransportFixture,hashFile}=require('../scripts/v07-remux-long-fixtures.cjs');
  await cutTransportFixture(f.file,cut,await hashFile(f.file));
  const {inspectTransportHead}=require('../src/remux-transport.cjs');
  await assert.rejects(inspectTransportHead(cut),{code:'REMUX_TS_HEAD_NOT_KEYFRAME'});
  const cutFacts={...f,file:cut,identity:await readSourceIdentity(cut)};
  await assert.rejects(prepare(cutFacts),{code:'REMUX_TS_HEAD_NOT_KEYFRAME'});
  assert.deepEqual((await fs.readdir(f.dir)).sort(),['cut.ts','input.ts']);
});
test('preparation cancellation, foreign stamps and untrusted demux diagnostics never grant authority',async t=>{
  const f=await fixture(t),controller=new AbortController();controller.abort();await assert.rejects(prepare(f,runTool,controller.signal),{code:'CANCELLED'});
  const token=await prepare(f),{getTransportPreparation}=require('../src/remux-transport-evidence.cjs');
  assert.throws(()=>getTransportPreparation(token,f.file,f.raw,{}),{code:'REMUX_TS_PREPARATION_REQUIRED'});
  await assert.rejects(prepare(f,async(file,args,opts)=>({...await runTool(file,args,opts),stderr:'transport warning'})),{code:'REMUX_TS_DEMUX'});
});
test('real service offers ready MP4 for production TS and exposes the injected empty-evidence refusal through IPC',async t=>{
  const f=await fixture(t),{EncoderService}=require('../src/encoder-service.cjs');
  for(const qualified of [false,true]){
    const output=await temp(t),service=new EncoderService({ffmpeg,ffprobe,stateDir:path.join(output,'state'),run:runTool,
      runtimeIdentity,inspectionCache:null,storageEligibility:{check:async()=>({eligible:false,reason:'unit'})},
      capabilities:async()=>{throw Error('Remux must not initialize encoders');},remuxOperations:owner(qualified),
      operationEvidenceBudget:EVIDENCE_BUDGET,operationDeadlineMs:EXECUTION_BUDGET_MS,
      operationRuntime:{observe:async()=>Object.freeze({}),snapshot:()=>({runtimeIdentity,environment:null}),close:async()=>{}},
      operationStorage:()=>{throw Error('No execution storage before Start');}});
    t.after(async()=>{await service.cancelCurrent();await service.closeOperationResources();await service.closeDiagnostics();});
    const a=await service.registerFolder(f.dir,'input'),b=await service.registerFolder(output,'output');
    await service.prepareRemuxBatch({inputFolderId:a.id,outputFolderId:b.id,target:'mp4'});await service.taskPromise;
    const snapshot=service.snapshot(),item=snapshot.items.find(i=>i.name==='input.ts');
    assert.ok(snapshot.remuxSupport.targets.includes('mp4'));
    assert.equal(item.status,qualified?'ready':'unsupported',item.reason);
    if(!qualified){assert.equal(item.reasonCode,'REMUX_QUALIFICATION_REQUIRED');assert.match(item.reason,/awaits measured route evidence/);
      assert.throws(()=>service.startBatch({planId:snapshot.planId,fileIds:[item.id]}),{code:'INVALID_SELECTION'});}
    assert.ok(!JSON.stringify(snapshot).includes('main-owned-ts-packet-preparation'));
  }
});
test('concurrent TS preparation serializes the observed runtime and holds each child through close',async t=>{
  const f=await fixture(t),second=path.join(f.dir,'second.ts');await fs.copyFile(f.file,second,require('node:fs').constants.COPYFILE_EXCL);
  const output=await temp(t),{EncoderService}=require('../src/encoder-service.cjs');let active=0,calls=0;
  const service=new EncoderService({ffmpeg,ffprobe,stateDir:path.join(output,'state'),runtimeIdentity,inspectionCache:null,
    storageEligibility:{check:async()=>({eligible:false,reason:'unit'})},remuxOperations:owner(),
    operationEvidenceBudget:EVIDENCE_BUDGET,operationDeadlineMs:EXECUTION_BUDGET_MS,operationStorage:()=>{throw Error('before Start');},
    operationRuntime:{observe:async()=>{assert.equal(active,0);return Object.freeze({});},snapshot:()=>({runtimeIdentity,environment:null}),close:async()=>{},
      async invoke(token,tool,args,opts){assert.equal(tool,'ffprobe');assert.equal(active,0);active++;calls++;
        try{return await runTool(ffprobe,args,opts);}finally{active--;}}}});
  try{const a=await service.registerFolder(f.dir,'input'),b=await service.registerFolder(output,'output');
    await service.prepareRemuxBatch({inputFolderId:a.id,outputFolderId:b.id,target:'mp4'});await service.taskPromise;
    const s=service.snapshot();assert.equal(s.items.length,2);assert.ok(s.items.every(i=>i.status==='ready'),JSON.stringify(s.items));assert.equal(calls,2);assert.equal(active,0);
  }finally{await service.cancelCurrent();await service.closeOperationResources();await service.closeDiagnostics();}
});
test('TS policy and required track tags cannot widen the measured source envelope',async t=>{
  assert.throws(()=>new RemuxOperations({runtimeIdentity,policyIdentity:'unit',policies:[{...route,allowRotation90:true,evidenceIds:['unit']}]}),{code:'INVALID_REMUX_OPERATION'});
  const f=await fixture(t);f.raw.streams[0].tags={BPS:'1000'};
  const a=assessRemux({request,probe:f.raw,sourceFingerprint:fingerprintRemuxSourceIdentity(f.identity)});
  assert.throws(()=>owner().prepare({assessment:a,request,input:f.file,output:path.join(f.dir,'no.mp4'),outputId:randomUUID(),sourceIdentity:f.identity}),{code:'REMUX_TRACK_TAG_UNREPRESENTABLE'});
});
test('transport budget overflow and an idle preparation refuse without a grant',async t=>{
  const f=await fixture(t),{scanTransportPackets}=require('../src/remux-transport-evidence.cjs');let invocations=0;
  await assert.rejects(scanTransportPackets({file:f.file,probe:f.raw,budget:{maxRecords:10000,maxDurationSeconds:10,
    maxOutputBytes:Number.MAX_SAFE_INTEGER,maxTextBytes:1},invoke:async()=>{invocations++;}}),{code:'REMUX_PROPORTIONAL_BUDGET'});
  assert.equal(invocations,0);
  const interval=global.setInterval,clear=global.clearInterval,now=Date.now;let tick,clock=now();
  global.setInterval=callback=>{tick=callback;return{unref(){}};};global.clearInterval=()=>{};Date.now=()=>clock;
  try {await assert.rejects(prepare(f,async(_file,_args,options)=>{clock+=120001;tick();assert.equal(options.signal.aborted,true);
    throw Object.assign(Error('aborted'),{code:'CANCELLED'});}),{code:'REMUX_TS_STALLED'});}
  finally{global.setInterval=interval;global.clearInterval=clear;Date.now=now;}
});
