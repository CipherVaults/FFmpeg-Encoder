'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerIpc } = require('../src/ipc.cjs');
const { WorkspaceCoordinator } = require('../src/workspace-coordinator.cjs');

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
  let accepted;
  remux.registerInputFiles = async paths => {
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
  const selection = pick(event, { operation: 'remux' });
  assert.deepEqual((await opened.promise).properties, ['openFile', 'multiSelections']);
  assert.equal((await handlers.get('encoder:output-folder')(event, { operation: 'encode' })).error.code, 'BUSY');
  respond.release({ canceled: false, filePaths: ['fixture/selected-one', 'fixture/selected-two'] });
  assert.deepEqual((await selection).value, { id: 'remux-files-fixture', path: '2 chosen files', kind: 'files', count: 2 });
  assert.deepEqual(accepted, ['fixture/selected-one', 'fixture/selected-two']);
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
