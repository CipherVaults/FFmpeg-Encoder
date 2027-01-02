'use strict';

// Local, disposable view state. Only the renderer adapter can request a
// canonical recipe or commit an edit. No paths, process handles or raw IPC.
(() => {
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
  function sourceSelection() {
    let all = true;
    const manual = new Map();
    return Object.freeze({
      get all() { return all; },
      reset(value) { all = value; manual.clear(); },
      set(id, value) { manual.set(id, value); },
      selected(items) {
        const selected = new Set(), destinations = new Set();
        for (const item of items) {
          const choice = manual.get(item.id);
          if (item.status === 'ready' ? !(choice ?? all)
            : item.status !== 'conflict' || !choice) continue;
          const target = (item.outputName || item.id).toLowerCase();
          if (!destinations.has(target)) selected.add(item.id);
          destinations.add(target);
        }
        return selected;
      }
    });
  }
  window.encoderDesktop = Object.freeze({ expertEditor, sourceSelection });
})();
