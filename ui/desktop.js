'use strict';

// Local, disposable view state. Only the renderer adapter can request a
// canonical recipe or commit an edit. No paths, process handles or raw IPC.
(() => {
  // Replayable projections of one service lane. Keys come from main, never
  // from a displayed filename, focus, filter, or a row's screen position.
  const batchModel = (() => {
    const finite = Number.isFinite;
    const hasSize = value => Number.isSafeInteger(value) && value > 0;
    const checking = new Set(['encoder-input-check', 'evidence-collection', 'output-validation', 'source-check', 'publication']);
    const working = entry => entry && (entry.status === 'running' || entry.status === 'validating');

    function filePosition(view, item) {
      if (!item) return null;
      const ids = ['running', 'cancelling'].includes(view.phase) && view.queuedFileIds?.length ? view.queuedFileIds : (view.items || []).map(row => row.id);
      const index = ids.indexOf(item.id);
      return index >= 0 ? { index: index + 1, total: ids.length } : null;
    }

    function estimatedOutputBytes(progress) {
      if (progress.stage !== 'encoding' || !hasSize(progress.bytes)
        || !finite(progress.seconds) || progress.seconds < 2
        || !finite(progress.duration) || progress.duration < progress.seconds) return null;
      const estimate = Math.round(progress.bytes * progress.duration / progress.seconds);
      return hasSize(estimate) ? estimate : null;
    }

    function progressView(view, stopping = false) {
      const { phase, items = [], preparation, progress: event } = view;
      const preparing = phase === 'preparing' || (phase === 'cancelling' && Boolean(preparation));
      const cancelling = stopping || phase === 'cancelling';
      const running = phase === 'running';
      const fileId = preparing ? preparation?.fileId : event?.fileId;
      const reported = fileId ? items.find(row => row.id === fileId) : null;
      const active = !preparing && (running || cancelling) && (working(reported) ? reported : items.find(working));
      // A final update for file A can arrive alongside the first running
      // snapshot for B. Do not assign A's position, ETA or phase to B.
      const stale = active && fileId && fileId !== active.id;
      const item = active || reported || ((running || preparing) && items.find(row => row.status === 'pending')) || null;
      let progress = {};
      if (!cancelling && preparing && preparation) {
        progress = { fileId, percent: preparation.total > 0 ? preparation.resolved / preparation.total * 100 : null };
      } else if (!cancelling && running && !stale && event) {
        progress = event;
        // A leading audio packet can advance FFmpeg's time before the first
        // picture, then jump back. Keep bytes, hide the premature clock and
        // give the encoder one media second to warm up before showing ETA.
        if (event.stage === 'encoding' && view.operation !== 'remux' && !event.ended
            && Number.isSafeInteger(event.frame) && event.frame >= 0) {
          if (!event.frame) progress = { ...event, seconds: null, percent: null, fps: null, speed: null, etaSeconds: null };
          else if (event.frame === 1 || event.seconds < 1) progress = { ...event, etaSeconds: null };
        }
      }
      const processing = cancelling || checking.has(progress.stage) || (running && active?.status === 'validating');
      const moving = running && !processing;
      const percent = !processing && finite(progress.percent) ? Math.min(100, Math.max(0, progress.percent)) : null;
      const position = filePosition(view, item);
      return { item, position, progress, preparing, processing, moving, percent };
    }

    function measurements(view, lane, progress, processing) {
      const active = view.phase === 'running' && !processing;
      // Matroska may report only a header until some packets have flushed.
      const estimating = active && lane === 'encode' && (!progress.stage || progress.stage === 'encoding');
      const estimate = estimating && progress.bytes >= 256 * 1024 ? estimatedOutputBytes(progress) : null;
      const remaining = progress.etaSeconds;
      const durationUnknown = finite(progress.seconds) && progress.seconds >= 2
        && (!finite(progress.duration) || progress.duration <= 0);
      return { active, estimating, estimate, remaining, durationUnknown };
    }

    function measuredFileSizes(item) {
      const original = item.summary?.sizeBytes, output = item.outputDisposition?.bytes;
      return item.status === 'success' && item.outputDisposition?.published === true && item.outcome !== 'unknown'
        && hasSize(original) && hasSize(output) ? { original, output } : null;
    }

    // Use the same denominator on the completion screen and after reopening
    // History. Unknown scope and trimmed media cannot count as compression.
    function fullFileTotals(rows, isFull, sizes) {
      let count = 0, original = 0, output = 0;
      for (const row of rows) {
        if (row.status !== 'success' || row.outcome === 'unknown' || !isFull(row)) continue;
        const pair = sizes(row);
        if (!hasSize(pair?.original) || !hasSize(pair.output)) continue;
        original += pair.original;
        output += pair.output;
        count++;
      }
      const available = hasSize(original) && hasSize(output);
      return { count, original: available ? original : null, output: available ? output : null, available };
    }

    function historyTotals(rows) {
      return fullFileTotals(rows, row => row.scope === 'full',
        row => ({ original: row.originalBytes, output: row.outputBytes }));
    }

    const liveTotals = (rows, isFull) => fullFileTotals(rows, isFull, measuredFileSizes);
    return Object.freeze({ filePosition, estimatedOutputBytes, progressView, measurements,
      measuredFileSizes, liveTotals, historyTotals });
  })();

  // Settings are part of the existing window. Moving a control between
  // sections preserves the same form element and pending preference writes.
  function settingsSurface({ byId, visible, back, about, history, t, put, setDisabled, leaveFolders }) {
    const names = ['appearance', 'language', 'defaults', 'folders', 'privacy'];
    const choice = byId('settings-choice');
    const navigation = names.map(name => byId('settings-' + name));
    const pages = names.map(name => byId('options-' + name));
    let current = 0;
    for (const id of ['settings-titlebar', 'settings-nav', 'settings-compact', 'places-current',
      'app-settings-discard', 'about-description', 'about-support']) visible(id, true);
    visible('legacy-settings-title', false);
    for (const id of ['appearance-language', 'language-status']) byId('language-choice').append(byId(id));
    byId('privacy-clear').append(byId('clear-inspection-cache'));
    byId('remembered-workflow').open = true;
    byId('app-language').setAttribute('size', '8');

    function select(n, focus = false) {
      const button = navigation[n];
      if (!button) return;
      if (current !== n && names[current] === 'folders') leaveFolders();
      current = n;
      choice.value = names[n];
      for (const [k, pane] of pages.entries()) {
        navigation[k].setAttribute('aria-current', n === k ? 'page' : 'false');
        navigation[k].tabIndex = n === k ? 0 : -1;
        pane.hidden = n !== k;
      }
      byId('workspace-viewport').scrollTop = 0;
      if (focus) button.focus();
    }
    for (const [n, button] of navigation.entries()) {
      button.addEventListener('click', () => select(n));
      button.addEventListener('keydown', event => {
        const last = names.length - 1;
        const next = { ArrowUp: n ? n - 1 : last, ArrowDown: n === last ? 0 : n + 1, Home: 0, End: last };
        if (!Object.hasOwn(next, event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        select(next[event.key], true);
      });
    }
    choice.addEventListener('change', () => {
      if (choice.value === 'about') { choice.value = names[current]; about(choice); }
      else select(names.indexOf(choice.value));
    });
    byId('settings-about').addEventListener('click', () => about(byId('settings-about')));
    byId('settings-back').addEventListener('click', back);
    byId('settings-unsaved').addEventListener('click', () => {
      select(names.indexOf('defaults')); byId('default-full-audio').focus();
    });
    byId('settings-history').addEventListener('click', () => history(false));
    for (const id of ['settings-report','about-report']) byId(id).addEventListener('click', () => history(true));
    select(current);

    function refresh({ dirty, input, output, canDiscard }) {
      visible('settings-unsaved', dirty);
      setDisabled(byId('app-settings-discard'), !canDiscard);
      put('workflow-heading', t('Files and folders'));
      put('places-input', input || t('No folder selected'));
      put('places-output', output || t('No folder selected'));
      put('remembered-heading', t('Remembered encoding settings'));
      put('remembered-details', t('Forgetting locations and settings clears both file lists. Saved videos and history stay on this PC.'));
    }
    return Object.freeze({ refresh });
  }

  function expertEditor({ byId, t, isolate, describe, current, commit, close }) {
    const preset = byId('expert-preset'), quality = byId('expert-quality');
    const slider = byId('expert-slider');
    const resolution = byId('expert-resolution'), apply = byId('expert-apply');
    const options = byId('expert-args'), copy = byId('expert-copy');
    const warning = byId('expert-warning'), shortcuts = [30, 32, 36];
    let draft = null, resolved = null, revision = 0;
    const signature = ({ settings, limit }) => JSON.stringify([settings.profileId,
      settings.recipeId, settings.preset, settings.quality, limit]);

    function showWarning(message = '') {
      warning.textContent = message;
      warning.hidden = !message;
    }
    function fill(select, rows, selected) {
      select.replaceChildren();
      for (const [value, text] of rows) {
        const row = document.createElement('option');
        row.value = value;
        row.textContent = text;
        select.append(row);
      }
      select.value = selected;
    }
    function cancel() {
      revision++;
      draft = resolved = null;
      options.textContent = '';
      apply.disabled = copy.disabled = true;
    }
    function read() {
      if (!draft) return null;
      const { profile, limits } = draft;
      const cq = quality.valueAsNumber;
      if (!Number.isInteger(cq) || cq < profile.quality.min || cq > profile.quality.max
          || !profile.presets.includes(preset.value) || !limits.includes(resolution.value)) return null;
      return { settings: { ...draft.settings, preset: preset.value, quality: cq }, limit: resolution.value };
    }
    async function preview() {
      if (!draft) return;
      const request = ++revision;
      resolved = null;
      apply.disabled = copy.disabled = true;
      copy.textContent = t('Copy');
      options.textContent = '';
      const choice = read();
      for (const cq of shortcuts) byId('expert-' + cq).setAttribute('aria-pressed', String(quality.valueAsNumber === cq));
      quality.setAttribute('aria-invalid', String(!choice));
      if (choice) slider.value = quality.value;
      byId('expert-value').textContent = choice ? draft.profile.quality.mode + ' ' + quality.value : '—';
      if (!choice) {
        showWarning(t('Choose a whole number from {min} to {max}.', draft.profile.quality));
        return;
      }
      showWarning();
      try {
        const recipe = await describe(choice.settings);
        if (request !== revision || !draft) return;
        if (!recipe || !Array.isArray(recipe.args) || !recipe.args.length
            || signature({ ...choice, settings: recipe.settings }) !== signature(choice)) throw new Error();
        // Display only the actual encoder contribution. The file-specific
        // filter chain, stream mapping and cut remain in File details.
        const pairs = [];
        for (let i = 0; i < recipe.args.length; i += 2) pairs.push(recipe.args.slice(i, i + 2).join(' '));
        options.replaceChildren(...pairs.map((pair, index) => {
          const group = document.createElement('span');
          group.textContent = (index ? ' ' : '') + pair;
          return group;
        }));
        copy.disabled = false;
        byId('expert-hint').textContent = recipe.qualityMode === 'CQ'
          ? t('Higher CQ values usually produce smaller files with less fine detail.')
          : t('Source and profile determine bit depth.');
        resolved = choice;
        apply.disabled = !draft.available;
        if (!draft.available) showWarning(t('Recipe unavailable on this computer.'));
      } catch {
        if (request === revision && draft) showWarning(t('Choose valid settings to inspect encoder options.'));
      }
    }
    function open(model) {
      cancel();
      const { profile, settings, recipe, limit, resolutions, resolutionLocked, available } = model;
      const device = recipe?.device?.name?.replace(/^NVIDIA (GeForce )?/, '');
      draft = { settings: { ...settings }, limit, profile, available,
        limits: resolutions.map(([value]) => value), recipe };
      byId('expert-heading').textContent = [t('Expert settings'), isolate(profile.codec)].filter(Boolean).join('  /  ');
      byId('expert-profile').textContent = [device ? 'NVIDIA NVENC' : profile.label, device, t(settings.recipeId ? 'Archive Quality' : 'Standard')].filter(Boolean).join('  ·  ');
      fill(preset, profile.presets.map(value => [value, value]), settings.preset);
      fill(resolution, resolutions, limit);
      resolution.disabled = resolutionLocked;
      quality.min = slider.min = profile.quality.min;
      quality.max = slider.max = profile.quality.max;
      quality.value = settings.quality;
      byId('expert-quality-label').textContent = profile.quality.mode + '  (' + quality.min + '–' + quality.max + ')';
      byId('expert-shortcuts').hidden = profile.id !== 'av1-nvidia' || !available;
      return preview();
    }
    for (const control of [preset, resolution]) control.addEventListener('change', preview);
    quality.addEventListener('input', preview);
    slider.addEventListener('input', () => { quality.value = slider.value; return preview(); });
    for (const cq of shortcuts) byId('expert-' + cq).addEventListener('click', () => {
      if (!draft || draft.profile.id !== 'av1-nvidia') return;
      quality.value = cq;
      return preview();
    });
    byId('expert-reset').addEventListener('click', () => {
      if (!draft) return;
      const defaults = draft.settings.recipeId ? draft.recipe : null;
      preset.value = defaults?.preset ?? draft.profile.defaultPreset;
      quality.value = defaults?.quality ?? draft.profile.quality.default;
      return preview();
    });
    for (const id of ['expert-close', 'expert-cancel']) byId(id).addEventListener('click', close);
    apply.addEventListener('click', () => {
      const choice = read();
      if (apply.disabled || !choice || !resolved || signature(choice) !== signature(resolved)) return;
      const live = current();
      if (!live || signature(live) !== signature(draft)
          || (choice.limit !== draft.limit && live.resolutionLocked)) {
        apply.disabled = true;
        showWarning(t('Settings changed. Close Expert and open it again.'));
        return;
      }
      const previous = draft;
      apply.disabled = true;
      close();
      return commit(choice, previous);
    });
    copy.addEventListener('click', async () => {
      if (!resolved || copy.disabled) return;
      const request = revision;
      try {
        await navigator.clipboard.writeText(options.textContent);
        if (request === revision) copy.textContent = t('Copied');
      } catch {
        if (request !== revision) return;
        const range = document.createRange();
        range.selectNodeContents(options);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        options.focus();
        showWarning(t('Press Ctrl+C to copy.'));
      }
    });
    return Object.freeze({ open, cancel });
  }

  // Selection is intent on stable, main-issued file IDs, separate from
  // row focus, viewport and search. Late arrivals follow the last all/none
  // choice. A collision is never resolved just because a file arrived first.
  function sourceSelection({ includePreviousOutputs = true } = {}) {
    // A batch keeps its initial rule until Select all or Clear. Changing a
    // preference later cannot change this batch, even for late arrivals.
    let all = null;
    const manual = new Map();
    return Object.freeze({
      get all() { return all !== false; },
      get leavesPreviousOut() { return all === null && !includePreviousOutputs; },
      begin(include) { includePreviousOutputs = include; all = null; manual.clear(); },
      reset(value) { all = value; manual.clear(); },
      set(id, value) { manual.set(id, value); },
      selected(items) {
        const selected = new Set(), destinations = new Set();
        for (const item of items) {
          const choice = manual.get(item.id);
          const prior = item.origin?.kind === 'generated' || item.origin?.kind === 'legacy';
          const initial = all ?? (includePreviousOutputs || !prior);
          if (item.status === 'ready' ? !(choice ?? initial)
            : item.status !== 'conflict' || !choice) continue;
          const target = (item.outputName || item.id).toLowerCase();
          if (!destinations.has(target)) selected.add(item.id);
          destinations.add(target);
        }
        return selected;
      }
    });
  }
  // A single set of file-owned values is shared with File options. Only the
  // editor can submit the range. The rail is a projection in microseconds,
  // independent of the rounded time on a library row.
  function cutEditor({ byId, t, exactSeconds, secondsText, duration, modify, apply, discard }) {
    const panel = byId('studio-cut'), track = byId('cut-track');
    const from = byId('cut-from'), to = byId('cut-to');
    const start = byId('cut-start'), end = byId('cut-end');
    const expand = byId('cut-expand');
    const reset = byId('cut-full'), save = byId('cut-apply'), undo = byId('cut-discard');
    let current = null;

    function edit(field, value) {
      if (current?.editable && (field === 'full' || !current.missingEnd)) modify(current.entry, field, value);
    }
    function move(event, field) {
      if (!current?.editable || !current.limit) return;
      const value = event.target.valueAsNumber;
      if (!Number.isSafeInteger(value)) return;
      const bounded = field === 'start' ? Math.min(value, current.right - 1) : Math.max(value, current.left + 1);
      edit(field, secondsText(Math.max(0, Math.min(current.limit, bounded))));
    }
    function keyMove(event, field) {
      const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1,
        PageUp: 10, PageDown: -10 }[event.key];
      if (!current?.editable || !current.limit || !direction) return;
      event.preventDefault();
      // One tenth of a second, Shift for a millisecond. Direct entry keeps
      // microsecond precision. The last, fractional frame is reachable.
      const value = event.target.valueAsNumber + direction * (event.shiftKey ? 1000 : 100000);
      move({ target: { valueAsNumber: value } }, field);
    }
    for (const [field, input, slider] of [['start', start, from], ['end', end, to]]) {
      slider.addEventListener('input', event => move(event, field));
      slider.addEventListener('keydown', event => keyMove(event, field));
      input.addEventListener('input', () => edit(field, input.value));
    }
    expand.addEventListener('click', () => {
      const open = expand.getAttribute('aria-expanded') !== 'true';
      expand.setAttribute('aria-expanded', String(open));
      if (open) start.focus();
    });
    reset.addEventListener('click', () => edit('full'));
    save.addEventListener('click', () => { if (current && !save.disabled) apply(current.entry); });
    undo.addEventListener('click', () => { if (current && !undo.disabled) discard(current.entry); });
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !undo.hidden && !undo.disabled) { event.preventDefault(); undo.click(); }
      if (event.key === 'Enter' && [start, end].includes(event.target) && !save.hidden && !save.disabled) {
        event.preventDefault(); save.click();
      }
    });

    function draw({ entry, request, editable, canDiscard, audio, blocked }) {
      panel.hidden = !request;
      if (!request) { current = null; return; }
      const controls = entry.operationControls, whole = controls.mode.value === 'full';
      const limit = Number.isSafeInteger(entry.item.rangeLimitUs) && entry.item.rangeLimitUs > 0
        ? entry.item.rangeLimitUs : null;
      const changed = entry.operationEdits.has('range');
      let left = 0, right = limit, problem = '';
      if (!whole) {
        try {
          left = exactSeconds(controls.start.value, 'Start') ?? 0;
          right = exactSeconds(controls.end.value, 'End') ?? limit;
          if (!controls.start.value.trim() && !controls.end.value.trim()) problem = t('Enter at least one range boundary, or choose Full.');
          else if (right !== null && right <= left) problem = t('Range end must be later than its start.');
          else if (limit && (right > limit || left >= limit)) problem = t('Latest range end: {time} s.', { time: secondsText(limit) });
        } catch (error) { problem = error.message; }
      }
      const fresh = current?.entry !== entry || current?.key !== entry.operationKey;
      if (current?.entry !== entry) expand.setAttribute('aria-expanded', 'false');
      const missingEnd = !limit && entry.item.missingVideoEnd === true;
      const note = byId('cut-unavailable');
      note.hidden = !missingEnd;
      note.textContent = missingEnd ? t('Trimming is unavailable because the exact video duration is unknown.') : '';
      // Keep an existing request readable until the user chooses Full or
      // discards an edit. A change of focus cannot change the interval.
      if (missingEnd) expand.setAttribute('aria-expanded', String(!whole));
      // While a cut is dirty the exact fields stay open. Apply and
      // Discard replace the expander until the decision has been made.
      expand.hidden = missingEnd || changed;
      byId('cut-fields').hidden = missingEnd && whole;
      current = { entry, limit, missingEnd, editable: editable && !blocked, left, right, key: entry.operationKey };
      for (const [field, slider, input, value] of [['start', from, start, left], ['end', to, end, right]]) {
        const exact = whole ? '' : controls[field].value;
        if (fresh || input.value !== exact) input.value = exact;
        input.placeholder = field === 'start' ? '0' : secondsText(limit) || t('source end');
        input.disabled = !current.editable || missingEnd;
        input.setAttribute('aria-invalid', String(Boolean(problem)));
        slider.disabled = !current.editable || !limit || Boolean(problem);
        slider.max = String(limit || 1);
        slider.value = String(Math.min(limit || 1, value ?? 1));
        slider.setAttribute('aria-valuetext', secondsText(value) + ' s');
      }
      track.hidden = !limit;
      if (limit) {
        track.style?.setProperty('--from', Math.min(100, left / limit * 100) + '%');
        track.style?.setProperty('--to', Math.min(100, right / limit * 100) + '%');
        if (from.style) from.style.zIndex = left > limit * .98 ? '2' : '';
      }
      const kept = right === null || problem ? '—' : duration((right - left) / 1e6)
        + (secondsText(right - left).includes('.') ? '.' + secondsText(right - left).split('.')[1] : '');
      byId('cut-caption').textContent = t(whole ? 'Full video' : 'Trim');
      // A container duration helps identify the whole recording, but only
      // a verified video limit may drive the handles or fill either boundary.
      const estimate = entry.item.summary?.durationSeconds;
      byId('cut-duration').textContent = whole && !limit && Number.isFinite(estimate) && estimate > 0
        ? '≈ ' + duration(estimate) : kept;
      byId('cut-limit').textContent = t('End excluded');
      byId('cut-limit').title = limit ? t('Latest range end: {time} s.', { time: secondsText(limit) }) : '';
      byId('cut-audio').textContent = audio;
      reset.hidden = whole; reset.disabled = !current.editable;
      save.hidden = undo.hidden = !changed;
      save.disabled = !current.editable || Boolean(problem) || (missingEnd && !whole);
      undo.disabled = !canDiscard;
      const error = problem || (changed ? entry.operationNotice.textContent : '');
      byId('cut-error').textContent = error;
      byId('cut-error').hidden = !error;
    }
    return Object.freeze({ draw });
  }

  // The desktop uses the same controls, dialogs and IDs as the legacy
  // renderer. Reparent once so keyboard order follows the reading order.
  function setupSurface({ byId, t, duration, resultBytes, isolate, outputDimensions }) {
    let mounted = false;
    const attach = (slot, node) => { if (node.parentElement !== slot) slot.append(node); };
    const write = (id, text) => {
      const node = byId(id);
      if (node.textContent !== text) node.textContent = text;
    };
    const show = (id, yes) => { byId(id).hidden = !yes; };
    const join = parts => parts.filter(Boolean).join('  ·  ');
    const leaf = path => path?.split(/[\\/]/).filter(Boolean).pop() || '';
    function sourceName(prefix, relative) {
      const file = leaf(relative);
      const directory = file && relative.slice(0, -file.length).replace(/[\\/]+$/, '');
      write(prefix + '-name', file || t('No files match this filter.'));
      byId(prefix + '-name').title = relative || '';
      write(prefix + '-parent', directory);
      byId(prefix + '-parent').title = directory;
      show(prefix + '-parent', Boolean(directory));
    }
    const displayCodec = value => ({ h264: 'H.264', hevc: 'H.265' })[value] || value?.toUpperCase();
    const numeric = value => Number.isFinite(value) && value > 0;
    function facts(summary) {
      if (!summary) return ['', ''];
      const counts = summary.streamCounts || {};
      const audio = counts.audio > 1 ? t('{count} audio tracks', { count: counts.audio })
        : counts.audio === 1 ? ([summary.audioChannels === 2 ? t('Stereo') : summary.audioChannels === 1 ? t('Mono') : '',
          displayCodec(summary.audioCodec)].filter(Boolean).join(' ') || t('1 audio track')) : t('No audio');
      return [
        join([isolate(duration(summary.durationSeconds)), numeric(summary.sizeBytes) && isolate(resultBytes(summary.sizeBytes)),
          outputDimensions(summary), numeric(summary.frameRate) && isolate(Number(summary.frameRate.toFixed(3)) + ' fps')]),
        join([displayCodec(summary.codec), summary.bitDepth && t('{depth}-bit', { depth: summary.bitDepth }), audio,
          counts.subtitle > 0 && t(counts.subtitle === 1 ? '{count} subtitle' : '{count} subtitles', { count: counts.subtitle })])
      ];
    }

    function arrange({ reviewing, encode, ready, menu }) {
      if (!mounted) {
        const panel = byId('setup-panel'), resolution = byId('workbench-resolution').parentElement;
        const grid = resolution.parentElement;
        const heading = byId('setup-heading').parentElement.parentElement;
        byId('studio-dimensions').append(byId('workbench-resolution-geometry'));
        byId('studio-limit').append(resolution);
        grid.append(byId('toggle-encoder-settings'));
        for (const id of ['archive-quick', 'av1-standard-quick']) heading.append(byId(id));
        heading.append(byId('open-batch-options'));
        const workspace = byId('workspace-encode');
        workspace.insertBefore(byId('encode-batch-slot'), panel);
        const selector = byId('studio-selection').parentElement;
        const preview = byId('preview-list');
        const list = byId('batch-panel');
        list.insertBefore(byId('studio-counts'), preview.nextSibling || null);
        list.insertBefore(byId('library-filters'), byId('studio-counts').nextSibling || null);
        selector.insertBefore(byId('studio-selection'), selector.firstChild);
        mounted = true;
      }
      attach(byId(encode ? 'studio-details' : 'remux-detail-slot'), byId('show-file-details'));
      show('remux-info', !encode && reviewing);
      attach(byId('studio-footer'), byId('preview-actions'));
      show('studio-settings', menu);
      show('studio-footer', reviewing && ready);
      show('studio-totals', reviewing && ready);
      show('studio-search', reviewing);
      show('studio-delivery', encode);
      if (!reviewing || !encode) {
        write('show-file-details', t('File details'));
        show('studio-cut', false); show('studio-source', false);
        write('studio-output', ''); write('studio-suffix', ''); write('studio-extension', ''); write('studio-overrides', '');
        byId('studio-output').title = byId('studio-suffix').title = byId('studio-extension').title = '';
      }
    }

    function describe({ entry, request, editable, defaults, pending, audioField, visibleAudio, device, edited }) {
      show('studio-source', Boolean(entry));
      const model = device?.name?.replace(/^NVIDIA (?:GeForce )?/i, '');
      write('studio-device', join([model, edited && t('Edited')]));
      show('studio-device', Boolean(model || edited));
      byId('studio-device').title = join([device?.name, device?.driver]);
      const audio = byId('studio-audio');
      audio.value = defaults?.[audioField] || '';
      audio.disabled = !editable || pending || !defaults;
      write('studio-audio-label', t(audioField === 'rangeAudioPolicy' ? 'Audio · trim' : 'Audio · full'));
      byId('studio-file-options').disabled = !request;
      const name = leaf(entry?.item.outputName), dot = name.lastIndexOf('.');
      // Show the complete generated suffix even on long prior encodes.
      // Split only at a real boundary present in the proposed output.
      const original = leaf(entry?.item.name), sep = original.lastIndexOf('.');
      const stem = sep > 0 ? original.slice(0, sep) : original;
      const match = dot > stem.length && stem && name.startsWith(stem + '_')
        && /^_[A-Za-z0-9-]+$/.test(name.slice(stem.length, dot));
      const split = match ? stem.length : dot;
      write('studio-output', split > 0 ? name.slice(0, split) : name);
      write('studio-suffix', match ? name.slice(split, dot) : '');
      write('studio-extension', dot > 0 ? name.slice(dot) : '');
      byId('studio-output').title = entry?.item.outputName || '';
      byId('studio-suffix').title = byId('studio-extension').title = byId('studio-output').title;
      write('studio-overrides', request?.origins?.audioPolicy === 'file' ? join([t('File override'), visibleAudio]) : '');
      if (!entry) return;
      const { item } = entry;
      const [line1, line2] = facts(item.summary);
      sourceName('studio', item.name);
      write('studio-status', entry.status.textContent);
      byId('studio-status').dataset.state = item.status;
      write('studio-facts', line1);
      write('studio-codecs', line2);
      const review = item.encodePreservation;
      const omitting = Boolean(review?.omissionDecisionIds?.length);
      write('show-file-details', t(review ? 'Review timecode' : 'File details'));
      const problem = item.status === 'ready'
        ? omitting && t('This output will omit the timecode track and editing link. You can still undo this choice.')
        : entry.reason.textContent;
      write('studio-reason', problem || '');
      show('studio-reason', Boolean(problem));
    }

    function queue({ count, total, cuts, remux, target, output, needs, hidden }) {
      write('batch-heading', t(total === 1 ? '1 source' : '{count} sources', { count: total }));
      write('clear-selection', t('Clear'));
      write('start-batch', !count ? t(remux ? 'Start Remux' : 'Start encoding') : t(remux ? count === 1 ? 'Remux 1 file' : 'Remux {count} files'
        : count === 1 ? 'Encode 1 file' : 'Encode {count} files', { count }));
      write('studio-queue', join([t('{count} selected', { count }),
        cuts > 0 && t(cuts === 1 ? '1 trim' : '{count} trims', { count: cuts }),
        hidden > 0 && t('{count} hidden', { count: hidden })]));
      write('studio-plan', join([target, leaf(output), needs === 1 ? t('1 needs review') : needs > 0 && t('{count} need review', { count: needs })]));
      byId('studio-plan').title = output || '';
    }
    // Draw the executing plan. Neither the idle editor nor another lane's
    // focused row is authoritative for an active job.
    function monitor({ live, snapshot, stage, position, path, next, media, post }) {
      attach(byId(live ? 'monitor-time' : 'encoding-telemetry'), byId('elapsed-meter'));
      show('monitor-time', live);
      show('monitor-saved', live);
      show('view-jobs', !live);
      show('monitor-folder', live && path);
      show('next-files', live && next.length);
      show('monitor-audio', live && media);
      byId('cancel-bar').dataset.monitor = String(live);
      byId('monitor-panel').dataset.processing = String(post);
      if (!live) return;
      write('monitor-heading', stage);
      write('monitor-folder', leaf(path));
      byId('monitor-folder').title = path || '';
      write('monitor-audio', media);
      const count = snapshot.items.filter(file => file.status === 'success' && file.outputDisposition?.published === true).length;
      const total = position?.total || snapshot.queuedFileIds?.length;
      write('monitor-saved', total ? t('{count} of {total} saved', { count, total }) : '');
      for (const [i, id] of ['next-first', 'next-second'].entries()) {
        const row = byId(id), queued = next[i];
        row.hidden = !queued;
        if (!queued) continue;
        row.children[1].textContent = queued.name;
        row.children[1].title = queued.name;
        row.children[2].textContent = queued.info;
      }
    }

    function results({ foreground, settings, path, hasResults, encode }) {
      attach(byId(foreground ? 'studio-result-dock' : 'results-panel'), byId('result-commands'));
      show('studio-result-dock', foreground);
      show('result-recipe', foreground);
      show('result-folder', foreground && hasResults && path);
      if (!foreground) return;
      write('result-folder', leaf(path));
      byId('result-folder').title = path || '';
      write('result-configuration', settings || '');
      write('result-repeat', t(encode ? 'Encoder settings carry over. File choices reset.' : 'Choose the next files to remux.'));
      write('new-batch', t('New batch'));
      write('result-open-output', t('Open output folder'));
    }
    function remuxFile({ entry, prior, reason, note, audio, included, canChoose }) {
      const item = entry?.item;
      const ready = item?.status === 'ready';
      byId('remux-info').dataset.state = ready ? 'ready' : audio ? 'choice' : 'blocked';
      sourceName('remux', item?.name);
      write('remux-prior', prior || '');
      const summary = item?.summary;
      const streams = item?.remux?.streams || [];
      const labels = new Set(streams.map(s => displayCodec(s.codecName)).filter(Boolean));
      write('remux-meta', join([summary && outputDimensions(summary), summary && isolate(duration(summary.durationSeconds)),
        ...labels, numeric(summary?.sizeBytes) && isolate(resultBytes(summary.sizeBytes))]));
      write('remux-reason', reason);
      write('remux-consequence', note);
      write('remux-membership', item ? t(included ? 'Selected for this batch' : 'Not selected') : '');
      write('remux-output', ready && item.outputName ? t('Output: {name}', { name: isolate(item.outputName) }) : '');
      show('remux-choice', audio);
      show('remux-leave', audio && !audio.approved);
      show('remux-tools', Boolean(item));
      byId('remux-allow').disabled = byId('remux-leave').disabled = !canChoose;
      write('remux-allow', audio ? audio.approved ? t('Remove audio shift choice') :
        t('Allow {milliseconds} ms earlier', { milliseconds: audio.milliseconds }) : '');
    }
    return Object.freeze({ arrange, describe, queue, facts, monitor, results, remuxFile, leaf });
  }

  window.encoderDesktop = Object.freeze({ batchModel, settingsSurface, expertEditor, sourceSelection, cutEditor, setupSurface });
})();
