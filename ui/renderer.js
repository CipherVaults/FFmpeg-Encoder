'use strict';

// The renderer presents main-owned state. It never scans folders, constructs an
// FFmpeg command, or decides that a child process has finished. The only system
// authority available here is the named application API exposed by preload.
(() => {
  const api = window.encoder;
  const byId = id => document.getElementById(id);
  const busyPhases = new Set(['checking', 'native-checking', 'preparing', 'running', 'cancelling']);
  const terminalPhases = new Set(['completed', 'cancelled', 'failed']);
  const selectableStatuses = new Set(['ready', 'conflict']);
  const attentionStatuses = new Set(['conflict', 'unsupported', 'ambiguous', 'provenance-issue', 'failed']);
  const statusLabels = {
    ready: 'Ready', conflict: 'Choose one', skipped: 'Skipped', unsupported: 'Unsupported',
    pending: 'Waiting', running: 'Encoding', validating: 'Processing', success: 'Succeeded', failed: 'Failed',
    cancelled: 'Cancelled', unprocessed: 'Unprocessed',
    generated: 'Generated output', ambiguous: 'Possible previous output', 'provenance-issue': 'Provenance issue',
  };
  const resultLabels = { success: 'succeeded', failed: 'failed', blocked: 'blocked before Start', skipped: 'skipped', cancelled: 'cancelled', unprocessed: 'unprocessed' };
  const phaseLabels = {
    idle: 'Ready', checking: 'Checking encoders', 'native-checking': 'Checking native backend', preparing: 'Inspecting files',
    ready: 'Review batch', running: 'Encoding', cancelling: 'Cancelling',
    completed: 'Completed', cancelled: 'Cancelled', failed: 'Stopped',
  };
  const jobStageLabels = { encoding: 'Encoding', remuxing: 'Remuxing', 'encoder-input-check': 'Checking encoder input',
    'evidence-collection': 'Checking preservation', 'output-validation': 'Validating output', 'source-check': 'Checking source', publication: 'Publishing output' };
  const { filePosition, estimatedOutputBytes, progressView, measurements, measuredFileSizes, liveTotals, historyTotals } = window.encoderDesktop.batchModel;
  const currentOperation = () => aggregateSnapshot ? displayedOperation : snapshot.operation || snapshot.operationDraft?.operation || 'encode';
  const isRemux = () => currentOperation() === 'remux';
  const operationName = () => laneName(currentOperation());
  function stageLabel(view, lane, projected) {
    if (view.phase === 'preparing' && view.preparation?.updatingSettings) return 'Applying settings…';
    if (view.phase !== 'running') return phaseLabels[view.phase] || 'Current operation';
    const stage = projected.progress.stage;
    if (stage === 'encoding' && lane === 'remux') return 'Remuxing';
    return jobStageLabels[stage] || (projected.processing ? 'Processing' : lane === 'remux' ? 'Remuxing' : 'Encoding');
  }
  const currentJobLabel = () => cancelPending ? 'Cancelling' : stageLabel(snapshot, currentOperation(), progressView(snapshot));
  let capabilities = null;
  let startupCheck = 'initial', retryFocus = null;
  let developerPreview = null, developerSessionClosed = false, ordinaryRecovery = null, developerSessionChoices = null;
  let nativeState = null;

  function nativeProofMatchesDisplay() {
    const request = nativeState?.selection?.request, settings = request?.settings;
    if (!settings || request.profileId !== byId('native-profile').value || request.bitDepth !== Number(byId('native-depth').value)
        || settings.deviceId !== byId('native-device').value || settings.preset !== byId('native-preset').value
        || settings.mode !== byId('native-mode').value) return false;
    const same = (id, value) => byId(id).value.trim() !== '' && Number(byId(id).value) === value;
    return typeof settings.quality === 'number' ? same('native-quality', settings.quality)
      : Object.entries(settings.quality).every(([key, value]) => same(`native-qp-${key}`, value));
  }
  function renderNativeStatus() {
    if (!nativeState) return;
    const observed = nativeState.lastOutcome;
    const raw = [observed?.status, observed?.reason, observed?.persistenceFailure, nativeState.ownerBlock].filter(Boolean).join('\n');
    put('native-raw', raw);
    visible('native-technical', Boolean(raw));
    if (locale && observed && !nativeState.selection?.probeVerified) {
      const status = observed.reason === 'CANCELLED' ? 'Cancelled'
        : observed.status === 'observed' ? 'Checked'
          : observed.status === 'untested' ? 'Check did not pass' : 'Check completed with a qualification result.';
      const reason = observed.reason === 'AMF_EFFECTIVE_PROPERTIES_UNOBSERVED'
        ? 'AMD AMF cannot encode files yet. The pinned FFmpeg cannot report the settings AMF actually used. This is a missing producer, not missing hardware.'
        : observed.reason === 'DISCOVERY_ONLY_NO_EXECUTION_GRANT'
          ? 'Local hardware execution is not established by discovery. Exact device/runtime/driver/rate-control/depth/transform qualification is required. No automatic fallback.'
          : observed.reason === 'CANCELLED' ? '' : 'No exact-settings proof';
      put('native-status', [t('Last check: {status}', { status: t(status) }), reason ? t(reason) : '',
        observed.persistenceFailure ? t('The check record could not be confirmed saved.') : ''].filter(Boolean).join(' · '));
      return;
    }
    put('native-status', nativeState.selection?.probeVerified
      ? nativeProofMatchesDisplay() ? t('Generated sample check passed for these exact settings. File encoding remains unavailable.')
        : t('The displayed settings are not checked. The earlier sample result applies to a different selection.')
      : nativeState.lastOutcome ? `Last check: ${nativeState.lastOutcome.status} · ${nativeState.lastOutcome.reason || 'No exact-settings proof'}${nativeState.lastOutcome.persistenceFailure ? ' · capture was not confirmed saved' : ''}`
      : t('Session inventory only. Choose a device and exact settings to run an explicit sample check.'));
  }

  function nativeProfile() { return nativeState?.controls?.find(profile => profile.id === byId('native-profile').value); }
  function nativeOptions(id, entries, preferred) {
    const select = byId(id); select.replaceChildren();
    for (const [value, label] of entries) { const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option); }
    if (entries.some(([value]) => String(value) === String(preferred))) select.value = preferred;
    else select.value = entries[0]?.[0] ?? '';
  }
  function nativeQualityChanged() {
    const profile = nativeProfile(), mode = profile?.modes[byId('native-mode').value];
    visible('native-scalar-field', Boolean(mode && mode.kind !== 'frame-quantizers'));
    for (const key of ['i', 'p', 'b']) visible(`native-qp-${key}-field`, Boolean(mode?.fields?.includes(key)));
    if (!mode) return;
    for (const id of ['native-quality', 'native-qp-i', 'native-qp-p', 'native-qp-b']) {
      const field = byId(id); field.min = mode.min; field.max = mode.max; field.value = mode.seed;
    }
  }
  function nativeProfileChanged() {
    const profile = nativeProfile();
    nativeOptions('native-device', (nativeState?.devices || []).filter(device => device.backend === profile?.backend)
      .map(device => [device.id, `${device.description} · driver ${device.driverVersion}`]));
    nativeOptions('native-depth', (profile?.bitDepths || []).map(depth => [String(depth), `${depth}-bit`]));
    nativeOptions('native-preset', (profile?.presets || []).map(preset => [preset, preset]), profile?.operationalSeed.preset);
    nativeOptions('native-mode', Object.entries(profile?.modes || {}).map(([id, mode]) => [id, mode.label]), profile?.operationalSeed.mode);
    nativeQualityChanged(); render();
  }
  function showNativeState(next) {
    if (nativeState && next.revision < nativeState.revision) return;
    const preferred = byId('native-profile').value; nativeState = next;
    nativeOptions('native-profile', (next.controls || []).map(profile => [profile.id, `${profile.label} · Beta`]), preferred);
    nativeProfileChanged();
    if (next.selection?.request?.profileId === byId('native-profile').value) {
      const request = next.selection.request, settings = request.settings;
      byId('native-device').value = settings.deviceId; byId('native-depth').value = String(request.bitDepth);
      byId('native-preset').value = settings.preset; byId('native-mode').value = settings.mode; nativeQualityChanged();
      if (typeof settings.quality === 'number') byId('native-quality').value = settings.quality;
      else for (const [key, value] of Object.entries(settings.quality)) byId(`native-qp-${key}`).value = value;
    }
    renderNativeStatus();
  }
  async function loadNativeState() {
    if (typeof api?.getNativeBackendState !== 'function') return;
    showNativeState(await api.getNativeBackendState());
  }
  async function checkNativeSettings() {
    const profile = nativeProfile(), mode = profile?.modes[byId('native-mode').value];
    if (!profile || !mode || !byId('native-device').value) throw new Error(t('Choose a discovered device and valid native settings.'));
    const fields = mode.kind === 'frame-quantizers' ? mode.fields.map(key => `native-qp-${key}`) : ['native-quality'];
    if (fields.some(id => byId(id).value.trim() === '')) throw new Error(t('Enter each displayed native quality value.'));
    const quality = mode.kind === 'frame-quantizers'
      ? Object.fromEntries(mode.fields.map(key => [key, Number(byId(`native-qp-${key}`).value)])) : Number(byId('native-quality').value);
    const values = typeof quality === 'number' ? [quality] : Object.values(quality);
    if (values.some(value => !Number.isInteger(value) || value < mode.min || value > mode.max)) throw new Error(t('Enter integer native quality values within the displayed limits.'));
    try {
      const selected = await api.selectNativeBackend({ revision: nativeState.revision, profileId: profile.id, bitDepth: Number(byId('native-depth').value),
        settings: { deviceId: byId('native-device').value, preset: byId('native-preset').value, mode: byId('native-mode').value, quality } });
      showNativeState(selected);
      showNativeState(await api.qualifyNativeBackend({ selectionId: selected.selection.selectionId, revision: selected.revision }));
    } catch (error) {
      // A failed/cancelled main attempt still advances its revision. Read the
      // inert current DTO so the next explicit check does not reuse old IDs.
      try { await loadNativeState(); } catch { /* retain the actual check error */ }
      throw error;
    }
  }
  let inputFolder = null;
  let includeSubfolders = false;
  let outputFolder = null;
  const idleSnapshot = () => ({ revision: -1, phase: 'idle', items: [], counts: {}, progress: null });
  let snapshot = idleSnapshot();
  let aggregateSnapshot = null;
  let displayedOperation = 'encode';
  const operationViews = new Map();
  const operationCommandCounts = new Map();
  const laneKeys = ['encode', 'remux'];
  const laneName = lane => lane === 'remux' ? t('Remux') : t('Encode');
  let selectedIds = new Set();
  // An authorization request is separate from queue selection. The explicit
  // bulk action and the chosen-output controls both use the main-owned grant.
  let reencodeChoices = new Set();
  let selectionPlanId = null;
  let selectionDraftId = null;
  // This records which folder capabilities created the current draft; it never
  // restores paths or grants. Main alone keeps the file requests and authority.
  let preparedFolderPair = null;
  let dirty = true;
  let editing = true;
  let pendingCommands = 0;
  let cancelPending = false;
  let cancelSettlementFailure = null;
  let lastJobAnnouncement = null;
  let uiError = '';
  let itemRows = new Map();
  let batchFilter = 'all';
  let previewCollapsed = false;
  let previousAttention = new Set();
  let rememberedSettings = {};
  let rememberedModes = {};
  let selectedRecipeId = null;
  let preferencesNotice = '';
  let saveTimer = null;
  let pendingSave = null;
  let saveChain = null;
  let saveFailure = null;
  let drainingEncodePreferences = false;
  const preferenceCommands = new Set(), unconfirmedPreferences = new Set();
  let snapshotReceivedAt = performance.now();
  let unsubscribe = null;
  let recipeRequest = 0;
  let recipeTimer = null;
  const primaryWorkspaces = ['encode', 'remux', 'jobs'];
  const workspaceNames = [...primaryWorkspaces, 'history', 'settings', 'help'];
  const appearanceNames = { dark: 'Terminal', light: 'Light', classic: 'Classic' };
  const t = (template, values = {}) => window.encoderLocale?.t?.(template, values)
    ?? template.replace(/\{(\w+)\}/g, (whole, key) => Object.hasOwn(values,key) ? String(values[key]) : whole);
  const locale = window.encoderLocale;
  const isolate = value => locale?.current() === 'ar' ? locale.isolate(value) : value;
  const measuredNumber = value => locale?.displayDecimal?.(value) ?? String(value);
  const labelsByElement = new WeakMap();
  function setLabel(node, key, attribute = null, params) {
    const value = t(key, typeof params === 'function' ? params() : params);
    if (attribute) node.setAttribute(attribute, value);
    else node.textContent = value;
    if (!locale) return;
    const labels = labelsByElement.get(node) || new Map();
    labels.set(attribute, { key, params });
    labelsByElement.set(node, labels);
    node.setAttribute('data-localized-label', '');
  }
  function setOperationNotice(node, key, detail = '') {
    if (key) return setLabel(node, key);
    // A reset, a new draft or a raw diagnostic must also retire the old
    // translation. Changing the app language must never revive a stale result.
    labelsByElement.get(node)?.delete(null);
    node.textContent = detail;
  }
  function refreshLabels(root = document) {
    for (const node of root.querySelectorAll('[data-localized-label]')) {
      for (const [attribute, { key, params }] of labelsByElement.get(node) || []) {
        const value = t(key, typeof params === 'function' ? params() : params);
        if (attribute) node.setAttribute(attribute, value);
        else node.textContent = value;
      }
    }
  }
  locale?.mount(document);

  function ownedText(source) {
    return typeof source === 'string' && (!locale || locale.has(source)) ? t(source) : '';
  }

  function technicalDetails() {
    const node = document.createElement('details'), title = document.createElement('summary'), text = document.createElement('pre');
    node.className = 'technical-details'; node.dataset.testid = 'technical-details'; node.hidden = true;
    setLabel(title, 'Technical details'); text.className = 'argument-list';
    text.dir = 'ltr'; text.setAttribute('data-i18n-raw', ''); text.dataset.testid = 'technical-evidence';
    node.append(title, text);
    return {
      node,
      show(values) {
        const content = values.filter(value => typeof value === 'string' && value.length).join('\n');
        node.hidden = text.hidden = !content; text.textContent = content;
      }
    };
  }

  const refusalCopy = Object.freeze({
    MULTIPLE_VIDEO_TRACKS: 'This file has more than one video track. Encoding would leave one out.',
    OUTPUT_PROBE_INCOMPLETE: 'The output check reported an error or incomplete data. No file was saved.',
    REMUX_AUDIO_SHIFT_CHOICE_REQUIRED: 'Choose the disclosed audio shift before starting this file.',
    REMUX_RESOLVE_TIMECODE_CHOICE_REQUIRED: 'Choose whether to continue with this file.',
    ENCODE_PRESERVATION_DECISION_REQUIRED: 'This source contains a timed timecode track and linked editing/synchronization relationship that cannot be preserved in this Encode output. Review the explicit per-file choice.',
    REMUX_STREAM_UNSUPPORTED: 'The requested copy could not preserve this stream.',
    REMUX_RELATIONSHIPS_UNKNOWN: 'The file contains stream relationships this copy cannot keep.',
    REMUX_STREAM_GROUP_UNQUALIFIED: 'The file contains stream relationships this copy cannot keep.',
    REMUX_PROGRAM_UNQUALIFIED: 'The file contains stream relationships this copy cannot keep.',
    REMUX_AUXILIARY_UNQUALIFIED: 'This target needs a separately verified chapter carrier.',
  });
  const refusalStatus = Object.freeze({
    unsupported: 'This file could not be prepared for the requested operation.',
    'provenance-issue': 'This file needs attention before it can start.',
    ambiguous: 'This file needs attention before it can start.',
    conflict: 'This file needs attention before it can start.',
    skipped: 'The file was skipped.',
    failed: 'Processing this file failed.',
    success: 'The file was saved with a warning.',
    cancelled: 'Cancelled',
  });

  const mp4AudioClockRefusal = 'REMUX_MKV_AAC_CLOCK_UNQUALIFIED';
  const obsMp4Refusal = 'REMUX_OBS_MP4_UNQUALIFIED';
  function canTryMatroska() {
    return isRemux() && !remuxPreviewBlocked() && remuxTargetAvailable('matroska');
  }

  const recoveryLabels = {
    'publication-uncertain': 'Save unconfirmed',
    'retained-completed': 'Working copy kept',
    'retained-changed-stage': 'Working copy changed',
    'retained-unverified': 'Unverified file kept',
  };
  const nextSteps = {
    source: 'The source changed after inspection. Choose the file again.',
    space: 'The destination ran out of space. Free up space or choose another folder.',
    exists: 'A file with this name already exists. Choose another folder to keep both.',
    worker: 'The media engine stopped. Check the file details before retrying.',
    verification: 'The output failed verification. Keep the original.',
  };
  function recoveryAdvice(facts) {
    if (facts?.outcome === 'publication-uncertain')
      return t('The final file could not be confirmed. Check the output folder before retrying.');
    if (facts && Object.hasOwn(nextSteps, facts.next)) return t(nextSteps[facts.next]);
    if (facts?.outcome === 'retained-completed')
      return t('The working copy passed verification. Check the destination before retrying.');
    if (['retained-changed-stage', 'retained-unverified'].includes(facts?.outcome))
      return t('Keep the original. Do not use the temporary file as a finished video.');
    return '';
  }
  function workingNote(facts) {
    return facts?.workFolder ? t('Working folder in the destination · {folder}', { folder: isolate(facts.workFolder) }) : '';
  }
  function primaryRecovery(items) {
    return items.find(file => file.result?.outcome === 'publication-uncertain')
      || items.find(file => file.result?.retained || file.result?.next === 'space')
      || items.find(file => file.status === 'failed' && file.result?.next)
      || items.find(file => file.status === 'skipped' && file.result?.next);
  }
  function renderRecovery(file) {
    const facts = file?.result;
    const advice = recoveryAdvice(facts);
    visible('result-recovery', Boolean(advice));
    const check = Boolean(advice && facts?.outcome === 'publication-uncertain');
    visible('result-review-lead', check);
    if (check) {
      const count = snapshot.items.filter(item => item.result?.outcome === 'publication-uncertain').length;
      put('result-review-lead', t(count > 1 ? 'Check these files before retrying' : 'Check this file before retrying'));
    }
    if (!advice) return;
    const name = facts.outcome === 'publication-uncertain' && file.outputName ? file.outputName : file.name;
    const title = Object.hasOwn(recoveryLabels, facts.outcome) ? recoveryLabels[facts.outcome] : 'Check before retrying';
    put('result-recovery-title', [t(title), isolate(name)].join(' · '));
    put('result-recovery-advice', advice);
    const note = workingNote(facts);
    visible('result-recovery-work', Boolean(note));
    put('result-recovery-work', note);
    visible('result-recovery-history', Boolean(snapshot.batchId && typeof api.getBatchResult === 'function'));
  }

  function refusalText(reason, code, status) {
    if (typeof reason !== 'string' || !reason) return '';
    if (status === 'failed' && isRemux() && ['REMUX_NATIVE_AV1C', 'REMUX_MKV_AAC_COPY_UNVERIFIED', 'INVALID_OUTPUT'].includes(code))
      return t('The copy failed verification. The original is unchanged.');
    if (studioEnabled() && !isRemux() && status === 'unsupported') {
      if (code === 'RANGE_DURATION_UNKNOWN' || code === 'RANGE_ORIGIN_UNKNOWN')
        return t('This file has no verified trim timeline. Choose Full video to keep the original timing.');
      if (code === 'OPERATION_RESIZE_UNQUALIFIED')
        return t('This resize is unavailable with the current settings. Try Keep source.');
      if (code === 'OPERATION_QUALIFICATION_REQUIRED') {
        if (reason === 'Keep your current encoder for the whole video, or choose a tested resize or trim preset.'
            && snapshot.settings?.recipeId === 'archive-quality-av1-v1')
          return t('For this edit, try AV1 Archive with preset p7 and CQ 30, 32 or 36.');
        return ownedText(reason) || t('This edit is unavailable with these settings. Try Full video and Keep source.');
      }
    }
    if (code === 'CHAPTER_TRIM_AUDIO') return t('To trim this video with chapters, try Precision FLAC under Audio for trims.');
    if (code === 'TIMECODE_UNAVAILABLE') return t('This conversion cannot keep the timecode track and its editing link. The file was left out.');
    if (studioEnabled() && code === 'ENCODE_PRESERVATION_SETTINGS' && reason.includes('H264 CPU / slower / CRF24'))
      return t('Timecode choice requires H.264 CPU, slower, CRF 24, full video, original size and copied audio.');
    if (studioEnabled() && code === 'ENCODE_PRESERVATION_DECISION_REQUIRED')
      return t('Encoding removes the timecode track and its editing link. Review this file before continuing.');
    if (code === 'PROVENANCE_CAPACITY') return t('The output record store is full. Processing stopped before the next file. Keep existing records and review storage.');
    if (code === 'RECOVERY_WRITE_FAILED') return t('The recovery copy could not be completed. Keep all existing files and check available space.');
    if (code === 'ARCHIVE_DEVICE_CHANGED') return t('The NVIDIA GPU or driver changed. Restart the app to check it again.');
    if (code === 'UNSUPPORTED_STREAM' && /^Attached picture stream /.test(reason))
      return t('Encoding would discard the cover image. The file was left out.');
    if (status === 'unsupported' && [mp4AudioClockRefusal, obsMp4Refusal].includes(code) && isRemux()) {
      const message = code === obsMp4Refusal ? t('The app could not verify this recording’s picture and sound timing for MP4.')
        : t('The app could not verify this file’s audio timing for MP4.');
      return canTryMatroska()
        ? message + ' ' + t(directRemux() ? 'To try a stream copy, choose Matroska (.mkv).' : 'To try a stream copy, choose Matroska (.mkv) and prepare again.')
        : message;
    }
    if (aggregateSnapshot && !isRemux() && status === 'unsupported'
        && (code === 'GEOMETRY_ORIENTATION_UNKNOWN' || reason === 'Orientation is missing or malformed.')) {
      return t('The app can’t verify the video’s orientation for this resize. Try Keep source resolution for this file and check it again.');
    }
    if (aggregateSnapshot && status === 'unsupported'
        && reason === 'The transfer characteristic is missing or unknown in all inspected evidence.') {
      return t('This video has no usable transfer tag. The app can’t tell how to reproduce its brightness. Check the source export settings and include the correct color tags.');
    }
    const exact = ownedText(reason);
    if (!locale || exact) return exact;
    const timecode = 'The MP4 copy omits the timed timecode track, its editing link and its starting-timecode label. The original file keeps them.';
    if (reason === timecode + ' Choose whether to continue with this file.') return t(timecode) + ' ' + t('Choose whether to continue with this file.');
    const savedPrefix = 'Output saved. ';
    if (reason.startsWith(savedPrefix)) {
      const warning = ownedText(reason.slice(savedPrefix.length));
      if (warning) return t('Output saved.') + ' ' + warning;
    }
    if (Object.hasOwn(refusalCopy, code)) return t(refusalCopy[code]);
    if (status === 'unsupported' && /^(?:NATIVE_|VENDOR_|AMF_)/.test(code || '')) {
      return t('The selected backend cannot prepare this file with these settings.');
    }
    const fallback = Object.hasOwn(refusalStatus, status) ? t(refusalStatus[status]) : '';
    return [fallback, t(status === 'unsupported' ? 'Inspect technical details for the original refusal.' : 'Review this file’s status and technical details.')].filter(Boolean).join(' ');
  }

  function streamName(stream) {
    const timed = /^Stream (\d+): timed timecode \(tmcd\) and its linked video relationship$/.exec(stream.label || '');
    if (timed) return t('Stream {index}: timed timecode (tmcd) and its linked video relationship', { index: timed[1] });
    const description = /^Stream (\d+): ([\w-]+) \/ ([\w .+-]+)$/.exec(stream.label || '');
    if (description) return t('Stream {index}: {type} / {codec}', { index: description[1], type: isolate(description[2]), codec: isolate(description[3]) });
    return stream.label ? isolate(stream.label) : t('Stream {index}: {type} / {codec}', {
      index: stream.streamIndex, type: isolate(stream.codecType || ''), codec: isolate(stream.codecName || ''),
    });
  }

  let lastPrimaryWorkspace = 'encode';
  let aboutReturnWorkspace = 'help';
  let settingsReturn = 'encode', settingsView = null, runtimeInfo = null;
  let aboutReturnControl = null;
  let activeWorkspace = 'encode';
  let workspaceNavigationRevision = 0;
  // Focus is a presentation cursor, deliberately independent of queue selection
  // and main-owned source/re-encode/omission authority. No draft is cloned here.
  let focusedFileId = null;
  let displayedFileId = null;
  let filesDrawerOpen = false;
  let expandPreparedFiles = false;
  const narrowFilesLayout = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 900px)') : null;
  narrowFilesLayout?.addEventListener('change', syncFilesLayout);
  let selectedReviewKey = null;
  let appDefaults = null, defaultsStatusMessage = '';
  let defaultsLoading = false;
  let defaultsDirty = false;
  let defaultsNeedsReload = false;
  let runtimeRequest = 0;
  let historyLoaded = false;
  let historyLoading = false;
  let historyRequest = 0;
  let historyRecordRequest = 0;
  let historyExportRequest = 0;
  let historyExportLoading = false;
  let historyEvents = [];
  let historyPageStatus = null, historyRecord = null, historyExportNotice = null;
  let historyNextCursor = null;
  let historyCursors = [undefined];
  let historyPage = 0;
  const historySelection = new Set();
  const defaultFields = {
    fullAudioPolicy: 'default-full-audio', rangeAudioPolicy: 'default-range-audio',
    resolution: 'default-resolution', hdrPolicy: 'default-hdr', remuxTarget: 'default-remux-target',
    previewExpanded: 'default-preview-expanded',
  };
  const batchOperationFields = { resolution: 'batch-operation-resolution', fullAudioPolicy: 'batch-operation-full-audio',
    rangeAudioPolicy: 'batch-operation-range-audio', hdrPolicy: 'batch-operation-hdr' };
  let batchOperationEdits = new Set();
  // The paired service supplies the cleared ceilings. Older runtimes keep
  // their original choices. Never infer media support from a menu entry.
  const workbenchResolutions = new Set(Array.from(byId('workbench-resolution').options, option => option.value));
  function applySizeMenu(menu) {
    if (menu?.version !== 1 || !Array.isArray(menu.choices) || menu.choices[0] !== 'source'
        || menu.choices.length > 16 || !menu.choices.slice(1).every(value => typeof value === 'string' && /^[1-9]\d{1,3}$/.test(value))
        || new Set(menu.choices).size !== menu.choices.length) return;
    workbenchResolutions.clear();
    for (const value of menu.choices) workbenchResolutions.add(value);
    for (const id of ['workbench-resolution', 'default-resolution', 'batch-operation-resolution']) {
      const select = byId(id), current = select.value;
      const source = select.options[0];
      select.replaceChildren(source, ...menu.choices.slice(1).map(value => {
        const option = document.createElement('option');
        option.value = value; option.textContent = value + 'p'; option.dir = 'ltr';
        return option;
      }));
      select.value = workbenchResolutions.has(current) ? current : 'source';
    }
  }
  let workbenchResolutionChoice = null;
  let rememberedEncodeResolution = null;
  let workbenchGeometry = null;
  const operationAudioLabels = { copy: 'Copy compatible audio', 'precision-aac': 'Precision AAC', 'precision-flac': 'Precision FLAC' };
  let batchOperationKey = null;
  let operationControlId = 0;
  let draftFiles = new Map();
  let remuxTargetChosen = false;
  let remuxInspection = null;
  let remuxCheckInterrupted = false;
  const directRemux = () => Boolean(aggregateSnapshot) && !developerPreview;
  const preparedRemuxTarget = () => snapshot.operationDraft?.batchDefaults?.values?.remuxTarget
    || snapshot.items?.find(item => item.remux?.target)?.remux.target;
  const remuxTargetChanged = () => isRemux() && snapshot.phase === 'ready'
    && byId('remux-target').value !== preparedRemuxTarget();

  const vendorProfiles = () => capabilities?.vendorProfiles || [];
  const profiles = () => [...(capabilities?.profiles || []), ...vendorProfiles()];
  const selectedVendorProfile = () => vendorProfiles().find(profile => profile.id === byId('profile').value);
  const untestedHardwareNotice = 'Not yet tested on real AMD/Intel hardware. Results are checked after encoding.';
  const recipes = () => capabilities?.recipes || [];
  const selectedProfile = () => profiles().find(profile => profile.id === byId('profile').value);
  const av1StandardChoices = Object.freeze([['av1-p5-30', 30], ['av1-p5-32', 32], ['av1-p5-36', 36]]);
  function canOfferAv1Standard() {
    const profile = selectedProfile();
    return Boolean(aggregateSnapshot && !selectedRecipeId && profile?.available && profile.id === 'av1-nvidia'
      && profile.quality.max >= 36
      && profile.presets.includes('p5') && profileRecipe()?.id === 'archive-quality-av1-v1');
  }
  const av1ArchiveChoices = Object.freeze([['archive-detail', 30], ['archive-balanced', 32], ['archive-small', 36]]);
  const profileRecipe = () => recipes().find(recipe => recipe.profileId === byId('profile').value);
  // Toggling Archive must never change the encoder or switch from CPU to GPU.
  function modeChoice(profile, recipe = null) {
    const saved = rememberedModes[profile.id]?.[recipe ? 'archive' : 'standard'];
    if (saved && (saved.recipeId ?? null) === (recipe?.id ?? null)
        && profile.presets.includes(saved.preset) && Number.isInteger(saved.quality)
        && saved.quality >= profile.quality.min && saved.quality <= profile.quality.max) return saved;
    return recipe ? { recipeId: recipe.id, preset: recipe.preset, quality: recipe.quality }
      : { preset: profile.defaultPreset, quality: profile.quality.default };
  }
  function rememberMode(id, settings) {
    const pair = rememberedModes[id] ||= {};
    pair[settings.recipeId ? 'archive' : 'standard'] = { ...settings };
  }
  const selectedRecipe = () => recipes().find(recipe => recipe.id === selectedRecipeId && recipe.profileId === byId('profile').value);
  const isBusy = () => busyPhases.has(snapshot.phase);
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  // A same-value DOM assignment still creates Windows accessibility work.
  // Only apply this to leaf labels and boolean form properties.
  const setText = (node, value) => { if (node.childElementCount || node.textContent !== value) node.textContent = value; };
  const setDisabled = (node, value) => { if (node.disabled !== Boolean(value)) node.disabled = Boolean(value); };
  const put = (id, value) => setText(byId(id), String(value ?? ''));
  // Selection/attention notices retain their live roles, but recurring Jobs
  // snapshots must not replace unchanged text nodes in those notices.
  const putStatusChange = (id, text) => {
    const node = byId(id);
    if (node.textContent !== text) node.textContent = text;
  };
  const visible = (id, show) => {
    const node = byId(id);
    if (node.hidden !== !show) node.hidden = !show;
  };
  const isGenerated = item => item.origin?.kind === 'generated' || item.status === 'generated';
  const canAuthorize = item => isGenerated(item) && !item.reencodeAuthorized && item.status === 'generated';

  // The default applies to files as they finish inspection. Only a direct
  // checkbox change overrides it. Filters and encoder edits are not choices.
  let includePreviousOutputs = false;
  let selectionUnavailable = false;
  let selectionSaving = false;
  let selectionMessage = '';
  const encodeSelection = window.encoderDesktop?.sourceSelection({ includePreviousOutputs });
  const remuxSelection = window.encoderDesktop?.sourceSelection();
  const intakeViews = new Map();
  const manualSelection = () => automaticEncode() ? encodeSelection : isRemux() && directRemux() ? remuxSelection : null;
  const automaticEncode = () => !developerPreview && !isRemux() && snapshot.backgroundEncode === true;
  const checkingFiles = () => automaticEncode() && (snapshot.phase === 'preparing'
    || snapshot.phase === 'cancelling' && Boolean(snapshot.preparation));
  let encodeInspection = null;
  let updateEncodeSettings = false;
  let encodeSettingsTimer = null;
  let nextResolution;

  function selectedEncodeFiles(items) { return encodeSelection.selected(items); }

  const confirmPriorAtStart = () => automaticEncode() || directRemux() && isRemux() && snapshot.backgroundRemux === true;
  const previousOutput = item => isGenerated(item) || confirmPriorAtStart() && item.origin?.kind === 'legacy';
  function selectedEarlierOutputs() {
    const known = [], possible = [];
    if (confirmPriorAtStart()) for (const item of snapshot.items) {
      if (!selectedIds.has(item.id)) continue;
      if (isGenerated(item)) known.push(item.id);
      else if (item.origin?.kind === 'legacy') possible.push(item.id);
    }
    return { known, possible };
  }
  const formatArguments = args => JSON.stringify(args || [], null, 2);
  function formatEncoderOptions(args = []) {
    const lines = [];
    for (let index = 0; index < args.length; index += 2) {
      lines.push(args.slice(index, index + 2).map(value => JSON.stringify(value)).join(', '));
    }
    return lines.length ? `[\n  ${lines.join(',\n  ')}\n]` : '[]';
  }

  function setWorkspaceTabStop(name) {
    const target = name === 'history' ? 'jobs' : primaryWorkspaces.includes(name) ? name : lastPrimaryWorkspace;
    for (const candidate of primaryWorkspaces) byId(`tab-${candidate}`).tabIndex = candidate === target ? 0 : -1;
  }

  const advancedDialog = byId('advanced-encoding-dialog');
  const fileDialog = byId('file-details-dialog');
  const batchDialog = byId('batch-options-dialog');
  const batchTrigger = byId('open-batch-options');
  const advancedTrigger = byId('toggle-encoder-settings');
  const fileDetailsLauncher = byId('show-file-details');
  const dialogOpeners = new WeakMap();
  const encoderBody = byId('encoder-settings-body');
  const encoderGrid = byId('setup-panel').querySelector('.settings-grid');
  let encoderFieldHomes = [];
  let expert = null;

  function currentExpert() {
    if (!automaticEncode() || !selectedProfile() || byId('profile').disabled) return null;
    return { settings: currentSettings(), limit: byId('workbench-resolution').value,
      resolutionLocked: byId('workbench-resolution').disabled };
  }

  async function applyExpert({ settings, limit }, previous) {
    const changed = settings.preset !== previous.settings.preset || settings.quality !== previous.settings.quality;
    if (changed) {
      byId('preset').value = settings.preset;
      for (const id of ['quality', 'quality-slider']) byId(id).value = settings.quality;
      put('quality-value', settings.quality);
      rememberCurrentSettings();
      refreshRecipe();
    }
    if (limit !== previous.limit) {
      // Publish both choices together so the automatic draft sees one edit.
      if (changed && !hasCurrentResolutionDraft() && !encodeInspection) invalidatePreview(true);
      return chooseEncodeResolution(limit);
    }
    if (changed) {
      invalidatePreview(true);
      return preferenceCommand(flushSettings);
    }
  }

  function focusAvailable(target) {
    if (!target || target.disabled || !document.contains(target)
        || typeof target.getClientRects === 'function' && !target.getClientRects().length) return false;
    for (let ancestor = target; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.hidden || (ancestor.tagName.toLowerCase() === 'dialog' && !ancestor.open)) return false;
    }
    target.focus();
    return document.activeElement === target;
  }

  function openWorkbenchDialog(dialog, opener, focusTarget) {
    if (!dialog.open) {
      dialogOpeners.set(dialog, opener || document.activeElement);
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    focusTarget.focus();
  }

  function finishWorkbenchDialog(dialog) {
    if (dialog.contains(helpDisplay)) closeHelp();
    if (dialog === advancedDialog) {
      if (expert) {
        expert.cancel();
        const capabilities = byId('capability-details');
        capabilities.open = false;
        byId('advanced-capability-panel').insertBefore(capabilities, byId('vendor-beta-note'));
      }
      for (const { field, parent, next } of encoderFieldHomes.reverse()) {
        parent.insertBefore(field, next?.parentElement === parent ? next : null);
      }
      encoderFieldHomes = [];
      advancedTrigger.setAttribute('aria-expanded', 'false');
    }
    if (dialog === batchDialog) batchTrigger.setAttribute('aria-expanded', 'false');
    const opener = dialogOpeners.get(dialog);
    dialogOpeners.delete(dialog);
    const fallback = dialog === advancedDialog ? advancedTrigger : dialog === batchDialog ? batchTrigger : fileDetailsLauncher;
    if (!focusAvailable(opener) && !focusAvailable(fallback)
        && !focusAvailable(dialog === fileDialog && laneKeys.includes(activeWorkspace) ? filesDrawerTrigger(activeWorkspace) : null)) {
      focusAvailable(byId('tab-' + activeWorkspace));
    }
  }

  function closeWorkbenchDialog(dialog) {
    if (!dialog.open) return;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      dialog.open = false;
      finishWorkbenchDialog(dialog);
    }
  }

  function openAdvancedEncoding() {
    if (advancedDialog.open) return;
    closeHelp();
    const session = currentExpert();
    if (automaticEncode() && !session) return;
    visible('expert-panel', Boolean(session));
    visible('classic-advanced-panel', !session);
    advancedDialog.dataset.editor = session ? 'expert' : 'legacy';
    advancedDialog.setAttribute('aria-labelledby', session ? 'expert-heading' : 'advanced-encoding-heading');
    if (session) {
      expert ||= window.encoderDesktop.expertEditor({ byId, t, isolate,
        current: currentExpert, commit: applyExpert, describe: settings => api.getRecipe(settings),
        close: () => closeWorkbenchDialog(advancedDialog) });
      byId('expert-runtime').append(byId('capability-details'));
      const resolutions = Array.from(byId('workbench-resolution').options, option => [option.value, option.textContent]);
      advancedTrigger.setAttribute('aria-expanded', 'true');
      openWorkbenchDialog(advancedDialog, advancedTrigger, byId('expert-heading'));
      return expert.open({ ...session, resolutions, profile: selectedProfile(), recipe: profileRecipe(), available: settingsValid() });
    }
    const fields = Array.from(encoderGrid?.children || []);
    const controls = ['profile', 'preset', 'quality'].map(byId);
    encoderFieldHomes = fields.flatMap((field, index) => controls.some(control => field.contains(control))
      ? [{ field, parent: encoderGrid, next: fields[index + 1] }] : []);
    byId('advanced-controls-slot').append(...encoderFieldHomes.map(({ field }) => field));
    advancedTrigger.setAttribute('aria-expanded', 'true');
    openWorkbenchDialog(advancedDialog, advancedTrigger, byId('advanced-encoding-heading'));
  }

  function renderExactVideoOptions(args = []) {
    const rows = byId('advanced-options-rows');
    rows.replaceChildren();
    for (let index = 0; index < args.length; index += 2) {
      const row = document.createElement('tr'), option = document.createElement('th'), value = document.createElement('td');
      option.setAttribute('scope', 'row');
      option.dir = value.dir = 'ltr';
      option.textContent = args[index];
      value.textContent = args[index + 1] ?? '';
      row.append(option, value);
      rows.append(row);
    }
    visible('advanced-options-empty', args.length === 0);
  }

  function bindWorkbenchDialogs() {
    if (encoderGrid && encoderBody.contains(encoderGrid)) encoderBody.parentElement.insertBefore(encoderGrid, encoderBody);
    encoderBody.hidden = false;
    byId('advanced-controls-panel').append(encoderBody);
    byId('advanced-options-panel').append(byId('current-recipe'));
    const capabilities = byId('advanced-capability-panel');
    capabilities.append(byId('capability-details'), byId('vendor-beta-note'));
    byId('file-details-body').insertBefore(byId('file-inspector'), byId('file-readiness-peer'));
    fileDialog.querySelector('.workbench-dialog-footer').append(byId('focused-file-clear'));
    advancedTrigger.addEventListener('click', openAdvancedEncoding);
    byId('close-advanced-encoding').addEventListener('click', () => closeWorkbenchDialog(advancedDialog));
    for (const id of ['close-file-details', 'close-file-details-header']) {
      byId(id).addEventListener('click', () => closeWorkbenchDialog(fileDialog));
    }
    function showBatchOptions(opener) {
      if (!aggregateSnapshot || batchTrigger.hidden || batchDialog.open) return;
      closeHelp();
      batchTrigger.setAttribute('aria-expanded', 'true');
      byId('batch-options-body').scrollTop = 0;
      openWorkbenchDialog(batchDialog, opener, byId('batch-options-heading'));
    }
    batchTrigger.addEventListener('click', () => showBatchOptions(batchTrigger));
    const reviewEdits = byId('review-operation-edits');
    reviewEdits.addEventListener('click', () => {
      if (!aggregateSnapshot || isRemux() || reviewEdits.hidden || !discardableOperationDraft()) return;
      if (batchOperationEdits.size) return showBatchOptions(reviewEdits);
      // The user may have filtered the edited row out of view. Recover the
      // actual editor without changing the current selection or filter.
      const pending = [...itemRows.values()].find(entry => entry.operationEdits.size && draftFiles.has(entry.item.id));
      if (!pending) return;
      focusFile(pending.item.id, true, reviewEdits);
      pending.operationEditor.open = true;
      const [field] = pending.operationEdits;
      const control = pending.operationControls[field === 'range' ? 'mode'
        : field === 'aacBitrateKbps' && pending.operationControls.audioPolicy.value !== 'precision-aac' ? 'audioPolicy' : field];
      if (!focusAvailable(control)) focusAvailable(pending.operationEditor.querySelector('summary'));
      pending.operationEditor.scrollIntoView?.({ block: 'start', inline: 'nearest' });
    });
    for (const id of ['close-batch-options', 'back-from-batch-options']) {
      byId(id).addEventListener('click', () => closeWorkbenchDialog(batchDialog));
    }
    for (const dialog of [advancedDialog, fileDialog, batchDialog]) {
      dialog.addEventListener('close', () => finishWorkbenchDialog(dialog));
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        if (activeHelp && dialog.contains(helpDisplay) && !helpDisplay.hidden) closeHelp(true);
        else closeWorkbenchDialog(dialog);
      });
    }
    fileDetailsLauncher?.addEventListener('click', () => {
      const id = itemRows.has(focusedFileId) ? focusedFileId
        : [...selectedIds].find(id => itemRows.has(id)) || [...itemRows].find(([, entry]) => !entry.row.hidden)?.[0] || itemRows.keys().next().value;
      if (!id) return;
      focusFile(id, true, fileDetailsLauncher);
      const entry = itemRows.get(id);
      if (studioReview() && !isRemux() && entry?.item.encodePreservation && fileDialog.open && !entry.remuxDetails.hidden) {
        entry.remuxDetails.open = true;
        focusAvailable(entry.remuxDetails.querySelector('summary'));
        entry.remuxDetails.scrollIntoView?.({ block: 'start', inline: 'nearest' });
      }
    });
  }

  function showAbout(returnControl, returnWorkspace = activeWorkspace) {
    aboutReturnWorkspace = returnWorkspace;
    aboutReturnControl = returnControl;
    activateWorkspace('help');
    visible('help-topics', false);
    visible('about-panel', true);
    put('about-back', t(returnWorkspace === 'help' ? 'Back to Help' : returnWorkspace === 'settings' ? 'Back to Settings' : 'Back to workbench'));
    byId('help-heading').focus();
  }

  function closeAppMenu() {
    byId('app-menu').open = false;
  }

  // Workspace navigation changes presentation only. It never prepares, cancels
  // or changes main-owned plans. Manual keyboard activation avoids starting a
  // disk-backed History read merely while arrowing through the tab labels.
  function leaveFolders() {
    if (selectionMessage === 'Saved for new Encode batches.') {
      selectionMessage = '';
      putStatusChange('previous-outputs-status', '');
    }
  }

  function activateWorkspace(name, focusPanel = false) {
    if (!workspaceNames.includes(name)) return;
    workspaceNavigationRevision++;
    const switched = name !== activeWorkspace;
    if (switched && activeWorkspace === 'settings') leaveFolders();
    if (name === 'settings' && switched && activeWorkspace !== 'help') settingsReturn = activeWorkspace;
    else if (name === 'settings' && activeWorkspace === 'help' && byId('about-panel').hidden) settingsReturn = lastPrimaryWorkspace;
    activeWorkspace = name;
    if (primaryWorkspaces.includes(name)) lastPrimaryWorkspace = name;
    else if (name === 'history') lastPrimaryWorkspace = 'jobs';
    closeHelp();
    closeAppMenu();
    setWorkspaceTabStop(name);
    for (const candidate of workspaceNames) {
      if (primaryWorkspaces.includes(candidate)) {
        byId(`tab-${candidate}`).setAttribute('aria-selected', String(candidate === name || candidate === 'jobs' && name === 'history'));
      }
      visible(`workspace-${candidate}`, candidate === name);
    }
    byId('tab-jobs').setAttribute('aria-controls', name === 'history' ? 'workspace-history' : 'workspace-jobs');
    visible('activity-nav', name === 'jobs' || name === 'history');
    byId('activity-current').setAttribute('aria-pressed', String(name === 'jobs'));
    byId('tab-history').setAttribute('aria-pressed', String(name === 'history'));
    if (name === 'help') {
      visible('help-topics', true);
      visible('about-panel', false);
    }
    // Navigation never prepares or starts a main-owned operation.
    visible('location-panel', name === 'encode' || name === 'remux');
    put('location-source-permission', t('Select all eligible includes compatible generated outputs in this batch.'));
    if (name === 'remux') {
      renderRemuxSummary();
      if (!appDefaults && !defaultsLoading) void loadAppDefaults();
    }
    if (switched) byId('workspace-viewport').scrollTop = 0;
    if (focusPanel) byId(`workspace-${name}`).focus();
    if (name === 'settings' && !appDefaults && !defaultsLoading) void loadAppDefaults();
    if (name === 'history') {
      if (!historyLoaded && !historyLoading) void loadHistoryPage();
      if (!savedBatchResult) void loadSavedBatches();
    }
    if (name === 'help') void loadRuntimeInformation();
    if (laneKeys.includes(name)) showOperation(name);
    if (aggregateSnapshot) render();
  }

  function localError(id, error) {
    const message = error?.message || (error ? String(error) : '');
    put(id, t(message)); visible(id, Boolean(message));
  }

  const interfaceSizes = ['compact', 'comfortable', 'large', 'extra-large'];
  let appearance = null;
  let appearanceSaving = false;
  function showAppearance(result) {
    if (!result || !(result.schema === 1 && result.interfaceSize === undefined
        || result.schema === 2 && interfaceSizes.includes(result.interfaceSize))
      || !Object.hasOwn(appearanceNames, result.theme)
      || typeof result.persistence?.persisted !== 'boolean') throw new Error(t('The appearance preference could not be read.'));
    appearance = result;
    // Only inert, main-validated theme names reach CSS. Appearance never
    // adopts processing defaults, changes a draft, or grants media authority.
    document.querySelector('html').dataset.theme = result.theme;
    byId('appearance-theme').value = result.theme;
    const size = result.interfaceSize ?? 'comfortable';
    document.documentElement.dataset.interfaceSize = size;
    byId('interface-size').value = size;
    renderAppearanceStatus();
  }

  function renderAppearanceStatus() {
    if (!appearance) return;
    const { theme, persistence, notices = [] } = appearance;
    const message = persistence.persisted ? '{theme} theme saved on this device.'
      : persistence.state === 'default' ? 'Using the default theme.' : '{theme} theme is in use; no saved preference was confirmed.';
    put('appearance-status', [t(message, { theme: t(appearanceNames[theme]) }),
      ...(Array.isArray(notices) ? notices.map(notice => ownedText(notice) || notice) : [])].join(' '));
  }

  async function loadAppearance() {
    byId('appearance-theme').disabled = true;
    try {
      if (typeof api?.getAppearance !== 'function') throw new Error(t('Appearance controls are unavailable. Reopen the application.'));
      showAppearance(await api.getAppearance());
    } catch (error) {
      localError('appearance-error', error);
      put('appearance-status', t('Using the current application appearance. A saved choice was not confirmed.'));
    } finally { byId('appearance-theme').disabled = byId('interface-size').disabled = !appearance; }
  }

  async function saveAppearance() {
    if (!appearance || appearanceSaving) return;
    const theme = byId('appearance-theme').value;
    if (!Object.hasOwn(appearanceNames, theme)) {
      byId('appearance-theme').value = appearance.theme;
      localError('appearance-error', new Error(t('Choose Terminal, Light, or Classic.')));
      return;
    }
    appearanceSaving = true; byId('appearance-theme').disabled = byId('interface-size').disabled = true;
    localError('appearance-error', null); put('appearance-status', t('Saving your theme…'));
    try {
      // Dispatch immediately from change, without a timer or beforeunload
      // promise. Main owns the accepted write and drains it before exit.
      showAppearance(await api.saveAppearance({ theme }));
    } catch (error) {
      byId('appearance-theme').value = appearance.theme;
      localError('appearance-error', error);
      put('appearance-status', t('The theme was not saved. Your previous appearance remains in use. Reopen the application before trying again.'));
    } finally { appearanceSaving = false; byId('appearance-theme').disabled = byId('interface-size').disabled = false; }
  }

  byId('appearance-theme').addEventListener('change', saveAppearance);
  byId('interface-size').addEventListener('change', async () => {
    const field = byId('interface-size');
    const interfaceSize = field.value;
    if (!appearance || appearanceSaving || !interfaceSizes.includes(interfaceSize)) {
      field.value = appearance?.interfaceSize ?? 'comfortable';
      return;
    }
    appearanceSaving = field.disabled = byId('appearance-theme').disabled = true;
    localError('appearance-error', null);
    put('size-status', '');
    try {
      const result = await api.saveAppearance({ interfaceSize });
      if (result?.interfaceSize !== interfaceSize || result.persistence?.persisted !== true) {
        throw new Error(t('Could not save the interface size. Your previous setting is still in use.'));
      }
      showAppearance(result);
      put('size-status', t('Interface size saved on this device.'));
    } catch (error) {
      field.value = appearance.interfaceSize ?? 'comfortable';
      localError('appearance-error', error);
      put('size-status', t('Could not save the interface size. Your previous setting is still in use.'));
    } finally {
      appearanceSaving = field.disabled = byId('appearance-theme').disabled = false;
    }
  });

  function renderDefaultActions() {
    byId('app-settings-fields').disabled = !appDefaults || defaultsLoading || Boolean(appDefaults.persistence?.resetRequired);
    byId('app-settings-save').disabled = !appDefaults || defaultsLoading || !defaultsDirty || defaultsNeedsReload || Boolean(appDefaults.persistence?.resetRequired);
    byId('app-settings-reset').disabled = !appDefaults || defaultsLoading || defaultsNeedsReload;
    byId('app-settings-reload').disabled = defaultsLoading;
    refreshSettingsView();
  }

  function showAppDefaults(result, message = '') {
    if (!result || result.schema !== 1 || !Number.isSafeInteger(result.revision) || !result.defaults) throw new Error(t('App Settings could not be read.'));
    appDefaults = result;
    const mayApplyRemuxDefault = directRemux()
      ? !remuxInspection && aggregateSnapshot.workspaces.remux.phase === 'idle'
      : !isRemux();
    if (!remuxTargetChosen && mayApplyRemuxDefault) byId('remux-target').value = result.defaults.remuxTarget;
    for (const [field, id] of Object.entries(defaultFields)) {
      if (field === 'previewExpanded') byId(id).checked = result.defaults[field] === true;
      else byId(id).value = result.defaults[field];
    }
    defaultsDirty = false; defaultsNeedsReload = false;
    defaultsStatusMessage = message;
    renderDefaultsStatus();
    renderRemuxSummary();
  }

  function renderDefaultsStatus() {
    if (!appDefaults) return;
    const { revision, persistence: state = {}, notices = [] } = appDefaults;
    if (state.state === 'ready' && !state.persisted && !state.resetRequired && !notices.length && revision === 0 && !defaultsStatusMessage) {
      put('app-settings-status', t('Using factory defaults.'));
      return;
    }
    put('app-settings-status', [t(defaultsStatusMessage), t('Revision {revision}.', { revision }),
      state.persisted ? t('Confirmed saved locally.') : state.resetRequired ? t('Stored settings need explicit recovery.')
        : t('Current defaults are not yet confirmed saved.'), ...notices.map(notice => ownedText(notice) || notice)].filter(Boolean).join(' '));
  }

  async function loadAppDefaults() {
    if (defaultsLoading) return;
    defaultsLoading = true; renderDefaultActions(); localError('app-settings-error', null);
    put('app-settings-status', t('Reading stored defaults…'));
    try { showAppDefaults(await api.getAppSettings()); }
    catch (error) { localError('app-settings-error', error); put('app-settings-status', t('Stored defaults could not be loaded. Current jobs were not changed.')); }
    finally { defaultsLoading = false; renderDefaultActions(); }
  }

  async function saveAppDefaults(reset = false) {
    if (!appDefaults || defaultsLoading || defaultsNeedsReload || (!reset && !defaultsDirty)) return;
    const request = { revision: appDefaults.revision };
    if (!reset) request.defaults = Object.fromEntries(Object.entries(defaultFields).map(([field, id]) =>
      [field, field === 'previewExpanded' ? byId(id).checked : byId(id).value]));
    defaultsLoading = true; renderDefaultActions(); localError('app-settings-error', null);
    try {
      showAppDefaults(await (reset ? api.resetAppSettings(request) : api.saveAppSettings(request)),
        reset ? 'Factory defaults restored.' : 'Defaults saved for new batches.');
    } catch (error) {
      defaultsNeedsReload = true;
      localError('app-settings-error', error);
      put('app-settings-status', t('Save was not confirmed. Your form values are still visible. Reload stored defaults to review their current revision before retrying.'));
    } finally { defaultsLoading = false; renderDefaultActions(); }
  }

  function showRuntimeInformation(information) {
      const desktop = information.desktop;
      const kind = { development: 'Source build', 'installed-folder': 'Installed folder',
        'portable-folder': 'Portable folder', package: 'Windows package' }[desktop?.kind];
      if (kind) put('about-build-label', ['Windows', information.architecture, t(kind)].filter(Boolean).join(' · '));
      const engines = ['ffmpeg','ffprobe'].map(name => {
        const media = information.media?.[name];
        return name + ' ' + (media?.status === 'observed' && media.version ? media.version : t('Not reported'));
      });
      put('engine-summary', engines.join(' · '));
      put('about-app-version', information.appVersion || '—');
      for (const name of ['ffmpeg', 'ffprobe']) {
        const media = information.media?.[name];
        put(`about-${name}-version`, media?.status === 'observed' && media.version ? media.version : '—');
      }
      const rows = [['Application', information.appVersion], ['Electron', information.electron], ['Chromium', information.chromium],
        ['Node.js', information.node], ['Platform / architecture', [information.platform, information.architecture].filter(Boolean).join(' / ')]];
      if (kind) rows.push(['Build', t(kind)]);
      if (desktop?.archiveSha256) rows.push(['ASAR SHA-256', desktop.archiveSha256]);
      if (desktop?.data) rows.push(['App data', desktop.data]);
      for (const name of ['ffmpeg', 'ffprobe']) {
        const media = information.media?.[name];
        rows.push([name, media?.status === 'observed' && media.version ? media.version : t('Not yet observed in this session')]);
      }
      const list = byId('runtime-information'); list.replaceChildren();
      for (const [label, value] of rows) {
        const term = document.createElement('dt'); term.textContent = t(label);
        const detail = document.createElement('dd'); detail.textContent = value || t('Not reported by this runtime');
        if (label === 'App data' || label === 'ASAR SHA-256' || label === 'Application') {
          detail.dir = 'ltr';
          detail.setAttribute('data-i18n-raw', '');
        }
        list.append(term, detail);
      }
      put('runtime-locations', ['ffmpeg', 'ffprobe'].map(name => `${name}: ${information.media?.[name]?.executable || t('Not reported')}`).join('\n'));
  }

  async function loadRuntimeInformation() {
    const request = ++runtimeRequest;
    byId('runtime-refresh').disabled = true;
    localError('runtime-error', null); put('runtime-status', t('Reading reported runtime versions…'));
    try {
      const information = await api.getRuntimeInformation();
      if (request !== runtimeRequest) return;
      runtimeInfo = information;
      showRuntimeInformation(information);
      put('runtime-status', t('Reported by the running application. A version observation does not establish encoder or device availability.'));
    } catch (error) { if (request === runtimeRequest) { localError('runtime-error', error); put('runtime-status', t('Current runtime information is unavailable. Any previous display below has not been refreshed.')); } }
    finally { if (request === runtimeRequest) byId('runtime-refresh').disabled = false; }
  }

  function historyStatus(status) {
    return [status?.available === false ? 'History is currently unavailable.' : '', status?.incomplete ? 'Known gaps: diagnostic history is incomplete.' : '',
      ...(status?.notices || [])].filter(Boolean).map(notice => t(notice)).join(' ');
  }

  function renderHistoryPageStatus() {
    put('history-status', [t('Page {page} · {count} saved events.', { page: historyPage + 1, count: historyEvents.length }),
      historyStatus(historyPageStatus)].filter(Boolean).join(' '));
  }

  const diagnosticStages = {
    startup: 'Startup', session: 'Session', admission: 'Admission', inspection: 'Inspection', preparation: 'Preparation',
    capability: 'Encoder availability', invocation: 'Tool invocation', encoding: 'Encoding', validation: 'Validation',
    publication: 'Publication', cancellation: 'Cancellation', shutdown: 'Shutdown', recovery: 'Recovery', global: 'Application',
  };
  const diagnosticSeverity = { info: 'Information', warning: 'Warning', error: 'Error' };
  const diagnosticOutcome = { completed: 'Completed', cancelled: 'Cancelled', failed: 'Failed', interrupted: 'Interrupted' };
  const diagnosticLabel = (labels, value) => Object.hasOwn(labels, value) ? t(labels[value]) : value ? isolate(value) : '';

  function syncHistorySelection() {
    put('history-selection-count', t('{count} selected across pages (maximum 50)', { count: historySelection.size }));
    byId('history-export').disabled = !historySelection.size || historyLoading || historyExportLoading;
    byId('history-clear-selection').disabled = !historySelection.size || historyExportLoading;
    for (const checkbox of byId('history-items').querySelectorAll('input[type="checkbox"]')) {
      checkbox.checked = historySelection.has(checkbox.dataset.eventId);
      checkbox.disabled = historyExportLoading || (!checkbox.checked && historySelection.size >= 50);
    }
  }

  function invalidateHistoryExport() {
    historyExportRequest++;
    historyExportNotice = null;
    visible('history-export-panel', false); byId('history-export-text').value = '';
  }

  function renderHistoryRows() {
    const list = byId('history-items'); list.replaceChildren();
    for (const event of historyEvents) {
      const row = document.createElement('tr');
      const use = document.createElement('td'); use.className = 'selection-cell';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.dataset.eventId = event.id;
      checkbox.setAttribute('aria-label', t('Select {reason} for redacted export', { reason: isolate(event.reason) }));
      checkbox.addEventListener('change', () => {
        if (checkbox.checked && historySelection.size < 50) historySelection.add(event.id);
        else historySelection.delete(event.id);
        invalidateHistoryExport(); syncHistorySelection();
      });
      use.append(checkbox);
      const description = document.createElement('td');
      const title = document.createElement('p'); title.className = 'history-event-title'; title.textContent = [diagnosticLabel(diagnosticStages, event.stage), isolate(event.reason)].join(' · ');
      const time = document.createElement('p'); time.className = 'history-event-time'; time.textContent = batchResultDate(event.at);
      description.append(title, time);
      const action = document.createElement('td');
      const severity = document.createElement('span'); severity.className = 'history-event-severity'; severity.textContent = [diagnosticLabel(diagnosticSeverity, event.severity), diagnosticLabel(diagnosticOutcome, event.outcome)].filter(Boolean).join(' · ');
      const details = document.createElement('button'); details.type = 'button'; details.className = 'subtle'; details.textContent = t('Inspect record');
      details.setAttribute('aria-label', t('Inspect {reason}', { reason: isolate(event.reason) }));
      details.addEventListener('click', () => { void loadHistoryRecord(event.id); });
      action.append(severity, details); row.append(use, description, action); list.append(row);
    }
    visible('history-empty', historyEvents.length === 0);
    syncHistorySelection();
  }

  async function loadHistoryPage(reset = false, nextPage = historyPage) {
    if (historyLoading) return;
    if (reset) {
      historyCursors = [undefined]; nextPage = 0; historySelection.clear();
      invalidateHistoryExport(); historyRecordRequest++; historyRecord = null; visible('history-record', false);
    }
    const request = ++historyRequest;
    historyLoading = true; localError('history-error', null);
    for (const id of ['history-refresh', 'history-newer', 'history-more']) byId(id).disabled = true;
    syncHistorySelection(); put('history-status', t('Reading saved events…'));
    try {
      const cursor = historyCursors[nextPage];
      const result = await api.getDiagnosticHistory({ limit: 50, ...(cursor === undefined ? {} : { cursor }) });
      if (request !== historyRequest) return;
      if (!Array.isArray(result.events) || result.persisted === false) throw new Error(historyStatus(result.status) || t('Saved history could not be read.'));
      historyEvents = result.events; historyNextCursor = result.nextCursor; historyPage = nextPage; historyLoaded = true;
      historyPageStatus = result.status || {};
      renderHistoryPageStatus();
      renderHistoryRows();
    } catch (error) { historyPageStatus = null; localError('history-error', error); put('history-status', t('History could not be refreshed. Any previously shown records remain unchanged.')); }
    finally {
      historyLoading = false; byId('history-refresh').disabled = false;
      byId('history-newer').disabled = historyPage === 0;
      byId('history-more').disabled = !historyNextCursor;
      syncHistorySelection();
    }
  }

  function renderHistoryRecord(result) {
    const { stderr, ...event } = result.event;
    put('history-record-heading', t('Local record · {reason}', { reason: isolate(event.reason) }));
    put('history-record-json', JSON.stringify(event, null, 2));
    const warnings = [historyStatus(result.status), event.messageTruncated ? t('Message was truncated.') : '', event.contextTruncated ? t('Context was truncated.') : '',
      stderr?.truncated ? t('Only a tail of process diagnostics was captured.') : '', stderr && !Object.hasOwn(stderr, 'totalBytes') ? t('Upstream diagnostic capture completeness is unknown.') : '',
      stderr?.unavailable ? t('Captured process diagnostics are missing or changed.') : ''].filter(Boolean).join(' ');
    visible('history-record-notice', Boolean(warnings)); put('history-record-notice', warnings);
    visible('history-stderr', Boolean(stderr)); put('history-stderr-text', stderr?.unavailable ? t('Captured text is unavailable.') : stderr?.text || t('No diagnostic text was captured.'));
  }

  async function loadHistoryRecord(eventId) {
    const request = ++historyRecordRequest;
    historyRecord = null;
    localError('history-error', null); visible('history-record', true);
    put('history-record-json', t('Loading the selected local record…'));
    visible('history-stderr', false); visible('history-record-notice', false);
    try {
      // Only the ID returned by History crosses this bridge. No displayed path
      // or record field becomes a read, export or filesystem capability.
      const result = await api.getDiagnosticRecord({ eventId });
      if (request !== historyRecordRequest) return;
      if (!result.event) throw new Error(historyStatus(result.status) || t('This record is missing, changed or expired.'));
      historyRecord = result;
      renderHistoryRecord(result);
    } catch (error) {
      if (request === historyRecordRequest) { put('history-record-json', t('The selected record could not be read.')); localError('history-error', error); }
    }
  }

  function renderHistoryExportNotice() {
    put('history-export-notice', [t(historyExportNotice.notice || ''), historyStatus(historyExportNotice.status)].filter(Boolean).join(' '));
  }

  async function previewHistoryExport() {
    if (!historySelection.size || historyExportLoading) return;
    invalidateHistoryExport();
    const request = historyExportRequest;
    const eventIds = [...historySelection];
    historyExportLoading = true; syncHistorySelection(); localError('history-error', null);
    try {
      const result = await api.getDiagnosticExportPreview({ eventIds });
      if (request !== historyExportRequest) return;
      if (!result.data || typeof result.json !== 'string') throw new Error(historyStatus(result.status) || t('Redacted preview could not be created.'));
      byId('history-export-text').value = result.json;
      historyExportNotice = { notice: result.data.notice, status: result.status };
      renderHistoryExportNotice();
      visible('history-export-panel', true);
    } catch (error) { if (request === historyExportRequest) localError('history-error', error); }
    finally { historyExportLoading = false; syncHistorySelection(); }
  }

  function duration(value) {
    if (!finite(value) || value < 0) return '—';
    const seconds = Math.floor(value);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const remainder = seconds % 60;
    return hours
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
      : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function bytes(value) {
    if (!finite(value) || value < 0) return '—';
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    let number = value;
    let index = 0;
    while (number >= 1024 && index < units.length - 1) { number /= 1024; index++; }
    return `${measuredNumber(number.toFixed(index ? 1 : 0))} ${units[index]}`;
  }

  function currentSettings() {
    return { profileId: byId('profile').value, preset: byId('preset').value, quality: byId('quality').valueAsNumber,
      ...(selectedRecipeId ? { recipeId: selectedRecipeId } : {}) };
  }

  function settingsValid(requireAvailable = true) {
    const profile = selectedProfile();
    const settings = currentSettings();
    return Boolean(profile && (!requireAvailable || profile.available) && profile.presets.includes(settings.preset)
      && Number.isInteger(settings.quality) && settings.quality >= profile.quality.min
      && settings.quality <= profile.quality.max
      && (!requireAvailable || !selectedRecipeId || selectedRecipe()?.available));
  }

  function describeSettings(settings) {
    if (!settings) return '';
    const profile = profiles().find(item => item.id === settings.profileId);
    const recipe = recipes().find(item => item.id === settings.recipeId);
    const compactAv1 = aggregateSnapshot && profile?.id === 'av1-nvidia'
      && recipe?.id === 'archive-quality-av1-v1';
    const labels = [t(profile?.label || settings.profileId),
      settings.recipeId ? t(compactAv1 ? 'Archive Quality' : recipe?.label || settings.recipeId) : ''].filter(Boolean);
    return t('{profile} · preset {preset} · {mode} {quality}', {
      profile: labels.join(' · '), preset: isolate(settings.preset),
      mode: profile?.quality.mode ? isolate(profile.quality.mode) : t('Quality'), quality: settings.quality,
    });
  }

  // Snapshot revisions prevent a delayed invoke response from repainting an
  // older batch after an update event already delivered a newer state.
  function captureOperationView() {
    return {
      snapshot, inputFolder, includeSubfolders, outputFolder, selectedIds, reencodeChoices, selectionPlanId, selectionDraftId,
      preparedFolderPair, dirty, editing, uiError, cancelPending, cancelSettlementFailure,
      itemRows, batchFilter, previewCollapsed, previousAttention, focusedFileId, displayedFileId,
      filesDrawerOpen, expandPreparedFiles, batchOperationEdits, batchOperationKey, snapshotReceivedAt,
      batchFields: Object.fromEntries(Object.entries(batchOperationFields).map(([name, id]) => [name, byId(id).value])),
    };
  }

  function emptyOperationView() {
    return {
      snapshot: idleSnapshot(), inputFolder: null, includeSubfolders: false, outputFolder: null,
      selectedIds: new Set(), reencodeChoices: new Set(), selectionPlanId: null, selectionDraftId: null,
      preparedFolderPair: null, dirty: true, editing: true, uiError: '', cancelPending: false, cancelSettlementFailure: null,
      itemRows: new Map(), batchFilter: 'all', previewCollapsed: false, previousAttention: new Set(),
      focusedFileId: null, displayedFileId: null, filesDrawerOpen: false, expandPreparedFiles: false,
      batchOperationEdits: new Set(), batchOperationKey: null, snapshotReceivedAt: performance.now(), batchFields: {},
    };
  }

  function restoreOperationView(view) {
    ({ snapshot, inputFolder, includeSubfolders, outputFolder, selectedIds, reencodeChoices, selectionPlanId, selectionDraftId,
      preparedFolderPair, dirty, editing, uiError, cancelPending, cancelSettlementFailure,
      itemRows, batchFilter, previewCollapsed, previousAttention, focusedFileId, displayedFileId,
      filesDrawerOpen, expandPreparedFiles, batchOperationEdits, batchOperationKey, snapshotReceivedAt } = view);
    for (const [name, value] of Object.entries(view.batchFields)) byId(batchOperationFields[name]).value = value;
  }

  function editOperationView(lane, edit) {
    const current = !aggregateSnapshot || lane === displayedOperation;
    const view = current ? captureOperationView() : operationViews.get(lane);
    if (!view) return;
    edit(view);
    if (current) restoreOperationView(view);
  }

  function operationSnapshot(next, lane) { return next?.workspaces?.[lane] ?? next; }

  function showOperation(lane) {
    if (!aggregateSnapshot || lane === displayedOperation) return;
    operationViews.set(displayedOperation, captureOperationView());
    byId('batch-items').replaceChildren();
    byId('focused-file-details-slot').replaceChildren();
    displayedOperation = lane;
    restoreOperationView(operationViews.get(lane) ?? emptyOperationView());
    selectedReviewKey = null;
    byId('selected-review').open = false;
    lastJobAnnouncement = null;
    applyOperationSnapshot(aggregateSnapshot.workspaces[lane]);
  }

  function applySnapshot(next) {
    if (!next || !Number.isInteger(next.revision)) return;
    if (next.workspaces?.encode && next.workspaces?.remux) {
      if (aggregateSnapshot && next.revision < aggregateSnapshot.revision) return;
      if (!aggregateSnapshot) {
        displayedOperation = laneKeys.includes(activeWorkspace) ? activeWorkspace : 'encode';
        operationViews.set(laneKeys.find(lane => lane !== displayedOperation), emptyOperationView());
      }
      aggregateSnapshot = next;
      cancelSupersededRemuxCheck();
      applyOperationSnapshot(next.workspaces[displayedOperation]);
      return;
    }
    if (!aggregateSnapshot) applyOperationSnapshot(next);
  }

  function applyOperationSnapshot(next) {
    if (!next || !Number.isInteger(next.revision) || next.revision < snapshot.revision) return;
    const preview = next.developerProduct?.enabled ? next.developerProduct
      : next.developerOrdinary?.enabled ? next.developerOrdinary
      : next.developerFullCopy?.enabled ? next.developerFullCopy
      : next.developerResize?.enabled ? next.developerResize : next.developerKeep720;
    if (preview?.enabled) {
      developerPreview = preview;
      developerSessionClosed ||= preview.relaunchRequired === true;
    }
    const previousPhase = snapshot.phase;
    const previousBatch = snapshot.batchId;
    // A new accepted preparation supersedes the failed cancellation; navigation
    // or a repeated terminal event alone is not evidence of cleanup settlement.
    if (cancelSettlementFailure && next.phase === 'ready' && next.planId && next.planId !== cancelSettlementFailure.planId) cancelSettlementFailure = null;
    // Keep the last file list steady while main recalculates destinations.
    // Start and edits remain unavailable until the new plan has settled.
    const updating = next.backgroundEncode && next.operationDraft?.id && next.operationDraft.id === snapshot.operationDraft?.id
      && (next.phase === 'ready' && next.encodingSettingsStale || next.phase === 'preparing' && next.preparation?.updatingSettings);
    snapshot = updating ? { ...next, items: snapshot.items } : next;
    snapshotReceivedAt = performance.now();
    if (aggregateSnapshot && next.encodingSettingsStale === true) dirty = true;
    if (isBusy()) editing = false;
    if (terminalPhases.has(next.phase) && (busyPhases.has(previousPhase) || previousBatch !== next.batchId)) {
      searches.delete(currentOperation());
      editing = false;
      if (aggregateSnapshot) {
        batchFilter = 'all';
        previewCollapsed = false;
        filesDrawerOpen = true;
      }
    }
    if (automaticEncode() && next.phase === 'cancelled' && !next.queuedFileIds?.length) {
      // Cancelling file discovery returns to the same folders. No job ran.
      editing = dirty = true;
      updateEncodeSettings = false;
      selectedIds.clear();
    }
    if (checkingFiles() && next.planId && !next.preparation?.updatingSettings) {
      selectedIds = selectedEncodeFiles(next.items);
      filesDrawerOpen = true;
      previewCollapsed = false;
    }
    if (next.phase === 'ready' && next.planId && selectionPlanId !== next.planId && !updating) {
      selectionPlanId = next.planId;
      byId('selected-review').open = false;
      reencodeChoices.clear();
      const sameDraft = next.operationDraft?.id && selectionDraftId === next.operationDraft.id;
      const retained = intakeViews.get(displayedOperation);
      const continuing = !sameDraft && retained && next.items.some(item => retained.ids.has(item.id));
      if (!sameDraft) intakeViews.delete(displayedOperation);
      if (!sameDraft && isRemux() && preparedRemuxTarget() && !(directRemux() && remuxTargetChosen)) byId('remux-target').value = preparedRemuxTarget();
      selectedIds = automaticEncode() ? selectedEncodeFiles(next.items)
        : isRemux() && (continuing || confirmPriorAtStart()) ? remuxSelection.selected(next.items) : new Set((next.items || []).filter(item => sameDraft
        ? selectedIds.has(item.id) && selectableStatuses.has(item.status) : item.status === 'ready').map(item => item.id));
      selectionDraftId = next.operationDraft?.id || null;
      dirty = Boolean(next.encodingSettingsStale || automaticEncode() && updateEncodeSettings);
      if (aggregateSnapshot) {
        if (!sameDraft) {
          if (!continuing && !retained && previousPhase !== 'preparing') searches.delete(currentOperation());
          batchFilter = continuing ? retained.filter : 'all';
          if (continuing && next.items.some(item => item.id === retained.focus)) focusedFileId = retained.focus;
          filesDrawerOpen = true;
          previewCollapsed = false;
        }
      } else batchFilter = next.items.some(item => attentionStatuses.has(item.status)) ? 'attention' : 'all';
      if (!sameDraft) expandPreparedFiles = appDefaults?.defaults.previewExpanded === true;
      if (!aggregateSnapshot && !expandPreparedFiles) previewCollapsed = batchFilter === 'all' && next.items.length > 20;
      else if (!aggregateSnapshot && (!sameDraft || batchFilter === 'attention')) previewCollapsed = false;
      if (!sameDraft && expandPreparedFiles) filesDrawerOpen = true;
      previousAttention = new Set(next.items.filter(item => attentionStatuses.has(item.status)).map(item => `${item.id}:${item.status}`));
    } else if (next.phase !== 'preparing' && next.phase !== 'checking') {
      const attention = new Set((next.items || []).filter(item => attentionStatuses.has(item.status)).map(item => `${item.id}:${item.status}`));
      if (!aggregateSnapshot && [...attention].some(key => !previousAttention.has(key))) {
        batchFilter = 'attention';
        previewCollapsed = false;
      }
      previousAttention = attention;
    }
    render();
  }

  function setError(error) {
    uiError = error?.message || String(error || 'The operation could not be completed.');
    render();
  }

  function viewPendingCommands() {
    return pendingCommands + (aggregateSnapshot ? operationCommandCounts.get(displayedOperation) ?? 0 : 0);
  }

  async function command(action, { followRemuxCheck = false } = {}) {
    const focusBefore = followRemuxCheck ? document.activeElement : null;
    const navigation = workspaceNavigationRevision;
    const lane = currentOperation();
    const coordinated = Boolean(aggregateSnapshot);
    if (coordinated) operationCommandCounts.set(lane, (operationCommandCounts.get(lane) ?? 0) + 1);
    else pendingCommands++;
    uiError = '';
    // The check sets its own state synchronously. Keep its focused target enabled.
    if (action !== inspectRemuxSelection) render();
    try { return await action(lane); }
    catch (error) {
      if (!coordinated || displayedOperation === lane) setError(error);
      else editOperationView(lane, view => { view.uiError = error?.message || String(error); });
      return null;
    } finally {
      if (coordinated) operationCommandCounts.set(lane, operationCommandCounts.get(lane) - 1);
      else pendingCommands--;
      render();
      if (followRemuxCheck && activeWorkspace === 'remux' && navigation === workspaceNavigationRevision
        && !remuxInspection && !viewPendingCommands() && !isBusy()) {
        const focused = document.activeElement;
        const lostFocus = !focused || focused === document.body
          || focused === focusBefore && (focused.disabled || focused.closest('[hidden]'));
        if (lostFocus && remuxCheckInterrupted) byId('retry-remux-inspection').focus();
        else if (lostFocus && snapshot.phase === 'ready' && !dirty) byId('batch-heading').focus();
      }
    }
  }

  function invalidatePreview(encodingOnly = false) {
    // Editing the retained Encode controls cannot revoke a Remux preview.
    // Main independently enforces the same operation boundary on autosave.
    if (encodingOnly && isRemux()) { render(); return; }
    dirty = true;
    byId('selected-review').open = false;
    if (encodingOnly && automaticEncode() && (encodeInspection || snapshot.phase === 'ready' && snapshot.planId)) {
      updateEncodeSettings = true;
      queueEncodeSettings();
    } else selectedIds.clear();
    reencodeChoices.clear();
    editing = true;
    uiError = '';
    render();
  }

  // These fragments are returned by main's canonical production builder. The
  // renderer formats data for reading; it never invents FFmpeg options or sends
  // arbitrary arguments back across the bridge. Ignore delayed old responses.
  function refreshRecipe() {
    const request = ++recipeRequest;
    clearTimeout(recipeTimer);
    put('recipe-args', '');
    renderExactVideoOptions();
    put('recipe-description', '');
    visible('recipe-technical', false);
    put('recipe-raw', '');
    put('recipe-note', settingsValid(false) ? t('Resolving current encoder options…') : t('Choose valid settings to inspect encoder options.'));
    put('preset-contribution', '');
    put('default-args', '');
    put('default-recipe-label', '');
    put('archive-args', '');
    put('archive-option-kind', '');
    visible('archive-quick-guide', false);
    put('archive-recipe-label', t('Resolving the recipe’s production options…'));
    put('archive-evidence-note', '');
    put('preset-help-text', t('Resolving this preset’s production contribution…'));
    put('quality-help-text', t('Resolving this profile’s quality and rate-control explanation…'));
    put('profile-help-text', t('Resolving the selected encoder profile…'));
    byId('preset').removeAttribute('title');
    byId('tested-default').removeAttribute('title');
    byId('archive-quality').removeAttribute('title');
    if (!settingsValid(false)) return;
    const settings = currentSettings();
    const candidate = profileRecipe();
    recipeTimer = setTimeout(async () => {
      try {
        const [recipe, candidateRecipe] = await Promise.all([
          api.getRecipe(settings),
          candidate ? api.getRecipe({ profileId: candidate.profileId, ...modeChoice(selectedProfile(), candidate) }) : null,
        ]);
        if (request !== recipeRequest) return;
        const recipeLabel = value => t('{profile} · preset {preset} · {mode} {quality}', {
          profile: [value.label, isolate(value.encoder), value.recipe ? t(value.recipe.label) : t('standard options')].filter(Boolean).join(' · '),
          preset: isolate(value.settings.preset), mode: isolate(value.qualityMode), quality: value.settings.quality,
        });
        put('recipe-description', recipeLabel(recipe));
        put('recipe-args', formatEncoderOptions(recipe.args));
        renderExactVideoOptions(recipe.args);
        put('recipe-note', [ownedText(recipe.mediaNote), t('Arguments below are JSON strings, not a shell command. Expand a prepared file for its resolved media-specific arguments.')].filter(Boolean).join(' '));
        put('preset-help-text', ownedText(recipe.presetHelp) || t('Current preset details are unavailable.'));
        put('preset-contribution', (recipe.presetContribution || []).join(' '));
        put('quality-help-text', ownedText(recipe.qualityHelp) || t('Current quality details are unavailable.'));
        put('profile-help-text', [t('{profile} uses {encoder}.', { profile: recipe.label, encoder: isolate(recipe.encoder) }), ownedText(recipe.mediaNote)].filter(Boolean).join(' '));
        // The native selector's help follows its current value. The adjacent
        // focusable disclosure supports technical text beyond native tooltips.
        byId('preset').title = ownedText(recipe.presetHelp);
        if (selectedVendorProfile()) updateQualityLabels(selectedProfile(), recipe.qualityMode);
        const defaults = selectedVendorProfile() ? recipe.startingValues : recipe.testedDefault;
        put('default-recipe-label', recipeLabel(defaults));
        put('default-args', formatEncoderOptions(defaults.args));
        put('tested-default-values', t('Preset {preset} · {mode} {quality}', { preset: isolate(defaults.settings.preset), mode: isolate(defaults.qualityMode), quality: defaults.settings.quality }));
        byId('tested-default').title = byId('default-help-text').textContent;
        if (candidateRecipe) {
          // A changed quality or preset is still an Archive recipe. Show the
          // current builder response in help instead of the factory example.
          const active = recipe.settings.recipeId === candidate.id;
          const shown = active ? recipe : candidateRecipe;
          put('archive-option-kind', t(active ? 'Archive options in use' : 'Archive starting point'));
          const quick = Boolean(aggregateSnapshot && candidate.available && candidate.id === 'archive-quality-av1-v1');
          visible('archive-quick-guide', quick);
          if (quick) put('archive-quick-guide', t('Shortcuts change quality only. Choose 30 for detail, 32 for a balance or 36 for smaller files.'));
          put('archive-recipe-label', t('{profile} · preset {preset} · {mode} {quality}', {
            profile: t(shown.recipe?.label || candidate.label), preset: isolate(shown.settings.preset),
            mode: isolate(shown.qualityMode), quality: shown.settings.quality,
          }));
          put('archive-args', formatEncoderOptions(shown.args));
          put('archive-evidence-note', ownedText(candidateRecipe.recipe?.evidenceNote || candidate.evidenceNote) || t('See the reported capability and benchmark limitations.'));
          byId('archive-quality').title = recipeLabel(shown);
        }
        const raw = [recipe.mediaNote, recipe.presetHelp, recipe.qualityHelp, candidateRecipe?.recipe?.evidenceNote || candidateRecipe?.evidenceNote].filter(Boolean).join('\n\n');
        put('recipe-raw', raw);
        visible('recipe-technical', Boolean(raw));
      } catch (error) {
        if (request !== recipeRequest) return;
        const raw = String(error?.message || error || '');
        put('recipe-raw', raw);
        visible('recipe-technical', Boolean(raw));
        put('recipe-note', t('Encoder details could not be loaded.'));
        put('preset-help-text', t('Current preset details are unavailable.'));
        put('quality-help-text', t('Current quality details are unavailable.'));
        put('archive-recipe-label', t('Recipe details unavailable.'));
      }
    }, 80);
  }

  // A save captures one profile's values before any switch. Serializing invokes
  // keeps older writes from winning on disk; their responses never repaint the
  // controls or replace newer in-memory values. Preparing/resetting first drains
  // the debounce and queue, so main sees the same settings as the visible form.
  async function writePreference(key, action) {
    try {
      const result = await action();
      if (result?.persisted !== true) unconfirmedPreferences.add(key);
      else unconfirmedPreferences.delete(key);
      return result;
    } catch (error) {
      unconfirmedPreferences.add(key);
      throw error;
    }
  }

  function preferenceCommand(action) {
    if (drainingEncodePreferences) return Promise.resolve();
    const pending = command(action);
    preferenceCommands.add(pending);
    void pending.then(() => preferenceCommands.delete(pending));
    return pending;
  }

  function enqueueSave(settings) {
    const persist = async () => {
      try {
        // Main holds the intake slot until the last worker has settled.
        if (encodeInspection) await encodeInspection;
        const result = await writePreference(settings.profileId, () => api.saveSettings(settings));
        saveFailure = null;
        preferencesNotice = (result?.notices || []).map(note => ownedText(note) || note).join(' ');
      } catch (error) {
        saveFailure = error;
        preferencesNotice = `Settings could not be remembered: ${error?.message || error}`;
      }
      renderPreferencesNotice();
    };
    // Admit the first write while the input event is still running. Main can
    // settle an admitted preference write during normal shutdown.
    const pending = saveChain ? saveChain.then(persist) : persist();
    saveChain = pending;
    void pending.then(() => { if (saveChain === pending) saveChain = null; });
  }

  function drainPendingSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (pendingSave) {
      enqueueSave(pendingSave);
      pendingSave = null;
    }
  }

  function rememberCurrentSettings(debounce = false) {
    if (drainingEncodePreferences || !settingsValid(false)) return;
    const settings = currentSettings();
    rememberedSettings[settings.profileId] = { preset: settings.preset, quality: settings.quality,
      ...(settings.recipeId ? { recipeId: settings.recipeId } : {}) };
    rememberMode(settings.profileId, rememberedSettings[settings.profileId]);
    // Flush the old mode before a new one can replace its pending slider edit.
    if (pendingSave && (pendingSave.profileId !== settings.profileId || pendingSave.recipeId !== settings.recipeId)) drainPendingSave();
    pendingSave = settings;
    clearTimeout(saveTimer);
    if (debounce && saveChain) saveTimer = setTimeout(drainPendingSave, 200);
    else drainPendingSave();
  }

  async function flushSettings() {
    drainPendingSave();
    await saveChain;
    if (saveFailure) throw new Error(t('Settings could not be remembered: {reason}', { reason: isolate(t(saveFailure.message || String(saveFailure))) }));
  }

  api.onDrainEncodePreferences?.(async () => {
    drainingEncodePreferences = true;
    render();
    drainPendingSave();
    await Promise.all(preferenceCommands);
    await saveChain;
    return unconfirmedPreferences.size === 0;
  });

  async function settleWorkspaceSettings() {
    if ((aggregateSnapshot ? currentOperation() : activeWorkspace) !== 'remux') return flushSettings();
    // Retain pending Encode preference writes without making their success a
    // prerequisite for the independent stream-copy preparation route.
    drainPendingSave(); await saveChain;
  }

  // Keep both the drive and final folder visible. Keyboard focus reveals
  // the complete selectable path without changing it or the picker binding.
  function showFolder(id, text) {
    const field = byId(id);
    if (field.textContent === text && field.title === text) return;
    field.title = text;
    const split = Math.max(text.lastIndexOf('\\'), text.lastIndexOf('/')) + 1;
    if (!aggregateSnapshot || split <= 3 || split >= text.length || /[\u2066-\u2069]/.test(text)) {
      field.textContent = text;
      return;
    }
    const parent = document.createElement('span'), leaf = document.createElement('span');
    parent.className = 'path-parent';
    parent.textContent = text.slice(0, split);
    leaf.className = 'path-leaf';
    leaf.dir = 'auto';
    leaf.textContent = text.slice(split);
    field.textContent = '';
    field.append(parent, leaf);
  }

  function renderPreferencesNotice() {
    visible('preferences-notice', Boolean(preferencesNotice));
    put('preferences-notice', preferencesNotice);
  }

  function applyPreferences(result, message = '', { restoreFolders = true } = {}) {
    if (!result || !result.settingsByProfile) throw new Error(t('Remembered workflow information is unavailable.'));
    if (restoreFolders) {
      editOperationView('encode', view => {
        view.inputFolder = result.inputFolder;
        view.outputFolder = result.outputFolder;
      });
    }
    includePreviousOutputs = result.includePreviousOutputs === true;
    selectionUnavailable = result.selectionUnavailable === true;
    if (restoreFolders) {
      selectionMessage = '';
      encodeSelection?.begin(includePreviousOutputs);
    }
    applySizeMenu(result.sizeMenu);
    rememberedSettings = { ...result.settingsByProfile };
    rememberedModes = {};
    for (const [id, pair] of Object.entries(result.modeSettings || {})) rememberedModes[id] = { ...pair };
    for (const [id, settings] of Object.entries(rememberedSettings)) rememberMode(id, settings);
    rememberedEncodeResolution = workbenchResolutions.has(result.encodeResolution) ? result.encodeResolution : null;
    preferencesNotice = [message, ...(result.notices || [])].filter(Boolean).map(note => ownedText(note) || note).join(' ');
    if (result.profileId) {
      // Retain a stored unavailable backend; choosing another is the user's
      // decision. A removed profile also remains explicit, without a fallback.
      if (!profiles().some(profile => profile.id === result.profileId)) {
        const option = document.createElement('option');
        option.value = result.profileId;
        setLabel(option, '{target} — unavailable here', null, () => ({ target: isolate(result.profileId) }));
        option.disabled = true;
        byId('profile').append(option);
      }
      byId('profile').value = result.profileId;
    }
    populateProfileSettings();
    render();
  }

  function updateQualityLabels(profile, mode = profile.quality.mode) {
    const rateControl = isolate(mode);
    put('quality-label', t('{mode} quality ({min}–{max})', { mode: rateControl, min: profile.quality.min, max: profile.quality.max }));
    put('slider-label', t('Adjust {mode}', { mode: rateControl }));
    put('quality-hint', selectedVendorProfile()
      ? t('{mode} values are untested starting values. Equal numbers across profiles do not mean equal quality.', { mode: rateControl })
      : t('CRF and NVIDIA VBR-CQ differ. Equal numbers across profiles do not mean equal quality.'));
    byId('quality-hint').title = selectedVendorProfile()
      ? t('{mode} uses this encoder’s rate control. Lower values generally request higher quality. Values are not equivalent to CRF or CQ.', { mode: rateControl })
      : t('CPU CRF and NVIDIA VBR-CQ use different rate-control systems. Lower values generally request higher quality within the same encoder; equal numbers across encoders do not imply equal perceptual quality.');
  }

  function populateProfileSettings() {
    const profile = selectedProfile();
    const vendor = selectedVendorProfile();
    visible('profile-untested', Boolean(vendor));
    // Help panels live in the shared display. Revoke an open vendor disclosure
    // on profile changes too, so its text cannot outlive the selected encoder.
    if (activeHelp?.help === byId('profile-untested')) closeHelp();
    put('profile-untested-disclosure', vendor ? vendor.hardware === 'AMD'
      ? t('The app cannot confirm which encoder settings AMD actually used.')
      : t('The app cannot prove which Intel adapter encoded the file.') : '');
    const fixedCandidate = profile?.candidateFixedSettings === true;
    put('tested-default', fixedCandidate ? t('Candidate settings') : vendor ? t('Starting values') : t('Tested Default'));
    byId('tested-default').setAttribute('aria-label', fixedCandidate ? t('Restore fixed candidate settings') : vendor
      ? t('Reset current profile to untested starting values') : t('Reset current profile to Tested Default'));
    byId('default-help').setAttribute('aria-label', fixedCandidate ? t('Inspect fixed candidate settings and arguments') : vendor
      ? t('Inspect untested starting values and arguments') : t('Inspect Tested Default values and arguments'));
    byId('default-args').setAttribute('aria-label', fixedCandidate ? t('Fixed candidate encoder arguments') : vendor ? t('Untested starting value encoder arguments') : t('Tested Default encoder arguments'));
    put('default-help-text', fixedCandidate ? t('This experimental route uses fixed candidate settings, not the production Tested Default. Other settings require a different qualified route.') : vendor
      ? t('These are untested starting values for this encoder, and remain editable. They are not a claim of optimal quality.')
      : t("The current profile's tested operational starting point remains editable. It is not a claim of universally optimal quality."));
    byId('preset').replaceChildren();
    if (!profile) {
      selectedRecipeId = rememberedSettings[byId('profile').value]?.recipeId || null;
      for (const id of ['quality', 'quality-slider']) byId(id).value = '';
      put('quality-value', '—');
      put('tested-default-values', t('Unavailable profile'));
      put('profile-description', t('Choose an available profile to review a batch.'));
      refreshRecipe();
      return;
    }
    for (const preset of profile.presets) {
      const option = document.createElement('option');
      option.value = preset;
      option.textContent = preset;
      byId('preset').append(option);
    }
    const stored = rememberedSettings[profile.id];
    const settings = stored && profile.presets.includes(stored.preset)
      && Number.isInteger(stored.quality) && stored.quality >= profile.quality.min && stored.quality <= profile.quality.max
      ? stored : { preset: profile.defaultPreset, quality: profile.quality.default };
    // A stored recipe remains explicit even when unavailable on this machine.
    // Availability gates preparation; it never silently changes encoder options.
    selectedRecipeId = stored?.recipeId || null;
    byId('preset').value = settings.preset;
    for (const id of ['quality', 'quality-slider']) {
      byId(id).min = profile.quality.min;
      byId(id).max = profile.quality.max;
      byId(id).value = settings.quality;
    }
    updateQualityLabels(profile);
    put('quality-value', settings.quality);
    updateProfileDescription(profile);
    put('tested-default-values', t('Preset {preset} · {mode} {quality}', { preset: isolate(profile.defaultPreset), mode: isolate(profile.quality.mode), quality: profile.quality.default }));
    refreshRecipe();
  }

  function updateProfileDescription(profile) {
    const depths = profile.supportedBitDepths || profile.bitDepths || [];
    const support = depths.length ? t('{depths}-bit supported', { depths: isolate(depths.join(' / ')) }) : t('See availability details');
    const sample = t('Output: {name}', { name: isolate('name_' + profile.suffix + '.mkv') });
    put('profile-description', [isolate(profile.label), support, sample].join(' · '));
  }

  // Discover on launch or on an explicit retry only. Keep the choice of
  // encoder and both remembered modes until the normal preference read.
  async function initializeEncoders() {
    startupCheck = 'checking';
    try { await loadCapabilities(); }
    catch (error) {
      startupCheck = 'retry';
      if (studioEnabled() && aggregateSnapshot?.workspaces?.encode?.phase === 'cancelled') return;
      throw error;
    }
    startupCheck = 'ready';
    applyPreferences(await api.getPreferences());
  }

  function showEncoderCheck(show) {
    const button = byId('cancel-batch');
    visible('checking-encoders', show);
    const actions = byId('check-actions');
    if (!show) {
      retryFocus = null;
      if (button.parentElement === actions) byId('view-jobs').parentElement.append(button);
      return;
    }
    const retry = startupCheck === 'retry', busyElsewhere = laneBusy('remux');
    putStatusChange('check-heading', t(retry ? 'Encoder check stopped' : cancelPending || snapshot.phase === 'cancelling'
      ? 'Cancelling…' : 'Finding available encoders'));
    putStatusChange('check-purpose', t(!retry ? 'Testing the CPU and graphics hardware with a short sample. Your videos are untouched.'
      : busyElsewhere ? 'Finish the Remux task before checking encoders again.'
      : 'Check again to choose an encoder. Your files are unchanged.'));
    visible('check-meter', !retry);
    visible('retry-capabilities', retry);
    byId('retry-capabilities').disabled = !retry || busyElsewhere || cancelPending || isBusy() || viewPendingCommands() > 0;
    const slot = retry ? byId('view-jobs').parentElement : actions;
    if (button.parentElement !== slot) slot.append(button);
    if (retry && retryFocus !== null && !byId('retry-capabilities').disabled) {
      const focused = document.activeElement;
      const restore = retryFocus === workspaceNavigationRevision && (!focused || focused === document.body
        || focused === button || focused.closest('[hidden]'));
      retryFocus = null;
      if (restore) focusAvailable(byId('retry-capabilities'));
    }
  }

  byId('retry-capabilities').addEventListener('click', async () => {
    if (startupCheck !== 'retry' || byId('retry-capabilities').disabled || activeWorkspace !== 'encode') return;
    const navigation = workspaceNavigationRevision;
    await command(initializeEncoders);
    if (navigation !== workspaceNavigationRevision || activeWorkspace !== 'encode') return;
    const target = startupCheck === 'retry' ? 'retry-capabilities' : byId('source-welcome').hidden ? 'choose-input' : 'welcome-folder';
    if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest('[hidden]')) {
      focusAvailable(byId(target));
    }
  });

  async function loadCapabilities() {
    const result = await api.getCapabilities();
    if (!result || !Array.isArray(result.profiles)) throw new Error(t('Encoder capability information is unavailable.'));
    capabilities = result;
    const capabilityLine = (row, label, body, evidence) => {
      const copy = document.createElement('span');
      setLabel(copy, '{profile}: {description}', null, () => ({ profile: t(label), description: body() }));
      row.append(copy);
      if (locale) {
        const detail = technicalDetails();
        detail.show(evidence);
        row.append(detail.node);
      }
    };
    byId('profile').replaceChildren();
    byId('capability-list').replaceChildren();
    for (const profile of result.profiles) {
      const option = document.createElement('option');
      option.value = profile.id;
      setLabel(option, profile.available ? profile.label : '{profile} — {status}', null, () => ({ profile: profile.label, status: t('unavailable') }));
      option.disabled = !profile.available;
      byId('profile').append(option);
      const row = document.createElement('li');
      const depths = profile.supportedBitDepths || [];
      capabilityLine(row, profile.label, () => profile.available
        ? [t('available'), depths.length ? t('{depth}-bit', { depth: depths.join(' / ') }) : '', ownedText(profile.reason)].filter(Boolean).join(' · ')
        : ownedText(profile.reason) || t('Encoder cannot initialize on this computer.'), [profile.reason]);
      if (!profile.available) row.className = 'unavailable';
      byId('capability-list').append(row);
    }
    for (const hardware of ['AMD', 'Intel']) {
      const entries = vendorProfiles().filter(profile => profile.hardware === hardware);
      if (!entries.length) continue;
      const group = document.createElement('optgroup');
      setLabel(group, '{profile} — {status}', 'label', () => ({ profile: hardware, status: t('not yet tested on real hardware') }));
      for (const profile of entries) {
        const option = document.createElement('option');
        option.value = profile.id;
        const label = profile.label + ' ⚠';
        setLabel(option, profile.available ? label : '{profile} — {status}', null, () => ({ profile: label, status: t('unavailable') }));
        option.disabled = !profile.available;
        const unavailableReason = ownedText(profile.reason) ? profile.reason : 'Encoder cannot initialize on this computer.';
        if (!profile.available) setLabel(option, unavailableReason, 'title');
        group.append(option);
        const row = document.createElement('li');
        const depths = profile.supportedBitDepths || [];
        const failures = (profile.checks || []).filter(check => !check.available);
        const disclosures = (profile.disclosures || []).map(disclosure => disclosure.message);
        capabilityLine(row, profile.device ? label + ' · ' + profile.device.description : label, () => {
          if (!profile.available) return t(unavailableReason);
          const support = t(failures.length ? '{depths}-bit only on this computer' : '{depths}-bit supported on this computer',
            { depths: depths.join(' / ') });
          const unsupported = failures.map(check => t('{profile}: {description}', {
            profile: t('{depth}-bit', { depth: check.bitDepth }),
            description: ownedText(check.reason) || t('Unavailable'),
          }));
          return [[support, ...unsupported].join(' — '), ...disclosures.map(ownedText)].filter(Boolean).join(' · ');
        }, [profile.reason, ...failures.map(check => check.reason), ...disclosures]);
        if (!profile.available) row.className = 'unavailable';
        byId('capability-list').append(row);
      }
      byId('profile').append(group);
    }
    for (const recipe of recipes()) {
      const row = document.createElement('li');
      capabilityLine(row, recipe.label, () => [t(recipe.available ? 'available' : 'unavailable'),
        recipe.available ? t('{depth}-bit', { depth: (recipe.supportedBitDepths || []).join(' / ') }) : '',
        ownedText(recipe.reason), ownedText(recipe.evidenceNote)].filter(Boolean).join(' · '), [recipe.reason, recipe.evidenceNote]);
      if (!recipe.available) row.className = 'unavailable';
      byId('capability-list').append(row);
    }
    for (const backend of result.backendDiscovery?.profiles || []) {
      const row = document.createElement('li');
      const explanation = backend.reason === 'MISSING_DEVICE' ? 'No matching hardware was discovered.'
        : backend.reason === 'UNSUPPORTED_CODEC' ? 'This runtime does not contain the encoder wrapper.'
        : backend.reason === 'CHOOSE_AND_QUALIFY_CELL' ? 'Hardware discovered; native runtime and exact settings still need qualification.'
        : 'Discovery or qualification is incomplete.';
      const family = /_amf$/.test(backend.encoder) ? 'AMD AMF — Beta' : /_qsv$/.test(backend.encoder) ? 'Intel Quick Sync — Beta' : 'Backend discovery';
      const caution = 'Local hardware execution is not established by discovery. Exact device/runtime/driver/rate-control/depth/transform qualification is required. No automatic fallback.';
      const copy = document.createElement('span');
      setLabel(copy, '{backend} · {encoder}: {state} · {explanation} {caution}', null, () => ({ backend: t(family), encoder: isolate(backend.encoder), state: t(backend.state), explanation: t(explanation), caution: t(caution) }));
      row.append(copy);
      const technical = technicalDetails();
      technical.show([backend.encoder, backend.state, backend.reason]);
      if (locale) row.append(technical.node);
      row.className = 'unavailable';
      byId('capability-list').append(row);
    }
    for (const notice of result.backendDiscovery?.notices || []) {
      const row = document.createElement('li'); row.textContent = notice;
      byId('capability-list').append(row);
    }
    const preferred = profiles().find(profile => profile.id === 'h265-cpu') || profiles()[0];
    byId('profile').value = preferred?.id || '';
    if (!profiles().some(profile => profile.available)) {
      byId('capability-details').open = true;
    }
    const versions = result.versions || {};
    put('runtime-versions', Object.entries(versions).filter(([, value]) => ['string', 'number'].includes(typeof value))
      .map(([name, value]) => `${name}: ${value}`).join(' · '));
    populateProfileSettings();
    render();
  }

  function mediaSummary(summary) {
    if (!summary || typeof summary !== 'object') return typeof summary === 'string' ? summary : '';
    const parts = [];
    const dimensions = outputDimensions(summary);
    if (dimensions) parts.push(dimensions);
    if (finite(summary.frameRate)) parts.push(isolate(`${measuredNumber(Number(summary.frameRate.toFixed(3)))} fps`));
    if (summary.bitDepth) parts.push(t('{depth}-bit', { depth: summary.bitDepth }));
    if (finite(summary.durationSeconds)) parts.push(duration(summary.durationSeconds));
    const counts = summary.streamCounts || {};
    if (counts.audio) parts.push(aggregateSnapshot
      ? counts.audio === 1 ? t('1 audio track') : t('{count} audio tracks', { count: counts.audio })
      : t('{count} audio', { count: counts.audio }));
    if (counts.subtitle) parts.push(t(counts.subtitle === 1 ? '{count} subtitle' : '{count} subtitles', { count: counts.subtitle }));
    if (counts.attachment) parts.push(t(counts.attachment === 1 ? '{count} attachment' : '{count} attachments', { count: counts.attachment }));
    return parts.join(' · ');
  }

  function sourceMediaSummary(summary) {
    // item.summary is the input inspection, not the validated output probe.
    // A requested trim or resize is not authority to invent output metadata.
    const text = mediaSummary(summary);
    return text ? t('Source metadata: {metadata}', { metadata: typeof summary === 'string' ? isolate(text) : text }) : '';
  }

  function changeSelection(item, checked) {
    manualSelection()?.set(item.id, checked);
    if (checked) {
      // Windows destination comparison matches main. Main validates again at
      // start; this UI rule only makes conflict resolution understandable.
      for (const other of snapshot.items || []) {
        if (other.id !== item.id && String(other.outputName).toLowerCase() === String(item.outputName).toLowerCase()) {
          selectedIds.delete(other.id);
          manualSelection()?.set(other.id, false);
        }
      }
      selectedIds.add(item.id);
    } else selectedIds.delete(item.id);
    syncSelection();
  }

  function syncSelection() {
    syncFilesDrawerPresentation();
    const readyForStart = snapshot.phase === 'ready' && !waitingForRemuxCheck() && !dirty && !viewPendingCommands() && !developerSessionClosed;
    const canSelect = readyForStart || checkingFiles() && snapshot.phase === 'preparing' && !cancelPending && !snapshot.preparation?.updatingSettings;
    const eligible = (snapshot.items || []).filter(item => selectableStatuses.has(item.status));
    const eligibleIds = new Set(eligible.map(item => item.id));
    const retainedIds = snapshot.phase === 'ready' ? eligibleIds : new Set((snapshot.items || []).map(item => item.id));
    selectedIds = new Set([...selectedIds].filter(id => retainedIds.has(id)));
    for (const checkbox of byId('batch-items').querySelectorAll('[data-testid="encode-file"]')) {
      const checked = selectedIds.has(checkbox.dataset.fileId);
      if (checkbox.checked !== checked) checkbox.checked = checked;
      setDisabled(checkbox, !canSelect || !eligibleIds.has(checkbox.dataset.fileId));
    }
    const showPlannedSubtitles = canSelect && !hasOperationEdits();
    for (const entry of itemRows.values()) {
      if (entry.intakeKey && entry.plannedKey === entry.intakeKey && entry.showPlanned === showPlannedSubtitles) continue;
      entry.plannedKey = entry.intakeKey;
      entry.showPlanned = showPlannedSubtitles;
      renderSubtitleChanges(entry, showPlannedSubtitles);
      renderAacRangeEdges(entry, showPlannedSubtitles);
      renderChapterRange(entry, showPlannedSubtitles);
    }
    putStatusChange('selected-count', t('{selected} selected · {total} found', { selected: selectedIds.size, total: (snapshot.items || []).length }));
    const hiddenSelected = (snapshot.items || []).filter(item => selectedIds.has(item.id) && outsideFileListView(item)).length;
    putStatusChange('hidden-selected-count', t('{count} selected hidden', { count: hiddenSelected }));
    visible('hidden-selected-count', !aggregateSnapshot || hiddenSelected > 0);
    if (studioReview() && surface) {
      const items = snapshot.items || [];
      const needs = items.filter(item => attentionStatuses.has(item.status)).length;
      const cuts = items.filter(item => selectedIds.has(item.id) && draftFiles.get(item.id)?.request?.range).length;
      surface.queue({ count: selectedIds.size, total: items.length, cuts, needs, hidden: hiddenSelected,
        remux: isRemux(), target: isRemux() ? preparedRemuxTarget()?.toUpperCase() : 'MKV', output: outputFolder?.path });
    }
    const { known, possible } = selectedEarlierOutputs();
    const unchecked = automaticEncode() && encodeSelection.leavesPreviousOut && snapshot.phase === 'ready'
      && !known.length && !possible.length ? eligible.filter(item => item.status === 'ready' && previousOutput(item)).length : 0;
    visible('included-outputs', known.length + possible.length + unchecked > 0);
    putStatusChange('included-outputs', unchecked
      ? t('Previous outputs left unchecked ({count}). Use Select all eligible to include them.', { count: unchecked })
      : isRemux()
      ? t('Previous outputs selected for copying: {known} confirmed, {possible} by filename only.', { known: known.length, possible: possible.length })
      : possible.length
      ? t('Previous outputs selected: {known} confirmed, {possible} by filename only. Re-encoding may reduce quality.', { known: known.length, possible: possible.length })
      : known.length ? t('Previous outputs selected: {count}. Re-encoding may reduce quality.', { count: known.length }) : '');
    byId('start-batch').disabled = !readyForStart || automaticEncode() && (updateEncodeSettings || !settingsValid()) || !selectedIds.size || !snapshot.planId || hasOperationEdits() || remuxTargetChanged();
    const authorizable = new Set((snapshot.items || []).filter(canAuthorize).map(item => item.id));
    byId('select-ready').disabled = !canSelect || !snapshot.planId || hasOperationEdits() || remuxTargetChanged()
      || (!checkingFiles() && !authorizable.size && !eligible.some(item => item.status === 'ready'));
    byId('clear-selection').disabled = !canSelect || !selectedIds.size && !(checkingFiles() && encodeSelection.all);
    reencodeChoices = new Set([...reencodeChoices].filter(id => authorizable.has(id)));
    for (const checkbox of byId('batch-items').querySelectorAll('[data-testid="choose-reencode"]')) {
      const checked = reencodeChoices.has(checkbox.dataset.fileId);
      if (checkbox.checked !== checked) checkbox.checked = checked;
      setDisabled(checkbox, !canSelect || remuxTargetChanged() || !authorizable.has(checkbox.dataset.fileId));
    }
    visible('chosen-output-actions', !aggregateSnapshot || reencodeChoices.size > 0);
    byId('reencode-selected').disabled = !canSelect || remuxTargetChanged() || !reencodeChoices.size;
    const hiddenChoices = (snapshot.items || []).filter(item => reencodeChoices.has(item.id) && outsideFileListView(item)).length;
    put('reencode-selected-count', [t('{count} chosen for authorization', { count: reencodeChoices.size }), hiddenChoices ? t('{count} hidden', { count: hiddenChoices }) : ''].filter(Boolean).join(' · '));
    renderOperationActions();
    renderWorkbenchResolution();
    renderSelectedReview(); renderFocusedFile();
  }

  function outsideFileListView(item) {
    // The narrow drawer hides only an editor list. It does not hide a list
    // moved into Current Jobs and never changes membership or main grants.
    const closedDrawer = narrowFilesLayout?.matches && !filesDrawerExpanded()
      && ['encode', 'remux'].some(name => byId(`workspace-${name}`).contains(byId('batch-panel')));
    return previewCollapsed || closedDrawer || !matchesFilter(item);
  }

  function editorOwnsFileList(name) {
    const list = byId('batch-panel');
    return !list.hidden && !byId('result-files').contains(list) && byId(`workspace-${name}`).contains(list);
  }

  function filesDrawerTrigger(name) {
    return byId(name === 'remux' ? 'remux-files-toggle' : 'files-toggle');
  }

  // All window sizes use the original controls and one main-owned selection.
  // On a short display, give the file list and encoder their own views so
  // reviewing a folder of recordings doesn't put Start behind the settings.
  const compactViews = ['files', 'options', 'places'];
  let compactPane = 'files', compactPlan = null;
  function compactEncode() {
    return Boolean(aggregateSnapshot && activeWorkspace === 'encode' && !isRemux()
      && snapshot.planId && (snapshot.phase === 'ready' || checkingFiles()) && editorOwnsFileList('encode')
      && (narrowFilesLayout?.matches || window.innerHeight <= 660
        || studioEnabled() && (window.innerWidth < 1024
          || window.innerWidth < 1200 && ['large','extra-large'].includes(document.documentElement.dataset.interfaceSize))
        || (window.innerWidth < 1100 && window.innerHeight < 730
          && ['large','extra-large'].includes(document.documentElement.dataset.interfaceSize))));
  }
  const compactRemux = () => studioReview() && activeWorkspace === 'remux' && isRemux()
    && (window.innerWidth < 930 || window.innerHeight < 655
      || window.innerWidth < 1100 && ['large', 'extra-large'].includes(document.documentElement.dataset.interfaceSize));
  function syncCompactEncode(preferred) {
    const group = byId('encode-switcher');
    const copying = compactRemux();
    const active = compactEncode() || copying;
    const caption = t(copying ? 'Remux' : 'Encode settings');
    putStatusChange('compact-options', caption);
    group.setAttribute('aria-label', caption);
    byId('compact-files').setAttribute('aria-controls', copying ? 'remux-batch-slot' : 'encode-batch-slot');
    byId('compact-options').setAttribute('aria-controls', copying ? 'remux-setup-panel remux-info' : 'setup-panel');
    const target = document.activeElement;
    const setting = byId(copying ? 'remux-info' : 'setup-panel'), places = byId('location-panel');
    if (active) {
      const compactKey = automaticEncode() || copying ? snapshot.operationDraft?.id || snapshot.planId : snapshot.planId;
      if (compactPlan !== compactKey) {
        compactPlan = compactKey;
        compactPane = 'files';
      }
      if (preferred) compactPane = preferred;
      else if (group.hidden) {
        if (setting.contains(target)) compactPane = 'options';
        else if (places.contains(target) || byId('source-heading-bar').contains(target)) compactPane = 'places';
        else if (byId('batch-panel').contains(target)) compactPane = 'files';
      }
    }
    const leaveSwitch = !active && !group.hidden && (group.contains(target) || target === byId('compact-back') || target === byId('compact-inspect'));
    document.documentElement.dataset.compactPane = active ? compactPane : '';
    // With large text, keep the list beside the editor even on short
    // displays. Collapse only the exact boundary fields, never an edit.
    const uiSize = document.documentElement.dataset.interfaceSize;
    const shortCut = !active && studioReview() && !isRemux()
      && (uiSize === 'large' && window.innerHeight <= 730 || uiSize === 'extra-large' && window.innerHeight <= 800);
    if ((shortCut || active) && byId('cut-fields').contains(target)) byId('cut-expand').setAttribute('aria-expanded', 'true');
    document.documentElement.dataset.shortCut = String(shortCut);
    visible('encode-switcher', active);
    visible('compact-back', active && compactPane === 'places');
    const inspect = byId('compact-inspect');
    visible('compact-inspect', active && !copying && compactPane === 'files' && dirty && !checkingFiles() && !updateEncodeSettings);
    inspect.disabled = byId('prepare-batch').disabled;
    if (active) {
      for (const key of compactViews) byId('compact-' + key).setAttribute('aria-pressed', String(key === compactPane));
      const readout = byId('profile-readout');
      const text = copying ? byId('remux-heading').textContent : readout.hidden ? '' : readout.textContent;
      putStatusChange('compact-readout', text);
      byId('compact-readout').title = text;
    }
    if (leaveSwitch && activeWorkspace === 'encode' && editorOwnsFileList('encode')) {
      focusAvailable(compactPane === 'options' ? byId('profile') : compactPane === 'places' ? byId('choose-input') : byId('batch-heading'));
    }
  }
  function chooseCompactPane(key) {
    if (!compactEncode() && !compactRemux()) return;
    closeHelp();
    syncCompactEncode(key);
    byId('workspace-viewport').scrollTop = 0;
    byId('compact-' + key).focus();
  }
  for (const key of compactViews) byId('compact-' + key).addEventListener('click', () => chooseCompactPane(key));
  byId('compact-back').addEventListener('click', () => chooseCompactPane('files'));
  byId('compact-inspect').addEventListener('click', () => {
    const inspect = byId('prepare-batch');
    if (compactEncode() && compactPane === 'files' && dirty && !inspect.disabled) inspect.click();
  });
  window.addEventListener('resize', () => { if (aggregateSnapshot) syncCompactEncode(); });

  function syncFilesLayout() {
    if (aggregateSnapshot) syncCompactEncode();
    if (activeWorkspace === 'encode' || activeWorkspace === 'remux') {
      const workspace = byId(`workspace-${activeWorkspace}`);
      const trigger = filesDrawerTrigger(activeWorkspace);
      const collapse = byId('preview-collapse'), focused = document.activeElement;
      const ownsList = editorOwnsFileList(activeWorkspace);
      // CSS keeps the currently focused control visible long enough for this
      // handoff. Do not reopen the drawer or move focus out of another region.
      if (narrowFilesLayout.matches && ownsList && (focused === collapse || (!filesDrawerExpanded()
          && [byId('preview-list'), collapse.parentElement, byId('reencode-toolbar')].some(region => region.contains(focused))))) {
        trigger.focus();
      } else if (!narrowFilesLayout.matches && focused === trigger) {
        (ownsList ? collapse : workspace).focus();
      }
    }
    syncSelection();
  }

  function filesDrawerExpanded() {
    // Remember the narrow drawer choice across resizes without overriding a
    // collapsed preview. The trigger describes the list it actually controls.
    return compactEncode() || (filesDrawerOpen && !previewCollapsed);
  }

  function syncFilesDrawerPresentation() {
    for (const name of ['encode', 'remux']) {
      const panel = byId(`workspace-${name}`);
      const trigger = filesDrawerTrigger(name), ownsList = editorOwnsFileList(name);
      const expanded = ownsList && filesDrawerExpanded();
      // Escape the disappearing control before hiding it. This is not an
      // implicit switch to Jobs, and the last drawer choice is not reset.
      if (!ownsList && document.activeElement === trigger) {
        (panel.hidden ? byId(`tab-${activeWorkspace}`) : panel).focus();
      }
      if (trigger.hidden === ownsList) trigger.hidden = !ownsList;
      if (aggregateSnapshot) put(trigger.id, t(expanded ? 'Hide file list' : 'Show file list'));
      const className = `${(panel.className || '').replace(/\bfiles-drawer-open\b/g, '').trim()}${expanded ? ' files-drawer-open' : ''}`;
      if (panel.className !== className) panel.className = className;
      if (trigger.getAttribute('aria-expanded') !== String(expanded)) trigger.setAttribute('aria-expanded', String(expanded));
    }
  }

  function setFilesDrawer(open, returnFocus = false) {
    filesDrawerOpen = Boolean(open);
    if (filesDrawerOpen && previewCollapsed) {
      // Opening the narrow file drawer is an explicit view action; expand the
      // same list, not a second selection model or a second collapsed state.
      previewCollapsed = false; renderItems();
    } else syncSelection();
    if (returnFocus) {
      const trigger = filesDrawerTrigger(currentOperation());
      const shown = typeof trigger.getClientRects !== 'function' || trigger.getClientRects().length > 0;
      (shown ? trigger : byId('focused-file-name')).focus();
    }
  }

  function focusFile(id, openDetails = false, opener = itemRows.get(id)?.inspect) {
    if (!itemRows.has(id)) return;
    focusedFileId = id;
    if (checkingFiles()) renderOperationActions();
    renderFocusedFile();
    if (openDetails) {
      closeHelp();
      openWorkbenchDialog(fileDialog, opener, byId('focused-file-name'));
    }
  }

  // Renderer adapter. Focus, the file draft and the checked queue have
  // distinct identities. The desktop view has no access to the service.
  let surface = null, cut = null;
  const studioEnabled = () => aggregateSnapshot?.workspaces?.encode?.backgroundEncode === true && !developerPreview;
  const studioReview = () => studioEnabled() && document.documentElement.dataset.review === 'true';
  const searches = new Map();
  function refreshSettingsView() {
    if (!settingsView || activeWorkspace !== 'settings') return;
    const folders = displayedOperation === 'encode' ? { inputFolder, outputFolder } : operationViews.get('encode');
    settingsView.refresh({ input: folders?.inputFolder?.path, output: folders?.outputFolder?.path,
      dirty: defaultsDirty, canDiscard: appDefaults && defaultsDirty && !defaultsLoading && !defaultsNeedsReload });
  }

  function openSavedActivity(diagnostics) {
    activateWorkspace('history', true);
    if (diagnostics) {
      byId('history-log').open = true;
      byId('history-log-label').focus();
    }
  }

  function arrangeSurface(reviewing, ready) {
    if (!studioEnabled()) return;
    settingsView ||= window.encoderDesktop.settingsSurface({ byId, t, visible, put, setDisabled, leaveFolders,
      back: () => {
        activateWorkspace(settingsReturn);
        if (!focusAvailable(byId('studio-settings'))) focusAvailable(byId('app-menu-trigger'));
      }, about: opener => showAbout(opener, 'settings'), history: openSavedActivity });
    refreshSettingsView();
    surface ||= window.encoderDesktop.setupSurface({ byId, t, duration, resultBytes, isolate, outputDimensions });
    cut ||= window.encoderDesktop.cutEditor({ byId, t, exactSeconds, secondsText, duration,
      modify(entry, field, value) {
        if (!canCut(entry)) return;
        const controls = entry.operationControls;
        if (field === 'full') {
          controls.mode.value = 'full'; controls.start.value = controls.end.value = '';
        } else {
          controls.mode.value = 'range'; controls[field].value = value;
        }
        entry.operationEdits.add('range');
        setOperationNotice(entry.operationNotice, null);
        syncSelection();
      },
      apply: async entry => {
        if (!canCut(entry)) return;
        await applyFileOperation(entry, false);
        if (itemRows.get(focusedFileId) === entry) {
          renderFocusedFile();
          focusAvailable(byId('cut-start'));
        }
      },
      discard: entry => {
        if (!canCut(entry)) return;
        entry.operationKey = null;
        renderFileOperation(entry); syncSelection();
        focusAvailable(byId('cut-start'));
      }
    });
    surface.arrange({ reviewing, encode: !isRemux(), ready, menu: true });
    byId('studio-settings').setAttribute('aria-current', activeWorkspace === 'settings' ? 'page' : 'false');
    const search = byId('studio-search');
    if (search.value !== (searches.get(currentOperation()) || '')) search.value = searches.get(currentOperation()) || '';
    if (!isRemux()) {
      putStatusChange('setup-heading', t('Batch settings'));
      const profile = selectedProfile();
      if (profile) {
        const label = byId('quality-label');
        label.title = t('{mode} quality ({min}–{max})', { mode: profile.quality.mode, min: profile.quality.min, max: profile.quality.max });
        label.textContent = profile.quality.mode;
      }
    }
  }

  function canCut(entry) {
    return studioReview() && automaticEncode() && editableOperationDraft() && itemRows.get(focusedFileId) === entry
      && draftFiles.has(entry.item.id) && !batchOperationEdits.size
      && ![...itemRows.values()].some(row => row !== entry && row.operationEdits.size)
      && [...entry.operationEdits].every(key => key === 'range');
  }

  function showStudioFile(entry) {
    if (!surface || !studioReview() || isRemux()) return;
    const request = entry && draftFiles.get(entry.item.id)?.request;
    const editable = Boolean(editableOperationDraft());
    const defaults = snapshot.operationDraft?.batchDefaults?.values;
    const audioField = request && entry.operationControls.mode.value === 'range' ? 'rangeAudioPolicy' : 'fullAudioPolicy';
    const audioPolicy = request?.origins?.audioPolicy === 'file' ? request.audioPolicy : defaults?.[audioField];
    const visibleAudio = entry?.item.summary?.streamCounts?.audio ? t(operationAudioLabels[audioPolicy] || '') : '';
    const candidate = profileRecipe();
    surface.describe({ entry, request, editable, defaults, pending: hasOperationEdits(), audioField, visibleAudio,
      device: candidate?.device, edited: !byId('restore-archive').hidden });
    const compare = byId('compare-edit');
    compare.hidden = !entry || !snapshot.editComparison?.improved.includes(entry.item.id);
    compare.disabled = !editable || hasOperationEdits();
    cut.draw({ entry, request, editable, canDiscard: Boolean(entry && canCut(entry)),
      blocked: !entry || !canCut(entry), audio: visibleAudio });
  }

  byId('studio-settings').addEventListener('click', () => activateWorkspace('settings', true));
  byId('studio-file-options').addEventListener('click', event => {
    const entry = itemRows.get(focusedFileId);
    if (!entry || !draftFiles.has(focusedFileId) || !automaticEncode()) return;
    focusFile(focusedFileId, true, event.currentTarget);
    entry.operationEditor.open = true;
    focusAvailable(entry.operationEditor.querySelector('summary'));
    entry.operationEditor.scrollIntoView?.({ block: 'start', inline: 'nearest' });
  });
  byId('studio-search').addEventListener('input', event => {
    if (!studioReview()) return;
    searches.set(currentOperation(), event.target.value);
    byId('batch-viewport').scrollTop = 0;
    renderItems();
  });
  byId('studio-audio').addEventListener('change', event => {
    if (!studioReview() || !editableOperationDraft() || hasOperationEdits()) return;
    const entry = itemRows.get(focusedFileId), field = entry?.operationControls.mode.value === 'range'
      ? 'rangeAudioPolicy' : 'fullAudioPolicy';
    const defaults = snapshot.operationDraft.batchDefaults, value = event.target.value;
    if (!Object.hasOwn(operationAudioLabels, value) || value === defaults.values[field]) return;
    const request = operationRequest();
    const overrides = { ...existingBatchOverrides(defaults), [field]: value };
    void command(async () => applySnapshot(await api.updateBatchOperationDefaults({ ...request, overrides })));
  });

  function moveFileCursor(event, id) {
    if (!studioReview() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === ' ') {
      event.preventDefault();
      const field = itemRows.get(id)?.checkbox;
      if (!event.repeat && field && !field.disabled) field.click();
      return;
    }
    if (!['Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const rows = [...byId('batch-items').children].filter(row => !row.hidden);
    const index = rows.findIndex(row => row.dataset.fileId === id);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
      : index + (event.key === 'ArrowUp' ? -1 : 1);
    const nextId = rows[next]?.dataset.fileId;
    if (!nextId) return;
    focusFile(nextId);
    const target = itemRows.get(nextId)?.name;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  function renderFocusedFile() {
    if (studioReview() && !fileDialog.open && (!itemRows.has(focusedFileId) || itemRows.get(focusedFileId).row.hidden)) {
      const pendingAudio = isRemux() && snapshot.items?.find(item => itemRows.get(item.id)?.row.hidden === false && item.remux?.audioShift && !item.remux.audioShift.approved);
      focusedFileId = pendingAudio?.id || snapshot.items?.find(item => itemRows.get(item.id)?.row.hidden === false)?.id || null;
    }
    const previous = itemRows.get(displayedFileId);
    const entry = itemRows.get(focusedFileId);
    if (fileDetailsLauncher) fileDetailsLauncher.disabled = !itemRows.size;
    if (previous && previous !== entry && previous.body.parentElement !== previous.details) {
      if (previous.dialogOnly) previous.body.remove();
      else previous.details.append(previous.body);
    }
    if (!entry) {
      focusedFileId = null; displayedFileId = null;
      byId('focused-file-details-slot').replaceChildren();
      put('focused-file-name', t('Inspect a file'));
      byId('focused-file-name').removeAttribute('title');
      put('focused-file-origin', t('Focus is separate from batch selection.'));
      put('focused-file-state', t('Choose Inspect beside any file.'));
      put('focused-file-summary', t('Review preservation, processing requests and resolved arguments without changing selection.'));
      put('focused-file-settings', isRemux() ? t('Full stream copy. Focus a file to inspect its target, preservation and omission decisions.') : t('Encoder controls apply to the Encode batch; processing overrides below belong to this file.'));
      closeWorkbenchDialog(fileDialog);
    } else {
      displayedFileId = focusedFileId;
      if (entry.body.parentElement !== byId('focused-file-details-slot')) {
        if (entry.dialogOnly) refreshLabels(entry.body);
        byId('focused-file-details-slot').append(entry.body);
      }
      const item = entry.item, request = draftFiles.get(item.id)?.request;
      byId('focused-file-name').dir = 'auto';
      put('focused-file-name', item.name);
      byId('focused-file-name').title = item.name;
      put('focused-file-origin', [originLabel(item), generationSummary(item)].filter(Boolean).join(' · '));
      put('focused-file-state', [entry.status.textContent, t(selectedIds.has(item.id) ? 'Selected for this batch' : 'Not selected'), outsideFileListView(item) ? t('Outside current file-list view') : ''].filter(Boolean).join(' · '));
      const reason = item.result && savedFileNotes(item.result) || refusalText(item.reason, item.reasonCode, item.status);
      put('focused-file-summary', reason || sourceMediaSummary(item.summary) || t('Inspection details are unavailable.'));
      byId('focused-file-details-slot').dataset.lead = reason ? 'reason' : 'metadata';
      if (aggregateSnapshot) {
        put('focused-file-settings', request ? processingLabel(request) : '');
      } else {
        put('focused-file-settings', request ? t('This file · {processing}. Exact requests remain subject to main validation; see origin and effective details below.', { processing: processingLabel(request) }) : t('Read-only file details. No processing authority is granted by Inspect.'));
      }
    }
    const other = entry && !attentionStatuses.has(entry.item.status)
      ? (snapshot.items || []).find(item => item.id !== focusedFileId && attentionStatuses.has(item.status)) : null;
    visible('file-readiness-peer', Boolean(other));
    if (other) {
      put('file-readiness-peer-name', other.name);
      put('file-readiness-peer-reason', refusalText(other.reason, other.reasonCode, other.status) || t('Needs attention'));
    }
    byId('focused-file-clear').disabled = !entry;
    for (const [id, row] of itemRows) {
      const pressed = String(id === focusedFileId);
      if (studioReview()) {
        if (row.name.tabIndex !== (id === focusedFileId ? 0 : -1)) row.name.tabIndex = id === focusedFileId ? 0 : -1;
        if (row.checkbox.tabIndex !== -1) row.checkbox.tabIndex = -1;
        if (row.name.getAttribute('aria-current') !== pressed) row.name.setAttribute('aria-current', pressed);
      } else if (surface) { row.name.tabIndex = row.checkbox.tabIndex = 0; row.name.removeAttribute('aria-current'); }
      if (row.inspect.getAttribute('aria-pressed') !== pressed) row.inspect.setAttribute('aria-pressed', pressed);
      if (row.row.getAttribute('data-focused') !== pressed) row.row.setAttribute('data-focused', pressed);
    }
    renderWorkbenchGeometry();
    showStudioFile(entry);
    if (studioReview() && isRemux()) renderRemuxFile(entry);
  }

  function remuxPresentation(entry) {
    if (!entry) return { reason: '', note: '', caption: '' };
    const { item } = entry;
    const details = item.remux;
    const ready = item.status === 'ready';
    const prior = previousOutput(item) ? t(isGenerated(item) ? 'Previously encoded' : 'Possible previous output') : '';
    let reason = entry.reason.textContent || entry.status.textContent, note = '', caption = reason;
    const audio = details?.audioShift;
    const subtitle = details?.streams?.find(stream => stream.codecType === 'subtitle' && stream.action === 'blocked');
    const omissions = details?.streams?.filter(stream => stream.action === 'explicitly-omitted') || [];
    const target = ({ matroska: 'MKV', mp4: 'MP4', mov: 'MOV' })[details?.target] || '';
    if (omissions.length) {
      const tracks = omissions.map(stream => streamName(stream)).join(', ');
      reason = t('Tracks left out by request: {tracks}', { tracks: isolate(tracks) });
      note = ready ? t('Review the track choices in File details.') : entry.reason.textContent;
      caption = reason;
    } else if (audio && finite(audio.milliseconds) && audio.milliseconds > 0) {
      reason = audio.approved ? t('Audio {milliseconds} ms earlier (approved for this file)', audio)
        : t('{target} would play audio {milliseconds} ms earlier.', { target, milliseconds: audio.milliseconds });
      note = audio.approved ? ready ? t('This choice applies to this file only.') : entry.reason.textContent
        : t('Keep this file out or allow the change for this file only. Other files keep their own timing.');
      caption = audio.approved ? reason : t('Choose audio timing');
    } else if (subtitle?.codecName === 'subrip' && details.target === 'mp4') {
      reason = t('MP4 cannot copy the SubRip subtitle as it is.');
      note = t('Remux keeps the original tracks. Check File details before choosing a different container.');
      caption = t('SubRip subtitle cannot be copied');
    } else if (item.reasonCode === mp4AudioClockRefusal && item.summary?.codec === 'av1') {
      reason = t('This AV1 file cannot be copied safely to MP4.');
      note = t('AV1 needs matching picture and AAC timing, 30 or 60 fps, 1–30 s and up to 64 MiB.');
      caption = reason;
    } else if (ready) {
      reason = t('All tracks will be copied without re-encoding.');
      if (details?.target === 'mp4' && item.summary?.codec === 'av1')
        note = t('The MP4 headers will keep the original color alignment.');
      const audioTrack = details?.streams?.some(stream => stream.codecType === 'audio' && stream.action === 'preserve-copy');
      caption = [t('Ready'), t(audioTrack ? 'Copy audio' : 'Full video'), prior].filter(Boolean).join(' · ');
    }
    return { prior, reason, note, caption, audio };
  }

  let visibleShift = null;
  function renderRemuxFile(entry) {
    const info = remuxPresentation(entry);
    const button = entry?.remuxButtons.find(control => control.dataset.testid === 'remux-audio-shift');
    const canChoose = Boolean(button && !button.disabled && info.audio && finite(info.audio.milliseconds)
      && info.audio.milliseconds > 0 && !remuxInspection);
    visibleShift = canChoose ? { entry, shift: info.audio } : null;
    surface.remuxFile({ ...info, entry, included: selectedIds.has(entry?.item.id), canChoose });
  }

  function activeShift() {
    const shown = visibleShift;
    if (!shown || !studioReview() || !isRemux() || !directRemux() || viewPendingCommands()
        || snapshot.phase !== 'ready' || !snapshot.planId || snapshot.operationDraft?.operation !== 'remux'
        || snapshot.operationDraft.frozen || dirty || remuxTargetChanged()
        || shown.entry !== itemRows.get(focusedFileId) || shown.entry.item.remux?.audioShift?.id !== shown.shift.id) return null;
    return shown;
  }
  byId('remux-allow').addEventListener('click', async () => {
    const choice = activeShift();
    if (!choice) return;
    const id = choice.entry.item.id;
    const focus = document.activeElement === byId('remux-allow');
    await requestAudioShift(id, choice.shift);
    if (focus && studioReview() && isRemux() && focusedFileId === id && document.activeElement === document.body) {
      const button = byId('remux-allow');
      if (!button.disabled && !byId('remux-choice').hidden) button.focus();
      else itemRows.get(id)?.name.focus();
    }
  });
  byId('remux-leave').addEventListener('click', () => {
    const choice = activeShift();
    if (!choice || choice.shift.approved) return;
    const { item } = choice.entry;
    changeSelection(item, false);
    const rows = snapshot.items.filter(row => row.id !== item.id && !itemRows.get(row.id)?.row.hidden);
    const next = rows.find(row => row.remux?.audioShift && !row.remux.audioShift.approved) || rows.find(row => row.status === 'ready');
    focusFile(next?.id || item.id);
    if (compactRemux()) chooseCompactPane('files');
    itemRows.get(focusedFileId)?.name.focus();
  });

  function renderSelectedReview() {
    const list = byId('selected-review-list');
    const chosen = (snapshot.items || []).filter(item => selectedIds.has(item.id));
    const key = JSON.stringify([locale?.current(), chosen.map(item => [item.id, item.name, item.status, Boolean(outsideFileListView(item)), item.remux?.audioShift])]);
    // Keep the selected-set controls alive across unrelated progress/default
    // updates, so a keyboard user does not lose focus during inspection.
    // Build the secondary review list on demand while the primary list
    // fills. Keep the visible selection count current even when collapsed.
    if (key !== selectedReviewKey && (!checkingFiles() || byId('selected-review').open)) {
    selectedReviewKey = key;
    list.replaceChildren();
    for (const item of chosen) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = [isolate(item.name), t(statusLabels[item.status] || item.status), outsideFileListView(item) ? t('Hidden in file-list view') : ''].filter(Boolean).join(' · ');
      const audioShift = item.remux?.audioShift;
      if (audioShift?.approved) label.textContent += ' · ' + t('Audio {milliseconds} ms earlier (approved for this file)', { milliseconds: audioShift.milliseconds });
      const inspect = document.createElement('button'); inspect.type = 'button'; inspect.className = 'subtle';
      inspect.textContent = t('Inspect'); inspect.setAttribute('aria-label', t('Inspect selected file {name}', { name: isolate(item.name) }));
      inspect.addEventListener('click', () => focusFile(item.id, true, inspect));
      row.append(label, inspect); list.append(row);
    }
    if (!chosen.length) { const row = document.createElement('li'); row.textContent = t('No files selected for this batch.'); list.append(row); }
    }
    list.dataset.count = String(chosen.length);
    syncReviewDisclosure();
    const state = directRemux() && isRemux() ? 'Only the selected files will be copied.'
      : isBusy() ? 'Frozen current job — settings cannot change queued work.'
      : dirty || hasOperationEdits() || remuxTargetChanged() ? 'Draft changed — prepare again before starting.'
        : snapshot.planId && snapshot.phase === 'ready' ? 'Prepared snapshot — main revalidates selected files at Start.'
          : 'Not prepared — choose folders and review the batch.';
    put('prepared-readiness', t(aggregateSnapshot && !isRemux() && !dirty && !hasOperationEdits()
      && snapshot.phase === 'ready' ? 'Files are checked again when you start.' : state));
    put('editing-scope-caption', t('Encoding controls: batch · Processing overrides: this file · App Settings: future batches'));
    renderRemuxSummary();
  }

  function availableRemuxTargets() {
    const targets = snapshot.remuxSupport?.targets;
    const known = ['matroska', 'mp4', 'mov'];
    // Main's current projection is availability, not renderer qualification.
    return Array.isArray(targets) && targets.every(target => known.includes(target))
      ? targets : [];
  }

  // Only the current main-owned unified composition may lift the legacy
  // encode-preview lock. Target admission and main validation remain separate.
  function remuxPreviewBlocked() {
    return Boolean(developerPreview) && !(snapshot.developerProduct?.enabled === true
      && snapshot.developerProduct.composition === 'unified-linux-operations-v1'
      && snapshot.developerProduct.relaunchRequired === false && !developerSessionClosed);
  }
  function remuxTargetAvailable(target = byId('remux-target').value) {
    return availableRemuxTargets().includes(target);
  }

  function renderRemuxSummary() {
    const targets = availableRemuxTargets();
    for (const option of byId('remux-target').options) {
      if (!option.dataset.availableLabel) option.dataset.availableLabel = option.textContent;
      option.disabled = !targets.includes(option.value);
      const label = t(option.dataset.availableLabel);
      option.textContent = option.disabled ? t('{target} — unavailable here', { target: label }) : label;
    }
    put('remux-target-summary', t('Selected: {target} · Saved preference: {saved} · Full stream copy', {
      target: isolate(byId('remux-target').value),
      saved: appDefaults?.defaults?.remuxTarget ? isolate(appDefaults.defaults.remuxTarget) : t('not yet read'),
    }));
    if (studioEnabled()) {
      const target = ({ matroska: 'MKV', mp4: 'MP4', mov: 'MOV' })[byId('remux-target').value];
      putStatusChange('remux-heading', target ? t('Remux to {target}', { target }) : t('Remux'));
    }
    putStatusChange('remux-support-notice', studioEnabled() ? t('Copy the original tracks without re-encoding.') : directRemux() ? t('Choose files, an output folder and a container. Compatible files appear here automatically.') : t(snapshot.remuxSupport?.notice || 'Each file requires exact current qualification. Unsupported streams, relationships and targets remain blocked; an omission decision may not resolve every refusal.'));
    const changed = remuxTargetChanged();
    const notices = [];
    if (!remuxTargetAvailable()) notices.push(targets.length
      ? t('Selected target is unavailable in this app session. Choose {targets} explicitly; your saved preference has not changed.',
        { targets: isolate(targets.join(', ')) })
      : t('Remux targets are unavailable in this app session. Your selected target and saved preference have not changed.'));
    if (changed && !directRemux()) notices.push(t('Target changed from prepared {target}. Prepare a new Remux batch before Start, or restore the prepared target.',
      { target: isolate(preparedRemuxTarget()) }));
    visible('remux-target-notice', notices.length > 0);
    putStatusChange('remux-target-notice', notices.join(' '));
  }

  function hasOperationEdits() {
    return batchOperationEdits.size > 0 || [...itemRows.values()].some(entry => entry.operationEdits.size > 0);
  }

  function encodeFolders() {
    return { inputFolderId: inputFolder?.id, outputFolderId: outputFolder?.id,
      ...(aggregateSnapshot && includeSubfolders && inputFolder?.kind !== 'files' ? { includeSubfolders: true } : {}) };
  }

  function keepsEncodeDraft(view, pair, folders) {
    const draft = view.operationDraft;
    return view.phase === 'ready' && draft?.operation === 'encode' && !draft.frozen
      && pair?.draftId === draft.id && pair.inputFolderId === folders.inputFolderId
      && pair.outputFolderId === folders.outputFolderId && pair.includeSubfolders === folders.includeSubfolders;
  }

  function hasCurrentResolutionDraft() {
    const draft = snapshot.operationDraft;
    return snapshot.phase === 'ready' && draft?.operation === 'encode' && !draft.frozen
      && (!dirty || keepsEncodeDraft(snapshot, preparedFolderPair, encodeFolders()));
  }

  function markFittingSizes(select, files) {
    for (const option of select.options) {
      if (!workbenchResolutions.has(option.value) || option.value === 'source') continue;
      const fits = files.length && files.every(item => item.fitsWithin?.includes(option.value));
      const label = option.value + 'p' + (fits ? ' · ' + t('Already fits') : '');
      if (option.textContent !== label) option.textContent = label;
    }
  }

  function renderWorkbenchResolution() {
    const select = byId('workbench-resolution');
    if (!select) return;
    const currentDraft = !isRemux() && hasCurrentResolutionDraft();
    const defaults = currentDraft ? snapshot.operationDraft.batchDefaults : null;
    if (studioEnabled()) {
      const files = currentDraft ? snapshot.items.filter(item => !selectedIds.size || selectedIds.has(item.id)) : [];
      markFittingSizes(select, files);
      markFittingSizes(byId('batch-operation-resolution'), files);
    }
    const saved = defaults ? defaults.values?.resolution : rememberedEncodeResolution ?? appDefaults?.defaults?.resolution;
    select.value = workbenchResolutionChoice ?? (workbenchResolutions.has(saved) ? saved : 'source');
    const intakeEdit = checkingFiles() && snapshot.phase === 'preparing' && encodeInspection && !cancelPending;
    select.disabled = drainingEncodePreferences || isRemux() || !intakeEdit && (isBusy() || viewPendingCommands() > 0) || cancelPending || developerSessionClosed
      || Boolean(currentDraft && ((!editableOperationDraft() && !(automaticEncode() && (updateEncodeSettings || waitingForRemuxCheck()))) || hasOperationEdits() || typeof api.updateBatchOperationDefaults !== 'function'));
    visible('workbench-resolution-reset', !isRemux() && typeof api.rememberEncodeResolution === 'function'
      && (rememberedEncodeResolution !== null || defaults?.origins?.resolution === 'batch'));
    byId('workbench-resolution-reset').disabled = select.disabled;
  }

  function outputDimensions(geometry) {
    const { width, height } = geometry || {};
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return null;
    return isolate(width + ' × ' + height);
  }

  function renderWorkbenchGeometry() {
    const hint = byId('workbench-resolution-geometry');
    if (!hint || isRemux() || activeWorkspace !== 'encode') { workbenchGeometry = null; return; }
    const show = value => putStatusChange(hint.id, t(value));
    if (snapshot.phase !== 'ready' || !snapshot.planId || dirty || viewPendingCommands() || hasOperationEdits()) {
      workbenchGeometry = null;
      show(aggregateSnapshot ? byId('workbench-resolution').value === 'source'
        ? 'Keep each video at its original size.' : 'Inspect files to see output dimensions.'
        : 'Prepare a file to see its output dimensions.');
      return;
    }
    const fileId = focusedFileId || (selectedIds.size === 1 ? selectedIds.values().next().value : null);
    const item = (snapshot.items || []).find(row => row.id === fileId);
    if (!item) {
      workbenchGeometry = null;
      show(aggregateSnapshot && selectedIds.size > 1
        ? 'Choose a single file to see its output dimensions.'
        : 'Inspect a file or select one to see output dimensions.');
      return;
    }
    const source = outputDimensions(item.summary);
    if (!selectableStatuses.has(item.status) || typeof api.getEncodingDetails !== 'function') {
      workbenchGeometry = null;
      putStatusChange(hint.id, source ? t('Source {source} · Output dimensions unavailable.', { source }) : t('Output dimensions unavailable.'));
      return;
    }
    const key = snapshot.planId + ':' + item.id;
    if (workbenchGeometry?.key !== key) {
      const observation = { key, output: undefined };
      workbenchGeometry = observation;
      void api.getEncodingDetails({ planId: snapshot.planId, fileId: item.id }).then(details => {
        if (workbenchGeometry !== observation) return;
        observation.output = outputDimensions(details?.operation?.expectedOutput?.geometry?.output);
        renderWorkbenchGeometry();
      }, () => {
        if (workbenchGeometry !== observation) return;
        observation.output = null;
        renderWorkbenchGeometry();
      });
    }
    const output = workbenchGeometry.output;
    if (output === undefined) show('Checking output dimensions…');
    else if (output) {
      const dims = source ? t('Source {source} · Output {output}', { source, output }) : t('Output {output}', { output });
      const request = draftFiles.get(item.id)?.request || item.operationRequest;
      const overridden = request?.origins?.resolution === 'file';
      const label = studioReview() ? t('Output {output}', { output }) : dims;
      putStatusChange(hint.id, overridden ? label + ' · ' + t('File override') : label);
    } else putStatusChange(hint.id, source ? t('Source {source} · Output dimensions unavailable.', { source }) : t('Output dimensions unavailable.'));
  }

  function existingBatchOverrides(defaults) {
    return Object.fromEntries(Object.keys(defaults.values).filter(key => defaults.origins[key] === 'batch').map(key => [key, defaults.values[key]]));
  }

  // During the other lane's exclusive source check preferences can be
  // stored, but an existing Encode plan cannot be changed or started.
  function waitingForRemuxCheck() {
    return studioEnabled() && !isRemux() && aggregateSnapshot?.workspaces.remux.phase === 'preparing';
  }

  function editableOperationDraft() {
    return !developerSessionClosed && !waitingForRemuxCheck() && discardableOperationDraft() && !dirty && !snapshot.encodingSettingsStale;
  }

  function discardableOperationDraft() {
    return snapshot.phase === 'ready' && !viewPendingCommands() && snapshot.planId
      && snapshot.operationDraft?.operation === 'encode' && !snapshot.operationDraft.frozen;
  }

  function operationRequest() {
    if (!editableOperationDraft()) throw new Error(t('Review an editable batch before changing processing choices.'));
    return { planId: snapshot.planId, draftId: snapshot.operationDraft.id, revision: snapshot.operationDraft.revision };
  }

  function exactSeconds(value, label) {
    const text = (window.encoderLocale?.normalizeDecimal?.(value) ?? value).trim();
    if (!text) return undefined;
    if (!/^\d{1,10}(?:\.\d{1,6})?$/.test(text)) throw new Error(t('{label}: use nonnegative seconds with up to six decimal places.', { label: t(label) }));
    const [whole, part = ''] = text.split('.');
    const us = BigInt(whole) * 1000000n + BigInt(part.padEnd(6, '0'));
    if (us > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(t('{label} exceeds the exact supported time range.', { label: t(label) }));
    return Number(us);
  }

  function secondsText(value) {
    if (!Number.isSafeInteger(value) || value < 0) return '';
    const us = BigInt(value), fraction = String(us % 1000000n).padStart(6, '0').replace(/0+$/, '');
    return `${us / 1000000n}${fraction ? `.${fraction}` : ''}`;
  }

  function renderAacRangeEdges({ item, aacRangeDetail }, showPlanned) {
    const saved = item.status === 'success' && item.outputDisposition?.published === true;
    const edges = saved || showPlanned && selectableStatuses.has(item.status) ? item.aacRangeEdges : null;
    aacRangeDetail.hidden = !Number.isSafeInteger(edges?.startDifferenceUs) || !Number.isSafeInteger(edges?.endDifferenceUs);
    if (aacRangeDetail.hidden) { aacRangeDetail.textContent = ''; return; }
    const edge = (value, exact, name) => exact === '0'
      ? t('{edge} at the requested time', { edge: t(name) })
      : t('{edge} {amount} ms {direction} than requested', {
        edge: t(name),
        amount: value === 0 ? t('less than 0.001') : t('about {amount}', { amount: (Math.abs(value) / 1000).toFixed(3) }),
        direction: t(exact.startsWith('-') ? 'earlier' : 'later'),
      });
    const prefix = t(saved ? 'Copied AAC packet boundaries' : 'Planned AAC packet boundaries');
    const start = edges.start?.numerator, end = edges.end?.numerator;
    if (typeof start !== 'string' || typeof end !== 'string') { aacRangeDetail.hidden = true; aacRangeDetail.textContent = ''; return; }
    aacRangeDetail.textContent = [prefix, edge(edges.startDifferenceUs, start, 'Start'),
      edge(edges.endDifferenceUs, end, 'End')].map(part => part + '.').join(' ');
  }

  function renderChapterRange({ item, chapterRangeDetail }, showPlanned) {
    const saved = item.status === 'success' && item.outputDisposition?.published === true;
    const summary = saved || showPlanned && selectableStatuses.has(item.status) ? item.chapterRangeInfo : null;
    chapterRangeDetail.hidden = !summary || ![summary.kept, summary.clipped, summary.removed]
      .every(count => Number.isSafeInteger(count) && count >= 0 && count <= 32);
    chapterRangeDetail.textContent = chapterRangeDetail.hidden ? '' : t('{title}. {kept} kept, {clipped} clipped at the range edges, {removed} outside the range.', {
      title: t(saved ? 'Saved chapters' : 'Planned chapters'), kept: summary.kept, clipped: summary.clipped, removed: summary.removed,
    });
  }

  function renderSubtitleChanges(entry, showPlanned) {
    const { item, subtitleDetails, subtitleList, subtitleLabel } = entry;
    const applied = item.status === 'success' && item.outputDisposition?.published === true;
    const changes = applied || showPlanned && item.status === 'ready' ? item.subtitleChanges : null;
    subtitleDetails.hidden = !Array.isArray(changes) || changes.length === 0;
    if (subtitleDetails.hidden) {
      if (entry.subtitleKey) {
        entry.subtitleKey = null;
        subtitleLabel.textContent = '';
        subtitleList.replaceChildren();
      }
      return;
    }
    const label = t(applied ? 'Clipped subtitle cues' : 'Subtitle cues that will be clipped');
    const key = JSON.stringify([locale?.current(), label, changes]);
    if (key === entry.subtitleKey) {
      subtitleDetails.hidden = subtitleList.children.length === 0;
      return;
    }
    entry.subtitleKey = key;
    subtitleLabel.textContent = label;
    subtitleList.setAttribute('aria-label', label);
    function originalTime(ticks, scale) {
      if (!/^-?\d{1,19}$/.test(ticks) || !/^[1-9]\d{0,19}$/.test(scale)) return null;
      const ns = BigInt(ticks) * BigInt(scale), magnitude = ns < 0n ? -ns : ns;
      const fraction = String(magnitude % 1000000000n).padStart(9, '0').replace(/0+$/, '');
      return `${ns < 0n ? '−' : ''}${magnitude / 1000000000n}${fraction ? `.${fraction}` : ''}`;
    }
    const rows = [];
    for (const cue of changes) {
      if (!Number.isSafeInteger(cue?.ordinal) || cue.ordinal < 1 || !/^\d{1,12}$/.test(cue.output?.startMs)
          || !/^\d{1,12}$/.test(cue.output?.endMs)) continue;
      const from = originalTime(cue.original?.startTicks, cue.original?.timestampScaleNs);
      const to = originalTime(cue.original?.endTicks, cue.original?.timestampScaleNs);
      if (from === null || to === null) continue;
      const row = document.createElement('li');
      row.textContent = t('Cue {ordinal}, {from}–{to} s in the source → {start}–{end} s in the export', {
        ordinal: cue.ordinal, from, to, start: secondsText(Number(cue.output.startMs) * 1000),
        end: secondsText(Number(cue.output.endMs) * 1000),
      });
      rows.push(row);
    }
    subtitleList.replaceChildren(...rows);
    subtitleDetails.hidden = rows.length === 0;
  }

  function readOperationEdits(entry) {
    const controls = entry.operationControls, overrides = {};
    if (entry.operationEdits.has('range')) {
      if (controls.mode.value === 'full') overrides.range = null;
      else if (controls.mode.value === 'range') {
        const startUs = exactSeconds(controls.start.value, 'Start'), endUs = exactSeconds(controls.end.value, 'End');
        if (startUs === undefined && endUs === undefined) throw new Error(t('Enter at least one range boundary, or choose Full.'));
        if (startUs !== undefined && endUs !== undefined && endUs <= startUs) throw new Error(t('Range end must be later than its start.'));
        overrides.range = { ...(startUs === undefined ? {} : { startUs }), ...(endUs === undefined ? {} : { endUs }) };
      } else throw new Error(t('Choose Full or one time range.'));
    }
    for (const key of ['resolution', 'audioPolicy']) if (entry.operationEdits.has(key)) overrides[key] = controls[key].value;
    if (entry.operationEdits.has('aacBitrateKbps') && controls.audioPolicy.value === 'precision-aac') {
      const text = controls.aacBitrateKbps.value.trim();
      if (text && (!/^\d{1,4}$/.test(text) || Number(text) < 32 || Number(text) > 1536)) throw new Error(t('AAC bitrate must be a whole number from 32 to 1536 kb/s, or blank for the layout default.'));
      overrides.aacBitrateKbps = text ? Number(text) : null;
    }
    if (overrides.audioPolicy && overrides.audioPolicy !== 'precision-aac') overrides.aacBitrateKbps = null;
    return overrides;
  }

  function operationOrigin(value) {
    const origins = { factory: 'Factory default', app: 'App default', batch: 'Batch override', file: 'File override', 'not-applicable': 'Not applicable' };
    return Object.hasOwn(origins, value) ? t(origins[value]) : t('unknown origin');
  }

  function processingLabel(request) {
    if (request.operation === 'remux') return t('Current request: {settings}', {
      settings: [t('Full'), request.target, t('Preserve compatible streams by copy'), t('No transcoding')].join(' · '),
    });
    const range = request.range === null ? t('Full') : t('{start} → {end} seconds', {
      start: secondsText(request.range?.startUs) || t('beginning'), end: secondsText(request.range?.endUs) || t('end'),
    });
    const origins = request.origins || {};
    const resolution = request.resolution === 'source' ? t('Keep source') : `${request.resolution}p`;
    const audio = t(operationAudioLabels[request.audioPolicy] || request.audioPolicy);
    return t('Current request: {settings}', { settings: `${range} (${operationOrigin(origins.range)}) · ${resolution} (${operationOrigin(origins.resolution)}) · ${audio} (${operationOrigin(origins.audioPolicy)})${request.aacBitrateKbps ? ` · AAC ${request.aacBitrateKbps} kb/s` : ''}` });
  }

  const editingLocked = () => drainingEncodePreferences || isBusy() || cancelPending || viewPendingCommands() > 0 || developerSessionClosed;

  function syncPrepareButton(locked) {
    const pending = Boolean(aggregateSnapshot && !isRemux() && hasOperationEdits());
    const disabled = locked || pending || !inputFolder?.id || !outputFolder?.id
      || inputFolder.available === false || outputFolder.available === false || !settingsValid();
    const chooseDestination = automaticEncode() && inputFolder?.id && inputFolder.available !== false
      && (!outputFolder?.id || outputFolder.available === false);
    byId('prepare-batch').disabled = chooseDestination ? locked || pending : disabled;
    byId('compact-inspect').disabled = disabled;
  }

  function renderOperationActions() {
    const editable = Boolean(editableOperationDraft()), ids = [...selectedIds].filter(id => draftFiles.has(id));
    const pending = hasOperationEdits();
    visible('operation-unsaved-notice', pending);
    visible('review-operation-edits', Boolean(pending && aggregateSnapshot && !isRemux() && discardableOperationDraft()));
    visible('prepared-readiness', !(pending && aggregateSnapshot && !isRemux()));
    if (aggregateSnapshot && !isRemux()) syncPrepareButton(editingLocked());
    byId('batch-operation-fields').disabled = !editable;
    byId('batch-operation-apply').disabled = !editable || !batchOperationEdits.size;
    byId('batch-operation-discard').disabled = !discardableOperationDraft() || !batchOperationEdits.size;
    byId('batch-app-defaults-choice').disabled = !editable || hasOperationEdits();
    byId('batch-app-defaults-apply').disabled = !editable || hasOperationEdits();
    for (const entry of itemRows.values()) {
      const controls = entry.operationControls, available = editable && draftFiles.has(entry.item.id);
      // The hidden, disabled editors have no edits to apply. Refresh their
      // labels on focus, on an item change and on the final Ready snapshot.
      const lockedKey = !available && !entry.operationEdits.size && entry.item.id !== focusedFileId && entry.intakeKey;
      if (lockedKey && entry.lockedKey === lockedKey) continue;
      entry.lockedKey = lockedKey;
      entry.operationFields.disabled = !available;
      const shown = entry.operationEditor.dataset;
      if (shown.interval !== controls.mode.value) shown.interval = controls.mode.value;
      if (shown.audio !== controls.audioPolicy.value) shown.audio = controls.audioPolicy.value;
      const missingEnd = entry.item.missingVideoEnd === true;
      controls.mode.disabled = !available || (missingEnd && controls.mode.value === 'full');
      controls.mode.children[1].disabled = missingEnd;
      controls.start.disabled = controls.end.disabled = !available || missingEnd || controls.mode.value !== 'range';
      renderRangeSliders(entry, available && !missingEnd);
      controls.aacBitrateKbps.disabled = !available || controls.audioPolicy.value !== 'precision-aac';
      entry.operationApply.disabled = !available || !entry.operationEdits.size;
      entry.operationApplySelected.disabled = !available || !entry.operationEdits.size || !ids.length;
      entry.operationApplySelected.textContent = t('Apply changed fields to selected ({count})', { count: ids.length });
      entry.operationDiscard.disabled = !discardableOperationDraft() || !draftFiles.has(entry.item.id) || !entry.operationEdits.size;
    }
  }

  function rangeLimitText(item) {
    return Number.isSafeInteger(item.rangeLimitUs) && item.rangeLimitUs > 0
      ? t('Latest range end: {time} s.', { time: secondsText(item.rangeLimitUs) })
      : t('Range sliders are off: main has not established the exact range limit for this file. The exact fields still work.');
  }

  // Read-only description of a finished changed-path job, from main's checked
  // decoded timing. Plain text only; anything malformed shows nothing.
  function timingText(timing) {
    const int = value => Number.isSafeInteger(value), count = value => int(value) && value >= 0;
    const signed = value => value < 0 ? `-${secondsText(-value)}` : secondsText(value);
    const span = part => int(part?.startUs) && int(part?.endUs) && part.endUs > part.startUs ? `${signed(part.startUs)}–${signed(part.endUs)} s` : '';
    if (!timing || typeof timing !== 'object' || !['request-relative', 'source-timestamps'].includes(timing.timeline)
        || !Array.isArray(timing.audio) || timing.audio.length > 64) return '';
    const parts = [];
    if (timing.timeline === 'request-relative') {
      const resolved = timing.resolved, asked = timing.requested || {};
      const video = span(timing.video);
      if (!count(resolved?.startUs) || !count(resolved?.endUs) || !video || !count(timing.video.frames)) return '';
      if (asked.startUs != null && !count(asked.startUs) || asked.endUs != null && !count(asked.endUs)) return '';
      const start = int(asked.startUs) ? `${secondsText(asked.startUs)} s` : t('the file start ({time} s)', { time: secondsText(resolved.startUs) });
      const end = int(asked.endUs) ? `${secondsText(asked.endUs)} s` : t('the file end ({time} s)', { time: secondsText(resolved.endUs) });
      parts.push(t('Trim asked: {start} to {end}. Video kept {video} ({frames} frames).', { start, end, video, frames: timing.video.frames }));
    }
    for (const audio of timing.audio) {
      if (!count(audio?.inputIndex)) return '';
      const kept = timing.timeline === 'request-relative' ? span(audio) : '';
      const details = [];
      if (kept) details.push(t('kept {range}', { range: kept }));
      if (audio.mode === 'precision-aac' && count(audio.encoderDelaySamples) && count(audio.discardPaddingSamples)) {
        details.push(t('AAC start delay {delay} samples, end padding {padding} samples', { delay: audio.encoderDelaySamples, padding: audio.discardPaddingSamples }));
      }
      if (int(audio.sampleCountDifference) && audio.sampleCountDifference !== 0) {
        details.push(t('{difference} samples versus the source', { difference: (audio.sampleCountDifference > 0 ? '+' : '') + audio.sampleCountDifference }));
      }
      if (details.length) parts.push(t('Audio {track}: {details}.', { track: audio.inputIndex, details: details.join('; ') }));
    }
    return parts.join(' ');
  }

  function renderRangeSliders(entry, editable) {
    // Main sends the exact latest range end it would accept for this file's
    // video timeline; the rounded inspected duration is never used as a bound.
    const controls = entry.operationControls, exact = entry.item.rangeLimitUs;
    const limit = Number.isSafeInteger(exact) && exact > 0 ? exact : null;
    for (const key of ['start', 'end']) {
      const slider = controls[`${key}Slider`];
      slider.disabled = !editable || controls.mode.value !== 'range' || limit === null;
      slider.max = limit === null ? '1' : secondsText(limit);
      let requested;
      try { requested = exactSeconds(controls[key].value, key); } catch { requested = undefined; }
      const displayed = requested ?? (key === 'start' ? 0 : limit ?? 0);
      // A slider visual is bounded; the exact field is NEVER silently clamped or
      // rounded when rendering. Main still validates the submitted interval.
      slider.value = secondsText(Math.min(limit ?? 0, Math.max(0, displayed)));
      slider.setAttribute('aria-valuetext', t('Slider approximation {seconds} seconds; exact field {value}. Apply changes to use the exact field.', {
        seconds: slider.value, value: controls[key].value.trim() || t(key === 'start' ? 'beginning' : 'source end'),
      }));
      slider.title = t(entry.item.missingVideoEnd ? 'Trimming is unavailable because the exact video duration is unknown.'
        : limit === null ? 'Main has not established the exact range limit for this file, so the slider is off. You can still enter exact seconds above; main checks them.'
        : 'Move this boundary in millisecond steps, or enter exact seconds in the field above. Apply changes to prepare it.');
    }
  }

  function renderBatchOperations() {
    const draft = snapshot.operationDraft;
    const show = draft?.operation === 'encode' && draft.batchDefaults?.values;
    // Keep a single form. Moving it preserves the draft values and all
    // existing apply/discard handlers across dialog opens and batch edits.
    const editor = byId('batch-operation-editor');
    if (aggregateSnapshot && !batchDialog.contains(editor)) {
      byId('batch-options-fields').append(editor);
      editor.open = true;
      byId('batch-options-explanation').append(byId('batch-operation-summary'), byId('batch-operation-limits'));
    }
    if (aggregateSnapshot) putStatusChange('batch-operation-scope', t('Changes apply to this batch. Individual overrides stay in place. After applying, select any earlier outputs again.'));
    const offer = Boolean(aggregateSnapshot && show && snapshot.phase === 'ready');
    if (!offer && batchDialog.open) closeWorkbenchDialog(batchDialog);
    visible('open-batch-options', offer);
    visible('batch-operation-editor', Boolean(show));
    if (!show) {
      setOperationNotice(byId('batch-operation-notice'), null);
      batchOperationKey = null; batchOperationEdits.clear(); return;
    }
    const key = `${draft.id}:${draft.revision}`;
    if (key !== batchOperationKey) {
      setOperationNotice(byId('batch-operation-notice'), null);
      batchOperationKey = key; batchOperationEdits.clear();
      for (const [field, id] of Object.entries(batchOperationFields)) byId(id).value = draft.batchDefaults.values[field];
      byId('batch-app-defaults-choice').value = 'keep';
    }
    const labels = { resolution: 'Resolution', fullAudioPolicy: 'Full-video audio', rangeAudioPolicy: 'Trimmed audio', hdrPolicy: 'HDR handling' };
    const values = { ...operationAudioLabels, source: 'Keep source', preserve: 'Preserve qualified HDR', sdr: 'Convert to SDR, where qualified' };
    const shown = Object.keys(batchOperationFields).filter(field => !aggregateSnapshot || field !== 'hdrPolicy');
    const fields = shown.map(field => {
      const value = draft.batchDefaults.values[field];
      const display = Object.hasOwn(values, value) ? t(values[value]) : value;
      return t('{field}: {value} ({origin})', { field: t(labels[field]), value: display, origin: operationOrigin(draft.batchDefaults.origins[field]) });
    });
    put('batch-operation-summary', t('Draft revision {revision} · saved app revision {savedRevision} · {settings}', {
      revision: draft.revision, savedRevision: draft.batchDefaults.appDefaultsRevision, settings: fields.join(' · '),
    }));
  }

  function renderFileOperation(entry) {
    const file = draftFiles.get(entry.item.id), draft = snapshot.operationDraft;
    entry.operationEditor.hidden = !file || draft?.operation !== 'encode';
    if (!file || draft?.operation !== 'encode') { entry.operationEdits.clear(); return; }
    const key = `${draft.id}:${draft.revision}`;
    if (entry.operationKey !== key) {
      entry.operationKey = key; entry.operationEdits.clear();
      const request = file.request, controls = entry.operationControls;
      controls.mode.value = request.range === null ? 'full' : 'range';
      controls.start.value = secondsText(request.range?.startUs); controls.end.value = secondsText(request.range?.endUs);
      controls.resolution.value = request.resolution; controls.audioPolicy.value = request.audioPolicy;
      controls.aacBitrateKbps.value = request.aacBitrateKbps === null ? '' : String(request.aacBitrateKbps ?? '');
      setOperationNotice(entry.operationNotice, null);
    }
    if (studioEnabled()) markFittingSizes(entry.operationControls.resolution, [entry.item]);
    entry.operationSummary.textContent = processingLabel(file.request);
    entry.operationEditor.dataset.duration = entry.item.missingVideoEnd ? 'missing' : 'normal';
    if (entry.item.missingVideoEnd) {
      entry.operationDuration.textContent = t('Trimming is unavailable because the exact video duration is unknown.');
      return;
    }
    entry.operationDuration.textContent = finite(entry.item.summary?.durationSeconds) && entry.item.summary.durationSeconds > 0
      ? [t('Inspected duration: {duration}.', { duration: duration(entry.item.summary.durationSeconds) }), rangeLimitText(entry.item),
        t('Main checks exact bounds separately for every file; nothing is silently clamped.')].join(' ')
      : t('Duration is not available in this preview. You may enter exact seconds; main must establish valid bounds before it can prepare a range.');
  }

  async function applyFileOperation(entry, selected) {
    if (!editableOperationDraft() || !entry.operationEdits.size) return;
    try {
      if (batchOperationEdits.size || [...itemRows.values()].some(other => other !== entry && other.operationEdits.size)) {
        throw new Error(t('Apply or discard edits in the other file or batch editor first. This action will not silently discard those edits.'));
      }
      const fileIds = selected ? [...selectedIds].filter(id => draftFiles.has(id)) : [entry.item.id];
      if (!fileIds.length || !draftFiles.has(entry.item.id)) throw new Error(t('Select files from this current draft.'));
      const request = { ...operationRequest(), fileIds, overrides: readOperationEdits(entry) };
      setOperationNotice(entry.operationNotice, null);
      await command(async () => {
        const next = await api.updateFileOperations(request); applySnapshot(next);
        setOperationNotice(entry.operationNotice, next.phase === 'ready'
          ? 'File settings applied. Check which files are ready.'
          : 'Repreparation did not finish ready. Review the current batch error before proceeding.');
      });
    } catch (error) { setOperationNotice(entry.operationNotice, null, error?.message || String(error)); }
  }

  function createOperationEditor(item) {
    const editor = document.createElement('details'); editor.className = 'operation-editor'; editor.dataset.testid = 'file-operation-editor';
    const heading = document.createElement('summary'); setLabel(heading, aggregateSnapshot ? 'File options' : 'File processing / Full or Time Range');
    const summary = document.createElement('p'); summary.className = 'hint'; summary.dataset.testid = 'file-operation-summary';
    const info = document.createElement('p'); info.className = 'hint'; setLabel(info, 'Only fields you edit are applied. Range sliders use millisecond steps; exact fields accept up to six decimal places. Range changes inherit the batch audio default unless audio was explicitly overridden. Apply changes to prepare; unsupported operations remain refused.');
    const durationInfo = document.createElement('p'); durationInfo.className = 'hint';
    const form = document.createElement('form');
    const fields = document.createElement('fieldset'); const legend = document.createElement('legend'); setLabel(legend, 'Requested processing'); fields.append(legend);
    const grid = document.createElement('div'); grid.className = 'operation-fields';
    const controls = {}, prefix = `operation-${++operationControlId}`;
    info.id = `${prefix}-help`;
    const options = {
      mode: [['full', 'Full video'], ['range', 'Single time range']],
      resolution: [...workbenchResolutions].map(value => [value, value === 'source' ? 'Keep source resolution' : value + 'p']),
      audioPolicy: [['copy', 'Copy, where qualified'], ['precision-aac', 'Precision AAC'], ['precision-flac', 'Precision FLAC']],
    };
    for (const [key, label] of [['mode', 'Interval'], ['resolution', 'Resolution'],
      ['start', 'Start seconds (included)'], ['end', 'End seconds (excluded)'],
      ['audioPolicy', 'Audio policy'], ['aacBitrateKbps', 'AAC kb/s (blank = layout default)']]) {
      const field = document.createElement('div'); field.className = 'field';
      const caption = document.createElement('label'); setLabel(caption, label); caption.setAttribute('for', `${prefix}-${key}`);
      const control = document.createElement(options[key] ? 'select' : 'input'); control.id = `${prefix}-${key}`; control.dataset.testid = `file-operation-${key}`;
      if (options[key]) for (const [value, text] of options[key]) { const option = document.createElement('option'); option.value = value; setLabel(option, text); control.append(option); }
      else { control.type = 'text'; control.inputMode = key === 'aacBitrateKbps' ? 'numeric' : 'decimal'; control.maxLength = 24; control.spellcheck = false; setLabel(control, key === 'start' ? 'Blank = beginning' : key === 'end' ? 'Blank = source end' : '', 'placeholder'); }
      const edited = () => {
        const entry = itemRows.get(item.id); if (!entry || !editableOperationDraft()) return;
        entry.operationEdits.add(['mode', 'start', 'end'].includes(key) ? 'range' : key);
        setOperationNotice(entry.operationNotice, null); syncSelection();
      };
      control.addEventListener('change', edited); if (!options[key]) control.addEventListener('input', edited);
      controls[key] = control; field.append(caption, control);
      if (['start', 'end'].includes(key)) {
        const slider = document.createElement('input'); slider.type = 'range'; slider.min = '0'; slider.max = '1'; slider.step = '0.001';
        slider.dataset.testid = `file-operation-${key}-slider`; slider.className = 'range-boundary';
        setLabel(slider, key === 'start' ? 'Start boundary for {name}' : 'End boundary for {name}', 'aria-label', { name: isolate(item.name) });
        slider.setAttribute('aria-describedby', `${prefix}-help`);
        slider.addEventListener('input', () => {
          const entry = itemRows.get(item.id);
          if (!entry || !editableOperationDraft() || slider.disabled) return;
          controls[key].value = slider.value; edited();
        });
        controls[`${key}Slider`] = slider; field.append(slider);
      }
      grid.append(field);
    }
    fields.append(grid);
    const buttons = document.createElement('div'); buttons.className = 'action-row';
    const apply = document.createElement('button'); apply.type = 'submit'; apply.className = 'subtle'; setLabel(apply, 'Apply changes to this file'); apply.dataset.testid = 'file-operation-apply';
    const selected = document.createElement('button'); selected.type = 'button'; selected.className = 'subtle'; selected.dataset.testid = 'file-operation-selected';
    const discard = document.createElement('button'); discard.type = 'button'; discard.className = 'subtle'; setLabel(discard, 'Discard file edits'); discard.dataset.testid = 'file-operation-discard';
    form.addEventListener('submit', event => { event.preventDefault(); const entry = itemRows.get(item.id); if (entry) void applyFileOperation(entry, false); });
    selected.addEventListener('click', () => { const entry = itemRows.get(item.id); if (entry) void applyFileOperation(entry, true); });
    discard.addEventListener('click', () => { const entry = itemRows.get(item.id); if (entry && discardableOperationDraft()) { entry.operationKey = null; renderFileOperation(entry); syncSelection(); } });
    buttons.append(apply, selected, discard); form.append(fields, buttons);
    const notice = document.createElement('p'); notice.className = 'operation-notice'; notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite'); notice.dataset.testid = 'file-operation-notice';
    if (aggregateSnapshot) {
      const guide = document.createElement('details'), guideTitle = document.createElement('summary');
      guide.className = 'operation-guide';
      setLabel(guideTitle, 'Exact times and audio defaults');
      guide.append(guideTitle, info);
      durationInfo.className = 'hint range-duration';
      editor.append(heading, summary, durationInfo, form, notice, guide);
      editor.addEventListener('toggle', () => {
        if (editor.open && fileDialog.open && document.activeElement === heading) {
          editor.scrollIntoView?.({ block: 'start', inline: 'nearest' });
        }
      });
    } else editor.append(heading, summary, info, durationInfo, form, notice);
    return { operationEditor: editor, operationSummary: summary, operationDuration: durationInfo, operationFields: fields,
      operationControls: controls, operationApply: apply, operationApplySelected: selected, operationDiscard: discard,
      operationNotice: notice, operationKey: null, operationEdits: new Set() };
  }

  function matchesFilter(item) {
    const search = studioReview() && searches.get(currentOperation())?.trim().toLowerCase();
    if (search && !item.name.toLowerCase().includes(search)) return false;
    return batchFilter === 'all' || (batchFilter === 'ready' && item.status === 'ready') || (batchFilter === 'attention' && attentionStatuses.has(item.status))
      || (batchFilter === 'skipped' && item.status === 'skipped')
      || (batchFilter === 'generated' && previousOutput(item));
  }

  async function authorizeReencode(fileIds, { selectAllReady = false } = {}) {
    const lane = currentOperation();
    const planId = snapshot.planId;
    if (fileIds.length) applySnapshot(await api.reencodeOutputs({ planId, fileIds }));
    editOperationView(lane, view => {
      const current = aggregateSnapshot?.workspaces[lane] ?? view.snapshot;
      if (current?.planId !== planId || current.phase !== 'ready' || view.dirty) return;
      if (selectAllReady) {
        view.selectedIds = new Set(current.items.filter(item => item.status === 'ready').map(item => item.id));
        view.reencodeChoices.clear();
        return;
      }
      for (const id of fileIds) {
        view.reencodeChoices.delete(id);
        const item = current.items.find(item => item.id === id);
        if (item?.reencodeAuthorized && item.status === 'ready') view.selectedIds.add(id);
      }
    });
    if (lane === currentOperation()) syncSelection();
  }

  function generationSummary(item) {
    const previous = item.origin?.previousGeneration;
    if (!previous) return isGenerated(item)
      ? t('Generated by FFmpeg Encoder · previous settings unavailable')
      : item.origin?.kind === 'legacy' || item.status === 'ambiguous'
        ? t('Historical filename evidence · exact generation details unknown') : '';
    // Never infer previous settings from suffixes, current controls or codecs
    // found in the stream. Only main's validated descriptive provenance is used.
    if (previous.version === 2 && previous.kind === 'native-encoder') {
      const backend = previous.backend === 'amf' ? 'AMD AMF' : previous.backend === 'qsv' ? 'Intel Quick Sync' : t('Unknown native backend');
      const quality = previous.qualityMode === 'CQP'
        ? ['i', 'p', 'b'].filter(key => Object.hasOwn(previous.quality, key)).map(key => `${key.toUpperCase()}${previous.quality[key]}`).join('/') : String(previous.quality);
      return [t('{profile} · preset {preset} · {mode} {quality}', { profile: [previous.codec, backend, isolate(previous.encoder)].join(' · '), preset: isolate(previous.preset), mode: isolate(previous.qualityMode), quality: isolate(quality) }), t('{depth}-bit', { depth: previous.bitDepth }), t('recorded requested settings')].join(' · ');
    }
    if (previous.version === 4 && previous.kind === 'remux') {
      const targets = { matroska: 'MKV', mp4: 'MP4', mov: 'MOV' }, families = { isobmff: 'MP4/MOV', matroska: 'MKV', mpegts: 'TS' };
      const copied = Array.isArray(previous.streams) ? previous.streams.length : 0, omitted = Array.isArray(previous.omittedStreams) ? previous.omittedStreams.length : 0;
      return [t('Remux · {source} to {target}', { source: families[previous.inputFamily] || t('Unknown input'), target: targets[previous.target] || t('unknown target') }), copied === 1 ? t('1 stream copied') : t('{count} streams copied', { count: copied }), omitted ? t('{count} omitted', { count: omitted }) : '', t('no new encoding generation')].filter(Boolean).join(' · ');
    }
    const previousRecipe = recipes().find(recipe => recipe.id === previous.recipeId);
    const profile = [previous.codec, previous.backend, isolate(previous.encoder), previousRecipe ? t(previousRecipe.label) : ''].filter(Boolean).join(' · ');
    return [t('{profile} · preset {preset} · {mode} {quality}', { profile, preset: isolate(previous.preset), mode: isolate(previous.qualityMode), quality: previous.quality }), t('{depth}-bit', { depth: previous.bitDepth })].join(' · ');
  }

  function originLabel(item) {
    if (automaticEncode() && isGenerated(item)) return t('Previous output');
    if (isGenerated(item)) return t(item.reencodeAuthorized ? isRemux() ? 'Generated output · Remux source authorized' : 'Generated output · Re-encoding authorized' : 'Generated output · Excluded');
    if (item.origin?.kind === 'legacy' || item.status === 'ambiguous') return t('Possible previous output');
    if (item.origin?.kind === 'suspicious') return t('Uncertain provenance');
    return t('Original');
  }

  async function loadEncodingDetails(entry) {
    if (!entry.commandDetails.open || !snapshot.planId || dirty) return;
    const requestKey = `${snapshot.planId}:${entry.item.id}:${entry.item.status}:${locale?.current() || 'en'}`;
    if (entry.commandKey === requestKey) return;
    entry.commandKey = requestKey;
    entry.commandNotice.textContent = t('Loading the production plan…');
    entry.commandArgs.textContent = '';
    entry.commandTechnical.show([]);
    try {
      const details = await api.getEncodingDetails({ planId: snapshot.planId, fileId: entry.item.id });
      if (entry.commandKey !== requestKey || !itemRows.has(entry.item.id)) return;
      entry.commandHeading.textContent = details.kind === 'actual-invocation' ? t('Executed FFmpeg arguments') : t('Resolved FFmpeg argument template');
      entry.commandNotice.textContent = [ownedText(details.notice), t('Each JSON string below is one literal argument in order. This is not a shell command.'), details.outputPlaceholder ? t('At execution, the placeholder is replaced by the protected temporary output path.') : ''].filter(Boolean).join(' ');
      entry.commandTechnical.show([details.notice, details.outputPlaceholder]);
      entry.commandExecutable.textContent = t('Executable: {path}', { path: isolate(details.executable) });
      entry.commandDestination.textContent = t('Published destination: {path}', { path: isolate(details.destination) });
      entry.commandArgs.dir = 'ltr';
      entry.commandArgs.textContent = formatArguments(details.args);
    } catch (error) {
      if (entry.commandKey !== requestKey) return;
      entry.commandNotice.textContent = t('Resolved arguments unavailable.');
      entry.commandTechnical.show([String(error?.message || error || '')]);
      entry.commandExecutable.textContent = '';
      entry.commandDestination.textContent = '';
      entry.commandKey = null;
    }
  }

  function requestAudioShift(fileId, shift) {
    return command(async () => {
      const draft = snapshot.operationDraft;
      const current = snapshot.items?.find(item => item.id === fileId)?.remux?.audioShift;
      if (!isRemux() || snapshot.phase !== 'ready' || dirty || remuxTargetChanged() || !draft || draft.frozen
          || current?.id !== shift.id) throw new Error(t('Review the current prepared file before changing its audio shift choice.'));
      const ids = new Set((snapshot.items || []).map(item => item.remux?.audioShift)
        .filter(choice => choice?.approved).map(choice => choice.id));
      if (current.approved) ids.delete(current.id); else ids.add(current.id);
      applySnapshot(await api.setRemuxAudioChoices({ planId: snapshot.planId, draftId: draft.id,
        revision: draft.revision, decisionIds: [...ids] }));
    });
  }

  function renderRemuxDecisions(entry) {
    const remux = isRemux(), field = remux ? 'remux' : 'encodePreservation';
    const details = entry.item[field];
    entry.remuxDetails.hidden = !details;
    if (!details) { entry.remuxButtons = []; return; }
    const omissionInPlan = details.status === 'qualified' && !['pending', 'unsupported', 'cancelled', 'unprocessed'].includes(entry.item.status);
    const tryMatroska = details.blockers?.some(blocker => blocker.code === mp4AudioClockRefusal) && canTryMatroska();
    const key = JSON.stringify([locale?.current(), snapshot.planId, snapshot.operationDraft?.id, snapshot.operationDraft?.revision, details, omissionInPlan, tryMatroska]);
    if (key !== entry.remuxKey) {
      if (fileDialog.open && entry.remuxBody.contains(document.activeElement)) byId('focused-file-name').focus();
      entry.remuxKey = key; entry.remuxBody.replaceChildren(); entry.remuxButtons = [];
      const text = value => typeof value === 'string' ? value : value?.message || value?.reason || value?.label || '';
      const omissionEffectsPrefix = !remux && !omissionInPlan ? t('These effects apply only if the plan includes the omission.') + ' ' : '';
      const timedChoice = !remux && details.omissionCandidates?.length === 1
        && details.omissionCandidates[0].reasons?.length === 1
        && details.omissionCandidates[0].reasons[0] === 'The named timed timecode track and its linked editing/synchronization relationship are omitted from this output by your per-file choice. The original is preserved. Any copied starting-timecode text is not equivalent to the timed track.'
        ? details.omissionCandidates[0] : null;
      const raw = [details.notice];
      const addText = value => {
        const p = document.createElement('p'); p.className = 'hint'; p.textContent = value; entry.remuxBody.append(p); return p;
      };
      const states = { assessment: 'Reviewing preservation', qualified: 'Preservation qualified', blocked: 'Blocked' };
      const route = /^This explicit route requires Full, Keep Source, SDR preservation, Matroska, copied audio and (H264 CPU \/ slower \/ CRF24|H265 CPU \/ slow \/ CRF25) with no recipe\. No settings are changed automatically\.$/.exec(details.notice || '');
      const notice = ownedText(details.notice) || ownedText(details.notice?.replace(/ Stream omission is unavailable in this build\.$/, ''))
        || (route ? t('This explicit route requires Full, Keep Source, SDR preservation, Matroska, copied audio and {settings} with no recipe. No settings are changed automatically.', { settings: isolate(route[1]) }) : '');
      const limits = details.notice?.endsWith(' Stream omission is unavailable in this build.') && !ownedText(details.notice) ? t('Stream omission is unavailable in this build.') : '';
      // The named choice below already explains the target and the loss.
      // Preserve a prerequisite hint when the current settings cannot offer it.
      if (!timedChoice || !route || limits)
        addText([t('Full'), isolate(details.target), t(states[details.status] || 'Reviewing preservation')].join(' · ') + '. ' + [notice, limits].filter(Boolean).join(' '));
      const streams = document.createElement('ul'); streams.className = 'remux-streams';
      const actions = {
        'preserve-copy': 'Preserve by stream copy',
        'encode-video': 'Encode video with the displayed settings',
        'explicitly-omitted': omissionInPlan ? 'Omission included in the prepared plan' : 'Omission requested',
        blocked: 'Blocked; preservation is not qualified',
      };
      for (const stream of details.streams || []) {
        const li = document.createElement('li');
        const named = timedChoice && stream.streamIndex === timedChoice.streamIndex;
        const action = named && stream.action === 'blocked' ? 'Review timecode' : actions[stream.action];
        li.textContent = streamName(stream) + ' · ' + (Object.hasOwn(actions, stream.action) ? t(action) : t('Reviewing preservation'));
        const evidence = [...(stream.reasons || []), ...(stream.representations || [])].map(text).filter(Boolean);
        raw.push(stream.label, ...evidence);
        const notes = evidence.filter(reason => !named || reason !== timedChoice.reasons[0]).map(ownedText).filter(Boolean);
        if (notes.length) {
          const p = document.createElement('p'); p.className = 'hint';
          const prefix = stream.action === 'explicitly-omitted' || stream.action === 'blocked' ? omissionEffectsPrefix : '';
          p.textContent = prefix + notes.join(' '); li.append(p);
        }
        streams.append(li);
      }
      entry.remuxBody.append(streams);
      for (const blocker of details.blockers || []) {
        raw.push(blocker.code, blocker.message);
        addText(refusalText(blocker.message, blocker.code, 'unsupported'));
      }
      if (remux && details.audioShift) {
        const shift = details.audioShift, fileId = entry.item.id;
        raw.push(shift.message);
        const measured = finite(shift.milliseconds) && shift.milliseconds > 0
          && shift.message === 'This option moves audio ' + shift.milliseconds + ' ms earlier. The app verifies every sample before saving.';
        const consequence = addText(measured
          ? t('This option moves audio {milliseconds} ms earlier. The app verifies every sample before saving.', shift)
          : ownedText(shift.message) || shift.message);
        consequence.id = entry.operationControls.mode.id + '-audio-shift';
        if (shift.approved) addText(t('Approved for this file. The saved output will report the shift after verification.'));
        const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle';
        button.dataset.testid = 'remux-audio-shift';
        button.setAttribute('aria-describedby', consequence.id);
        button.textContent = shift.approved ? t('Remove audio shift choice') : t('Use audio {milliseconds} ms earlier', { milliseconds: shift.milliseconds });
        button.addEventListener('click', async () => {
          const focused = document.activeElement === button && focusedFileId === fileId;
          const navigation = workspaceNavigationRevision, draftId = snapshot.operationDraft?.id;
          await requestAudioShift(fileId, shift);
          if (focused && fileDialog.open && isRemux() && snapshot.phase === 'ready' && snapshot.operationDraft?.id === draftId
              && workspaceNavigationRevision === navigation && focusedFileId === fileId) {
            const active = document.activeElement;
            const replacement = itemRows.get(fileId)?.remuxButtons.find(value => value.dataset.testid === 'remux-audio-shift');
            if (replacement && !replacement.disabled && (!active || [button, document.body, byId('tab-jobs'), byId('focused-file-name')].includes(active))) {
              replacement.focus();
            }
          }
        });
        entry.remuxBody.append(button); entry.remuxButtons.push(button);
      }
      for (const [index, candidate] of (details.omissionCandidates || []).entries()) {
        const approved = (details.omissionDecisionIds || []).includes(candidate.id);
        const row = document.createElement('div'); row.className = 'remux-decision';
        const description = document.createElement('p'); description.className = 'hint';
        const omissionNotice = t(!approved ? 'If preparation succeeds, this stream will be omitted from the output. The source is preserved.'
          : omissionInPlan ? 'The prepared plan omits this stream.'
          : 'Omission requested. No prepared output is available for this file.');
        const originalReasons = (candidate.reasons || []).map(text).filter(Boolean);
        raw.push(candidate.label, ...originalReasons);
        const reasons = originalReasons.map(reason => {
          if (candidate === timedChoice && !omissionInPlan) {
            return t('If you approve, the output omits the named timed timecode track and its linked editing or synchronization relationship. The original is preserved. Any copied starting-timecode text is not equivalent to the timed track.');
          }
          return ownedText(reason) || reason;
        });
        const label = streamName(candidate), target = isolate(candidate.target);
        description.id = entry.operationControls.mode.id + '-omission-' + index;
        const subject = t('{stream} · Target: {target}.', { stream: label, target });
        if (candidate === timedChoice) {
          row.className = 'remux-decision timed-choice';
          description.textContent = [subject, ...reasons, approved && !omissionInPlan ? omissionNotice : ''].filter(Boolean).join(' ');
        } else {
          description.textContent = [subject, omissionEffectsPrefix + reasons.join(' '), omissionNotice].filter(Boolean).join(' ');
        }
        const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle';
        button.dataset.testid = remux ? 'remux-omission' : 'encode-preservation-decision'; button.dataset.decisionId = candidate.id;
        button.textContent = remux ? approved ? t('Restore preservation of this stream') : t('Omit this stream and prepare again')
          : approved ? t('Require preservation of the timed track and link')
            : candidate === timedChoice ? t('Omit timecode and link for this file') : t('Omit this timed track and link; prepare again');
        button.setAttribute('aria-label', t('{action}: {stream} for {target}', { action: button.textContent, stream: label, target }));
        button.setAttribute('aria-describedby', description.id);
        button.addEventListener('click', async () => {
          const focusReturn = document.activeElement === button ? { fileId: entry.item.id, decisionId: candidate.id,
            target: candidate.target, draftId: snapshot.operationDraft?.id, workspace: activeWorkspace,
            navigationRevision: workspaceNavigationRevision, inInspector: focusedFileId === entry.item.id } : null;
          await command(async () => {
            if (isRemux() !== remux || snapshot.phase !== 'ready' || dirty || remux && remuxTargetChanged() || snapshot.operationDraft?.frozen) throw new Error(t('Review the current prepared file before changing a preservation decision.'));
            const current = snapshot.items?.find(item => item.id === entry.item.id)?.[field];
            if (!current?.omissionCandidates?.some(value => value.id === candidate.id)) throw new Error(t('That stream decision is no longer current. Review the file again.'));
            // Submit the exact desired set of opaque main-issued IDs. No stream
            // index, source path, fingerprint, FFmpeg option or approval is minted here.
            const decisionIds = new Set((snapshot.items || []).flatMap(item => item[field]?.omissionDecisionIds || []));
            if (decisionIds.has(candidate.id)) decisionIds.delete(candidate.id); else decisionIds.add(candidate.id);
            const draft = snapshot.operationDraft;
            const request = { planId: snapshot.planId, draftId: draft.id, revision: draft.revision, decisionIds: [...decisionIds] };
            applySnapshot(await (remux ? api.setRemuxOmissions(request) : api.setEncodePreservationDecisions(request)));
          });
          // Repreparation replaces decision controls and can temporarily move
          // their inspector into Jobs. Restore only this exact action's focus,
          // after command() has enabled the final controls; never renew a grant.
          if (!focusReturn || snapshot.phase !== 'ready' || isRemux() !== remux
              || snapshot.operationDraft?.id !== focusReturn.draftId || activeWorkspace !== focusReturn.workspace
              || workspaceNavigationRevision !== focusReturn.navigationRevision
              || (focusReturn.inInspector && (!fileDialog.open || focusedFileId !== focusReturn.fileId))) return;
          const active = document.activeElement;
          if (active && ![document.body, button, byId('tab-jobs'), byId('focused-file-name')].includes(active)) return;
          const currentEntry = itemRows.get(focusReturn.fileId);
          if (!currentEntry) return;
          const replacement = currentEntry.item[field]?.target === focusReturn.target
            ? currentEntry.remuxButtons.find(value => value.dataset.decisionId === focusReturn.decisionId) : null;
          const shown = replacement && (typeof replacement.getClientRects !== 'function' || replacement.getClientRects().length > 0);
          if (shown && !replacement.disabled) replacement.focus();
          else focusFile(focusReturn.fileId, true);
        });
        row.append(description, button); entry.remuxBody.append(row); entry.remuxButtons.push(button);
      }
      const technical = technicalDetails();
      technical.show(raw);
      entry.remuxBody.append(technical.node);
    }
    const editable = snapshot.phase === 'ready' && snapshot.operationDraft && !snapshot.operationDraft.frozen
      && !dirty && !viewPendingCommands() && (!remux || !remuxTargetChanged());
    for (const button of entry.remuxButtons) button.disabled = !editable;
  }

  function completedOutputId(item) {
    const receipt = item.outputAccess;
    // Only main's successful publication receipt enables a local action. A
    // destination path, diagnostic record or earlier generated-file provenance
    // is descriptive data and can never substitute for this ephemeral token.
    return item.status === 'success' && item.outputDisposition?.published === true
      && receipt && Object.keys(receipt).length === 1 && typeof receipt.outputId === 'string'
      && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(receipt.outputId)
      ? receipt.outputId : null;
  }

  function remuxVerificationCoverage(item) {
    // The same method is projected when Prepare selects it and during
    // collection, so the claim alone never means the user has a saved copy.
    if (!isRemux() || item.remux?.status !== 'qualified' || item.status !== 'success'
        || item.outputDisposition?.kind !== 'published' || item.outputDisposition.published !== true
        || !['saved', 'saved-with-warning'].includes(item.outcome)) return '';
    const claim = item.verificationClaim, method = item.verificationMethod;
    if (claim?.version !== 1 || claim.method !== method) return '';
    // Match the finite known main descriptions, but render fixed UI text.
    // Never echo a free-form description or turn it into UI authority.
    const boundaries = t('Only the start and end of the video were decoded; the middle was not decoded.');
    if (method === 'packet-identity-v1' && claim.interiorVideoDecoded === false) {
      if (claim.completeAudioDecoded === true
          && claim.statement === 'Output packets identical to source; every header validated; start and end decoded.') {
        return [t('Copy verification: The retained compressed streams matched and every video header was checked.'), boundaries, t('Any retained audio was decoded and compared in full.')].join(' ');
      }
      if (claim.completeAudioDecoded === false && claim.statement ===
          'Every ordered AVC NAL and raw AAC frame preserved; source clocks kept exactly; every header validated; start and end decoded.') {
        return [t('Copy verification: Coded media and source timing were checked, including every video header.'), boundaries, t('No full audio decode was performed.')].join(' ');
      }
    }
    if (method === 'obs-mp4-exact-presentation-v1' && claim.interiorVideoDecoded === true && claim.completeAudioDecoded === true
        && claim.statement === 'Verify all copied packets, exact picture presentation and complete decoded audio. Verify selected seeks with the reconstructed MP4 decode clock.') {
      return t('Copy verification: Picture timing, complete audio and selected seek points matched. The MP4 uses a reconstructed decode clock.');
    }
    if (method === 'aac-sample-clock-v1' && claim.interiorVideoDecoded === true && claim.completeAudioDecoded === true
        && claim.statement === 'Verify every AAC unit, decoded sample and adjusted sample clock, plus all video frames and timestamps.') {
      return t('Copy verification: Every coded AAC unit, decoded audio sample and video frame matched. The audio and video timing was checked.');
    }
    if (method === 'complete-native-v1' && claim.interiorVideoDecoded === false && claim.completeAudioDecoded === true
        && claim.statement === 'Compare every compressed MP3 frame, exact sample clock and all decoded audio.') {
      return t('Copy verification: Every compressed MP3 frame, exact sample clock and complete decoded audio matched.');
    }
    if (method === 'complete-native-v1' && claim.interiorVideoDecoded === true && claim.completeAudioDecoded === true
        && claim.statement === 'Every retained video frame and audio sample decoded and compared completely.') {
      return t('Copy verification: Every retained video frame and audio sample were decoded and compared.');
    }
    return '';
  }

  function renderOutputAccess(entry) {
    const outputId = completedOutputId(entry.item);
    if (entry.outputAccessId !== outputId) {
      entry.outputAccessId = outputId;
      entry.outputRequest++;
      entry.outputPending = false;
      entry.outputResult = '';
      entry.outputFailed = false;
      entry.outputControls.replaceChildren();
      if (outputId) {
        for (const [action, label] of [['open', 'Open output'], ['reveal', 'Show in folder']]) {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'subtle'; button.textContent = label;
          button.dataset.testid = `completed-output-${action}`;
          button.setAttribute('aria-label', `${label}: ${entry.item.outputName || entry.item.name}`);
          button.addEventListener('click', () => { void dispatchOutputAction(entry, action); });
          entry.outputControls.append(button);
        }
      }
    }
    entry.outputControls.hidden = !outputId;
    entry.outputControls.setAttribute('aria-busy', String(entry.outputPending));
    for (const button of entry.outputControls.children) button.disabled = entry.outputPending;
    const warning = entry.item.status === 'success' ? entry.item.outputAccessWarning : '';
    entry.outputNotice.textContent = entry.outputResult || warning || '';
    entry.outputNotice.hidden = !entry.outputNotice.textContent;
    entry.outputNotice.className = `file-detail output-access-notice${entry.outputFailed || warning ? ' output-access-error' : ''}`;
  }

  async function dispatchOutputAction(entry, action) {
    const outputId = completedOutputId(entry.item);
    if (!outputId || entry.outputPending || itemRows.get(entry.item.id) !== entry) return;
    const lane = currentOperation();
    const request = ++entry.outputRequest;
    const current = () => {
      const rows = !aggregateSnapshot || lane === displayedOperation ? itemRows : operationViews.get(lane)?.itemRows;
      return rows?.get(entry.item.id) === entry && entry.outputRequest === request
        && completedOutputId(entry.item) === outputId;
    };
    entry.outputPending = true;
    entry.outputFailed = false;
    entry.outputResult = action === 'open' ? 'Requesting the default player…' : 'Requesting the output folder…';
    renderOutputAccess(entry);
    try {
      // Submit only the main-issued token and fixed action. In particular, do
      // not send the displayed output name, destination or any command text.
      const result = await api.openCompletedOutput({ outputId, action });
      if (!current()) return;
      if (result?.dispatched !== true) throw new Error(t('The system did not confirm the output action.'));
      entry.outputResult = action === 'open'
        ? 'Open request sent to your default player. Playback has not been verified.'
        : 'Show-in-folder request sent to your file manager.';
    } catch (error) {
      if (!current()) return;
      entry.outputFailed = true;
      entry.outputResult = `Could not ${action === 'open' ? 'open the output' : 'show the output folder'}: ${error?.message || error}`;
    } finally {
      if (current()) { entry.outputPending = false; renderOutputAccess(entry); }
    }
  }

  function createItemRow(item) {
    const row = document.createElement('tr');
    row.dataset.fileId = item.id;
    const useCell = document.createElement('td');
    useCell.className = 'selection-cell';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.testid = 'encode-file';
    checkbox.dataset.fileId = item.id;
    checkbox.addEventListener('change', () => {
      const current = itemRows.get(item.id)?.item;
      if (current) changeSelection(current, checkbox.checked);
    });
    useCell.append(checkbox);
    const fileCell = document.createElement('td');
    const details = document.createElement('details');
    details.className = 'file-details';
    details.dataset.testid = 'file-details';
    details.dataset.fileId = item.id;
    const name = document.createElement('summary');
    name.className = 'file-name';
    const body = document.createElement('div');
    body.className = 'file-detail-body';
    const operation = createOperationEditor(item);
    const remuxDetails = document.createElement('details'); remuxDetails.className = 'remux-preservation';
    remuxDetails.dataset.testid = 'remux-preservation';
    const remuxHeading = document.createElement('summary'); setLabel(remuxHeading, 'Stream preservation and omission decisions');
    const remuxBody = document.createElement('div'); remuxDetails.append(remuxHeading, remuxBody);
    const output = document.createElement('p');
    output.className = 'output-name';
    const measuredOutput = document.createElement('p');
    measuredOutput.className = 'file-detail result-file-size';
    const outputControls = document.createElement('div');
    outputControls.className = 'output-access-actions';
    const outputNotice = document.createElement('p');
    outputNotice.dataset.testid = 'completed-output-notice';
    outputNotice.setAttribute('role', 'status');
    outputNotice.setAttribute('aria-live', 'polite');
    const summary = document.createElement('p');
    summary.className = 'file-detail';
    summary.setAttribute('data-testid', 'source-media-summary');
    const reason = document.createElement('p');
    reason.className = 'item-reason';
    const refusal = technicalDetails();
    const sampling = document.createElement('p');
    sampling.className = 'file-detail';
    const samplingBlock = aggregateSnapshot ? document.createElement('details') : sampling;
    if (aggregateSnapshot) {
      const samplingHeading = document.createElement('summary');
      setLabel(samplingHeading, 'Color inspection limits');
      samplingBlock.className = 'sampling-note';
      samplingBlock.append(samplingHeading, sampling);
    }
    const timing = document.createElement('p');
    timing.className = 'file-detail';
    timing.dataset.testid = 'operation-timing';
    timing.hidden = true;
    const aacRangeDetail = document.createElement('div');
    aacRangeDetail.className = 'file-detail';
    aacRangeDetail.dataset.testid = 'aac-range-edges';
    aacRangeDetail.hidden = true;
    const chapterRangeDetail = document.createElement('div');
    chapterRangeDetail.className = 'file-detail';
    chapterRangeDetail.dataset.testid = 'chapter-range-info';
    chapterRangeDetail.hidden = true;
    const subtitleDetails = document.createElement('div');
    const subtitleLabel = document.createElement('p'), subtitleList = document.createElement('ul');
    subtitleDetails.className = 'file-detail';
    subtitleDetails.dataset.testid = 'subtitle-range-changes';
    subtitleDetails.hidden = true;
    subtitleDetails.append(subtitleLabel, subtitleList);
    const verificationCoverage = document.createElement('p');
    verificationCoverage.className = 'file-detail';
    verificationCoverage.dataset.testid = 'remux-verification-coverage';
    verificationCoverage.hidden = true;
    const metadata = document.createElement('p');
    metadata.className = 'file-detail';
    metadata.dataset.testid = 'metadata-notices';
    const origin = document.createElement('p');
    origin.className = 'origin-label';
    origin.dataset.testid = 'origin-label';
    const previous = document.createElement('p');
    previous.className = 'file-detail previous-generation';
    previous.dataset.testid = 'previous-generation';
    const previousDetails = document.createElement('details');
    previousDetails.className = 'encoding-details';
    previousDetails.dataset.testid = 'previous-generation-details';
    const previousHeading = document.createElement('summary');
    setLabel(previousHeading, 'Previous generation details');
    const previousInfo = document.createElement('p');
    previousInfo.className = 'hint';
    const previousArgs = document.createElement('pre');
    previousArgs.className = 'argument-list';
    previousArgs.tabIndex = 0;
    setLabel(previousArgs, 'Recorded previous encoder arguments', 'aria-label');
    previousDetails.append(previousHeading, previousInfo, previousArgs);
    const action = document.createElement('button');
    action.type = 'button';
    action.dataset.testid = 'treat-as-original';
    action.dataset.fileId = item.id;
    action.className = 'subtle';
    setLabel(action, 'Treat as original');
    setLabel(action, 'This ambiguous, unmarked legacy file is an original, not a previous output. Applies only to this unchanged file in the current prepared plan.', 'title');
    action.addEventListener('click', () => command(async lane => {
      const planId = snapshot.planId;
      const next = await api.treatAsOriginal({ planId, fileId: item.id });
      applySnapshot(next);
      const accepted = operationSnapshot(next, lane);
      if (accepted?.planId === planId && accepted.items.find(entry => entry.id === item.id)?.status === 'ready') {
        editOperationView(lane, view => view.selectedIds.add(item.id));
      }
      if (lane === currentOperation()) syncSelection();
    }));
    const reencodeBox = document.createElement('div');
    reencodeBox.className = 'reencode-actions';
    const reencodeChoiceLabel = document.createElement('label');
    const reencodeChoice = document.createElement('input');
    reencodeChoice.type = 'checkbox';
    reencodeChoice.dataset.testid = 'choose-reencode';
    reencodeChoice.dataset.fileId = item.id;
    const choiceText = document.createElement('span');
    choiceText.textContent = t('Choose for re-encoding');
    reencodeChoiceLabel.append(reencodeChoice, choiceText);
    reencodeChoice.addEventListener('change', () => {
      if (reencodeChoice.checked) reencodeChoices.add(item.id);
      else reencodeChoices.delete(item.id);
      syncSelection();
    });
    const reencode = document.createElement('button');
    reencode.type = 'button';
    reencode.className = 'subtle';
    reencode.dataset.testid = 'reencode-output';
    reencode.dataset.fileId = item.id;
    reencode.textContent = t('Re-encode this output');
    reencode.setAttribute('aria-describedby', 'reencode-warning');
    reencode.addEventListener('click', () => command(() => authorizeReencode([item.id])));
    reencodeBox.append(reencodeChoiceLabel, reencode);
    const commandDetails = document.createElement('details');
    commandDetails.className = 'encoding-details';
    commandDetails.dataset.testid = 'encoding-details';
    const commandHeading = document.createElement('summary');
    commandHeading.textContent = t('Resolved FFmpeg arguments');
    const commandNotice = document.createElement('p');
    commandNotice.className = 'hint';
    commandNotice.dataset.testid = 'command-notice';
    const commandExecutable = document.createElement('p');
    commandExecutable.className = 'hint';
    commandExecutable.dataset.testid = 'resolved-executable';
    const commandDestination = document.createElement('p');
    commandDestination.className = 'hint';
    const commandArgs = document.createElement('pre');
    commandArgs.className = 'argument-list';
    commandArgs.dataset.testid = 'resolved-args';
    commandArgs.tabIndex = 0;
    setLabel(commandArgs, 'Resolved FFmpeg arguments, one JSON string per argument', 'aria-label');
    const commandTechnical = technicalDetails();
    commandDetails.append(commandHeading, commandNotice, commandExecutable, commandDestination, commandArgs, commandTechnical.node);
    commandDetails.addEventListener('toggle', () => {
      const entry = itemRows.get(item.id);
      if (entry) loadEncodingDetails(entry);
    });
    body.append(output, measuredOutput, outputControls, outputNotice, summary, reason, refusal.node, timing, aacRangeDetail, chapterRangeDetail, subtitleDetails, verificationCoverage, metadata, samplingBlock, operation.operationEditor, remuxDetails, previousDetails, action, commandDetails);
    // The regular Encode list opens the editor in a dialog. Keep each
    // editor and its draft alive off the document until the user opens it.
    // Windows then only has to expose the file rows and the active editor.
    const dialogOnly = automaticEncode() || studioEnabled() && isRemux();
    details.append(name);
    if (!dialogOnly) details.append(body);
    // Classification and its deliberate action stay visible in compact rows.
    // Heavy provenance/argument details expand only when requested.
    const inspect = document.createElement('button'); inspect.type = 'button'; inspect.className = 'subtle inspect-file';
    inspect.dataset.testid = 'inspect-file'; inspect.textContent = t('Inspect');
    for (const opener of [inspect, name]) {
      opener.setAttribute('aria-haspopup', 'dialog');
      opener.setAttribute('aria-controls', 'file-details-dialog');
      opener.addEventListener('click', event => {
        event.preventDefault();
        if (opener === name && studioReview()) {
          focusFile(item.id);
          if (compactEncode() || compactRemux()) chooseCompactPane('options');
        } else focusFile(item.id, true, opener);
      });
    }
    const caption = document.createElement('span'); caption.className = 'studio-caption';
    name.addEventListener('keydown', event => moveFileCursor(event, item.id));
    caption.addEventListener('click', () => name.click());
    fileCell.append(details, caption, origin, previous, reencodeBox, inspect);
    const statusCell = document.createElement('td');
    statusCell.className = 'status-cell';
    const status = document.createElement('span');
    const untested = document.createElement('span');
    untested.className = 'untested-mark';
    untested.dataset.testid = 'result-untested';
    untested.textContent = '⚠';
    setLabel(untested, untestedHardwareNotice, 'title');
    setLabel(untested, untestedHardwareNotice, 'aria-label');
    untested.setAttribute('role', 'img');
    statusCell.append(status, untested);
    const dimensions = document.createElement('td'), length = document.createElement('td'), size = document.createElement('td');
    dimensions.className = 'library-geometry'; length.className = 'library-duration'; size.className = 'library-size';
    const savedSize = document.createElement('td'), delta = document.createElement('td'), wall = document.createElement('td');
    savedSize.className = 'library-result';
    delta.className = 'result-info library-change';
    wall.className = 'result-info library-time';
    row.append(useCell, fileCell, dimensions, length, size, savedSize, delta, wall, statusCell);
    return { row, delta, wall, checkbox, details, body, dialogOnly, caption, inspect, name, dimensions, length, size, savedSize, output, measuredOutput, summary, reason, refusal, timing, aacRangeDetail, chapterRangeDetail, subtitleDetails, subtitleLabel, subtitleList,
      verificationCoverage, metadata, sampling, samplingBlock, action, status, untested, item, key: '', origin, previous, ...operation,
      outputControls, outputNotice, outputAccessId: undefined, outputRequest: 0, outputPending: false, outputResult: '', outputFailed: false,
      previousDetails, previousInfo, previousArgs, reencodeBox, reencodeChoice, reencode, remuxDetails, remuxBody, remuxKey: null, remuxButtons: [],
      commandDetails, commandHeading, commandNotice, commandExecutable, commandDestination, commandArgs, commandTechnical, commandKey: null };
  }

  function renderItems() {
    const items = snapshot.items || [];
    draftFiles = new Map((snapshot.operationDraft?.files || []).map(file => [file.fileId, file]));
    renderBatchOperations();
    const tbody = byId('batch-items');
    const ids = new Set(items.map(item => item.id));
    for (const [id, entry] of itemRows) {
      if (!ids.has(id)) { entry.row.remove(); itemRows.delete(id); }
    }
    // During folder inspection all file editors are locked. The complete
    // item and draft determine each row. A different phase, locale, draft or
    // verdict must refresh it. Selection, filters and focus stay independent.
    const intake = checkingFiles() && !snapshot.preparation?.updatingSettings
      ? [snapshot.planId, snapshot.phase, snapshot.operationDraft?.id, snapshot.operationDraft?.revision, locale?.current()] : null;
    // Keep each row and native details element alive as statuses change. That
    // preserves focus, expansion and scroll without virtualizing this file scale.
    let index = 0;
    for (const item of items) {
      let entry = itemRows.get(item.id);
      // A pending source has no controls or decisions to display. Build its
      // editor on the first verdict instead of constructing hundreds of
      // hidden forms on the first frame. Existing editors never lose state.
      if (!entry && intake && items.length >= 32 && item.status === 'pending') continue;
      if (!entry) { entry = createItemRow(item); itemRows.set(item.id, entry); }
      entry.item = item;
      // Populate the Windows list as decisions arrive. Broadcasting hundreds
      // of disabled placeholders at once can stall the Windows accessibility
      // bridge before inspection has resolved even the first few files.
      const hidden = Boolean(intake && item.status === 'pending') || !matchesFilter(item);
      if (entry.row.hidden !== hidden) entry.row.hidden = hidden;
      if (tbody.children[index] !== entry.row) tbody.insertBefore(entry.row, tbody.children[index] || null);
      index++;
      const intakeKey = intake && JSON.stringify([intake, item, draftFiles.get(item.id)]);
      if (intakeKey && entry.intakeKey === intakeKey) continue;
      entry.intakeKey = intakeKey;
      entry.untested.hidden = item.hardwareTier !== 'untested';
      renderFileOperation(entry);
      renderRemuxDecisions(entry);
      renderOutputAccess(entry);
      const sizes = measuredFileSizes(item);
      if (surface && terminalPhases.has(snapshot.phase)) {
        const change = sizes && isComparableFullFile(item) ? sizes.output - sizes.original : null;
        entry.delta.textContent = change === null ? sizes ? t('Trimmed') : '—'
          : isolate((change > 0 ? '+' : change < 0 ? '−' : '') + resultBytes(Math.abs(change)));
        entry.delta.dataset.direction = change === null || !change ? '' : change < 0 ? 'saved' : 'grew';
        entry.wall.textContent = fileWallTime(item) || '—';
      }
      entry.measuredOutput.hidden = !sizes;
      entry.savedSize.textContent = sizes ? resultBytes(sizes.output) : '—';
      if (sizes) {
        entry.measuredOutput.textContent = isComparableFullFile(item)
          ? t('{original} original → {output} verified output · {change}', {
            original: isolate(resultBytes(sizes.original)), output: isolate(resultBytes(sizes.output)),
            change: measuredChange(sizes.original, sizes.output).label,
          }) : t('{output} verified output', { output: isolate(resultBytes(sizes.output)) });
      }
      const jobStage = snapshot.progress?.fileId === item.id ? snapshot.progress.stage : null;
      const verificationCoverage = remuxVerificationCoverage(item);
      const tryMatroska = item.reasonCode === mp4AudioClockRefusal && canTryMatroska();
      const key = JSON.stringify([locale?.current(), currentOperation(), studioReview(), item.status === 'unsupported' && snapshot.editComparison?.improved.includes(item.id), snapshot.settings?.recipeId, item.name, item.outputName, item.status, item.reason, item.reasonCode, item.nativeReasons, item.remux?.audioShift, item.remux?.omissionDecisionIds, item.summary, item.origin, item.reencodeAuthorized, item.outcome, item.result, item.outputDisposition, item.timing, verificationCoverage, jobStage, tryMatroska]);
      if (key !== entry.key) {
        entry.key = key;
        entry.checkbox.setAttribute('aria-label', t('{operation} {name}', { operation: operationName(), name: isolate(item.name) }));
        entry.name.dir = 'auto';
        entry.name.textContent = surface && studioReview() ? surface.leaf(item.name) : item.name;
        if (entry.name.textContent !== item.name) entry.name.setAttribute('aria-label', item.name);
        else entry.name.removeAttribute('aria-label');
        entry.inspect.title = t('Inspect {name} without changing selection', { name: isolate(item.name) });
        const meta = item.summary;
        entry.dimensions.textContent = outputDimensions(meta) || '—';
        entry.length.textContent = duration(meta?.durationSeconds);
        entry.size.textContent = finite(meta?.sizeBytes) && meta.sizeBytes > 0 ? resultBytes(meta.sizeBytes) : '—';
        entry.name.title = item.name;
        entry.inspect.setAttribute('aria-label', t('Inspect {name} without changing selection', { name: isolate(item.name) }));
        entry.output.textContent = t('Output: {name}', { name: item.outputName ? isolate(item.outputName) : t('No output destination') });
        entry.summary.textContent = sourceMediaSummary(item.summary);
        entry.summary.hidden = !entry.summary.textContent;
        entry.reason.textContent = refusalText(item.reason, item.reasonCode, item.status);
        entry.reason.hidden = !entry.reason.textContent;
        entry.refusal.show([item.reasonCode, item.reason, item.origin?.reason, item.origin?.descriptionNotice, verificationCoverage ? item.verificationClaim?.statement : '', ...(Array.isArray(item.nativeReasons) ? item.nativeReasons.flatMap(reason => [reason?.code, reason?.message, reason?.reason]) : [])]);
        entry.timing.textContent = item.status === 'success' ? timingText(item.timing) : '';
        entry.timing.hidden = !entry.timing.textContent;
        entry.verificationCoverage.textContent = verificationCoverage;
        entry.verificationCoverage.hidden = !verificationCoverage;
        // Main's inspection describes container representation changes. Render
        // plain text only; media metadata never becomes HTML or IPC authority.
        entry.metadata.textContent = [...(item.summary?.metadataNotices || []), ...(item.hdr?.notice ? [item.hdr.notice] : [])].join(' ');
        entry.metadata.hidden = !entry.metadata.textContent;
        const samplingLimit = item.summary?.samplingLimit ? t(item.summary.samplingLimit) : '';
        entry.sampling.textContent = !aggregateSnapshot && samplingLimit
          ? t('Color inspection limits: {description}', { description: samplingLimit }) : samplingLimit;
        entry.samplingBlock.hidden = !samplingLimit;
        entry.action.hidden = item.status !== 'ambiguous';
        entry.origin.textContent = originLabel(item);
        entry.origin.dataset.original = String(entry.origin.textContent === t('Original'));
        entry.origin.className = `origin-label${isGenerated(item) ? ' origin-generated' : item.status === 'ambiguous' ? ' origin-legacy' : ''}`;
        entry.origin.title = [ownedText(item.origin?.reason), ownedText(item.origin?.descriptionNotice)].filter(Boolean).join(' ');
        entry.previous.textContent = generationSummary(item);
        entry.previous.hidden = !entry.previous.textContent;
        const previous = item.origin?.previousGeneration;
        entry.previousDetails.hidden = !previous;
        entry.previousInfo.textContent = previous
          ? `${generationSummary(item)} · FFmpeg Encoder ${previous.appVersion}${previous.runtimeVersion ? ` · ${previous.runtimeVersion}` : ''} · ${batchResultDate(previous.createdAt)}. ${previous.version === 4
            ? t('Recorded copied and omitted streams only. A remux copies coded media, so no encoder settings were recorded.')
            : previous.version === 2
            ? t('Planned pipeline {pipeline}. Recorded requested encoder settings only; no current device or effective-mode proof, source transform or complete previous invocation.', { pipeline: isolate(previous.pipelineId) })
            : t('Recorded encoder arguments are descriptive provenance, not a complete previous invocation.')}` : '';
        entry.previousArgs.dir = 'ltr';
        entry.previousArgs.textContent = previous && previous.version !== 4 ? formatArguments(previous.encoderArgs) : '';
        entry.previousArgs.hidden = !entry.previousArgs.textContent;
        entry.reencodeBox.hidden = !canAuthorize(item);
        entry.reencodeChoice.setAttribute('aria-label', t(isRemux() ? 'Choose {file} for Remux source authorization' : 'Choose {file} for re-encoding authorization', { file: isolate(item.name) }));
        entry.reencodeChoice.parentElement.querySelector('span').textContent = isRemux() ? t('Choose as a Remux source') : t('Choose for re-encoding');
        entry.reencode.textContent = isRemux() ? t('Use this generated output as a Remux source') : t('Re-encode this output');
        entry.commandDetails.hidden = !['ready', 'conflict', 'pending', 'running', 'validating', 'success', 'failed', 'cancelled', 'unprocessed'].includes(item.status);
        if (entry.commandDetails.open && !entry.commandDetails.hidden) loadEncodingDetails(entry);
        const knownStatus = Object.hasOwn(statusLabels, item.status) ? item.status : 'pending';
        const savedWarning = item.outcome === 'saved-with-warning' || item.result?.outcome === 'saved-with-warning';
        const outcome = item.result?.outcome || item.outputDisposition?.kind;
        const retained = Object.hasOwn(recoveryLabels, outcome);
        if (terminalPhases.has(snapshot.phase) && item.result && item.status !== 'success') {
          const advice = recoveryAdvice(item.result);
          if (advice) entry.reason.textContent = advice;
        }
        entry.status.className = `status status-${savedWarning || retained ? 'conflict' : knownStatus}`;
        const needsChoice = studioEnabled() && item.status === 'unsupported' &&
          (snapshot.editComparison?.improved.includes(item.id) ||
          ['CHAPTER_TRIM_AUDIO', 'ENCODE_PRESERVATION_SETTINGS', 'ENCODE_PRESERVATION_DECISION_REQUIRED'].includes(item.reasonCode));
        entry.status.textContent = t(needsChoice ? 'Needs attention' : savedWarning ? 'Saved with warning' : retained ? recoveryLabels[outcome]
          : knownStatus === 'validating' ? jobStageLabels[jobStage] || statusLabels.validating : knownStatus === 'running' && isRemux() ? 'Remuxing' : statusLabels[knownStatus]);
        entry.status.title = entry.reason.textContent || entry.status.textContent;
        if (surface) {
          entry.caption.dataset.state = item.status;
          const prior = previousOutput(item)
            ? t(isGenerated(item) ? 'Previously encoded' : 'Possible previous output') : '';
          entry.caption.textContent = item.status === 'ready'
            ? [entry.length.textContent, meta?.height ? meta.height + 'p' : '', entry.size.textContent, prior].filter(Boolean).join('  ·  ')
            : entry.reason.textContent || entry.status.textContent;
          if (terminalPhases.has(snapshot.phase) && snapshot.items.length === 1 && recoveryAdvice(item.result)) {
            entry.caption.textContent = '';
          }
          if (terminalPhases.has(snapshot.phase) && item.status === 'success' && item.outputDisposition?.published) {
            entry.name.removeAttribute('aria-label');
            entry.name.textContent = item.outputName || item.name;
            entry.name.title = entry.name.textContent;
            entry.caption.textContent = savedWarning ? (item.result && savedFileNotes(item.result)) || entry.reason.textContent || t('Saved with warning') : '';
          } else if (isRemux() && item.status === 'unsupported' && terminalPhases.has(snapshot.phase)) {
            entry.caption.textContent = remuxPresentation(entry).reason;
          }
          if (studioReview() && isRemux()) entry.caption.textContent = remuxPresentation(entry).caption;
          entry.caption.title = entry.caption.textContent;
          if (studioReview()) {
            entry.name.removeAttribute('aria-haspopup');
            entry.name.setAttribute('aria-controls', isRemux() ? 'remux-info' : 'studio-source');
          } else {
            entry.name.setAttribute('aria-haspopup', 'dialog');
            entry.name.setAttribute('aria-controls', 'file-details-dialog');
          }
        }
      }
    }
    const counts = { all: items.length, ready: items.filter(item => item.status === 'ready').length, attention: items.filter(item => attentionStatuses.has(item.status)).length,
      skipped: items.filter(item => item.status === 'skipped').length, generated: items.filter(previousOutput).length };
    const filterLabels = { all: 'All', ready: 'Ready', attention: 'Needs attention', skipped: 'Skipped', generated: automaticEncode() ? 'Previous outputs' : 'Generated outputs' };
    for (const option of byId('batch-filter').options) option.textContent = t('{label} ({count})', { label: t(filterLabels[option.value]), count: counts[option.value] });
    visible('library-filters', Boolean(aggregateSnapshot));
    if (aggregateSnapshot) {
      for (const [key, label] of Object.entries(filterLabels)) {
        const filter = byId('library-filter-' + key);
        filter.textContent = t('{label} ({count})', { label: t(label), count: counts[key] });
        filter.setAttribute('aria-pressed', String(key === batchFilter));
        filter.hidden = key !== 'all' && key !== 'ready' && !counts[key] && batchFilter !== key;
      }
    }
    byId('batch-filter').value = batchFilter;
    put('filter-count', t('{current} of {total} files', { current: counts[batchFilter], total: items.length }));
    visible('preview-list', !previewCollapsed);
    byId('preview-collapse').setAttribute('aria-expanded', String(!previewCollapsed));
    put('preview-collapse', previewCollapsed ? t('Expand file list') : t('Collapse file list'));
    visible('filter-empty', !counts[batchFilter] || Boolean(studioReview() && searches.get(currentOperation())
      && !items.some(matchesFilter)));
    visible('attention-warning', counts.attention > 0);
    const problems = [...attentionStatuses].map(status => {
      const count = items.filter(item => item.status === status).length;
      const label = t(statusLabels[status]);
      return count ? t('{count} {status}', {
        count, status: (locale?.current() ?? 'en') === 'en' ? label.toLowerCase() : label,
      }) : '';
    }).filter(Boolean);
    const attention = aggregateSnapshot
      ? [t('Needs attention'), ...problems, t('Choose a filename for details and available fixes.')].join(' · ')
      : t('Needs attention: {files}. Expand a filename for its reason and available actions.', { files: problems.join(' · ') });
    putStatusChange('attention-warning', problems.length ? attention : '');
    visible('empty-message', !items.length && !checkingFiles());
    visible('reencode-toolbar', !confirmPriorAtStart() && counts.generated > 0 && snapshot.phase === 'ready' && !dirty);
    const permission = t('Select all eligible includes compatible generated outputs in this batch.');
    const warning = isRemux() ? t('Remux copies qualified streams without a new lossy encoding generation.')
      : t('Re-encoding an already compressed video can introduce additional quality loss.');
    put('previous-output-scope', [permission, warning].join(' '));
    put('reencode-warning', aggregateSnapshot
      ? isRemux() ? permission : t('Select all eligible includes earlier outputs. Re-encoding may reduce quality.')
      : [permission, warning].join(' '));
    put('generated-source-permission', isRemux()
      ? t('Filtering does not authorize files. Remux source permission applies only to unchanged files in this preparation.')
      : t('Filtering does not authorize files. Re-encoding permission applies only to unchanged files in this preparation.'));
    put('reencode-selected', isRemux() ? t('Use chosen outputs as Remux sources') : t('Re-encode chosen outputs'));
    syncSelection();
  }

  function resultCounts() {
    const counts = snapshot.counts || {};
    // Older snapshot consumers use an aggregate failed count. The workbench
    // separates preparation refusals from jobs that actually failed.
    const blocked = (snapshot.items || []).filter(item => item.status === 'unsupported' || item.status === 'provenance-issue').length;
    return { ...counts, blocked, failed: Math.max(0, (counts.failed || 0) - blocked) };
  }

  function completedHeading(counts) {
    if (counts?.failed > 0) return counts.success > 0 ? t('Some files failed') : t('No files verified and saved');
    if (counts?.skipped && !counts.success) return t('All selected files skipped');
    return t('Batch complete');
  }

  function renderJobAnnouncement(error, reviewActivity, counts) {
    // One persistent live region receives only authoritative semantic changes.
    // Neither visual progress nor the visibility of the Jobs/Cancel panels
    // decides what is announced. Display-only telemetry continues unchanged.
    const { phase, batchId, planId, preparation, progress } = snapshot;
    const items = snapshot.items || [];
    let keyPhase = phase, label = '', item = null, detail = '';
    if (cancelPending || phase === 'cancelling') {
      keyPhase = 'cancelling';
      label = t('Cancelling. Waiting for the operation and cleanup to settle.');
    } else if (terminalPhases.has(phase) && counts) {
      const unconfirmed = cancelSettlementFailure && cancelSettlementFailure.batchId === batchId;
      // The existing assertive error owns the failure explanation. Never
      // announce a successful settlement from a snapshot kept after failed IPC.
      if (!unconfirmed && !(phase === 'failed' && error)) {
        label = phase === 'completed' && counts.failed > 0 ? completedHeading(counts) + '.'
          : t({ completed: 'Batch finished.', failed: 'Batch stopped.', cancelled: 'Operation cancelled.' }[phase]);
        detail = Object.entries(resultLabels).filter(([key]) => counts?.[key] > 0)
          .map(([key, result]) => t(`{n} ${result}`, { n: counts[key] })).join(', ');
      }
    } else if (phase === 'running') {
      const reported = items.find(entry => entry.id === progress?.fileId);
      const working = entry => entry && ['running', 'validating'].includes(entry.status);
      const operation = isRemux() ? 'Remuxing' : 'Encoding';
      item = working(reported) ? reported : items.find(working);
      if (item) {
        const stage = item === reported ? progress?.stage : null;
        label = stage === 'encoding' && isRemux() ? operation
          : Object.hasOwn(jobStageLabels, stage) ? jobStageLabels[stage]
            : item.status === 'validating' ? statusLabels.validating : operation;
      } else if (reported && ['success', 'failed', 'skipped', 'cancelled', 'unprocessed'].includes(reported.status)) {
        item = reported;
        const disposition = item.outputDisposition;
        label = disposition?.published === true ? item.outcome === 'saved-with-warning' ? t('Saved with warning') : t('Saved')
          : disposition?.kind === 'publication-uncertain' ? t('Publication could not be confirmed')
            : disposition?.kind === 'retained-completed' ? t('Completed stage retained; not saved')
              : statusLabels[item.status];
      } else label = t('{operation} is running', { operation: operationName() });
    } else if (phase === 'preparing') {
      if (!preparation?.updatingSettings) item = items.find(entry => entry.id === preparation?.fileId);
      label = t(preparation?.updatingSettings ? 'Applying settings…' : 'Inspecting files');
    } else if (phase === 'checking') label = t('Checking the bundled encoders on this computer.');
    else if (phase === 'native-checking') label = t('Checking the selected native backend. Cancellation remains available in Current Jobs.');
    else if (snapshot.revision < 0) label = t('Checking available encoders…');
    else label = reviewActivity;
    const position = filePosition(snapshot, item);
    if (position) label = t(label) + '. ' + t('File {index} of {total}', position) + ': ' + isolate(item.name);
    const text = [t(label), detail].filter(Boolean).join(' ');
    // Some settled snapshots clear batch/plan identities while the Cancel
    // reply is still pending; that is still the one waiting announcement.
    const scope = keyPhase === 'cancelling' ? null : [batchId, planId];
    const key = JSON.stringify([scope, keyPhase, item?.id, text]);
    if (key === lastJobAnnouncement) return;
    lastJobAnnouncement = key;
    if (text || byId('current-job-announcement').textContent) put('current-job-announcement', text);
  }

  const sizeUnits = ['B', 'KB', 'MB', 'GB', 'TB'];
  const hasSize = value => Number.isSafeInteger(value) && value > 0;
  function resultBytes(value) {
    if (!Number.isSafeInteger(value) || value < 0) return '—';
    let level = 0;
    while (level < sizeUnits.length - 1 && value >= 1000 ** (level + 1)) level++;
    let amount = Number((value / 1000 ** level).toFixed(level ? 2 : 0));
    if (amount >= 1000 && level < sizeUnits.length - 1) {
      level++;
      amount = Number((value / 1000 ** level).toFixed(2));
    }
    return `${measuredNumber(amount)} ${sizeUnits[level]}`;
  }

  function isComparableFullFile(item) {
    return isRemux() || draftFiles.get(item.id)?.request?.range === null;
  }

  function measuredChange(original, output) {
    const delta = original - output, percent = Math.abs(delta) / original * 100;
    const percentage = percent > 0 && percent < 0.05 ? `<${measuredNumber(0.1)}%` : `${measuredNumber(Number(percent.toFixed(1)))}%`;
    return delta === 0 ? { kind: 'same', label: t('Same size · 0 B (0%)') }
      : delta > 0 ? { kind: 'saved', label: t('{size} saved · {percent} smaller', { size: isolate(resultBytes(delta)), percent: isolate(percentage) }) }
        : { kind: 'grew', label: t('{size} larger · {percent} growth', { size: isolate(resultBytes(-delta)), percent: isolate(percentage) }) };
  }

  function fileWallTime(file) {
    return Number.isSafeInteger(file.elapsedMs) && file.elapsedMs >= 0
      ? file.elapsedMs < 1000 ? t('<1 s') : duration(file.elapsedMs / 1000) : '';
  }

  function renderSettledSizes(terminal) {
    visible('result-scope', false);
    if (!terminal) {
      visible('result-size-summary', false);
      visible('result-size-basis', false);
      return;
    }
    const { count, original, output, available } = liveTotals(snapshot.items || [], isComparableFullFile);
    visible('result-size-summary', available);
    visible('result-size-basis', available);
    if (surface && count !== snapshot.items.length && count !== (snapshot.items || []).filter(item => item.status === 'success').length) {
      visible('result-scope', true);
      put('result-scope', t('{n} comparable full files. Trimmed, skipped, failed, cancelled and unmeasured files are excluded from size totals.', { n: count }));
    }
    if (!available) return;
    put('result-original-size', resultBytes(original));
    put('result-output-size', resultBytes(output));
    const change = measuredChange(original, output);
    put('result-size-change', change.label);
    byId('result-size-change').dataset.sizeDirection = change.kind;
    put('result-size-basis', count === 1
      ? t('1 comparable full file. Skipped, failed, trimmed, and unmeasured results are excluded.')
      : t('{count} comparable full files. Skipped, failed, trimmed, and unmeasured results are excluded.', { count }));
  }

  const operationCards = new Map();

  function laneBusy(lane) {
    return Boolean(aggregateSnapshot?.activeOperations?.includes(lane));
  }

  function liveMeasurements(view, lane, progress, processing = false) {
    const { active, estimating, estimate, remaining, durationUnknown } = measurements(view, lane, progress, processing);
    const speed = active && finite(progress.speed) && progress.speed > 0
      ? `${measuredNumber(progress.speed.toFixed(2))}×` : active ? t('Calculating…') : '—';
    return {
      speed,
      estimate: !active ? '—' : lane === 'remux' ? t('Unavailable')
        : estimate !== null ? '≈' + resultBytes(estimate) : estimating ? t(durationUnknown ? 'Unavailable' : 'Calculating…') : '—',
      elapsed: duration(view.elapsedSeconds),
      eta: active && finite(remaining) && remaining >= 0
        ? remaining > 0 && remaining < 1 ? t('<1 s') : duration(remaining) : active ? t(durationUnknown ? 'Unavailable' : 'Calculating…') : '—',
      mediaTime: active ? duration(progress.seconds) : '—',
      size: active ? resultBytes(progress.bytes) : '—',
      fps: active && finite(progress.fps) ? measuredNumber(progress.fps.toFixed(1)) : '—',
    };
  }

  function laneMetricText(lane) {
    const view = aggregateSnapshot.workspaces[lane];
    if (view.phase === 'preparing' && view.preparation?.updatingSettings) return t('Applying settings…');
    if (view.phase !== 'running') return t(phaseLabels[view.phase] || 'Current operation');
    const { progress, processing } = progressView(view, operationViews.get(lane)?.cancelPending);
    const { speed, elapsed } = liveMeasurements(view, lane, progress, processing);
    return [t('Speed {value}', { value: isolate(speed) }), t('Batch elapsed {value}', { value: elapsed })].join(' · ');
  }

  function renderOtherOperations() {
    const peer = laneKeys.find(lane => lane !== displayedOperation && laneBusy(lane));
    const overview = aggregateSnapshot && activeWorkspace === 'jobs';
    visible('peer-operation-bar', Boolean(peer && !overview));
    const waiting = activeWorkspace === 'encode' && waitingForRemuxCheck();
    visible('peer-check-note', waiting);
    if (waiting) putStatusChange('peer-check-note', t('You can save Encode settings now. Batch edits and Start wait until Remux finishes checking files.'));
    if (peer) {
      const view = aggregateSnapshot.workspaces[peer];
      const file = progressView(view).item?.name || '';
      put('peer-operation-name', [laneName(peer), file ? isolate(file) : ''].filter(Boolean).join(' · '));
      put('peer-operation-metrics', laneMetricText(peer));
      put('view-peer-operation', t('View {operation}', { operation: laneName(peer) }));
      put('cancel-peer-operation', t('Cancel {operation}', { operation: laneName(peer) }));
      byId('cancel-peer-operation').disabled = !view.batchId || view.phase === 'cancelling' || Boolean(operationViews.get(peer)?.cancelPending);
    }
    visible('operation-overview', Boolean(aggregateSnapshot));
    if (!aggregateSnapshot) return;
    for (const lane of laneKeys) {
      let card = operationCards.get(lane);
      if (!card) {
        const node = document.createElement('section');
        node.className = 'operation-card';
        const title = document.createElement('h3'), status = document.createElement('p');
        status.className = 'hint';
        const facts = document.createElement('dl'), progress = document.createElement('progress');
        facts.className = 'operation-card-metrics';
        progress.max = 100;
        const labels = { speed: 'Speed', estimate: 'Expected final size', elapsed: 'Batch elapsed',
          eta: 'Est. time left', mediaTime: 'Media time', size: 'Size so far', fps: 'FPS' };
        const metrics = new Map();
        for (const [key, label] of Object.entries(labels)) {
          const fact = document.createElement('div'), term = document.createElement('dt'), value = document.createElement('dd');
          fact.append(term, value);
          facts.append(fact);
          metrics.set(key, { term, value, label });
        }
        const actions = document.createElement('div');
        actions.className = 'action-row';
        const open = document.createElement('button'), cancel = document.createElement('button');
        open.type = cancel.type = 'button';
        open.className = 'subtle'; cancel.className = 'danger';
        open.addEventListener('click', () => activateWorkspace(lane, true));
        cancel.addEventListener('click', () => cancelFromWorkbench(lane));
        actions.append(open, cancel); node.append(title, status, facts, progress, actions);
        byId('operation-overview-list').append(node);
        card = { title, status, open, cancel, facts, metrics, progress }; operationCards.set(lane, card);
      }
      const view = aggregateSnapshot.workspaces[lane];
      const active = laneBusy(lane);
      const stopping = lane === displayedOperation ? cancelPending : Boolean(operationViews.get(lane)?.cancelPending);
      const projected = progressView(view, stopping);
      const { progress, moving, item: focused, position, percent } = projected;
      const measuredPercent = moving && percent !== null;
      const stage = stopping ? 'Cancelling' : stageLabel(view, lane, projected);
      card.title.dir = 'auto';
      card.title.textContent = active && focused ? focused.name : laneName(lane);
      card.status.textContent = [
        active && focused ? laneName(lane) : '', t(stage || 'Current operation'),
        measuredPercent ? measuredNumber(percent.toFixed(1)) + '%' : '',
        position ? t('File {index} of {total}', position) : '',
      ].filter(Boolean).join(' · ');
      if (studioEnabled() && !active && view.phase === 'idle') {
        card.status.textContent = t(lane === 'encode' ? 'Compress, trim or downscale a video.' : 'Change containers without re-encoding.');
      } else if (studioEnabled() && terminalPhases.has(view.phase) && view.counts) {
        const confirmed = view.items.filter(item => item.status === 'success' && item.outputDisposition?.published === true).length;
        const failures = view.items.filter(item => item.status === 'failed').length;
        card.status.textContent = [
          t('{n} saved', { n: confirmed }), failures ? t('{n} failed', { n: failures }) : '',
          view.phase === 'cancelled' ? t('Cancelled') : '', finite(view.elapsedSeconds) ? duration(view.elapsedSeconds) : '',
        ].filter(Boolean).join(' · ');
      }
      card.facts.hidden = view.phase !== 'running';
      card.progress.hidden = !active;
      card.progress.setAttribute('aria-label', card.status.textContent);
      if (measuredPercent) card.progress.value = percent;
      else card.progress.removeAttribute('value');
      const values = liveMeasurements(view, lane, progress, !moving);
      for (const [key, metric] of card.metrics) {
        metric.term.textContent = t(metric.label);
        metric.value.textContent = values[key];
      }
      card.open.textContent = t('View {operation}', { operation: laneName(lane) });
      card.cancel.textContent = t('Cancel {operation}', { operation: laneName(lane) });
      card.cancel.hidden = !laneBusy(lane);
      card.cancel.disabled = !view.batchId || view.phase === 'cancelling' || stopping;
    }
  }

  // Only measured source facts belong in the monitor. The output size in
  // pixels comes from this file's frozen plan, including individual overrides.
  let monitorGeometry = null;
  function renderMonitorFile(item, preparing) {
    const show = aggregateSnapshot && (studioEnabled() ? activeWorkspace === currentOperation() : activeWorkspace === 'encode' && !isRemux())
      && !preparing && ['running', 'cancelling'].includes(snapshot.phase);
    const summary = show && item?.summary;
    const source = summary && surface ? surface.facts(summary).filter(Boolean).join('\n') : summary && typeof summary === 'object' ? [
      typeof summary.codec === 'string' && /^[a-z0-9_.-]{1,28}$/i.test(summary.codec) && summary.codec !== 'unknown'
        ? isolate(summary.codec.toUpperCase()) : '',
      mediaSummary(summary),
      hasSize(summary.sizeBytes) ? isolate(resultBytes(summary.sizeBytes)) : '',
    ].filter(Boolean).join(' · ') : '';
    visible('monitor-source', Boolean(source));
    putStatusChange('monitor-source', source && !surface ? t('Source {metadata}', { metadata: source }) : source);
    const key = show && !isRemux() && snapshot.planId && item?.id && typeof api.getEncodingDetails === 'function'
      ? [snapshot.planId, snapshot.batchId, item.id].join('/') : null;
    if (key && monitorGeometry?.key === key) return;
    visible('monitor-dimensions', false);
    putStatusChange('monitor-dimensions', '');
    monitorGeometry = null;
    if (!key) return;
    const request = { planId: snapshot.planId, fileId: item.id };
    const observation = { key };
    monitorGeometry = observation;
    void api.getEncodingDetails(request).then(details => {
      if (monitorGeometry !== observation) return;
      const dimensions = outputDimensions(details?.operation?.expectedOutput?.geometry?.output);
      if (dimensions) {
        putStatusChange('monitor-dimensions', t('Output {output}', { output: dimensions }));
        visible('monitor-dimensions', true);
      }
    }, () => { /* A stale or absent plan never supplies a guessed output size. */ });
  }

  function monitorMedia(request, file, queued) {
    const cut = request?.range;
    const range = cut ? t('{start} → {end} seconds', {
      start: secondsText(cut.startUs) || t('beginning'), end: secondsText(cut.endUs) || t('end'),
    }) : '';
    if (queued) return range || [t('Full video'), duration(file.summary?.durationSeconds)].filter(Boolean).join(' · ');
    if (isRemux()) return '';
    const audio = file?.summary?.streamCounts?.audio && operationAudioLabels[request?.audioPolicy];
    return [audio ? t(audio) : '', range, file?.outputName?.split('.').pop()?.toUpperCase()].filter(Boolean).join(' · ');
  }

  // Only the decoded presentation pass reports actual frame counts. Other
  // checks use bytes or process steps and have no reliable overall fraction.
  function checkedRemuxFrames(progress) {
    if (!surface || !isRemux() || snapshot.phase !== 'running' ||
        progress.stage !== 'evidence-collection' || progress.verificationStage !== 'obs-mp4-paged-presentation') return '';
    const { completed, total } = progress;
    if (!Number.isSafeInteger(completed) || !Number.isSafeInteger(total) || completed <= 0 || completed > total) return '';
    const language = locale?.current?.();
    return t('{count} of {total} frames checked', { count: completed.toLocaleString(language), total: total.toLocaleString(language) });
  }

  function updateLiveSurface(item, position, progress, preparing, processing, activeStage, checkedFrames) {
    const live = activeWorkspace === currentOperation() && !preparing && ['running', 'cancelling'].includes(snapshot.phase);
    const next = [];
    if (live && position && !cancelPending && snapshot.phase === 'running') {
      for (const id of snapshot.queuedFileIds?.slice(position.index, position.index + 2) || []) {
        const queued = snapshot.items.find(row => row.id === id);
        if (queued?.status === 'pending') next.push({ name: queued.name, info: monitorMedia(draftFiles.get(id)?.request, queued, true) });
      }
    }
    const stage = progress.stage === 'publication' ? t('Saving') : activeStage;
    if (live && processing && !cancelPending && snapshot.phase !== 'cancelling') {
      put('progress-label', progress.stage === 'publication' ? t('Saving the verified file') : activeStage);
      put('progress-note', checkedFrames || t('Time estimates pause during checks and saving.'));
    }
    surface.monitor({ live, snapshot, stage, position, next, path: outputFolder?.path,
      media: live ? monitorMedia(draftFiles.get(item?.id)?.request, item, false) : '', post: Boolean(processing) });
  }

  function renderTelemetry() {
    const preparation = snapshot.preparation || {};
    const { item, position, progress, processing, preparing, percent } = progressView(snapshot, cancelPending);
    renderMonitorFile(item, preparing);
    byId('current-file').dir = 'auto';
    byId('current-file').title = item?.name || '';
    put('current-file', item?.name || (snapshot.phase === 'checking' ? t('Testing available encoders…') : snapshot.phase === 'preparing' ? t('Inspecting input media…') : t('Waiting for the current operation to settle…')));
    // Inspection is concurrent. A file's list index is unrelated to the
    // number already checked, especially when adding earlier outputs.
    put('monitor-count', preparing && aggregateSnapshot
      ? preparation.total > 0 && finite(preparation.resolved)
        ? t('{resolved} of {total} checked', { resolved: preparation.resolved, total: preparation.total }) : ''
      : position ? t('File {index} of {total}', position) : '');
    // Post-encode work is indeterminate. Never keep a stale encoding percent,
    // speed or ETA visible as though probing/publication were still an encode.
    const hasPercent = percent !== null;
    const percentText = hasPercent ? measuredNumber(percent.toFixed(1)) + '%' : '';
    for (const id of ['encode-progress', 'active-job-progress']) {
      if (hasPercent) byId(id).value = percent;
      else byId(id).removeAttribute('value');
    }
    const checkedFrames = checkedRemuxFrames(progress);
    const activeStage = checkedFrames ? t('Checking video timing') : t(currentJobLabel());
    for (const progressId of ['encode-progress', 'active-job-progress']) {
      byId(progressId).setAttribute('aria-label', t('{stage} progress', { stage: activeStage }));
      byId(progressId).setAttribute('aria-valuetext', checkedFrames || (hasPercent ? percentText : t('{stage}; progress is indeterminate', { stage: activeStage })));
    }
    put('active-job-summary', [activeStage, checkedFrames, item?.name ? isolate(item.name) : '', percentText,
      preparing && preparation.total ? t('{resolved} of {total} files inspected · {reused} reused', { resolved: preparation.resolved, total: preparation.total, reused: preparation.reused || 0 }) : ''].filter(Boolean).join(' · '));
    put('percent', hasPercent ? percentText : processing ? t('Processing') : t('In progress'));
    put('progress-label', snapshot.phase === 'preparing' ? t('Inspecting media') : snapshot.phase === 'checking' ? t('Checking encoders') : processing ? activeStage : isRemux() ? t('Remux progress') : t('Encoding progress'));
    put('monitor-heading', preparing ? t('Inspecting recordings') : isRemux() ? t('Remux monitor') : t('Encoding monitor'));
    visible('inspection-details', preparing);
    visible('encoding-telemetry', !preparing && (!processing || Boolean(aggregateSnapshot)));
    put('progress-note', cancelPending || snapshot.phase === 'cancelling' ? t('Cancellation is awaiting process and cleanup settlement. No reliable progress or ETA is available.') : preparing ? t('Progress counts resolved files. Individual inspection times vary with the recording.')
      : processing ? t('{stage}. The job remains active until protected checks, publication and cleanup settle. There is no reliable percentage or ETA for this stage.', { stage: activeStage })
        : t(isRemux() ? 'A file is complete after the remuxed output has been verified and saved.' : 'A file is complete after the encoded output has been verified and saved.'));
    const stages = { identity: 'Checking file identity', metadata: 'Reading duration, video properties and streams', frames: 'Checking sampled SDR/HDR metadata', reused: 'Reusing validated inspection' };
    const windows = { start: 'Start of file', middle: 'Middle of file', end: 'End of file', 'start and middle': 'Start and middle of file' };
    put('inspection-stage', [t(stages[preparation.stage] || 'Preparing inspection'), diagnosticLabel(windows, preparation.window)].filter(Boolean).join(' · '));
    visible('inspection-notice', Boolean(preparation.notice));
    put('inspection-notice', t(preparation.notice || ''));
    put('encoded-time', processing ? '—' : duration(progress.seconds));
    put('encoded-time-label', isRemux() ? t('Copied media') : t('Encoded'));
    const readings = liveMeasurements(snapshot, currentOperation(), progress, processing);
    put('speed', aggregateSnapshot ? readings.speed : !processing && finite(progress.speed) ? `${measuredNumber(progress.speed.toFixed(2))}×` : '—');
    put('fps', !processing && finite(progress.fps) && (!surface || progress.fps > 0)
      ? measuredNumber(progress.fps.toFixed(1)) : !processing && surface && !isRemux() ? t('Calculating…') : '—');
    put('output-size', aggregateSnapshot ? readings.size : processing ? '—' : bytes(progress.bytes));
    put('estimated-output-size', aggregateSnapshot ? readings.estimate : processing ? '—' : bytes(estimatedOutputBytes(progress)));
    put('eta', aggregateSnapshot ? readings.eta : processing ? '—' : duration(progress.etaSeconds));
    if (surface) updateLiveSurface(item, position, progress, preparing, processing, activeStage, checkedFrames);
    renderElapsed();
  }

  function renderElapsed() {
    // Extrapolate elapsed display between snapshots only while main reports an
    // active phase. This is presentation, never a queue/lifecycle timer.
    const base = finite(snapshot.elapsedSeconds) ? snapshot.elapsedSeconds : 0;
    put('elapsed', duration(base + (isBusy() ? (performance.now() - snapshotReceivedAt) / 1000 : 0)));
    put('inspection-elapsed', duration(base + (isBusy() ? (performance.now() - snapshotReceivedAt) / 1000 : 0)));
  }

  function render() {
    const phase = snapshot.phase;
    const checking = phase === 'checking' || phase === 'native-checking';
    const busy = isBusy();
    const terminal = terminalPhases.has(phase);
    const ready = phase === 'ready' && !dirty;
    const readyActivity = t(isRemux() ? 'Review the effective settings and select the files to remux.' : 'Review the effective settings and select the files to encode.');
    const setupActivity = dirty && editing && capabilities ? t('Choose your settings, then review the batch.') : '';
    const foreground = Boolean(aggregateSnapshot) && activeWorkspace === currentOperation();
    const encoderCheck = foreground && studioEnabled() && !isRemux() && !capabilities && !snapshot.planId && !snapshot.items?.length
      && (phase === 'checking' || startupCheck === 'retry' || startupCheck === 'checking');
    const showResults = terminal && !encoderCheck && (!foreground || !editing) && !(isRemux() && (remuxInspection || remuxCheckInterrupted));
    const regularEncode = Boolean(aggregateSnapshot) && !isRemux();
    if (aggregateSnapshot?.workspaces.encode.backgroundEncode) {
      putStatusChange('encode-intake-help', t('Encode checks files in the background. Open a filename for tracks, trimming and FFmpeg options.'));
      putStatusChange('encode-outputs-help', t('Use Select all eligible to include previous outputs. Change the default in Settings → Files and folders. Re-encoding can reduce quality.'));
    }
    const intake = checkingFiles();
    const applyingSettings = automaticEncode() && (snapshot.preparation?.updatingSettings && intake
      || updateEncodeSettings && phase === 'ready' && settingsValid() && !hasOperationEdits());
    const liveEncode = regularEncode && !intake && (phase === 'preparing' || phase === 'running' || phase === 'cancelling');
    const returningToEncodeSetup = foreground && regularEncode && terminal && editing;
    const focusEncodeResults = foreground && regularEncode && showResults
      && ['monitor-panel', 'cancel-bar'].some(id => byId(id).contains(document.activeElement));
    const recoveryFile = showResults && aggregateSnapshot ? primaryRecovery(snapshot.items || []) : null;
    const recoveryMessage = recoveryAdvice(recoveryFile?.result);
    const recoveryError = recoveryMessage && snapshot.error && (snapshot.error === recoveryFile?.reason
      || recoveryFile?.reason?.startsWith(snapshot.error + ' ') || (phase === 'failed' && recoveryFile?.result?.next === 'space'
      && !/cleanup|guard closure|reservation/i.test(snapshot.error)));
    const error = uiError || (!editing && (recoveryError ? recoveryMessage : snapshot.error)) || '';
    byId('error-banner').dataset.guided = String(Boolean(error && error === recoveryMessage));
    visible('error-banner', Boolean(error));
    if (byId('error-banner').textContent !== error) put('error-banner', error);
    put('phase-badge', t(returningToEncodeSetup && !cancelPending ? 'Ready' : currentJobLabel()));
    if (aggregateSnapshot) {
      put('toggle-encoder-settings', t(automaticEncode() ? 'Expert' : 'Advanced…'));
      if (!runtimeInfo?.desktop) put('about-build-label', t('Windows preview'));
      put('archive-standard-guide', t('Each mode remembers its own preset and quality. Switch off to restore Standard.'));
    }
    put('compact-encode-settings', settingsValid(false) ? describeSettings(currentSettings()) : '');
    let activity = '';
    if (cancelPending) activity = t('Waiting for cancellation and cleanup to settle. Setup remains locked until the cancellation request finishes.');
    else if (phase === 'native-checking') activity = t('Checking the selected native backend. Cancellation remains available in Current Jobs.');
    else if (phase === 'checking') activity = t('Checking the bundled encoders on this computer. This can take a moment.');
    else if (phase === 'preparing') {
      const p = snapshot.preparation;
      activity = p ? t('Checking {total} recordings · {resolved} resolved · {reused} reused · {active} inspecting', p) : t('Preparing inspection and checking output names…');
    }
    else if (phase === 'cancelling') activity = t('Waiting for the active process to exit and temporary files to be cleaned up.');
    else if (phase === 'running') activity = progressView(snapshot).processing
      ? t('{stage}. The job is still active; cancellation and Jobs remain available.', { stage: t(currentJobLabel()) })
      : t(isRemux() ? 'Remuxing locally. Each completed output is verified before it is saved.' : 'Encoding locally. Each completed output is verified before it is saved.');
    else if (viewPendingCommands()) activity = t('Working…');
    else activity = ready ? readyActivity : setupActivity;
    put('activity-message', developerPreview ? `${developerSessionClosed ? (ordinaryRecovery ? 'This session is closed. New ordinary session discards this batch and output access after cleanup; close and relaunch if cleanup fails.' : developerSessionChoices?.replaceClosed ? 'This session is closed. Choose an explicit session below after cleanup; no work is replayed.' : developerPreview.relaunchNotice) : developerPreview.notice} ${activity}` : activity);
    const interrupted = snapshot.diagnosticWarning?.startsWith('A previous session was interrupted.');
    const reviewHistory = Boolean(interrupted && aggregateSnapshot && activeWorkspace !== 'history');
    visible('diagnostic-warning', Boolean(snapshot.diagnosticWarning) && (!interrupted || reviewHistory || !aggregateSnapshot));
    put('diagnostic-warning', interrupted && aggregateSnapshot
      ? t('Your previous session stopped unexpectedly. Check Saved activity before retrying.')
      : snapshot.diagnosticWarning || '');
    const hideSetup = encoderCheck || foreground && (busy && !intake || showResults);
    visible('setup-panel', !hideSetup);
    visible('remux-setup-panel', !hideSetup);
    visible('location-panel', laneKeys.includes(activeWorkspace) && !hideSetup);
    const runSlot = byId(`${foreground ? currentOperation() : 'jobs'}-run-slot`);
    // Activity has a card per operation. A completely saved batch can be
    // reopened there without another expanded queue below the two cards.
    // Interruptions, warnings and partial batches stay in plain sight.
    const saved = showResults && phase === 'completed'
      ? (snapshot.items || []).filter(item => item.status === 'success' && item.outputDisposition?.published === true).length : 0;
    const allPublished = saved > 0 && saved === snapshot.items.length && !(snapshot.items || []).some(file =>
      file.outcome === 'saved-with-warning' || file.result?.outcome === 'saved-with-warning' || file.evidenceWarning || file.outputAccessWarning || file.bookkeepingPending);
    const previous = byId('previous-job-result');
    const recentResult = Boolean(aggregateSnapshot && activeWorkspace === 'jobs' && allPublished
      && !error && !snapshot.diagnosticWarning && !cancelPending && !cancelSettlementFailure);
    visible('previous-job-result', recentResult);
    if (recentResult) {
      if (previous.dataset.job !== snapshot.batchId) {
        previous.open = false;
        previous.dataset.job = snapshot.batchId;
      }
      previous.dataset.caption = [operationName(), t('Files saved · {count}', { count: saved }),
        finite(snapshot.elapsedSeconds) ? `${t('Batch elapsed')} ${duration(snapshot.elapsedSeconds)}` : ''].filter(Boolean).join(' · ');
      renderPreviousSummary();
    }
    for (const id of ['monitor-panel', 'results-panel']) {
      const panel = byId(id);
      const slot = recentResult && id === 'results-panel' ? byId('previous-job-body') : runSlot;
      if (panel.parentElement !== slot) slot.append(panel);
    }
    // Move the existing rows instead of rendering a second queue. Expanded
    // details, ID-bound actions and focus stay attached to the same DOM nodes.
    const batchWorkspace = foreground || !busy && !terminal ? currentOperation() : 'jobs';
    const inlineResults = (foreground && showResults) || recentResult;
    const batchSlot = byId(inlineResults ? 'result-files' : `${batchWorkspace}-batch-slot`);
    if (byId('batch-panel').parentElement !== batchSlot) {
      const movingFocus = byId('batch-panel').contains(document.activeElement);
      batchSlot.append(byId('batch-panel'));
      // An event can arrive before the originating invoke returns. Do not leave
      // keyboard focus inside a newly hidden workspace while that call settles.
      if (movingFocus && activeWorkspace !== batchWorkspace) byId(`tab-${batchWorkspace}`).focus();
    }
    const hasFiles = Boolean(snapshot.items?.length);
    const regularWorkspace = Boolean(aggregateSnapshot);
    document.documentElement.dataset.workbench = regularWorkspace ? 'regular' : 'legacy';
    const editingSources = regularWorkspace && laneKeys.includes(activeWorkspace) && !hideSetup;
    const welcomesInput = editingSources && !inputFolder?.id && !hasFiles;
    const desktop = document.documentElement.dataset;
    desktop.studio = String(Boolean(studioEnabled()));
    desktop.workspace = activeWorkspace;
    desktop.view = encoderCheck ? 'check' : !foreground ? 'other' : busy && !checking && !intake ? 'monitor' : showResults ? 'results'
      : welcomesInput ? 'welcome' : ready || intake || applyingSettings ? 'review' : 'setup';
    desktop.operation = currentOperation();
    desktop.phase = phase;
    desktop.stale = String(Boolean(dirty || snapshot.encodingSettingsStale));
    desktop.intake = String(Boolean(foreground && (intake || applyingSettings)));
    visible('size-setting', regularWorkspace);
    // Regular workspaces already expand every new selection, including
    // large folders. Retain the stored legacy value for other workspaces.
    visible('preview-preference', !regularWorkspace);
    if (regularWorkspace) putStatusChange('app-settings-integration-note', t('New batches start with these defaults. Use Batch options to apply them to a selection. Files in progress keep their settings.'));
    if (welcomesInput) {
      const home = byId('workspace-' + activeWorkspace);
      const welcome = byId('source-welcome');
      if (welcome.parentElement !== home) home.insertBefore(welcome, byId(isRemux() ? 'remux-setup-panel' : 'setup-panel'));
    }
    visible('source-heading-bar', editingSources);
    visible('workbench-context', !liveEncode);
    visible('source-welcome', welcomesInput);
    visible('workbench-footer', editingSources && !busy);
    if (regularWorkspace) {
      const actions = byId('source-picker-actions');
      const actionSlot = byId(studioEnabled() ? 'studio-input' : 'source-heading-actions');
      if (actions.parentElement !== actionSlot) actionSlot.append(actions);
      visible('source-heading-actions', !welcomesInput);
      put('source-workspace-title', t(isRemux() ? 'Remux files' : 'Encode files'));
      put('workbench-footer-status', t(currentJobLabel()));
      visible('location-panel', editingSources && !welcomesInput);
      visible('setup-panel', !hideSetup);
      visible('remux-setup-panel', !hideSetup || foreground && isRemux() && phase === 'preparing' && Boolean(remuxInspection));
      byId('welcome-folder').disabled = busy || viewPendingCommands() > 0;
      byId('welcome-files').disabled = busy || viewPendingCommands() > 0 || typeof api.chooseInputFiles !== 'function';
    }
    // A stale plan remains visible for discard/reprepare. A zero-file
    // preparation gets its own empty result rather than hiding its explanation.
    const stalePreviewVisible = Boolean(aggregateSnapshot && snapshot.planId && hasFiles);
    const showBatchFiles = ready && (hasFiles || regularWorkspace) || (busy || showResults) && hasFiles || stalePreviewVisible;
    const liveRemux = regularWorkspace && isRemux() && ['running', 'cancelling'].includes(phase) && !remuxInspection;
    visible('batch-panel', (showBatchFiles || intake) && !liveEncode && !liveRemux && !returningToEncodeSetup);
    const reviewing = Boolean(studioEnabled() && editingSources && !welcomesInput && !byId('batch-panel').hidden);
    desktop.review = String(reviewing);
    arrangeSurface(reviewing, ready);
    const inspectFirst = regularEncode && editingSources && !welcomesInput && byId('batch-panel').hidden;
    visible('inspect-sources', inspectFirst);
    const prepareActions = byId('encode-prepare-actions');
    const actionHome = byId(inspectFirst ? 'inspect-sources' : 'setup-panel');
    if (prepareActions.parentElement !== actionHome) actionHome.append(prepareActions);
    const showReadout = regularEncode && !inspectFirst && !welcomesInput && settingsValid(false) && !selectedVendorProfile();
    visible('profile-readout', showReadout);
    if (showReadout) {
      const settings = currentSettings();
      const profile = selectedProfile();
      put('profile-readout', [profile.codec || profile.label, settings.recipeId ? t('Archive Quality') : t('Standard'),
        isolate(settings.preset), isolate(profile.quality.mode + ' ' + settings.quality)].join(' · '));
    }
    const needsOutput = automaticEncode() && (!outputFolder?.id || outputFolder.available === false);
    const retryEncode = automaticEncode() && dirty && !intake && !applyingSettings && !updateEncodeSettings;
    visible('prepare-batch', !automaticEncode() || inspectFirst || retryEncode);
    if (regularWorkspace) {
      put('inspect-heading', t(needsOutput ? 'Output folder' : 'Review before encoding'));
      put('inspect-guidance', needsOutput ? t(studioEnabled() ? 'Pick a folder for the new files. Originals and existing outputs stay untouched.' : 'Choose an output folder to continue.')
        : automaticEncode() ? t('Encode selects eligible originals. Review your selection before starting.')
        : t(outputFolder?.id && outputFolder.available !== false
          ? 'Check compatibility and output names, then select the files you want to encode.'
          : 'Choose an output folder to continue.'));
      put('prepare-batch', t(needsOutput ? 'Choose output folder' : automaticEncode() ? 'Load files' : ready ? 'Check again' : 'Inspect files'));
      put('start-batch', t(regularEncode ? 'Start encoding' : 'Start selected files'));
    }
    visible('encode-intake', intake || applyingSettings);
    if (intake || applyingSettings) {
      const progress = byId('intake-progress'), p = snapshot.preparation;
      const measured = !applyingSettings && p?.total > 0;
      putStatusChange('intake-label', applyingSettings ? t('Applying settings…') : measured
        ? t('Checking files · {resolved} of {total}', { resolved: p.resolved, total: p.total }) : t('Loading files…'));
      if (measured) { progress.max = p.total; progress.value = p.resolved; }
      else progress.removeAttribute('value');
      visible('cancel-intake', intake);
      const stopping = cancelPending || phase === 'cancelling';
      byId('cancel-intake').disabled = !snapshot.batchId || stopping;
      put('cancel-intake', t(stopping ? 'Cancelling…' : applyingSettings ? 'Cancel' : 'Cancel inspection'));
    }
    visible('monitor-panel', busy && !encoderCheck && !checking && !intake && (!aggregateSnapshot || activeWorkspace !== 'jobs'));
    visible('results-panel', showResults);
    visible('jobs-empty', !regularWorkspace && ((!busy && !terminal) || checking));
    put('jobs-empty-message', phase === 'native-checking' ? t('The selected native backend is being checked with generated data. File encoding remains unavailable for this backend.')
      : phase === 'checking' ? t('The bundled encoders are being checked. The current operation remains visible below.')
      : ready ? t('This {operation} batch is prepared but has not started. Review its files and start the selected items in {operation}.', { operation: operationName() }) : t('No batch is running. Choose folders and prepare an Encode or Remux batch.'));
    put('jobs-open-encode', t('Go to {operation}', { operation: operationName() }));
    visible('preview-actions', ready);
    // Current jobs supplies an independent Cancel action on each running
    // operation card. All other workspaces retain their global controls.
    const inOverview = aggregateSnapshot && activeWorkspace === 'jobs' && laneBusy(displayedOperation);
    showEncoderCheck(encoderCheck);
    visible('cancel-bar', !encoderCheck && (busy || cancelPending) && !inOverview && !(intake && foreground));
    put('cancel-explanation', checking ? t('Cancel this capability check.') : t('Cancellation stops this operation and the remaining queue.'));
    byId('cancel-batch').disabled = !snapshot.batchId || cancelPending || phase === 'cancelling' || (encoderCheck && !checking);
    put('cancel-batch', phase === 'cancelling' || cancelPending ? t('Cancelling…') : phase === 'preparing' ? t('Cancel inspection') : checking ? t('Cancel check')
      : aggregateSnapshot ? t('Cancel {operation}', { operation: laneName(displayedOperation) }) : t('Cancel batch'));
    renderOtherOperations();
    if (savedBatchResult) renderSavedBatchNewAction();
    const locked = editingLocked();
    const profileLocked = locked && !(intake && phase === 'preparing' && encodeInspection && !drainingEncodePreferences && !cancelPending);
    if (developerSessionChoices) for (const {button, kind} of developerSessionChoices.buttons) button.disabled = busy || viewPendingCommands() > 0 || cancelPending || developerSessionChoices.pending || (developerSessionChoices.selected === kind && !(developerSessionChoices.replaceClosed && developerSessionClosed));
    if (ordinaryRecovery) ordinaryRecovery.disabled = !developerSessionClosed || busy || viewPendingCommands() > 0 || cancelPending || ordinaryRecovery.restarting === true;
    byId('native-settings-fields').disabled = Boolean(developerPreview) || locked || !nativeState || Boolean(nativeState.ownerBlock);
    byId('native-refresh').disabled = Boolean(developerPreview) || locked || typeof api?.refreshNativeBackends !== 'function' || Boolean(nativeState?.ownerBlock);
    const native = nativeProfile(), availability = nativeState?.native.profiles.find(profile => profile.profileId === native?.id);
    byId('native-qualify').disabled = Boolean(developerPreview) || locked || !native || !byId('native-device').value || native.backend === 'amf'
      || availability?.reason !== 'CHOOSE_AND_QUALIFY_CELL' || Boolean(nativeState?.ownerBlock);
    renderNativeStatus();
    for (const id of ['choose-input', 'choose-output']) byId(id).disabled = locked;
    const changingRemuxCheck = directRemux() && isRemux() && remuxInspection && !cancelPending
      && ['idle', 'preparing', 'ready'].includes(phase);
    byId('remux-target').disabled = (locked && !changingRemuxCheck) || (directRemux() && hasOperationEdits());
    visible('prepare-remux', !directRemux());
    visible('remux-manual-help', !directRemux());
    visible('remux-preparation-details', !directRemux());
    visible('retry-remux-inspection', directRemux() && remuxCheckInterrupted && !busy && !remuxInspection);
    byId('retry-remux-inspection').disabled = locked;
    byId('prepare-remux').disabled = directRemux() || remuxPreviewBlocked() || locked || !remuxTargetAvailable() || !inputFolder?.id || !outputFolder?.id || inputFolder.available === false || outputFolder.available === false;
    byId('profile').disabled = profileLocked || !capabilities;
    advancedTrigger.disabled = automaticEncode() && (profileLocked || !selectedProfile());
    for (const id of ['preset', 'quality', 'quality-slider', 'tested-default']) byId(id).disabled = profileLocked || !selectedProfile();
    if (intake) byId('tested-default').disabled = true;
    const candidate = profileRecipe();
    const activeRecipe = selectedRecipe();
    visible('archive-quality-row', Boolean(candidate || selectedRecipeId));
    const offerArchive = regularWorkspace && Boolean(candidate || selectedRecipeId);
    const directPreset = automaticEncode() && Boolean(candidate);
    const canApply = candidate?.available && profiles().some(row => row.id === candidate.profileId && row.available);
    const applied = Boolean(selectedRecipeId && activeRecipe?.available && canApply);
    const nextArchive = directPreset && !applied ? modeChoice(selectedProfile(), candidate) : candidate;
    const presetTarget = directPreset ? nextArchive.preset + ' · CQ ' + nextArchive.quality : '';
    putStatusChange('archive-heading', directPreset ? t('Archive Quality') : 'NVIDIA Ada / Blackwell');
    byId('archive-presets').dataset.direct = String(directPreset);
    byId('archive-quality').setAttribute('aria-describedby', directPreset ? 'archive-target archive-tradeoff' : 'archive-tradeoff');
    visible('archive-target', directPreset);
    putStatusChange('archive-target', directPreset ? [selectedProfile()?.codec, presetTarget].filter(Boolean).join(' · ') : '');
    putStatusChange('archive-quality', directPreset
      ? 'Ada / Blackwell'
      : offerArchive ? t('Archive Quality')
        : candidate ? t('Apply {recipe}', { recipe: t(candidate.label) }) : t('Archive Quality unavailable'));
    put('clear-recipe', offerArchive ? t('Standard') : t('Use standard options'));
    byId('archive-quality').setAttribute('aria-pressed', String(Boolean(selectedRecipeId)));
    byId('clear-recipe').setAttribute('aria-pressed', String(!selectedRecipeId));
    const av1Archive = offerArchive && activeRecipe?.id === 'archive-quality-av1-v1'
      && candidate?.id === activeRecipe.id && candidate.available && selectedProfile()?.available;
    const standardAv1 = canOfferAv1Standard();
    visible('av1-standard-quick', standardAv1);
    for (const [id, cq] of av1StandardChoices) {
      const control = byId(id);
      control.disabled = profileLocked || !standardAv1;
      control.setAttribute('aria-pressed', String(standardAv1 && byId('quality').valueAsNumber === cq));
    }
    put('archive-purpose', t('Extra analysis for fine detail. Lower CQ uses more space.'));
    visible('archive-quick', Boolean(av1Archive));
    for (const [id, cq] of av1ArchiveChoices) {
      const control = byId(id);
      control.disabled = profileLocked || !av1Archive;
      control.setAttribute('aria-pressed', String(Boolean(av1Archive && byId('quality').valueAsNumber === cq)));
    }
    byId('archive-quality').disabled = profileLocked || !canApply;
    byId('clear-recipe').disabled = profileLocked || !selectedRecipeId;
    visible('clear-recipe', !directPreset ? Boolean(offerArchive || selectedRecipeId) : Boolean(selectedRecipeId && !applied));
    visible('active-recipe', Boolean(selectedRecipeId));
    const modifiedRecipe = activeRecipe && (byId('preset').value !== activeRecipe.preset || byId('quality').valueAsNumber !== activeRecipe.quality);
    visible('restore-archive', Boolean(directPreset && applied && modifiedRecipe));
    byId('restore-archive').disabled = profileLocked || !applied || !modifiedRecipe;
    if (directPreset && modifiedRecipe) {
      putStatusChange('restore-archive', t('Restore {settings}', { settings: isolate(presetTarget) }));
      visible('archive-target', false);
    }
    const activeLabel = t(activeRecipe?.label || selectedRecipeId || '');
    const recipeStatus = activeRecipe?.available && selectedProfile()?.available
      ? [t('{recipe} active', { recipe: activeLabel }), modifiedRecipe ? t('modified preset/quality') : ''].filter(Boolean).join(' · ')
      : t('{recipe} is remembered', { recipe: activeLabel });
    putStatusChange('active-recipe', selectedRecipeId ? recipeStatus : '');
    const unavailableRecipe = Boolean((selectedRecipeId && !activeRecipe?.available) || (candidate && !candidate.available));
    visible('recipe-unavailable', unavailableRecipe);
    const recipeRefusal = activeRecipe?.reason || candidate?.reason;
    put('recipe-unavailable', unavailableRecipe ? [t(activeRecipe?.label || candidate?.label || selectedRecipeId), ownedText(recipeRefusal) || t('Recipe unavailable on this computer.'), t(selectedRecipeId ? 'Select Use standard options or Tested Default to review a batch without this recipe.' : 'Standard settings and Tested Default remain available.')].filter(Boolean).join(' · ') : '');
    const maintenanceBlocked = locked || !capabilities || Boolean(aggregateSnapshot?.activeOperations?.length)
      || [...operationCommandCounts.values()].some(count => count > 0);
    for (const id of ['forget-preferences', 'clear-inspection-cache']) setDisabled(byId(id), maintenanceBlocked);
    const selectionOption = byId('include-previous-outputs');
    visible('encode-selection-option', studioEnabled() && typeof api.rememberEncodeSelection === 'function');
    if (!selectionSaving) selectionOption.checked = includePreviousOutputs;
    // This changes only the next Encode intake. The independent Remux
    // workspace can keep checking or copying with its own frozen choices.
    const encodeBlocked = !capabilities || developerSessionClosed || laneBusy('encode')
      || busyPhases.has(aggregateSnapshot?.workspaces?.encode?.phase)
      || pendingCommands > 0 || operationCommandCounts.get('encode') > 0
      || !laneBusy('remux') && operationCommandCounts.get('remux') > 0;
    setDisabled(selectionOption, selectionUnavailable || drainingEncodePreferences || encodeBlocked && !selectionSaving);
    selectionOption.setAttribute('aria-busy', String(selectionSaving));
    putStatusChange('previous-outputs-status', selectionUnavailable
      ? t('This preference could not be read. The file was preserved.')
      : selectionMessage ? t(selectionMessage) : '');
    syncPrepareButton(locked);
    byId('new-batch').disabled = locked || !terminal;
    put('new-batch', t(regularEncode ? 'Set up a new batch' : 'Choose files for another batch'));
    const accessibleOutputs = (snapshot.items || []).filter(completedOutputId);
    if (!showResults) visible('result-action-note', false);
    visible('result-open-output', showResults && accessibleOutputs.length > 0);
    put('result-open-output', accessibleOutputs.length === 1 ? t('Open output') : t('View verified outputs'));
    const sourceFiles = inputFolder?.kind === 'files';
    const filePickerAvailable = Boolean(aggregateSnapshot) && typeof api.chooseInputFiles === 'function';
    visible('add-input-files', filePickerAvailable);
    byId('add-input-files').disabled = locked;
    visible('source-scope-row', filePickerAvailable && Boolean(inputFolder?.id) && !sourceFiles);
    byId('include-subfolders').checked = includeSubfolders;
    byId('include-subfolders').disabled = locked || hasOperationEdits();
    showFolder('input-path', sourceFiles && Number.isSafeInteger(inputFolder.count)
      ? t(inputFolder.count === 1 ? '1 file selected · {location}' : '{count} files selected · {location}', {
        count: inputFolder.count, location: isolate(inputFolder.path),
      })
      : inputFolder?.path || t('No files or folder selected'));
    put('choose-input', t(sourceFiles ? 'Choose input folder' : inputFolder ? 'Change input folder' : 'Add folder'));
    put('choose-output', outputFolder ? t('Change output folder') : t('Choose output folder'));
    if (studioEnabled()) {
      put('choose-input', t(inputFolder ? 'Change' : 'Add folder'));
      put('choose-output', t(outputFolder ? 'Change folder' : 'Choose output folder'));
      byId('choose-input').title = t(inputFolder ? 'Change input folder' : 'Add folder');
    }
    showFolder('output-path', outputFolder?.path || t('No folder selected'));
    for (const [role, folder] of [['input', inputFolder], ['output', outputFolder]]) {
      const unavailable = Boolean(folder && (!folder.id || folder.available === false));
      visible(`${role}-unavailable`, unavailable);
      put(`${role}-unavailable`, unavailable
        ? ownedText(folder.reason) || t('This remembered folder is unavailable. Choose a folder to continue.') : '');
    }
    const profileUnavailable = Boolean(capabilities && !selectedProfile()?.available);
    visible('profile-unavailable', profileUnavailable);
    put('profile-unavailable', profileUnavailable ? profiles().length
      ? [t('Selected profile is unavailable.'), ownedText(selectedProfile()?.reason), t('Choose an available profile to review an Encode batch.')].filter(Boolean).join(' ')
      : t('No encoding profile is available. See encoder availability for the reported reasons. Remux preparation checks its own qualification.') : '');
    renderPreferencesNotice();
    const settingsSummary = isRemux() ? t('Full stream copy · {target} · No transcoding', { target: preparedRemuxTarget() || t('Target pending inspection') }) : describeSettings(snapshot.settings);
    put('effective-settings', settingsSummary ? t('Effective settings: {settings}', { settings: settingsSummary }) : '');
    putStatusChange('monitor-settings', regularEncode && !surface && settingsSummary
      ? t('Output settings · {settings}', { settings: settingsSummary }) : settingsSummary);
    const hasEligible = (snapshot.items || []).some(item => selectableStatuses.has(item.status));
    // An earlier output is only a candidate until main has checked it.
    // Offer the selection action without promising readiness or enabling Start.
    const hasCandidates = (snapshot.items || []).some(canAuthorize);
    byId('batch-panel').dataset.eligible = String(hasEligible || hasCandidates);
    const outdated = regularEncode && editingSources && !ready && !intake && !applyingSettings && !byId('batch-panel').hidden;
    visible('stale-notice', outdated);
    put('batch-heading', t(inlineResults ? 'File results' : 'Files and selection'));
    put('preview-message', ready && !hasEligible && !hasCandidates
      ? t(isRemux()
        ? 'Nothing to remux in this batch. Review the skipped or unsupported reasons below, or change your folders and settings.'
        : 'Nothing to encode in this batch. Review the skipped or unsupported reasons below, or change your folders and settings.')
      : showResults ? t('Completed batch. Each file result and any skipped or unsupported reason is shown below.')
        : t(isRemux()
          ? 'Select files to remux. Existing outputs stay unchanged. For conflicting output names, select one input per destination.'
          : 'Select files to encode. Existing outputs stay unchanged. For conflicting output names, select one input per destination.'));
    // The picker is hidden while processing. Its editors must not run
    // hundreds of selection and layout updates on every progress tick.
    draftFiles = new Map((snapshot.operationDraft?.files || []).map(file => [file.fileId, file]));
    if (!surface || !(liveEncode || liveRemux)) renderItems();
    renderTelemetry();
    surface?.results({ foreground: foreground && showResults, settings: settingsSummary,
      path: outputFolder?.path, hasResults: saved > 0, encode: regularEncode });
    syncCompactEncode();
    // A focused details body may live in the inspector, outside the table.
    // Lock identity-bound actions by their retained references, never subtree.
    for (const entry of itemRows.values()) {
      setDisabled(entry.action, locked || !ready);
      setDisabled(entry.reencode, locked || !ready || remuxTargetChanged());
    }
    const recovery = snapshot.provenanceRecovery;
    if (byId('provenance-notice')) {
      const show = recovery && (recovery.unrelated || recovery.uncertain || recovery.warnings?.length
        || (!aggregateSnapshot || activeWorkspace === 'history' && !interrupted) && (recovery.matching || recovery.absent));
      visible('provenance-notice', Boolean(show));
      byId('provenance-notice').dataset.routine = String(!recovery?.unrelated && !recovery?.uncertain && !recovery?.warnings?.length);
      const bookkeeping = !show ? '' : aggregateSnapshot
        ? t('Earlier outputs · {matching} found · {absent} missing · {unrelated} replaced · {uncertain} unconfirmed. Files are unchanged.', recovery)
        : t('Previous output bookkeeping: {matching} matching · {absent} absent · {unrelated} unrelated · {uncertain} uncertain. No files were changed.', recovery);
      put('provenance-notice', show ? [bookkeeping, t(recovery.warnings?.[0] || '')].filter(Boolean).join(' ') : '');
    }
    // Main already freezes whole-operation wall time at settlement. Do not
    // extrapolate terminal results or substitute the last file's media time/ETA.
    put('result-elapsed', showResults && finite(snapshot.elapsedSeconds) && snapshot.elapsedSeconds >= 0 ? duration(snapshot.elapsedSeconds) : '—');
    put('result-elapsed-label', phase === 'completed' ? t('Batch elapsed') : t('Operation elapsed'));
    put('result-elapsed-note', cancelPending ? t('The terminal snapshot is retained while cancellation and cleanup settlement are still being awaited.') : cancelSettlementFailure ? t('The cancellation request failed to confirm settlement. Cleanup completion is unverified; the retained terminal time is not proof of cleanup success.') : showResults ? (phase === 'completed'
      ? t('Wall-clock time from Start through all selected files, validation and cleanup. Excludes batch preparation; not encode-only time.')
      : t('Wall-clock time until this operation stopped and cleanup finished. May include preparation if stopped before Start; not encode-only time.')) : '');
    const counts = showResults ? resultCounts() : null;
    renderSettledSizes(showResults);
    renderRecovery(recoveryFile);
    if (showResults) {
      const allSaved = inlineResults && allPublished;
      byId('results-panel').dataset.allSaved = String(allSaved);
      byId('results-panel').dataset.hadFailures = String(counts.failed > 0);
      put('results-heading', allSaved ? t('Files saved · {count}', { count: saved })
        : phase === 'completed' ? completedHeading(counts) : t('Batch results'));
      if (!regularWorkspace || cancelPending || cancelSettlementFailure) byId('result-method').open = true;
      for (const key of Object.keys(resultLabels)) {
        put(`count-${key}`, counts[key] || 0);
        byId(`count-${key}`).parentElement.hidden = regularWorkspace && key !== 'success' && !counts[key];
      }
      put('result-phase', phase === 'completed' && counts.failed > 0 ? completedHeading(counts) : t(phaseLabels[phase]));
      byId('results-panel').dataset.completed = String(phase === 'completed');
      put('result-message', recoveryMessage && phase === 'failed' && error === recoveryMessage ? '' : phase === 'completed' ? t('Review individual results in the file list. Skipped and unsupported files are listed with their reasons.') : phase === 'cancelled' ? t('The operation was cancelled. Completed outputs are preserved. Remaining files were not processed.') : snapshot.error || t('The batch stopped. Review the file results before preparing a new batch.'));
    }
    renderJobAnnouncement(error, ready && !snapshot.encodingSettingsStale ? readyActivity : setupActivity, counts);
    if (focusEncodeResults) byId('results-heading').focus();
    if (updateEncodeSettings && !encodeSettingsTimer && automaticEncode()) queueEncodeSettings();
  }

  let savedBatchResult = null, savedBatchesBusy = false, savedBatchRequest = 0, savedBatchReturnControl = null;

  const batchResultPhases = {
    completed: 'Batch complete', cancelled: 'Batch cancelled', failed: 'Batch stopped',
    interrupted: 'Batch interrupted', incomplete: 'Result incomplete',
  };

  function batchResultDate(at) {
    const date = new Date(at);
    return (Number.isFinite(at) || typeof at === 'string') && Number.isFinite(date.getTime()) ? date.toLocaleString(locale?.current()) : t('Time unavailable');
  }

  function batchResultTitle(result) {
    if (result.phase === 'completed') return completedHeading(result.counts);
    return t(batchResultPhases[result.phase] || 'Batch results');
  }

  function batchResultCounts(counts) {
    if (counts.success > 0 && ['failed','blocked','skipped','cancelled','unprocessed'].every(k => counts[k] === 0)) {
      return t('{n} saved', { n: counts.success });
    }
    const labels = { success:'{n} saved', failed:'{n} failed', blocked:'{n} blocked',
      skipped:'{n} skipped', cancelled:'{n} cancelled', unprocessed:'{n} unprocessed' };
    return Object.entries(labels).filter(([key]) => key === 'success' || counts[key] > 0)
      .map(([key, label]) => t(label, { n: counts[key] })).join(' · ');
  }

  async function loadSavedBatches() {
    const available = Boolean(aggregateSnapshot) && typeof api.getBatchResultHistory === 'function';
    visible('saved-batches', available);
    const log = byId('history-log');
    if (!log.dataset.initialized) {
      log.open = !available;
      log.dataset.initialized = 'true';
    }
    if (!available || savedBatchesBusy) return;
    savedBatchesBusy = true;
    byId('saved-batches-refresh').disabled = true;
    put('saved-batches-status', t('Loading saved batches…'));
    try {
      const result = await api.getBatchResultHistory();
      if (!Array.isArray(result?.records) || result.status?.available === false) throw new Error(t('Saved batch results could not be read.'));
      byId('saved-batches-list').replaceChildren();
      for (const batch of result.records) {
        const row = document.createElement('li');
        const detail = document.createElement('span');
        const title = document.createElement('strong');
        const name = batch.firstName ? isolate(batch.firstName) : '';
        const extra = name && batch.selectedCount > 1 ? isolate('+' + (batch.selectedCount - 1)) : '';
        title.textContent = [laneName(batch.operation), name || batchResultTitle(batch), extra].filter(Boolean).join(' · ');
        row.dataset.review = String(Boolean(batch.detailsUnavailable || batch.reviewCount || batch.counts?.failed
          || ['failed','interrupted','incomplete'].includes(batch.phase)));
        detail.className = 'recent-description';
        const context = document.createElement('span');
        context.className = 'saved-batch-info';
        context.textContent = [
          name ? batchResultTitle(batch) : '',
          batch.counts ? batchResultCounts(batch.counts) : '',
          batch.reviewCount ? t('{n} to review', { n: batch.reviewCount }) : '',
        ].filter(Boolean).join(' · ');
        const when = document.createElement('span');
        when.className = 'recent-time';
        when.textContent = [finite(batch.elapsedSeconds) ? isolate(duration(batch.elapsedSeconds)) : '',
          batchResultDate(batch.at)].filter(Boolean).join(' · ');
        detail.append(title, context, when);
        row.append(detail);
        const spoken = [title.textContent, context.textContent, when.textContent];
        const sizes = batch.comparison;
        if (batch.detailsUnavailable) {
          const note = document.createElement('span');
          note.className = 'recent-missing';
          note.textContent = t('File details are no longer available for this batch.');
          row.append(note);
        } else {
          if (sizes && hasSize(sizes.original) && hasSize(sizes.output) && sizes.count > 0) {
            const delta = measuredChange(sizes.original, sizes.output);
            const amounts = document.createElement('span');
            amounts.className = 'recent-measure';
            amounts.dataset.direction = delta.kind;
            const amount = document.createElement('strong');
            amount.textContent = delta.label;
            const basis = document.createElement('span');
            basis.textContent = [t('{before} to {after}', {
              before: isolate(resultBytes(sizes.original)), after: isolate(resultBytes(sizes.output)),
            }), sizes.count < batch.counts?.success ? t('Full files compared · {n}', { n: sizes.count }) : ''].filter(Boolean).join(' · ');
            amounts.append(amount, basis);
            row.append(amounts);
            spoken.push(amount.textContent, basis.textContent);
          }
          const open = document.createElement('button');
          open.type = 'button'; open.className = 'subtle'; open.textContent = t('View batch result');
          open.setAttribute('aria-label', [open.textContent, ...spoken].filter(Boolean).join(' · '));
          open.addEventListener('click', () => openSavedBatch(batch.batchId, open));
          row.append(open);
        }
        byId('saved-batches-list').append(row);
      }
      put('saved-batches-status', result.status?.incomplete ? t('Some saved history could not be read.')
        : result.records.length ? '' : t('No completed batches have been saved yet.'));
    } catch {
      put('saved-batches-status', t('Saved batch results could not be read.'));
    } finally {
      savedBatchesBusy = false;
      byId('saved-batches-refresh').disabled = false;
    }
  }

  async function openSavedBatch(batchId, control) {
    const request = ++savedBatchRequest;
    savedBatchReturnControl = control;
    visible('saved-batches-list', false);
    visible('saved-batch-detail', true);
    visible('saved-batch-metrics', false);
    visible('saved-batch-recovery', false);
    visible('saved-batch-new', false);
    byId('saved-batch-files').replaceChildren();
    for (const id of ['saved-batch-basis', 'saved-batch-output-notice', 'saved-batch-action-status']) put(id, '');
    put('saved-batch-heading', t('Batch results'));
    put('saved-batch-description', t('Loading batch result…'));
    byId('saved-batch-heading').focus();
    try {
      const { result } = await api.getBatchResult({ batchId });
      if (request !== savedBatchRequest) return;
      if (!result || result.batchId !== batchId) throw new Error(t('This saved batch result could not be read.'));
      savedBatchResult = result;
      renderSavedBatchResult();
    } catch {
      if (request === savedBatchRequest) put('saved-batch-description', t('This saved batch result could not be read.'));
    }
  }

  async function openSavedBatchOutput(outputId, control) {
    const owner = savedBatchRequest;
    control.disabled = true;
    try {
      const result = await api.openCompletedOutput({ outputId, action: 'open' });
      if (result?.dispatched !== true) throw new Error(t('Output action was not confirmed.'));
      if (owner === savedBatchRequest) put('saved-batch-action-status', t('Open request sent to your default player.'));
    } catch {
      if (owner === savedBatchRequest) put('saved-batch-action-status', t('This output could not be opened. It may have moved or changed.'));
    } finally {
      control.disabled = false;
    }
  }

  function savedFileNotes(file) {
    const labels = {
      timecode: 'Timecode track and editing link omitted', 'audio-compatibility': 'Check MP3 playback compatibility',
      'source-time': 'Source change time changed', 'color-labels': 'BT.709 color labels applied',
      metadata: 'Descriptive metadata changed', 'default-track': 'Default track changed',
      validation: 'Review verification details', open: 'Open the file from its folder',
      index: 'Output record pending', evidence: 'Verification records incomplete',
      cleanup: 'Temporary work retained for review.',
    };
    const notes = new Set();
    if (file.outcome === 'unknown') notes.add(t('This older record has no warning details.'));
    const advice = recoveryAdvice(file);
    if (advice) notes.add(advice);
    if (file.retained && !file.workFolder) notes.add(t('Temporary work retained for review.'));
    if (file.workFolder) notes.add(workingNote(file));
    for (const notice of file.notices || []) {
      if (notice === 'audio-shift') notes.add(file.earlierMs
        ? t('Audio moved {ms} ms earlier', { ms: file.earlierMs }) : t('Audio timing changed'));
      else if (labels[notice] && !(notice === 'cleanup' && file.workFolder)) notes.add(t(labels[notice]));
    }
    return [...notes].join(' · ');
  }

  function renderSavedBatchResult() {
    const result = savedBatchResult;
    if (!result) return;
    put('saved-batch-heading', batchResultTitle(result));
    put('saved-batch-description', [laneName(result.operation), batchResultDate(result.at),
      result.counts ? t('{n} selected at Start', { n: result.selectedCount }) : ''].filter(Boolean).join(' · '));
    visible('saved-batch-new', true);
    renderSavedBatchNewAction();
    if (!Array.isArray(result.rows)) {
      visible('saved-batch-recovery', true);
      put('saved-recovery-title', result.firstName
        ? [t('First selected file'), isolate(result.firstName)].join(' · ') : t('Check before retrying'));
      put('saved-recovery-advice', t('Check the output folder. Keep your originals and leave temporary files untouched. Nothing restarts automatically.'));
      put('saved-batch-basis', t(result.phase === 'interrupted'
        ? 'The earlier app session ended during this batch. Final results could not be confirmed.'
        : 'This batch ended without a complete saved result.'));
      return;
    }
    const { count, original: before, output: after, available } = historyTotals(result.rows);
    visible('saved-batch-metrics', true);
    byId('saved-batch-metrics').dataset.sizes = String(available);
    byId('saved-batch-detail').dataset.review = String(Boolean(result.reviewCount || result.counts.failed));
    put('saved-batch-time', duration(result.elapsedSeconds));
    put('saved-batch-original', hasSize(before) ? resultBytes(before) : '—');
    put('saved-batch-output', hasSize(after) ? resultBytes(after) : '—');
    put('saved-batch-change', hasSize(before) && hasSize(after) ? measuredChange(before, after).label : '—');
    put('saved-batch-basis', [batchResultCounts(result.counts),
      count && count !== result.rows.length
        ? t('{n} comparable full files. Trimmed, skipped, failed, cancelled and unmeasured files are excluded from size totals.', { n: count })
        : ''].filter(Boolean).join(' · '));
    put('saved-batch-output-notice', result.rows.some(row => row.status === 'success' && row.outputName && !row.outputAccess)
      ? t('Open output is available only while this app session holds the verified file access.') : '');
    const states = { success: 'Saved', failed: 'Failed', blocked: 'Blocked before Start', skipped: 'Skipped',
      cancelled: 'Cancelled', unprocessed: 'Unprocessed' };
    const rows = [];
    for (const file of result.rows) {
      const row = document.createElement('li'), detail = document.createElement('div');
      const source = document.createElement('bdi');
      source.textContent = file.name;
      const status = document.createElement('p');
      status.className = 'hint';
      const verdict = Object.hasOwn(recoveryLabels, file.outcome) ? recoveryLabels[file.outcome]
        : file.outcome === 'saved-with-warning' ? 'Saved with warning' : states[file.status] || 'Unprocessed';
      const notes = savedFileNotes(file);
      status.textContent = [t(verdict), fileWallTime(file), file.scope === 'trim' ? t('Trimmed') : ''].filter(Boolean).join(' · ');
      row.dataset.state = file.status;
      row.dataset.review = String(Boolean(notes));
      if (notes) status.className += ' status-conflict';
      detail.append(source, status);
      if (notes) {
        const note = document.createElement('p');
        note.className = 'result-advice';
        note.textContent = notes;
        detail.append(note);
      }
      if (file.outputName) {
        const name = document.createElement('p'), output = document.createElement('bdi');
        name.className = 'hint';
        output.textContent = file.outputName;
        name.append(output); detail.append(name);
      }
      if (hasSize(file.outputBytes) && file.outcome !== 'unknown') {
        const bytes = document.createElement('p');
        bytes.className = 'hint';
        bytes.textContent = file.scope === 'full' && hasSize(file.originalBytes)
          ? t('{original} original → {output} verified output · {change}', { original: isolate(resultBytes(file.originalBytes)),
            output: isolate(resultBytes(file.outputBytes)), change: measuredChange(file.originalBytes, file.outputBytes).label })
          : t('{output} verified output', { output: isolate(resultBytes(file.outputBytes)) });
        detail.append(bytes);
      }
      row.append(detail);
      if (file.outputAccess?.outputId) {
        const open = document.createElement('button');
        open.type = 'button'; open.className = 'subtle'; open.textContent = t('Open output');
        open.addEventListener('click', () => openSavedBatchOutput(file.outputAccess.outputId, open));
        row.append(open);
      }
      rows.push(row);
    }
    byId('saved-batch-files').replaceChildren(...rows);
  }

  function renderSavedBatchNewAction() {
    const lane = savedBatchResult?.operation;
    const busy = laneBusy(lane);
    byId('saved-batch-new').disabled = busy;
    const live = aggregateSnapshot?.workspaces?.[lane];
    byId('saved-batch-new').textContent = !busy ? t('Choose files for another batch')
      : live && live.phase !== 'running' ? t(stageLabel(live, lane))
      : t('{operation} is running', { operation: laneName(lane) });
  }

  byId('result-recovery-history').addEventListener('click', () => {
    const batchId = snapshot.batchId;
    if (!batchId || !terminalPhases.has(snapshot.phase)) return;
    savedBatchResult = null;
    activateWorkspace('history');
    void openSavedBatch(batchId, byId('saved-batches-refresh'));
  });
  byId('saved-batches-refresh').addEventListener('click', loadSavedBatches);
  byId('saved-batch-back').addEventListener('click', () => {
    savedBatchRequest++;
    savedBatchResult = null;
    visible('saved-batch-detail', false);
    visible('saved-batches-list', true);
    (savedBatchReturnControl?.isConnected === false ? byId('saved-batches-refresh') : savedBatchReturnControl)?.focus();
    savedBatchReturnControl = null;
  });
  byId('saved-batch-new').addEventListener('click', () => {
    const lane = savedBatchResult?.operation;
    if (!lane || laneBusy(lane)) return;
    showOperation(lane);
    return chooseOperationSource(typeof api.chooseInputFiles === 'function' ? 'files' : 'input', true);
  });

  const workspaceTabList = byId('workspace-tabs');
  workspaceTabList.addEventListener('focusout', event => {
    // Keep the roving focus stop during manual navigation. On exit, only the
    // selected tab should be reachable when tabbing back from either side.
    if (!workspaceTabList.contains(event.relatedTarget)) setWorkspaceTabStop(activeWorkspace);
  });
  for (const [index, name] of primaryWorkspaces.entries()) {
    const tab = byId(`tab-${name}`);
    tab.addEventListener('click', () => activateWorkspace(name));
    tab.addEventListener('keydown', event => {
      const count = primaryWorkspaces.length;
      const rtl = document.querySelector('html')?.getAttribute('dir') === 'rtl';
      const direction = rtl ? -1 : 1;
      const positions = { ArrowRight: (index + count + direction) % count, ArrowLeft: (index + count - direction) % count,
        Home: 0, End: count - 1 };
      if (Object.hasOwn(positions, event.key)) {
        event.preventDefault();
        workspaceNavigationRevision++;
        const next = primaryWorkspaces[positions[event.key]];
        setWorkspaceTabStop(next);
        byId(`tab-${next}`).focus();
      } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activateWorkspace(name); }
    });
  }
  for (const name of ['history', 'settings', 'help']) byId(`tab-${name}`).addEventListener('click', () => activateWorkspace(name, true));
  function renderPreviousSummary() {
    const previous = byId('previous-job-result');
    if (!previous.hidden && previous.dataset.caption) {
      put('previous-job-summary', [previous.dataset.caption, t(previous.open ? 'Hide batch result' : 'View batch result')].join(' · '));
    }
  }
  byId('previous-job-result').addEventListener('toggle', renderPreviousSummary);
  byId('activity-current').addEventListener('click', () => activateWorkspace('jobs', true));
  byId('open-about').addEventListener('click', () => showAbout(byId('app-menu-trigger')));
  byId('help-open-about').addEventListener('click', () => showAbout(byId('help-open-about'), 'help'));
  byId('help-open-history').addEventListener('click', () => activateWorkspace('history', true));
  byId('about-back').addEventListener('click', () => {
    activateWorkspace(aboutReturnWorkspace);
    if (!focusAvailable(aboutReturnControl) && aboutReturnWorkspace === 'settings') {
      if (!focusAvailable(byId('settings-choice'))) focusAvailable(byId('settings-about'));
    }
  });
  byId('about-help').addEventListener('click', () => activateWorkspace('help', true));
  byId('app-settings-discard').addEventListener('click', () => {
    if (!appDefaults || !defaultsDirty || defaultsLoading || defaultsNeedsReload) return;
    for (const [field, id] of Object.entries(defaultFields)) {
      if (field === 'previewExpanded') byId(id).checked = appDefaults.defaults[field] === true;
      else byId(id).value = appDefaults.defaults[field];
    }
    defaultsDirty = false;
    renderDefaultActions();
    renderDefaultsStatus();
    byId('default-full-audio').focus();
  });
  byId('app-menu').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !byId('app-menu').open) return;
    event.preventDefault(); closeAppMenu(); byId('app-menu-trigger').focus();
  });
  document.addEventListener('pointerdown', event => {
    if (byId('app-menu').open && !byId('app-menu').contains(event.target)) closeAppMenu();
  });

  for (const name of ['encode', 'remux']) filesDrawerTrigger(name).addEventListener('click', () => {
    if (activeWorkspace === name && editorOwnsFileList(name)) setFilesDrawer(!filesDrawerExpanded());
  });
  byId('focused-file-clear').addEventListener('click', () => { focusedFileId = null; renderFocusedFile(); });
  byId('review-selected').addEventListener('click', () => {
    const review = byId('selected-review'); review.open = !review.open;
    if (review.open && checkingFiles()) renderSelectedReview();
    else syncReviewDisclosure();
    if (review.open) review.querySelector('summary').focus();
  });
  function syncReviewDisclosure() {
    const open = byId('selected-review').open;
    byId('review-selected').setAttribute('aria-expanded', String(open));
    put('review-selected', aggregateSnapshot && open ? t('Back to files')
      : t(aggregateSnapshot ? 'Review selection ({count})' : 'Review selected files ({count})',
        { count: byId('selected-review-list').dataset.count || '0' }));
  }
  byId('selected-review').addEventListener('toggle', () => {
    if (byId('selected-review').open && checkingFiles()) renderSelectedReview();
    else syncReviewDisclosure();
    if (!byId('selected-review').open && byId('selected-review').contains(document.activeElement)) focusAvailable(byId('review-selected'));
  });
  byId('selected-review').addEventListener('keydown', event => {
    if (event.key === 'Escape' && byId('selected-review').open) {
      event.preventDefault();
      byId('selected-review').open = false;
      syncReviewDisclosure();
      focusAvailable(byId('review-selected'));
    }
  });
  for (const name of ['encode', 'remux']) byId(`workspace-${name}`).addEventListener('keydown', event => {
    if (!event.defaultPrevented && event.key === 'Escape' && !compactEncode() && activeWorkspace === name && editorOwnsFileList(name) && filesDrawerExpanded() && !activeHelp) {
      event.preventDefault(); setFilesDrawer(false, true);
    }
  });
  byId('view-jobs').addEventListener('click', () => activateWorkspace('jobs', true));
  byId('jobs-open-encode').addEventListener('click', () => activateWorkspace(currentOperation(), true));
  // These actions affect stored choices or unsaved work. Give focus to
  // Cancel, keep both drafts on dismissal and recheck availability on OK.
  const resetDialog = byId('reset-options');
  let resetRequest = null;
  function cancelReset() {
    resetRequest = null;
    closeWorkbenchDialog(resetDialog);
  }
  function confirmReset(opener, heading, warning, label, action) {
    if (!studioEnabled()) return action();
    if (resetRequest || opener.disabled) return;
    resetRequest = { opener, action };
    put('reset-heading', t(heading));
    put('reset-warning', t(warning));
    put('reset-confirm', t(label));
    openWorkbenchDialog(resetDialog, opener, byId('reset-cancel'));
  }
  resetDialog.addEventListener('close', () => finishWorkbenchDialog(resetDialog));
  resetDialog.addEventListener('cancel', event => { event.preventDefault(); cancelReset(); });
  byId('reset-cancel').addEventListener('click', cancelReset);
  byId('reset-confirm').addEventListener('click', () => {
    const request = resetRequest;
    cancelReset();
    if (request && !request.opener.disabled && activeWorkspace === 'settings') return request.action();
  });
  byId('app-settings-reload').addEventListener('click', () => defaultsDirty
    ? confirmReset(byId('app-settings-reload'), 'Reload stored defaults?', 'Any unsaved changes to the defaults will be lost.',
      'Reload stored defaults', loadAppDefaults)
    : loadAppDefaults());
  byId('app-settings-form').addEventListener('submit', event => { event.preventDefault(); void saveAppDefaults(); });
  byId('app-settings-reset').addEventListener('click', () => confirmReset(byId('app-settings-reset'),
    'Restore factory defaults?', 'This replaces the defaults for new batches. Prepared and running jobs keep their settings.',
    'Restore factory defaults', () => saveAppDefaults(true)));
  for (const [field, id] of Object.entries(batchOperationFields)) byId(id).addEventListener('change', () => {
    if (!editableOperationDraft()) return;
    batchOperationEdits.add(field); setOperationNotice(byId('batch-operation-notice'), null); syncSelection();
  });
  byId('batch-operation-discard').addEventListener('click', () => {
    if (!discardableOperationDraft()) return;
    batchOperationKey = null; renderBatchOperations(); setOperationNotice(byId('batch-operation-notice'), null); syncSelection();
  });
  byId('batch-operation-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!editableOperationDraft() || !batchOperationEdits.size) return;
    if ([...itemRows.values()].some(entry => entry.operationEdits.size)) {
      setOperationNotice(byId('batch-operation-notice'), 'Apply or discard file edits before changing batch defaults. The unsubmitted file edits remain intact.'); return;
    }
    const request = operationRequest(), defaults = snapshot.operationDraft.batchDefaults;
    // Main's batch setter replaces the complete override snapshot. Reconstruct
    // only existing batch-origin values, then patch changed visible fields; do
    // not accidentally convert inherited app defaults into permanent overrides.
    const overrides = existingBatchOverrides(defaults);
    for (const field of batchOperationEdits) overrides[field] = byId(batchOperationFields[field]).value;
    void command(async () => {
      const next = await api.updateBatchOperationDefaults({ ...request, overrides }); applySnapshot(next);
      setOperationNotice(byId('batch-operation-notice'), next.phase === 'ready'
        ? 'Batch settings applied. Check which files are ready.'
        : 'Repreparation did not finish ready. Review the current batch error before proceeding.');
    });
  });
  byId('batch-app-defaults-apply').addEventListener('click', () => {
    if (!editableOperationDraft() || hasOperationEdits()) return;
    const choice = byId('batch-app-defaults-choice').value;
    if (!['keep', 'reset'].includes(choice)) { setError(new Error(t('Choose whether to keep or reset file overrides.'))); return; }
    const request = { ...operationRequest(), resetFileOverrides: choice === 'reset' };
    void command(async () => {
      const next = await api.applyAppDefaultsToBatch(request); applySnapshot(next);
      setOperationNotice(byId('batch-operation-notice'), next.phase !== 'ready'
        ? 'Repreparation did not finish ready. Review the current batch error before proceeding.'
        : choice === 'reset' ? 'Saved App Settings applied; file overrides and ranges were reset. Review all statuses.'
          : 'Saved App Settings applied; existing file overrides and ranges were kept. Review all statuses.');
    });
  });
  for (const id of Object.values(defaultFields)) byId(id).addEventListener('change', () => { defaultsDirty = true; renderDefaultActions(); });
  byId('runtime-refresh').addEventListener('click', () => { void loadRuntimeInformation(); });
  byId('history-refresh').addEventListener('click', () => { void loadHistoryPage(true); });
  byId('history-more').addEventListener('click', () => {
    if (!historyNextCursor || historyLoading) return;
    historyCursors[historyPage + 1] = historyNextCursor;
    void loadHistoryPage(false, historyPage + 1);
  });
  byId('history-newer').addEventListener('click', () => { if (historyPage > 0) void loadHistoryPage(false, historyPage - 1); });
  byId('history-clear-selection').addEventListener('click', () => {
    historySelection.clear(); invalidateHistoryExport(); syncHistorySelection();
  });
  byId('history-export').addEventListener('click', () => { void previewHistoryExport(); });
  byId('history-select-export').addEventListener('click', () => { byId('history-export-text').focus(); byId('history-export-text').select(); });

  function chooseEncodeResolution(resolution) {
    const currentDraft = hasCurrentResolutionDraft();
    // Legacy service fixtures can still supply a draft-local choice. The
    // normal workbench also remembers the explicit inline choice for later use.
    if (!currentDraft && typeof api.rememberEncodeResolution !== 'function') {
      workbenchResolutionChoice = resolution;
      renderWorkbenchResolution();
      return;
    }
    const defaults = currentDraft ? snapshot.operationDraft.batchDefaults : null;
    const request = defaults && !automaticEncode() ? operationRequest() : null;
    workbenchResolutionChoice = resolution;
    const background = automaticEncode() && (currentDraft || encodeInspection);
    if (background) {
      nextResolution = resolution;
      invalidatePreview(true);
    }
    return preferenceCommand(async () => {
      try {
        if (encodeInspection) await encodeInspection;
        drainPendingSave(); await saveChain;
        if (typeof api.rememberEncodeResolution === 'function') {
          const saved = await writePreference('resolution', () => api.rememberEncodeResolution({ resolution }));
          rememberedEncodeResolution = workbenchResolutions.has(saved?.encodeResolution) ? saved.encodeResolution : null;
          preferencesNotice = (saved?.notices || []).join(' ');
          renderPreferencesNotice();
        }
        if (!background && request && !drainingEncodePreferences) {
          if (saveFailure) await flushSettings();
          const overrides = existingBatchOverrides(defaults);
          if (resolution === null) delete overrides.resolution;
          else overrides.resolution = resolution;
          const next = await api.updateBatchOperationDefaults({ ...request, overrides });
          applySnapshot(next);
        }
      } finally { if (!background) workbenchResolutionChoice = null; }
    });
  }

  byId('workbench-resolution')?.addEventListener('change', event => {
    const { value, disabled } = event.target;
    if (disabled || !workbenchResolutions.has(value)) { renderWorkbenchResolution(); return; }
    return chooseEncodeResolution(value);
  });
  byId('workbench-resolution-reset').addEventListener('click', () => {
    if (byId('workbench-resolution-reset').disabled) return;
    return chooseEncodeResolution(null)?.then(() => focusAvailable(byId('workbench-resolution')));
  });

  byId('profile').addEventListener('change', () => {
    drainPendingSave(); populateProfileSettings(); invalidatePreview(true); rememberCurrentSettings();
  });
  byId('preset').addEventListener('change', () => { invalidatePreview(true); rememberCurrentSettings(); refreshRecipe(); });
  byId('quality').addEventListener('input', () => {
    const value = byId('quality').valueAsNumber;
    if (finite(value)) byId('quality-slider').value = value;
    put('quality-value', finite(value) ? value : '—'); invalidatePreview(true); rememberCurrentSettings(true); refreshRecipe();
  });
  byId('quality-slider').addEventListener('input', () => {
    byId('quality').value = byId('quality-slider').value;
    put('quality-value', byId('quality').value); invalidatePreview(true); rememberCurrentSettings(true); refreshRecipe();
  });
  for (const id of ['quality', 'quality-slider']) byId(id).addEventListener('change', () => rememberCurrentSettings());
  byId('tested-default').addEventListener('click', () => preferenceCommand(async () => {
    const { value: profileId } = byId('profile');
    await flushSettings();
    const result = await writePreference(profileId, () => api.resetProfile({ profileId }));
    applyPreferences(result, selectedProfile()?.candidateFixedSettings === true ? 'Fixed candidate settings restored.' : selectedVendorProfile()
      ? 'Untested starting values applied to the current profile. You can edit these values.'
      : 'Tested Default applied to the current profile. You can edit these values.', { restoreFolders: !aggregateSnapshot });
    invalidatePreview(true);
  }));
  function applyArchiveQuality(quality, restore = false) {
    const recipe = profileRecipe(), profile = selectedProfile();
    if (!recipe?.available || !profile?.available) throw new Error(recipe?.reason || t('Archive Quality is unavailable on this computer.'));
    if (quality !== undefined) {
      if (!aggregateSnapshot || recipe.id !== 'archive-quality-av1-v1'
          || selectedRecipeId !== recipe.id || !av1ArchiveChoices.some(([, value]) => value === quality)) return;
      return setVideoChoice(recipe.id, byId('preset').value, quality);
    }
    if (aggregateSnapshot && !restore && selectedRecipeId === recipe.id) return useStandard();
    const choice = restore ? recipe : modeChoice(profile, recipe);
    return setVideoChoice(recipe.id, choice.preset, choice.quality);
  }

  function useStandard() {
    const choice = aggregateSnapshot ? modeChoice(selectedProfile()) : currentSettings();
    return setVideoChoice(null, choice.preset, choice.quality);
  }

  function setVideoChoice(recipe, preset, cq) {
    if (selectedRecipeId === recipe && byId('preset').value === preset && byId('quality').valueAsNumber === cq) return;
    selectedRecipeId = recipe;
    byId('preset').value = preset;
    for (const id of ['quality', 'quality-slider']) byId(id).value = cq;
    put('quality-value', cq);
    invalidatePreview(true); rememberCurrentSettings(); refreshRecipe();
    return flushSettings();
  }
  for (const [id, cq] of av1StandardChoices) {
    byId(id).addEventListener('click', () => preferenceCommand(() => {
      if (canOfferAv1Standard()) return setVideoChoice(null, byId('preset').value, cq);
    }));
  }
  byId('archive-quality').addEventListener('click', () => preferenceCommand(() => applyArchiveQuality()));
  byId('restore-archive').addEventListener('click', () => preferenceCommand(() => applyArchiveQuality(undefined, true))
    .then(() => focusAvailable(byId('archive-quality'))));
  for (const [id, cq] of av1ArchiveChoices) {
    byId(id).addEventListener('click', () => preferenceCommand(() => applyArchiveQuality(cq)));
  }
  byId('clear-recipe').addEventListener('click', () => preferenceCommand(useStandard)
    .then(() => { if (!selectedRecipeId) focusAvailable(byId('archive-quality')); }));
  byId('forget-preferences').addEventListener('click', () => confirmReset(byId('forget-preferences'),
    'Forget locations and encoding settings?',
    'Both Encode and Remux will lose their current file lists, selections and edits. Your videos, saved results and batch defaults stay unchanged.',
    'Forget settings', forgetWorkflow));
  byId('include-previous-outputs').addEventListener('change', event => {
    const field = event.target;
    if (field.disabled || selectionSaving || drainingEncodePreferences) {
      field.checked = includePreviousOutputs;
      return;
    }
    const next = field.checked;
    selectionSaving = true;
    selectionMessage = '';
    return preferenceCommand(async () => {
      try {
        drainPendingSave(); await saveChain;
        const result = await api.rememberEncodeSelection({ includePreviousOutputs: next });
        selectionUnavailable = result?.selectionUnavailable === true;
        if (result?.persisted !== true || (result.includePreviousOutputs === true) !== next) {
          selectionMessage = 'Could not save this change. The previous setting still applies.';
          return;
        }
        includePreviousOutputs = next;
        selectionMessage = 'Saved for new Encode batches.';
      } catch {
        selectionMessage = 'Could not save this change. The previous setting still applies.';
      } finally {
        selectionSaving = false;
      }
    });
  });

  const forgetWorkflow = () => preferenceCommand(async () => {
    // Drain pending writes before forgetting, so an older debounce cannot
    // restore locations/settings after the explicit reset has completed.
    drainPendingSave(); await saveChain;
    const result = await writePreference('forget', () => api.forgetPreferences());
    unconfirmedPreferences.clear();
    saveFailure = null;
    applyPreferences(result, 'Remembered locations/settings forgotten. Output provenance and media were preserved.');
    resetEncodeIntake();
    if (aggregateSnapshot) {
      // The main coordinator revokes both sets of folder tokens together.
      // Do not offer an old token from the other tab after its reset.
      intakeViews.clear();
      searches.clear();
      for (const lane of laneKeys) editOperationView(lane, view => {
        view.inputFolder = view.outputFolder = view.preparedFolderPair = null;
        view.includeSubfolders = false;
        view.dirty = view.editing = true;
        view.selectedIds.clear();
        view.reencodeChoices.clear();
        view.batchOperationEdits.clear();
        view.focusedFileId = view.displayedFileId = null;
        view.batchFilter = 'all';
      });
    }
    invalidatePreview();
  });
  byId('clear-inspection-cache').addEventListener('click', () => command(async () => {
    await flushSettings();
    const result = await api.clearInspectionCache();
    preferencesNotice = result?.cleared
      ? 'Inspection cache cleared. Remembered settings, output provenance and media were preserved.'
      : result?.notice || 'Inspection cache could not be cleared.';
    if (result?.cleared && result.notice) preferencesNotice += ` ${result.notice}`;
    renderPreferencesNotice();
  }));
  for (const key of ['all', 'ready', 'attention', 'skipped', 'generated']) {
    byId('library-filter-' + key).addEventListener('click', () => {
      batchFilter = key; previewCollapsed = false; filesDrawerOpen = true; renderItems();
    });
  }
  byId('batch-filter').addEventListener('change', () => {
    batchFilter = byId('batch-filter').value;
    previewCollapsed = false;
    renderItems();
  });
  byId('preview-collapse').addEventListener('click', () => { previewCollapsed = !previewCollapsed; renderItems(); });
  byId('reencode-selected').addEventListener('click', () => command(() => authorizeReencode([...reencodeChoices])));
  function chooseOperationSource(role, afterCompletion = false) {
    return command(async lane => {
      const error = role === 'output'
        ? 'Apply or discard processing edits before choosing another output folder.'
        : 'Apply or discard processing edits before choosing another source folder.';
      if (hasOperationEdits()) throw new Error(t(error));
      const method = role === 'files' ? 'chooseInputFiles' : role === 'input' ? 'chooseInputFolder' : 'chooseOutputFolder';
      const navigation = workspaceNavigationRevision;
      await settleWorkspaceSettings();
      const state = operationSnapshot(aggregateSnapshot ?? snapshot, lane);
      const retain = aggregateSnapshot && !afterCompletion && (role === 'output' || role === 'files')
        && state.phase === 'ready' && state.planId && (state.backgroundEncode || lane === 'remux');
      const before = displayedOperation === lane ? captureOperationView() : operationViews.get(lane);
      const addToGrant = !afterCompletion && role === 'files' && !retain && before?.inputFolder?.picked && state.phase === 'idle';
      const selector = { operation: lane, ...(retain && role === 'files' ? { extendPlanId: state.planId }
        : addToGrant ? { extendInputId: before.inputFolder.id, includeSubfolders: Boolean(before.includeSubfolders) } : {}) };
      const folder = aggregateSnapshot ? await api[method](selector) : await api[method]();
      if (!folder) return false;
      if (retain) intakeViews.set(lane, { ids: new Set(state.items.map(item => item.id)),
        filter: before.batchFilter, focus: before.focusedFileId });
      if (!retain && role !== 'output') {
        intakeViews.delete(lane);
        if (lane === 'encode') resetEncodeIntake();
        else remuxSelection?.reset(true);
      }
      editOperationView(lane, view => {
        view[role === 'output' ? 'outputFolder' : 'inputFolder'] = role === 'output' ? folder : { ...folder, picked: true };
        if (role !== 'output') {
          view.includeSubfolders = false;
          if (lane === 'encode' && !retain) view.batchFilter = 'all';
        }
        view.preparedFolderPair = null;
        view.selectedIds.clear();
        view.reencodeChoices.clear();
        view.editing = true;
        view.dirty = true;
        view.uiError = '';
      });
      if (afterCompletion && workspaceNavigationRevision === navigation) activateWorkspace(lane, true);
      render();
      if (lane === 'remux' && directRemux()) await inspectRemuxSelection();
      if (lane === 'encode' && canLoadEncodeFiles()) await prepareEncodeSelection(lane);
      return true;
    }, { followRemuxCheck: directRemux() && isRemux() });
  }

  byId('welcome-folder').addEventListener('click', () => chooseOperationSource('input'));
  byId('welcome-files').addEventListener('click', () => chooseOperationSource('files'));
  byId('workbench-open-activity').addEventListener('click', () => activateWorkspace('jobs', true));
  const comparisonDialog = byId('compare-edits');
  let proposedEdit = null;
  function comparisonChoice() {
    const advice = snapshot.editComparison;
    if (!automaticEncode() || isRemux() || !editableOperationDraft() || hasOperationEdits() ||
        !advice?.improved.includes(focusedFileId) || byId('profile').disabled) return null;
    const { settings } = advice;
    const profile = profiles().find(row => row.id === settings.profileId);
    if (!profile?.available || !profile.presets.includes(settings.preset) || settings.quality !== 25 ||
        !((profile.id === 'h265-nvidia' && settings.preset === 'p5')
        || (profile.id === 'h265-cpu' && settings.preset === 'slow'))) return null;
    return JSON.stringify([snapshot.planId, snapshot.operationDraft.id, snapshot.operationDraft.revision,
      currentSettings(), focusedFileId, advice]);
  }
  const cancelComparison = () => { proposedEdit = null; closeWorkbenchDialog(comparisonDialog); };
  comparisonDialog.addEventListener('close', () => finishWorkbenchDialog(comparisonDialog));
  comparisonDialog.addEventListener('cancel', event => { event.preventDefault(); cancelComparison(); });
  byId('compare-cancel').addEventListener('click', cancelComparison);
  byId('compare-edit').addEventListener('click', event => {
    proposedEdit = comparisonChoice();
    if (!proposedEdit) return;
    const { settings, matched, total } = snapshot.editComparison;
    put('compare-counts', t('H.265 fits the edits on {matched} of {total} files, including this one.', { matched, total }));
    put('compare-current', describeSettings(currentSettings()));
    put('compare-next', describeSettings(settings));
    openWorkbenchDialog(comparisonDialog, event.currentTarget, byId('compare-cancel'));
  });
  byId('compare-apply').addEventListener('click', () => {
    const checked = proposedEdit && proposedEdit === comparisonChoice();
    cancelComparison();
    if (!checked) return;
    const { profileId, preset, quality } = snapshot.editComparison.settings;
    // Use the ordinary preference and re-preparation path once. Applying a
    // suggestion never starts a job or borrows any permission from the draft.
    drainPendingSave();
    byId('profile').value = profileId;
    populateProfileSettings();
    selectedRecipeId = null;
    byId('preset').value = preset;
    for (const id of ['quality', 'quality-slider']) byId(id).value = quality;
    put('quality-value', quality);
    invalidatePreview(true); rememberCurrentSettings(); refreshRecipe();
    focusAvailable(byId('profile'));
  });

  const replaceDialog = byId('replace-sources');
  let replaceRequest = null;
  const cancelReplace = () => {
    replaceRequest = null;
    closeWorkbenchDialog(replaceDialog);
  };
  replaceDialog.addEventListener('close', () => finishWorkbenchDialog(replaceDialog));
  replaceDialog.addEventListener('cancel', event => { event.preventDefault(); cancelReplace(); });
  byId('replace-cancel').addEventListener('click', cancelReplace);
  byId('replace-confirm').addEventListener('click', () => {
    const request = replaceRequest;
    cancelReplace();
    if (!request || request.lane !== currentOperation() || snapshot.operationDraft?.id !== request.draftId
        || request.revision !== snapshot.operationDraft.revision || isBusy()) return;
    return chooseOperationSource('input');
  });
  byId('choose-input').addEventListener('click', () => {
    if (aggregateSnapshot && snapshot.phase === 'ready' && snapshot.operationDraft && snapshot.items?.length
        && !hasOperationEdits() && (automaticEncode() || isRemux())) {
      replaceRequest = { lane: currentOperation(), draftId: snapshot.operationDraft.id, revision: snapshot.operationDraft.revision };
      openWorkbenchDialog(replaceDialog, byId('choose-input'), byId('replace-cancel'));
      return;
    }
    return chooseOperationSource('input');
  });
  byId('add-input-files').addEventListener('click', () => chooseOperationSource('files'));
  byId('choose-output').addEventListener('click', () => chooseOperationSource('output'));
  byId('include-subfolders').addEventListener('change', () => {
    if (manualSelection() && snapshot.phase === 'ready') intakeViews.set(displayedOperation, {
      ids: new Set(snapshot.items.map(item => item.id)), filter: batchFilter, focus: focusedFileId,
    });
    includeSubfolders = byId('include-subfolders').checked;
    invalidatePreview();
    if (directRemux() && isRemux()) return command(inspectRemuxSelection, { followRemuxCheck: true });
    if (canLoadEncodeFiles()) return command(prepareEncodeSelection);
  });
  function resetEncodeIntake() {
    intakeViews.delete('encode');
    encodeSelection?.begin(includePreviousOutputs);
    clearTimeout(encodeSettingsTimer);
    encodeSettingsTimer = null;
    updateEncodeSettings = false;
    nextResolution = undefined;
  }

  function canLoadEncodeFiles() {
    return automaticEncode() && inputFolder?.id && outputFolder?.id
      && inputFolder.available !== false && outputFolder.available !== false && settingsValid();
  }

  // Coalesce slider input and profile changes. Do not initiate a new folder
  // read on launch, navigation, cancellation or a late preference response.
  function queueEncodeSettings() {
    clearTimeout(encodeSettingsTimer);
    encodeSettingsTimer = null;
    const canUpdate = () => updateEncodeSettings && !waitingForRemuxCheck() && canLoadEncodeFiles() && !drainingEncodePreferences
      && !encodeInspection && !viewPendingCommands() && !hasOperationEdits() && !cancelPending
      && keepsEncodeDraft(snapshot, preparedFolderPair, encodeFolders());
    if (!canUpdate()) return;
    encodeSettingsTimer = setTimeout(() => {
      encodeSettingsTimer = null;
      if (canUpdate()) return command(prepareEncodeSelection);
    }, 220);
  }

  async function prepareEncodeSelection(lane) {
    if (lane !== 'encode' || isRemux()) return;
    if (!settingsValid() || !inputFolder?.id || !outputFolder?.id || inputFolder.available === false || outputFolder.available === false) throw new Error(t('Choose both folders and valid encoding settings.'));
    if (hasOperationEdits()) throw new Error(t('Apply or discard pending processing edits before preparing encoder settings.'));
    const folders = encodeFolders();
    const retainedDraft = intakeViews.get('encode');
    const resolution = workbenchResolutionChoice ?? rememberedEncodeResolution;
    const requestedResolution = nextResolution;
    const settings = currentSettings();
    const expected = preparedFolderPair;
    const automatic = automaticEncode();
    updateEncodeSettings = false;
    if (!automatic) rememberCurrentSettings();
    await flushSettings();
    // Autosave can rotate the originating plan ID while preserving its draft.
    const latest = operationSnapshot(aggregateSnapshot ?? snapshot, lane);
    const draft = latest.operationDraft;
    const keepDraft = keepsEncodeDraft(latest, expected, folders);
    if (automatic && !keepDraft && !retainedDraft && (latest.phase !== 'ready' || !latest.planId)) {
      encodeSelection.begin(includePreviousOutputs);
    }
    const edits = {};
    if (keepDraft && requestedResolution !== undefined) {
      edits.batchOverrides = existingBatchOverrides(draft.batchDefaults);
      if (requestedResolution === null) delete edits.batchOverrides.resolution;
      else edits.batchOverrides.resolution = requestedResolution;
    }
    let done;
    if (automatic) encodeInspection = new Promise(resolve => { done = resolve; });
    try {
      const next = keepDraft
        ? await api.reprepareEncodingSettings({ planId: latest.planId, draftId: draft.id, revision: draft.revision, settings, ...edits })
        : await api.prepareBatch({ ...folders, settings, ...(!retainedDraft && resolution !== null ? { batchOverrides: { resolution } } : {}) });
      const accepted = operationSnapshot(next, lane);
      if (nextResolution === requestedResolution) {
        nextResolution = undefined;
        if (keepDraft || accepted?.operationDraft?.batchDefaults?.values?.resolution === resolution) workbenchResolutionChoice = null;
      }
      if (!keepDraft) editOperationView(lane, view => {
        view.preparedFolderPair = accepted?.phase === 'ready' && accepted.operationDraft?.id
          ? { ...folders, draftId: accepted.operationDraft.id } : null;
      });
      applySnapshot(next);
      if (!automatic && activeWorkspace === 'encode' && snapshot.phase === 'ready') {
        byId('batch-heading').scrollIntoView({ block: 'start', container: 'nearest' });
      }
    } finally {
      if (automatic) {
        encodeInspection = null;
        done();
      }
    }
  }
  byId('prepare-batch').addEventListener('click', () => {
    if (automaticEncode() && (!outputFolder?.id || outputFolder.available === false)) return chooseOperationSource('output');
    return command(prepareEncodeSelection);
  });
  function cancelSupersededRemuxCheck() {
    const check = remuxInspection;
    const view = aggregateSnapshot?.workspaces.remux;
    if (!check?.superseded || check.cancel || view?.phase !== 'preparing' || !view.batchId) return;
    // The coordinator broadcasts the new phase before the prepare invoke settles.
    check.cancel = cancelOperation('remux');
  }

  async function inspectRemuxSelection() {
    if (remuxInspection) {
      remuxInspection.superseded = true;
      cancelSupersededRemuxCheck();
      return;
    }
    const check = { superseded: false, cancel: null };
    remuxInspection = check;
    remuxCheckInterrupted = false;
    render();
    try {
      do {
        check.superseded = false;
        check.cancel = null;
        const view = displayedOperation === 'remux' ? captureOperationView() : operationViews.get('remux');
        const source = view?.inputFolder, destination = view?.outputFolder;
        const target = byId('remux-target').value;
        const state = aggregateSnapshot.workspaces.remux;
        if (!source?.id || !destination?.id || source.available === false || destination.available === false
          || !state.remuxSupport?.targets?.includes(target) || busyPhases.has(state.phase) || view.cancelPending) return;
        const folders = { inputFolderId: source.id, outputFolderId: destination.id,
          ...(view.includeSubfolders && source.kind !== 'files' ? { includeSubfolders: true } : {}) };
        let next;
        try {
          next = await api.prepareRemuxBatch({ ...folders, target });
          applySnapshot(next);
        } catch (error) {
          if (!check.superseded) throw error;
        }
        if (check.cancel) await check.cancel;
        if (check.superseded) {
          const settled = displayedOperation === 'remux' ? captureOperationView() : operationViews.get('remux');
          if (settled.cancelSettlementFailure) return;
          continue;
        }
        const accepted = operationSnapshot(next, 'remux');
        remuxCheckInterrupted = ['failed', 'cancelled'].includes(accepted?.phase);
        editOperationView('remux', current => {
          current.preparedFolderPair = accepted?.phase === 'ready' && accepted.operationDraft?.id
            ? { ...folders, draftId: accepted.operationDraft.id } : null;
        });
      } while (check.superseded);
    } catch (error) {
      remuxCheckInterrupted = true;
      throw error;
    } finally {
      remuxInspection = null;
      render();
    }
  }

  byId('remux-target').addEventListener('change', () => {
    remuxTargetChosen = true;
    if (directRemux() && isRemux()) {
      invalidatePreview();
      return command(inspectRemuxSelection, { followRemuxCheck: true });
    }
    render();
  });
  byId('retry-remux-inspection').addEventListener('click', () => {
    if (!directRemux() || !isRemux() || !remuxCheckInterrupted || isBusy()) return;
    return command(inspectRemuxSelection, { followRemuxCheck: true });
  });
  byId('prepare-remux').addEventListener('click', () => command(async lane => {
    if (directRemux()) return;
    if (!inputFolder?.id || !outputFolder?.id || inputFolder.available === false || outputFolder.available === false) throw new Error(t('Choose both folders before preparing Remux.'));
    if (hasOperationEdits()) throw new Error(t('Apply or discard processing edits before preparing a new Remux batch.'));
    const target = byId('remux-target').value;
    const folders = { inputFolderId: inputFolder.id, outputFolderId: outputFolder.id,
      ...(aggregateSnapshot && includeSubfolders && inputFolder.kind !== 'files' ? { includeSubfolders: true } : {}) };
    if (remuxPreviewBlocked() || !remuxTargetAvailable(target)) throw new Error(t('Choose a currently available Remux target.'));
    drainPendingSave(); await saveChain;
    if (byId('remux-target').value !== target || (!aggregateSnapshot || displayedOperation === lane)
      && (remuxPreviewBlocked() || !remuxTargetAvailable(target))) throw new Error(t('Remux target availability or selection changed. Review it before preparing.'));
    const next = await api.prepareRemuxBatch({ ...folders, target });
    const accepted = operationSnapshot(next, lane);
    editOperationView(lane, view => {
      view.preparedFolderPair = accepted?.phase === 'ready' && accepted.operationDraft?.id
        ? { ...folders, draftId: accepted.operationDraft.id } : null;
    });
    applySnapshot(next);
    if (activeWorkspace === 'remux' && snapshot.phase === 'ready') byId('batch-heading').scrollIntoView({ block: 'start', container: 'nearest' });
  }));
  byId('start-batch').addEventListener('click', () => command(async lane => {
    if (dirty || !selectedIds.size || hasOperationEdits() || remuxTargetChanged()) throw new Error(t('Review the batch, prepare the current target, apply or discard processing edits, and select at least one ready file.'));
    const navigation = workspaceNavigationRevision;
    const { known, possible } = selectedEarlierOutputs();
    applySnapshot(await api.startBatch({ planId: snapshot.planId, fileIds: [...selectedIds],
      ...(known.length ? { reencodeFileIds: known } : {}),
      ...(possible.length ? { possibleOutputFileIds: possible } : {}) }));
    if (workspaceNavigationRevision === navigation) {
      activateWorkspace(aggregateSnapshot ? lane : 'jobs');
      if (aggregateSnapshot) byId('monitor-heading').focus();
      else byId('tab-jobs').focus();
    }
  }));
  byId('select-ready').addEventListener('click', () => {
    if (byId('select-ready').disabled) return;
    if (confirmPriorAtStart()) {
      manualSelection().reset(true);
      selectedIds = manualSelection().selected(snapshot.items);
      syncSelection();
      return;
    }
    manualSelection()?.reset(true);
    const generatedIds = (snapshot.items || []).filter(canAuthorize).map(item => item.id);
    return command(() => authorizeReencode(generatedIds, { selectAllReady: true }));
  });
  byId('clear-selection').addEventListener('click', () => {
    manualSelection()?.reset(false);
    selectedIds.clear();
    syncSelection();
  });
  async function cancelOperation(lane) {
    const view = aggregateSnapshot ? aggregateSnapshot.workspaces[lane] : snapshot;
    const pending = !aggregateSnapshot || lane === displayedOperation ? cancelPending : operationViews.get(lane)?.cancelPending;
    if (!view?.batchId || pending) return;
    editOperationView(lane, current => { current.cancelPending = true; current.uiError = ''; });
    render();
    try {
      const next = await api.cancelBatch({ batchId: view.batchId });
      editOperationView(lane, current => { current.cancelSettlementFailure = null; });
      applySnapshot(next);
    } catch (error) {
      editOperationView(lane, current => {
        current.cancelSettlementFailure = { batchId: view.batchId, planId: view.planId };
        current.uiError = error?.message || String(error);
      });
    } finally {
      editOperationView(lane, current => { current.cancelPending = false; });
      render();
    }
  }

  function cancelFromWorkbench(lane) {
    if (lane === 'remux' && remuxInspection) remuxInspection.superseded = false;
    return cancelOperation(lane);
  }
  byId('cancel-batch').addEventListener('click', () => {
    if (!byId('checking-encoders').hidden) retryFocus = workspaceNavigationRevision;
    return cancelFromWorkbench(currentOperation());
  });
  byId('cancel-intake').addEventListener('click', () => cancelFromWorkbench('encode'));
  byId('view-peer-operation').addEventListener('click', () => {
    const peer = laneKeys.find(lane => lane !== displayedOperation && laneBusy(lane));
    if (peer) activateWorkspace(peer, true);
  });
  byId('cancel-peer-operation').addEventListener('click', () => {
    const peer = laneKeys.find(lane => lane !== displayedOperation && laneBusy(lane));
    if (peer) return cancelFromWorkbench(peer);
  });
  byId('result-open-output').addEventListener('click', async () => {
    const outputs = [...itemRows.values()].filter(entry => completedOutputId(entry.item));
    if (surface && !byId('studio-result-dock').hidden && outputs.length) {
      const entry = outputs[0];
      if (entry.outputPending) return;
      const id = snapshot.batchId;
      await dispatchOutputAction(entry, 'reveal');
      if (id === snapshot.batchId && itemRows.get(entry.item.id) === entry) {
        put('result-action-note', entry.outputFailed ? t('The output folder could not be opened. Check the file details.') : '');
        visible('result-action-note', entry.outputFailed);
      }
      return;
    }
    if (outputs.length === 1) return dispatchOutputAction(outputs[0], 'open');
    if (outputs.length > 1) {
      batchFilter = 'all';
      previewCollapsed = false;
      renderItems();
      byId('batch-viewport').focus();
    }
  });
  function returnToEncodeSetup() {
    resetEncodeIntake();
    preparedFolderPair = null;
    selectionPlanId = null;
    selectionDraftId = null;
    selectedIds.clear();
    reencodeChoices.clear();
    batchFilter = 'all';
    previewCollapsed = false;
    filesDrawerOpen = false;
    focusedFileId = null;
    editing = true;
    dirty = true;
    uiError = '';
    activateWorkspace('encode');
    byId('workspace-viewport').scrollTop = 0;
    byId(byId('source-welcome').hidden ? 'choose-input' : 'welcome-folder').focus();
  }

  byId('new-batch').addEventListener('click', () => {
    if (isBusy() || cancelPending) return;
    if (aggregateSnapshot) {
      if (!terminalPhases.has(snapshot.phase)) return;
      if (!isRemux()) return returnToEncodeSetup();
      return chooseOperationSource(typeof api.chooseInputFiles === 'function' ? 'files' : 'input', true);
    }
    preparedFolderPair = null;
    editing = true; dirty = true; selectedIds.clear(); reencodeChoices.clear(); uiError = ''; render();
    activateWorkspace(currentOperation(), true);
    if (!capabilities) command(loadCapabilities);
    byId(isRemux() ? 'remux-heading' : 'setup-heading').scrollIntoView({ block: 'start', container: 'nearest' });
  });

  // The existing Info controls share one anchored card and their real content.
  const helpDisplay = byId('control-help-display');
  const helpAction = byId('control-help-action');
  let activeHelp = null;
  let helpCloseTimer = null;
  let restoringHelpFocus = false;

  function refreshHelpHeading() {
    if (activeHelp) put('control-help-title', activeHelp.summary.getAttribute('aria-label') || t('Encoder control explanation'));
  }

  function positionHelp() {
    if (!activeHelp || !helpDisplay.style || typeof activeHelp.summary.getBoundingClientRect !== 'function') return;
    const anchor = activeHelp.summary.getBoundingClientRect();
    const { width, height } = helpDisplay.getBoundingClientRect();
    const gap = 8, gutter = 12;
    const rtl = document.documentElement.dir === 'rtl';
    const besideLeft = anchor.left - gap - width;
    const besideRight = anchor.right + gap;
    const preferLeft = anchor.left >= window.innerWidth / 2;
    const sideSpace = preferLeft ? besideLeft >= gutter : besideRight + width <= window.innerWidth - gutter;
    const beside = sideSpace && anchor.bottom + gap + height > window.innerHeight - gutter
      && anchor.top - height - gap < gutter;
    const left = beside ? preferLeft ? besideLeft : besideRight : rtl ? anchor.left : anchor.right - width;
    const top = beside ? anchor.top - height / 3
      : anchor.bottom + gap + height <= window.innerHeight - gutter ? anchor.bottom + gap : anchor.top - height - gap;
    helpDisplay.style.left = Math.max(gutter, Math.min(left, window.innerWidth - width - gutter)) + 'px';
    helpDisplay.style.top = Math.max(gutter, Math.min(top, window.innerHeight - height - gutter)) + 'px';
  }

  function closeHelp(restore = false) {
    clearTimeout(helpCloseTimer);
    if (!activeHelp) return;
    const { help, summary, panel } = activeHelp;
    activeHelp.pinned = false;
    activeHelp = null;
    help.open = false;
    summary.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
    restoringHelpFocus = true;
    if (typeof helpDisplay.hidePopover === 'function') helpDisplay.hidePopover();
    helpDisplay.hidden = true;
    if (restore) focusAvailable(summary);
    restoringHelpFocus = false;
  }

  function showHelp(entry) {
    clearTimeout(helpCloseTimer);
    if (activeHelp !== entry) {
      closeHelp();
      const owner = advancedDialog.open && advancedDialog.contains(entry.summary) ? advancedDialog : document.body;
      if (helpDisplay.parentElement !== owner) owner.append(helpDisplay);
      activeHelp = entry;
      entry.help.open = true;
      entry.summary.setAttribute('aria-expanded', 'true');
      entry.panel.hidden = false;
      helpDisplay.scrollTop = 0;
      helpAction.hidden = !entry.target;
      refreshHelpHeading();
      helpDisplay.hidden = false;
      if (typeof helpDisplay.showPopover === 'function') helpDisplay.showPopover();
    }
    helpAction.disabled = !entry.target || entry.target.disabled;
    positionHelp();
  }

  function scheduleHelpClose(entry) {
    clearTimeout(helpCloseTimer);
    helpCloseTimer = setTimeout(() => {
      if (activeHelp === entry && !entry.pinned && !entry.pointerInside
          && document.activeElement !== entry.summary && !helpDisplay.contains(document.activeElement)) closeHelp();
    }, 400);
  }

  for (const help of document.querySelectorAll('.control-help')) {
    const summary = help.querySelector('summary');
    const panel = help.querySelector('.help-panel');
    panel.tabIndex = 0;
    panel.id = help.id + '-content';
    panel.hidden = true;
    helpDisplay.insertBefore(panel, helpAction);
    summary.setAttribute('aria-controls', 'control-help-display');
    summary.setAttribute('aria-haspopup', 'dialog');
    summary.setAttribute('aria-expanded', 'false');
    const targetId = help.getAttribute('data-help-target');
    const entry = { help, summary, panel, target: targetId ? byId(targetId) : null, pinned: false, pointerInside: false };
    // A settings refresh can slide a help button under a stationary
    // pointer. A card should open only in response to deliberate input.
    summary.addEventListener('pointerenter', () => { entry.pointerInside = true; if (!studioEnabled()) showHelp(entry); });
    summary.addEventListener('pointerleave', () => { entry.pointerInside = false; scheduleHelpClose(entry); });
    summary.addEventListener('focusin', () => { if (!restoringHelpFocus && !studioEnabled()) showHelp(entry); });
    summary.addEventListener('focusout', () => scheduleHelpClose(entry));
    summary.addEventListener('click', event => {
      event.preventDefault();
      if (activeHelp === entry && entry.pinned) closeHelp(true);
      else {
        showHelp(entry); entry.pinned = true;
        if (studioEnabled()) panel.focus();
      }
    });
    summary.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { event.preventDefault(); showHelp(entry); panel.focus(); }
    });
  }

  helpDisplay.addEventListener('pointerenter', () => clearTimeout(helpCloseTimer));
  helpDisplay.addEventListener('pointerleave', () => { if (activeHelp) scheduleHelpClose(activeHelp); });
  helpDisplay.addEventListener('focusout', () => { if (activeHelp) scheduleHelpClose(activeHelp); });
  byId('close-control-help').addEventListener('click', () => closeHelp(true));
  helpAction.addEventListener('click', () => {
    const target = activeHelp?.target;
    closeHelp();
    if (!focusAvailable(target)) return;
    if (typeof target.showPicker === 'function') {
      try { target.showPicker(); } catch { /* Key navigation remains available on the focused control. */ }
    } else if (target.tagName.toLowerCase() === 'button') target.click();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !activeHelp) return;
    event.preventDefault();
    closeHelp(true);
  });
  document.addEventListener('pointerdown', event => {
    if (activeHelp && !activeHelp.help.contains(event.target) && !helpDisplay.contains(event.target)) closeHelp();
  });
  window.addEventListener('resize', positionHelp);
  document.addEventListener('scroll', positionHelp, { capture: true, passive: true });
  const elapsedTimer = setInterval(renderElapsed, 1000);
  byId('native-settings-details').addEventListener('toggle', () => {
    if (byId('native-settings-details').open) void command(loadNativeState);
  });
  byId('native-profile').addEventListener('change', nativeProfileChanged);
  byId('native-mode').addEventListener('change', () => { nativeQualityChanged(); render(); });
  byId('native-device').addEventListener('change', render);
  byId('native-settings-fields').addEventListener('input', render);
  byId('native-settings-fields').addEventListener('change', render);
  byId('native-refresh').addEventListener('click', () => command(async () => showNativeState(await api.refreshNativeBackends())));
  byId('native-qualify').addEventListener('click', () => command(checkNativeSettings));
  bindWorkbenchDialogs();
  window.addEventListener('beforeunload', () => { drainPendingSave(); clearInterval(elapsedTimer); clearTimeout(recipeTimer); unsubscribe?.(); }, { once: true });
  if (!api) {
    setError(new Error(t('The application bridge is unavailable. Close and reopen FFmpeg Encoder.')));
    put('activity-message', t('Unable to connect to the application.'));
    return;
  }
  let waitingForDefaults = true, startupReady = null;
  unsubscribe = api.onUpdate(next => {
    if (waitingForDefaults && next?.phase === 'ready') {
      if (!startupReady || next.revision >= startupReady.revision) startupReady = next;
    } else applySnapshot(next);
  });
  const defaultsRead = loadAppDefaults().then(() => {
    waitingForDefaults = false;
    applySnapshot(startupReady);
  });
  if (locale && typeof api.getLanguage === 'function' && typeof api.saveLanguage === 'function') {
    const field = byId('app-language');
    let previousLanguage = locale.current();
    locale.bindSelect(field);
    locale.subscribe(status => {
      if (status.language === previousLanguage) return;
      previousLanguage = status.language;
      refreshLabels();
      refreshHelpHeading();
      const profile = selectedProfile();
      if (profile) {
        updateQualityLabels(profile);
        updateProfileDescription(profile);
      }
      if (appearanceSaving) put('appearance-status', t('Saving your theme…'));
      else if (byId('appearance-error').hidden) renderAppearanceStatus();
      if (!defaultsLoading && !defaultsNeedsReload) renderDefaultsStatus();
      refreshRecipe();
      if (historyLoaded) renderHistoryRows();
      if (historyPageStatus && !historyLoading) renderHistoryPageStatus();
      if (historyRecord) renderHistoryRecord(historyRecord);
      if (historyExportNotice) renderHistoryExportNotice();
      if (savedBatchResult) renderSavedBatchResult();
      if (runtimeInfo) showRuntimeInformation(runtimeInfo);
      render();
    });
    field.addEventListener('change', () => { put('language-status', ''); });
    field.disabled = false;
    void locale.connect({
      load: api.getLanguage,
      save: async language => {
        try {
          const next = await api.saveLanguage({ language });
          if (locale.current() === language) {
            put('language-status', next?.persistence?.persisted
              ? t('The application language is saved on this device.')
              : t('A saved language preference could not be confirmed.'));
          }
          return next;
        } catch (error) {
          if (locale.current() === language) put('language-status', t('A saved language preference could not be confirmed.'));
          throw error;
        }
      }
    });
  }
  void loadAppearance();
  command(async () => {
    const initial = await api.getSnapshot();
    await defaultsRead;
    applySnapshot(initial);
    await initializeEncoders();
  });
  // Absent on ordinary/default and Windows main: no visible controls without opt-in.
  if (typeof api.getWorkbenchSession === 'function') void api.getWorkbenchSession().then(state => {
    if (!state?.enabled) return;
    if (state.recoveryOnly === true) {
      const group = document.createElement('section');
      const notice = document.createElement('p'); notice.textContent = t('New ordinary session discards this batch and completed-output access. No work is replayed.');
      const button = document.createElement('button'); button.textContent = t('New ordinary session'); button.disabled = true;
      ordinaryRecovery = button;
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true; button.restarting = true;
        try { await api.selectWorkbenchSession('restart-ordinary'); }
        catch (error) { notice.textContent = [t(error.message), t('Close and relaunch if cleanup cannot complete.')].join(' '); button.restarting = false; }
      });
      group.appendChild(notice); group.appendChild(button); document.body.appendChild(group);
      render(); return;
    }
    const group = document.createElement('section');
    const notice = document.createElement('p'); notice.textContent = state.notice; group.appendChild(notice);
    const buttons = [];
    developerSessionChoices = { buttons, selected: state.selected, replaceClosed: state.replaceClosed === true, pending: false };
    for (const [kind, label] of [['ordinary', 'Ordinary encoding'], ['full-copy', 'Experimental whole-file 720p / copied AAC'], ...(state.resizeRangeAvailable === true ? [['resize-range', 'Experimental precise 720p range / FLAC']] : []), ...(state.resizeRange1440Available === true ? [['resize-range1440', 'Experimental precise 1440p to 720p range / FLAC']] : [])]) {
      const button = document.createElement('button'); button.textContent = label; button.disabled = state.selected === kind;
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        developerSessionChoices.pending = true; render();
        try { await api.selectWorkbenchSession(kind); }
        catch (error) {
          notice.textContent = error.message;
          developerSessionChoices.pending = false;
          // Acquisition may have retired the old owner. Read its actual status; never silently fall back.
          try { const current = await api.getWorkbenchSession(); developerSessionChoices.selected = current.selected; } catch {}
          render();
        }
      });
      buttons.push({button, kind}); group.appendChild(button);
    }
    document.body.appendChild(group); render();
  }).catch(() => {});
})();
