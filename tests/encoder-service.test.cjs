'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { EncoderService } = require('../src/encoder-service.cjs');
const { DiagnosticJournal } = require('../src/diagnostics.cjs');
const { BatchResultHistory } = require('../src/batch-result-history.cjs');
const { PROFILES, ARCHIVE_RECIPE } = require('../src/media.cjs');
const { classifyMarker, createOutputId } = require('../src/provenance.cjs');

const artifactParent = path.resolve(__dirname, '..', 'artifacts', 'service-tests');
const defaultSettings = { profileId: 'h265-cpu', preset: 'slow', quality: 25 };
const tick = () => new Promise((resolve) => setImmediate(resolve));
const failure = (code, message) => Object.assign(new Error(message), { code });
test('workspace preparation recognizes ordinary profiles after capability discovery', async t => {
  const { service } = await harness(t);
  const request = { settings: defaultSettings };
  assert.equal(service.workspaceCanPrepare(request), false);
  await service.getCapabilities();
  assert.equal(service.workspaceCanPrepare(request), true);
  assert.equal(service.workspaceCanPrepare({ settings: { profileId: 'unknown' } }), false);
});
const generatedInspection = outputId => ({ ...inspection(), probe: { ...inspection().probe,
  format: { tags: { FFMPEG_ENCODER_PROVENANCE: '1', FFMPEG_ENCODER_OUTPUT_ID: outputId } } } });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((accept, refuse) => { resolve = accept; reject = refuse; });
  return { promise, resolve, reject };
}

function inspection() {
  return {
    probe: { streams: [{
      index: 0, codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p',
      width: 320, height: 180, color_transfer: 'bt709', color_primaries: 'bt709',
      color_space: 'bt709', color_range: 'tv', disposition: { default: 1 },
    }] },
    color: { classification: 'sdr', supported: true, transfer: 'bt709', videoIndex: 0, reasons: [] },
    duration: 2,
    summary: { selectedVideoIndex: 0, codec: 'h264', width: 320, height: 180, bitDepth: 8 },
  };
}

async function harness(t, { names = ['a.mp4', 'b.mp4'], onEncode, onInspect, verify, sameFolder = false, eligible = true, inspectResult, outputTags, outputProbeResult, runtimeIdentity, ordinaryJobGuard, workspaceStorage, backgroundEncode = false, batchResults = null } = {}) {
  await fs.mkdir(artifactParent, { recursive: true });
  const root = await fs.mkdtemp(path.join(artifactParent, 'run-'));
  const input = path.join(root, 'input');
  const output = sameFolder ? input : path.join(root, 'output');
  const stateDir = path.join(root, 'state');
  await fs.mkdir(input);
  if (!sameFolder) await fs.mkdir(output);
  for (const name of names) await fs.writeFile(path.join(input, name), `Original input ${name}`);
  t.after(async () => {
    // This unique tree contains only this test's fixtures and service outputs.
    // Resolve and check its boundary before deleting it; never clean a selected
    // real media directory or use a wildcard across other test runs.
    const actual = await fs.realpath(root);
    const parent = await fs.realpath(artifactParent);
    if (!actual.startsWith(parent + path.sep) || !path.basename(actual).startsWith('run-')) {
      throw new Error('Refusing to remove a path outside the owned test artifact tree.');
    }
    await fs.rm(actual, { recursive: true });
  });
  const calls = [];
  const inspections = [];
  let active = 0;
  let maximumActive = 0;
  const service = new EncoderService({
    ordinaryJobGuard, workspaceStorage, backgroundEncode, batchResults, ffmpeg: 'injected-ffmpeg', ffprobe: 'injected-ffprobe', stateDir, inspectionWorkers: 1, runtimeIdentity,
    storageEligibility: { check: async () => ({ eligible, reason: eligible ? null : 'Injected unsupported storage.' }) },
    capabilities: async () => ({
      profiles: PROFILES.map((profile) => ({ ...profile, available: true, supportedBitDepths: [8, 10] })),
      versions: { ffmpeg: 'test', ffprobe: 'test' },
    }),
    inspect: async (file, options) => {
      inspections.push(file);
      if (onInspect) await onInspect({ file, options, input, output, service });
      return inspectResult ? inspectResult(file) : inspection();
    },
    verify: verify || (() => ({ valid: true, errors: [] })),
    run: async (executable, args, options) => {
      if (executable === 'injected-ffprobe') {
        const encode = calls.find(call => call.temporary === args.at(-1));
        const tags = {};
        for (let index = 0; index < (encode?.args.length || 0); index++) if (encode.args[index] === '-metadata') {
          const value = encode.args[index + 1]; const split = value.indexOf('=');
          tags[value.slice(0, split)] = value.slice(split + 1);
        }
        return { stdout: JSON.stringify({ format: { tags: outputTags ? outputTags(tags) : tags } }), stderr: '', exitCode: 0, ...outputProbeResult };
      }
      const file = args[args.indexOf('-i') + 1];
      const temporary = args.at(-1);
      const call = { file, temporary, args, options };
      calls.push(call);
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      try {
        if (onEncode) await onEncode({ ...call, input, output, service, number: calls.length });
        if (options.signal.aborted) throw failure('CANCELLED', 'Child closed after cancellation.');
        await fs.writeFile(temporary, `Encoded output ${path.basename(file)}`);
        options.onProgress?.({ seconds: 2, speed: 1, fps: 30, bytes: 100, frame: 60, ended: true });
        return { stdout: '', stderr: '', exitCode: 0 };
      } finally {
        active -= 1;
      }
    },
  });
  const inputFolder = await service.registerFolder(input, 'input');
  const outputFolder = await service.registerFolder(output, 'output');
  const request = { inputFolderId: inputFolder.id, outputFolderId: outputFolder.id, settings: defaultSettings };
  return {
    root, input, output, stateDir, service, calls, inspections, request,
    maximumActive: () => maximumActive,
    prepare: () => service.prepareBatch(request),
    async finish(plan) {
      service.startBatch({ planId: plan.planId, fileIds: plan.items.filter((item) => item.status === 'ready').map((item) => item.id) });
      await service.taskPromise;
      return service.snapshot();
    },
  };
}

test('native multi-select prepares exactly the picked files and a cancelled picker cannot expand them', async t => {
  const h = await harness(t);
  const selected = await h.service.registerInputFiles([path.join(h.input, 'b.mp4')]);
  assert.equal(selected.kind, 'files');
  assert.equal(selected.count, 1);
  const request = { ...h.request, inputFolderId: selected.id };
  await assert.rejects(h.service.registerInputFiles([]), { code: 'INVALID_INPUT_SELECTION' });
  const prepared = await h.service.prepareBatch(request);
  assert.deepEqual(prepared.items.map(item => [item.name, item.status]), [['b.mp4', 'ready']]);
  assert.equal((await h.finish(prepared)).phase, 'completed');
  assert.deepEqual(await fs.readdir(h.output), ['b_H265-CPU.mkv']);
});

test('explicit mixed file selection keeps every picked row and grants Start only to supported inputs', async t => {
  const names = ['a.mp4', 'picked-photo.png', 'unpicked.mp4'];
  const h = await harness(t, { names });
  const selected = await h.service.registerInputFiles(names.slice(0, 2).map(name => path.join(h.input, name)));
  assert.equal(selected.count, 2);
  const prepared = await h.service.prepareBatch({ ...h.request, inputFolderId: selected.id });
  const rows = plan => plan.items.map(item => [item.name, item.status, item.outputName]);
  const expected = [['a.mp4', 'ready', 'a_H265-CPU.mkv'], ['picked-photo.png', 'unsupported', '']];
  assert.deepEqual(rows(prepared), expected);
  assert.equal(prepared.preparation.total, selected.count);
  assert.equal(prepared.preparation.resolved, selected.count);
  assert.deepEqual(h.inspections.map(file => path.basename(file)), ['a.mp4']);
  const edited = await h.service.reprepareEncodingSettings({ planId: prepared.planId, draftId: prepared.operationDraft.id,
    revision: prepared.operationDraft.revision, settings: { ...defaultSettings, quality: 26 } });
  assert.deepEqual(rows(edited), expected);
  assert.throws(() => h.service.startBatch({ planId: edited.planId, fileIds: [edited.items[1].id] }), { code: 'INVALID_SELECTION' });
  assert.equal(h.calls.length, 0);
  assert.equal((await h.finish(edited)).phase, 'completed');
  assert.deepEqual(h.calls.map(call => path.basename(call.file)), ['a.mp4']);
  assert.deepEqual(await fs.readdir(h.output), ['a_H265-CPU.mkv']);
});
test('recursive preparation is opt-in and keeps distinct source names when outputs conflict', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  for (const dir of ['nested', '.ffmpeg-encoder-Ab3x90']) {
    await fs.mkdir(path.join(h.input, dir));
    await fs.writeFile(path.join(h.input, dir, 'a.mp4'), 'Another owned source: ' + dir);
  }
  for (const role of ['input', 'output']) {
    await assert.rejects(h.service.registerFolder(path.join(h.input, '.ffmpeg-encoder-Ab3x90'), role), { code: 'INVALID_INPUT_SELECTION' });
  }
  assert.deepEqual((await h.prepare()).items.map(item => item.name), ['a.mp4']);
  const nested = await h.service.prepareBatch({ ...h.request, includeSubfolders: true });
  assert.deepEqual(nested.items.map(item => [item.name, item.outputName, item.status]), [
    ['a.mp4', 'a_H265-CPU.mkv', 'conflict'],
    [path.join('nested', 'a.mp4'), 'a_H265-CPU.mkv', 'conflict'],
  ]);
  await assert.rejects(h.service.prepareBatch({ ...h.request, includeSubfolders: 'yes' }), { code: 'INVALID_INPUT_SELECTION' });
  await assert.rejects(h.service.registerInputFiles([path.join(h.input, '.ffmpeg-encoder-Ab3x90', 'a.mp4')]), { code: 'INVALID_INPUT_SELECTION' });
});

test('Remux cache miss skips eligibility but a candidate and Encode preserve it', async t => {
  const h = await harness(t, { names: ['a.mp4'] }), file = path.join(h.input, 'a.mp4');
  let candidateFound = false, replaceDuringHint = false, hintCalls = 0, eligibilityCalls = 0;
  h.service.inspectionCache = { async mayContain(identity) {
    hintCalls++;
    assert.match(identity.sparseDigest, /^sha256-sparse-v1:/);
    if (replaceDuringHint) await fs.writeFile(file, 'Different owned fixture bytes');
    return candidateFound;
  } };
  h.service.storageEligibility = { async check() { eligibilityCalls++; return { eligible: true, reason: null }; } };
  const signal = new AbortController().signal;
  const fresh = await h.service.identifyForInspection(file, signal, { cacheLookupOnly: true });
  assert.equal(fresh.reusable, false);
  assert.equal(hintCalls, 1);
  assert.equal(eligibilityCalls, 0);
  candidateFound = true;
  const held = await h.service.identifyForInspection(file, signal, { cacheLookupOnly: true });
  assert.equal(held.reusable, true);
  assert.deepEqual(held.identity, fresh.identity);
  assert.equal(eligibilityCalls, 1);
  await h.service.identifyForInspection(file, signal);
  assert.equal(hintCalls, 2);
  assert.equal(eligibilityCalls, 2);
  candidateFound = false;
  replaceDuringHint = true;
  await assert.rejects(h.service.identifyForInspection(file, signal, { cacheLookupOnly: true }),
    { code: 'INPUT_CHANGED' });
  assert.equal(eligibilityCalls, 2);
});

async function diagnosticRecord(service, reason, fileId) {
  const page = await service.getDiagnosticHistory({ limit: 200 });
  for (const summary of page.events.filter(entry => entry.reason === reason)) {
    const { event } = await service.getDiagnosticRecord({ eventId: summary.id });
    if (!fileId || event.fileId === fileId) return event;
  }
  assert.fail(`Expected persisted diagnostic ${reason}`);
}

test('new batches snapshot persisted operation defaults; saving later does not mutate the prepared request', async t => {
  const h = await harness(t);
  const app = await h.service.getAppSettings();
  const plan = await h.prepare();
  assert.equal(plan.operationDraft.files[0].request.range, null);
  assert.equal(plan.operationDraft.files[0].request.audioPolicy, 'copy');
  await h.service.saveAppSettings({ revision: app.revision, defaults: { ...app.defaults, resolution: '720' } });
  assert.equal(h.service.snapshot().operationDraft.files[0].request.resolution, 'source');
  const next = await h.prepare();
  assert.equal(next.operationDraft.files[0].request.resolution, '720');
  assert.ok(next.items.every(item => item.reasonCode === 'OPERATION_QUALIFICATION_REQUIRED'));
  assert.equal(h.calls.length, 0, 'unqualified choices cannot silently run the old argv');
});

test('two inspection workers share the chapter runtime without a false busy refusal', async t => {
  const h = await harness(t, { names: ['a.mkv', 'b.mkv'], inspectResult() {
    const data = inspection();
    data.probe.format = { format_name: 'matroska,webm', duration: '2' };
    data.probe.chapters = [{ id: 1, start_time: '0', end_time: '1' }];
    return data;
  } });
  h.service.inspectionWorkers = 2;
  const initial = await h.prepare();
  let busy = false, entered = 0;
  h.service.operationQualifications = { offersChapterRange: () => true };
  h.service.operationRuntime = {
    observe: async () => {
      if (busy) throw failure('OPERATION_RUNTIME_BUSY', 'Another inspection owns the runtime.');
      return {};
    },
    snapshot: () => ({ runtimeIdentity: h.service.runtimeIdentity }),
    async invoke() {
      if (busy) throw failure('OPERATION_RUNTIME_BUSY', 'Another inspection owns the runtime.');
      entered++; busy = true;
      try { await new Promise(resolve => setTimeout(resolve, 100)); }
      finally { busy = false; }
      // The same controlled chapter error must reach BOTH files.
      return { stdout: '', stderr: 'incomplete chapters' };
    },
    close: async () => {},
  };
  const edited = await h.service.updateFileOperations({ planId: initial.planId, draftId: initial.operationDraft.id,
    revision: initial.operationDraft.revision, fileIds: initial.items.map(i => i.id),
    overrides: { range: { startUs: 0, endUs: 1000000 } } });
  assert.deepEqual(edited.items.map(i => i.reasonCode), ['ENCODE_CHAPTER_RANGE_UNQUALIFIED', 'ENCODE_CHAPTER_RANGE_UNQUALIFIED']);
  assert.equal(entered, 2);
  assert.equal(h.calls.length, 0);
});

test('an inspection cancelled in line never takes the runtime or blocks a later admission', async t => {
  const { service } = await harness(t);
  const owner = new AbortController(), waiting = new AbortController(), next = new AbortController();
  const first = deferred(), entered = deferred();
  const active = service.withInspectionRuntime(owner.signal, async () => { entered.resolve(); await first.promise; });
  await entered.promise;
  const queued = service.withInspectionRuntime(waiting.signal, () => assert.fail('cancelled worker gained the runtime'));
  waiting.abort();
  const last = service.withInspectionRuntime(next.signal, async () => {
    await Promise.resolve();
    next.abort();
    throw failure('CANCELLED', 'cancelled after ownership transfer');
  });
  first.resolve();
  await active;
  await assert.rejects(queued, { code: 'CANCELLED' });
  await assert.rejects(last, { code: 'CANCELLED' });
  assert.equal(await service.withInspectionRuntime(owner.signal, () => 4), 4);
});

test('per-file operation edits reprepare with a new plan, preserve source reservations and refuse stale start', async t => {
  const h = await harness(t); const plan = await h.prepare();
  const reserved = h.service.plan.reservedPaths;
  const next = await h.service.updateFileOperations({ planId: plan.planId, draftId: plan.operationDraft.id, revision: plan.operationDraft.revision,
    fileIds: [plan.items[0].id], overrides: { range: { startUs: 0, endUs: 1000000 } } });
  assert.notEqual(next.planId, plan.planId); assert.equal(h.service.plan.reservedPaths, reserved);
  assert.equal(next.items[0].operationRequest.audioPolicy, 'precision-aac');
  assert.equal(next.items[0].status, 'unsupported');
  assert.equal(next.items[1].operationRequest.range, null); assert.equal(next.items[1].status, 'ready');
  assert.throws(() => h.service.startBatch({ planId: plan.planId, fileIds: [plan.items[1].id] }), { code: 'STALE_PLAN' });
  assert.equal(h.calls.length, 0);
});

test('changing encoder settings preserves each file operation and invalidates the prepared argv', async t => {
  const h = await harness(t); const initial = await h.prepare();
  const firstId = initial.items[0].id;
  const plan = await h.service.updateFileOperations({ planId: initial.planId, draftId: initial.operationDraft.id,
    revision: initial.operationDraft.revision, fileIds: [firstId], overrides: { range: { startUs: 0, endUs: 1000000 }, resolution: '720' } });
  const reserved = h.service.plan.reservedPaths;
  const settings = { profileId: 'h264-cpu', preset: 'slow', quality: 21 };
  const next = await h.service.reprepareEncodingSettings({ planId: plan.planId, draftId: plan.operationDraft.id,
    revision: plan.operationDraft.revision, settings });
  assert.notEqual(next.planId, plan.planId);
  assert.equal(next.operationDraft.id, plan.operationDraft.id);
  assert.equal(next.operationDraft.revision, plan.operationDraft.revision + 1);
  assert.equal(h.service.plan.reservedPaths, reserved);
  assert.deepEqual(next.items.map(item => item.id), plan.items.map(item => item.id));
  assert.deepEqual(next.items[0].operationRequest.range, { startUs: 0, endUs: 1000000 });
  assert.equal(next.items[0].operationRequest.resolution, '720');
  assert.equal(next.items[1].operationRequest.range, null);
  assert.equal(next.items[1].operationRequest.resolution, 'source');
  assert.equal(next.items[1].status, 'ready');
  assert.match(next.items[1].outputName, /_H264-CPU\.mkv$/);
  assert.deepEqual(next.settings, settings);
  await h.finish(next);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].args[h.calls[0].args.indexOf('-c:v:0') + 1], 'libx264');
  assert.equal(h.calls[0].args[h.calls[0].args.indexOf('-crf:v:0') + 1], '21');
});

test('invalid or stale encoder edits leave the current draft and settings unchanged', async t => {
  const h = await harness(t); const plan = await h.prepare();
  const request = { planId: plan.planId, draftId: plan.operationDraft.id, revision: plan.operationDraft.revision,
    settings: { profileId: 'h264-cpu', preset: 'slow', quality: 21 } };
  for (const invalid of [{ ...request, path: h.input }, { ...request, revision: request.revision - 1 },
    { ...request, draftId: randomUUID() }, { ...request, settings: { ...request.settings, quality: NaN } }]) {
    await assert.rejects(h.service.reprepareEncodingSettings(invalid));
    assert.equal(h.service.snapshot().planId, plan.planId);
    assert.deepEqual(h.service.snapshot().operationDraft, plan.operationDraft);
    assert.deepEqual(h.service.snapshot().settings, defaultSettings);
  }
  h.service.capabilityResult.profiles.find(profile => profile.id === 'h264-cpu').available = false;
  await assert.rejects(h.service.reprepareEncodingSettings(request), { code: 'UNAVAILABLE_PROFILE' });
  assert.deepEqual(h.service.snapshot().operationDraft, plan.operationDraft);
  assert.deepEqual(h.service.snapshot().settings, defaultSettings);
});

test('settings autosave revokes execution but retains the editable draft before encoder reprepare', async t => {
  const h = await harness(t); const initial = await h.prepare();
  const edited = await h.service.updateFileOperations({ planId: initial.planId, draftId: initial.operationDraft.id,
    revision: initial.operationDraft.revision, fileIds: [initial.items[0].id], overrides: { range: { startUs: 100001, endUs: 1200002 } } });
  const settings = { profileId: 'h264-cpu', preset: 'slow', quality: 21 };
  await h.service.saveSettings(settings);
  const stale = h.service.snapshot();
  assert.notEqual(stale.planId, edited.planId);
  assert.deepEqual(stale.operationDraft, edited.operationDraft);
  assert.equal(h.service.plan.entries.size, 0);
  assert.ok(stale.items.every(item => item.status === 'unprocessed' && item.reasonCode === 'ENCODING_SETTINGS_CHANGED'));
  assert.equal(stale.encodingSettingsStale, true);
  assert.throws(() => h.service.updateFileOperations({ planId: stale.planId, draftId: stale.operationDraft.id,
    revision: stale.operationDraft.revision, fileIds: [edited.items[1].id], overrides: { resolution: '720' } }), { code: 'ENCODING_SETTINGS_CHANGED' });
  assert.throws(() => h.service.updateBatchOperationDefaults({ planId: stale.planId, draftId: stale.operationDraft.id,
    revision: stale.operationDraft.revision, overrides: { resolution: '720' } }), { code: 'ENCODING_SETTINGS_CHANGED' });
  await assert.rejects(h.service.applyAppDefaultsToBatch({ planId: stale.planId, draftId: stale.operationDraft.id,
    revision: stale.operationDraft.revision, resetFileOverrides: false }), { code: 'ENCODING_SETTINGS_CHANGED' });
  assert.throws(() => h.service.startBatch({ planId: edited.planId, fileIds: [edited.items[1].id] }), { code: 'STALE_PLAN' });
  assert.throws(() => h.service.startBatch({ planId: stale.planId, fileIds: [edited.items[1].id] }), { code: 'INVALID_SELECTION' });
  assert.throws(() => h.service.getEncodingDetails({ planId: stale.planId, fileId: edited.items[1].id }), { code: 'UNPREPARED_FILE' });
  const next = await h.service.reprepareEncodingSettings({ planId: stale.planId, draftId: stale.operationDraft.id,
    revision: stale.operationDraft.revision, settings });
  assert.deepEqual(next.items[0].operationRequest.range, { startUs: 100001, endUs: 1200002 });
  assert.equal(next.items[1].status, 'ready');
  assert.equal(next.encodingSettingsStale, false);
  await h.service.resetProfile({ profileId: 'h264-cpu' });
  assert.equal(h.service.snapshot().operationDraft.id, edited.operationDraft.id);
  assert.equal(h.service.plan.entries.size, 0);
});

test('encoder edits cannot restore temporary generated-source authority or race a newer preparation', async t => {
  const h = await harness(t, { names: ['original.mp4', 'generated.mkv'],
    inspectResult: file => path.basename(file) === 'generated.mkv' ? generatedInspection(createOutputId()) : inspection() });
  const initial = await h.prepare(); const generated = initial.items.find(item => item.status === 'generated');
  const plan = await h.service.reencodeOutputs({ planId: initial.planId, fileIds: [generated.id] });
  const request = { planId: plan.planId, draftId: plan.operationDraft.id, revision: plan.operationDraft.revision,
    settings: { profileId: 'h264-cpu', preset: 'slow', quality: 21 } };
  const next = await h.service.reprepareEncodingSettings(request);
  assert.equal(next.items.find(item => item.id === generated.id).status, 'generated');
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
  const release = deferred(); const originalGet = h.service.getCapabilities.bind(h.service);
  h.service.getCapabilities = async () => { await release.promise; return originalGet(); };
  const pending = h.service.reprepareEncodingSettings({ ...request, planId: next.planId,
    revision: next.operationDraft.revision, settings: defaultSettings });
  const newer = await h.service.updateBatchOperationDefaults({ planId: next.planId, draftId: next.operationDraft.id,
    revision: next.operationDraft.revision, overrides: { resolution: '720' } });
  release.resolve();
  await assert.rejects(pending, { code: 'STALE_PLAN' });
  assert.equal(h.service.snapshot().planId, newer.planId);
  assert.deepEqual(h.service.snapshot().settings, request.settings);
});

for (const overrides of [{ target: 'mp4' }, { target: 'mov' }, { hdrPolicy: 'hlg-base' },
  { hdrPolicy: 'dolby-pq' }, { omissionRequestIds: ['requested-stream-omission'] }]) {
  test(`unqualified operation ${JSON.stringify(overrides)} never silently reaches the old builder`, async t => {
    const h = await harness(t, { names: ['a.mp4'] }), plan = await h.prepare();
    const next = await h.service.updateFileOperations({ planId: plan.planId, draftId: plan.operationDraft.id,
      revision: plan.operationDraft.revision, fileIds: [plan.items[0].id], overrides });
    assert.notEqual(next.planId, plan.planId);
    assert.equal(next.items[0].reasonCode, 'OPERATION_QUALIFICATION_REQUIRED');
    assert.equal(next.items[0].status, 'unsupported');
    assert.equal(h.service.plan.entries.size, 0);
    assert.throws(() => h.service.startBatch({ planId: next.planId, fileIds: [plan.items[0].id] }), { code: 'INVALID_SELECTION' });
    assert.equal(h.calls.length, 0);
  });
}

test('runtime identity is a main-supplied constructor field and existing mocks default to null', async t => {
  const legacy = await harness(t, { names: ['a.mp4'] });
  assert.equal(legacy.service.runtimeIdentity, null);
  const runtimeIdentity = 'a'.repeat(64);
  const candidate = await harness(t, { names: ['a.mp4'], runtimeIdentity });
  assert.equal(candidate.service.runtimeIdentity, runtimeIdentity);
  assert.equal((await candidate.prepare()).items[0].status, 'ready');
});

test('Windows Encode accepts filename-only outputs as a distinct selection without declaring them original', async t => {
  const marker = createOutputId();
  const h = await harness(t, { backgroundEncode: true, names: ['marked.mkv', 'old_H265-CPU.mkv', 'bad_H265-CPU.mkv'],
    inspectResult: file => file.endsWith('marked.mkv') ? generatedInspection(marker)
      : file.endsWith('bad_H265-CPU.mkv') ? generatedInspection('broken') : inspection() });
  const batch = await h.prepare();
  const known = batch.items.find(item => item.origin.kind === 'generated');
  const possible = batch.items.find(item => item.origin.kind === 'legacy');
  const bad = batch.items.find(item => item.origin.kind === 'suspicious');
  assert.equal(possible.status, 'ready');
  assert.equal(possible.origin.previousGeneration, undefined);
  assert.equal(bad.status, 'provenance-issue');
  assert.equal(h.service.plan.overrides.size, 0);
  const req = { planId: batch.planId, fileIds: [known.id, possible.id], reencodeFileIds: [known.id], possibleOutputFileIds: [possible.id] };
  for (const change of [{ possibleOutputFileIds: [] }, { possibleOutputFileIds: [possible.id, possible.id] },
    { reencodeFileIds: [possible.id], possibleOutputFileIds: [known.id] }, { possibleOutputFileIds: [bad.id] },
    { possibleOutputFileIds: 'all' }, { possibleOutputFileIds: new Array(1) }]) {
    assert.throws(() => h.service.startBatch({ ...req, ...change }), { code: 'GENERATED_SOURCE' });
    assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
  }
  h.service.startBatch(req);
  await h.service.taskPromise;
  assert.equal(h.calls.length, 2);
  assert.equal(h.service.snapshot().items.find(item => item.id === possible.id).status, 'success');
  assert.equal(h.service.plan.overrides.size, 0);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
});

test('Windows Encode invalidates a filename-only choice if a real output marker appears', async t => {
  let marked = false;
  const h = await harness(t, { backgroundEncode: true, names: ['video_H264-Nvidia-GPU.mkv'],
    inspectResult: () => marked ? generatedInspection(createOutputId()) : inspection() });
  const batch = await h.prepare();
  const ids = [batch.items[0].id];
  marked = true;
  h.service.startBatch({ planId: batch.planId, fileIds: ids, possibleOutputFileIds: ids });
  await h.service.taskPromise;
  assert.equal(h.calls.length, 0);
  assert.equal(h.service.snapshot().items[0].reasonCode, 'GENERATED_SOURCE');
});

test('Windows Encode edits retain the intake fingerprint, reject changed stamps and read the file at execution', async t => {
  const h = await harness(t, { backgroundEncode: true, names: ['a.mp4', 'b.mp4'] });
  const prepared = await h.prepare();
  const first = prepared.items[0].id, file = path.join(h.input, 'a.mp4');
  const fingerprint = h.service.plan.entries.get(first).fingerprint;
  const open = t.mock.method(fs, 'open');
  const sampled = () => open.mock.calls.filter(call => call.arguments[0] === file).length;
  await fs.appendFile(path.join(h.input, 'b.mp4'), 'content edit');
  const next = await h.service.reprepareEncodingSettings({ planId: prepared.planId, draftId: prepared.operationDraft.id,
    revision: prepared.operationDraft.revision, settings: { profileId: 'h264-cpu', preset: 'slow', quality: 23 } });
  assert.equal(next.items[0].status, 'ready');
  assert.equal(next.items[1].reasonCode, 'INPUT_CHANGED');
  assert.equal(sampled(), 0);
  assert.equal(h.service.plan.entries.get(first).fingerprint, fingerprint);
  assert.equal(h.inspections.length, 2);
  const finished = await h.finish(next);
  assert.equal(finished.items[0].status, 'success');
  assert.ok(sampled() > 0);
  assert.equal(h.calls.length, 1);
});

test('Windows Encode expands a folder without reinspecting unchanged sources or auto-resolving duplicate names', async t => {
  const h = await harness(t, { backgroundEncode: true, names: ['one.mp4','two.mp4'] });
  const sub = path.join(h.input, 'other');
  await fs.mkdir(sub);
  await fs.writeFile(path.join(sub, 'one.mp4'), 'Another source');
  const top = await h.prepare();
  assert.equal(top.items.length, 2);
  const expanded = await h.service.prepareBatch({ ...h.request, includeSubfolders: true });
  assert.equal(expanded.items.length, 3);
  assert.equal(expanded.preparation.reused, 2);
  assert.equal(h.inspections.length, 3);
  assert.equal(expanded.items.filter(item => item.status === 'conflict').length, 2);
  assert.equal(expanded.items.find(item => item.name === 'two.mp4').status, 'ready');
  await fs.appendFile(path.join(h.input, 'two.mp4'), ' changed');
  const topAgain = await h.prepare();
  assert.equal(topAgain.preparation.reused, 1);
  assert.equal(h.inspections.length, 4);
  assert.ok(h.inspections.at(-1).endsWith('two.mp4'));
  assert.equal(h.calls.length, 0);
});

test('Windows Encode inspects previous outputs once, then reuses the facts across edits without granting Start', async t => {
  const priorId = createOutputId();
  const h = await harness(t, { backgroundEncode: true, names: ['capture.mp4', 'prior.mkv'],
    inspectResult: file => file.endsWith('prior.mkv') ? generatedInspection(priorId) : inspection() });
  const before = await h.prepare();
  assert.equal(before.backgroundEncode, true);
  assert.deepEqual(before.items.map(item => item.status), ['ready', 'ready']);
  assert.equal(h.inspections.length, 2);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
  const settings = { profileId: 'h264-cpu', preset: 'slow', quality: 21 };
  await h.service.saveSettings(settings);
  const stale = h.service.snapshot();
  const next = await h.service.reprepareEncodingSettings({ planId: stale.planId, draftId: stale.operationDraft.id,
    revision: stale.operationDraft.revision, settings, batchOverrides: { resolution: 'source' } });
  assert.equal(next.preparation.inspected, 0);
  assert.equal(next.preparation.reused, 2);
  assert.equal(h.inspections.length, 2);
  assert.notEqual(next.items[0].outputName, before.items[0].outputName);
  const [original, prior] = next.items;
  assert.equal(prior.origin.kind, 'generated');
  assert.equal(prior.reencodeAuthorized, false);
  assert.equal(prior.status, 'ready');
  const request = { planId: next.planId, fileIds: [original.id, prior.id] };
  assert.throws(() => h.service.startBatch({ ...request, planId: before.planId }), { code: 'STALE_PLAN' });
  assert.throws(() => h.service.startBatch(request), { code: 'GENERATED_SOURCE' });
  for (const reencodeFileIds of [[], [original.id], [prior.id, prior.id], [randomUUID()], Array(1), 'all']) {
    assert.throws(() => h.service.startBatch({ ...request, reencodeFileIds }), { code: 'GENERATED_SOURCE' });
    assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
  }
  assert.equal(h.calls.length, 0);
  assert.equal(h.inspections.length, 2);
  const running = h.service.startBatch({ ...request, reencodeFileIds: [prior.id] });
  assert.equal(running.items[1].reencodeAuthorized, true);
  await h.service.taskPromise;
  assert.equal(h.calls.length, 2);
  assert.deepEqual(h.service.snapshot().items.map(item => item.status), ['success', 'success']);
  assert.equal(h.service.snapshot().items[1].reencodeAuthorized, false);
});

test('Windows Encode keeps prior-output collisions, invalid markers and changed sources out of a batch', async t => {
  const id = createOutputId();
  const h = await harness(t, { backgroundEncode: true, names: ['a.mkv','b.mkv','bad.mkv','other.mp4'],
    inspectResult: file => file.endsWith('bad.mkv') ? generatedInspection('bad-marker')
      : file.endsWith('.mkv') ? generatedInspection(id) : inspection() });
  const first = await h.prepare();
  const output = path.join(h.root, 'different');
  await fs.mkdir(output);
  const collision = path.join(output, first.items[0].outputName);
  await fs.writeFile(collision, 'Existing output');
  const nextFolder = await h.service.registerFolder(output, 'output');
  const next = await h.service.prepareBatch({ ...h.request, outputFolderId: nextFolder.id });
  assert.equal(next.items.find(item => item.name === 'a.mkv').status, 'skipped');
  assert.equal(next.items.find(item => item.name === 'bad.mkv').status, 'provenance-issue');
  assert.equal(h.inspections.length, 4, 'changing just the destination does not probe invalid markers a second time');
  const changed = next.items.find(item => item.name === 'b.mkv');
  await fs.appendFile(path.join(h.input, changed.name), 'new content');
  h.service.startBatch({ planId: next.planId, fileIds: [changed.id], reencodeFileIds: [changed.id] });
  await h.service.taskPromise;
  assert.equal(h.calls.length, 0);
  assert.equal(h.service.snapshot().items.find(item => item.id === changed.id).status, 'failed');
  assert.equal(await fs.readFile(collision, 'utf8'), 'Existing output');
});

test('Windows Encode rejects changed provenance at Start and never reuses approval for the next draft', async t => {
  let marker = createOutputId();
  const h = await harness(t, { backgroundEncode: true, names: ['prior.mkv'], inspectResult: () => generatedInspection(marker) });
  const initial = await h.prepare();
  marker = createOutputId();
  const fileIds = [initial.items[0].id];
  h.service.startBatch({ planId: initial.planId, fileIds, reencodeFileIds: fileIds });
  await h.service.taskPromise;
  assert.equal(h.calls.length, 0);
  assert.equal(h.service.snapshot().items[0].reasonCode, 'GENERATED_SOURCE');
  const current = await h.prepare();
  assert.equal(current.items[0].reencodeAuthorized, false);
  assert.throws(() => h.service.startBatch({ planId: current.planId, fileIds: [current.items[0].id] }), { code: 'GENERATED_SOURCE' });
});

test('meaningful operation edits expire generated-source grants and never make filtering into authority', async t => {
  const outputId = createOutputId();
  const h = await harness(t, { names: ['original.mp4', 'generated.mkv'], inspectResult: file => path.basename(file) === 'generated.mkv' ? generatedInspection(outputId) : inspection() });
  const plan = await h.prepare(); const generated = plan.items.find(item => item.status === 'generated');
  const allowed = await h.service.reencodeOutputs({ planId: plan.planId, fileIds: [generated.id] });
  assert.equal(allowed.items.find(item => item.id === generated.id).reencodeAuthorized, true);
  const changed = await h.service.updateBatchOperationDefaults({ planId: allowed.planId, draftId: allowed.operationDraft.id,
    revision: allowed.operationDraft.revision, overrides: { hdrPolicy: 'sdr' } });
  assert.equal(changed.items.find(item => item.id === generated.id).status, 'generated');
  assert.equal(changed.items.find(item => item.id === generated.id).reencodeAuthorized, false);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
});

test('running and still-queued files retain their prepared recipe in invocation and redacted export after an App Settings edit', async t => {
  const entered = deferred(), release = deferred();
  const h = await harness(t, { onEncode: async ({ number }) => { if (number === 1) { entered.resolve(); await release.promise; } } });
  const plan = await h.prepare();
  const fileIds = plan.items.map(item => item.id);
  const details = fileId => h.service.getEncodingDetails({ planId: plan.planId, fileId });
  const prepared = new Map(fileIds.map(id => [id, details(id)]));
  h.service.startBatch({ planId: plan.planId, fileIds });
  await Promise.race([entered.promise, h.service.taskPromise]);
  try {
    const stages = h.service.snapshot().items;
    const running = stages.find(item => item.status === 'running'), waiting = stages.find(item => item.status === 'pending');
    assert(running && waiting, 'observe one actual invocation and one waiting file before editing');
    assert.equal(h.calls.length, 1);
    const queued = h.service.plan.queueOperationSnapshot;
    assert.equal(Object.isFrozen(queued), true);
    const app = await h.service.getAppSettings();
    await h.service.saveAppSettings({ revision: app.revision, defaults: { ...app.defaults, fullAudioPolicy: 'precision-aac' } });
    assert.equal((await h.service.getAppSettings()).defaults.fullAudioPolicy, 'precision-aac');
    assert.equal(h.service.plan.queueOperationSnapshot, queued);
    assert.deepEqual(queued.requests.map(request => request.audioPolicy), ['copy', 'copy']);
    assert.equal(details(running.id).kind, 'actual-invocation');
    assert.deepEqual(details(running.id).args, h.calls[0].args);
    assert.deepEqual(details(waiting.id), prepared.get(waiting.id));
    assert.throws(() => h.service.updateFileOperations({ planId: plan.planId, draftId: plan.operationDraft.id, revision: plan.operationDraft.revision,
      fileIds: [waiting.id], overrides: { audioPolicy: 'precision-aac' } }), { code: 'BUSY' });
  } finally {
    release.resolve(); await h.service.taskPromise;
  }
  assert.equal(h.service.snapshot().counts.success, 2);
  assert.equal(h.maximumActive(), 1);
  for (const item of plan.items) {
    const call = h.calls.find(value => path.basename(value.file) === item.name);
    assert(call, 'each selected file reached the injected runner');
    assert.deepEqual(call.args.slice(0, -1), prepared.get(item.id).args.slice(0, -1));
    assert.deepEqual(details(item.id).args, call.args);
    const event = await diagnosticRecord(h.service, 'ENCODE_STARTED', item.id);
    const exported = await h.service.getDiagnosticExport({ eventIds: [event.id] });
    const recipe = exported.data.events[0].context;
    assert.deepEqual(recipe.settings, defaultSettings);
    assert.equal(recipe.operation.requested.audioPolicy, 'copy');
    assert.equal(recipe.operation.resolved.range.kind, 'full');
    assert.deepEqual(recipe.argv.slice(recipe.argv.indexOf('-crf:v:0'), recipe.argv.indexOf('-crf:v:0') + 2), ['-crf:v:0', '25']);
    assert.match(recipe.argv[recipe.argv.indexOf('-i') + 1], /^\[PATH_\d+\]$/);
    assert.match(recipe.argv.at(-1), /^\[PATH_\d+\]$/);
    assert(!exported.json.includes(item.name), 'the shareable export omits raw media names');
    assert(!exported.json.includes(path.basename(call.temporary)), 'the shareable export omits the actual staging name');
  }
});

for (const [issue, outputProbeResult] of Object.entries({
  errors: { stderr: 'error while decoding stream' },
  truncated: { stderrCapture: { totalBytes: 2000000, truncated: true } },
  clippedJson: { stdoutCapture: { totalBytes: 2000000, truncated: true } },
})) {
  test(`well formed metadata with ${issue} on the final probe cannot pass output validation`, async t => {
    const h = await harness(t, { names: ['a.mp4'], outputProbeResult });
    const result = await h.finish(await h.prepare());
    const [item] = result.items;
    assert.equal(item.status, 'failed');
    assert.equal(item.reasonCode, 'OUTPUT_PROBE_INCOMPLETE');
    assert.equal(item.outputAccess, undefined);
    await assert.rejects(fs.stat(path.join(h.output, item.outputName)), { code: 'ENOENT' });
  });
}

test('only saved outputs obtain post-cleanup action tokens; stale contents cannot open', async t => {
  const { OutputAccess } = require('../src/output-access.cjs');
  const h = await harness(t, { names: ['a.mp4'] }); const opened = [];
  h.service.outputAccess = new OutputAccess({ openPath: async file => { opened.push(file); return ''; }, showItemInFolder() {} });
  const result = await h.finish(await h.prepare()); const item = result.items[0];
  assert.ok(item.outputAccess?.outputId); assert.equal(item.outputAccessWarning, undefined);
  assert.equal((await fs.stat(path.join(h.output, item.outputName))).nlink, 1);
  assert.equal((await h.service.openCompletedOutput({ outputId: item.outputAccess.outputId, action: 'open' })).dispatched, true);
  assert.deepEqual(opened, [await fs.realpath(path.join(h.output, item.outputName))]);
  await fs.appendFile(path.join(h.output, item.outputName), 'changed');
  await assert.rejects(h.service.openCompletedOutput({ outputId: item.outputAccess.outputId, action: 'open' }), { code: 'OUTPUT_ACCESS_CHANGED' });
  assert.equal(opened.length, 1);
});

test('output action issuance failure does not relabel a safely published encode as failure', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  h.service.outputAccess = { issue: async () => { throw new Error('link changed'); } };
  const result = await h.finish(await h.prepare()); const item = result.items[0];
  assert.equal(item.status, 'success'); assert.equal(item.outputDisposition.published, true);
  assert.match(item.outputAccessWarning, /could not be bound safely/);
  assert.equal(item.outputAccess, undefined);
  await assert.rejects(h.service.openCompletedOutput({ outputId: randomUUID(), action: 'open', path: h.input }), { code: 'INVALID_REQUEST' });
});

for (const mutation of ['replacement', 'same-object-content']) {
  test(`a ${mutation} before the first publication observation obtains neither provenance nor output access`, async t => {
    const h = await harness(t, { names: ['a.mp4'] });
    const recordIncident = h.service.recordIncident.bind(h.service), recordPublished = h.service.provenanceJournal.recordPublished.bind(h.service.provenanceJournal);
    let publishedRecords = 0, outputIssues = 0, before, destination;
    h.service.outputAccess = { issue: async () => { outputIssues++; return { outputId: randomUUID() }; } };
    h.service.provenanceJournal.recordPublished = async (...args) => { publishedRecords++; return recordPublished(...args); };
    h.service.recordIncident = async request => {
      const result = await recordIncident(request);
      if (request.reason === 'OUTPUT_PUBLISHED') {
        destination = request.context.destination; before = await fs.stat(destination, { bigint: true });
        if (mutation === 'replacement') await fs.rename(destination, `${destination}.validated`);
        await fs.writeFile(destination, Buffer.alloc(Number(before.size), 81));
        await fs.utimes(destination, new Date(), new Date(Number(before.mtimeNs / 1000000n) + 1000));
        assert.equal((await fs.stat(destination, { bigint: true })).ino === before.ino, mutation === 'same-object-content');
      }
      return result;
    };
    const result = await h.finish(await h.prepare()), item = result.items[0];
    assert.equal(item.status, 'failed');
    assert.equal(item.outputDisposition.published, null);
    assert.equal(item.outputDisposition.kind, 'publication-uncertain');
    assert.equal(item.outputDisposition.bytes, undefined);
    assert.equal(item.cleanup.retained, true);
    assert.equal(publishedRecords, 0); assert.equal(outputIssues, 0);
    assert.equal(item.outputAccess, undefined);
    assert.match(item.reason, /could not be confirmed/);
    assert.deepEqual(await fs.readFile(destination), Buffer.alloc(Number(before.size), 81));
  });
}

test('a missing final name after provenance keeps the working copy and never counts as saved, even without output actions', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const record = h.service.provenanceJournal.recordPublished.bind(h.service.provenanceJournal);
  h.service.provenanceJournal.recordPublished = async (id, identity) => {
    await record(id, identity);
    assert.notEqual(h.service.snapshot().items[0].status, 'success');
    await fs.unlink(identity.canonicalPath);
  };
  const result = await h.finish(await h.prepare());
  const item = result.items[0];
  assert.equal(result.counts.success, 0);
  assert.equal(item.status, 'failed');
  assert.equal(item.outputDisposition.published, null);
  assert.equal(item.outputDisposition.kind, 'publication-uncertain');
  assert.equal(item.outputAccess, undefined);
  assert.equal(item.outputDisposition.bytes, undefined);
  assert.equal(await fs.readFile(item.cleanup.file, 'utf8'), 'Encoded output a.mp4');
});

test('a verified exclusive-copy fallback binds provenance and output actions to the copied inode', async t => {
  const { OutputAccess } = require('../src/output-access.cjs');
  const h = await harness(t, { names: ['a.mp4'] });
  const link = fs.link.bind(fs), opened = [];
  t.mock.method(fs, 'link', async (source, destination) => {
    if (path.basename(source) === 'encoded.mkv') throw failure('ENOTSUP', 'Force the existing distinct-folder copy fallback.');
    return link(source, destination);
  });
  h.service.outputAccess = new OutputAccess({ openPath: async file => { opened.push(file); return ''; }, showItemInFolder() {} });
  const result = await h.finish(await h.prepare()), item = result.items[0];
  assert.equal(item.status, 'success'); assert.equal(item.outputDisposition.published, true);
  assert.ok(item.outputAccess?.outputId); assert.equal(item.outputAccessWarning, undefined);
  await h.service.openCompletedOutput({ outputId: item.outputAccess.outputId, action: 'open' });
  assert.deepEqual(opened, [await fs.realpath(path.join(h.output, item.outputName))]);
});

test('two selected jobs run sequentially, publish validated outputs, and leave an accurate recoverable result', async (t) => {
  const h = await harness(t);
  const plan = await h.prepare();
  assert.deepEqual(plan.items.map((item) => item.status), ['ready', 'ready']);
  const result = await h.finish(plan);
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.counts, { success: 2, failed: 0, skipped: 0, cancelled: 0, unprocessed: 0 });
  assert.equal(h.maximumActive(), 1);
  assert.deepEqual(h.calls.map((call) => path.basename(call.file)), ['a.mp4', 'b.mp4']);
  assert.deepEqual((await fs.readdir(h.output)).sort(), ['a_H265-CPU.mkv', 'b_H265-CPU.mkv']);
  assert.equal(await fs.readFile(path.join(h.input, 'a.mp4'), 'utf8'), 'Original input a.mp4');
  const log = (await diagnosticRecord(h.service, 'BATCH_FINISHED')).context;
  assert.deepEqual(log.counts, result.counts);
  assert.equal(log.phase, 'completed');
});

test('saved batch history retains immutable accepted source sizes after the source grant and app session end', async t => {
  const names = ['a.mp4', 'longer-source.mp4'];
  const h = await harness(t, { names, batchResults: true });
  const acceptedSizes = await Promise.all(names.map(async name => (await fs.stat(path.join(h.input, name))).size));
  const ready = await h.prepare();
  assert.deepEqual(ready.items.map(item => item.summary.sizeBytes), acceptedSizes);
  const result = await h.finish(ready);
  const saved = { request: { batchId: result.batchId }, sizes: result.items.map(item => [
    item.summary.sizeBytes, item.outputDisposition.bytes,
  ]) };
  assert.deepEqual(saved.sizes, acceptedSizes.map(size => [size, size]));
  await fs.writeFile(path.join(h.input, names[0]), 'A completely different source size after publication');
  await h.service.registerInputFiles([path.join(h.input, names[1])]);
  await h.service.closeDiagnostics();
  const restoredJournal = new DiagnosticJournal({ directory: h.stateDir, isOwnerAlive: () => false });
  const restored = new BatchResultHistory(restoredJournal);
  await restoredJournal.startSession();
  const { result: persisted } = await restored.read(saved.request);
  assert.equal(persisted.operation, 'encode');
  assert.deepEqual(persisted.rows.map(row => row.scope), ['full', 'full']);
  assert.deepEqual(persisted.rows.map(row => [row.originalBytes, row.outputBytes]), saved.sizes);
});
test('a file-specific encode failure continues to the next selected input without publishing the failed output', async (t) => {
  const h = await harness(t, { onEncode: ({ number }) => {
    if (number === 1) throw failure('TOOL_FAILED', 'Corrupt input packet.');
  } });
  const result = await h.finish(await h.prepare());
  assert.equal(result.phase, 'completed');
  assert.deepEqual(result.counts, { success: 1, failed: 1, skipped: 0, cancelled: 0, unprocessed: 0 });
  assert.deepEqual(result.items.map((item) => item.status), ['failed', 'success']);
  assert.deepEqual(await fs.readdir(h.output), ['b_H265-CPU.mkv']);
});

test('a shared infrastructure failure stops remaining work and preserves explicit unprocessed counts', async (t) => {
  const h = await harness(t, { onEncode: () => { throw failure('ENOSPC', 'The output disk is full.'); } });
  const result = await h.finish(await h.prepare());
  assert.equal(result.phase, 'failed');
  assert.equal(h.calls.length, 1);
  assert.deepEqual(result.counts, { success: 0, failed: 1, skipped: 0, cancelled: 0, unprocessed: 1 });
  assert.deepEqual(await fs.readdir(h.output), []);
});

test('cancellation waits for the owned child to close, prevents restart, and never starts the next queued file', async (t) => {
  const started = deferred();
  const closed = deferred();
  const h = await harness(t, { onEncode: async ({ number }) => {
    if (number === 1) { started.resolve(); await closed.promise; }
  } });
  const plan = await h.prepare();
  const start = { planId: plan.planId, fileIds: plan.items.map((item) => item.id) };
  const running = h.service.startBatch(start);
  await started.promise;
  let settled = false;
  const cancelling = h.service.cancelBatch({ batchId: running.batchId }).then((result) => { settled = true; return result; });
  await tick();
  assert.equal(settled, false);
  assert.equal(h.service.snapshot().phase, 'cancelling');
  assert.equal(h.service.busy, true);
  assert.throws(() => h.service.startBatch(start), { code: 'BUSY' });
  await assert.rejects(h.prepare(), { code: 'BUSY' });
  assert.equal(h.calls.length, 1);
  closed.resolve();
  const result = await cancelling;
  assert.equal(result.phase, 'cancelled');
  assert.deepEqual(result.counts, { success: 0, failed: 0, skipped: 0, cancelled: 1, unprocessed: 1 });
  assert.deepEqual(await fs.readdir(h.output), []);
  assert.equal(h.service.busy, false);
  const newPlan = await h.prepare();
  const completed = await h.finish(newPlan);
  assert.equal(completed.counts.success, 2);
  const revision = completed.revision;
  h.calls[0].options.onProgress({ seconds: 999, speed: 1, ended: true });
  assert.equal(h.service.snapshot().revision, revision);
  assert.notEqual(h.service.snapshot().progress?.seconds, 999);
});

test('cancelling preparation waits for inspection settlement and invalidates the incomplete plan', async (t) => {
  const inspecting = deferred();
  const inspected = deferred();
  const h = await harness(t, { onInspect: async ({ options }) => {
    inspecting.resolve();
    await inspected.promise;
    if (options.signal.aborted) throw failure('CANCELLED', 'Probe closed after cancellation.');
  } });
  const preparing = h.prepare();
  await inspecting.promise;
  let settled = false;
  const cancelled = h.service.cancelCurrent().then((result) => { settled = true; return result; });
  await tick();
  assert.equal(settled, false);
  assert.equal(h.service.busy, true);
  inspected.resolve();
  await preparing;
  const result = await cancelled;
  assert.equal(result.phase, 'cancelled');
  assert.equal(result.planId, null);
  assert.equal(result.counts.unprocessed, 2);
  assert.equal(h.calls.length, 0);
  assert.equal(h.inspections.length, 1);
});

test('owned jobs emit post-encode stages with indeterminate progress and ignore late encoder callbacks', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const outputStarted = deferred(), outputClosed = deferred(), sourceStarted = deferred(), sourceFinished = deferred();
  const run = h.service.run, assess = h.service.assessCompletedSource.bind(h.service), stages = [];
  h.service.run = async (executable, args, options) => {
    if (executable === 'injected-ffprobe') { outputStarted.resolve(); await outputClosed.promise; }
    return run(executable, args, options);
  };
  h.service.assessCompletedSource = async (...args) => { sourceStarted.resolve(); await sourceFinished.promise; return assess(...args); };
  const plan = await h.prepare();
  h.service.on('update', state => { if (state.progress?.stage) stages.push(state.progress.stage); });
  const finished = h.finish(plan);
  await outputStarted.promise;
  for (const [stageName, release, started] of [['output-validation', outputClosed, sourceStarted], ['source-check', sourceFinished, null]]) {
    const state = h.service.snapshot();
    assert.equal(state.phase, 'running'); assert.equal(h.service.busy, true);
    assert.equal(state.items[0].status, 'validating'); assert.equal(state.progress.stage, stageName);
    assert.equal(state.progress.percent, null);
    for (const field of ['seconds', 'fps', 'speed', 'etaSeconds', 'ended']) assert.equal(state.progress[field], undefined);
    h.calls[0].options.onProgress({ seconds: 999, speed: 9, fps: 999, ended: true });
    const afterCallback = h.service.snapshot();
    assert.ok(afterCallback.elapsedSeconds >= state.elapsedSeconds, 'Wall-clock elapsed time may advance while the job is owned');
    assert.deepEqual({ ...afterCallback, elapsedSeconds: state.elapsedSeconds }, state,
      'A stale encoder callback cannot change revision, stage, progress or any other owned job state');
    release.resolve(); if (started) await started.promise;
  }
  const result = await finished;
  assert.equal(result.phase, 'completed'); assert.equal(result.items[0].status, 'success');
  assert.deepEqual([...new Set(stages)], ['encoding', 'output-validation', 'source-check', 'publication']);
  assert.equal(await fs.readFile(path.join(h.output, 'a_H265-CPU.mkv'), 'utf8'), 'Encoded output a.mp4');
});

for (const activeStage of ['output-validation', 'source-check', 'publication']) {
  test(`cancellation during ${activeStage} awaits the protected job and never starts another input`, async t => {
    const h = await harness(t);
    const entered = deferred(), drained = deferred();
    const run = h.service.run, assess = h.service.assessCompletedSource.bind(h.service), verifyFolders = h.service.verifyFolders.bind(h.service);
    if (activeStage === 'output-validation') h.service.run = async (executable, args, options) => {
      if (executable === 'injected-ffprobe') {
        entered.resolve(); await drained.promise;
        if (options.signal.aborted) throw failure('CANCELLED', 'Output probe closed after cancellation.');
      }
      return run(executable, args, options);
    };
    if (activeStage === 'source-check') h.service.assessCompletedSource = async (...args) => {
      entered.resolve(); await drained.promise; return assess(...args);
    };
    if (activeStage === 'publication') h.service.verifyFolders = async (...args) => {
      if (h.service.snapshot().progress?.stage === 'publication') { entered.resolve(); await drained.promise; }
      return verifyFolders(...args);
    };
    const plan = await h.prepare();
    h.service.startBatch({ planId: plan.planId, fileIds: plan.items.map(item => item.id) });
    await entered.promise;
    assert.equal(h.service.snapshot().progress.stage, activeStage);
    assert.equal(h.service.snapshot().items[0].status, 'validating');
    let settled = false;
    const cancelling = h.service.cancelCurrent().then(result => { settled = true; return result; });
    await tick(); assert.equal(settled, false); assert.equal(h.service.busy, true);
    assert.equal(h.service.snapshot().phase, 'cancelling');
    await assert.rejects(h.prepare(), { code: 'BUSY' }); assert.equal(h.calls.length, 1);
    drained.resolve(); const result = await cancelling;
    assert.equal(result.phase, 'cancelled'); assert.equal(h.service.busy, false);
    assert.equal(result.items[0].status, 'cancelled'); assert.equal(result.items[1].status, 'unprocessed');
    assert.equal(h.calls.length, 1);
    await assert.rejects(fs.stat(path.join(h.output, 'a_H265-CPU.mkv')), { code: 'ENOENT' });
    if (activeStage !== 'output-validation') {
      assert.equal(result.items[0].outputDisposition.kind, 'retained-completed');
      assert.equal(await fs.readFile(result.items[0].outputDisposition.file, 'utf8'), 'Encoded output a.mp4');
    } else assert.deepEqual(await fs.readdir(h.output), []);
  });
}

test('malicious payloads and stale identities cannot start an unprepared or replacement plan', async (t) => {
  const h = await harness(t);
  await assert.rejects(h.service.prepareBatch({ ...h.request, args: ['-y'] }), { code: 'INVALID_REQUEST' });
  await assert.rejects(h.service.prepareBatch({ ...h.request, settings: { ...defaultSettings, executable: 'cmd.exe' } }), { code: 'INVALID_SETTINGS' });
  await assert.rejects(h.service.prepareBatch({ ...h.request, inputFolderId: '../input' }), { code: 'INVALID_ID' });
  const first = await h.prepare();
  const second = await h.prepare();
  assert.throws(() => h.service.startBatch({ planId: first.planId, fileIds: first.items.map((item) => item.id) }), { code: 'STALE_PLAN' });
  assert.throws(() => h.service.startBatch({ planId: second.planId, fileIds: [randomUUID()] }), { code: 'INVALID_SELECTION' });
  assert.throws(() => h.service.startBatch({ planId: second.planId, fileIds: [second.items[0].id, second.items[0].id] }), { code: 'INVALID_SELECTION' });
  await assert.rejects(h.service.cancelBatch({ batchId: randomUUID() }), { code: 'STALE_BATCH' });
  assert.equal(h.calls.length, 0);
});

test('duplicate output stems require choosing one input and keep the other explicitly unprocessed', async (t) => {
  const h = await harness(t, { names: ['same.mp4', 'same.mkv'] });
  const plan = await h.prepare();
  assert.deepEqual(plan.items.map((item) => item.status), ['conflict', 'conflict']);
  assert.throws(() => h.service.startBatch({ planId: plan.planId, fileIds: plan.items.map((item) => item.id) }), { code: 'OUTPUT_CONFLICT' });
  h.service.startBatch({ planId: plan.planId, fileIds: [plan.items[0].id] });
  await h.service.taskPromise;
  const result = h.service.snapshot();
  assert.deepEqual(result.counts, { success: 1, failed: 0, skipped: 0, cancelled: 0, unprocessed: 1 });
  assert.equal(h.calls.length, 1);
  assert.deepEqual(await fs.readdir(h.output), ['same_H265-CPU.mkv']);
});

test('an input changed after preview is rejected before encoding while other inputs can continue', async (t) => {
  const h = await harness(t);
  const plan = await h.prepare();
  await fs.appendFile(path.join(h.input, 'a.mp4'), 'Changed after preview');
  const result = await h.finish(plan);
  assert.deepEqual(result.items.map((item) => item.status), ['failed', 'success']);
  assert.match(result.items[0].reason, /changed since preview/i);
  assert.deepEqual(h.calls.map((call) => path.basename(call.file)), ['b.mp4']);
});

test('an input changed during encoding prevents publication and retains the validated completed output', async (t) => {
  const h = await harness(t, { names: ['a.mp4'], onEncode: ({ file }) => fs.appendFile(file, 'Changed during encode') });
  const result = await h.finish(await h.prepare());
  assert.equal(result.counts.failed, 1);
  assert.match(result.items[0].reason, /changed while/i);
  assert.equal(result.items[0].sourceIdentityDiagnostic.stage, 'after-encode');
  assert.ok(result.items[0].sourceIdentityDiagnostic.changedFields.includes('size'));
  assert.ok(result.items[0].sourceIdentityDiagnostic.changedFields.includes('sparseDigest'));
  assert.equal(result.items[0].outputDisposition.kind, 'retained-completed');
  assert.equal(result.items[0].cleanup.completed, true);
  assert.equal(await fs.readFile(result.items[0].cleanup.file, 'utf8'), 'Encoded output a.mp4');
  await assert.rejects(fs.stat(path.join(h.output, 'a_H265-CPU.mkv')), { code: 'ENOENT' });
});

test('ctime-only completion publishes with exact warning evidence while revoking future grants and protecting sources', async t => {
  const sourceId = createOutputId();
  const h = await harness(t, { sameFolder: true, names: ['a.mkv'], inspectResult: () => generatedInspection(sourceId),
    onEncode: async ({ file }) => {
      try { await fs.chmod(file, 0o444); }
      finally { await fs.chmod(file, 0o666); }
    } });
  const source = path.join(h.input, 'a.mkv');
  const beforeBytes = await fs.readFile(source);
  const first = await h.prepare();
  const ready = await h.service.reencodeOutputs({ planId: first.planId, fileIds: [first.items[0].id] });
  const expected = structuredClone(h.service.plan.entries.get(first.items[0].id).fingerprint);
  const result = await h.finish(ready);
  const item = result.items[0];
  assert.equal(item.status, 'success');
  assert.equal(item.outcome, 'saved-with-warning');
  assert.equal(item.reencodeAuthorized, false);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
  assert.match(item.reason, /Output saved/);
  assert.match(item.reason, /filesystem change time changed/);
  assert.match(item.reason, /cannot rule out changes outside/);
  assert.equal(item.warnings[0].code, 'SOURCE_CTIME_ONLY');
  assert.deepEqual(item.sourceIdentityDiagnostic.changedFields, ['ctimeNs']);
  assert.equal(item.sourceIdentityDiagnostic.stage, 'after-encode');
  assert.equal(item.sourceIdentityDiagnostic.checkpoint, 'after-encode');
  assert.deepEqual(item.sourceIdentityDiagnostic.expected, expected);
  assert.equal(item.sourceIdentityDiagnostic.actual.sparseDigest, expected.sparseDigest);
  assert.notEqual(item.sourceIdentityDiagnostic.actual.ctimeNs, expected.ctimeNs);
  const log = (await diagnosticRecord(h.service, 'JOB_DISPOSITION', item.id)).context;
  assert.deepEqual(log.sourceIdentityDiagnostic, item.sourceIdentityDiagnostic);
  assert.deepEqual(log.warnings, item.warnings);
  const sourceEvent = await diagnosticRecord(h.service, 'SOURCE_ASSESSED', item.id);
  assert.equal(sourceEvent.context.sourceAssessment.kind, 'ctime-only');
  const exported = await h.service.getDiagnosticExport({ eventIds: [sourceEvent.id] });
  const shared = exported.data.events[0].context.sourceAssessment;
  assert.equal(shared.kind, 'ctime-only'); assert.deepEqual(shared.diagnostic.changedFields, ['ctimeNs']);
  assert.equal(shared.diagnostic.expected.sparseDigest, shared.diagnostic.actual.sparseDigest);
  assert.notEqual(shared.diagnostic.expected.ctimeNs, shared.diagnostic.actual.ctimeNs);
  assert.equal(exported.json.includes(source), false);
  assert.equal(exported.json.includes(expected.sparseDigest), false);
  assert.ok(JSON.stringify(item.sourceIdentityDiagnostic).length < 4000);
  assert.deepEqual(await fs.readFile(source), beforeBytes);
  assert.deepEqual((await fs.readdir(h.input)).sort(), ['a.mkv', 'a_H265-CPU.mkv']);
});

test('unsampled change with restored mtime honestly saves with uncertainty under bounded completion policy', async t => {
  const fixedTime = 1_700_000_000;
  const h = await harness(t, { names: ['a.mkv'], onEncode: async ({ file }) => {
    const handle = await fs.open(file, 'r+');
    try { await handle.write(Buffer.from([99]), 0, 1, 500_000); }
    finally { await handle.close(); }
    await fs.utimes(file, fixedTime, fixedTime);
  } });
  const source = path.join(h.input, 'a.mkv');
  await fs.writeFile(source, Buffer.alloc(4 * 1024 * 1024, 37));
  await fs.utimes(source, fixedTime, fixedTime);
  const result = await h.finish(await h.prepare());
  assert.equal(result.items[0].status, 'success');
  assert.equal(result.items[0].sourceAssessment.kind, 'ctime-only');
  assert.equal(result.items[0].outcome, 'saved-with-warning');
  assert.match(result.items[0].reason, /cannot rule out changes outside the sampled regions/);
  const diagnostic = result.items[0].sourceIdentityDiagnostic;
  assert.deepEqual(diagnostic.changedFields, ['ctimeNs']);
  assert.equal(diagnostic.expected.sparseDigest, diagnostic.actual.sparseDigest);
  assert.equal(diagnostic.expected.mtimeNs, diagnostic.actual.mtimeNs);
  assert.equal((await fs.readFile(source))[500_000], 99);
  assert.deepEqual(await fs.readdir(h.output), ['a_H265-CPU.mkv']);
});

test('an output that appears after preview is skipped without encoding or changing its bytes', async (t) => {
  const h = await harness(t, { names: ['a.mp4'] });
  const plan = await h.prepare();
  const destination = path.join(h.output, 'a_H265-CPU.mkv');
  await fs.writeFile(destination, 'Existing protected bytes');
  const result = await h.finish(plan);
  assert.equal(result.counts.skipped, 1);
  assert.equal(h.calls.length, 0);
  assert.equal(await fs.readFile(destination, 'utf8'), 'Existing protected bytes');
});

test('an output publication race preserves the competitor and the validated completed stage', async (t) => {
  const h = await harness(t, { names: ['a.mp4'], onEncode: ({ output }) => fs.writeFile(path.join(output, 'a_H265-CPU.mkv'), 'Publication race winner') });
  const result = await h.finish(await h.prepare());
  assert.equal(result.counts.skipped, 1);
  assert.match(result.items[0].reason, /publication race/i);
  assert.equal(await fs.readFile(path.join(h.output, 'a_H265-CPU.mkv'), 'utf8'), 'Publication race winner');
  assert.equal(result.items[0].outputDisposition.kind, 'retained-completed');
  assert.equal(await fs.readFile(result.items[0].outputDisposition.file, 'utf8'), 'Encoded output a.mp4');
});

test('a missing source after valid completion is incomplete evidence, not a ctime warning or publication', async t => {
  const h = await harness(t, { names: ['a.mp4'], onEncode: async ({ file, input }) => {
    // Hold the original inode outside the selected input directory. Deleting it
    // before the synthetic stage exists can correctly hit PROTECTED_SOURCE via
    // inode reuse, rather than reach the completed-source ENOENT assessment.
    const held = await fs.mkdtemp(path.join(path.dirname(input), 'held-source-'));
    await fs.rename(file, path.join(held, 'original'));
  } });
  const result = await h.finish(await h.prepare());
  const item = result.items[0];
  assert.equal(item.status, 'failed');
  assert.equal(item.reasonCode, 'SOURCE_CHECK_INCOMPLETE');
  assert.equal(item.sourceAssessment.kind, 'incomplete');
  assert.equal(item.sourceIdentityDiagnostic.actual, null);
  assert.equal(item.sourceIdentityDiagnostic.readFailure, 'ENOENT');
  assert.equal(item.outputDisposition.kind, 'retained-completed');
  assert.equal(await fs.readFile(item.outputDisposition.file, 'utf8'), 'Encoded output a.mp4');
  assert.equal(item.warnings, undefined);
  await assert.rejects(fs.stat(path.join(h.output, 'a_H265-CPU.mkv')), { code: 'ENOENT' });
});

test('cancellation after valid output checks retains the completed result and stops queued jobs', async t => {
  let service;
  const h = await harness(t, { verify: () => { service.controller.abort(); return { valid: true, errors: [] }; } });
  service = h.service;
  const result = await h.finish(await h.prepare());
  assert.equal(result.phase, 'cancelled');
  assert.equal(result.items[0].status, 'cancelled');
  assert.equal(result.items[0].outputDisposition.kind, 'retained-completed');
  assert.equal(result.items[1].status, 'unprocessed');
  assert.equal(h.calls.length, 1);
  assert.equal(await fs.readFile(result.items[0].outputDisposition.file, 'utf8'), 'Encoded output a.mp4');
  await assert.rejects(fs.stat(path.join(h.output, 'a_H265-CPU.mkv')), { code: 'ENOENT' });
});

test('invalid output remains a validation failure even when source change is only ctime', async t => {
  const h = await harness(t, { names: ['a.mp4'], onEncode: async ({ file }) => {
    try { await fs.chmod(file, 0o444); } finally { await fs.chmod(file, 0o666); }
  }, verify: () => ({ valid: false, errors: ['Injected invalid media'] }) });
  const result = await h.finish(await h.prepare());
  assert.equal(result.items[0].status, 'failed');
  assert.equal(result.items[0].reasonCode, 'INVALID_OUTPUT');
  assert.equal(result.items[0].sourceAssessment, undefined);
  assert.equal(result.items[0].warnings, undefined);
  assert.deepEqual(await fs.readdir(h.output), []);
  assert.match(await fs.readFile(path.join(h.input, 'a.mp4'), 'utf8'), /Original input/);
});

test('ctime-only change before job start still expires preparation and never launches the encoder', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const plan = await h.prepare();
  const file = path.join(h.input, 'a.mp4');
  try { await fs.chmod(file, 0o444); } finally { await fs.chmod(file, 0o666); }
  const result = await h.finish(plan);
  assert.equal(result.items[0].status, 'failed');
  assert.deepEqual(result.items[0].sourceIdentityDiagnostic.changedFields, ['ctimeNs']);
  assert.equal(result.items[0].sourceIdentityDiagnostic.stage, 'before-encode');
  assert.equal(result.items[0].warnings, undefined);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await fs.readdir(h.output), []);
});

test('a disappeared output folder is a shared failure and stops the remaining queue', async (t) => {
  const h = await harness(t);
  const plan = await h.prepare();
  await fs.rename(h.output, path.join(h.root, 'temporarily-unavailable-output'));
  const result = await h.finish(plan);
  assert.equal(result.phase, 'failed');
  assert.deepEqual(result.counts, { success: 0, failed: 1, skipped: 0, cancelled: 0, unprocessed: 1 });
  assert.equal(h.calls.length, 0);
});


test('same-folder requires verified storage and refuses unsupported helper results', async t => {
  const h = await harness(t, { sameFolder: true, eligible: false });
  const plan = await h.prepare();
  assert.equal(plan.phase, 'failed'); assert.match(plan.error, /verified local fixed NTFS/);
  assert.equal(h.calls.length, 0);
});

test('all baseline paths stay forbidden after a colliding source disappears during preparation', async t => {
  let moved = false;
  const h = await harness(t, { sameFolder: true, names: ['a.mp4', 'a_H265-CPU.mkv'], onInspect: async ({ file, input }) => {
    if (!moved && path.basename(file) === 'a.mp4') {
      moved = true;
      await fs.rename(path.join(input, 'a_H265-CPU.mkv'), path.join(input, 'preserved-original.bin'));
    }
  } });
  const plan = await h.prepare();
  assert.equal(plan.items.find(i => i.name === 'a.mp4').status, 'unsupported');
  assert.match(plan.items.find(i => i.name === 'a.mp4').reason, /protected/);
  assert.equal(h.service.plan.reservedPaths.has(path.join(h.input, 'a_H265-CPU.mkv').toLowerCase()), true);
  assert.match(await fs.readFile(path.join(h.input, 'preserved-original.bin'), 'utf8'), /Original input/);
  assert.equal(h.calls.length, 0);
});

test('hardlinked aliases are excluded before probing and their filesystem identities stay reserved', async t => {
  const h = await harness(t, { sameFolder: true, names: ['a.mp4'] });
  await fs.link(path.join(h.input, 'a.mp4'), path.join(h.input, 'alias.mkv'));
  const plan = await h.prepare();
  assert.ok(plan.items.every(i => i.status === 'unsupported' && /Hard-linked/.test(i.reason)));
  assert.equal(h.inspections.length, 0); assert.equal(h.service.plan.reservedIdentities.size, 1);
});

test('reserved marker classification precedes a pre-existing destination skip', async t => {
  const h = await harness(t, { names: ['a.mp4'], inspectResult: () => ({ ...inspection(), probe: { ...inspection().probe,
    format: { tags: { FFMPEG_ENCODER_PROVENANCE: '99', FFMPEG_ENCODER_OUTPUT_ID: randomUUID() } } } }) });
  await fs.writeFile(path.join(h.output, 'a_H265-CPU.mkv'), 'unrelated protected winner');
  const plan = await h.prepare();
  assert.equal(plan.items[0].status, 'provenance-issue');
  await assert.rejects(h.service.treatAsOriginal({ planId: plan.planId, fileId: plan.items[0].id }), { code: 'INVALID_OVERRIDE' });
});

test('legacy override is explicit, expires with a new plan, and rejects a changed file', async t => {
  const h = await harness(t, { names: ['legacy_AV1-Nvidia-GPU.mkv'] });
  const first = await h.prepare(); assert.equal(first.items[0].status, 'ambiguous');
  const request = { planId: first.planId, fileId: first.items[0].id };
  const overridden = await h.service.treatAsOriginal(request);
  assert.equal(overridden.items[0].status, 'ready'); assert.equal(h.service.plan.overrides.size, 1);
  const second = await h.prepare(); assert.equal(second.items[0].status, 'ambiguous');
  await assert.rejects(h.service.treatAsOriginal(request), { code: 'STALE_PLAN' });
  await fs.appendFile(path.join(h.input, second.items[0].name), 'changed');
  const changed = await h.service.treatAsOriginal({ planId: second.planId, fileId: second.items[0].id });
  assert.equal(changed.phase, 'failed'); assert.match(changed.error, /changed/); assert.equal(h.calls.length, 0);
  const decision = await diagnosticRecord(h.service, 'SOURCE_PERMISSION_FINISHED', second.items[0].id);
  assert.equal(decision.planId, second.planId); assert.equal(decision.context.phase, 'failed');
  assert.equal(decision.context.code, 'INPUT_CHANGED'); assert.equal(decision.context.mode, 'treat-as-original');
});

test('a full record store stops before launching a job and leaves the other inputs available', async t => {
  const h = await harness(t);
  const plan = await h.prepare();
  const { ProvenanceJournal } = require('../src/provenance.cjs');
  h.service.provenanceJournal = new ProvenanceJournal({ directory: h.stateDir, maxRecords: 1 });
  const result = await h.finish(plan);
  assert.equal(result.phase, 'failed');
  assert.equal(result.items[0].reasonCode, 'PROVENANCE_CAPACITY');
  assert.equal(result.items[1].status, 'unprocessed');
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await fs.readdir(h.output), []);
});

test('required intent failure prevents encoder launch and any media publication', async t => {
  const h = await harness(t, { sameFolder: true, names: ['a.mp4'] });
  const plan = await h.prepare();
  h.service.provenanceJournal.recordIntent = async () => { throw failure('PROVENANCE_UNAVAILABLE', 'Intent disk failure'); };
  const result = await h.finish(plan);
  assert.equal(result.counts.failed, 1); assert.equal(h.calls.length, 0);
  assert.deepEqual(await fs.readdir(h.input), ['a.mp4']);
});

test('a mismatched output UUID never publishes even if the injected media validator accepts', async t => {
  const h = await harness(t, { names: ['a.mp4'], outputTags: tags => ({ ...tags, FFMPEG_ENCODER_OUTPUT_ID: randomUUID() }) });
  const result = await h.finish(await h.prepare());
  assert.equal(result.counts.failed, 1); assert.match(result.items[0].reason, /expected application marker/);
  assert.deepEqual(await fs.readdir(h.output), []);
});

test('final bookkeeping failure preserves completed output and durable intent', async t => {
  const h = await harness(t, { sameFolder: true, names: ['a.mp4'] });
  const plan = await h.prepare(); const outputId = [...h.service.plan.entries.values()][0].outputId;
  h.service.provenanceJournal.recordPublished = async () => { throw failure('PROVENANCE_UNAVAILABLE', 'Final index failure'); };
  const result = await h.finish(plan);
  assert.equal(result.counts.success, 1); assert.match(result.items[0].reason, /bookkeeping remains pending/);
  assert.match(await fs.readFile(path.join(h.input, 'a_H265-CPU.mkv'), 'utf8'), /Encoded output/);
  assert.equal((await fs.readdir(path.join(h.stateDir, 'provenance-v1'))).includes(outputId + '.intent.json'), true);
});

test('unbound cancelled output is retained with notice while restart and source protection remain safe', async t => {
  const started = deferred(); const closed = deferred();
  const h = await harness(t, { sameFolder: true, names: ['a.mp4'], onEncode: async ({ temporary }) => {
    await fs.writeFile(temporary, 'owned child incomplete bytes'); started.resolve(); await closed.promise;
  } });
  const plan = await h.prepare(); h.service.startBatch({ planId: plan.planId, fileIds: [plan.items[0].id] });
  await started.promise; const cancelling = h.service.cancelCurrent(); closed.resolve(); const result = await cancelling;
  assert.equal(result.phase, 'cancelled'); assert.equal(result.items[0].cleanup.retained, true);
  assert.equal(await fs.readFile(result.items[0].cleanup.file, 'utf8'), 'owned child incomplete bytes');
  assert.equal(h.service.busy, false);
  const next = await h.prepare(); assert.deepEqual(next.items.map(i => i.name), ['a.mp4']);
  assert.equal(next.items[0].status, 'ready'); assert.match(await fs.readFile(path.join(h.input, 'a.mp4'), 'utf8'), /Original input/);
});

test('generated sources require explicit per-plan subset intent and preserve separate legacy/original states', async t => {
  const generated = new Map(['generated-a.mkv', 'generated-b.mkv', 'generated-c.mkv'].map(name => [name, createOutputId()]));
  const h = await harness(t, { sameFolder: true, names: [...generated.keys(), 'normal.mkv', 'old_H265-CPU.mkv'],
    inspectResult: file => generated.has(path.basename(file)) ? generatedInspection(generated.get(path.basename(file))) : inspection() });
  const before = new Map(await Promise.all([...generated.keys()].map(async name => [name, await fs.readFile(path.join(h.input, name))])));
  const first = await h.prepare();
  const targets = first.items.filter(item => generated.has(item.name));
  assert.ok(targets.every(item => item.status === 'generated' && item.origin.kind === 'generated' && !item.reencodeAuthorized));
  assert.ok(targets.every(item => item.origin.previousGeneration === undefined));
  assert.equal(first.items.find(item => item.name === 'normal.mkv').origin.kind, 'original');
  assert.equal(first.items.find(item => item.name.startsWith('old_')).origin.kind, 'legacy');
  await assert.rejects(h.service.treatAsOriginal({ planId: first.planId, fileId: targets[0].id }), { code: 'INVALID_OVERRIDE' });
  const picked = targets.slice(0, 2).map(item => item.id);
  const authorized = await h.service.reencodeOutputs({ planId: first.planId, fileIds: picked });
  assert.ok(authorized.items.filter(item => picked.includes(item.id)).every(item => item.status === 'ready' && item.reencodeAuthorized && item.origin.kind === 'generated'));
  assert.equal(authorized.items.find(item => item.id === targets[2].id).status, 'generated');
  assert.equal(authorized.items.find(item => item.id === targets[2].id).reencodeAuthorized, false);
  const details = h.service.getEncodingDetails({ planId: first.planId, fileId: picked[0] });
  assert.equal(details.kind, 'resolved-argument-template');
  assert.equal(details.args.at(-1), details.outputPlaceholder);
  assert.equal(details.args[details.args.indexOf('-i') + 1], path.join(h.input, targets[0].name));
  h.service.startBatch({ planId: first.planId, fileIds: picked });
  await h.service.taskPromise;
  assert.equal(h.service.snapshot().counts.success, 2);
  const actual = h.service.getEncodingDetails({ planId: first.planId, fileId: picked[0] });
  assert.equal(actual.kind, 'actual-invocation');
  assert.deepEqual(actual.args, h.calls[0].args);
  assert.deepEqual(actual.args.slice(0, -1), details.args.slice(0, -1));
  assert.notEqual(actual.args.at(-1), details.outputPlaceholder);
  for (const [name, bytes] of before) assert.deepEqual(await fs.readFile(path.join(h.input, name)), bytes);
  const newPlan = await h.prepare();
  assert.ok(newPlan.items.filter(item => item.origin.kind === 'generated').every(item => item.status === 'generated' && !item.reencodeAuthorized));
  const generatedAgain = newPlan.items.find(item => item.name === targets[0].outputName);
  assert.equal(generatedAgain.origin.previousGeneration.preset, defaultSettings.preset);
  assert.equal(generatedAgain.origin.previousGeneration.quality, defaultSettings.quality);
  await assert.rejects(h.service.reencodeOutputs({ planId: first.planId, fileIds: picked }), { code: 'STALE_PLAN' });
  assert.equal(h.calls.length, 2);
});

test('mixed, duplicate and forged re-encode requests never grant a partial subset', async t => {
  const outputId = createOutputId();
  const h = await harness(t, { names: ['generated.mkv', 'normal.mkv'], inspectResult: file => path.basename(file).startsWith('generated') ? generatedInspection(outputId) : inspection() });
  const plan = await h.prepare();
  const generated = plan.items.find(item => item.status === 'generated');
  const normal = plan.items.find(item => item.status === 'ready');
  for (const fileIds of [[generated.id, normal.id], [generated.id, generated.id], [randomUUID()], [], [generated.id, randomUUID()]]) {
    await assert.rejects(h.service.reencodeOutputs({ planId: plan.planId, fileIds }));
    assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
    assert.equal(h.service.snapshot().items.find(item => item.id === generated.id).status, 'generated');
  }
  await assert.rejects(h.service.reencodeOutputs({ planId: plan.planId, fileIds: [generated.id], allowAll: true }), { code: 'INVALID_REQUEST' });
  assert.throws(() => h.service.getEncodingDetails({ planId: plan.planId, fileId: generated.id }), { code: 'UNPREPARED_FILE' });
  assert.throws(() => h.service.getEncodingDetails({ planId: plan.planId, fileId: normal.id, args: [] }), { code: 'INVALID_REQUEST' });
  assert.equal(h.calls.length, 0);
});

test('replaced generated input invalidates whole requested authorization subset before inspection or execution', async t => {
  const outputId = createOutputId();
  const h = await harness(t, { names: ['a.mkv', 'b.mkv'], inspectResult: () => generatedInspection(outputId) });
  const plan = await h.prepare();
  await fs.appendFile(path.join(h.input, 'b.mkv'), ' changed');
  const changed = await h.service.reencodeOutputs({ planId: plan.planId, fileIds: plan.items.map(item => item.id) });
  assert.equal(changed.phase, 'failed');
  assert.equal(changed.planId, null);
  assert.ok(changed.items.every(item => !item.reencodeAuthorized));
  assert.match(changed.error, /changed/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.service.plan, null);
  const decision = await diagnosticRecord(h.service, 'SOURCE_PERMISSION_FINISHED');
  assert.equal(decision.planId, plan.planId); assert.equal(decision.context.phase, 'failed');
  assert.equal(decision.context.code, 'INPUT_CHANGED'); assert.equal(decision.context.count, 2);
});

test('generated input changed after authorization cannot encode or retain visible temporary authorization', async t => {
  const outputId = createOutputId();
  const h = await harness(t, { names: ['a.mkv'], inspectResult: () => generatedInspection(outputId) });
  const first = await h.prepare();
  const ready = await h.service.reencodeOutputs({ planId: first.planId, fileIds: [first.items[0].id] });
  await fs.appendFile(path.join(h.input, 'a.mkv'), ' changed');
  const result = await h.finish(ready);
  assert.equal(result.counts.failed, 1);
  assert.equal(result.items[0].reencodeAuthorized, false);
  assert.match(result.items[0].reason, /changed/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0);
});

for (const change of ['empty', 'deleted']) test(`generated source ${change} invalidates authority even when identity reading throws`, async t => {
  const h = await harness(t, { names: ['a.mkv'], inspectResult: () => generatedInspection(createOutputId()) });
  // Use one stable provenance ID throughout preparation and final inspection.
  const stableId = createOutputId(); h.service.inspect = async () => generatedInspection(stableId);
  const first = await h.prepare();
  const ready = await h.service.reencodeOutputs({ planId: first.planId, fileIds: [first.items[0].id] });
  const file = path.join(h.input, 'a.mkv');
  if (change === 'empty') await fs.truncate(file, 0); else await fs.unlink(file);
  const result = await h.finish(ready);
  assert.equal(result.counts.failed, 1); assert.equal(result.items[0].reencodeAuthorized, false);
  assert.equal(result.items[0].sourceIdentityDiagnostic.stage, 'before-encode');
  assert.equal(result.items[0].sourceIdentityDiagnostic.readFailure, change === 'empty' ? 'EMPTY_INPUT' : 'ENOENT');
  assert.equal(result.items[0].sourceIdentityDiagnostic.actual, null);
  assert.equal(h.service.plan.reencodeAuthorizations.size, 0); assert.equal(h.calls.length, 0);
});

test('a generated re-encode remains skipped when its protected destination already exists', async t => {
  const outputId = createOutputId();
  const h = await harness(t, { sameFolder: true, names: ['a.mkv', 'a_H265-CPU.mkv'], inspectResult: () => generatedInspection(outputId) });
  const plan = await h.prepare();
  const item = plan.items.find(entry => entry.name === 'a.mkv');
  const before = await fs.readFile(path.join(h.input, item.outputName));
  const result = await h.service.reencodeOutputs({ planId: plan.planId, fileIds: [item.id] });
  const blocked = result.items.find(entry => entry.id === item.id);
  assert.equal(blocked.status, 'skipped');
  assert.equal(blocked.origin.kind, 'generated');
  assert.match(blocked.reason, /protected/);
  assert.deepEqual(await fs.readFile(path.join(h.input, item.outputName)), before);
  assert.equal(h.calls.length, 0);
});

test('resolved recipe details follow production settings and reject renderer argument injection', async t => {
  const h = await harness(t, { names: ['a.mkv'] });
  const first = await h.prepare();
  const one = h.service.getEncodingDetails({ planId: first.planId, fileId: first.items[0].id });
  assert.equal(one.args[one.args.indexOf('-crf:v:0') + 1], '25');
  assert.equal(one.args[one.args.indexOf('-preset:v:0') + 1], 'slow');
  assert.equal(one.operation.compatibilityPath, true);
  assert.equal(one.operation.contract.range.kind, 'full');
  assert.equal(one.operation.expectedOutput.decodedEvidenceRequired, false);
  assert.equal(one.args.at(-1), one.outputPlaceholder);
  const entry = h.service.plan.entries.get(first.items[0].id);
  assert.equal(entry.operationPlan.args.at(-1), entry.destination);
  assert.deepEqual(one.args.slice(0, -1), entry.operationPlan.args.slice(0, -1));
  one.operation.contract.range.kind = 'forged';
  assert.equal(h.service.getEncodingDetails({ planId: first.planId, fileId: first.items[0].id }).operation.contract.range.kind, 'full');
  h.request.settings = { profileId: 'h265-nvidia', preset: 'p7', quality: 30 };
  const second = await h.prepare();
  const two = h.service.getEncodingDetails({ planId: second.planId, fileId: second.items[0].id });
  assert.equal(two.args[two.args.indexOf('-cq:v:0') + 1], '30');
  assert.equal(two.args[two.args.indexOf('-preset:v:0') + 1], 'p7');
  assert.equal(two.args[two.args.indexOf('-c:v:0') + 1], 'hevc_nvenc');
  assert.throws(() => h.service.getEncodingDetails({ planId: first.planId, fileId: first.items[0].id }), { code: 'STALE_PLAN' });
  assert.throws(() => h.service.getRecipe({ ...h.request.settings, args: ['-y'] }), { code: 'INVALID_SETTINGS' });
  const pristine = [...two.args]; two.args[0] = '-y';
  assert.deepEqual(h.service.getEncodingDetails({ planId: second.planId, fileId: second.items[0].id }).args, pristine);
  const recipe = h.service.getRecipe(h.request.settings);
  assert.equal(recipe.qualityMode, 'CQ');
  await h.finish(second);
  assert.deepEqual(h.calls[0].args.slice(0, -1), pristine.slice(0, -1));
});

test('missing or corrupted output description is rejected before publication despite a valid identity marker', async t => {
  const h = await harness(t, { names: ['a.mkv'], outputTags: tags => ({ ...tags, FFMPEG_ENCODER_GENERATION: '{}' }) });
  const result = await h.finish(await h.prepare());
  assert.equal(result.counts.failed, 1);
  assert.match(result.items[0].reason, /generation description/);
  assert.deepEqual(await fs.readdir(h.output), []);
});

const archiveSettings = { profileId: ARCHIVE_RECIPE.profileId, preset: ARCHIVE_RECIPE.preset,
  quality: ARCHIVE_RECIPE.quality, recipeId: ARCHIVE_RECIPE.id };

for (const [label, recipes] of [
  ['missing capability result', undefined],
  ['unavailable recipe', [{ id: ARCHIVE_RECIPE.id, available: false, supportedBitDepths: [] }]],
  ['unrelated recipe ID', [{ id: 'unknown-future', available: true, supportedBitDepths: [8, 10] }]],
]) test(`preparation rejects ${label} before inspection even when ordinary HEVC is available`, async t => {
  let inspected = 0;
  const h = await harness(t, { names: ['source.mkv'], onInspect: () => { inspected++; } });
  await h.service.getCapabilities();
  h.service.capabilityResult.recipes = recipes;
  h.request.settings = { ...archiveSettings };
  await h.service.saveSettings(h.request.settings);
  await assert.rejects(h.prepare(), { code: 'UNAVAILABLE_RECIPE' });
  assert.equal(h.service.plan, null);
  assert.equal(inspected, 0);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await fs.readdir(h.output), []);
  assert.equal((await h.service.getPreferences()).settingsByProfile['h265-nvidia'].recipeId, ARCHIVE_RECIPE.id);
});

test('an NVIDIA identity change stops the batch before creating a stage or launching a job', async t => {
  const h = await harness(t);
  await h.service.getCapabilities();
  h.service.capabilityResult.recipes = [{ id: ARCHIVE_RECIPE.id, available: true, supportedBitDepths: [8] }];
  h.request.settings = { ...archiveSettings };
  const plan = await h.prepare();
  assert.equal(plan.items.filter(x => x.status === 'ready').length, 2);
  h.service.requireArchiveDevice = async signal => {
    assert.equal(signal.aborted, false);
    throw Object.assign(new Error('GPU changed'), { code: 'ARCHIVE_DEVICE_CHANGED' });
  };
  const result = await h.finish(plan);
  assert.equal(result.phase, 'failed');
  assert.equal(result.items[0].reasonCode, 'ARCHIVE_DEVICE_CHANGED');
  assert.equal(result.items[1].status, 'unprocessed');
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await fs.readdir(h.output), []);
});

test('a recipe capability cannot bypass an unavailable base encoder profile', async t => {
  const h = await harness(t, { names: ['source.mkv'] });
  await h.service.getCapabilities();
  h.service.capabilityResult.profiles.find(profile => profile.id === 'h265-nvidia').available = false;
  h.service.capabilityResult.recipes = [{ id: ARCHIVE_RECIPE.id, available: true, supportedBitDepths: [8, 10] }];
  h.request.settings = { ...archiveSettings };
  await assert.rejects(h.prepare(), { code: 'UNAVAILABLE_PROFILE' });
  assert.equal(h.service.plan, null);
  assert.equal(h.calls.length, 0);
});

for (const supportedDepth of [8, 10]) test(`recipe preparation admits only the explicitly supported ${supportedDepth}-bit inputs`, async t => {
  const h = await harness(t, { names: ['eight.mkv', 'ten.mkv'], inspectResult: file => {
    const value = inspection();
    if (path.basename(file) === 'ten.mkv') { value.probe.streams[0].pix_fmt = 'yuv420p10le'; value.summary.bitDepth = 10; }
    return value;
  } });
  await h.service.getCapabilities();
  h.service.capabilityResult.recipes = [{ id: ARCHIVE_RECIPE.id, available: true, supportedBitDepths: [supportedDepth] }];
  h.request.settings = { ...archiveSettings };
  const plan = await h.prepare();
  const accepted = plan.items.find(item => item.name === (supportedDepth === 8 ? 'eight.mkv' : 'ten.mkv'));
  const rejected = plan.items.find(item => item.id !== accepted.id);
  assert.equal(accepted.status, 'ready');
  assert.equal(rejected.status, 'unsupported');
  assert.match(rejected.reason, /recipe has not passed a real encode\/decode check for this input bit depth/);
  assert.equal(h.service.plan.entries.has(rejected.id), false);
  assert.throws(() => h.service.getEncodingDetails({ planId: plan.planId, fileId: rejected.id }), { code: 'UNPREPARED_FILE' });
  assert.throws(() => h.service.startBatch({ planId: plan.planId, fileIds: [rejected.id] }), { code: 'INVALID_SELECTION' });
  const details = h.service.getEncodingDetails({ planId: plan.planId, fileId: accepted.id });
  assert.equal(details.args[details.args.indexOf('-tune:v:0') + 1], 'uhq');
  assert.equal(details.args[details.args.indexOf('-pix_fmt:v:0') + 1], supportedDepth === 8 ? '+yuv420p' : 'p010le');
  const result = await h.finish(plan);
  assert.equal(result.counts.success, 1);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.calls[0].args.slice(0, -1), details.args.slice(0, -1));
  const description = h.service.plan.entries.get(accepted.id).generationDescription;
  assert.equal(description.recipeId, ARCHIVE_RECIPE.id);
  assert.equal(description.bitDepth, supportedDepth);
});

test('a remembered recipe survives restart but cannot gain availability or silently fall back', async t => {
  const h = await harness(t, { names: ['source.mkv'] });
  await h.service.saveSettings(archiveSettings);
  const restarted = new EncoderService({ ffmpeg: 'injected-ffmpeg', ffprobe: 'injected-ffprobe', stateDir: h.stateDir,
    capabilities: async () => ({ profiles: PROFILES.map(profile => ({ ...profile, available: true, supportedBitDepths: [8, 10] })),
      recipes: [{ id: ARCHIVE_RECIPE.id, available: false, supportedBitDepths: [], reason: 'Injected unsupported device.' }] }) });
  const remembered = await restarted.getPreferences();
  assert.equal(remembered.profileId, 'h265-nvidia');
  assert.equal(remembered.settingsByProfile['h265-nvidia'].recipeId, ARCHIVE_RECIPE.id);
  assert.notEqual(remembered.inputFolder.id, h.request.inputFolderId);
  assert.notEqual(remembered.outputFolder.id, h.request.outputFolderId);
  await assert.rejects(restarted.prepareBatch({ inputFolderId: remembered.inputFolder.id, outputFolderId: remembered.outputFolder.id,
    settings: { profileId: remembered.profileId, ...remembered.settingsByProfile[remembered.profileId] } }), { code: 'UNAVAILABLE_RECIPE' });
  assert.equal(restarted.plan, null);
  const after = await restarted.getPreferences();
  assert.deepEqual(after.settingsByProfile['h265-nvidia'], remembered.settingsByProfile['h265-nvidia']);
  assert.deepEqual(await fs.readdir(h.output), []);
});

for (const change of ['replace-file', 'delete-file', 'replace-directory']) {
  test(`post-validation ${change} never leaves a stale validated-staged disposition`, async t => {
    const h = await harness(t, { names: ['a.mp4'] });
    const assess = h.service.assessCompletedSource.bind(h.service);
    let priorValidated, temporary;
    h.service.assessCompletedSource = async (...args) => {
      const assessment = await assess(...args);
      temporary = h.calls.at(-1).temporary;
      if (change === 'delete-file') await fs.unlink(temporary);
      else if (change === 'replace-file') {
        priorValidated = path.join(path.dirname(temporary), 'previously-validated.mkv');
        await fs.rename(temporary, priorValidated);
        await fs.writeFile(temporary, 'Unvalidated replacement');
      } else {
        const moved = path.dirname(temporary) + '-moved';
        await fs.rename(path.dirname(temporary), moved);
        priorValidated = path.join(moved, path.basename(temporary));
        await fs.mkdir(path.dirname(temporary));
        await fs.writeFile(temporary, 'Unvalidated replacement');
      }
      return assessment;
    };
    const result = await h.finish(await h.prepare());
    const item = result.items[0];
    assert.equal(item.status, 'failed');
    assert.equal(item.reasonCode, 'STAGE_CHANGED');
    assert.equal(item.outputDisposition.kind, change === 'delete-file' ? 'stage-unavailable' : 'retained-unverified');
    assert.equal(item.outputDisposition.published, false);
    assert.equal(item.outputDisposition.validationCurrent, false);
    await assert.rejects(fs.stat(path.join(h.output, 'a_H265-CPU.mkv')), { code: 'ENOENT' });
    assert.equal(await fs.readFile(path.join(h.input, 'a.mp4'), 'utf8'), 'Original input a.mp4');
    if (priorValidated) {
      assert.equal(await fs.readFile(priorValidated, 'utf8'), 'Encoded output a.mp4');
      assert.equal(await fs.readFile(temporary, 'utf8'), 'Unvalidated replacement');
    } else await assert.rejects(fs.stat(path.dirname(temporary)), { code: 'ENOENT' });
  });
}

test('uncertain publication remains distinct from retained staging and never claims validated destination bytes', async t => {
  const h = await harness(t, { names: ['a.mp4'], sameFolder: true });
  const destination = path.join(h.output, 'a_H265-CPU.mkv');
  const link = fs.link;
  let priorValidated;
  t.mock.method(fs, 'link', async (source, target) => {
    if (source === h.calls.at(-1)?.temporary && target === destination) {
      priorValidated = path.join(path.dirname(source), 'previously-validated.mkv');
      await fs.rename(source, priorValidated);
      await fs.writeFile(source, 'Unvalidated publication replacement');
    }
    return link(source, target);
  });
  const result = await h.finish(await h.prepare());
  const item = result.items[0];
  assert.equal(item.status, 'failed');
  assert.equal(item.reasonCode, 'PUBLICATION_UNCERTAIN');
  assert.equal(item.outputDisposition.kind, 'publication-uncertain');
  assert.equal(item.outputDisposition.published, null);
  assert.equal(item.outputDisposition.file, destination);
  assert.equal(item.outputDisposition.validationCurrent, false);
  assert.equal(item.outputDisposition.stage.kind, 'retained-unverified');
  assert.equal(await fs.readFile(destination, 'utf8'), 'Unvalidated publication replacement');
  assert.equal(await fs.readFile(priorValidated, 'utf8'), 'Encoded output a.mp4');
  assert.equal(await fs.readFile(path.join(h.input, 'a.mp4'), 'utf8'), 'Original input a.mp4');
});

test('successful publication is never demoted when unrelated staging contents prevent directory cleanup', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const recordPublished = h.service.provenanceJournal.recordPublished.bind(h.service.provenanceJournal);
  let retainedFile;
  h.service.provenanceJournal.recordPublished = async (...args) => {
    const recorded = await recordPublished(...args);
    retainedFile = path.join(path.dirname(h.calls.at(-1).temporary), 'keep-unrelated.txt');
    await fs.writeFile(retainedFile, 'Do not remove unrelated staging contents');
    return recorded;
  };
  const result = await h.finish(await h.prepare());
  const item = result.items[0];
  assert.equal(item.status, 'success');
  assert.equal(item.outputDisposition.kind, 'published');
  assert.equal(item.outputDisposition.published, true);
  assert.equal(item.cleanup.retained, true);
  assert.equal(await fs.readFile(item.outputDisposition.file, 'utf8'), 'Encoded output a.mp4');
  assert.equal(await fs.readFile(retainedFile, 'utf8'), 'Do not remove unrelated staging contents');
});

test('incomplete cleanup after failed publication cannot retain a current-validation claim', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const assess = h.service.assessCompletedSource.bind(h.service);
  let temporary, cleanupStatFailed = false;
  const lstat = fs.lstat;
  h.service.assessCompletedSource = async (...args) => {
    const assessment = await assess(...args);
    temporary = h.calls.at(-1).temporary;
    await fs.unlink(temporary);
    t.mock.method(fs, 'lstat', async (file, options) => {
      // Publication inspects the missing file first; cleanup then cannot inspect
      // its owned directory. Both are real main-owned paths, no media process.
      if (cleanupStatFailed && file === path.dirname(temporary)) throw failure('EIO', 'Injected cleanup stat failure');
      if (file === temporary) cleanupStatFailed = true;
      return lstat(file, options);
    });
    return assessment;
  };
  const result = await h.finish(await h.prepare());
  assert.equal(result.items[0].status, 'failed');
  assert.equal(result.items[0].outputDisposition.kind, 'stage-unverified');
  assert.equal(result.items[0].outputDisposition.validationCurrent, false);
  assert.equal(result.phase, 'failed');
  assert.match(result.error, /Could not clean owned temporary output/);
});

test('repreparation terminal receipt is durable and keeps admission closed while the write is pending', async t => {
  const h = await harness(t, { names: ['a.mp4'] }), first = await h.prepare();
  const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    if (event.reason === 'DRAFT_REPREPARATION_FINISHED') { entering.resolve(event); await gate.promise; }
    return original(event);
  };
  const editing = h.service.updateFileOperations({ planId: first.planId, draftId: first.operationDraft.id,
    revision: first.operationDraft.revision, fileIds: [first.items[0].id], overrides: { resolution: 'source' } });
  const pending = await entering.promise;
  assert.equal(h.service.busy, true);
  assert.throws(() => h.service.startBatch({ planId: h.service.plan.id, fileIds: [first.items[0].id] }), { code: 'BUSY' });
  await assert.rejects(h.prepare(), { code: 'BUSY' });
  gate.resolve(); const ready = await editing; assert.equal(ready.phase, 'ready');
  const { DiagnosticJournal } = require('../src/diagnostics.cjs');
  const reopened = new DiagnosticJournal({ directory: h.stateDir });
  const page = await reopened.list({ limit: 200 });
  const summaries = page.events.filter(event => event.reason === 'DRAFT_REPREPARATION_FINISHED');
  assert.equal(summaries.length, 1);
  const { event } = await reopened.read(summaries[0].id);
  assert.equal(event.planId, ready.planId); assert.equal(event.batchId, pending.batchId);
  assert.equal(event.context.phase, 'ready'); assert.equal(event.context.counts.failed, 0);
  assert.equal(h.calls.length, 0);
});

test('cancel during final reprepare receipt cannot return reusable prepared authority', async t => {
  const h = await harness(t, { names: ['a.mp4'] }), first = await h.prepare();
  const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    if (event.reason === 'DRAFT_REPREPARATION_FINISHED') { entering.resolve(); await gate.promise; }
    return original(event);
  };
  const editing = h.service.updateFileOperations({ planId: first.planId, draftId: first.operationDraft.id,
    revision: first.operationDraft.revision, fileIds: [first.items[0].id], overrides: { resolution: 'source' } });
  await entering.promise; const cancelling = h.service.cancelCurrent();
  gate.resolve(); const result = await editing; await cancelling;
  assert.equal(result.phase, 'cancelled'); assert.equal(result.planId, null); assert.equal(h.service.plan, null);
  assert.ok(result.items.every(item => !item.reencodeAuthorized && item.status === 'cancelled'));
  const revoked = await diagnosticRecord(h.service, 'PREPARED_AUTHORITY_REVOKED');
  const finished = await diagnosticRecord(h.service, 'DRAFT_REPREPARATION_FINISHED');
  assert.equal(revoked.planId, finished.planId); assert.equal(revoked.batchId, finished.batchId);
  assert.equal(revoked.context.phase, 'cancelled'); assert.ok(revoked.sequence > finished.sequence);
  assert.equal(h.calls.length, 0);
});

test('invocation and disposition retain per-file requested/resolved decisions and abnormal child signals', async t => {
  const good = await harness(t, { names: ['a.mp4'] }), plan = await good.prepare(); await good.finish(plan);
  for (const reason of ['ENCODE_STARTED', 'JOB_DISPOSITION']) {
    const event = await diagnosticRecord(good.service, reason, plan.items[0].id);
    assert.equal(event.context.operation.requested.operation, 'encode');
    assert.equal(event.context.operation.requested.resolution, 'source');
    assert.equal(event.context.operation.resolved.range.kind, 'full');
    const exported = await good.service.getDiagnosticExport({ eventIds: [event.id] });
    assert.equal(exported.data.events[0].context.operation.requested.audioPolicy, 'copy');
    assert.equal(exported.data.events[0].context.operation.resolved.range.kind, 'full');
    assert.equal(exported.json.includes(good.input), false);
  }
  const privateName = 'private-roster-fixture.mp4';
  const privateMessage = 'Synthetic owned close message for local review';
  const privateStderr = 'SYNTHETIC_DIAGNOSTIC_MARKER=owned-inert-fixture';
  const bad = await harness(t, { names: [privateName], onEncode: async () => {
    throw Object.assign(failure('TOOL_FAILED', privateMessage), { exitCode: null, exitSignal: 'SIGTERM',
      stderr: privateStderr, stderrCapture: { totalBytes: Buffer.byteLength(privateStderr) + 1, truncated: true } });
  } });
  const failurePlan = await bad.prepare(); const result = await bad.finish(failurePlan);
  const failedId = failurePlan.items[0].id;
  assert.equal(result.items[0].status, 'failed');
  const start = await diagnosticRecord(bad.service, 'ENCODE_STARTED', failedId);
  const event = await diagnosticRecord(bad.service, 'JOB_FAILED', failedId);
  const disposition = await diagnosticRecord(bad.service, 'JOB_DISPOSITION', failedId);
  assert.equal(event.context.signal, 'SIGTERM'); assert.equal(event.context.exitCode, null);
  assert.equal(event.message, privateMessage);
  assert.equal(event.stderr.text, privateStderr);
  assert.ok(JSON.stringify(start).includes(privateName));
  const ids = [start.id, event.id, disposition.id];
  const preview = await bad.service.getDiagnosticExport({ eventIds: ids });
  assert.deepEqual(preview.data.events.map(row => row.id), ids);
  assert.equal(preview.data.coverage.selectedCaptureComplete, false);
  const [redactedStart, redactedFailure, redactedDisposition] = preview.data.events;
  for (const [field, kind] of [['batchId', 'BATCH'], ['planId', 'PLAN'], ['fileId', 'FILE']]) {
    assert.match(redactedFailure[field], new RegExp('^\\[' + kind + '_\\d+\\]$'));
    assert.equal(redactedStart[field], redactedFailure[field]);
    assert.equal(redactedFailure[field], redactedDisposition[field]);
  }
  assert.equal(redactedStart.invocationId, redactedFailure.invocationId);
  assert.match(redactedFailure.invocationId, /^\[INVOCATION_\d+\]$/);
  assert.equal(redactedFailure.context.code, 'TOOL_FAILED');
  assert.equal(redactedFailure.context.signal, 'SIGTERM');
  assert.equal(redactedFailure.context.exitCode, null);
  assert.equal(redactedFailure.capture.stderrTruncated, true);
  assert.equal(redactedFailure.capture.stderrUpstreamUnknown, false);
  assert.equal(redactedFailure.stderr.omitted, true);
  for (const marker of [privateName, privateMessage, privateStderr, failedId]) assert.equal(preview.json.includes(marker), false);
  const missing = await bad.service.getDiagnosticExport({ eventIds: [event.id, randomUUID()] });
  assert.equal(missing.data, null);
  assert.equal(missing.json, null);
  assert.deepEqual(await fs.readdir(bad.output), []);
});

test('shared reprepare inspection failure stays failed when peer cancellation drains the operation', async t => {
  let failInspection = false;
  const h = await harness(t, { names: ['a.mp4'], eligible: false, onInspect: async () => {
    if (failInspection) throw failure('SPAWN_FAILED', 'Owned injected inspection launch failure');
  } });
  const first = await h.prepare(); failInspection = true;
  const result = await h.service.updateFileOperations({ planId: first.planId, draftId: first.operationDraft.id,
    revision: first.operationDraft.revision, fileIds: [first.items[0].id], overrides: { resolution: 'source' } });
  assert.equal(result.phase, 'failed'); assert.equal(result.planId, null); assert.equal(h.service.busy, false);
  const terminal = await diagnosticRecord(h.service, 'DRAFT_REPREPARATION_FINISHED');
  assert.equal(terminal.context.phase, 'failed');
  const revoked = await diagnosticRecord(h.service, 'PREPARED_AUTHORITY_REVOKED');
  assert.equal(revoked.context.phase, 'failed'); assert.notEqual(revoked.stage, 'cancellation');
  assert.equal(h.calls.length, 0);
});

for (const mode of ['initial preparation', 'draft repreparation']) {
  test(`real FILE_INSPECTED await retains ${mode} ownership through cancellation and rejects late inspection progress`, async t => {
    const callbacks = [], freshEntered = deferred(), freshRelease = deferred();
    let holdFresh = false;
    const h = await harness(t, { names: ['a.mp4'], eligible: false, onInspect: async ({ options }) => {
      callbacks.push(options.onStage);
      if (holdFresh) { freshEntered.resolve(); await freshRelease.promise; }
    } });
    const first = mode === 'draft repreparation' ? await h.prepare() : null;
    const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
    let holdReceipt = true;
    h.service.recordIncident = async event => {
      if (holdReceipt && event.reason === 'FILE_INSPECTED') { entering.resolve(event); await gate.promise; }
      return original(event);
    };
    const operation = first ? h.service.updateFileOperations({ planId: first.planId,
      draftId: first.operationDraft.id, revision: first.operationDraft.revision,
      fileIds: [first.items[0].id], overrides: { resolution: 'source' } }) : h.prepare();
    let cancellation, fresh;
    try {
      const event = await entering.promise;
      const staleId = h.service.plan.id, oldCallback = callbacks.at(-1);
      assert.equal(typeof oldCallback, 'function'); assert.equal(h.service.busy, true);
      assert.throws(() => h.service.startBatch({ planId: staleId, fileIds: [event.fileId] }), { code: 'BUSY' });
      await assert.rejects(h.prepare(), { code: 'BUSY' });
      let preparedSettled = false, cancelledSettled = false;
      operation.then(() => { preparedSettled = true; }, () => { preparedSettled = true; });
      cancellation = h.service.cancelCurrent();
      cancellation.then(() => { cancelledSettled = true; }, () => { cancelledSettled = true; });
      await tick();
      assert.equal(preparedSettled, false); assert.equal(cancelledSettled, false);
      assert.equal(h.service.busy, true); await assert.rejects(h.prepare(), { code: 'BUSY' });
      gate.resolve(); const result = await operation; await cancellation;
      assert.equal(result.phase, 'cancelled'); assert.equal(result.planId, null);
      assert.equal(h.service.plan, null); assert.equal(h.service.busy, false);
      assert.ok(result.items.every(item => item.status === 'cancelled'));
      assert.throws(() => h.service.startBatch({ planId: staleId, fileIds: [event.fileId] }));
      assert.equal(h.calls.length, 0);
      let updates = 0; const countUpdate = () => { updates++; };
      h.service.on('update', countUpdate);
      // Elapsed time is derived on every snapshot, not mutable callback state.
      const stableSnapshot = () => { const { elapsedSeconds, ...state } = h.service.snapshot(); return state; };
      const cancelled = stableSnapshot();
      oldCallback({ stage: 'stale-after-cancel', window: { index: 999 } });
      assert.deepEqual(stableSnapshot(), cancelled); assert.equal(updates, 0);
      holdReceipt = false; holdFresh = true; fresh = h.prepare(); await freshEntered.promise;
      const current = stableSnapshot(), beforeUpdates = updates;
      assert.equal(current.phase, 'preparing'); assert.notEqual(current.batchId, cancelled.batchId);
      oldCallback({ stage: 'stale-during-new-prepare', window: { index: 999 } });
      assert.deepEqual(stableSnapshot(), current); assert.equal(updates, beforeUpdates);
      freshRelease.resolve(); const ready = await fresh;
      assert.equal(ready.phase, 'ready'); assert.notEqual(ready.planId, staleId);
      assert.equal(h.calls.length, 0); h.service.off('update', countUpdate);
    } finally {
      // Release and drain owned async work before harness removes its fixture tree.
      holdReceipt = false; gate.resolve(); freshRelease.resolve();
      await Promise.allSettled([operation, cancellation, fresh].filter(Boolean));
      await h.service.cancelCurrent(); await h.service.closeOperationResources();
      await h.service.closeDiagnostics('completed');
    }
  });
}


test('initial PREPARATION_FINISHED await must retain busy admission until its real receipt settles', async t => {
  const h = await harness(t, { names: ['a.mp4'] });
  const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    if (event.reason === 'PREPARATION_FINISHED') { entering.resolve(event); await gate.promise; }
    return original(event);
  };
  const preparing = h.prepare();
  try {
    const event = await entering.promise;
    t.diagnostic(JSON.stringify({ boundary: event.reason, busy: h.service.busy,
      phase: h.service.snapshot().phase, planPresent: !!h.service.plan }));
    assert.equal(h.service.busy, true, 'Initial final receipt must retain preparation admission');
    assert.throws(() => h.service.startBatch({ planId: h.service.plan.id,
      fileIds: [h.service.snapshot().items[0].id] }), { code: 'BUSY' });
    await assert.rejects(h.prepare(), { code: 'BUSY' });
    const held = h.service.snapshot();
    assert.throws(() => h.service.updateFileOperations({ planId: held.planId,
      draftId: held.operationDraft.id, revision: held.operationDraft.revision,
      fileIds: [held.items[0].id], overrides: { resolution: 'source' } }), { code: 'BUSY' });
    let drained = false; const cancelling = h.service.cancelCurrent().then(() => { drained = true; });
    await tick(); assert.equal(drained, false);
    gate.resolve(); const result = await preparing; await cancelling;
    assert.equal(result.phase, 'cancelled'); assert.equal(result.planId, null);
    assert.equal(result.operationDraft, null);
    assert.ok(result.items.every(item => item.status === 'cancelled' && !item.reencodeAuthorized));
    const finished = await diagnosticRecord(h.service, 'PREPARATION_FINISHED');
    const revoked = await diagnosticRecord(h.service, 'PREPARED_AUTHORITY_REVOKED');
    assert.equal(finished.planId, held.planId); assert.equal(finished.batchId, held.batchId);
    assert.equal(revoked.planId, finished.planId); assert.equal(revoked.batchId, finished.batchId);
    assert.ok(revoked.sequence > finished.sequence);
    assert.equal(finished.context.phase, 'ready'); assert.equal(finished.context.items[0].status, 'ready');
    assert.equal(revoked.context.phase, 'cancelled');
    assert.equal(h.calls.length, 0);
  } finally {
    gate.resolve(); await Promise.allSettled([preparing]);
    await h.service.cancelCurrent(); await h.service.closeOperationResources();
    await h.service.closeDiagnostics('completed');
  }
});


test('initial failed final receipt preserves failure precedence and correlation across late cancellation', async t => {
  const h = await harness(t, { names: ['a.mp4'], onInspect: async () => {
    throw failure('SPAWN_FAILED', 'Owned initial inspection infrastructure failure');
  } });
  const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    if (event.reason === 'PREPARATION_FINISHED') { entering.resolve(event); await gate.promise; }
    return original(event);
  };
  const preparing = h.prepare(); let cancelling;
  try {
    const pending = await entering.promise;
    assert.equal(pending.context.phase, 'failed'); assert.equal(h.service.busy, true);
    cancelling = h.service.cancelCurrent(); gate.resolve();
    const result = await preparing; await cancelling;
    assert.equal(result.phase, 'failed'); assert.equal(result.planId, null); assert.equal(result.operationDraft, null);
    assert.match(result.error, /Owned initial inspection infrastructure failure/);
    const started = await diagnosticRecord(h.service, 'PREPARATION_STARTED');
    const failed = await diagnosticRecord(h.service, 'PREPARATION_FAILED');
    const finished = await diagnosticRecord(h.service, 'PREPARATION_FINISHED');
    const revoked = await diagnosticRecord(h.service, 'PREPARED_AUTHORITY_REVOKED');
    for (const event of [failed, finished, revoked]) {
      assert.equal(event.planId, started.planId); assert.equal(event.batchId, started.batchId);
    }
    assert.equal(finished.message, result.error); assert.equal(finished.context.phase, 'failed');
    assert.equal(revoked.context.phase, 'failed'); assert.notEqual(revoked.stage, 'cancellation');
    assert.equal(h.calls.length, 0);
  } finally {
    gate.resolve(); await Promise.allSettled([preparing, cancelling].filter(Boolean));
    await h.service.cancelCurrent(); await h.service.closeOperationResources(); await h.service.closeDiagnostics('completed');
  }
});

for (const mode of ['initial', 'draft']) {
  test(`${mode} preparation failure receipt keeps admission and original correlation until cancellation drains`, async t => {
    let failInspection = mode === 'initial';
    const h = await harness(t, { names: ['a.mp4'], eligible: false, onInspect: async () => {
      if (failInspection) throw failure('SPAWN_FAILED', 'Owned failure receipt infrastructure error');
    } });
    const first = mode === 'draft' ? await h.prepare() : null; failInspection = true;
    const reason = first ? 'DRAFT_REPREPARATION_FAILED' : 'PREPARATION_FAILED';
    const gate = deferred(), entering = deferred(), original = h.service.recordIncident.bind(h.service);
    h.service.recordIncident = async event => {
      if (event.reason === reason) { entering.resolve(event); await gate.promise; }
      return original(event);
    };
    const preparing = first ? h.service.updateFileOperations({ planId: first.planId,
      draftId: first.operationDraft.id, revision: first.operationDraft.revision,
      fileIds: [first.items[0].id], overrides: { resolution: 'source' } }) : h.prepare();
    let cancelling;
    try {
      const pending = await entering.promise, held = h.service.snapshot();
      assert.equal(h.service.busy, true);
      assert.throws(() => h.service.startBatch({ planId: pending.planId, fileIds: [held.items[0].id] }), { code: 'BUSY' });
      await assert.rejects(h.prepare(), { code: 'BUSY' });
      assert.throws(() => h.service.updateFileOperations({ planId: pending.planId,
        draftId: held.operationDraft.id, revision: held.operationDraft.revision,
        fileIds: [held.items[0].id], overrides: { resolution: 'source' } }), { code: 'BUSY' });
      let drained = false; cancelling = h.service.cancelCurrent().then(() => { drained = true; });
      await tick(); assert.equal(drained, false); assert.equal(h.service.busy, true);
      gate.resolve(); const result = await preparing; await cancelling;
      assert.equal(result.phase, 'failed'); assert.equal(result.planId, null);
      assert.equal(result.operationDraft, null); assert.equal(h.service.plan, null);
      assert.match(result.error, /Owned failure receipt infrastructure error/);
      const failed = await diagnosticRecord(h.service, reason);
      const finished = await diagnosticRecord(h.service, first ? 'DRAFT_REPREPARATION_FINISHED' : 'PREPARATION_FINISHED');
      const revoked = await diagnosticRecord(h.service, 'PREPARED_AUTHORITY_REVOKED');
      for (const event of [failed, finished, revoked]) {
        assert.equal(event.planId, pending.planId); assert.equal(event.batchId, pending.batchId);
      }
      assert.equal(finished.context.phase, 'failed'); assert.equal(revoked.context.phase, 'failed');
      assert.equal(h.calls.length, 0);
    } finally {
      gate.resolve(); await Promise.allSettled([preparing, cancelling].filter(Boolean));
      await h.service.cancelCurrent(); await h.service.closeOperationResources(); await h.service.closeDiagnostics('completed');
    }
  });
}


test('optional ordinary guard observes genuine stage and closes before output access', async t => {
  const events=[];let bound;
  const h=await harness(t,{names:['a.mp4'],ordinaryJobGuard:async facts=>{assert.equal(facts.settings.profileId,defaultSettings.profileId);return {signal:new AbortController().signal,onStage:async stage=>{assert(Object.isFrozen(stage));bound=stage;events.push('stage');},beforePublish:async stage=>{assert.equal(stage,bound);assert((await fs.stat(stage.file)).size>0);events.push('prepublish');},close:async()=>events.push('close')};}});
  const done=await h.finish(await h.prepare());assert.equal(done.counts.success,1);assert.deepEqual(events,['stage','prepublish','close']);
});
test('ordinary prepublication refusal never publishes and still drains guard', async t => {
  let closed=0;const h=await harness(t,{names:['a.mp4'],ordinaryJobGuard:async()=>({signal:new AbortController().signal,onStage:async()=>{},beforePublish:async()=>{throw failure('ORDINARY_STORAGE_FLOOR','test');},close:async()=>{closed++;}})});
  const done=await h.finish(await h.prepare());assert.equal(done.counts.success,0);assert.equal(done.items[0].outputDisposition.published,false);assert.equal(closed,1);assert(!done.items[0].outputAccess);
});
test('ordinary guard closure failure remains explicit and blocks output access', async t => {
  const h=await harness(t,{names:['a.mp4'],ordinaryJobGuard:async()=>({signal:new AbortController().signal,onStage:async()=>{},beforePublish:async()=>{},close:async()=>{throw failure('ORDINARY_CLOSE','test');}})});
  const done=await h.finish(await h.prepare());assert.equal(done.items[0].resourceGuardFailure.code,'ORDINARY_CLOSE');assert(!done.items[0].outputAccess);assert.match(done.error,/closure/);
});


test('workspace storage is attached to the real Encode stage and preserves measured size authority', async t => {
  const events = [];
  const workspaceStorage = { async enter(facts) {
    assert.equal(facts.operation, 'encode');
    const own = new AbortController();
    let stage;
    return { signal: own.signal,
      async onStage(owned) { stage = owned; assert(Object.isFrozen(owned)); events.push('stage'); },
      async beforePublish() { assert.equal(await fs.readFile(stage.file, 'utf8'), 'Encoded output a.mp4'); events.push('publish'); },
      async close() { await assert.rejects(fs.lstat(stage.directory), { code: 'ENOENT' }); events.push('close'); },
    };
  } };
  const h = await harness(t, { names: ['a.mp4'], workspaceStorage });
  const plan = await h.prepare();
  assert.equal(plan.items[0].summary.sizeBytes, Buffer.byteLength('Original input a.mp4'));
  const result = await h.finish(plan);
  assert.equal(result.counts.success, 1);
  assert.equal(result.items[0].outputDisposition.bytes, Buffer.byteLength('Encoded output a.mp4'));
  assert.deepEqual(events, ['stage', 'publish', 'close']);
});

test('storage pressure aborts the real owned runner and refuses publication', async t => {
  const owner = new AbortController();
  const pressure = failure('WORKSPACE_STORAGE_PRESSURE', 'Injected shared volume pressure.');
  let guardClosed = false, childClosed = false;
  const workspaceStorage = { async enter() { return { signal: owner.signal, get failure() { return owner.signal.reason; },
    async onStage() {}, async beforePublish() { assert.fail('Pressure must prevent publication check.'); },
    async close() { assert(childClosed); guardClosed = true; },
  }; } };
  const h = await harness(t, { names: ['a.mp4'], workspaceStorage, onEncode: async ({ options }) => {
    owner.abort(pressure);
    assert.equal(options.signal.aborted, true);
    childClosed = true;
  } });
  const result = await h.finish(await h.prepare());
  assert.equal(result.phase, 'failed');
  assert.equal(result.counts.failed, 1);
  assert.equal(result.items[0].reasonCode, 'WORKSPACE_STORAGE_PRESSURE');
  assert.notEqual(result.items[0].outputDisposition?.published, true);
  assert.deepEqual(await fs.readdir(h.output), []);
  assert(guardClosed);
});

test('Windows intake appends only actual picks, keeps exact edits across roots and changes destination without new probes', async t => {
  const h = await harness(t, { backgroundEncode: true, names: ['keep.mp4', 'other.mkv'] });
  const extra = path.join(h.root, 'sibling'), output = path.join(h.root, 'alternate');
  await fs.mkdir(extra); await fs.mkdir(output);
  await fs.writeFile(path.join(extra, 'keep.mp4'), 'another source');
  await fs.writeFile(path.join(extra, 'untouched.mkv'), 'not picked');
  const batch = await h.service.prepareBatch({ ...h.request, batchOverrides: { resolution: '1080' } });
  const keep = batch.items.find(i => i.name === 'keep.mp4');
  const overrides = { range: { startUs: 100001, endUs: 1200002 }, resolution: '720' };
  const edited = await h.service.updateFileOperations({ planId: batch.planId, draftId: batch.operationDraft.id,
    revision: batch.operationDraft.revision, fileIds: [keep.id], overrides });
  const before = h.inspections.length;
  const selected = [path.join(h.input,'other.mkv'), path.join(extra,'keep.mp4')];
  await assert.rejects(h.service.registerInputFiles(selected, batch.planId), {code:'STALE_PLAN'});
  await assert.rejects(h.service.registerInputFiles([path.join(extra,'absent.mkv')], edited.planId));
  assert.equal(h.service.snapshot().planId, edited.planId);
  const grant = await h.service.registerInputFiles(selected, edited.planId);
  assert.equal(grant.count, 3);
  const request = { ...h.request, inputFolderId: grant.id };
  const added = await h.service.prepareBatch(request);
  const preserved = plan => {
    assert.equal(plan.items.length, 3);
    assert.equal(plan.items.some(i => i.name.endsWith('untouched.mkv')), false);
    assert.deepEqual(plan.operationDraft.files.find(f => f.fileId === keep.id)?.overrides, overrides);
    assert.equal(plan.operationDraft.batchDefaults.values.resolution, '1080');
    for (const file of plan.operationDraft.files.filter(f => f.fileId !== keep.id)) assert.deepEqual(file.overrides, {});
  };
  preserved(added);
  assert.notEqual(edited.operationDraft.id, added.operationDraft.id);
  assert.equal(h.inspections.length, before + 1);
  assert.equal(added.preparation.reused, 2);
  await fs.writeFile(path.join(output, 'other_H265-CPU.mkv'), 'preserve');
  const destination = await h.service.registerFolder(output, 'output');
  const moved = await h.service.prepareBatch({ ...request, outputFolderId: destination.id });
  preserved(moved);
  assert.equal(moved.items.find(i => i.name.endsWith('other.mkv')).status, 'skipped');
  assert.equal(h.inspections.length, before + 1);
  assert.equal(moved.preparation.reused, 3);
  assert.throws(() => h.service.startBatch({planId:added.planId,fileIds:[keep.id]}), {code:'STALE_PLAN'});
  assert.equal(h.calls.length, 0);
});

test('a new source at a prior name cannot inherit the first file’s cut or silently run as Full', async t => {
  const h = await harness(t, { backgroundEncode: true, names: ['edited.mp4', 'untouched.mp4'] });
  const batch = await h.prepare(), keep = batch.items[0];
  const edited = await h.service.updateFileOperations({ planId: batch.planId, draftId:batch.operationDraft.id,
    revision:batch.operationDraft.revision, fileIds:[keep.id], overrides:{range:{startUs:5000,endUs:1000000}} });
  const output = path.join(h.root, 'second'); await fs.mkdir(output);
  const target = await h.service.registerFolder(output, 'output');
  await fs.appendFile(path.join(h.input, keep.name), 'new contents');
  await fs.writeFile(path.join(h.input, 'late-file.mkv'), 'not requested');
  const moved = await h.service.prepareBatch({...h.request,outputFolderId:target.id});
  const changed = moved.items.find(i=>i.name===keep.name);
  assert.equal(moved.items.length,2);
  assert.equal(changed.reasonCode,'INPUT_CHANGED');
  assert.notEqual(changed.status,'ready');
  assert.equal(moved.items[1].id,edited.items[1].id);
  assert.equal(h.calls.length,0);
});

test('adding files before choosing a destination keeps only the granted media and explicit picks', async t => {
  const h = await harness(t,{backgroundEncode:true, names:['one.mp4','two.mov','unrelated.txt']});
  const folder = path.join(h.input,'not enumerated'); await fs.mkdir(folder);
  const pick = path.join(folder,'add.mp4'); await fs.writeFile(pick,'new');
  await fs.writeFile(path.join(folder,'private.mp4'),'never picked');
  const extension = {inputId:h.request.inputFolderId,operation:'encode',recursive:false};
  const selected = await h.service.registerInputFiles([pick],extension);
  assert.equal(selected.count,3);
  await assert.rejects(h.service.registerInputFiles([pick],extension),{code:'STALE_PLAN'});
  const batch = await h.service.prepareBatch({...h.request,inputFolderId:selected.id});
  assert.deepEqual(batch.items.map(i=>path.basename(i.name)).sort(),['add.mp4','one.mp4','two.mov']);
  assert.equal(h.inspections.length,3);
});

for (const cancel of [false, true]) test('large intake drains bounded pending records before ' + (cancel ? 'cancellation' : 'Ready'), { timeout: 30000 }, async t => {
  const names = Array.from({ length: 35 }, (_, i) => 'video-' + i + '.mp4');
  const h = await harness(t, { names, backgroundEncode: true });
  h.service.inspectionWorkers = 2;
  let active = 0, peak = 0, settled = false, total = 0;
  const gate = Promise.withResolvers(), filled = Promise.withResolvers();
  const journal = h.service.diagnostics, append = journal.append.bind(journal);
  journal.append = async request => {
    if (request.reason !== 'FILE_INSPECTED') return append(request);
    total++;
    peak = Math.max(peak, ++active);
    if (active === 16) filled.resolve();
    try { await gate.promise; return await append(request); }
    finally { active--; }
  };
  const preparation = h.prepare().finally(() => { settled = true; });
  let stop;
  try {
    await Promise.race([filled.promise, preparation]);
    assert.equal(peak, 16);
    assert.equal(h.service.snapshot().phase, 'preparing');
    if (cancel) stop = h.service.cancelBatch({ batchId: h.service.snapshot().batchId });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(settled, false);
    assert.equal(h.calls.length, 0);
  } finally { gate.resolve(); }
  const result = await preparation;
  if (stop) await stop;
  assert.equal(active, 0);
  assert.equal(peak, 16);
  assert.equal(result.phase, cancel ? 'cancelled' : 'ready');
  if (!cancel) assert.equal(total, names.length);
  assert.equal(h.calls.length, 0);
});

for (const rejectClose of [true, false]) {
  test('a late collision ' + (rejectClose ? 'must not hide a failed workspace close or launch the next file' : 'leaves the next file usable after a clean close'), async t => {
    let entered = 0, closed = 0;
    const workspaceStorage = { async enter() {
      const ordinal = ++entered;
      return {
        signal: new AbortController().signal,
        async onStage() { assert.notEqual(ordinal, 1); },
        async beforePublish() { assert.notEqual(ordinal, 1); },
        async close() {
          closed++;
          if (ordinal === 1 && rejectClose) throw failure('WORKSPACE_STORAGE_CLOSE', 'Storage close unconfirmed.');
        },
      };
    } };
    const h = await harness(t, { workspaceStorage });
    const plan = await h.prepare();
    const first = path.join(h.output, plan.items[0].outputName);
    await fs.writeFile(first, 'unrelated winner', { flag: 'wx' });
    const done = await h.finish(plan);
    assert.equal(await fs.readFile(first, 'utf8'), 'unrelated winner');
    assert.equal(done.items[0].status, 'skipped');
    assert.equal(done.phase, rejectClose ? 'failed' : 'completed');
    assert.equal(done.items[1].status, rejectClose ? 'unprocessed' : 'success');
    assert.equal(entered, rejectClose ? 1 : 2);
    assert.equal(closed, entered);
    if (rejectClose) {
      assert.match(done.error, /close unconfirmed/);
      assert.deepEqual(await fs.readdir(h.output), [plan.items[0].outputName]);
    }
  });
}

test('an unconfirmed saved name stops the queue before the second file and preserves the checked bytes', async t => {
  const h = await harness(t);
  const plan = await h.prepare();
  const first = path.join(h.output, plan.items[0].outputName);
  const record = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    const out = await record(event);
    if (event.reason === 'OUTPUT_PUBLISHED' && event.context.destination === first) await fs.unlink(first);
    return out;
  };
  const result = await h.finish(plan);
  assert.equal(result.items[0].outputDisposition.kind, 'publication-uncertain');
  assert.equal(result.items[0].outputDisposition.published, null);
  assert.equal(await fs.readFile(result.items[0].cleanup.file, 'utf8'), 'Encoded output a.mp4');
  assert.equal(result.items[1].status, 'unprocessed');
  assert.equal(result.phase, 'failed');
  await assert.rejects(fs.stat(path.join(h.output, plan.items[1].outputName)), { code: 'ENOENT' });
});
