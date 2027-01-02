const { contextBridge, ipcRenderer } = require('electron');
async function invoke(channel, ...args) {
  const response = await ipcRenderer.invoke(channel, ...args);
  if (!response?.ok) {
    const error = new Error(response?.error?.message || 'The application request failed.');
    error.code = response?.error?.code || 'OPERATION_FAILED';
    throw error;
  }
  return response.value;
}
// Expose named capabilities only. Callbacks never receive Electron event objects.
contextBridge.exposeInMainWorld('encoder', Object.freeze({
  getWorkbenchSession: () => invoke('encoder:workbench-session'),
  selectWorkbenchSession: kind => invoke('encoder:select-workbench-session', kind),
  getCapabilities: () => invoke('encoder:capabilities'),
  getNativeBackendState: () => invoke('encoder:native-state'),
  refreshNativeBackends: () => invoke('encoder:native-refresh'),
  selectNativeBackend: request => invoke('encoder:native-select', request),
  qualifyNativeBackend: request => invoke('encoder:native-qualify', request),
  getPreferences: () => invoke('encoder:preferences'),
  getLanguage: () => invoke('encoder:language'),
  saveLanguage: request => invoke('encoder:save-language', request),
  getAppearance: () => invoke('encoder:appearance'),
  saveAppearance: request => invoke('encoder:save-appearance', request),
  getAppSettings: () => invoke('encoder:app-settings'),
  saveAppSettings: request => invoke('encoder:save-app-settings', request),
  resetAppSettings: request => invoke('encoder:reset-app-settings', request),
  getRuntimeInformation: () => invoke('encoder:runtime-information'),
  openCompletedOutput: request => invoke('encoder:open-completed-output', request),
  saveSettings: request => invoke('encoder:save-settings', request),
  rememberEncodeResolution: request => invoke('encoder:remember-encode-resolution', request),
  rememberEncodeSelection: request => invoke('encoder:remember-encode-selection', request),
  resetProfile: request => invoke('encoder:reset-profile', request),
  forgetPreferences: () => invoke('encoder:forget-preferences'),
  clearInspectionCache: () => invoke('encoder:clear-inspection-cache'),
  getRecipe: request => invoke('encoder:recipe', request),
  getEncodingDetails: request => invoke('encoder:encoding-details', request),
  chooseInputFiles: selector => invoke('encoder:input-files', selector),
  chooseInputFolder: selector => selector === undefined ? invoke('encoder:input-folder') : invoke('encoder:input-folder', selector),
  chooseOutputFolder: selector => selector === undefined ? invoke('encoder:output-folder') : invoke('encoder:output-folder', selector),
  selectWorkspace: request => invoke('encoder:select-workspace', request),
  prepareBatch: request => invoke('encoder:prepare', request),
  prepareRemuxBatch: request => invoke('encoder:prepare-remux', request),
  setRemuxOmissions: request => invoke('encoder:remux-omissions', request),
  setRemuxAudioChoices: request => invoke('encoder:remux-audio-choices', request),
  setEncodePreservationDecisions: request => invoke('encoder:encode-preservation-decisions', request),
  updateFileOperations: request => invoke('encoder:update-file-operations', request),
  updateBatchOperationDefaults: request => invoke('encoder:update-batch-operation-defaults', request),
  applyAppDefaultsToBatch: request => invoke('encoder:apply-app-defaults-to-batch', request),
  reprepareEncodingSettings: request => invoke('encoder:reprepare-encoding-settings', request),
  treatAsOriginal: request => invoke('encoder:treat-original', request),
  reencodeOutputs: request => invoke('encoder:reencode-outputs', request),
  startBatch: request => invoke('encoder:start', request),
  cancelBatch: request => invoke('encoder:cancel', request),
  getSnapshot: () => invoke('encoder:snapshot'),
  getBatchResultHistory: () => invoke('encoder:batch-result-history'),
  getBatchResult: request => invoke('encoder:batch-result', request),
  getDiagnosticHistory: request => invoke('encoder:diagnostic-history', request),
  getDiagnosticRecord: request => invoke('encoder:diagnostic-record', request),
  getDiagnosticExportPreview: request => invoke('encoder:diagnostic-export-preview', request),
  onDrainEncodePreferences: callback => {
    if (typeof callback !== 'function') throw new TypeError('A preference drain callback is required.');
    const listener = async (_event, token) => {
      ipcRenderer.removeListener('encoder:drain-encode-preferences', listener);
      let persisted = false;
      try { persisted = await callback() === true; }
      catch { /* An incomplete drain is reported without carrying raw errors across IPC. */ }
      try { await invoke('encoder:encode-preferences-drained', token, persisted); }
      catch { /* Main may have closed admission after its bounded wait. */ }
    };
    ipcRenderer.on('encoder:drain-encode-preferences', listener);
  },
  onUpdate: callback => {
    if (typeof callback !== 'function') throw new TypeError('An update callback is required.');
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on('encoder:update', listener);
    return () => ipcRenderer.removeListener('encoder:update', listener);
  },
}));
