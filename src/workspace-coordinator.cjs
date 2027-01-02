'use strict';

const { EventEmitter } = require('node:events');
const path = require('node:path');

const OPERATIONS = Object.freeze(['encode', 'remux']);
const ENCODE_OVERLAP_DRAFTS = new Set([
  'updateFileOperations', 'updateBatchOperationDefaults', 'applyAppDefaultsToBatch',
  'reprepareEncodingSettings', 'treatAsOriginal', 'reencodeOutputs',
]);

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function operationOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
      || Reflect.ownKeys(value).length !== 1) {
    throw failure('INVALID_REQUEST', 'Select an Encode or Remux workspace.');
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, 'operation');
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value') || !OPERATIONS.includes(descriptor.value)) {
    throw failure('INVALID_REQUEST', 'Select an Encode or Remux workspace.');
  }
  return descriptor.value;
}

function callAll(owners, method) {
  return owners.map(owner => {
    try { return Promise.resolve(owner[method]()); }
    catch (error) { return Promise.reject(error); }
  });
}

async function settleAll(work, message) {
  const outcomes = await Promise.allSettled(work);
  const failures = outcomes.filter(outcome => outcome.status === 'rejected').map(outcome => outcome.reason);
  if (failures.length) throw new AggregateError(failures, message);
}

class WorkspaceCoordinator extends EventEmitter {
  #lanes;
  #foreground = 'encode';
  #revision = 0;
  #pending = new Set();
  #maintenance = false;
  #encodePreferenceTail = null;
  #closed = false;
  #cancelling;
  #resources;
  #toolPool;
  #storage;
  #running = new Map();
  #legacyFolders = new Map();
  #scopedFolders = new Map();

  constructor({ encode, remux, toolPool = null, storage = null }) {
    super();
    if (!encode || !remux || encode === remux) {
      throw new TypeError('Distinct main-owned Encode and Remux services are required.');
    }
    this.#lanes = { encode, remux };
    this.#toolPool = toolPool;
    this.#storage = storage;
    for (const lane of Object.values(this.#lanes)) lane.on('update', () => this.#publish());
  }

  get busy() {
    return this.#maintenance || this.#encodePreferenceTail !== null
      || this.#pending.size > 0 || Object.values(this.#lanes).some(lane => lane.busy);
  }

  get needsCloseConfirmation() {
    return this.#pending.size > 0 || Object.values(this.#lanes).some(lane => lane.busy)
      || Boolean(this.#maintenance && this.#maintenance !== 'forgetPreferences');
  }

  get admissionClosed() { return this.#closed; }

  snapshot() {
    const workspaces = Object.fromEntries(OPERATIONS.map(operation => {
      const local = this.#lanes[operation].snapshot();
      return [operation, { ...local, operation: operation === 'remux' ? 'remux' : local.operation || 'encode' }];
    }));
    return { ...workspaces[this.#foreground], revision: this.#revision, workspace: this.#foreground,
      busy: this.busy, activeOperations: OPERATIONS.filter(operation => this.#lanes[operation].busy), workspaces };
  }

  #publish() {
    for (const operation of this.#running.keys()) {
      if (!this.#lanes[operation].busy) this.#running.delete(operation);
    }
    this.#revision++;
    this.emit('update', this.snapshot());
  }

  #requireOpen() {
    if (this.#closed) throw failure('SHUTTING_DOWN', 'The application is closing.');
  }

  #requireWorkspace(operation) {
    this.#requireOpen();
    if (this.#maintenance || this.#encodePreferenceTail || this.#pending.has(operation)) {
      throw failure('BUSY', 'Wait for the current workspace request and cleanup to finish.');
    }
    this.#lanes[operation].requireIdle();
  }

  #requireMediaSlot(operation, overlap = false) {
    this.#requireWorkspace(operation);
    const peer = operation === 'encode' ? 'remux' : 'encode';
    const lane = this.#lanes[peer];
    const continuing = this.#storage && overlap && this.#running.get(peer)?.overlap && lane.state.phase === 'running';
    if (this.#pending.has(peer) || lane.busy && !continuing || lane.preferenceMutation || lane.nativeMediaSlot || lane.nativeFileRuntime) {
      throw failure('BUSY', 'Wait for the other operation and its cleanup to finish.');
    }
  }

  #protectActiveFiles(operation, claims) {
    const peer = this.#running.get(operation === 'encode' ? 'remux' : 'encode');
    if (!peer?.overlap || !claims) return;
    // Stage names are implementation-owned. These comparisons cover the
    // chosen canonical sources, hard-linked aliases and final output names.
    const peerSources = new Set(peer.overlap.map(entry => entry.source.toLowerCase()));
    const peerIdentities = new Set(peer.overlap.map(entry => entry.identity));
    const peerDestinations = new Set(peer.overlap.map(entry => entry.destination.toLowerCase()));
    for (const entry of claims) {
      const source = entry.source.toLowerCase();
      const destination = entry.destination.toLowerCase();
      if (peerSources.has(source) || peerIdentities.has(entry.identity) || peerDestinations.has(source) || peerSources.has(destination)) {
        throw failure('PROTECTED_SOURCE', 'The selected source is already in use by the other workspace.');
      }
      if (peerDestinations.has(destination)) throw failure('OUTPUT_CONFLICT', 'The selected output is already reserved by the other workspace.');
    }
  }

  #protectStagePaths(operation, paths) {
    const peer = this.#lanes[operation === 'encode' ? 'remux' : 'encode'];
    if (peer.state.phase !== 'running' || typeof peer.plan?.output !== 'string') return;
    for (const ownedPath of paths) {
      if (typeof ownedPath !== 'string') continue;
      const relative = path.relative(peer.plan.output, ownedPath);
      if (relative.split(path.sep)[0].toLowerCase().startsWith('.ffmpeg-encoder-')) {
        throw failure('PROTECTED_SOURCE', 'Select a folder outside the other workspace’s temporary output.');
      }
    }
  }

  #protectStageFolder(operation, request) {
    const local = this.#lanes[operation];
    if (!local.folders) return;
    this.#protectStagePaths(operation, ['inputFolderId', 'outputFolderId']
      .map(field => local.folders.get(Object.getOwnPropertyDescriptor(request, field)?.value)?.path));
  }

  requireIdle(selector) {
    if (selector !== undefined) return this.#requireWorkspace(operationOf(selector));
    this.#requireOpen();
    if (this.busy) throw failure('BUSY', 'Wait for the current operation and cleanup to finish.');
    for (const lane of Object.values(this.#lanes)) lane.requireIdle();
  }

  selectWorkspace(selector) {
    const operation = operationOf(selector);
    this.#requireOpen();
    if (this.#foreground !== operation) {
      this.#foreground = operation;
      this.#publish();
    }
    return this.snapshot();
  }

  #retainLegacyFolder(role, issued, operation, explicit = false) {
    const old = this.#legacyFolders.get(role);
    if (old?.operation === operation || !explicit) this.#legacyFolders.delete(role);
    if (!explicit && typeof issued?.id === 'string' && issued.available !== false) {
      this.#legacyFolders.set(role, { id: issued.id, operation, imported: new Map() });
    }
  }

  async registerFolder(folder, role, selector) {
    const operation = selector === undefined ? this.#foreground : operationOf(selector);
    if (!['input', 'output'].includes(role)) throw failure('INVALID_FOLDER', 'Invalid folder role.');
    if (selector === undefined) this.requireIdle();
    else this.#requireWorkspace(operation);
    const result = await this.#lanes[operation].registerFolder(folder, role);
    if (selector !== undefined) this.#scopedFolders.set(operation + role, result.id);
    else this.#scopedFolders.delete(operation + role);
    this.#retainLegacyFolder(role, result, operation, selector !== undefined);
    return result;
  }

  async registerInputFiles(paths, selector, extension) {
    const operation = operationOf(selector);
    this.#requireWorkspace(operation);
    const result = await this.#lanes[operation].registerInputFiles(paths, extension);
    this.#scopedFolders.set(operation + 'input', result.id);
    this.#retainLegacyFolder('input', result, operation, true);
    return result;
  }

  async getPreferences() {
    const operation = this.#foreground;
    const result = await this.#lanes[operation].getPreferences();
    for (const role of ['input', 'output']) {
      const folder = result[role + 'Folder'];
      const existing = this.#legacyFolders.get(role);
      if (folder?.id && !existing && this.#scopedFolders.get(operation + role) !== folder.id) {
        this.#retainLegacyFolder(role, folder, operation);
      }
    }
    return result;
  }

  async #foldersFor(operation, request) {
    const lane = this.#lanes[operation];
    const descriptors = Object.getOwnPropertyDescriptors(request);
    let translatedAny = false;
    for (const [role, legacy] of this.#legacyFolders) {
      const field = role + 'FolderId';
      if (Object.getOwnPropertyDescriptor(request, field)?.value !== legacy.id || legacy.operation === operation) continue;
      if (this.#scopedFolders.has(operation + role)) throw failure('INVALID_FOLDER', 'Choose the folder for this workspace.');
      const original = this.#lanes[legacy.operation].folders.get(legacy.id);
      if (!original || original.role !== role) throw failure('INVALID_FOLDER', 'Choose both folders again.');
      const translated = legacy.imported.get(operation);
      let id = translated?.id;
      if (!id || lane.folders.get(id) !== translated.entry) {
        if (translated) throw failure('INVALID_FOLDER', 'This workspace changed its folder selection. Choose both folders again.');
        const issued = await lane.registerFolder(original.path, role);
        if (this.#closed || this.#legacyFolders.get(role) !== legacy
            || this.#lanes[legacy.operation].folders.get(legacy.id) !== original) {
          throw failure('INVALID_FOLDER', 'The original folder selection changed.');
        }
        id = issued.id;
        legacy.imported.set(operation, { id, entry: lane.folders.get(id) });
      }
      // The lane still performs its normal complete request validation before
      // using the reissued ID. Do not turn malformed records into valid ones.
      descriptors[field].value = id;
      translatedAny = true;
    }
    return translatedAny ? Object.create(Object.getPrototypeOf(request), descriptors) : request;
  }

  async #prepare(operation, request, method) {
    // Ordinary Encode can prepare against observed capabilities in parallel.
    // First-time discovery and vendor probes still use the exclusive slot.
    const canPrepare = operation === 'remux' || this.#lanes.encode.workspaceCanPrepare?.(request);
    this.#requireMediaSlot(operation, canPrepare);
    if (request === null || typeof request !== 'object' || Array.isArray(request)
        || ![Object.prototype, null].includes(Object.getPrototypeOf(request))
        || Reflect.ownKeys(request).some(key => !Object.hasOwn(Object.getOwnPropertyDescriptor(request, key), 'value'))) {
      throw failure('INVALID_REQUEST', 'Invalid preparation request.');
    }
    this.#pending.add(operation);
    this.#foreground = operation;
    try {
      const internal = await this.#foldersFor(operation, request);
      this.#requireOpen();
      this.#protectStageFolder(operation, internal);
      await this.#lanes[operation][method](internal);
    } finally {
      this.#pending.delete(operation);
      this.#publish();
    }
    return this.snapshot();
  }

  prepareBatch(request) { return this.#prepare('encode', request, 'prepareBatch'); }
  prepareRemuxBatch(request) { return this.#prepare('remux', request, 'prepareRemuxBatch'); }

  #owner(request, property, code) {
    const value = request && typeof request === 'object' ? Object.getOwnPropertyDescriptor(request, property)?.value : undefined;
    if (typeof value !== 'string') throw failure(code, 'Review a current workspace before continuing.');
    const matches = OPERATIONS.filter(operation => this.#lanes[operation].snapshot()[property] === value);
    if (matches.length !== 1) throw failure(code, 'Review a current workspace before continuing.');
    return matches[0];
  }

  #protectPeerSources(operation, request) {
    const peer = operation === 'encode' ? this.#lanes.remux : this.#lanes.encode;
    const protectedPaths = peer.plan?.reservedPaths;
    if (!(protectedPaths instanceof Set) || peer.state.phase !== 'ready') return;
    const ids = Object.getOwnPropertyDescriptor(request, 'fileIds')?.value;
    if (!Array.isArray(ids)) return; // The lane reports its normal validation error.
    const entryMap = this.#lanes[operation].plan?.entries;
    for (const id of ids) {
      if (typeof id !== 'string') continue;
      const destination = entryMap?.get(id)?.destination;
      if (typeof destination === 'string' && protectedPaths.has(destination.toLowerCase())) {
        throw failure('PROTECTED_SOURCE', 'A selected destination is protected by the other workspace’s source snapshot.');
      }
    }
  }

  startBatch(request) {
    const operation = this.#owner(request, 'planId', 'STALE_PLAN');
    const lane = this.#lanes[operation];
    const overlap = this.#storage ? lane.workspaceWriteClaims?.(request) : null;
    this.#requireMediaSlot(operation, Boolean(overlap));
    this.#protectPeerSources(operation, request);
    this.#protectActiveFiles(operation, overlap);
    const previous = this.#foreground;
    this.#foreground = operation;
    this.#running.set(operation, { overlap });
    try { lane.startBatch(request); }
    catch (error) { this.#running.delete(operation); this.#foreground = previous; throw error; }
    return this.snapshot();
  }

  async cancelBatch(request) {
    const operation = this.#owner(request, 'batchId', 'STALE_BATCH');
    await this.#lanes[operation].cancelBatch(request);
    return this.snapshot();
  }

  #canOverlapDraft(operation, method, request) {
    if (method === 'setEncodePreservationDecisions') return false;
    if (operation === 'remux') return true;
    const lane = this.#lanes.encode;
    if (!ENCODE_OVERLAP_DRAFTS.has(method) || lane.plan?.operation !== 'encode') return false;
    // Match #prepare's observed-capability and ordinary-profile boundary.
    // Encode preservation decisions remain exclusive.
    const target = method === 'reprepareEncodingSettings' ? request : { settings: lane.plan.settings };
    return Boolean(lane.workspaceCanPrepare?.(target));
  }

  async #changeDraft(method, request) {
    const operation = this.#owner(request, 'planId', 'STALE_PLAN');
    const lane = this.#lanes[operation];
    this.#requireMediaSlot(operation, this.#canOverlapDraft(operation, method, request));
    this.#protectStagePaths(operation, [lane.plan?.input, lane.plan?.output]);
    this.#pending.add(operation);
    this.#foreground = operation;
    try { await lane[method](request); }
    finally {
      this.#pending.delete(operation);
      this.#publish();
    }
    return this.snapshot();
  }

  setRemuxOmissions(request) { return this.#changeDraft('setRemuxOmissions', request); }
  setRemuxAudioChoices(request) { return this.#changeDraft('setRemuxAudioChoices', request); }
  setEncodePreservationDecisions(request) { return this.#changeDraft('setEncodePreservationDecisions', request); }
  updateFileOperations(request) { return this.#changeDraft('updateFileOperations', request); }
  updateBatchOperationDefaults(request) { return this.#changeDraft('updateBatchOperationDefaults', request); }
  applyAppDefaultsToBatch(request) { return this.#changeDraft('applyAppDefaultsToBatch', request); }
  reprepareEncodingSettings(request) { return this.#changeDraft('reprepareEncodingSettings', request); }
  treatAsOriginal(request) { return this.#changeDraft('treatAsOriginal', request); }
  reencodeOutputs(request) { return this.#changeDraft('reencodeOutputs', request); }

  getEncodingDetails(request) {
    return this.#lanes[this.#owner(request, 'planId', 'STALE_PLAN')].getEncodingDetails(request);
  }

  async #manage(method, ...args) {
    this.requireIdle();
    this.#maintenance = method;
    try { return await this.#lanes.encode[method](...args); }
    finally {
      this.#maintenance = false;
      this.#publish();
    }
  }

  async #saveEncodePreference(method, request) {
    this.#requireOpen();
    const encode = this.#lanes.encode;
    const previous = this.#encodePreferenceTail;
    if (!previous) this.#requireWorkspace('encode');
    // This queue holds new workspace admission until the saves settle. Work
    // already owned by Remux uses its frozen plan and can keep running.
    const { promise, resolve, reject } = Promise.withResolvers();
    const tail = promise.catch(() => {});
    this.#encodePreferenceTail = tail;
    const start = () => {
      try {
        this.#requireOpen();
        resolve(encode[method](request));
      } catch (error) { reject(error); }
    };
    if (previous) void previous.then(start);
    else start();
    try { return await promise; }
    finally {
      if (this.#encodePreferenceTail === tail) this.#encodePreferenceTail = null;
      this.#publish();
    }
  }

  getCapabilities() {
    const encode = this.#lanes.encode;
    if (encode.capabilityResult || encode.state.phase === 'checking') return encode.getCapabilities();
    return this.#manage('getCapabilities');
  }

  refreshNativeBackends() { return this.#manage('refreshNativeBackends'); }
  selectNativeBackend(request) { return this.#manage('selectNativeBackend', request); }
  qualifyNativeBackend(request) { return this.#manage('qualifyNativeBackend', request); }
  getNativeBackendState() { return this.#lanes.encode.getNativeBackendState(); }
  acquireNativeMediaSlot(request) { return this.#lanes.encode.acquireNativeMediaSlot(request); }
  retainNativeInitialization(report) { return this.#lanes.encode.retainNativeInitialization(report); }

  saveSettings(request) { return this.#saveEncodePreference('saveSettings', request); }
  rememberEncodeResolution(request) { return this.#saveEncodePreference('rememberEncodeResolution', request); }
  rememberEncodeSelection(request) { return this.#saveEncodePreference('rememberEncodeSelection', request); }
  resetProfile(request) { return this.#saveEncodePreference('resetProfile', request); }
  clearInspectionCache() { return this.#manage('clearInspectionCache'); }
  async forgetPreferences() {
    this.requireIdle();
    this.#maintenance = 'forgetPreferences';
    try {
      const result = await this.#lanes.encode.forgetPreferences();
      this.#legacyFolders.clear();
      this.#scopedFolders.clear();
      const remote = this.#lanes.remux;
      remote.folders.clear();
      remote.rememberedFolders = { input: null, output: null };
      remote.invalidatePlan();
      return result;
    } finally {
      this.#maintenance = false;
      this.#publish();
    }
  }

  getRecipe(request) { return this.#lanes.encode.getRecipe(request); }
  getAppSettings() { return this.#lanes.encode.getAppSettings(); }
  saveAppSettings(request) { return this.#lanes.encode.saveAppSettings(request); }
  resetAppSettings(request) { return this.#lanes.encode.resetAppSettings(request); }
  getRuntimeInformation() { return this.#lanes.encode.getRuntimeInformation(); }

  initializeDiagnostics() { return this.#lanes.encode.initializeDiagnostics(); }
  closeDiagnostics(outcome) { return this.#lanes.encode.closeDiagnostics(outcome); }
  recordIncident(event, selector) {
    const operation = selector === undefined ? 'encode' : operationOf(selector);
    return this.#lanes[operation].recordIncident({ batchId: undefined, planId: undefined, ...event });
  }
  getDiagnosticHistory(request) { return this.#lanes.encode.getDiagnosticHistory(request); }
  getDiagnosticRecord(request) { return this.#lanes.encode.getDiagnosticRecord(request); }
  getDiagnosticExport(request) { return this.#lanes.encode.getDiagnosticExport(request); }
  openCompletedOutput(request) { return this.#lanes[this.#foreground].openCompletedOutput(request); }

  closeAdmission() {
    this.#closed = true;
    this.#toolPool?.closeAdmission();
    this.#storage?.closeAdmission();
    for (const lane of Object.values(this.#lanes)) lane.closeAdmission();
  }

  cancelCurrent() {
    if (!this.#cancelling) {
      // Invoke both owners immediately, before an incident write can wait on disk.
      this.#cancelling = settleAll(callAll(Object.values(this.#lanes), 'cancelCurrent'),
        'Workspace cancellation did not fully settle.').then(() => this.snapshot())
        .finally(() => { this.#cancelling = null; });
    }
    return this.#cancelling;
  }

  closeOperationResources() {
    this.closeAdmission();
    this.#resources ||= (async () => {
      const failures = [];
      try { await this.cancelCurrent(); }
      catch (error) { failures.push(error); }
      await this.#encodePreferenceTail;
      try {
        await settleAll(callAll(Object.values(this.#lanes), 'closeOperationResources'), 'Workspace resources did not fully close.');
      } catch (error) { failures.push(error); }
      try { await this.#storage?.close(); }
      catch (error) { failures.push(error); }
      try { await this.#toolPool?.close(); }
      catch (error) { failures.push(error); }
      if (failures.length) throw new AggregateError(failures, 'Workspace shutdown was incomplete.');
    })();
    return this.#resources;
  }
}

module.exports = { WorkspaceCoordinator };

