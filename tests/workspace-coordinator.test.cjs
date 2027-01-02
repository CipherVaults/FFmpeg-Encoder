'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { registerIpc } = require('../src/ipc.cjs');
const { WorkspaceCoordinator } = require('../src/workspace-coordinator.cjs');
const { EncoderService } = require('../src/encoder-service.cjs');
const { OperationDraft } = require('../src/operation-draft.cjs');
const { Preferences, PREFERENCES_NAMESPACE, PREFERENCES_FILE } = require('../src/preferences.cjs');
const { ARCHIVE_RECIPE, ARCHIVE_RECIPES, PROFILES } = require('../src/media.cjs');

class ControlledLane extends EventEmitter {
  constructor(kind) {
    super();
    this.kind = kind;
    this.folders = new Map();
    this.rememberedFolders = {};
    this.state = { operation: kind, revision: 0, phase: 'idle', planId: null, batchId: null, items: [] };
    this.calls = [];
    this.folderCount = 0;
    this.planCount = 0;
  }
  get busy() { return ['preparing', 'running', 'cancelling'].includes(this.state.phase); }
  snapshot() { return structuredClone(this.state); }
  project(values) {
    Object.assign(this.state, values);
    this.state.revision++;
    this.emit('update', this.snapshot());
  }
  requireIdle() {
    if (this.closed) throw Object.assign(new Error('closing'), { code: 'SHUTTING_DOWN' });
    if (this.busy) throw Object.assign(new Error('busy'), { code: 'BUSY' });
  }
  async registerFolder(folder, role) {
    this.requireIdle();
    for (const [key, entry] of this.folders) if (entry.role === role) this.folders.delete(key);
    const id = this.kind + '-' + role + '-' + ++this.folderCount;
    this.folders.set(id, { path: folder, role });
    const record = { id, path: folder, available: true };
    this.rememberedFolders[role] = record;
    this.project({ phase: 'idle', planId: null });
    return record;
  }
  async getPreferences() {
    return { inputFolder: this.rememberedFolders.input, outputFolder: this.rememberedFolders.output };
  }
  prepareBatch(request) { return this.prepare(request); }
  prepareRemuxBatch(request) { return this.prepare(request); }
  async prepare(request) {
    this.requireIdle();
    for (const role of ['input', 'output']) {
      if (this.folders.get(request[role + 'FolderId'])?.role !== role) {
        throw Object.assign(new Error('wrong folder owner'), { code: 'INVALID_FOLDER' });
      }
    }
    this.calls.push(['prepared', request]);
    const sequence = ++this.planCount;
    this.project({ phase: 'preparing', planId: null });
    if (this.prepareGate) await this.prepareGate;
    this.project({ phase: 'ready', planId: this.kind + '-plan-' + sequence, batchId: this.kind + '-batch-' + sequence });
    return this.snapshot();
  }
  startBatch(request) {
    this.requireIdle();
    assert.equal(request.planId, this.state.planId);
    this.calls.push(['started', request]);
    this.project({ phase: 'running' });
    return this.snapshot();
  }
  async cancelBatch(request) {
    assert.equal(request.batchId, this.state.batchId);
    this.calls.push(['cancelled', request]);
    this.project({ phase: 'cancelled', planId: null });
  }
  async cancelCurrent() {
    this.calls.push(['abort']);
    if (this.cancelGate) await this.cancelGate;
    if (this.cancelFailure) throw this.cancelFailure;
    this.project({ phase: 'cancelled', planId: null });
  }
  closeAdmission() { this.closed = true; }
  async closeOperationResources() { this.calls.push(['closed']); }
  async recordIncident() { return { persisted: true }; }
}

function deferred() {
  let release;
  const promise = new Promise(ok => { release = ok; });
  return { promise, release };
}

async function selectFolders(service, kind, prefix) {
  const selector = kind ? { operation: kind } : undefined;
  const source = await service.registerFolder(prefix + '/source', 'input', selector);
  const target = await service.registerFolder(prefix + '/target', 'output', selector);
  return { inputFolderId: source.id, outputFolderId: target.id };
}

const archiveSettings = { profileId: 'h265-nvidia', preset: 'p7', quality: 29, recipeId: ARCHIVE_RECIPE.id };

async function durableEncode(t) {
  const parent = await fs.realpath(os.tmpdir());
  const stateDir = await fs.mkdtemp(path.join(parent, 'coordinated-preferences-'));
  t.after(async () => {
    for (const file of [PREFERENCES_FILE, 'encoder-modes.json', 'encode-selection.json']) {
      try { await fs.unlink(path.join(stateDir, PREFERENCES_NAMESPACE, file)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    try { await fs.rmdir(path.join(stateDir, PREFERENCES_NAMESPACE)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await fs.rmdir(stateDir);
  });
  return {
    encode: new EncoderService({ ffmpeg: 'fixture-ffmpeg.exe', ffprobe: 'fixture-ffprobe.exe', stateDir,
      run: () => assert.fail('Preferences must not start any media tool.') }),
    restart: () => new Preferences({ directory: stateDir }).load(),
  };
}

test('archive choices persist during Remux preparation and running without changing its plan', async t => {
  const { encode, restart } = await durableEncode(t), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const folders = await selectFolders(service, 'remux', 'peer');
  const hold = deferred(), entered = deferred(), prepare = remux.prepareRemuxBatch.bind(remux);
  remux.prepareGate = hold.promise;
  remux.prepareRemuxBatch = async request => {
    const pending = prepare(request);
    entered.release();
    return pending;
  };
  const preparing = service.prepareRemuxBatch(folders);
  await entered.promise;
  const frozenPreparing = remux.snapshot();
  try {
    assert.equal((await service.saveSettings(archiveSettings)).persisted, true);
    assert.equal((await service.rememberEncodeResolution({ resolution: '1080' })).persisted, true);
    assert.equal((await service.rememberEncodeSelection({ includePreviousOutputs: true })).persisted, true);
    assert.deepEqual(remux.snapshot(), frozenPreparing);
    assert.equal(service.needsCloseConfirmation, true);
    await assert.rejects(service.forgetPreferences(), { code: 'BUSY' });
  } finally { hold.release(); }
  const ready = (await preparing).workspaces.remux;
  service.startBatch({ planId: ready.planId });
  const frozenRunning = remux.snapshot();
  const adjusted = { ...archiveSettings, quality: 27 };
  assert.equal((await service.saveSettings(adjusted)).persisted, true);
  // The legacy getter follows the foreground Remux workspace.
  assert.equal((await encode.getPreferences()).includePreviousOutputs, true);
  assert.equal((await restart()).includePreviousOutputs, true);
  assert.equal((await service.rememberEncodeSelection({ includePreviousOutputs: false })).persisted, true);
  assert.deepEqual(remux.snapshot(), frozenRunning);
  const restored = await restart();
  assert.deepEqual(restored.settingsByProfile['h265-nvidia'], { preset: 'p7', quality: 27, recipeId: ARCHIVE_RECIPE.id });
  assert.equal(restored.encodeResolution, '1080');
  assert.equal(restored.includePreviousOutputs, undefined);
});

test('idle Encode preference writes stay ordered after a failure and keep picker and start boundaries', async t => {
  const { encode, restart } = await durableEncode(t), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const ready = (await service.prepareRemuxBatch(await selectFolders(service, 'remux', 'peer'))).workspaces.remux;
  const hold = deferred(), entered = deferred(), disk = encode.preferences.saveSettings.bind(encode.preferences), calls = [];
  const resetDisk = encode.preferences.resetProfile.bind(encode.preferences);
  encode.preferences.resetProfile = profileId => { calls.push('reset'); return resetDisk(profileId); };
  encode.preferences.saveSettings = async settings => {
    calls.push(settings.quality);
    if (calls.length === 1) {
      entered.release();
      await hold.promise;
      throw Object.assign(new Error('Fixture write failure'), { code: 'EIO' });
    }
    return disk(settings);
  };
  const older = service.saveSettings({ ...archiveSettings, quality: 28 });
  const failed = assert.rejects(older, { code: 'EIO' });
  await entered.promise;
  const reset = service.resetProfile({ profileId: 'h265-nvidia' });
  const newer = service.saveSettings(archiveSettings);
  const resolution = service.rememberEncodeResolution({ resolution: 'source' });
  try {
    assert.deepEqual(calls, [28]);
    assert.equal(service.busy, true);
    assert.equal(service.needsCloseConfirmation, false);
    await assert.rejects(service.registerFolder('fixture/new', 'input', { operation: 'remux' }), { code: 'BUSY' });
    assert.throws(() => service.startBatch({ planId: ready.planId }), { code: 'BUSY' });
    await assert.rejects(service.clearInspectionCache(), { code: 'BUSY' });
  } finally { hold.release(); }
  await failed;
  assert.equal((await reset).persisted, true);
  assert.equal((await newer).persisted, true);
  assert.equal((await resolution).persisted, true);
  const defaultQuality = PROFILES.find(profile => profile.id === archiveSettings.profileId).quality.default;
  assert.deepEqual(calls, [28, 'reset', defaultQuality, 29]);
  assert.equal(service.busy, false);
  assert.equal((await restart()).settingsByProfile['h265-nvidia'].quality, 29);
  service.startBatch({ planId: ready.planId });
  assert.equal(remux.state.phase, 'running');
  encode.state.phase = 'running';
  await assert.rejects(service.saveSettings(archiveSettings), { code: 'BUSY' });
});

test('normal close preference drain settles the latest Encode writes before closing new admission', async t => {
  const { encode, restart } = await durableEncode(t), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const handlers = new Map(), entryUrl = 'app://fixture/index.html', frame = { url: entryUrl };
  const dispatched = deferred();
  const webContents = { mainFrame: frame, send(channel, token) {
    assert.equal(channel, 'encoder:drain-encode-preferences');
    dispatched.release(token);
  } };
  const event = { sender: webContents, senderFrame: frame };
  const unregister = registerIpc({ ipcMain: { handle(channel, handler) { handlers.set(channel, handler); },
    removeHandler(channel) { handlers.delete(channel); } }, window: { webContents, isDestroyed: () => false }, service,
    appearance: {}, dialog: {}, entryUrl, preferenceDrainMs: 1000 });
  t.after(unregister);
  const invoke = (name, ...args) => handlers.get('encoder:' + name)(event, ...args);
  assert.equal((await invoke('preferences')).ok, true);
  const first = invoke('save-settings', { ...archiveSettings, quality: 28 });
  assert.equal(service.needsCloseConfirmation, false);
  const draining = unregister.drainEncodePreferences();
  const token = await dispatched.promise;
  const final = invoke('save-settings', archiveSettings);
  const choice = invoke('remember-encode-resolution', { resolution: '720' });
  assert.equal((await invoke('prepare-remux', {})).error.code, 'SHUTTING_DOWN');
  for (const save of [first, final, choice]) assert.equal((await save).value.persisted, true);
  assert.equal((await invoke('encode-preferences-drained', token, true)).ok, true);
  await draining;
  unregister.closeAdmission();
  service.closeAdmission();
  await unregister.whenIdle();
  assert.equal((await invoke('save-settings', { ...archiveSettings, quality: 25 })).error.code, 'SHUTTING_DOWN');
  const restored = await restart();
  assert.equal(restored.settingsByProfile['h265-nvidia'].quality, 29);
  assert.equal(restored.encodeResolution, '720');
});

test('independent drafts route Start and Cancel by exact prior identities', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const revisions = [];
  service.on('update', state => revisions.push(state.revision));
  const e = await selectFolders(service, 'encode', 'encode');
  const r = await selectFolders(service, 'remux', 'remux');
  const savedEncode = (await service.prepareBatch(e)).workspaces.encode;
  const ready = await service.prepareRemuxBatch(r);
  assert.equal(ready.workspace, 'remux');
  assert.deepEqual(ready.workspaces.encode, savedEncode);
  assert.equal(ready.workspaces.remux.phase, 'ready');

  const started = service.startBatch({ planId: savedEncode.planId });
  service.selectWorkspace({ operation: 'remux' });
  assert.deepEqual(started.activeOperations, ['encode']);
  assert.equal(service.snapshot().workspaces.remux.planId, ready.planId);
  assert.throws(() => service.startBatch({ planId: ready.planId }), { code: 'BUSY' });
  await assert.rejects(service.cancelBatch({ batchId: 'unowned' }), { code: 'STALE_BATCH' });

  const after = await service.cancelBatch({ batchId: savedEncode.batchId });
  assert.equal(after.workspace, 'remux');
  assert.deepEqual(after.activeOperations, []);
  assert.equal(after.workspaces.remux.phase, 'ready');
  assert.equal(after.workspaces.encode.phase, 'cancelled');
  assert.throws(() => service.startBatch({ planId: savedEncode.planId }), { code: 'STALE_PLAN' });
  service.startBatch({ planId: ready.planId });
  assert.deepEqual(revisions, [...new Set(revisions)].sort((a, b) => a - b));
});

test('legacy folder choice is mirrored by opaque authority, scoped choice is never imported', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const old = Object.freeze(await selectFolders(service, null, 'legacy'));
  const fresh = await service.prepareRemuxBatch(old);
  assert.equal(fresh.workspaces.remux.phase, 'ready');
  assert.equal(encode.folders.get(old.inputFolderId).path, 'legacy/source');
  assert.equal(remux.folders.get(remux.calls[0][1].inputFolderId).path, 'legacy/source');
  assert.notEqual(remux.calls[0][1].inputFolderId, old.inputFolderId);
  assert.equal(old.inputFolderId, 'encode-input-1');

  const scopedRemux = await selectFolders(service, 'remux', 'remux-only');
  await service.getPreferences();
  await assert.rejects(service.prepareBatch(scopedRemux), { code: 'INVALID_FOLDER' });
  await assert.rejects(service.prepareRemuxBatch(old), { code: 'INVALID_FOLDER' });
  assert.equal((await service.prepareRemuxBatch(scopedRemux)).workspaces.remux.phase, 'ready');
});

test('a second media admission cannot race the first preparation await', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const e = await selectFolders(service, 'encode', 'encode');
  const r = await selectFolders(service, 'remux', 'remux');
  const barrier = deferred();
  encode.prepareGate = barrier.promise;
  const pending = service.prepareBatch(e);
  await assert.rejects(service.prepareRemuxBatch(r), { code: 'BUSY' });
  assert.equal(service.snapshot().busy, true);
  barrier.release();
  await pending;
  assert.equal(service.snapshot().busy, false);
  assert.equal(remux.calls.length, 0);
});

test('global shutdown aborts both before either settles and closes both even after a failure', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const gate = deferred();
  encode.cancelGate = gate.promise;
  remux.cancelFailure = new Error('Remux cancellation diagnostic failed');
  const closing = service.closeOperationResources();
  assert.deepEqual(encode.calls, [['abort']]);
  assert.deepEqual(remux.calls, [['abort']]);
  assert.throws(() => service.selectWorkspace({ operation: 'encode' }), { code: 'SHUTTING_DOWN' });
  gate.release();
  await assert.rejects(closing, { message: 'Workspace shutdown was incomplete.' });
  assert.deepEqual(encode.calls, [['abort'], ['closed']]);
  assert.deepEqual(remux.calls, [['abort'], ['closed']]);
});

test('IPC scopes an explicit picker to an operation and retains the zero-argument channel', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const handlers = new Map();
  const entryUrl = 'app://encoder/index.html';
  const frame = { url: entryUrl };
  const webContents = { mainFrame: frame };
  const window = { webContents, isDestroyed: () => false };
  let calls = 0;
  const unregister = registerIpc({ ipcMain: {
    handle(channel, handler) { handlers.set(channel, handler); },
    removeHandler(channel) { handlers.delete(channel); },
  }, window, service, appearance: {}, entryUrl, dialog: {
    async showOpenDialog() { calls++; return { canceled: false, filePaths: ['fixture/folder'] }; },
  } });
  const event = { sender: webContents, senderFrame: frame };
  const pick = handlers.get('encoder:input-folder');
  const bad = await pick(event, { operation: 'arbitrary' });
  assert.equal(bad.error.code, 'INVALID_REQUEST');
  assert.equal(calls, 0);
  const scoped = await pick(event, { operation: 'remux' });
  const legacy = await pick(event);
  assert.match(scoped.value.id, /^remux-input-/);
  assert.match(legacy.value.id, /^encode-input-/);
  assert.equal(calls, 2);
  const focus = await handlers.get('encoder:select-workspace')(event, { operation: 'remux' });
  assert.equal(focus.value.workspace, 'remux');
  unregister.closeAdmission();
  await unregister.whenIdle();
  unregister();
});


test('a ready peer source remains protected when another workspace prepared that pathname as output', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  const e = await selectFolders(service, 'encode', 'encode');
  const r = await selectFolders(service, 'remux', 'remux');
  const planId = (await service.prepareBatch(e)).planId;
  await service.prepareRemuxBatch(r);
  const destination = 'F:\\Capture\\Studio walk.mp4';
  encode.plan = { entries: new Map([['encode-1', { destination }]]) };
  remux.plan = { reservedPaths: new Set([destination.toLowerCase()]) };
  assert.throws(() => service.startBatch({ planId, fileIds: ['encode-1'] }), { code: 'PROTECTED_SOURCE' });
  assert.equal(encode.state.phase, 'ready');
  assert.equal(remux.state.phase, 'ready');
});


test('native multiple file selection shares the chooser gate and stays in its operation', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux });
  let accepted, extension;
  remux.registerInputFiles = async (paths, extendPlanId) => {
    extension = extendPlanId;
    accepted = paths;
    return { id: 'remux-files-fixture', path: '2 chosen files', kind: 'files', count: 2 };
  };
  const handlers = new Map();
  const entryUrl = 'app://encoder/index.html', frame = { url: entryUrl }, webContents = { mainFrame: frame };
  const window = { webContents, isDestroyed: () => false };
  const opened = deferred(), respond = deferred();
  const unregister = registerIpc({ ipcMain: {
    handle(channel, handler) { handlers.set(channel, handler); },
    removeHandler(channel) { handlers.delete(channel); },
  }, window, service, appearance: {}, entryUrl, dialog: {
    async showOpenDialog(_, options) { opened.release(options); return respond.promise; },
  } });
  const event = { sender: webContents, senderFrame: frame };
  const pick = handlers.get('encoder:input-files');
  assert.equal((await pick(event)).error.code, 'INVALID_REQUEST');
  assert.equal((await pick(event, { operation: 'other' })).error.code, 'INVALID_REQUEST');
  const extendPlanId = 'e738ca28-e2b3-420e-806e-65419ac89319';
  for (const extra of [{ extendPlanId, paths: ['fake'] }, { extendPlanId: undefined },
    { extendPlanId: 'not an id' }, { extendPlanId: [extendPlanId] }]) {
    assert.equal((await pick(event, { operation: 'remux', ...extra })).error.code, 'INVALID_REQUEST');
  }
  const selection = pick(event, { operation: 'remux', extendPlanId });
  assert.deepEqual((await opened.promise).properties, ['openFile', 'multiSelections']);
  assert.equal((await handlers.get('encoder:output-folder')(event, { operation: 'encode' })).error.code, 'BUSY');
  respond.release({ canceled: false, filePaths: ['fixture/selected-one', 'fixture/selected-two'] });
  assert.deepEqual((await selection).value, { id: 'remux-files-fixture', path: '2 chosen files', kind: 'files', count: 2 });
  assert.deepEqual(accepted, ['fixture/selected-one', 'fixture/selected-two']);
  assert.equal(extension, extendPlanId);
  assert.equal(encode.calls.length, 0);
  unregister();
});


for (const [first, second] of [['encode', 'remux'], ['remux', 'encode']]) {
  test(`mixed workflow starts ${second} before ${first} settles and cancels only the requested ID`, async () => {
    const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
    const storage = { closeAdmission() {}, async close() {} };
    const service = new WorkspaceCoordinator({ encode, remux, storage });
    const E = await selectFolders(service, 'encode', 'encode');
    const R = await selectFolders(service, 'remux', 'remux');
    encode.workspaceWriteClaims = () => [{ source: 'source/harbor.mkv', destination: 'output/Harbor-encoded.mkv', identity: '1:21' }];
    remux.workspaceWriteClaims = () => [{ source: 'source/studio.mkv', destination: 'output/Studio.mp4', identity: '1:22' }];
    encode.workspaceCanPrepare = () => true;
    let e;
    if (first === 'encode') {
      e = (await service.prepareBatch(E)).workspaces.encode;
      service.startBatch({ planId: e.planId });
    }
    const r = (await service.prepareRemuxBatch(R)).workspaces.remux;
    service.startBatch({ planId: r.planId });
    if (first === 'remux') {
      e = (await service.prepareBatch(E)).workspaces.encode;
      service.startBatch({ planId: e.planId });
    }
    assert.deepEqual(service.snapshot().activeOperations, ['encode', 'remux']);
    const after = await service.cancelBatch({ batchId: r.batchId });
    assert.deepEqual(after.activeOperations, ['encode']);
    assert.equal(after.workspaces.encode.batchId, e.batchId);
    assert.equal(after.workspaces.remux.phase, 'cancelled');
    assert.equal(encode.calls.some(call => call[0] === 'cancelled'), false);
    await service.closeOperationResources();
  });
}

test('mixed start refuses canonical aliases, source and destination crossings, and duplicate outputs', async () => {
  const encode = new ControlledLane('encode'), remux = new ControlledLane('remux');
  const service = new WorkspaceCoordinator({ encode, remux, storage: { closeAdmission() {}, async close() {} } });
  const e = (await service.prepareBatch(await selectFolders(service, 'encode', 'encode'))).workspaces.encode;
  const r = (await service.prepareRemuxBatch(await selectFolders(service, 'remux', 'remux'))).workspaces.remux;
  encode.workspaceWriteClaims = () => [{ source: 'source/harbor.mkv', destination: 'output/Harbor-encoded.mkv', identity: '1:21' }];
  service.startBatch({ planId: e.planId });
  for (const entry of [
    { source: 'alias.mkv', destination: 'output/Studio.mp4', identity: '1:21', error: 'PROTECTED_SOURCE' },
    { source: 'OUTPUT/harbor-encoded.mkv', destination: 'output/Studio.mp4', identity: '1:22', error: 'PROTECTED_SOURCE' },
    { source: 'Studio.mkv', destination: 'SOURCE/Harbor.mkv', identity: '1:22', error: 'PROTECTED_SOURCE' },
    { source: 'Studio.mkv', destination: 'OUTPUT/harbor-encoded.MKV', identity: '1:22', error: 'OUTPUT_CONFLICT' },
  ]) {
    remux.workspaceWriteClaims = () => [entry];
    assert.throws(() => service.startBatch({ planId: r.planId }), { code: entry.error });
    assert.deepEqual(service.snapshot().activeOperations, ['encode']);
  }
  assert.equal(remux.calls.some(call => call[0] === 'started'), false);
  await service.closeOperationResources();
});

async function readyEncodeDraftFixture(t, { storage = { closeAdmission() {}, async close() {} }, remuxOverlap = true } = {}) {
  const parent = await fs.realpath(os.tmpdir());
  const stateDir = await fs.mkdtemp(path.join(parent, 'coordinated-draft-overlap-'));
  t.after(() => fs.rm(stateDir, { recursive: true, force: true }));
  const encode = new EncoderService({
    ffmpeg: 'fixture-ffmpeg.exe', ffprobe: 'fixture-ffprobe.exe', stateDir,
    run: () => assert.fail('Draft overlap fixture must not start any media tool.'),
  });
  const remux = new ControlledLane('remux');
  remux.plan = { output: path.join(stateDir, 'remux-output') };
  if (remuxOverlap) {
    remux.workspaceWriteClaims = () => [{ source: 'remux/source.mkv', destination: 'remux/output.mp4', identity: '7:71' }];
  }
  encode.capabilityResult = {
    profiles: PROFILES.map(profile => ({ ...profile, available: true })),
    recipes: ARCHIVE_RECIPES.map(recipe => ({ ...recipe, available: true })),
    versions: {},
  };
  const app = await encode.getAppSettings();
  const draft = new OperationDraft({ operation: 'encode', appDefaults: app.defaults, appDefaultsRevision: app.revision });
  const fileReady = randomUUID(), fileAmbiguous = randomUUID(), fileGenerated = randomUUID();
  draft.addSources([fileReady, fileAmbiguous, fileGenerated].map(fileId => ({ fileId, identityRevision: 0 })));
  const initialSettings = { profileId: 'h265-cpu', preset: 'slow', quality: 25 };
  const planId = randomUUID();
  encode.plan = {
    operation: 'encode', id: planId, input: path.join(stateDir, 'encode-input'), output: path.join(stateDir, 'encode-output'),
    settings: initialSettings, sameFolder: false, draft,
    entries: new Map(), baseline: new Map(), reservedPaths: new Set(), reservedIdentities: new Set(),
    overrides: new Map(), ambiguities: new Map(), generated: new Map(), reencodeAuthorizations: new Map(),
    encodePreservationGrants: new Map(), encodePreservationCandidates: new Map(), encodingSettingsStale: false,
  };
  encode.state = {
    ...encode.state, operation: 'encode', phase: 'ready', planId, batchId: randomUUID(),
    settings: initialSettings, operationDraft: draft.snapshot(), encodingSettingsStale: false,
    items: [
      { id: fileReady, name: 'clip.mkv', outputName: 'clip_H265-CPU.mkv', status: 'ready', reason: '', reencodeAuthorized: false },
      { id: fileAmbiguous, name: 'legacy_H265-CPU.mkv', outputName: 'legacy_H265-CPU_H265-CPU.mkv', status: 'ambiguous', reason: '', reencodeAuthorized: false },
      { id: fileGenerated, name: 'prior_H265-CPU.mkv', outputName: 'prior_H265-CPU_H265-CPU.mkv', status: 'generated', reason: '', origin: { kind: 'generated' }, reencodeAuthorized: false },
    ],
  };
  const draftCalls = [];
  let draftGate = null;
  encode.reprepareDraft = async () => {
    draftCalls.push(['reprepareDraft', encode.plan.settings.profileId, encode.plan.draft.snapshot().revision]);
    encode.state.phase = 'preparing';
    encode.emitState();
    if (draftGate) await draftGate;
    encode.plan.id = randomUUID();
    encode.state.planId = encode.plan.id;
    encode.state.settings = encode.plan.settings;
    encode.state.operationDraft = encode.plan.draft.snapshot();
    encode.state.phase = 'ready';
    encode.emitState();
    return encode.snapshot();
  };
  encode.treatAsOriginal = async request => {
    assert.equal(request.planId, encode.plan.id);
    draftCalls.push(['treatAsOriginal', request.fileId]);
    encode.state.phase = 'preparing';
    encode.emitState();
    const item = encode.state.items.find(entry => entry.id === request.fileId);
    item.status = 'ready';
    encode.state.phase = 'ready';
    encode.emitState();
    return encode.snapshot();
  };
  encode.reencodeOutputs = async request => {
    assert.equal(request.planId, encode.plan.id);
    draftCalls.push(['reencodeOutputs', ...request.fileIds]);
    encode.state.phase = 'preparing';
    encode.emitState();
    for (const fileId of request.fileIds) {
      const item = encode.state.items.find(entry => entry.id === fileId);
      item.status = 'ready';
      item.reencodeAuthorized = true;
    }
    encode.state.phase = 'ready';
    encode.emitState();
    return encode.snapshot();
  };
  encode.setEncodePreservationDecisions = async request => {
    draftCalls.push(['setEncodePreservationDecisions', request.planId]);
    return encode.snapshot();
  };
  const service = new WorkspaceCoordinator({ encode, remux, storage });
  return {
    encode, remux, service, stateDir, draftCalls, files: { fileReady, fileAmbiguous, fileGenerated },
    setDraftGate(promise) { draftGate = promise; },
    restart: () => new Preferences({ directory: stateDir }).load(),
  };
}

test('ready ordinary Encode draft edits overlap a running Remux without disturbing it and persist preferences', async t => {
  const { encode, remux, service, draftCalls, files, setDraftGate, restart } = await readyEncodeDraftFixture(t);
  const remuxReady = (await service.prepareRemuxBatch(await selectFolders(service, 'remux', 'peer'))).workspaces.remux;
  service.startBatch({ planId: remuxReady.planId });
  const frozenRunning = remux.snapshot();
  assert.deepEqual(service.snapshot().activeOperations, ['remux']);

  const currentDraft = () => {
    const view = service.snapshot().workspaces.encode;
    return { planId: view.planId, draftId: view.operationDraft.id, revision: view.operationDraft.revision };
  };

  // 1. Resolution change (rememberEncodeResolution + updateBatchOperationDefaults) with in-flight exclusivity check.
  assert.equal((await service.rememberEncodeResolution({ resolution: '1080' })).persisted, true);
  const hold = deferred();
  setDraftGate(hold.promise);
  const pendingResolution = service.updateBatchOperationDefaults({ ...currentDraft(), overrides: { resolution: '1080' } });
  try {
    assert.equal(service.busy, true);
    assert.equal(service.needsCloseConfirmation, true);
    assert.deepEqual(service.snapshot().activeOperations, ['encode', 'remux']);
    await assert.rejects(service.saveSettings(archiveSettings), { code: 'BUSY' });
    await assert.rejects(service.forgetPreferences(), { code: 'BUSY' });
    assert.throws(() => service.startBatch({ planId: encode.state.planId, fileIds: [files.fileReady] }), { code: 'BUSY' });
  } finally {
    setDraftGate(null);
    hold.release();
  }
  const afterResolution = (await pendingResolution).workspaces.encode;
  assert.equal(afterResolution.phase, 'ready');
  assert.equal(afterResolution.operationDraft.batchDefaults.values.resolution, '1080');
  assert.deepEqual(remux.snapshot(), frozenRunning);
  assert.deepEqual(service.snapshot().activeOperations, ['remux']);

  // 2. Per-file operation override (updateFileOperations).
  const afterFileEdit = (await service.updateFileOperations({
    ...currentDraft(), fileIds: [files.fileReady], overrides: { resolution: '720' },
  })).workspaces.encode;
  assert.equal(afterFileEdit.operationDraft.files.find(file => file.fileId === files.fileReady).request.resolution, '720');
  assert.deepEqual(remux.snapshot(), frozenRunning);

  // 3. Apply App Settings defaults to batch (applyAppDefaultsToBatch).
  const afterDefaults = (await service.applyAppDefaultsToBatch({
    ...currentDraft(), resetFileOverrides: false,
  })).workspaces.encode;
  assert.equal(afterDefaults.operationDraft.batchDefaults.values.resolution, 'source');
  assert.equal(afterDefaults.operationDraft.files.find(file => file.fileId === files.fileReady).request.resolution, '720');
  assert.deepEqual(remux.snapshot(), frozenRunning);

  // 4. Ambiguous file permission (treatAsOriginal) and generated-output re-encode (reencodeOutputs).
  const afterOriginal = (await service.treatAsOriginal({ planId: currentDraft().planId, fileId: files.fileAmbiguous })).workspaces.encode;
  assert.equal(afterOriginal.items.find(item => item.id === files.fileAmbiguous).status, 'ready');
  const afterReencode = (await service.reencodeOutputs({ planId: currentDraft().planId, fileIds: [files.fileGenerated] })).workspaces.encode;
  assert.equal(afterReencode.items.find(item => item.id === files.fileGenerated).reencodeAuthorized, true);
  assert.deepEqual(remux.snapshot(), frozenRunning);

  // 5. Archive Quality / CQ / preset edits + reprepareEncodingSettings (after saveSettings rotates planId).
  assert.equal((await service.saveSettings(archiveSettings)).persisted, true);
  assert.equal(service.snapshot().workspaces.encode.encodingSettingsStale, true);
  const afterArchive = (await service.reprepareEncodingSettings({ ...currentDraft(), settings: archiveSettings })).workspaces.encode;
  assert.equal(afterArchive.encodingSettingsStale, false);
  assert.deepEqual(afterArchive.settings, archiveSettings);
  assert.deepEqual(remux.snapshot(), frozenRunning);

  // 6. Tested Default reset + reprepare, then customized Archive CQ/preset + reprepare.
  const nvidiaProfile = PROFILES.find(profile => profile.id === 'h265-nvidia');
  const testedDefault = { profileId: 'h265-nvidia', preset: nvidiaProfile.defaultPreset, quality: nvidiaProfile.quality.default };
  assert.equal((await service.resetProfile({ profileId: 'h265-nvidia' })).persisted, true);
  const afterReset = (await service.reprepareEncodingSettings({ ...currentDraft(), settings: testedDefault })).workspaces.encode;
  assert.deepEqual(afterReset.settings, testedDefault);

  const editedArchive = { ...archiveSettings, preset: 'p6', quality: 27 };
  assert.equal((await service.saveSettings(editedArchive)).persisted, true);
  const afterEdited = (await service.reprepareEncodingSettings({ ...currentDraft(), settings: editedArchive })).workspaces.encode;
  assert.deepEqual(afterEdited.settings, editedArchive);
  assert.equal(afterEdited.operationDraft.files.find(file => file.fileId === files.fileReady).request.resolution, '720');
  assert.deepEqual(remux.snapshot(), frozenRunning);
  assert.deepEqual(service.snapshot().activeOperations, ['remux']);
  assert.ok(draftCalls.some(call => call[0] === 'treatAsOriginal'));
  assert.ok(draftCalls.some(call => call[0] === 'reencodeOutputs'));

  // 7. Persisted preferences survive restart and running Remux cancels cleanly by its original batchId.
  const restored = await restart();
  assert.deepEqual(restored.settingsByProfile['h265-nvidia'], { preset: 'p6', quality: 27, recipeId: ARCHIVE_RECIPE.id });
  assert.equal(restored.encodeResolution, '1080');
  const cancelled = await service.cancelBatch({ batchId: remuxReady.batchId });
  assert.equal(cancelled.workspaces.remux.phase, 'cancelled');
  assert.equal(cancelled.workspaces.encode.phase, 'ready');
  await service.closeOperationResources();
});

test('Encode draft overlap keeps exclusive, vendor, uncached, preparing-Remux, storage, stage and running-Encode guards', async t => {
  const { encode, remux, service, draftCalls, files } = await readyEncodeDraftFixture(t);
  const currentDraft = () => {
    const view = service.snapshot().workspaces.encode;
    return { planId: view.planId, draftId: view.operationDraft.id, revision: view.operationDraft.revision };
  };
  const allOrdinaryDraftEdits = (settings = archiveSettings) => [
    () => service.updateBatchOperationDefaults({ ...currentDraft(), overrides: { resolution: '1080' } }),
    () => service.reprepareEncodingSettings({ ...currentDraft(), settings }),
    () => service.updateFileOperations({ ...currentDraft(), fileIds: [files.fileReady], overrides: { resolution: '720' } }),
    () => service.applyAppDefaultsToBatch({ ...currentDraft(), resetFileOverrides: false }),
    () => service.treatAsOriginal({ planId: currentDraft().planId, fileId: files.fileAmbiguous }),
    () => service.reencodeOutputs({ planId: currentDraft().planId, fileIds: [files.fileGenerated] }),
  ];

  // 1. While Remux is preparing (not yet running): preferences work, all draft edits fail BUSY.
  const remuxFolders = await selectFolders(service, 'remux', 'peer');
  const holdPrepare = deferred(), enteredPrepare = deferred();
  const basePrepare = remux.prepareRemuxBatch.bind(remux);
  remux.prepareGate = holdPrepare.promise;
  remux.prepareRemuxBatch = async request => {
    const pending = basePrepare(request);
    enteredPrepare.release();
    return pending;
  };
  const preparing = service.prepareRemuxBatch(remuxFolders);
  await enteredPrepare.promise;
  try {
    assert.equal((await service.saveSettings(archiveSettings)).persisted, true);
    assert.equal((await service.rememberEncodeResolution({ resolution: '1080' })).persisted, true);
    assert.equal((await service.resetProfile({ profileId: 'h265-nvidia' })).persisted, true);
    for (const runEdit of allOrdinaryDraftEdits()) await assert.rejects(runEdit, { code: 'BUSY' });
    await assert.rejects(service.setEncodePreservationDecisions({ ...currentDraft(), decisionIds: [] }), { code: 'BUSY' });
    assert.equal(draftCalls.length, 0);
  } finally { holdPrepare.release(); }
  const remuxReady = (await preparing).workspaces.remux;

  // 2. While Remux is running: setEncodePreservationDecisions stays exclusive; vendor/unknown/accessor/uncached/native/stage stay blocked.
  encode.plan.encodingSettingsStale = false;
  encode.state.encodingSettingsStale = false;
  service.startBatch({ planId: remuxReady.planId });
  const frozenRunning = remux.snapshot();

  await assert.rejects(service.setEncodePreservationDecisions({ ...currentDraft(), decisionIds: ['decision-1'] }), { code: 'BUSY' });
  for (const profileId of ['h265-amf', 'h265-qsv', 'unknown-profile']) {
    await assert.rejects(service.reprepareEncodingSettings({
      ...currentDraft(), settings: { profileId, preset: 'balanced', quality: 26 },
    }), { code: 'BUSY' });
  }
  await assert.rejects(service.reprepareEncodingSettings({ ...currentDraft() }), { code: 'BUSY' });
  let getterInvoked = 0;
  const accessorRequest = Object.defineProperty({ ...currentDraft() }, 'settings', {
    enumerable: true, get() { getterInvoked++; return archiveSettings; },
  });
  await assert.rejects(service.reprepareEncodingSettings(accessorRequest), { code: 'BUSY' });
  assert.equal(getterInvoked, 0);

  // Vendor or unknown profile on the existing Encode plan blocks non-settings draft edits.
  const savedSettings = encode.plan.settings;
  for (const profileId of ['h265-amf', 'unknown-profile']) {
    encode.plan.settings = { profileId, preset: 'balanced', quality: 26 };
    for (const runEdit of [
      () => service.updateBatchOperationDefaults({ ...currentDraft(), overrides: { resolution: '1080' } }),
      () => service.updateFileOperations({ ...currentDraft(), fileIds: [files.fileReady], overrides: { resolution: '720' } }),
      () => service.applyAppDefaultsToBatch({ ...currentDraft(), resetFileOverrides: false }),
      () => service.treatAsOriginal({ planId: currentDraft().planId, fileId: files.fileAmbiguous }),
      () => service.reencodeOutputs({ planId: currentDraft().planId, fileIds: [files.fileGenerated] }),
    ]) await assert.rejects(runEdit, { code: 'BUSY' });
  }
  encode.plan.settings = savedSettings;

  // Uncached capabilities block all ordinary draft edits while Remux runs.
  const savedCapabilities = encode.capabilityResult;
  encode.capabilityResult = null;
  for (const runEdit of allOrdinaryDraftEdits()) await assert.rejects(runEdit, { code: 'BUSY' });
  encode.capabilityResult = savedCapabilities;

  // Native-encode plans cannot overlap Remux on any draft edit.
  encode.plan.operation = 'native-encode';
  for (const runEdit of allOrdinaryDraftEdits()) await assert.rejects(runEdit, { code: 'BUSY' });
  encode.plan.operation = 'encode';

  // Peer stage folder protection still applies to overlapping draft edits.
  const savedInput = encode.plan.input;
  encode.plan.input = path.join(remux.plan.output, '.ffmpeg-encoder-stage1');
  await assert.rejects(service.updateBatchOperationDefaults({ ...currentDraft(), overrides: { resolution: '1080' } }), { code: 'PROTECTED_SOURCE' });
  encode.plan.input = savedInput;

  // When Encode itself is running, all draft edits and preference saves fail BUSY.
  encode.state.phase = 'running';
  for (const runEdit of allOrdinaryDraftEdits()) await assert.rejects(runEdit, { code: 'BUSY' });
  await assert.rejects(service.saveSettings(archiveSettings), { code: 'BUSY' });
  await assert.rejects(service.rememberEncodeResolution({ resolution: '720' }), { code: 'BUSY' });
  await assert.rejects(service.resetProfile({ profileId: 'h265-nvidia' }), { code: 'BUSY' });
  encode.state.phase = 'ready';

  assert.equal(draftCalls.length, 0);
  assert.deepEqual(remux.snapshot(), frozenRunning);
  await service.closeOperationResources();

  // 3. Without storage or without Remux overlap write claims, ordinary draft edits still fail BUSY.
  for (const options of [{ storage: null, remuxOverlap: true }, { remuxOverlap: false }]) {
    const isolated = await readyEncodeDraftFixture(t, options);
    const ready = (await isolated.service.prepareRemuxBatch(await selectFolders(isolated.service, 'remux', 'peer'))).workspaces.remux;
    isolated.service.startBatch({ planId: ready.planId });
    const view = isolated.service.snapshot().workspaces.encode;
    const base = { planId: view.planId, draftId: view.operationDraft.id, revision: view.operationDraft.revision };
    await assert.rejects(isolated.service.updateBatchOperationDefaults({ ...base, overrides: { resolution: '1080' } }), { code: 'BUSY' });
    await assert.rejects(isolated.service.reprepareEncodingSettings({ ...base, settings: archiveSettings }), { code: 'BUSY' });
    await assert.rejects(isolated.service.updateFileOperations({ ...base, fileIds: [isolated.files.fileReady], overrides: { resolution: '720' } }), { code: 'BUSY' });
    await assert.rejects(isolated.service.applyAppDefaultsToBatch({ ...base, resetFileOverrides: false }), { code: 'BUSY' });
    await assert.rejects(isolated.service.treatAsOriginal({ planId: base.planId, fileId: isolated.files.fileAmbiguous }), { code: 'BUSY' });
    await assert.rejects(isolated.service.reencodeOutputs({ planId: base.planId, fileIds: [isolated.files.fileGenerated] }), { code: 'BUSY' });
    assert.equal(isolated.draftCalls.length, 0);
    await isolated.service.closeOperationResources();
  }
});

test('Encode selection only affects a future intake and accepts one exact boolean', async t => {
  const { service, restart } = await readyEncodeDraftFixture(t);
  const draft = service.snapshot().workspaces.encode;
  let read = false;
  for (const request of [null, true, {includePreviousOutputs: 1}, {includePreviousOutputs: true, fileIds: []},
    {get includePreviousOutputs() { read = true; return true; }}]) {
    await assert.rejects(service.rememberEncodeSelection(request), { code: 'INVALID_REQUEST' });
  }
  assert.equal(read, false);
  const saved = await service.rememberEncodeSelection({ includePreviousOutputs: true });
  assert.ok(saved.persisted && saved.includePreviousOutputs);
  assert.equal((await restart()).includePreviousOutputs, true);
  assert.deepEqual(service.snapshot().workspaces.encode, draft);
});
