'use strict';

const { createHash } = require('node:crypto');
const { EncoderService } = require('./encoder-service.cjs');
const { WorkspaceCoordinator } = require('./workspace-coordinator.cjs');
const { WorkspaceToolPool } = require('./workspace-tool-pool.cjs');
const { WorkspaceStorageMonitor } = require('./workspace-storage-monitor.cjs');
const { checkVendorCapabilities } = require('./vendor-capabilities.cjs');
const { createOperationControls } = require('./operation-controls.cjs');
const { bindArchiveDevice } = require('./nvidia-archive.cjs');
const { createNativeBackendControls } = require('./native-backend-controls.cjs');
const { createNativeFileControls, assertProductionNativeFileControls, nativeRefusal } = require('./native-file-controls.cjs');

// Main-process composition only. The shell verifies the runtime first and
// owns all file dialogs, the output access adapter and window lifetime.
// Both workspaces keep independent plans and share bounded machine resources.
function createWindowsWorkspace({ runtime, stateDir, outputAccess }) {
  let service;
  let nativeFilesFailure = null;
  const runtimeIdentity = createHash('sha256').update(JSON.stringify(runtime.verified.slice(0, 2)
    .map(({ sizeBytes, sha256 }) => ({ sizeBytes, sha256 })))).digest('hex');
  const nativeControls = createNativeBackendControls({ runtime, stateDir,
    acquireMediaSlot: request => service.acquireNativeMediaSlot(request),
    retainInitialization: report => service.retainNativeInitialization(report) });
  // Native file encoding (Beta) is composed once with its fixed empty catalog.
  // Only the data folder's own condition leaves it unavailable; any other
  // refusal (extra keys such as policies, a non-genuine backend service, a
  // non-production brand or a policy row) is a build defect and stops startup.
  let nativeFiles = null;
  try {
    nativeFiles = createNativeFileControls({ stateDir, nativeBackends: nativeControls.nativeBackends,
      runtime: Object.fromEntries(['ffmpeg', 'ffprobe'].map((name, index) => [name,
        { file: runtime[name], sizeBytes: runtime.verified[index].sizeBytes, sha256: runtime.verified[index].sha256 }])) });
  } catch (error) {
    if (error?.code !== 'NATIVE_FILE_STATE_FOLDER_UNAVAILABLE') throw error;
    nativeFilesFailure = nativeRefusal(error);
  }
  if (nativeFiles) assertProductionNativeFileControls(nativeFiles);
  const toolPool = new WorkspaceToolPool();
  const workspaceStorage = new WorkspaceStorageMonitor();
  const encodeRun = toolPool.runner('encode');
  const remuxRun = toolPool.runner('remux');
  const controls = createOperationControls({ runtime, stateDir, run: encodeRun });
  let evidenceStore;
  const sharedEvidence = () => evidenceStore ||= Promise.resolve().then(controls.operationStorage)
    .catch(error => { evidenceStore = null; throw error; });
  const common = { ffmpeg: runtime.ffmpeg, ffprobe: runtime.ffprobe, runtimeIdentity, stateDir, outputAccess, workspaceStorage };
  const encode = new EncoderService({ ...common, ...controls, ...bindArchiveDevice(controls.capabilities),
    run: encodeRun, operationStorage: sharedEvidence,
    ...nativeControls, nativeFiles, vendorCapabilities: checkVendorCapabilities, batchResults: true,
    backgroundEncode: process.platform === 'win32' });
  const batchResults = encode.batchResults;
  const remux = new EncoderService({ ...common, ...createOperationControls({ runtime, stateDir, run: remuxRun }), run: remuxRun, operationStorage: sharedEvidence,
    preferences: encode.preferences, rememberFolders: false, appSettings: encode.appSettings, diagnostics: encode.diagnostics, batchResults,
    backgroundRemux: process.platform === 'win32',
    provenanceJournal: encode.provenanceJournal, inspectionCacheOwner: async signal => {
      await encode.initializeInspectionCache(signal);
      return { cache: encode.inspectionCache, warning: encode.cacheWarning };
    } });
  service = new WorkspaceCoordinator({ encode, remux, toolPool, storage: workspaceStorage });
  return Object.freeze({ service, batchResults, nativeFilesFailure });
}

module.exports = { createWindowsWorkspace };
