// Each channel has one purpose. Both WebContents and its top-level frame must
// match; a compromised subframe must not inherit the application's privileges.
function registerIpc({ ipcMain, window, service, appearance, language, dialogText = text => text, dialog, entryUrl, workbenchSession, batchResults }) {
  let pickingFolder = false, inFlight = 0, registered = true, accepting = true;
  const settlementWaiters = [], settlementFailures = [];
  const settleWaiters = () => {
    if (inFlight) return;
    for (const waiter of settlementWaiters.splice(0)) {
      if (settlementFailures.length) waiter.reject(new AggregateError(settlementFailures, 'Admitted IPC diagnostics failed.'));
      else waiter.resolve();
    }
  };
  const workspaceAware = typeof service.selectWorkspace === 'function';
  const choose = (role, files = false) => async selector => {
    service.requireIdle(selector);
    if (pickingFolder) throw Object.assign(new Error('A file or folder picker is already open.'), { code: 'BUSY' });
    pickingFolder = true;
    // Fixed enums only: never persist dialog paths, folder tokens or raw errors.
    const picker = files ? 'FILE_PICKER_' : 'FOLDER_PICKER_';
    const action = files ? 'choose-input-files' : role === 'input' ? 'choose-input-folder' : 'choose-output-folder';
    const record = async (reason, outcome) => {
      try { await service.recordIncident?.({ stage: 'admission', reason: picker + reason, context: { action, outcome } }, selector); }
      catch { /* Diagnostics must not change the picker business result. */ }
    };
    let step = 'admission';
    try {
      await record('REQUESTED', 'requested');
      // Logging awaits must not open a dialog after admission closes.
      service.requireIdle(selector);
      if (window.isDestroyed()) throw Object.assign(new Error('The application window is closed.'), { code: 'SHUTTING_DOWN' });
      step = 'dialog';
      const selection = await dialog.showOpenDialog(window, files ? { title: dialogText('Select input files'), properties: ['openFile', 'multiSelections'] }
        : { title: dialogText(role === 'input' ? 'Select input video folder' : 'Select output folder'), properties: ['openDirectory'] });
      if (selection?.canceled === true) { await record('CANCELLED', 'cancelled'); return null; }
      if (selection?.canceled !== false || !Array.isArray(selection.filePaths)
          || (files ? selection.filePaths.length === 0 : selection.filePaths.length !== 1)
          || selection.filePaths.some(file => typeof file !== 'string' || !file.trim())) {
        step = 'invalid';
        await record('INVALID_SELECTION', 'invalid-selection');
        throw Object.assign(new Error(files ? 'Choose one or more files.' : 'Choose exactly one folder.'),
          { code: files ? 'INVALID_FILE_SELECTION' : 'INVALID_FOLDER_SELECTION' });
      }
      step = 'registration';
      const registered = files ? await service.registerInputFiles(selection.filePaths, selector)
        : await service.registerFolder(selection.filePaths[0], role, selector);
      await record('REGISTERED', 'registered');
      return registered;
    } catch (error) {
      if (step !== 'invalid') await record('REJECTED', step === 'admission' ? 'admission-rejected' : step === 'dialog' ? 'dialog-rejected' : 'registration-rejected');
      throw error;
    } finally { pickingFolder = false; }
  };
  const methods = {
    // Shared preload probes status on every route; only opt-in main grants selection.
    'encoder:workbench-session': [0, () => workbenchSession ? workbenchSession.status() : ({ enabled: false })],
    'encoder:capabilities': [0, () => service.getCapabilities()],
    'encoder:native-state': [0, () => service.getNativeBackendState()],
    'encoder:native-refresh': [0, () => service.refreshNativeBackends()],
    'encoder:native-select': [1, request => service.selectNativeBackend(request)],
    'encoder:native-qualify': [1, request => service.qualifyNativeBackend(request)],
    'encoder:preferences': [0, () => service.getPreferences()],
    'encoder:appearance': [0, () => appearance.load()],
    'encoder:save-appearance': [1, payload => appearance.set(payload)],
    'encoder:app-settings': [0, () => service.getAppSettings()],
    'encoder:save-app-settings': [1, payload => service.saveAppSettings(payload)],
    'encoder:reset-app-settings': [1, payload => service.resetAppSettings(payload)],
    'encoder:runtime-information': [0, () => service.getRuntimeInformation()],
    'encoder:open-completed-output': [1, payload => service.openCompletedOutput(payload)],
    'encoder:save-settings': [1, payload => service.saveSettings(payload)],
    'encoder:reset-profile': [1, payload => service.resetProfile(payload)],
    'encoder:forget-preferences': [0, () => service.forgetPreferences()],
    'encoder:clear-inspection-cache': [0, () => service.clearInspectionCache()],
    'encoder:recipe': [1, payload => service.getRecipe(payload)],
    'encoder:encoding-details': [1, payload => service.getEncodingDetails(payload)],
    'encoder:input-folder': [workspaceAware ? [0, 1] : [0], choose('input')],
    'encoder:output-folder': [workspaceAware ? [0, 1] : [0], choose('output')],
    'encoder:prepare': [1, payload => service.prepareBatch(payload)],
    'encoder:prepare-remux': [1, payload => service.prepareRemuxBatch(payload)],
    'encoder:remux-omissions': [1, payload => service.setRemuxOmissions(payload)],
    'encoder:remux-audio-choices': [1, payload => service.setRemuxAudioChoices(payload)],
    'encoder:encode-preservation-decisions': [1, payload => service.setEncodePreservationDecisions(payload)],
    'encoder:update-file-operations': [1, payload => service.updateFileOperations(payload)],
    'encoder:update-batch-operation-defaults': [1, payload => service.updateBatchOperationDefaults(payload)],
    'encoder:apply-app-defaults-to-batch': [1, payload => service.applyAppDefaultsToBatch(payload)],
    'encoder:reprepare-encoding-settings': [1, payload => service.reprepareEncodingSettings(payload)],
    'encoder:treat-original': [1, payload => service.treatAsOriginal(payload)],
    'encoder:reencode-outputs': [1, payload => service.reencodeOutputs(payload)],
    'encoder:start': [1, payload => service.startBatch(payload)],
    'encoder:cancel': [1, payload => service.cancelBatch(payload)],
    'encoder:snapshot': [0, () => service.snapshot()],
    'encoder:diagnostic-history': [1, request => service.getDiagnosticHistory(request)],
    'encoder:diagnostic-record': [1, request => service.getDiagnosticRecord(request)],
    'encoder:diagnostic-export-preview': [1, request => service.getDiagnosticExport(request)],
  };
  if (language) {
    methods['encoder:language'] = [0, () => language.load()];
    methods['encoder:save-language'] = [1, request => language.set(request)];
  }
  if (workspaceAware) {
    methods['encoder:select-workspace'] = [1, request => service.selectWorkspace(request)];
    if (typeof service.registerInputFiles === 'function') methods['encoder:input-files'] = [1, request => {
      if (request === undefined) throw Object.assign(new Error('Select the workspace for these files.'), { code: 'INVALID_REQUEST' });
      return choose('input', true)(request);
    }];
  }
  if (batchResults) {
    methods['encoder:batch-result-history'] = [0, () => batchResults.list()];
    methods['encoder:batch-result'] = [1, request => batchResults.read(request)];
  }
  if (workbenchSession) {
    methods['encoder:select-workbench-session'] = [1, kind => {
      if (inFlight > 1 || pickingFolder) throw Object.assign(new Error('Wait for active requests.'), { code: 'BUSY' });
      return workbenchSession.select(kind);
    }];
  }
  for (const [channel, [argumentCount, method]] of Object.entries(methods)) {
    ipcMain.handle(channel, async (event, ...args) => {
      let counted = false;
      try {
        if (!registered) throw Object.assign(new Error('This session has been retired.'), { code: 'SESSION_RETIRED' });
        if (window.isDestroyed() || event.sender !== window.webContents
            || event.senderFrame !== window.webContents.mainFrame || event.senderFrame?.url !== entryUrl) {
          throw Object.assign(new Error('Request is not from the application window.'), { code: 'UNTRUSTED_SENDER' });
        }
        if (!accepting) throw Object.assign(new Error('The application is shutting down.'), { code: 'SHUTTING_DOWN' });
        // Count trusted admission, including rejection diagnostics, before any await.
        inFlight++; counted = true;
        const acceptsCount = Array.isArray(argumentCount) ? argumentCount.includes(args.length) : args.length === argumentCount;
        if (!acceptsCount) throw Object.assign(new Error('Unexpected request arguments.'), { code: 'INVALID_REQUEST' });
        if (workbenchSession?.blocked() && channel !== 'encoder:workbench-session')
          throw Object.assign(new Error('Session ownership is changing.'), { code: 'BUSY' });
        return { ok: true, value: await method(...args) };
      } catch (error) {
        // Only trusted-window requests may produce admission diagnostics. Never
        // persist an attacker's raw IPC payload or give it filesystem authority.
        if (counted && registered && accepting && !workbenchSession?.blocked() && service.admissionClosed !== true
            && channel !== 'encoder:select-workbench-session' && error.code !== 'UNTRUSTED_SENDER'
            && typeof service.recordIncident === 'function') {
          try { await service.recordIncident({ stage: 'admission', reason: 'REQUEST_REJECTED', severity: 'warning', message: error.message,
            context: { channel, code: error.code || 'OPERATION_FAILED' } }); }
          catch (diagnosticError) { settlementFailures.push(diagnosticError); throw diagnosticError; }
        }
        // Explicit envelopes retain error codes without exposing native objects.
        return { ok: false, error: { code: error.code || 'OPERATION_FAILED', message: error.message || 'Operation failed.' } };
      } finally { if (counted) { inFlight--; settleWaiters(); } }
    });
  }
  // Backward-compatible unregister function; only an opting-in main uses drainage.
  const unregister = () => { accepting = false; registered = false; for (const channel of Object.keys(methods)) ipcMain.removeHandler(channel); };
  unregister.closeAdmission = () => { accepting = false; };
  unregister.whenIdle = () => new Promise((resolve, reject) => {
    settlementWaiters.push({ resolve, reject }); settleWaiters();
  });
  return unregister;
}
module.exports = { registerIpc };
