'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { EncoderService } = require('../src/encoder-service.cjs');
const { PROFILES } = require('../src/media.cjs');
const { registerIpc } = require('../src/ipc.cjs');

async function fixture(t, options = {}) {
  const parent = path.resolve(__dirname, '../artifacts/v0.7/diagnostic-service-tests');
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'case-'));
  const input = path.join(root, 'input'), output = path.join(root, 'output');
  await fs.mkdir(input); await fs.mkdir(output);
  const service = new EncoderService({ ffmpeg: 'injected', ffprobe: 'injected', stateDir: path.join(root, 'state'),
    inspectionCache: null, storageEligibility: { check: async () => ({ eligible: false }) },
    capabilities: async () => ({ profiles: PROFILES.map(p => ({ ...p, available: true, supportedBitDepths: [8, 10] })), versions: {} }),
    inspect: async () => { throw Object.assign(new Error('Specific unsupported track'), { code: 'UNSUPPORTED_STREAM' }); }, ...options });
  t.after(async () => {
    await service.closeDiagnostics();
    assert.equal(path.dirname(await fs.realpath(root)), await fs.realpath(parent));
    await fs.rm(root, { recursive: true });
  });
  const prepare = async () => {
    const a = await service.registerFolder(input, 'input'), b = await service.registerFolder(output, 'output');
    return service.prepareBatch({ inputFolderId: a.id, outputFolderId: b.id, settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 } });
  };
  const records = async () => {
    const { events } = await service.getDiagnosticHistory({ limit: 200 });
    return Promise.all(events.map(async e => (await service.getDiagnosticRecord({ eventId: e.id })).event));
  };
  return { root, input, output, service, prepare, records };
}

test('unsupported-only preparation has durable file/reason evidence without needing a batch encode', async t => {
  const h = await fixture(t);
  await fs.writeFile(path.join(h.input, 'a.mp4'), 'Owned injected source');
  const prepared = await h.prepare();
  assert.equal(prepared.phase, 'ready');
  assert.equal(prepared.items[0].status, 'unsupported');
  const events = await h.records();
  const file = events.find(e => e.reason === 'FILE_INSPECTED');
  assert.equal(file.context.code, 'UNSUPPORTED_STREAM');
  assert.match(file.message, /Specific unsupported track/);
  assert.ok(events.some(e => e.reason === 'PREPARATION_FINISHED'));
  assert.ok(!events.some(e => e.reason === 'ENCODE_STARTED'));
  assert.equal(prepared.diagnostics.available, true);
});

test('empty-folder failure retains exact preparation reason; legacy unbounded logs are not recreated', async t => {
  const h = await fixture(t);
  assert.equal((await h.prepare()).phase, 'failed');
  const failure = (await h.records()).find(e => e.reason === 'PREPARATION_FAILED');
  assert.equal(failure.context.code, 'NO_INPUTS');
  await assert.rejects(fs.stat(path.join(h.root, 'state', 'logs')), { code: 'ENOENT' });
});

test('capability failure remains diagnosable with stderr and code', async t => {
  const h = await fixture(t, { capabilities: async () => { throw Object.assign(new Error('Initialization failed'), { code: 'TOOL_FAILED', stderr: 'owned diagnostic tail' }); } });
  await assert.rejects(h.service.getCapabilities(), { code: 'CAPABILITIES_FAILED' });
  const event = (await h.records()).find(e => e.reason === 'CAPABILITY_FAILED');
  assert.equal(event.context.code, 'TOOL_FAILED');
  assert.equal(event.stderr.text, 'owned diagnostic tail');
});

for (const cancelled of [false, true]) {
  test(`capability ${cancelled ? 'cancellation' : 'failure'} stays busy until its diagnostic settles and freezes elapsed`, async t => {
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    let releaseProbe, probeEntered, journalEntered, releaseJournal;
    const probeReady = new Promise(resolve => { probeEntered = resolve; });
    const journalReady = new Promise(resolve => { journalEntered = resolve; });
    const holdJournal = new Promise(resolve => { releaseJournal = resolve; });
    const h = await fixture(t, { capabilities: async ({ signal }) => {
      await new Promise(resolve => {
        releaseProbe = resolve;
        if (cancelled) signal.addEventListener('abort', resolve, { once: true });
        probeEntered();
      });
      throw Object.assign(new Error(cancelled ? 'Discovery cancelled' : 'Discovery failed'), { code: cancelled ? 'CANCELLED' : 'TOOL_FAILED' });
    } });
    const record = h.service.recordIncident.bind(h.service);
    h.service.recordIncident = async event => {
      if (event.reason === 'CAPABILITY_FAILED') { journalEntered(); await holdJournal; }
      return record(event);
    };

    const work = h.service.getCapabilities();
    const refused = assert.rejects(work, { code: 'CAPABILITIES_FAILED' });
    let cancellation;
    const updates = [];
    h.service.on('update', state => updates.push(state));
    let waitingPhase, waitingBusy, settled;
    try {
      await probeReady;
      now += 250;
      if (cancelled) cancellation = h.service.cancelCurrent();
      else releaseProbe();
      await journalReady;
      waitingPhase = h.service.snapshot().phase;
      waitingBusy = h.service.busy;
      now += 1750;
    } finally {
      releaseProbe?.(); releaseJournal();
      await refused; if (cancellation) await cancellation;
      settled = h.service.snapshot();
    }

    assert.equal(waitingPhase, cancelled ? 'cancelling' : 'checking');
    assert.equal(waitingBusy, true);
    assert.equal(settled.phase, cancelled ? 'cancelled' : 'failed');
    assert.equal(settled.elapsedSeconds, 2);
    assert.equal(updates.at(-1).elapsedSeconds, 2);
    assert.equal(h.service.busy, false);
    now += 3000;
    const refreshed = h.service.snapshot();
    assert.equal(refreshed.batchId, settled.batchId);
    assert.equal(refreshed.elapsedSeconds, settled.elapsedSeconds);
    assert.ok((await h.records()).some(event => event.reason === 'CAPABILITY_FAILED'));
  });
}

test('retrying only the failed startup check clears its stale status and retains the diagnostic chain', async t => {
  let runs = 0;
  const h = await fixture(t, { capabilities: async () => {
    if (++runs <= 2) throw Object.assign(new Error('Interrupted check'), { code: runs === 1 ? 'CANCELLED' : 'TOOL_FAILED' });
    return { profiles: [], versions: {} };
  } });
  for (const phase of ['cancelled','failed']) {
    await assert.rejects(h.service.getCapabilities(), { code: 'CAPABILITIES_FAILED' });
    assert.equal(h.service.snapshot().phase, phase);
  }
  await h.service.getCapabilities();
  const ready = h.service.snapshot();
  assert.equal(ready.phase, 'idle');
  assert.equal(ready.batchId, null);
  assert.equal(ready.error, null);
  assert.equal(ready.elapsedSeconds, 0);
  assert.equal((await h.records()).filter(e => e.reason === 'CAPABILITY_FAILED').length, 2);
});

test('a successful check after an interrupted media batch keeps that result visible', async t => {
  const h = await fixture(t);
  Object.assign(h.service.state, { phase: 'failed', batchId: 'actual-batch', error: 'Output conflict' });
  await h.service.getCapabilities();
  const prior = h.service.snapshot();
  assert.equal(prior.phase, 'failed');
  assert.equal(prior.batchId, 'actual-batch');
  assert.equal(prior.error, 'Output conflict');
});

test('a late cancel waits for its own failed capability check, not the next retry', async t => {
  const deferred = () => { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; };
  const failed = deferred(), finishFailure = deferred(), requested = deferred(), finishCancel = deferred();
  const retried = deferred(), finishRetry = deferred();
  let invocations = 0;
  const h = await fixture(t, { capabilities: async ({ signal }) => {
    if (++invocations === 1) throw Object.assign(new Error('First probe failed'), { code: 'TOOL_FAILED' });
    retried.release(signal);
    await finishRetry.promise;
    return { profiles: [], versions: {} };
  } });
  const record = h.service.recordIncident.bind(h.service);
  h.service.recordIncident = async event => {
    if (event.reason === 'CAPABILITY_FAILED') { failed.release(); await finishFailure.promise; }
    const result = await record(event);
    if (event.reason === 'CANCELLATION_REQUESTED') { requested.release(); await finishCancel.promise; }
    return result;
  };
  const first = assert.rejects(h.service.getCapabilities(), { code: 'CAPABILITIES_FAILED' });
  let cancel, retry, retrySignal, winner;
  try {
    await failed.promise;
    cancel = h.service.cancelBatch({ batchId: h.service.snapshot().batchId });
    await requested.promise;
    finishFailure.release();
    await first;
    assert.equal(h.service.snapshot().phase, 'failed');
    retry = h.service.getCapabilities();
    retrySignal = await retried.promise;
    finishCancel.release();
    winner = await Promise.race([cancel.then(() => 'owned'), new Promise(resolve => setImmediate(() => resolve('blocked by retry')))]);
    assert.equal(h.service.snapshot().phase, 'checking');
    assert.equal(retrySignal.aborted, false);
  } finally {
    finishFailure.release(); finishCancel.release(); finishRetry.release();
    await Promise.allSettled([first, cancel, retry]);
  }
  assert.equal(winner, 'owned');
});

test('concurrent capability requests await device discovery and receive detached descriptions only', async t => {
  let entered, release;
  const entering = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const registry = { privateAuthority: true };
  const h = await fixture(t, { discoverBackends: async () => { entered(); await held; return { registry,
    display: { profiles: [{ state: 'unavailable', reason: 'MISSING_DEVICE' }] } }; } });
  const first = h.service.getCapabilities(); await entering;
  let finished = false; const second = h.service.getCapabilities().then(value => { finished = true; return value; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(finished, false);
  release(); const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(a, b); assert.equal(h.service.nativeCapabilities, registry);
  a.backendDiscovery.profiles[0].state = 'invented';
  assert.equal(h.service.getRuntimeInformation().backendDiscovery.profiles[0].state, 'unavailable');
  assert.equal(JSON.stringify(b).includes('privateAuthority'), false);
});

test('cancellation during native discovery drains the task and cannot cache partial availability', async t => {
  let entered; const entering = new Promise(resolve => { entered = resolve; });
  const h = await fixture(t, { discoverBackends: async ({ signal }) => { entered();
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    throw Object.assign(new Error('Discovery cancelled'), { code: 'CANCELLED' }); } });
  const request = h.service.getCapabilities(); const rejected = assert.rejects(request, { code: 'CAPABILITIES_FAILED' });
  await entering; await h.service.cancelCurrent(); await rejected;
  assert.equal(h.service.capabilityResult, null); assert.equal(h.service.nativeCapabilities, null);
  assert.equal(h.service.snapshot().phase, 'cancelled');
  h.service.discoverBackends = async () => ({ registry: {}, display: { profiles: [] } });
  assert.ok((await h.service.getCapabilities()).backendDiscovery);
});

test('failed durable startup retries and remains visibly incomplete rather than inventing persistence', async t => {
  let starts = 0;
  const diagnostics = { startSession: async () => ({ persisted: ++starts > 1, recovered: [] }), snapshot: () => ({ available: starts > 1 }),
    append: async () => ({ persisted: starts > 1 }), closeSession: async () => ({ persisted: true }) };
  const h = await fixture(t, { diagnostics });
  await h.service.initializeDiagnostics();
  assert.match(h.service.snapshot().diagnosticWarning, /incomplete/);
  const result = await h.service.recordIncident({ stage: 'admission', reason: 'RETRY_PROOF' });
  assert.equal(result.persisted, true); assert.equal(starts, 2);
  assert.match(h.service.snapshot().diagnosticWarning, /incomplete/, 'earlier lost history is not retroactively repaired');
});

test('diagnostic IPC rejects path requests and foreign frames without persisting arbitrary attack payloads', async t => {
  const h = await fixture(t);
  const handlers = new Map(), frame = { url: 'app://encoder/index.html' };
  const window = { isDestroyed: () => false, webContents: { mainFrame: frame } };
  const event = { sender: window.webContents, senderFrame: frame };
  registerIpc({ ipcMain: { handle: (name, fn) => handlers.set(name, fn), removeHandler() {} }, window, service: h.service, dialog: {}, entryUrl: frame.url });
  const read = handlers.get('encoder:diagnostic-record');
  assert.equal((await read({ ...event, sender: {} }, { eventId: 'C:\\secret.txt' })).error.code, 'UNTRUSTED_SENDER');
  assert.equal((await read(event, { eventId: 'C:\\secret.txt' })).error.code, 'INVALID_DIAGNOSTIC_REQUEST');
  assert.equal((await read(event, { eventId: 'x', filename: 'C:\\secret.txt' })).error.code, 'INVALID_REQUEST');
  const events = await h.records();
  assert.ok(events.some(e => e.reason === 'REQUEST_REJECTED'));
  assert.equal(JSON.stringify(events).includes('secret.txt'), false);
});

test('rejected state-directory initialization recovers without replacing the service', async t => {
  const h = await fixture(t);
  // Block just the owned directory with an ordinary file, then remove that
  // known fixture obstruction. No global fs mock masks the real mkdir failure.
  await fs.writeFile(h.service.stateDir, 'owned obstruction');
  await assert.rejects(h.service.initializeDiagnostics());
  assert.match(h.service.snapshot().diagnosticWarning, /incomplete/);
  await fs.unlink(h.service.stateDir);
  assert.equal((await h.service.recordIncident({ stage: 'admission', reason: 'AFTER_MKDIR_RECOVERY' })).persisted, true);
  assert.ok((await h.records()).some(event => event.reason === 'AFTER_MKDIR_RECOVERY'));
});

test('SEC-F1: mkdir rejection keeps private error text out of diagnosticWarning', async t => {
  const h = await fixture(t), mkdir = fs.mkdir;
  const error = Object.assign(new Error('private-mkdir-detail C:\\Users\\secret\\path'), { code: 'EACCES' });
  fs.mkdir = async (directory, ...args) => {
    if (directory === h.service.stateDir) throw error;
    return mkdir(directory, ...args);
  };
  try { await assert.rejects(h.service.initializeDiagnostics(), error); }
  finally { fs.mkdir = mkdir; }
  const warning = h.service.snapshot().diagnosticWarning;
  assert.equal(warning, 'Diagnostic history is incomplete. The session start could not be saved.');
  assert.doesNotMatch(warning, /private-mkdir-detail|Users|secret|path|\\/);
});

test('SEC-F1: incident rejection keeps private error text out of diagnosticWarning', async t => {
  const h = await fixture(t); await h.service.initializeDiagnostics();
  const append = h.service.diagnostics.append;
  h.service.diagnostics.append = async () => { throw new Error('private-incident-detail C:\\Users\\secret\\path'); };
  try { assert.deepEqual(await h.service.recordIncident({ stage: 'admission', reason: 'PRIVATE_ERROR' }), { persisted: false }); }
  finally { h.service.diagnostics.append = append; }
  const warning = h.service.snapshot().diagnosticWarning;
  assert.equal(warning, 'Diagnostic history is incomplete. A record could not be saved.');
  assert.doesNotMatch(warning, /private-incident-detail|Users|secret|path|\\/);
});

test('SEC-F1: unpersisted incidents use fixed text without reading failure messages', async t => {
  const h = await fixture(t); await h.service.initializeDiagnostics();
  let reads = 0;
  const status = Object.defineProperties({}, Object.fromEntries(['lastError', 'lastFailure'].map(key => [key,
    { get() { reads++; return { message: 'private-status-detail C:\\Users\\secret\\path' }; } }])));
  const append = h.service.diagnostics.append;
  h.service.diagnostics.append = async () => ({ persisted: false, status });
  try { assert.equal((await h.service.recordIncident({ stage: 'admission', reason: 'UNPERSISTED' })).persisted, false); }
  finally { h.service.diagnostics.append = append; }
  assert.equal(reads, 0);
  assert.equal(h.service.snapshot().diagnosticWarning, 'Diagnostic history is incomplete. A record could not be saved.');
});

test('SEC-F2: diagnostic state, session, record, history and export results withhold the state directory', async t => {
  const h = await fixture(t), emitted = [];
  h.service.on('update', state => emitted.push(state));
  const initial = h.service.snapshot(), started = await h.service.initializeDiagnostics();
  const recorded = await h.service.recordIncident({ stage: 'admission', reason: 'PATH_FREE_STATUS' });
  const session = await h.service.diagnostics.readSession(started.sessionId);
  const record = await h.service.getDiagnosticRecord({ eventId: recorded.eventId });
  const history = await h.service.getDiagnosticHistory({ limit: 200 });
  const exported = await h.service.getDiagnosticExport({ eventIds: [recorded.eventId] });
  const flushed = await h.service.diagnostics.flush(); h.service.emitState();
  assert.ok(session.session); assert.ok(record.event); assert.ok(exported.data); assert.equal(emitted.length, 1);
  const forbidden = [h.service.stateDir, h.service.stateDir.replaceAll('\\', '/'), h.service.stateDir.replaceAll('\\', '\\\\')]
    .map(value => value.toLowerCase());
  const scan = value => {
    if (typeof value === 'string') for (const secret of forbidden) assert.ok(!value.toLowerCase().includes(secret), value);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      assert.notEqual(key, 'directory'); scan(child);
    }
  };
  [initial, started, recorded, session, record, history, exported, flushed, h.service.snapshot(), emitted].forEach(scan);
  assert.equal(h.service.diagnostics.directory, path.join(h.service.stateDir, 'diagnostics-v1'), 'main retains its private journal directory');
});

test('inspection failure keeps its bounded child diagnostic in the file incident', async t => {
  const h = await fixture(t, { inspect: async () => { throw Object.assign(new Error('Inspection failed'),
    { code: 'INVALID_PROBE', stderr: 'x'.repeat(8000) + '\nprecise child failure' }); } });
  await fs.writeFile(path.join(h.input, 'a.mp4'), 'owned source');
  const state = await h.prepare();
  assert.equal(state.items[0].details.length, 4000);
  const event = (await h.records()).find(event => event.reason === 'FILE_INSPECTED');
  assert.match(event.stderr.text, /precise child failure/);
  assert.equal(event.stderr.text.length, 8022);
  assert.equal(event.stderr.truncated, false);
  assert.equal(event.context.code, 'INVALID_PROBE');
});

test('upstream capture accounting survives inspection and capability journaling', async t => {
  const stderr = 'end of a much longer diagnostic';
  const stderrCapture = { totalBytes: 900000, truncated: true };
  const h = await fixture(t, { inspect: async () => { throw Object.assign(new Error('Inspection failed'),
    { code: 'INVALID_PROBE', stderr, stderrCapture }); } });
  await fs.writeFile(path.join(h.input, 'a.mp4'), 'owned source'); await h.prepare();
  const event = (await h.records()).find(event => event.reason === 'FILE_INSPECTED');
  assert.equal(event.stderr.truncated, true); assert.equal(event.stderr.totalBytes, 900000);
  const other = await fixture(t, { capabilities: async () => { throw Object.assign(new Error('Capability failed'),
    { code: 'TOOL_FAILED', stderr, stderrCapture }); } });
  await assert.rejects(other.service.getCapabilities());
  const cap = (await other.records()).find(event => event.reason === 'CAPABILITY_FAILED');
  assert.equal(cap.stderr.truncated, true); assert.equal(cap.stderr.totalBytes, 900000);
});

test('Help and exported incidents use only actually observed runtime versions, including partial failure', async t => {
  const h = await fixture(t, { capabilities: async () => { throw Object.assign(new Error('ffprobe could not launch'),
    { code: 'SPAWN_FAILED', runtimeVersions: { ffmpeg: 'ffmpeg version 9.0.2-full_build-www.gyan.dev Copyright test' } }); } });
  assert.equal(h.service.getRuntimeInformation().media.ffmpeg.status, 'not-yet-observed');
  await assert.rejects(h.service.getCapabilities());
  const info = h.service.getRuntimeInformation();
  assert.equal(info.appVersion, require('../package.json').version);
  assert.equal(info.media.ffmpeg.version, '9.0.2-full_build-www.gyan.dev');
  assert.equal(info.media.ffprobe.status, 'not-yet-observed');
  const event = (await h.records()).find(event => event.reason === 'RUNTIME_IDENTIFIED');
  const exported = await h.service.getDiagnosticExport({ eventIds: [event.id] });
  assert.equal(exported.data.events[0].context.runtimeVersions.ffmpeg, info.media.ffmpeg.version);
  assert.equal(Object.hasOwn(exported.data.events[0].context.runtimeVersions, 'ffprobe'), false);
});

test('main-owned App Settings persist without mutating a frozen prepared or running plan', async t => {
  const h = await fixture(t);
  const before = await h.service.getAppSettings();
  const plan = Object.freeze({ id: 'test-frozen-plan', settings: Object.freeze({ profileId: 'h265-cpu', quality: 25 }) });
  h.service.plan = plan; h.service.state.phase = 'running';
  const after = await h.service.saveAppSettings({ revision: before.revision,
    defaults: { ...before.defaults, rangeAudioPolicy: 'precision-flac', previewExpanded: true } });
  assert.equal(after.revision, before.revision + 1); assert.equal(h.service.plan, plan);
  assert.equal(h.service.snapshot().phase, 'running');
  const { AppSettings } = require('../src/app-settings.cjs');
  assert.deepEqual((await new AppSettings({ directory: h.service.stateDir }).load()).defaults, after.defaults);
  await assert.rejects(h.service.saveAppSettings({ revision: before.revision, defaults: before.defaults }), { code: 'APP_SETTINGS_REVISION_CONFLICT' });
  assert.equal((await h.service.resetAppSettings({ revision: after.revision })).defaults.rangeAudioPolicy, 'precision-aac');
  assert.equal(h.service.plan, plan);
});

test('shutdown waits for an owned settings write and its incident; a failed reset also drains', async t => {
  let finishSave, finishReceipt, failReset;
  const saveWait = new Promise(resolve => { finishSave = resolve; });
  const receiptWait = new Promise(resolve => { finishReceipt = resolve; });
  const resetWait = new Promise((resolve, reject) => { failReset = reject; });
  const h = await fixture(t, { appSettings: { save: () => saveWait, reset: () => resetWait } });
  h.service.recordIncident = () => receiptWait;
  const saving = h.service.saveAppSettings({});
  let closed = false;
  const closing = h.service.cancelCurrent().then(() => { closed = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, false);
  finishSave({ revision: 1 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, false, 'the diagnostic receipt is part of the owned operation');
  finishReceipt({ persisted: true }); await saving; await closing;
  assert.equal(h.service.appSettingsMutations.size, 0);
  const resetting = assert.rejects(h.service.resetAppSettings({}), /owned write failure/);
  const closingAgain = h.service.cancelCurrent();
  failReset(new Error('owned write failure'));
  await resetting; await closingAgain;
  assert.equal(h.service.appSettingsMutations.size, 0);
});

test('failed terminal journal write is reflected in the service snapshot', async t => {
  const diagnostics = { startSession: async () => ({ persisted: true }), snapshot: () => ({ available: false, incomplete: true }),
    closeSession: async () => ({ persisted: false, status: { available: false } }) };
  const h = await fixture(t, { diagnostics });
  assert.equal((await h.service.closeDiagnostics()).persisted, false);
  assert.equal(h.service.snapshot().diagnostics.incomplete, true);
  assert.match(h.service.snapshot().diagnosticWarning, /final session record could not be saved/);
});

for (const kind of ['completed', 'failed', 'cancelled']) test(`provenance recovery ${kind} has a durable non-authoritative outcome`, async t => {
  const controller = new AbortController();
  const provenanceJournal = { recover: async () => {
    if (kind !== 'completed') { if (kind === 'cancelled') controller.abort(); throw Object.assign(new Error('private location and recovery details'), { code: kind === 'cancelled' ? 'CANCELLED' : 'CORRUPT_PROVENANCE' }); }
    return { matching: [{}], absent: [], unrelated: [], uncertain: [{}], pendingRemaining: 2, warnings: ['private warning'] };
  } };
  const h = await fixture(t, { provenanceJournal });
  if (kind === 'cancelled') await assert.rejects(h.service.recoverProvenance(controller.signal), { code: 'CANCELLED' });
  else await h.service.recoverProvenance(controller.signal);
  const reason = { completed: 'PROVENANCE_RECOVERY_FINISHED', failed: 'PROVENANCE_RECOVERY_FAILED', cancelled: 'PROVENANCE_RECOVERY_CANCELLED' }[kind];
  const event = (await h.records()).find(value => value.reason === reason); assert.ok(event);
  const exported = await h.service.getDiagnosticExport({ eventIds: [event.id] });
  assert.equal(exported.json.includes('private'), false);
  if (kind === 'completed') { assert.equal(exported.data.events[0].context.recovery.matching, 1); assert.equal(event.context.recovery.pendingRemaining, 2); }
  else assert.equal(h.service.recoveredProvenance, false);
  assert.equal(h.service.plan, null);
});

test('a process ending after a durable stage observation recovers descriptions without grants or cleanup', async t => {
  const { spawn } = require('node:child_process');
  const { createHash } = require('node:crypto');
  const h = await fixture(t);
  const child = spawn(process.execPath, [path.join(__dirname, 'fixtures/diagnostic-interruption-child.cjs'), h.root],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  assert.equal(code, 23, stderr);
  const { retained, planId: priorPlanId, fileId: priorFileId } = JSON.parse(await fs.readFile(path.join(h.root, 'interrupted-child.json'), 'utf8'));
  const actual = await fs.realpath(retained); assert.ok(actual.startsWith(await fs.realpath(h.root) + path.sep));
  const before = createHash('sha256').update(await fs.readFile(retained)).digest('hex');
  const started = await h.service.initializeDiagnostics(); assert.equal(started.recovered.length, 1);
  assert.match(h.service.snapshot().diagnosticWarning, /previous session was interrupted/);
  const event = (await h.records()).find(value => value.reason === 'SESSION_INTERRUPTED');
  assert.equal(event.context.lastStage, 'publication'); assert.equal(event.context.lastReason, 'JOB_DISPOSITION');
  const last = (await h.service.getDiagnosticRecord({ eventId: event.context.lastEventId })).event;
  assert.equal(last.planId, priorPlanId); assert.equal(last.context.outputDisposition.file, retained);
  assert.equal(h.service.plan, null);
  assert.throws(() => h.service.startBatch({ planId: priorPlanId, fileIds: [priorFileId] }), { code: 'STALE_PLAN' });
  assert.equal(createHash('sha256').update(await fs.readFile(retained)).digest('hex'), before);
  assert.deepEqual(await fs.readdir(path.dirname(retained)), ['encoded.mkv']);
});

test('a prepared HDR contract exports its safe signal and disposition while omitting metadata and source fingerprints', async t => {
  const h = await fixture(t), prepared = require('./hdr-owner-fixture.cjs').fixture();
  const { describeDiagnosticOperation } = require('../src/encoder-service.cjs');
  const saved = await h.service.recordIncident({ stage: 'invocation', reason: 'ENCODE_STARTED',
    context: { operation: describeDiagnosticOperation(prepared.plan, prepared.request) } });
  const exported = await h.service.getDiagnosticExport({ eventIds: [saved.eventId] });
  const resolved = exported.data.events[0].context.operation.resolved;
  assert.equal(resolved.hdr.signal.transfer, 'smpte2084'); assert.equal(resolved.hdr.signal.primaries, 'bt2020');
  assert.equal(resolved.hdr.hdr10Claim, false); assert.equal(resolved.dolbyVision, false);
  assert.equal(Object.hasOwn(resolved.hdr, 'metadata'), false);
  assert.equal(exported.json.includes(prepared.plan.expectedOutput.sourceFileSha256), false);
  assert.equal(exported.json.includes('34000/50000'), false);
  assert.equal(exported.data.coverage.selectedCaptureComplete, true);
});

test('rejected final journal write is visible without replacing the service', async t => {
  let closing = 0;
  const diagnostics = { startSession: async () => ({ persisted: true }), snapshot: () => ({ available: false, incomplete: true }),
    closeSession: async () => { if (++closing === 1) throw new Error('Owned injected write rejection'); return { persisted: true }; } };
  const h = await fixture(t, { diagnostics });
  await assert.rejects(h.service.closeDiagnostics(), /Owned injected write rejection/);
  assert.match(h.service.snapshot().diagnosticWarning, /final session record could not be confirmed/);
  assert.equal(h.service.snapshot().diagnostics.incomplete, true);
});
