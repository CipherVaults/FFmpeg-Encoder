const { app, BrowserWindow, dialog, ipcMain, Menu, session, protocol, shell, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { EncoderService } = require('./src/encoder-service.cjs');
const { WorkspaceCoordinator } = require('./src/workspace-coordinator.cjs');
const { WorkspaceToolPool } = require('./src/workspace-tool-pool.cjs');
const { WorkspaceStorageMonitor } = require('./src/workspace-storage-monitor.cjs');
const { checkVendorCapabilities } = require('./src/vendor-capabilities.cjs');
const { OutputAccess } = require('./src/output-access.cjs');
const { createOperationControls } = require('./src/operation-controls.cjs');
const { createNativeBackendControls } = require('./src/native-backend-controls.cjs');
const { createNativeFileControls, assertProductionNativeFileControls, nativeRefusal } = require('./src/native-file-controls.cjs');
const { registerIpc } = require('./src/ipc.cjs');
const { ENTRY_URL, resolveAsset, registerLocalProtocol } = require('./src/local-protocol.cjs');
const { AppearanceSettings } = require('./src/appearance.cjs');

// Register before readiness. CSP and CORS remain enabled; no service workers or
// arbitrary file loading are granted to this origin.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

// Explicit opt-in only. No renderer/persisted setting can select this route.
const linuxProductCandidate = process.platform === 'linux' && app.commandLine.hasSwitch('linux-product-candidate');
const linuxOrdinaryCandidate = process.platform === 'linux' && app.commandLine.hasSwitch('linux-ordinary-cpu-candidate');
const linuxRemuxCandidate = process.platform === 'linux' && app.commandLine.hasSwitch('linux-remux-candidate');
const linuxUnifiedCandidate = process.platform === 'linux' && app.commandLine.hasSwitch('linux-unified-candidate');
let window;
let service;
let ipcRegistration;
let appearance;
let language;
let nativeMessages;
function dialogText(text) {
  return nativeMessages?.[language?.snapshot().language]?.[text] ?? text;
}
let appearanceSaveFailed = false;
let exitAllowed = false;
let closePrompt = false;
let confirmedCancellation;
let closePreferenceFailure;
let root;
let stateDir;
let shutdownComplete = false;
let shutdownPromise;
let shutdownOutcome = 'completed';
let quitDuringStartup = false;
let rendererLost = false;
let startupFailurePromise;
let shutdownExitCode = 0;

function closeAdmission() {
  // A committed close fences the registration, not just methods that check
  // the service's busy flag. An unresolved Keep/Cancel prompt is not a close.
  ipcRegistration?.closeAdmission();
  appearance?.closeAdmission();
  language?.closeAdmission();
  service?.closeAdmission?.();
}

function finishShutdown() {
  closeAdmission();
  shutdownPromise ||= (async () => {
    // A failed drain must not skip attempts to close owned handles/leases or
    // flush diagnostics. Each closure retains its own failure identity.
    const failures = [];
    for (const [reason, close] of [
      // A busy-close cancellation is requested while its parent window is
      // still live. Retain its outcome even when the final drain can recover.
      ...(confirmedCancellation ? [['CLOSE_CANCELLATION_FAILED', () => confirmedCancellation]] : []),
      ['OPERATION_DRAIN_FAILED', () => service?.cancelCurrent()],
      // Unregistering prevents new calls but does not settle trusted calls
      // already admitted (picker, output action, rejection diagnostic, etc.).
      ['IPC_DRAIN_FAILED', () => ipcRegistration?.whenIdle()],
      ['ENCODE_PREFERENCES_FLUSH_FAILED', () => { if (closePreferenceFailure) throw closePreferenceFailure; }],
      ['OPERATION_RESOURCES_CLOSE_FAILED', () => service?.closeOperationResources?.()],
      ['LANGUAGE_FLUSH_FAILED', () => language?.flush()],
      ['APPEARANCE_FLUSH_FAILED', async () => {
        await appearance?.flush();
        if (appearanceSaveFailed) throw new Error('The last requested appearance change was not confirmed saved.');
      }]
    ]) {
      try { await close(); }
      catch (error) { shutdownOutcome = 'failed'; failures.push({ reason, error }); }
    }
    try {
      for (const { reason, error } of failures) {
        await service?.recordIncident({ stage: 'shutdown', reason, severity: 'error', message: error.message });
      }
    } finally {
      try {
        const receipt = await service?.closeDiagnostics(shutdownOutcome);
        if (service && receipt?.persisted !== true) throw new Error('Final diagnostic history was not saved. Work after the last durable record is unknown.');
      } catch (error) {
        shutdownExitCode ||= 1;
        throw error;
      }
    }
    if (failures.length) throw new AggregateError(failures.map(item => item.error), 'Owned shutdown was incomplete.');
  })().catch(error => {
    // Shutdown cannot manufacture persistence when the state disk is broken.
    // The last durable record remains the honest recovery boundary.
    console.error('Shutdown diagnostics incomplete:', error.message);
  }).finally(() => {
    exitAllowed = true; shutdownComplete = true;
    if (shutdownExitCode) app.exit(shutdownExitCode);
    else app.quit();
  });
  return shutdownPromise;
}

const appearanceBackground = theme => ({ dark: '#0e0f12', light: '#f7f7f4', classic: '#c0c0c0' })[theme];
const regularTitleBarOverlay = theme => ({
  color: theme === 'classic' ? '#1d2024' : appearanceBackground(theme),
  symbolColor: theme === 'light' ? '#212922' : '#edf0f4',
  height: 42,
});
function applyNativeAppearance(theme) {
  // Electron's app-local theme source controls native dialogs/chrome only; no
  // operating-system setting or media/processing state is changed here.
  nativeTheme.themeSource = theme === 'classic' ? 'light' : theme;
  if (window && !window.isDestroyed()) {
    window.setBackgroundColor(appearanceBackground(theme));
    window.setTitleBarOverlay(regularTitleBarOverlay(theme));
  }
}

const appearanceFacade = {
  load: () => appearance.load(),
  async set(request) {
    // The store accepts/tracks this write before the first await, so an
    // immediate close cannot outrun it. Invalid DTOs grant no write to drain.
    const pending = appearance.set(request);
    let snapshot;
    try { snapshot = await pending; }
    catch (error) { appearanceSaveFailed = true; throw error; }
    if (snapshot.persistence?.persisted !== true) {
      appearanceSaveFailed = true;
      throw Object.assign(new Error('The appearance change was not confirmed saved.'), { code: 'APPEARANCE_SAVE_UNCONFIRMED' });
    }
    appearanceSaveFailed = false;
    applyNativeAppearance(snapshot.theme);
    return snapshot;
  },
};

function startupFailed(error) {
  // A renderer can fail while loadURL is still pending. A synchronous error
  // box blocks render-process-gone and therefore the cancellation/close path.
  // Drain owned work first and use an asynchronous, window-owned error dialog.
  // Renderer loss may take ownership while that dialog is pending; destroying
  // its parent then closes it. Genuine startup errors remain visible.
  startupFailurePromise ||= (async () => {
    shutdownOutcome = 'failed'; shutdownExitCode = 1;
    closeAdmission();
    await service?.cancelCurrent();
    await service?.recordIncident({ stage: 'startup', reason: 'STARTUP_FAILED', severity: 'error',
      message: error.message, context: { code: error.code || null } });
    if (!rendererLost && !quitDuringStartup && !shutdownComplete) {
      const options = { type: 'error', title: dialogText('FFmpeg Encoder could not start'),
        message: dialogText('FFmpeg Encoder could not start'), detail: error.message, buttons: [dialogText('Close')], noLink: true };
      if (window && !window.isDestroyed()) await dialog.showMessageBox(window, options);
      else if (app.isReady()) await dialog.showMessageBox(options);
      else dialog.showErrorBox(options.title, options.detail);
    }
  })().catch(failure => console.error('Startup failure reporting incomplete:', failure.message))
    .finally(() => finishShutdown());
  return startupFailurePromise;
}

try {
  if ([linuxProductCandidate, linuxOrdinaryCandidate, linuxRemuxCandidate, linuxUnifiedCandidate].filter(Boolean).length > 1) throw new Error('Choose exactly one Linux candidate route.');
  root = app.getAppPath();
  stateDir = app.commandLine.hasSwitch('user-data-dir')
    ? app.commandLine.getSwitchValue('user-data-dir')
    : linuxUnifiedCandidate ? path.join(app.getPath('appData'), 'FFmpegEncoder-Linux-Unified-Candidate')
    : linuxRemuxCandidate ? path.join(app.getPath('appData'), 'FFmpegEncoder-Linux-Remux-Candidate')
    : linuxOrdinaryCandidate ? path.join(app.getPath('appData'), 'FFmpegEncoder-Linux-Ordinary-Candidate')
    : linuxProductCandidate ? path.join(app.getPath('appData'), 'FFmpegEncoder-Linux-Candidate')
    : path.join(app.isPackaged ? path.dirname(app.getPath('exe')) : root, app.isPackaged ? 'data' : 'data-next-0.7');
  fs.mkdirSync(stateDir, { recursive: true });
  // Electron/Chromium can initialize GPU/network state before createWindow.
  // Configure both paths synchronously before readiness and the instance lock,
  // so portable copies keep process/session data beside their executable too.
  app.setPath('userData', stateDir);
  app.setPath('sessionData', stateDir);

  // Exactly one app instance owns the queue and its child-process lifecycle.
  if (!app.requestSingleInstanceLock()) app.quit();
  else {
    app.on('second-instance', () => { if (window && !window.isDestroyed()) { window.restore(); window.focus(); } });
    app.whenReady().then(createWindow).catch(startupFailed);
  }
} catch (error) {
  startupFailed(error);
}

async function createWindow() {
  let nativeFilesFailure = null;
  let batchResults;
  if (linuxUnifiedCandidate) {
    const { createLinuxUnifiedShell } = require('./linux-blue/product-linux-unified-shell.cjs');
    service = await createLinuxUnifiedShell({
      runtimeRoot: path.join(app.isPackaged ? process.resourcesPath : root, 'runtime'), stateDir,
      outputAccess: new OutputAccess({ openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file) }),
    });
  } else if (linuxRemuxCandidate) {
    const { createLinuxRemuxShell } = require('./linux-blue/product-linux-remux-shell.cjs');
    service = await createLinuxRemuxShell({
      runtimeRoot: path.join(app.isPackaged ? process.resourcesPath : root, 'runtime'), stateDir,
      outputAccess: new OutputAccess({ openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file) }),
    });
  } else if (linuxOrdinaryCandidate) {
    const { createLinuxOrdinaryShell } = require('./linux-blue/product-linux-ordinary-shell.cjs');
    service = await createLinuxOrdinaryShell({
      runtimeRoot: path.join(app.isPackaged ? process.resourcesPath : root, 'runtime'), stateDir,
      outputAccess: new OutputAccess({ openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file) }),
    });
  } else if (linuxProductCandidate) {
    const { createLinuxProductShell } = require('./linux-blue/product-linux-shell.cjs');
    service = await createLinuxProductShell({
      runtimeRoot: path.join(app.isPackaged ? process.resourcesPath : root, 'runtime'), stateDir,
      outputAccess: new OutputAccess({ openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file) }),
    });
  } else {
  // Only the reviewed regular Windows engine can start this branch. No
  // renderer, IPC handler or capability child exists before verification.
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('The regular Windows runtime requires Windows x64.');
  const { verifyRegularWindowsRuntime } = require('./src/regular-windows-runtime.cjs');
  const runtime = await verifyRegularWindowsRuntime({ root, isPackaged: app.isPackaged, resourcesPath: process.resourcesPath });
  if (quitDuringStartup || shutdownComplete) return;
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
  const outputAccess = new OutputAccess({ openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file) });
  const common = { ffmpeg: runtime.ffmpeg, ffprobe: runtime.ffprobe, runtimeIdentity, stateDir, outputAccess, workspaceStorage };
  const encode = new EncoderService({ ...common, ...controls, run: encodeRun, operationStorage: sharedEvidence,
    ...nativeControls, nativeFiles, vendorCapabilities: checkVendorCapabilities, batchResults: true,
    backgroundEncode: process.platform === 'win32' });
  batchResults = encode.batchResults;
  const remux = new EncoderService({ ...common, ...createOperationControls({ runtime, stateDir, run: remuxRun }), run: remuxRun, operationStorage: sharedEvidence,
    preferences: encode.preferences, rememberFolders: false, appSettings: encode.appSettings, diagnostics: encode.diagnostics, batchResults,
    provenanceJournal: encode.provenanceJournal, inspectionCacheOwner: async signal => {
      await encode.initializeInspectionCache(signal);
      return { cache: encode.inspectionCache, warning: encode.cacheWarning };
    } });
  service = new WorkspaceCoordinator({ encode, remux, toolPool, storage: workspaceStorage });
  }
  await service.initializeDiagnostics();
  if (quitDuringStartup) { await finishShutdown(); return; }
  if (nativeFilesFailure) await service.recordIncident({ stage: 'startup', reason: 'NATIVE_FILE_COMPOSITION_FAILED', severity: 'warning',
    context: { nativePrivate: nativeFilesFailure.nativePrivate } });
  const { LanguageSettings } = require('./src/language-settings.cjs');
  nativeMessages = require('./ui/locale-catalog.js').messages;
  language = new LanguageSettings({ directory: stateDir });
  await language.load();
  if (quitDuringStartup || shutdownComplete) { await finishShutdown(); return; }
  appearance = new AppearanceSettings({ directory: stateDir });
  const initialAppearance = await appearance.load();
  // Quitting while the app-owned preference is loading must not create a late
  // window, change native appearance or establish new renderer authority.
  if (quitDuringStartup || shutdownComplete) { await finishShutdown(); return; }
  applyNativeAppearance(initialAppearance.theme);
  const uiRoot = path.join(root, 'ui');
  const entryUrl = ENTRY_URL;
  const appSession = session.fromPartition('encoder-local');
  appSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  appSession.setPermissionCheckHandler(() => false);
  appSession.on('will-download', event => event.preventDefault());
  registerLocalProtocol(appSession.protocol, uiRoot);
  appSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !resolveAsset(details.url, details.method) }));
  Menu.setApplicationMenu(null);
  window = new BrowserWindow({
    width: 1100, height: 800, minWidth: 640, minHeight: 480,
    backgroundColor: appearanceBackground(initialAppearance.theme), title: 'FFmpeg Encoder',
    titleBarStyle: 'hidden', titleBarOverlay: regularTitleBarOverlay(initialAppearance.theme),
    icon: path.join(root, 'assets', 'app-icon', 'app-icon.ico'),
    webPreferences: {
      preload: path.join(root, 'preload.js'), session: appSession,
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, allowRunningInsecureContent: false, webviewTag: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-frame-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  ipcRegistration = registerIpc({ ipcMain, window, service, appearance: appearanceFacade, language, dialogText, dialog, entryUrl, batchResults, preferenceDrainMs: 3000 });
  service.on('update', snapshot => {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('encoder:update', snapshot);
  });
  window.on('close', async event => {
    if (exitAllowed) { closeAdmission(); return; }
    if (closePrompt) { event.preventDefault(); return; }
    if (!(service.needsCloseConfirmation ?? service.busy)) {
      const drain = ipcRegistration.drainEncodePreferences();
      if (!drain) { closeAdmission(); return; }
      event.preventDefault();
      closePrompt = true;
      appearance.closeAdmission();
      language.closeAdmission();
      try { await drain; }
      catch (error) { if (!rendererLost) closePreferenceFailure = error; }
      finally { closePrompt = false; }
      if (!rendererLost && !window.isDestroyed()) {
        exitAllowed = true;
        window.close();
      }
      return;
    }
    event.preventDefault();
    closePrompt = true;
    try {
      const choice = await dialog.showMessageBox(window, {
        type: 'question', title: dialogText('An operation is active'),
        message: dialogText('Keep the application open, or cancel the current work and exit?'),
        buttons: [dialogText('Keep application open'), dialogText('Cancel work and exit')], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (choice.response === 1 && !window.isDestroyed()) {
        closeAdmission();
        confirmedCancellation = (async () => service.cancelCurrent())();
        try { await confirmedCancellation; }
        catch { /* finishShutdown owns this failure and still tries the final drain. */ }
        exitAllowed = true;
        if (!window.isDestroyed()) window.close();
      }
    } finally { closePrompt = false; }
  });
  window.webContents.on('render-process-gone', async (_event, details) => {
    // Loss of the only UI cancels work; it never enables invisible encoding.
    shutdownOutcome = 'failed';
    rendererLost = true;
    closeAdmission();
    // Abort ownership synchronously before waiting on disk-backed diagnostics.
    // An unavailable/slow log directory must never prolong invisible encoding.
    const cancellation = service.cancelCurrent();
    const recording = service.recordIncident({ stage: 'global', reason: 'RENDERER_GONE', severity: 'error',
      message: 'The renderer process exited; active work is being cancelled.', context: {
        reason: String(details?.reason || 'unknown').slice(0, 80), exitCode: Number.isInteger(details?.exitCode) ? details.exitCode : null,
      } });
    await Promise.allSettled([cancellation, recording]);
    exitAllowed = true;
    if (!window.isDestroyed()) window.destroy();
  });
  window.on('closed', () => {
    ipcRegistration();
    void finishShutdown();
  });
  await window.loadURL(entryUrl);
}

app.on('before-quit', event => {
  // Verification can still be awaiting file IO before service construction.
  // Quitting then must never create a late invisible app or startup dialog.
  if (!service) quitDuringStartup = true;
  if (service && !shutdownComplete) {
    event.preventDefault();
    if (window && !window.isDestroyed()) window.close();
    else { quitDuringStartup = true; void finishShutdown(); }
  }
});
// The window's close handler drains the owned child and durable session tail.
// Quitting here first can truncate the final diagnostic event.
app.on('window-all-closed', () => { if (!service) app.quit(); });
