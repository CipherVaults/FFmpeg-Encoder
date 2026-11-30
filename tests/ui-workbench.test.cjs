'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'ui/renderer.js'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const settle = async () => { await new Promise(resolve => setImmediate(resolve)); };

// A small DOM/event fixture executes the complete production renderer without
// Electron, a browser process, native dialogs or media work. This verifies data
// flow and accessibility attributes, not native layout or screen-reader output.
function dom() {
  const ids = new Map();
  let document;
  class Element {
    constructor(tag) { this.tagName = tag.toLowerCase(); this.children = []; this.attributes = {}; this.dataset = {}; this.events = new Map(); this.hidden = false; this.disabled = false; this.checked = false; this._value = undefined; this._text = ''; }
    set id(value) { this._id = value; ids.set(value, this); }
    get id() { return this._id || ''; }
    set textContent(value) { this._text = String(value); this.replaceChildren(); }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set value(value) { this._value = String(value); }
    get value() { return this._value ?? (this.tagName === 'select' ? this.options[0]?.value || '' : this.attributes.value || ''); }
    get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
    get options() { return this.children.filter(child => child.tagName === 'option'); }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'id') this.id = value;
      else if (name === 'class') this.className = value;
      else if (['hidden', 'disabled', 'checked', 'open'].includes(name)) this[name] = true;
      else if (name === 'tabindex') this.tabIndex = Number(value);
      else if (name === 'type') this.type = value;
      else if (name === 'value') this.value = value;
      else if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; if (name === 'value') this._value = undefined; }
    append(...children) { for (const child of children) { child.remove(); child.parentElement = this; this.children.push(child); } }
    insertBefore(child, before) { child.remove(); child.parentElement = this; const index = this.children.indexOf(before); if (index < 0) this.children.push(child); else this.children.splice(index, 0, child); }
    replaceChildren(...children) { for (const child of [...this.children]) child.remove(); this.append(...children); }
    remove() { if (this.parentElement) { if (this.contains(document.activeElement)) document.activeElement = document.body; const siblings = this.parentElement.children; siblings.splice(siblings.indexOf(this), 1); this.parentElement = null; } }
    addEventListener(name, listener) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(listener); }
    async emit(name, values = {}) { const event = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...values }; for (const listener of this.events.get(name) || []) await listener(event); await settle(); return event; }
    async click() { if (!this.disabled) return this.emit('click'); }
    focus() { if (!this.disabled && document.contains(this)) document.activeElement = this; }
    select() { this.selected = true; }
    scrollIntoView() { this.scrolled = true; }
    contains(element) { return element === this || this.children.some(child => child.contains(element)); }
    matches(selector) {
      if (selector.startsWith('.')) return (this.className || '').split(/\s+/).includes(selector.slice(1));
      const match = /^(\w+)?\[([\w-]+)="([^"]+)"\]$/.exec(selector);
      if (match) {
        const attribute = match[2] === 'type' ? this.type : match[2].startsWith('data-')
          ? this.dataset[match[2].slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] : this.getAttribute(match[2]);
        return (!match[1] || this.tagName === match[1]) && attribute === match[3];
      }
      return this.tagName === selector;
    }
    querySelectorAll(selector) { const selectors = selector.split(',').map(value => value.trim()); const result = []; const visit = element => { for (const child of element.children) { if (selectors.some(item => child.matches(item))) result.push(child); visit(child); } }; visit(this); return result; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }
  document = new Element('document');
  document.getElementById = id => ids.get(id) || null;
  document.createElement = tag => new Element(tag);
  const stack = [document];
  const voidTags = new Set(['meta', 'link', 'input', 'br', 'hr', 'img']);
  for (const token of html.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]+>|[^<]+/g)) {
    if (token.startsWith('<!')) continue;
    if (token.startsWith('</')) {
      const name = token.slice(2, -1).trim();
      assert.equal(stack.at(-1).tagName, name, 'balanced HTML element: ' + name);
      stack.pop();
    } else if (token.startsWith('<')) {
      const name = /^<([\w-]+)/.exec(token)[1];
      const element = new Element(name);
      for (const attribute of token.slice(name.length + 1, -1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) element.setAttribute(attribute[1], attribute[2] || '');
      stack.at(-1).append(element);
      if (!voidTags.has(name)) stack.push(element);
    } else stack.at(-1)._text += token;
  }
  assert.equal(stack.length, 1);
  document.body = document.querySelector('body');
  document.activeElement = document.body;
  return { document, byId: id => ids.get(id) };
}

const defaults = () => ({ schema: 1, revision: 4, defaults: { fullAudioPolicy: 'copy', rangeAudioPolicy: 'precision-aac', resolution: 'source', hdrPolicy: 'preserve', remuxTarget: 'matroska', previewExpanded: false }, persistence: { state: 'ready', persisted: true, resetRequired: false }, notices: [] });
const profile = { id: 'h265-cpu', label: 'H.265 CPU', available: true, presets: ['slow', 'medium'], defaultPreset: 'slow', quality: { mode: 'CRF', min: 0, max: 51, default: 25 }, suffix: 'H265-CPU', supportedBitDepths: [8, 10] };

function nativeView() {
  const { NATIVE_PROFILES } = require('../src/backend-adapters.cjs');
  return { revision: 1, fileExecutionReady: false, controls: plain(NATIVE_PROFILES), ownerBlock: null,
    native: { profiles: NATIVE_PROFILES.map(item => ({ profileId: item.id, reason: 'CHOOSE_AND_QUALIFY_CELL' })) },
    devices: [{ id: 'opaque-intel-device', backend: 'qsv', description: 'Injected Intel adapter', driverVersion: '32.0.1.2' }] };
}
test('native panel sends exact frame quantizers and preserves displayed settings after a sample result', async () => {
  const view = nativeView(); let selected;
  const h = await harness({ getNativeBackendState: async () => view,
    selectNativeBackend: async request => { selected = request; return { ...view, revision: 2,
      selection: { selectionId: 'opaque-selection', request, probeVerified: false } }; },
    qualifyNativeBackend: async request => { assert.deepEqual(plain(request), { selectionId: 'opaque-selection', revision: 2 });
      return { ...view, revision: 3, selection: { selectionId: request.selectionId, request: selected, probeVerified: true } }; } });
  h.byId('native-settings-details').open = true; await h.byId('native-settings-details').emit('toggle');
  h.byId('native-profile').value = 'h264-qsv'; await h.byId('native-profile').emit('change');
  h.byId('native-mode').value = 'cqp'; await h.byId('native-mode').emit('change');
  for (const [key, value] of [['i', '22'], ['p', '25'], ['b', '28']]) h.byId(`native-qp-${key}`).value = value;
  await h.byId('native-qualify').click();
  assert.deepEqual(plain(selected.settings.quality), { i: 22, p: 25, b: 28 }); assert.equal(selected.settings.mode, 'cqp');
  assert.equal(h.byId('native-qp-b').value, '28'); assert.match(h.byId('native-status').textContent, /sample check passed.*File encoding remains unavailable/);
  assert.equal(h.byId('profile').options.length, 1); assert.equal(h.calls.some(call => call.name === 'startBatch'), false);
});
test('blank native CQP fields get no IPC and native activity locks controls with a cancel path', async () => {
  const h = await harness({ getNativeBackendState: async () => nativeView(), selectNativeBackend: async () => { throw new Error('Must not be called'); } });
  h.byId('native-settings-details').open = true; await h.byId('native-settings-details').emit('toggle');
  h.byId('native-profile').value = 'h264-qsv'; await h.byId('native-profile').emit('change');
  h.byId('native-mode').value = 'cqp'; await h.byId('native-mode').emit('change'); h.byId('native-qp-i').value = '';
  await h.byId('native-qualify').click(); assert.equal(h.calls.some(call => call.name === 'selectNativeBackend'), false);
  h.update({ revision: 50, batchId: 'native-operation', phase: 'native-checking', items: [], counts: {} });
  assert.equal(h.byId('native-settings-fields').disabled, true); assert.equal(h.byId('native-refresh').disabled, true);
  assert.equal(h.byId('cancel-batch').disabled, false); assert.equal(h.byId('cancel-batch').textContent, 'Cancel check');
});
test('a different displayed native profile cannot inherit a previous exact-settings success on reopen', async () => {
  let current = nativeView();
  const h = await harness({ getNativeBackendState: async () => current,
    selectNativeBackend: async request => (current = { ...current, revision: 2, selection: { selectionId: 'opaque', request } }),
    qualifyNativeBackend: async () => (current = { ...current, revision: 3, selection: { ...current.selection, probeVerified: true } }) });
  h.byId('native-settings-details').open = true; await h.byId('native-settings-details').emit('toggle');
  h.byId('native-profile').value = 'h264-qsv'; await h.byId('native-profile').emit('change'); await h.byId('native-qualify').click();
  assert.match(h.byId('native-status').textContent, /sample check passed/);
  h.byId('native-profile').value = 'h265-qsv'; await h.byId('native-profile').emit('change');
  await h.byId('native-settings-details').emit('toggle');
  assert.equal(h.byId('native-profile').value, 'h265-qsv'); assert.match(h.byId('native-status').textContent, /displayed settings are not checked/);
  assert.doesNotMatch(h.byId('native-status').textContent, /sample check passed/);
});
test('a cancelled native attempt refreshes its revision and permits a deliberate second check', async () => {
  let current = nativeView(), attempts = 0; const revisions = [];
  const h = await harness({ getNativeBackendState: async () => current,
    selectNativeBackend: async request => { assert.equal(request.revision, current.revision); revisions.push(request.revision);
      return (current = { ...current, revision: current.revision + 1, selection: { selectionId: 'opaque-' + attempts, request } }); },
    qualifyNativeBackend: async () => { attempts++; current = { ...current, revision: current.revision + 1,
      selection: { ...current.selection, probeVerified: attempts > 1 }, lastOutcome: { status: 'untested', reason: 'CANCELLED' } };
      if (attempts === 1) throw Object.assign(new Error('Check cancelled'), { code: 'CANCELLED' }); return current; } });
  h.byId('native-settings-details').open = true; await h.byId('native-settings-details').emit('toggle');
  h.byId('native-profile').value = 'h264-qsv'; await h.byId('native-profile').emit('change');
  await h.byId('native-qualify').click(); assert.match(h.byId('native-status').textContent, /CANCELLED/);
  await h.byId('native-qualify').click(); assert.deepEqual(revisions, [1, 3]); assert.equal(attempts, 2);
  assert.match(h.byId('native-status').textContent, /sample check passed/);
});

test('native backend discovery is explanatory and cannot silently populate an enabled profile', async () => {
  const h = await harness({ getCapabilities: async () => ({ profiles: [profile], versions: {}, backendDiscovery: {
    profiles: [{ encoder: 'hevc_amf', state: 'unavailable', reason: 'MISSING_DEVICE' },
      { encoder: 'av1_qsv', state: 'discovered', reason: 'CHOOSE_AND_QUALIFY_CELL' }], notices: ['Inventory warning'] } }) });
  assert.match(h.byId('capability-list').textContent, /hevc_amf: unavailable.*No matching hardware/);
  assert.match(h.byId('capability-list').textContent, /av1_qsv: discovered.*exact settings still need qualification/);
  assert.equal(h.byId('profile').options.length, 1);
  assert.match(h.byId('capability-list').textContent, /Inventory warning/);
});

async function harness(overrides = {}, { narrow = false, subscribe } = {}) {
  const view = dom();
  const calls = [];
  let update;
  const initial = { revision: 1, phase: 'idle', items: [], counts: {}, progress: null };
  const methods = {
    getSnapshot: async () => initial,
    getCapabilities: async () => ({ profiles: [profile], recipes: [], versions: {} }),
    getPreferences: async () => ({ settingsByProfile: {}, inputFolder: null, outputFolder: null, profileId: 'h265-cpu', notices: [] }),
    getAppSettings: async () => defaults(),
    getAppearance: async () => ({ schema: 1, theme: 'dark', persistence: { state: 'default', persisted: false }, notices: [] }),
    saveAppearance: async request => ({ schema: 1, theme: request.theme, persistence: { state: 'saved', persisted: true }, notices: [] }),
    saveAppSettings: async request => ({ ...defaults(), revision: request.revision + 1, defaults: request.defaults }),
    resetAppSettings: async request => ({ ...defaults(), revision: request.revision + 1 }),
    getRuntimeInformation: async () => ({ appVersion: '0.7.0-alpha.1', electron: null, chromium: null, node: 'test-node', platform: 'win32', architecture: 'x64', media: { ffmpeg: { status: 'not-yet-observed', version: null, executable: 'D:\\owned\\ffmpeg.exe' }, ffprobe: { status: 'observed', version: '9.0.1', executable: 'D:\\owned\\ffprobe.exe' } } }),
    getDiagnosticHistory: async () => ({ events: [], nextCursor: null, status: { available: true } }),
    cancelBatch: async () => ({ revision: 99, phase: 'cancelled', items: [], counts: {} }),
    ...overrides,
  };
  const api = { onUpdate: callback => { update = callback; return subscribe ? subscribe(callback) : () => {}; } };
  for (const [name, method] of Object.entries(methods)) api[name] = async (...args) => { calls.push({ name, args: plain(args) }); return method(...args); };
  let layoutListener;
  let clock = 100; const intervals = [];
  const mediaQuery = { matches: narrow, addEventListener: (_name, listener) => { layoutListener = listener; } };
  const window = { encoder: api, addEventListener() {}, matchMedia: () => mediaQuery };
  vm.runInNewContext(renderer, { window, document: view.document, performance: { now: () => clock }, setTimeout: () => 1, clearTimeout() {}, setInterval: callback => { intervals.push(callback); return intervals.length; }, clearInterval() {} }, { filename: 'ui/renderer.js' });
  await settle();
  assert.equal(view.byId('error-banner').textContent, '');
  return { ...view, calls, tick: ms => { clock += ms; for (const callback of intervals) callback(); }, update: value => update(value), setNarrow: value => { mediaQuery.matches = value; layoutListener?.(); } };
}

test('appearance changes real presentation without adopting or altering unsaved processing settings', async () => {
  const h = await harness();
  assert.equal(h.document.querySelector('html').dataset.theme, 'dark');
  await h.byId('tab-settings').click();
  h.byId('default-resolution').value = '720';
  await h.byId('default-resolution').emit('change');
  const before = h.calls.filter(call => !['getAppearance', 'getAppSettings'].includes(call.name)).length;
  h.byId('appearance-theme').value = 'light';
  await h.byId('appearance-theme').emit('change');
  assert.equal(h.document.querySelector('html').dataset.theme, 'light');
  assert.equal(h.byId('default-resolution').value, '720');
  assert.match(h.byId('appearance-status').textContent, /Light theme saved/);
  assert.deepEqual(h.calls.at(-1), { name: 'saveAppearance', args: [{ theme: 'light' }] });
  assert.equal(h.calls.filter(call => !['getAppearance', 'getAppSettings'].includes(call.name)).length, before + 1);
  assert.equal(h.calls.some(call => ['saveAppSettings', 'prepareBatch', 'startBatch'].includes(call.name)), false);
});

test('unconfirmed appearance save preserves the current theme and gives an honest local failure', async () => {
  const h = await harness({ saveAppearance: async () => { throw Object.assign(new Error('Appearance changed on disk.'), { code: 'APPEARANCE_CHANGED' }); } });
  h.byId('appearance-theme').value = 'light'; await h.byId('appearance-theme').emit('change');
  assert.equal(h.document.querySelector('html').dataset.theme, 'dark');
  assert.equal(h.byId('appearance-theme').value, 'dark');
  assert.match(h.byId('appearance-error').textContent, /changed on disk/);
  assert.match(h.byId('appearance-status').textContent, /not saved/);
  assert.equal(h.calls.filter(call => call.name === 'saveAppearance').length, 1);
});

test('appearance rejects an unknown UI value before IPC and applies saved light at startup', async () => {
  const h = await harness({ getAppearance: async () => ({ schema: 1, theme: 'light', persistence: { state: 'saved', persisted: true }, notices: [] }) });
  assert.equal(h.document.querySelector('html').dataset.theme, 'light');
  h.byId('appearance-theme').value = 'system'; await h.byId('appearance-theme').emit('change');
  assert.equal(h.byId('appearance-theme').value, 'light');
  assert.equal(h.calls.some(call => call.name === 'saveAppearance'), false);
  assert.match(h.byId('appearance-error').textContent, /Light or Dark/);
});

test('workbench has unique IDs, matched tab/panel semantics, and no executable renderer content', () => {
  const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(allIds).size, allIds.length);
  const view = dom();
  for (const name of ['encode', 'remux', 'jobs', 'history', 'settings', 'help']) {
    assert.equal(view.byId(`tab-${name}`).getAttribute('role'), 'tab');
    assert.equal(view.byId(`tab-${name}`).getAttribute('aria-controls'), `workspace-${name}`);
    assert.equal(view.byId(`workspace-${name}`).getAttribute('aria-labelledby'), `tab-${name}`);
    assert.equal(view.byId(`workspace-${name}`).hidden, name !== 'encode');
  }
  assert.doesNotMatch(renderer, /innerHTML|insertAdjacentHTML|eval\(/);
});

test('keyboard tab navigation is manual, preserves controls, and never submits a queue action', async () => {
  const h = await harness();
  const profileValue = h.byId('profile').value;
  await h.byId('tab-encode').emit('keydown', { key: 'End' });
  assert.equal(h.document.activeElement, h.byId('tab-help'));
  assert.equal(h.byId('workspace-encode').hidden, false);
  assert.equal(h.calls.filter(call => call.name === 'getRuntimeInformation').length, 0);
  await h.byId('tab-help').emit('keydown', { key: 'Enter' });
  assert.equal(h.byId('workspace-help').hidden, false);
  assert.equal(h.byId('tab-help').getAttribute('aria-selected'), 'true');
  assert.equal(h.byId('tab-encode').tabIndex, -1);
  await h.byId('tab-help').emit('keydown', { key: 'Home' });
  await h.byId('tab-encode').emit('keydown', { key: ' ' });
  assert.equal(h.byId('profile').value, profileValue);
  assert.equal(h.byId('preset').value, 'slow');
  assert.equal(h.byId('quality').value, '25');
  assert.equal(h.calls.some(call => ['prepareBatch', 'startBatch', 'cancelBatch', 'saveSettings'].includes(call.name)), false);
});

// The fixture does not implement native sequential Tab. Feed the DOM focusout
// transition through the source and its ancestors, then inspect the tab stops.
async function workspaceFocusOut(h, from, to) {
  (to || h.document.body).focus();
  for (let current = from; current; current = current.parentElement) {
    const event = await current.emit('focusout', { target: from, relatedTarget: to });
    assert.equal(event.defaultPrevented, false);
  }
}

function workspaceTabStops(h) {
  return h.byId('workspace-tabs').children.filter(tab => tab.tabIndex === 0).map(tab => tab.id);
}

test('workspace tab re-entry restores selected Encode on forward exit without activating Remux', async () => {
  const h = await harness();
  const encode = h.byId('tab-encode'), help = h.byId('tab-help'), remux = h.byId('tab-remux');
  const callsBefore = [...h.calls];
  encode.focus();
  for (const [from, key, to] of [[encode, 'ArrowLeft', help], [help, 'ArrowRight', encode], [encode, 'ArrowRight', remux]]) {
    assert.equal((await from.emit('keydown', { key })).defaultPrevented, true);
    assert.equal(h.document.activeElement, to);
    await workspaceFocusOut(h, from, to);
    assert.deepEqual(workspaceTabStops(h), [to.id], 'an internal focus move retains the roving tab stop');
    assert.equal(encode.getAttribute('aria-selected'), 'true');
    assert.equal(h.byId('workspace-encode').hidden, false);
  }
  assert.equal(remux.getAttribute('aria-selected'), 'false');
  assert.equal(h.byId('workspace-remux').hidden, true);
  assert.equal((await remux.emit('keydown', { key: 'Tab' })).defaultPrevented, false);
  const picker = h.byId('choose-input');
  await workspaceFocusOut(h, remux, picker);
  assert.equal(h.document.activeElement, picker, 'restoring re-entry does not pull focus back');
  assert.deepEqual(workspaceTabStops(h), [encode.id]);
  assert.equal(encode.getAttribute('aria-selected'), 'true');
  assert.equal(h.byId('workspace-encode').hidden, false);
  assert.equal(h.byId('workspace-remux').hidden, true);
  assert.deepEqual(h.calls, callsBefore, 'focus-only navigation makes no preload calls');
});

test('workspace tab re-entry restores the newly activated tab on backward exit while a job is running', async () => {
  const h = await harness();
  const encode = h.byId('tab-encode'), remux = h.byId('tab-remux'), help = h.byId('tab-help');
  const item = { id: 'file-1', name: 'Source.mp4', status: 'running', summary: {} };
  h.update({ revision: 2, operation: 'encode', phase: 'running', batchId: 'batch-1', planId: 'plan-1', items: [item], counts: {},
    progress: { fileId: item.id, percent: 17.5, seconds: 2, speed: 1.5 } });
  encode.focus();
  await encode.emit('keydown', { key: 'ArrowRight' });
  assert.equal((await remux.emit('keydown', { key: ' ' })).defaultPrevented, true);
  assert.equal(h.document.activeElement, remux);
  assert.equal(remux.getAttribute('aria-selected'), 'true');
  assert.deepEqual(workspaceTabStops(h), [remux.id]);
  assert.equal(h.byId('workspace-remux').hidden, false);
  const callsBefore = [...h.calls];
  for (const [from, key, to] of [[remux, 'End', help], [help, 'Home', encode]]) {
    assert.equal((await from.emit('keydown', { key })).defaultPrevented, true);
    assert.equal(h.document.activeElement, to);
    await workspaceFocusOut(h, from, to);
    assert.deepEqual(workspaceTabStops(h), [to.id]);
  }
  const back = await encode.emit('keydown', { key: 'Tab', shiftKey: true });
  assert.equal(back.defaultPrevented, false);
  // The tablist is the first focusable group. Leaving the document may have
  // no related target (for example, OS/browser focus rather than a DOM node).
  await workspaceFocusOut(h, encode, null);
  assert.equal(h.document.activeElement, h.document.body);
  assert.deepEqual(workspaceTabStops(h), [remux.id]);
  assert.equal(remux.getAttribute('aria-selected'), 'true');
  assert.equal(h.byId('workspace-remux').hidden, false);
  assert.equal(h.byId('workspace-encode').hidden, true);
  assert.equal(h.byId('workspace-help').hidden, true);
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.equal(h.byId('active-job-progress').value, '17.5');
  assert.deepEqual(h.calls, callsBefore, 'focus-only navigation neither changes the job nor loads another workspace');
  assert.equal(h.calls.some(call => ['prepareBatch', 'prepareRemuxBatch', 'startBatch', 'cancelBatch', 'saveSettings'].includes(call.name)), false);
});

test('running jobs reuse preview nodes, retain live progress across tabs, and keep cancellation available', async () => {
  const h = await harness();
  const item = { id: 'file-1', name: 'Source.mkv', outputName: 'Source_H265-CPU.mkv', status: 'ready', reason: '', summary: {} };
  h.update({ revision: 2, phase: 'ready', batchId: 'batch-1', planId: 'plan-1', settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }, items: [item], counts: {} });
  const row = h.byId('batch-items').children[0];
  assert.equal(h.byId('batch-panel').parentElement, h.byId('encode-batch-slot'));
  h.update({ revision: 3, phase: 'running', batchId: 'batch-1', planId: 'plan-1', settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }, items: [{ ...item, status: 'running' }], counts: {}, progress: { fileId: item.id, percent: 17.5, seconds: 2, speed: 1.5 } });
  assert.equal(h.byId('batch-panel').parentElement, h.byId('jobs-batch-slot'));
  assert.equal(h.byId('batch-items').children[0], row);
  assert.equal(h.byId('profile').disabled, true);
  await h.byId('tab-history').click();
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.match(h.byId('active-job-summary').textContent, /Source\.mkv.*17\.5%/);
  assert.equal(h.byId('active-job-progress').value, '17.5');
  assert.equal(h.byId('tab-encode').disabled, false);
  await h.byId('cancel-batch').click();
  assert.deepEqual(h.calls.find(call => call.name === 'cancelBatch').args, [{ batchId: 'batch-1' }]);
});

test('post-encode stages have accessible indeterminate labels, retained details and working Jobs/cancel navigation', async () => {
  const h = await harness();
  const item = { id: 'file-1', name: 'Source.mkv', outputName: 'Source_H265-CPU.mkv', status: 'running', reason: '', summary: {} };
  const base = { phase: 'running', batchId: 'batch-1', planId: 'plan-1', settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }, items: [item], counts: {} };
  h.update({ ...base, revision: 2, progress: { fileId: item.id, stage: 'encoding', percent: 99, seconds: 2, fps: 30, speed: 1, etaSeconds: 0 } });
  const row = h.byId('batch-items').children[0];
  await h.byId('tab-help').click();
  let revision = 2;
  for (const [stage, label] of [['encoder-input-check', 'Checking encoder input'], ['evidence-collection', 'Checking preservation'],
    ['output-validation', 'Validating output'], ['source-check', 'Checking source'], ['publication', 'Publishing output']]) {
    // Even stale telemetry in a main snapshot cannot fabricate a percentage or
    // ETA for a processing stage. Normal service snapshots omit these values.
    h.update({ ...base, revision: ++revision, items: [{ ...item, status: 'validating' }], progress: { fileId: item.id, stage, percent: 99, seconds: 2, fps: 30, speed: 1, etaSeconds: 0 } });
    assert.equal(h.byId('batch-items').children[0], row);
    assert.match(row.textContent, new RegExp(label));
    assert.equal(row.querySelector('[data-testid="encoding-details"]').hidden, false);
    assert.equal(h.byId('phase-badge').textContent, label);
    assert.match(h.byId('active-job-summary').textContent, new RegExp(`${label}.*Source\\.mkv`));
    assert.doesNotMatch(h.byId('active-job-summary').textContent, /%/);
    assert.equal(h.byId('active-job-summary').getAttribute('role'), null);
    assert.equal(h.byId('active-job-summary').getAttribute('aria-live'), null);
    assert.match(h.byId('current-job-announcement').textContent, new RegExp(`${label}.*Source\\.mkv`));
    for (const progress of ['encode-progress', 'active-job-progress']) {
      assert.equal(h.byId(progress).getAttribute('value'), null); assert.equal(h.byId(progress).value, '');
      assert.match(h.byId(progress).getAttribute('aria-label'), new RegExp(label));
      assert.match(h.byId(progress).getAttribute('aria-valuetext'), /indeterminate/);
    }
    assert.equal(h.byId('progress-label').textContent, label);
    assert.equal(h.byId('percent').textContent, 'Processing');
    assert.equal(h.byId('encoding-telemetry').hidden, true);
    for (const id of ['encoded-time', 'speed', 'fps', 'output-size', 'eta']) assert.equal(h.byId(id).textContent, '—');
    assert.equal(h.byId('cancel-bar').hidden, false); assert.equal(h.byId('cancel-batch').disabled, false);
    assert.equal(h.byId('profile').disabled, true); assert.equal(h.byId('tab-jobs').disabled, false);
  }
  await h.byId('view-jobs').click();
  assert.equal(h.byId('workspace-jobs').hidden, false); assert.equal(h.byId('batch-panel').parentElement, h.byId('jobs-batch-slot'));
  await h.byId('cancel-batch').click();
  assert.deepEqual(h.calls.find(call => call.name === 'cancelBatch').args, [{ batchId: 'batch-1' }]);
});

test('App Settings persist exact visible defaults and revision without modifying Encode controls', async () => {
  const h = await harness();
  await h.byId('tab-settings').click();
  h.byId('default-resolution').value = '1080';
  h.byId('default-preview-expanded').checked = true;
  await h.byId('default-resolution').emit('change');
  assert.equal(h.byId('app-settings-save').disabled, false);
  await h.byId('app-settings-form').emit('submit');
  assert.deepEqual(h.calls.find(call => call.name === 'saveAppSettings').args, [{ revision: 4, defaults: { ...defaults().defaults, resolution: '1080', previewExpanded: true } }]);
  assert.match(h.byId('app-settings-status').textContent, /Revision 5.*Confirmed saved/);
  assert.equal(h.byId('quality').value, '25');
  assert.equal(h.byId('app-settings-save').disabled, true);
  await h.byId('app-settings-reset').click();
  assert.deepEqual(h.calls.find(call => call.name === 'resetAppSettings').args, [{ revision: 5 }]);
  assert.match(h.byId('app-settings-integration-note').textContent, /Saved processing defaults apply to new batches/);
  assert.match(h.byId('app-settings-integration-note').textContent, /File list expansion applies when you prepare a batch/);
});

for (const operation of ['encode', 'remux']) test('stored file expansion applies prospectively to ' + operation + ' plans', async () => {
  const h = await harness({ getAppSettings: async () => ({ ...defaults(), defaults: { ...defaults().defaults, previewExpanded: true } }) }, { narrow: true });
  const items = Array.from({ length: 21 }, (_, index) => ({ id: String(index), name: 'Film ' + index + '.mkv', status: 'ready', summary: {} }));
  const plan = { revision: 2, phase: 'ready', operation, planId: 'first', operationDraft: { id: 'draft-one' }, items, counts: {} };
  if (operation === 'remux') await h.byId('tab-remux').click();
  const trigger = h.byId(operation === 'remux' ? 'remux-files-toggle' : 'files-toggle');
  h.update(plan);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(h.byId('preview-list').hidden, false);
  await trigger.click();
  h.update({ ...plan, revision: 3 });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  h.update({ ...plan, revision: 4, planId: 'same-draft-reprepare' });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  h.update({ ...plan, revision: 5, planId: 'second', operationDraft: { id: 'draft-two' } });
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  await h.byId('tab-settings').click();
  h.byId('default-preview-expanded').checked = false;
  await h.byId('default-preview-expanded').emit('change');
  await h.byId('app-settings-form').emit('submit');
  await h.byId('tab-' + operation).click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  h.update({ ...plan, revision: 6, planId: 'second-reprepared', operationDraft: { id: 'draft-two' } });
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  h.update({ ...plan, revision: 7, planId: 'third', operationDraft: { id: 'draft-three' } });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(h.byId('preview-list').hidden, true);
  assert.equal(h.calls.filter(call => call.name === 'getAppSettings').length, 1);
});

test('a Ready snapshot arriving during startup waits for the saved list preference', async () => {
  let resolveDefaults;
  const defaultsRead = new Promise(resolve => { resolveDefaults = resolve; });
  const items = Array.from({ length: 21 }, (_, index) => ({ id: String(index), name: 'Film ' + index + '.mkv', status: 'ready', summary: {} }));
  const initial = { revision: 2, phase: 'ready', operation: 'encode', planId: 'startup', items, counts: {} };
  const h = await harness({ getAppSettings: () => defaultsRead, getSnapshot: async () => initial }, { narrow: true });
  h.update({ ...initial, revision: 3, planId: 'latest-during-startup' });
  assert.equal(h.byId('batch-panel').hidden, true);
  resolveDefaults({ ...defaults(), defaults: { ...defaults().defaults, previewExpanded: true } });
  await settle();
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'true');
  await h.byId('files-toggle').click();
  h.update({ ...initial, revision: 4, planId: 'latest-during-startup' });
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'false');
});

test('failed or stale default saves retain edits and require explicit reload before retrying', async () => {
  const h = await harness({ saveAppSettings: async () => { throw new Error('Revision conflict'); } });
  await h.byId('tab-settings').click();
  h.byId('default-resolution').value = '720'; await h.byId('default-resolution').emit('change');
  await h.byId('app-settings-form').emit('submit');
  assert.equal(h.byId('default-resolution').value, '720');
  assert.match(h.byId('app-settings-error').textContent, /Revision conflict/);
  assert.equal(h.byId('app-settings-save').disabled, true);
  await h.byId('app-settings-form').emit('submit');
  assert.equal(h.calls.filter(call => call.name === 'saveAppSettings').length, 1);
  await h.byId('app-settings-reload').click();
  assert.equal(h.byId('default-resolution').value, 'source');
  assert.equal(h.byId('app-settings-error').hidden, true);
});

test('Help distinguishes unobserved runtime versions and renders hostile-looking values as text', async () => {
  const h = await harness({ getRuntimeInformation: async () => ({ appVersion: '<script>version text</script>', electron: null, chromium: null,
    node: 'test-node', platform: 'win32', architecture: 'x64', media: { ffmpeg: { status: 'not-yet-observed', version: null, executable: 'D:\\owned\\ffmpeg.exe' }, ffprobe: { status: 'observed', version: '9.0.1' } } }) });
  await h.byId('tab-help').click();
  const text = h.byId('runtime-information').textContent;
  assert.match(text, /ffmpegNot yet observed/);
  assert.match(text, /ffprobe9\.0\.1/);
  assert.match(text, /ElectronNot reported/);
  assert.match(text, /<script>version text/);
  assert.equal(h.byId('runtime-information').querySelectorAll('script').length, 0);
  assert.match(h.byId('runtime-locations').textContent, /D:\\owned\\ffmpeg.exe/);
  assert.equal(h.calls.filter(call => call.name === 'getCapabilities').length, 1, 'Help performs no capability rerun');
});

test('App Settings recovery preserves the corrupt record until explicit reset and keeps edits on workspace changes', async () => {
  const h = await harness({ getAppSettings: async () => ({ ...defaults(), persistence: { state: 'reset-required', persisted: false, resetRequired: true }, notices: ['Unknown stored schema preserved.'] }) });
  await h.byId('tab-settings').click();
  assert.equal(h.byId('app-settings-fields').disabled, true);
  assert.equal(h.byId('app-settings-save').disabled, true);
  assert.equal(h.byId('app-settings-reset').disabled, false);
  assert.match(h.byId('app-settings-status').textContent, /Unknown stored schema preserved/);
  assert.equal(h.calls.some(call => call.name === 'resetAppSettings'), false);
  await h.byId('app-settings-reset').click();
  assert.equal(h.byId('app-settings-fields').disabled, false);
  h.byId('default-resolution').value = '1440'; await h.byId('default-resolution').emit('change');
  await h.byId('tab-jobs').click(); await h.byId('tab-settings').click();
  assert.equal(h.byId('default-resolution').value, '1440');
  assert.equal(h.calls.filter(call => call.name === 'getAppSettings').length, 1);
});

test('delayed incident detail responses cannot replace the record selected more recently', async () => {
  const pending = new Map();
  const h = await harness({
    getDiagnosticHistory: async () => ({ events: ['first', 'second'].map(id => ({ id, at: 123, stage: 'encoding', reason: id, severity: 'info' })), nextCursor: null, status: { available: true } }),
    getDiagnosticRecord: request => new Promise(resolve => pending.set(request.eventId, resolve)),
  });
  await h.byId('tab-history').click();
  const buttons = h.byId('history-items').querySelectorAll('button');
  await buttons[0].click(); await buttons[1].click();
  pending.get('second')({ event: { id: 'second', reason: 'SECOND_SELECTED' }, status: {} }); await settle();
  pending.get('first')({ event: { id: 'first', reason: 'STALE_FIRST' }, status: {} }); await settle();
  assert.match(h.byId('history-record-json').textContent, /SECOND_SELECTED/);
  assert.doesNotMatch(h.byId('history-record-json').textContent, /STALE_FIRST/);
});

test('history failure is visible without changing job state or claiming empty complete history', async () => {
  const h = await harness({ getDiagnosticHistory: async () => ({ events: [], nextCursor: null, persisted: false, status: { available: false, incomplete: true } }) });
  await h.byId('tab-history').click();
  assert.match(h.byId('history-error').textContent, /unavailable/);
  assert.equal(h.byId('history-empty').hidden, true);
  assert.equal(h.byId('profile').disabled, false);
  assert.equal(h.byId('phase-badge').textContent, 'Ready');
});

test('History uses opaque page cursors and ID-only details/export with truthful incomplete capture notices', async () => {
  const events = [0, 1].map(index => ({ id: `event-${index}`, at: 123000 + index, stage: 'encoding', reason: index ? 'SECOND_EVENT' : '<img src=x onerror=bad()>', severity: 'warning' }));
  const h = await harness({
    getDiagnosticHistory: async request => ({ events: [events[request.cursor ? 1 : 0]], nextCursor: request.cursor ? null : 'opaque-main-cursor', status: { available: true, incomplete: true } }),
    getDiagnosticRecord: async request => ({ event: { id: request.eventId, reason: 'JOB_FAILED', message: '<script>private text</script>', stderr: { text: '<img> stderr', truncated: true } }, status: { available: true } }),
    getDiagnosticExportPreview: async request => ({ data: { notice: 'Review before sharing.' }, json: JSON.stringify({ selected: request.eventIds, path: '[PATH_001]' }), status: { available: true } }),
  });
  await h.byId('tab-history').click();
  assert.match(h.byId('history-status').textContent, /Known gaps/);
  assert.equal(h.byId('history-items').querySelectorAll('img').length, 0);
  let checkbox = h.byId('history-items').querySelector('input[type="checkbox"]');
  checkbox.checked = true; await checkbox.emit('change');
  await h.byId('history-items').querySelector('button').click();
  assert.deepEqual(h.calls.find(call => call.name === 'getDiagnosticRecord').args, [{ eventId: 'event-0' }]);
  assert.match(h.byId('history-record-notice').textContent, /tail.*unknown/);
  assert.match(h.byId('history-record-json').textContent, /<script>private text/);
  assert.equal(h.byId('history-record-json').children.length, 0);
  await h.byId('history-more').click();
  assert.deepEqual(h.calls.filter(call => call.name === 'getDiagnosticHistory').at(-1).args, [{ limit: 50, cursor: 'opaque-main-cursor' }]);
  checkbox = h.byId('history-items').querySelector('input[type="checkbox"]');
  checkbox.checked = true; await checkbox.emit('change');
  await h.byId('history-export').click();
  assert.deepEqual(h.calls.find(call => call.name === 'getDiagnosticExportPreview').args, [{ eventIds: ['event-0', 'event-1'] }]);
  assert.equal(h.byId('history-export-panel').hidden, false);
  await h.byId('history-select-export').click();
  assert.equal(h.byId('history-export-text').selected, true);
  await h.byId('history-clear-selection').click();
  assert.equal(h.byId('history-export-panel').hidden, true);
  assert.equal(h.byId('history-export-text').value, '');
});

test('History removes a stale preview when selected records can no longer be exported', async () => {
  const eventId = 'selected-job-failure';
  let available = true;
  const h = await harness({
    getDiagnosticHistory: async () => ({ events: [{ id: eventId, at: 123, stage: 'encoding', reason: 'JOB_FAILED', severity: 'error' }],
      nextCursor: null, status: { available: true } }),
    getDiagnosticExportPreview: async () => available
      ? { data: { notice: 'Review before sharing.' }, json: '{"reason":"JOB_FAILED"}', status: { available: true } }
      : { data: null, json: null, status: { available: true } },
  });
  await h.byId('tab-history').click();
  const selected = h.byId('history-items').querySelector('input[type="checkbox"]');
  selected.checked = true; await selected.emit('change');
  await h.byId('history-export').click();
  assert.equal(h.byId('history-export-panel').hidden, false);
  assert.equal(h.byId('history-export-text').value, '{"reason":"JOB_FAILED"}');
  available = false;
  await h.byId('history-export').click();
  assert.match(h.byId('history-error').textContent, /Redacted preview could not be created/);
  assert.equal(h.byId('history-export-panel').hidden, true);
  assert.equal(h.byId('history-export-text').value, '');
  assert.equal(h.byId('phase-badge').textContent, 'Ready');
  assert.deepEqual(h.calls.filter(call => call.name === 'getDiagnosticExportPreview').map(call => call.args), [
    [{ eventIds: [eventId] }], [{ eventIds: [eventId] }],
  ]);
  assert.equal(h.calls.some(call => ['startBatch', 'cancelBatch'].includes(call.name)), false);
});

const completedId = '21345678-1234-4234-8234-123456789abc';
const completedItem = extra => ({ id: 'published-file', name: 'Source.mkv', outputName: 'Source_H265-CPU.mkv',
  status: 'success', summary: {}, outputDisposition: { published: true, kind: 'published', file: 'D:\\owned\\Source_H265-CPU.mkv' },
  outputAccess: { outputId: completedId }, ...extra });
const completedSnapshot = (items, revision = 2) => ({ revision, phase: 'completed', batchId: 'finished-batch', planId: 'finished-plan',
  settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }, items, counts: { success: items.length } });

test('native generation history formats exact frame quantizers without current inventory or automatic actions', async () => {
  const h = await harness(), previous = { version: 2, kind: 'native-encoder', codec: 'H265', backend: 'qsv', encoder: 'hevc_qsv', preset: 'medium',
    qualityMode: 'CQP', quality: { p: 25, b: 28, i: 22 }, bitDepth: 10, pipelineId: 'software-d3d11-upload-v1', encoderArgs: ['-c:v:0', 'hevc_qsv'],
    appVersion: '0.7.0-alpha.1', createdAt: '2026-10-26T08:00:00.000Z', runtimeVersion: '<img src=x onerror=unsafe()> runtime text' };
  h.update(completedSnapshot([completedItem({ status: 'generated', outputAccess: undefined, outputDisposition: undefined,
    origin: { kind: 'generated', previousGeneration: previous } })]));
  const row = h.byId('batch-items').children[0], summary = row.querySelector('[data-testid="previous-generation"]'), details = row.querySelector('[data-testid="previous-generation-details"]');
  assert.match(summary.textContent, /Intel Quick Sync.*CQP I22\/P25\/B28.*10-bit.*recorded requested settings/);
  assert.doesNotMatch(summary.textContent, /\[object Object\]/); assert.match(details.textContent, /Planned pipeline software-d3d11-upload-v1/);
  assert.match(details.textContent, /no current device or effective-mode proof/); assert.match(details.textContent, /<img src=x/);
  assert.equal(details.querySelectorAll('img').length, 0); assert.equal(row.querySelector('[data-testid="completed-output-open"]'), null);
  assert.equal(h.byId('profile').options.length, 1);
  assert.equal(h.calls.some(call => ['getNativeBackendState', 'qualifyNativeBackend', 'startBatch', 'reencodeOutputs'].includes(call.name)), false);
});
test('native generation history distinguishes AMF I/P and scalar ICQ or QVBR values', async () => {
  const h = await harness();
  for (const [index, backend, qualityMode, quality, expected] of [[0, 'amf', 'CQP', { i: 20, p: 27 }, /AMD AMF.*CQP I20\/P27/],
    [1, 'qsv', 'ICQ', 29, /Intel Quick Sync.*ICQ 29/], [2, 'amf', 'QVBR', 37, /AMD AMF.*QVBR 37/]]) {
    h.update(completedSnapshot([completedItem({ origin: { kind: 'generated', previousGeneration: { version: 2, kind: 'native-encoder', codec: 'H265', backend,
      encoder: backend === 'amf' ? 'hevc_amf' : 'hevc_qsv', preset: 'medium', qualityMode, quality, bitDepth: 10, pipelineId: 'software-d3d11-upload-v1',
      encoderArgs: [], appVersion: '0.7.0-alpha.1', createdAt: '2026-10-26T08:00:00.000Z' } } })], 10 + index));
    const summary = h.byId('batch-items').children[0].querySelector('[data-testid="previous-generation"]'); assert.match(summary.textContent, expected);
    if (qualityMode === 'CQP') assert.doesNotMatch(summary.textContent, /\/B/);
  }
});

test('completed-output controls submit only a receipt token and fixed action, with pending click suppression', async () => {
  let resolveOpen;
  const h = await harness({ openCompletedOutput: request => request.action === 'open'
    ? new Promise(resolve => { resolveOpen = resolve; }) : Promise.resolve({ dispatched: true }) });
  h.update(completedSnapshot([completedItem()]));
  const row = h.byId('batch-items').children[0];
  const open = row.querySelector('[data-testid="completed-output-open"]');
  const reveal = row.querySelector('[data-testid="completed-output-reveal"]');
  assert.equal(open.textContent, 'Open output'); assert.equal(reveal.textContent, 'Show in folder');
  assert.equal(row.querySelector('[data-testid="file-details"]').contains(open), true);
  await open.click(); await open.click(); await reveal.click();
  assert.equal(open.disabled, true); assert.equal(reveal.disabled, true);
  assert.deepEqual(h.calls.filter(call => call.name === 'openCompletedOutput').map(call => call.args), [[{ outputId: completedId, action: 'open' }]]);
  resolveOpen({ dispatched: true }); await settle();
  assert.equal(open.disabled, false); assert.equal(reveal.disabled, false);
  const notice = row.querySelector('[data-testid="completed-output-notice"]');
  assert.match(notice.textContent, /Playback has not been verified/);
  assert.equal(notice.getAttribute('role'), 'status'); assert.equal(notice.getAttribute('aria-live'), 'polite');
  await reveal.click();
  assert.deepEqual(h.calls.filter(call => call.name === 'openCompletedOutput').at(-1).args, [{ outputId: completedId, action: 'reveal' }]);
  assert.equal(notice.textContent, 'Show-in-folder request sent to your file manager.');
});

test('reveal feedback is platform neutral for Linux and Windows output paths', async () => {
  for (const file of ['/owned/Source_H265-CPU.mkv', 'D:\\owned\\Source_H265-CPU.mkv']) {
    const h = await harness({ openCompletedOutput: async () => ({ dispatched: true }) });
    h.update(completedSnapshot([completedItem({ outputDisposition: { published: true, kind: 'published', file } })]));
    const row = h.byId('batch-items').children[0];
    await row.querySelector('[data-testid="completed-output-reveal"]').click();
    assert.equal(row.querySelector('[data-testid="completed-output-notice"]').textContent,
      'Show-in-folder request sent to your file manager.');
    assert.deepEqual(h.calls.filter(call => call.name === 'openCompletedOutput').map(call => call.args),
      [[{ outputId: completedId, action: 'reveal' }]]);
  }
});

test('output failures and issuance warnings are visible text; fulfilled failure is never called success', async () => {
  let result = 'reject';
  const h = await harness({ openCompletedOutput: async () => {
    if (result === 'reject') throw new Error('<img src=x onerror=unsafe()> File changed.');
    return result;
  } });
  h.update(completedSnapshot([completedItem()]));
  const row = h.byId('batch-items').children[0], open = row.querySelector('[data-testid="completed-output-open"]');
  await open.click();
  const notice = row.querySelector('[data-testid="completed-output-notice"]');
  assert.match(notice.textContent, /Could not open.*<img.*File changed/);
  assert.equal(notice.hidden, false); assert.equal(notice.children.length, 0); assert.equal(open.disabled, false);
  result = {};
  await open.click(); assert.match(notice.textContent, /did not confirm/); assert.doesNotMatch(notice.textContent, /request sent/);
  h.update(completedSnapshot([completedItem({ outputAccess: undefined, outputAccessWarning: '<script>Saved; opening unavailable.</script>' })], 3));
  assert.equal(row.querySelector('[data-testid="completed-output-open"]'), null);
  assert.match(notice.textContent, /Saved; opening unavailable/); assert.equal(notice.children.length, 0);
});

test('paths, provenance, diagnostics, skipped and retained files cannot create output actions', async () => {
  const h = await harness({
    getDiagnosticHistory: async () => ({ events: [{ id: 'past-event', reason: 'Completed previously', at: 123, severity: 'info',
      outputAccess: { outputId: completedId } }], nextCursor: null, status: { available: true } }),
    getDiagnosticRecord: async () => ({ event: { outputAccess: { outputId: completedId }, file: 'D:\\existing.mp4', status: 'success' }, status: { available: true } })
  });
  const items = [
    completedItem({ outputAccess: undefined, file: 'D:\\existing.mp4', details: { outputId: completedId } }),
    completedItem({ outputAccess: undefined, origin: { previousGeneration: { encoderArgs: [], outputAccess: { outputId: completedId } } } }),
    ...['skipped', 'failed', 'cancelled', 'running', 'ready', 'generated'].map(status => completedItem({ status })),
    completedItem({ outputDisposition: { kind: 'retained-completed', published: false } }),
    completedItem({ outputDisposition: { kind: 'publication-uncertain', published: null } }),
    completedItem({ outputAccess: { outputId: 'D:\\existing.mp4' } }),
    completedItem({ outputAccess: { outputId: completedId, path: 'D:\\existing.mp4' } }),
  ].map((item, index) => ({ ...item, id: `file-${index}` }));
  h.update(completedSnapshot(items));
  assert.equal(h.document.querySelectorAll('[data-testid="completed-output-open"]').length, 0);
  assert.equal(h.document.querySelectorAll('[data-testid="completed-output-reveal"]').length, 0);
  await h.byId('tab-history').click(); await h.byId('history-items').querySelector('button').click();
  assert.match(h.byId('history-record-json').textContent, /outputId/);
  assert.equal(h.document.querySelectorAll('[data-testid="completed-output-open"]').length, 0);
  assert.equal(h.calls.filter(call => call.name === 'openCompletedOutput').length, 0);
});

test('a stale output response cannot replace the state of a new receipt or removed row', async () => {
  const pending = [];
  const h = await harness({ openCompletedOutput: () => new Promise(resolve => pending.push(resolve)) });
  h.update(completedSnapshot([completedItem()]));
  const row = h.byId('batch-items').children[0];
  await row.querySelector('[data-testid="completed-output-open"]').click();
  const nextId = '31345678-1234-4234-8234-123456789abc';
  h.update(completedSnapshot([completedItem({ outputAccess: { outputId: nextId } })], 3));
  const notice = row.querySelector('[data-testid="completed-output-notice"]');
  assert.equal(notice.textContent, '');
  const nextOpen = row.querySelector('[data-testid="completed-output-open"]');
  await nextOpen.click(); pending[0]({ dispatched: true }); await settle();
  assert.equal(nextOpen.disabled, true); assert.match(notice.textContent, /Requesting the default player/);
  h.update(completedSnapshot([], 4)); pending[1]({ dispatched: true }); await settle();
  assert.equal(h.byId('batch-items').children.length, 0);
  assert.equal(h.byId('error-banner').textContent, '');
});

async function processingHarness({ fileOverrides = [], batchOverrides = {}, refuse = false, failUpdate = false, withFolders = false, invalidateOnSave = false, durationSeconds, rangeLimitUs, narrow = false } = {}) {
  const { OperationDraft } = require('../src/operation-draft.cjs');
  const ids = ['11345678-1234-4234-8234-123456789abc', '22345678-1234-4234-8234-123456789abc'];
  const draft = new OperationDraft({ operation: 'encode', appDefaults: defaults().defaults, appDefaultsRevision: 4 });
  draft.addSources(ids.map(fileId => ({ fileId, identityRevision: 0 })));
  if (Object.keys(batchOverrides).length) draft.setBatchOverrides({ draftId: draft.id, revision: draft.snapshot().revision, overrides: batchOverrides });
  for (const [index, overrides] of fileOverrides.entries()) if (overrides) draft.patchFiles({ draftId: draft.id, revision: draft.snapshot().revision, fileIds: [ids[index]], overrides });
  let stateRevision = 1, plan = 'processing-plan-1', refused = false, encodingSettingsStale = false;
  let settings = { profileId: 'h265-cpu', preset: 'slow', quality: 25 };
  const snapshot = (phase = 'ready') => ({ revision: ++stateRevision, phase, batchId: 'processing-batch', planId: plan,
    settings, encodingSettingsStale, operationDraft: draft.snapshot(), counts: {},
    items: ids.map((id, index) => ({ id, name: `Source ${index + 1}.mkv`, outputName: `Source ${index + 1}_H265-CPU.mkv`, summary: { durationSeconds }, ...(rangeLimitUs === undefined ? {} : { rangeLimitUs }),
      status: encodingSettingsStale ? 'unprocessed' : refused && index === 0 ? 'unsupported' : 'ready',
      reason: encodingSettingsStale ? 'Encoding settings changed. Prepare this draft again before starting.' : refused && index === 0 ? 'This range/audio cell is not yet qualified.' : '' })) });
  const check = request => assert.equal(request.planId, plan);
  const after = () => { plan = `processing-plan-${stateRevision + 1}`; return snapshot(); };
  const h = await harness({
    ...(withFolders ? {
      getCapabilities: async () => ({ profiles: [profile, { ...profile, id: 'h264-cpu', label: 'H.264 CPU' }], recipes: [], versions: {} }),
      getPreferences: async () => ({ settingsByProfile: {}, profileId: 'h265-cpu', notices: [],
        inputFolder: { id: 'input-token', path: 'D:\\owned-input' }, outputFolder: { id: 'output-token', path: 'D:\\owned-output' } }),
      saveSettings: async () => {
        // Main autosave rotates prepared authority but intentionally preserves
        // the draft revision, so unsent renderer edits are not overwritten.
        if (invalidateOnSave) { encodingSettingsStale = true; h.update(after()); }
        return { notices: [] };
      },
      chooseInputFolder: async () => ({ id: 'new-input-token', path: 'D:\\other-owned-input' }),
      chooseOutputFolder: async () => ({ id: 'new-output-token', path: 'D:\\other-owned-output' }),
      prepareBatch: async request => { settings = plain(request.settings); encodingSettingsStale = false; return after(); },
      reprepareEncodingSettings: async request => { request = plain(request); check(request);
        draft.invalidateEncodingSettings({ draftId: request.draftId, revision: request.revision }); settings = request.settings; encodingSettingsStale = false; return after(); },
    } : {}),
    // Electron's bridge serializes renderer data into main's realm. Reproduce
    // that boundary before invoking the real pure main-owned draft module.
    updateFileOperations: async request => { request = plain(request); check(request); if (failUpdate) throw new Error('This draft changed; review it before applying again.');
      const { planId, ...change } = request; draft.patchFiles(change); refused = refuse; return after(); },
    updateBatchOperationDefaults: async request => { request = plain(request); check(request); const { planId, ...change } = request; draft.setBatchOverrides(change); return after(); },
    applyAppDefaultsToBatch: async request => { request = plain(request); check(request); const { planId, ...change } = request;
      draft.applyAppDefaults(change, { defaults: { ...defaults().defaults, resolution: '1440' }, revision: 8 }); return after(); },
  });
  h.setNarrow(narrow);
  h.update(snapshot());
  return { ...h, draft, ids, snapshot, row: index => h.byId('batch-items').children[index],
    control: (index, name) => h.byId('batch-items').children[index].querySelector(`[data-testid="file-operation-${name}"]`) };
}

test('range sliders reflect known duration and preserve exact text until the user moves a boundary', async () => {
  const h = await processingHarness({ durationSeconds: 12.123456, rangeLimitUs: 12123456,
    fileOverrides: [{ range: { startUs: 1234567, endUs: 9123456 } }] });
  assert.equal(h.control(0, 'start-slider').disabled, false);
  assert.equal(h.control(0, 'start-slider').step, '0.001');
  assert.equal(h.control(0, 'end-slider').max, '12.123456');
  assert.equal(h.control(0, 'start').value, '1.234567');
  assert.match(h.control(0, 'start-slider').getAttribute('aria-valuetext'), /Slider approximation .*exact field 1\.234567/);
  h.control(0, 'start-slider').value = '2.345'; await h.control(0, 'start-slider').emit('input');
  assert.equal(h.control(0, 'start').value, '2.345'); assert.equal(h.control(0, 'end').value, '9.123456');
  assert.equal(h.calls.some(call => call.name === 'updateFileOperations'), false);
  await h.row(0).querySelector('form').emit('submit');
  assert.deepEqual(h.calls.find(call => call.name === 'updateFileOperations').args[0].overrides.range,
    { startUs: 2345000, endUs: 9123456 });
});

test('range sliders never clamp exact fields, authorize a crossed interval, or invent a missing duration', async () => {
  const h = await processingHarness({ durationSeconds: 10, rangeLimitUs: 10000000, fileOverrides: [{ range: { startUs: 1000000, endUs: 2000000 } }] });
  h.control(0, 'end').value = '12.987654'; await h.control(0, 'end').emit('input');
  assert.equal(h.control(0, 'end-slider').value, '10'); assert.equal(h.control(0, 'end').value, '12.987654');
  h.control(0, 'start-slider').value = '5'; await h.control(0, 'start-slider').emit('input');
  h.control(0, 'end-slider').value = '4'; await h.control(0, 'end-slider').emit('input');
  await h.row(0).querySelector('form').emit('submit');
  assert.equal(h.calls.some(call => call.name === 'updateFileOperations'), false);
  assert.match(h.control(0, 'notice').textContent, /later than its start/);
  const unknown = await processingHarness({ fileOverrides: [{ range: { endUs: 2000000 } }] });
  assert.equal(unknown.control(0, 'start-slider').disabled, true); assert.equal(unknown.control(0, 'start').disabled, false);
  const full = await processingHarness({ durationSeconds: 10, rangeLimitUs: 10000000 });
  assert.equal(full.control(0, 'start-slider').disabled, true);
  h.update(h.snapshot('running')); assert.equal(h.control(0, 'start-slider').disabled, true);
});

test('range sliders use only main\'s exact range limit, never the rounded inspected duration', async () => {
  // The inspected duration is a rounded description; main's limit is the exact latest end it accepts.
  const h = await processingHarness({ durationSeconds: 10.2, rangeLimitUs: 9999999, fileOverrides: [{ range: { startUs: 1000000, endUs: 2000000 } }] });
  assert.equal(h.control(0, 'end-slider').max, '9.999999'); assert.equal(h.control(0, 'end-slider').disabled, false);
  assert.match(h.row(0).textContent, /Latest range end: 9\.999999 s\./);
  // Without main's limit, or with anything but a positive safe integer, the slider stays off; exact fields stay usable.
  for (const rangeLimitUs of [undefined, null, '10000000', -1, 0, 1.5, 2 ** 60, Number.NaN]) {
    const other = await processingHarness({ durationSeconds: 10, rangeLimitUs, fileOverrides: [{ range: { startUs: 1000000, endUs: 2000000 } }] });
    assert.equal(other.control(0, 'end-slider').disabled, true, String(rangeLimitUs));
    assert.equal(other.control(0, 'end').disabled, false);
    assert.match(other.control(0, 'end-slider').title, /exact range limit for this file, so the slider is off/);
    assert.doesNotMatch(other.row(0).textContent, /Latest range end/);
    assert.match(other.row(0).textContent, /Range sliders are off: main has not established the exact range limit for this file\. The exact fields still work\./);
  }
});

test('file range edits use exact integer microseconds, preserve unrelated choices, and surface qualification refusal', async () => {
  const h = await processingHarness({ fileOverrides: [{ resolution: '720' }], refuse: true });
  assert.match(h.control(0, 'summary').textContent, /Full.*720p \(file\).*Copy compatible audio \(app\)/);
  assert.match(h.row(0).textContent, /Duration is not available/);
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change');
  h.control(0, 'start').value = '1.234567'; await h.control(0, 'start').emit('input');
  h.control(0, 'end').value = '2.000001'; await h.control(0, 'end').emit('input');
  assert.equal(h.byId('start-batch').disabled, true); assert.equal(h.byId('operation-unsaved-notice').hidden, false);
  await h.row(0).querySelector('form').emit('submit');
  const sent = h.calls.find(call => call.name === 'updateFileOperations').args[0];
  assert.deepEqual(sent, { planId: 'processing-plan-1', draftId: h.draft.id, revision: 1,
    fileIds: [h.ids[0]], overrides: { range: { startUs: 1234567, endUs: 2000001 } } });
  const file = h.draft.snapshot().files[0];
  assert.equal(file.request.resolution, '720'); assert.equal(file.request.origins.resolution, 'file');
  assert.equal(file.request.audioPolicy, 'precision-aac'); assert.equal(file.request.origins.audioPolicy, 'app');
  assert.match(h.row(0).textContent, /This range\/audio cell is not yet qualified/);
  assert.equal(h.control(0, 'mode').value, 'range'); assert.equal(h.control(0, 'start').value, '1.234567');
  assert.equal(h.byId('quality').value, '25'); assert.equal(h.byId('preset').value, 'slow');
  assert.equal(h.calls.some(call => call.name === 'startBatch'), false);
});

test('profile/preset/quality changes reprepare the same main draft without resetting file ranges', async () => {
  const h = await processingHarness({ withFolders: true, fileOverrides: [{ range: { startUs: 1234567, endUs: 9000000 }, resolution: '720' }] });
  await h.byId('prepare-batch').click();
  const before = h.draft.snapshot();
  h.byId('profile').value = 'h264-cpu'; await h.byId('profile').emit('change');
  h.byId('preset').value = 'medium'; await h.byId('preset').emit('change');
  h.byId('quality').value = '27'; await h.byId('quality').emit('input');
  await h.byId('prepare-batch').click();
  const call = h.calls.find(call => call.name === 'reprepareEncodingSettings');
  assert.deepEqual(call.args, [{ planId: 'processing-plan-3', draftId: before.id, revision: before.revision,
    settings: { profileId: 'h264-cpu', preset: 'medium', quality: 27 } }]);
  assert.equal(h.calls.filter(call => call.name === 'prepareBatch').length, 1);
  assert.equal(h.draft.snapshot().revision, before.revision + 1);
  assert.deepEqual(h.draft.snapshot().files[0].overrides, before.files[0].overrides);
  assert.deepEqual(h.draft.snapshot().files.map(file => file.fileId), h.ids);
  assert.equal(h.control(0, 'start').value, '1.234567');
  assert.equal(h.byId('error-banner').textContent, '');
});

test('folder token changes or terminal drafts create a fresh batch instead of borrowing old authority', async () => {
  for (const trigger of ['choose-input', 'choose-output', 'completed']) {
    const h = await processingHarness({ withFolders: true });
    await h.byId('prepare-batch').click();
    if (trigger === 'completed') h.update(h.snapshot('completed'));
    else await h.byId(trigger).click();
    await h.byId('prepare-batch').click();
    const calls = h.calls.filter(call => call.name === 'prepareBatch');
    assert.equal(calls.length, 2, trigger);
    assert.equal(h.calls.filter(call => call.name === 'reprepareEncodingSettings').length, 0, trigger);
    assert.deepEqual(calls.at(-1).args[0], {
      inputFolderId: trigger === 'choose-input' ? 'new-input-token' : 'input-token',
      outputFolderId: trigger === 'choose-output' ? 'new-output-token' : 'output-token',
      settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }
    });
  }
});

test('Prepare cannot silently discard unsent per-file processing text', async () => {
  const h = await processingHarness({ withFolders: true });
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change');
  h.control(0, 'end').value = '4.125'; await h.control(0, 'end').emit('input');
  await h.byId('prepare-batch').click();
  assert.equal(h.calls.some(call => ['prepareBatch', 'reprepareEncodingSettings'].includes(call.name)), false);
  assert.match(h.byId('error-banner').textContent, /Apply or discard pending processing edits/);
  assert.equal(h.control(0, 'end').value, '4.125');
});

test('encoder autosave revokes processing/start authority without deleting unsent edits and permits explicit discard', async () => {
  const h = await processingHarness({ withFolders: true, invalidateOnSave: true,
    fileOverrides: [{ range: { startUs: 1234567, endUs: 9000000 }, resolution: '720' }] });
  await h.byId('prepare-batch').click();
  const before = h.draft.snapshot();
  h.control(0, 'end').value = '8.125'; await h.control(0, 'end').emit('input');
  h.byId('batch-operation-resolution').value = '1080'; await h.byId('batch-operation-resolution').emit('change');
  h.byId('quality').value = '27'; await h.byId('quality').emit('input');
  await h.byId('quality').emit('change');

  assert.equal(h.draft.snapshot().revision, before.revision);
  assert.equal(h.control(0, 'end').value, '8.125');
  assert.equal(h.byId('batch-operation-resolution').value, '1080');
  assert.equal(h.control(0, 'apply').disabled, true);
  assert.equal(h.control(0, 'selected').disabled, true);
  assert.equal(h.byId('batch-operation-apply').disabled, true);
  assert.equal(h.byId('batch-app-defaults-apply').disabled, true);
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.control(0, 'discard').disabled, false);
  assert.equal(h.byId('batch-operation-discard').disabled, false);
  assert.equal(h.byId('operation-unsaved-notice').hidden, false);

  // Programmatic submits must be blocked too, not merely disabled buttons.
  await h.row(0).querySelector('form').emit('submit');
  await h.byId('batch-operation-form').emit('submit');
  await h.byId('batch-app-defaults-apply').emit('click');
  assert.equal(h.calls.some(call => ['updateFileOperations', 'updateBatchOperationDefaults', 'applyAppDefaultsToBatch', 'startBatch'].includes(call.name)), false);
  await h.byId('prepare-batch').click();
  assert.match(h.byId('error-banner').textContent, /Apply or discard pending processing edits/);
  assert.equal(h.calls.filter(call => call.name === 'prepareBatch').length, 1);
  assert.equal(h.calls.some(call => call.name === 'reprepareEncodingSettings'), false);
  assert.equal(h.control(0, 'end').value, '8.125');

  await h.control(0, 'discard').click();
  assert.equal(h.control(0, 'end').value, '9');
  assert.equal(h.control(0, 'start').value, '1.234567');
  await h.byId('batch-operation-discard').click();
  assert.equal(h.byId('batch-operation-resolution').value, 'source');
  assert.equal(h.byId('operation-unsaved-notice').hidden, true);
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.control(0, 'apply').disabled, true);

  await h.byId('prepare-batch').click();
  const request = h.calls.find(call => call.name === 'reprepareEncodingSettings').args[0];
  assert.equal(request.draftId, before.id);
  assert.equal(request.revision, before.revision);
  assert.deepEqual(request.settings, { profileId: 'h265-cpu', preset: 'slow', quality: 27 });
  assert.equal(h.draft.snapshot().revision, before.revision + 1);
  assert.deepEqual(h.draft.snapshot().files[0].overrides, before.files[0].overrides);
  assert.equal(h.byId('batch-operation-fields').disabled, false);
  assert.equal(h.byId('batch-app-defaults-apply').disabled, false);
  assert.equal(h.byId('error-banner').textContent, '');
});

test('folder changes require explicit pending-edit disposal and full invalidation cannot strand new preparation', async () => {
  const h = await processingHarness({ withFolders: true });
  await h.byId('prepare-batch').click();
  h.byId('batch-operation-resolution').value = '1080'; await h.byId('batch-operation-resolution').emit('change');
  assert.equal(h.byId('operation-unsaved-notice').hidden, false);
  await h.byId('choose-input').click();
  assert.match(h.byId('error-banner').textContent, /Apply or discard processing edits/);
  assert.equal(h.calls.some(call => call.name === 'chooseInputFolder'), false);
  assert.equal(h.byId('batch-operation-resolution').value, '1080');
  await h.byId('batch-operation-discard').click();
  await h.byId('choose-input').click();
  // Folder authority changes are a full main invalidation, unlike encoder
  // autosave: there is no current draft to which the unsent batch edit belongs.
  h.update({ ...h.snapshot('idle'), planId: null, operationDraft: null, items: [], encodingSettingsStale: false });
  assert.equal(h.byId('batch-operation-editor').hidden, true);
  assert.equal(h.byId('operation-unsaved-notice').hidden, true);
  assert.equal(h.byId('prepare-batch').disabled, false);
  await h.byId('prepare-batch').click();
  const prepares = h.calls.filter(call => call.name === 'prepareBatch');
  assert.equal(prepares.length, 2);
  assert.equal(prepares.at(-1).args[0].inputFolderId, 'new-input-token');
  assert.equal(h.calls.some(call => call.name === 'reprepareEncodingSettings'), false);
  assert.equal(h.byId('error-banner').textContent, '');
});

test('apply changed fields to selected files preserves each file existing overrides', async () => {
  const h = await processingHarness({ fileOverrides: [{ resolution: '720' }, { resolution: '1080', audioPolicy: 'precision-flac' }] });
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change');
  h.control(0, 'end').value = '3.5'; await h.control(0, 'end').emit('input');
  await h.control(0, 'selected').click();
  const sent = h.calls.find(call => call.name === 'updateFileOperations').args[0];
  assert.deepEqual(sent.fileIds, h.ids); assert.deepEqual(sent.overrides, { range: { endUs: 3500000 } });
  const files = h.draft.snapshot().files;
  assert.deepEqual(files.map(file => file.request.resolution), ['720', '1080']);
  assert.deepEqual(files.map(file => file.request.audioPolicy), ['precision-aac', 'precision-flac']);
  assert.deepEqual(files.map(file => plain(file.request.range)), [{ endUs: 3500000 }, { endUs: 3500000 }]);
});

test('repreparing a draft preserves deliberate queue selection and Full explicitly clears its one range', async () => {
  const h = await processingHarness({ fileOverrides: [{ range: { startUs: 1000000, endUs: 2000000 }, resolution: '720' }] });
  const checkbox = h.row(1).querySelector('[data-testid="encode-file"]'); checkbox.checked = false; await checkbox.emit('change');
  h.control(0, 'mode').value = 'full'; await h.control(0, 'mode').emit('change');
  await h.row(0).querySelector('form').emit('submit');
  assert.deepEqual(h.calls.find(call => call.name === 'updateFileOperations').args[0].overrides, { range: null });
  assert.equal(h.draft.snapshot().files[0].request.resolution, '720');
  assert.equal(h.row(1).querySelector('[data-testid="encode-file"]').checked, false);
  assert.match(h.byId('selected-count').textContent, /^1 selected/);
});

test('invalid precision/range syntax sends no request and leaves visible recoverable edits', async () => {
  const h = await processingHarness();
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change');
  for (const text of ['-1', '1e3', '1.0000001', '9007199254.740992', '1,2']) {
    h.control(0, 'start').value = text; await h.control(0, 'start').emit('input');
    await h.row(0).querySelector('form').emit('submit');
    assert.notEqual(h.control(0, 'notice').textContent, '');
  }
  h.control(0, 'start').value = '2'; h.control(0, 'end').value = '1';
  await h.row(0).querySelector('form').emit('submit'); assert.match(h.control(0, 'notice').textContent, /later than/);
  assert.equal(h.calls.filter(call => call.name === 'updateFileOperations').length, 0);
  await h.control(0, 'discard').click(); assert.equal(h.control(0, 'mode').value, 'full');
  assert.equal(h.byId('operation-unsaved-notice').hidden, true); assert.equal(h.byId('start-batch').disabled, false);
});

test('batch complete-snapshot updates preserve untouched batch overrides without copying inherited values', async () => {
  const h = await processingHarness({ batchOverrides: { hdrPolicy: 'sdr', remuxTarget: 'mov' }, fileOverrides: [{ resolution: '720' }] });
  h.byId('batch-operation-resolution').value = '1080'; await h.byId('batch-operation-resolution').emit('change');
  await h.byId('batch-operation-form').emit('submit');
  assert.deepEqual(h.calls.find(call => call.name === 'updateBatchOperationDefaults').args[0].overrides,
    { hdrPolicy: 'sdr', remuxTarget: 'mov', resolution: '1080' });
  assert.deepEqual(h.draft.snapshot().files.map(file => file.request.resolution), ['720', '1080']);
  assert.equal(h.draft.snapshot().batchDefaults.origins.fullAudioPolicy, 'app');
  assert.match(h.byId('batch-operation-summary').textContent, /1080 \(batch\)/);
});

test('saved app defaults require an explicit keep/reset decision and never alter draft values on settings save alone', async () => {
  const h = await processingHarness({ fileOverrides: [{ range: { endUs: 2000000 }, resolution: '720' }] });
  await h.byId('tab-settings').click();
  h.byId('default-resolution').value = '1440'; await h.byId('default-resolution').emit('change'); await h.byId('app-settings-form').emit('submit');
  assert.equal(h.draft.snapshot().files[1].request.resolution, 'source');
  assert.equal(h.calls.some(call => call.name === 'applyAppDefaultsToBatch'), false);
  await h.byId('tab-encode').click(); await h.byId('batch-app-defaults-apply').click();
  assert.equal(h.calls.find(call => call.name === 'applyAppDefaultsToBatch').args[0].resetFileOverrides, false);
  assert.deepEqual(h.draft.snapshot().files.map(file => file.request.resolution), ['720', '1440']);
  assert.deepEqual(h.draft.snapshot().files[0].request.range, { endUs: 2000000 });
  h.byId('batch-app-defaults-choice').value = 'reset'; await h.byId('batch-app-defaults-apply').click();
  assert.equal(h.calls.filter(call => call.name === 'applyAppDefaultsToBatch').at(-1).args[0].resetFileOverrides, true);
  assert.equal(h.draft.snapshot().files[0].request.range, null);
  assert.deepEqual(h.draft.snapshot().files.map(file => file.request.resolution), ['1440', '1440']);
});

test('R02: real settings through named IPC bind only explicitly adopted defaults to two prepared rows', { timeout: 25_000 }, async t => {
  const fsp = require('node:fs/promises');
  const { createHash } = require('node:crypto');
  const { EncoderService } = require('../src/encoder-service.cjs');
  const { registerIpc } = require('../src/ipc.cjs');
  const { normalizeProbe } = require('../src/inspection.cjs');
  const { PROFILES, selectVideo, classifyColor } = require('../src/media.cjs');
  const fixtureNames = [
    ['first.mp4', 'historical-source-probe.json', '0a88ec9794674d6bafeec89cfb332bb140745dabf350d1165be43a1f161afbb2', 8],
    ['second.mp4', 'second-cell-historical-source-probe.json', '6eea4bb0390c4391113130c9c56f3c33384d2df94bf1e04434419f3f83bf37cb', 31],
  ];
  const artifactParent = path.join(root, 'artifacts/r02-controlled');
  await fsp.mkdir(artifactParent, { recursive: true });
  const scratch = await fsp.mkdtemp(path.join(artifactParent, 'case-'));
  let close = async () => {};
  t.after(async () => {
    try { await close(); } finally {
      assert.equal(await fsp.realpath(scratch), path.join(await fsp.realpath(artifactParent), path.basename(scratch)));
      await fsp.rm(scratch, { recursive: true });
    }
  });
  const [input, output1, output2, stateDir] = ['in', 'out', 'next-out', 'state'].map(leaf => path.join(scratch, leaf));
  await Promise.all([input, output1, output2, stateDir].map(folder => fsp.mkdir(folder)));
  const sources = new Map();
  for (const [name, receipt, hash, duration] of fixtureNames) {
    const bytes = await fsp.readFile(path.join(root, 'linux-blue/calibration/remux-mov-095', receipt));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, receipt);
    const probe = normalizeProbe(JSON.parse(bytes));
    const video = selectVideo(probe);
    assert.deepEqual(probe.streams.map(stream => [stream.codec_type, stream.codec_name]), [['video', 'h264'], ['audio', 'aac']]);
    assert.equal(Number(probe.format.duration), duration);
    const color = classifyColor(probe);
    assert.equal(color.classification, 'sdr');
    const file = path.join(input, name);
    const standIn = 'Non-media source-identity stand-in for ' + receipt + '\n';
    await fsp.writeFile(file, standIn, { flag: 'wx' });
    sources.set(file, { standIn, inspection: { probe, color, duration,
      summary: { selectedVideoIndex: video.index, durationSeconds: duration, codec: video.codec_name, width: video.width, height: video.height, bitDepth: 8 } } });
  }
  const inspected = [], toolRequests = [], destinationActions = [], channels = [], updates = [], pending = new Set();
  const service = new EncoderService({
    ffmpeg: 'r02-controlled-ffmpeg-not-executable', ffprobe: 'r02-controlled-ffprobe-not-executable', stateDir, inspectionWorkers: 1,
    storageEligibility: { check: async () => ({ eligible: false, reason: 'Controlled replay does not store native inspection evidence.' }) },
    capabilities: async () => ({ profiles: [{ ...PROFILES.find(entry => entry.id === 'h265-cpu'), available: true, supportedBitDepths: [8, 10] }], recipes: [] }),
    // Replay metadata from two project synthetic receipts. No decoded frame evidence
    // or stock tool/NTFS claim. Main still owns filesystem identity, plan and store.
    inspect: async (file, { signal }) => {
      assert.equal(signal.aborted, false);
      assert.ok(sources.has(file));
      inspected.push(file);
      return structuredClone(sources.get(file).inspection);
    },
    run: async executable => { toolRequests.push(executable); assert.fail('This controlled Prepare must not launch a tool.'); },
    outputAccess: { action: async () => { destinationActions.push('action'); assert.fail('This journey cannot expose output.'); } },
  });
  const handlers = new Map(), messages = new Map();
  const entryUrl = 'file:///controlled-r02/ui/index.html';
  const window = { isDestroyed: () => false, webContents: { mainFrame: { url: entryUrl } } };
  const caller = { sender: window.webContents, senderFrame: window.webContents.mainFrame };
  const dialogChoices = [['Select input video folder', input], ['Select output folder', output1], ['Select output folder', output2]];
  const unregister = registerIpc({
    ipcMain: { handle: (channel, method) => handlers.set(channel, method), removeHandler: channel => handlers.delete(channel) },
    window, service, appearance: { load: async () => ({ schema: 1, theme: 'dark', persistence: {}, notices: [] }) },
    dialog: { showOpenDialog: async (owner, options) => {
      assert.equal(owner, window);
      const next = dialogChoices.shift();
      assert.equal(options.title, next?.[0]);
      return { canceled: false, filePaths: [next[1]] };
    } }, entryUrl,
  });
  const relay = snapshot => {
    updates.push(snapshot);
    for (const callback of messages.get('encoder:update') || []) callback({}, structuredClone(snapshot));
  };
  service.on('update', relay);
  close = async () => {
    await unregister.whenIdle();
    unregister();
    service.removeListener('update', relay);
    await service.closeOperationResources();
    assert.equal((await service.closeDiagnostics()).persisted, true);
  };
  let api;
  const allowedChannels = new Set([
    'encoder:snapshot', 'encoder:capabilities', 'encoder:preferences', 'encoder:workbench-session', 'encoder:appearance',
    'encoder:input-folder', 'encoder:output-folder', 'encoder:prepare', 'encoder:save-settings',
    'encoder:app-settings', 'encoder:save-app-settings', 'encoder:apply-app-defaults-to-batch',
    'encoder:update-batch-operation-defaults', 'encoder:update-file-operations', 'encoder:reprepare-encoding-settings',
  ]);
  const transport = {
    invoke(channel, ...args) {
      channels.push({ channel, args: structuredClone(args) });
      assert.ok(allowedChannels.has(channel), 'Unexpected bridge request: ' + channel);
      assert.ok(handlers.has(channel), channel);
      const call = handlers.get(channel)(caller, ...structuredClone(args));
      pending.add(call);
      return call.then(structuredClone).finally(() => pending.delete(call));
    },
    on(channel, callback) {
      assert.equal(channel, 'encoder:update');
      if (!messages.has(channel)) messages.set(channel, new Set());
      messages.get(channel).add(callback);
    },
    removeListener(channel, callback) { messages.get(channel)?.delete(callback); },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'preload.js'), 'utf8'), { require(name) {
    assert.equal(name, 'electron');
    return { ipcRenderer: transport, contextBridge: { exposeInMainWorld(key, value) { assert.equal(key, 'encoder'); api = value; } } };
  } });
  const { onUpdate, ...requests } = api;
  const h = await harness(requests, { subscribe: onUpdate });
  const by = h.byId;
  const choice = async (key, value) => { by(key).value = value; await by(key).emit('change'); };
  const wait = async (description, condition) => {
    const deadline = performance.now() + 4000;
    do {
      const outcome = condition();
      if (outcome && pending.size === 0) return outcome;
      assert.equal(by('error-banner').textContent, '', description);
      await new Promise(resolve => setTimeout(resolve, 10));
    } while (performance.now() < deadline);
    assert.fail(description);
  };
  const button = async key => { assert.equal(by(key).disabled, false, key); await by(key).click(); };
  const calls = channel => channels.filter(call => call.channel === channel);
  const row = index => by('batch-items').children[index];
  const summary = index => row(index).querySelector('[data-testid="file-operation-summary"]').textContent;
  const draftBinding = snapshot => ({ planId: snapshot.planId, draftId: snapshot.operationDraft.id, revision: snapshot.operationDraft.revision });
  const readyAfter = async prior => wait('main plan and rendered rows settle', () => {
    const snapshot = service.snapshot();
    return snapshot.phase === 'ready' && !snapshot.encodingSettingsStale && snapshot.planId !== prior && row(1) && snapshot;
  });
  const checkRows = (snapshot, defaultsRevision, expected) => {
    assert.equal(snapshot.items.length, 2);
    assert.deepEqual(snapshot.items.map(item => [item.name, item.summary.durationSeconds]), fixtureNames.map(([name, , , duration]) => [name, duration]));
    assert.deepEqual(snapshot.operationDraft.files.map(file => [file.fileId, file.request]), snapshot.items.map(item => [item.id, item.operationRequest]));
    assert.equal(snapshot.operationDraft.batchDefaults.appDefaultsRevision, defaultsRevision);
    assert.deepEqual(snapshot.items.map(item => [
      item.status, item.operationRequest.resolution, item.operationRequest.origins.resolution,
      item.operationRequest.hdrPolicy, item.operationRequest.origins.hdrPolicy,
    ]), expected);
    for (const item of snapshot.items) {
      assert.equal(item.operationRequest.appDefaultsRevision, defaultsRevision);
      assert.equal(item.operationRequest.audioPolicy, 'copy');
      assert.equal(item.operationRequest.range, null);
    }
    assert.match(by('batch-operation-summary').textContent, new RegExp('saved app revision ' + defaultsRevision + '\\b'));
    assert.deepEqual([...service.plan.entries.keys()], snapshot.items.filter(item => item.status === 'ready').map(item => item.id));
  };
  const saveDefaults = async (revision, edits) => {
    await button('tab-settings');
    await wait('stored defaults are visible', () => !by('app-settings-fields').disabled);
    for (const [id, value] of edits) await choice(id, value);
    assert.equal(by('app-settings-save').disabled, false);
    await by('app-settings-form').emit('submit');
    await wait('actual app defaults save was confirmed', () => /Confirmed saved locally/.test(by('app-settings-status').textContent)
      && by('app-settings-status').textContent.includes('Revision ' + revision + '.'));
    assert.equal(by('app-settings-error').textContent, '');
    const disk = JSON.parse(await fsp.readFile(path.join(stateDir, 'appsettings-v1/settings.json'), 'utf8'));
    assert.deepEqual(Object.keys(disk).sort(), ['defaults', 'namespace', 'revision', 'schema']);
    assert.equal(disk.namespace, 'appsettings-v1'); assert.equal(disk.schema, 1); assert.equal(disk.revision, revision);
    assert.deepEqual(disk.defaults, calls('encoder:save-app-settings').at(-1).args[0].defaults);
    await button('tab-encode');
  };

  await wait('renderer startup settled', () => !by('choose-input').disabled);
  await button('choose-input'); await wait('first registered folder', () => by('input-path').textContent === input);
  await button('choose-output'); await wait('registered output folder', () => by('output-path').textContent === output1);
  await button('prepare-batch');
  const initial = await readyAfter(null);
  const factory = ['ready', 'source', 'app', 'preserve', 'app'];
  checkRows(initial, 0, [factory, factory]); // The actual store supplies complete factory values at rev0; main labels them as app-origin.
  assert.equal(by('start-batch').disabled, false);

  // Writing the store is neither adoption nor encoder preference autosave.
  await saveDefaults(1, [['default-hdr', 'sdr']]);
  assert.equal(service.snapshot().planId, initial.planId);
  assert.equal(calls('encoder:apply-app-defaults-to-batch').length, 0);
  checkRows(service.snapshot(), 0, [factory, factory]);

  await button('batch-app-defaults-apply');
  const adopted = await readyAfter(initial.planId);
  const appA = ['ready', 'source', 'app', 'sdr', 'app'];
  checkRows(adopted, 1, [appA, appA]);
  assert.deepEqual(calls('encoder:apply-app-defaults-to-batch').at(-1).args, [{ ...draftBinding(initial), resetFileOverrides: false }]);
  assert.match(by('batch-operation-notice').textContent, /existing file overrides and ranges were kept/);

  await choice('batch-operation-hdr', 'preserve'); await by('batch-operation-form').emit('submit');
  const batch = await readyAfter(adopted.planId);
  const batchOverride = ['ready', 'source', 'app', 'preserve', 'batch'];
  checkRows(batch, 1, [batchOverride, batchOverride]);
  assert.deepEqual(calls('encoder:update-batch-operation-defaults').at(-1).args, [{ ...draftBinding(adopted), overrides: { hdrPolicy: 'preserve' } }]);

  // Select an explicit Keep Source override, not an implicit app fallback.
  const fileResolution = row(0).querySelector('[data-testid="file-operation-resolution"]');
  fileResolution.value = '720'; await fileResolution.emit('change');
  fileResolution.value = 'source'; await fileResolution.emit('change');
  await row(0).querySelector('form').emit('submit');
  const overridden = await readyAfter(batch.planId);
  const fileOverride = ['ready', 'source', 'file', 'preserve', 'batch'];
  checkRows(overridden, 1, [fileOverride, batchOverride]);
  assert.deepEqual(calls('encoder:update-file-operations').at(-1).args, [{ ...draftBinding(batch), fileIds: [batch.items[0].id], overrides: { resolution: 'source' } }]);
  assert.match(summary(0), /Keep source \(file\)/); assert.match(summary(1), /Keep source \(app\)/);

  const heldPlan = service.plan;
  const held = overridden.items.map(item => {
    const entry = heldPlan.entries.get(item.id);
    assert.ok(Object.isFrozen(entry.preparedArgs));
    return { entry, argv: entry.preparedArgs.slice(), request: structuredClone(entry.operationPlan.contract.request) };
  });
  const heldUpdates = updates.length;
  await saveDefaults(2, [['default-resolution', '720']]);
  assert.equal(service.plan, heldPlan); assert.equal(updates.length, heldUpdates);
  const unchanged = service.snapshot();
  assert.deepEqual(draftBinding(unchanged), draftBinding(overridden));
  checkRows(unchanged, 1, [fileOverride, batchOverride]);
  for (const [index, item] of overridden.items.entries()) {
    const entry = service.plan.entries.get(item.id);
    assert.equal(entry, held[index].entry);
    assert.deepEqual(entry.preparedArgs, held[index].argv);
    assert.deepEqual(entry.operationPlan.contract.request, held[index].request);
  }
  assert.equal(by('start-batch').disabled, false);
  assert.equal(calls('encoder:apply-app-defaults-to-batch').length, 1);
  assert.deepEqual(calls('encoder:save-app-settings').map(call => call.args[0].revision), [0, 1]);
  await assert.rejects(api.applyAppDefaultsToBatch({ ...draftBinding(initial), resetFileOverrides: false }), { code: 'STALE_PLAN' });
  assert.deepEqual(draftBinding(service.snapshot()), draftBinding(overridden));

  // Revising encoder-specific controls invalidates argv but does not adopt new app defaults.
  by('quality').value = '26'; await by('quality').emit('input');
  assert.equal(by('start-batch').disabled, true);
  await button('prepare-batch');
  const reprepared = await readyAfter(overridden.planId);
  assert.equal(reprepared.operationDraft.id, initial.operationDraft.id);
  assert.equal(reprepared.operationDraft.revision, overridden.operationDraft.revision + 1);
  assert.deepEqual(reprepared.items.map(item => item.id), overridden.items.map(item => item.id));
  assert.equal(calls('encoder:reprepare-encoding-settings').length, 1);
  assert.equal(calls('encoder:reprepare-encoding-settings')[0].args[0].settings.quality, 26);
  assert.equal(calls('encoder:prepare').length, 1);
  checkRows(reprepared, 1, [fileOverride, batchOverride]);
  for (const [index, item] of reprepared.items.entries()) {
    const next = service.plan.entries.get(item.id).preparedArgs;
    assert.equal(held[index].argv[held[index].argv.indexOf('-crf:v:0') + 1], '25');
    assert.equal(next[next.indexOf('-crf:v:0') + 1], '26');
  }

  await button('batch-app-defaults-apply');
  const mixed = await readyAfter(reprepared.planId);
  const refusal = ['unsupported', '720', 'app', 'sdr', 'app'];
  checkRows(mixed, 2, [['ready', 'source', 'file', 'sdr', 'app'], refusal]);
  assert.equal(mixed.operationDraft.id, reprepared.operationDraft.id);
  assert.deepEqual(mixed.items.map(item => item.id), reprepared.items.map(item => item.id));
  assert.deepEqual(calls('encoder:apply-app-defaults-to-batch').at(-1).args, [{ ...draftBinding(reprepared), resetFileOverrides: false }]);
  assert.equal(mixed.items[1].reasonCode, 'OPERATION_QUALIFICATION_REQUIRED');
  assert.match(summary(1), /720p \(app\)/);
  assert.match(row(1).textContent, /No encode plan was created/);

  // Selecting a different ordinary output folder goes through a fresh batch,
  // which reads B but must not inherit the old draft's file override.
  await button('choose-output'); await wait('second registered output', () => by('output-path').textContent === output2);
  await button('prepare-batch');
  const fresh = await readyAfter(mixed.planId);
  assert.notEqual(fresh.operationDraft.id, mixed.operationDraft.id);
  assert.notEqual(fresh.batchId, mixed.batchId);
  assert.ok(fresh.items.every(item => !mixed.items.some(previous => previous.id === item.id)));
  assert.equal(calls('encoder:prepare').length, 2);
  checkRows(fresh, 2, [refusal, refusal]);
  for (const [index, item] of fresh.items.entries()) {
    assert.equal(item.reasonCode, 'OPERATION_QUALIFICATION_REQUIRED');
    assert.match(summary(index), /720p \(app\)/);
    assert.match(row(index).textContent, /No encode plan was created/);
  }
  assert.equal(by('start-batch').disabled, true);
  assert.deepEqual(dialogChoices, []);
  assert.deepEqual(toolRequests, []); assert.deepEqual(destinationActions, []);
  assert.equal(calls('encoder:start').length, 0);
  assert.deepEqual([...new Set(updates.map(snapshot => snapshot.phase))].sort(), ['checking', 'idle', 'preparing', 'ready']);
  assert.equal(inspected.length, 14, 'both mapped receipts in each of seven actual Prepare/reprepare evaluations');
  for (const [file, { standIn }] of sources) {
    assert.equal(inspected.filter(entry => entry === file).length, 7);
    assert.equal(await fsp.readFile(file, 'utf8'), standIn);
  }
  assert.deepEqual(await fsp.readdir(output1), []); assert.deepEqual(await fsp.readdir(output2), []);
  const history = await service.getDiagnosticHistory({ limit: 200 });
  const savedRevisions = [];
  for (const { id } of history.events.filter(event => event.reason === 'APP_DEFAULTS_SAVED')) {
    const { event } = await service.getDiagnosticRecord({ eventId: id });
    savedRevisions.push(event.context.revision);
  }
  assert.deepEqual(savedRevisions.sort(), [1, 2]);
  assert.ok(history.events.every(event => !['execution', 'publication'].includes(event.stage)));
});

test('frozen jobs disable processing actions while navigation remains available', async () => {
  const h = await processingHarness();
  h.draft.freezeForQueue({ draftId: h.draft.id, revision: h.draft.snapshot().revision, fileIds: h.ids });
  h.update(h.snapshot('running'));
  assert.equal(h.byId('batch-operation-fields').disabled, true);
  assert.equal(h.control(0, 'editor').querySelector('fieldset').disabled, true);
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change'); await h.row(0).querySelector('form').emit('submit');
  await h.byId('batch-app-defaults-apply').click();
  assert.equal(h.calls.some(call => /updateFileOperations|updateBatchOperationDefaults|applyAppDefaultsToBatch/.test(call.name)), false);
  await h.byId('tab-help').click(); assert.equal(h.byId('workspace-help').hidden, false);
});

test('unsubmitted edits in another editor cannot disappear through a separate apply action', async () => {
  const h = await processingHarness();
  h.control(0, 'resolution').value = '720'; await h.control(0, 'resolution').emit('change');
  h.control(1, 'resolution').value = '1080'; await h.control(1, 'resolution').emit('change');
  await h.row(0).querySelector('form').emit('submit');
  assert.equal(h.calls.some(call => call.name === 'updateFileOperations'), false);
  assert.match(h.control(0, 'notice').textContent, /other file or batch editor/);
  assert.equal(h.control(1, 'resolution').value, '1080');
  await h.control(1, 'discard').click(); await h.row(0).querySelector('form').emit('submit');
  assert.equal(h.draft.snapshot().files[0].request.resolution, '720');
  assert.equal(h.draft.snapshot().files[1].request.resolution, 'source');
});

test('failed draft requests retain editable input and show the main refusal without claiming application', async () => {
  const h = await processingHarness({ failUpdate: true });
  h.control(0, 'resolution').value = '720'; await h.control(0, 'resolution').emit('change');
  await h.row(0).querySelector('form').emit('submit');
  assert.match(h.byId('error-banner').textContent, /This draft changed/);
  assert.equal(h.control(0, 'resolution').value, '720');
  assert.equal(h.draft.snapshot().files[0].request.resolution, 'source');
  assert.equal(h.control(0, 'apply').disabled, false);
  assert.equal(h.byId('start-batch').disabled, true);
  assert.doesNotMatch(h.control(0, 'notice').textContent, /applied/);
});

test('audio policy changes clear incompatible AAC bitrate explicitly and preserve other file fields', async () => {
  const h = await processingHarness({ fileOverrides: [{ audioPolicy: 'precision-aac', aacBitrateKbps: 320, resolution: '720' }] });
  h.control(0, 'audioPolicy').value = 'copy'; await h.control(0, 'audioPolicy').emit('change');
  await h.row(0).querySelector('form').emit('submit');
  assert.deepEqual(h.calls.find(call => call.name === 'updateFileOperations').args[0].overrides, { audioPolicy: 'copy', aacBitrateKbps: null });
  assert.equal(h.draft.snapshot().files[0].request.resolution, '720');
  assert.equal(h.draft.snapshot().files[0].request.aacBitrateKbps, null);
});


test('Remux navigation retains Encode requests, pending edits and authority without preparing an operation', async () => {
  const h = await processingHarness({ withFolders: true, fileOverrides: [{ resolution: '720' }] });
  h.control(0, 'mode').value = 'range'; await h.control(0, 'mode').emit('change');
  h.control(0, 'start').value = '0.125001';
  const before = JSON.stringify(h.draft.snapshot());
  const calls = h.calls.length;
  await h.byId('tab-remux').click();
  assert.equal(h.byId('workspace-remux').hidden, false);
  assert.equal(h.byId('location-panel').hidden, false);
  assert.match(h.byId('workspace-remux').textContent, /Full/);
  assert.match(h.byId('workspace-remux').textContent, /unavailable|qualification/i);
  assert.equal(h.byId('profile').value, 'h265-cpu');
  await h.byId('tab-encode').click();
  assert.equal(JSON.stringify(h.draft.snapshot()), before);
  assert.equal(h.control(0, 'mode').value, 'range');
  assert.equal(h.control(0, 'start').value, '0.125001');
  assert.equal(h.calls.slice(calls).some(call => !['getAppSettings'].includes(call.name)), false, 'operation switching calls no authority-changing API');
  assert.equal(h.byId('start-batch').disabled, true, 'unsubmitted edits still block Start');
});

test('Slice1 file inspection is independent of selection and preserves the real editor node and unsaved values', async () => {
  const h = await processingHarness({ withFolders: true });
  const row = h.byId('batch-items').children[0];
  const originalEditor = row.querySelector('[data-testid="file-operation-editor"]');
  h.control(0, 'resolution').value = '720'; await h.control(0, 'resolution').emit('change');
  await h.byId('clear-selection').click();
  const callCount = h.calls.length;
  await row.querySelector('[data-testid="inspect-file"]').click();
  assert.match(h.byId('focused-file-name').textContent, /Source 1/);
  assert.match(h.byId('focused-file-state').textContent, /Not selected/);
  assert.equal(h.byId('focused-file-details-slot').contains(originalEditor), true);
  assert.equal(originalEditor.querySelector('[data-testid="file-operation-resolution"]').value, '720');
  assert.match(h.byId('selected-count').textContent, /^0 selected/);
  assert.equal(h.calls.length, callCount, 'Inspect invokes no permission or preparation API');
  await h.byId('focused-file-clear').click();
  assert.equal(row.contains(originalEditor), true);
  assert.equal(h.document.activeElement, row.querySelector('[data-testid="inspect-file"]'));
  assert.equal(h.byId('start-batch').disabled, true);
});

test('Slice1 hidden-selected review lists exact selected files without selecting filtered or focused items', async () => {
  const h = await processingHarness();
  h.byId('batch-filter').value = 'generated'; await h.byId('batch-filter').emit('change');
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  const before = h.calls.length;
  await h.byId('review-selected').click();
  assert.equal(h.byId('selected-review').open, true);
  const list = h.byId('selected-review-list');
  assert.match(list.textContent, /Source 1.*Hidden/);
  assert.match(list.textContent, /Source 2.*Hidden/);
  assert.equal(list.children.length, 2);
  await list.querySelector('button').click();
  assert.match(h.byId('focused-file-name').textContent, /Source 1/);
  assert.match(h.byId('selected-count').textContent, /^2 selected/);
  assert.equal(h.calls.length, before);
  const firstNode = list.children[0];
  h.update(h.snapshot());
  assert.equal(h.byId('selected-review-list').children[0], firstNode, 'unrelated snapshot preserves review nodes');
});

test('Slice1 Files drawer Escape restores its trigger without changing processing or selected membership', async () => {
  const h = await processingHarness();
  const before = JSON.stringify(h.draft.snapshot()); const calls = h.calls.length;
  await h.byId('files-toggle').click();
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'true');
  await h.byId('workspace-encode').emit('keydown', { key: 'Escape' });
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'false');
  assert.equal(h.document.activeElement, h.byId('files-toggle'));
  assert.equal(JSON.stringify(h.draft.snapshot()), before);
  assert.equal(h.calls.length, calls);
  assert.match(h.byId('selected-count').textContent, /^2 selected/);
});


test('focused legacy classification actions lock outside the table on dirty and busy transitions', async () => {
  const h = await processingHarness();
  const ready = h.snapshot(); ready.items[0].status = 'ambiguous';
  ready.items[0].origin = { kind: 'legacy-ambiguous' }; h.update(ready);
  await h.row(0).querySelector('[data-testid="inspect-file"]').click();
  const action = h.byId('focused-file-details-slot').querySelector('[data-testid="treat-as-original"]');
  assert.equal(action.hidden, false); assert.equal(action.disabled, false);
  h.byId('quality').value = '26'; await h.byId('quality').emit('input');
  assert.equal(action.disabled, true, 'dirty encoder settings revoke the focused action');
  h.update({ ...h.snapshot('running'), progress: { stage: 'output-validation' } });
  assert.equal(action.disabled, true);
  assert.equal(h.calls.some(call => call.name === 'treatAsOriginal'), false);
});

test('moving a focused inspector into Current Jobs gives visible navigation focus without auto-switch or draft mutation', async () => {
  const h = await processingHarness();
  await h.row(0).querySelector('[data-testid="inspect-file"]').click();
  const heading = h.byId('focused-file-name'); heading.focus();
  h.update({ ...h.snapshot('preparing'), progress: { stage: 'metadata' } });
  assert.equal(h.byId('file-inspector').parentElement, h.byId('jobs-batch-slot'));
  assert.equal(h.document.activeElement, h.byId('tab-jobs'));
  assert.equal(h.byId('workspace-encode').hidden, false, 'move does not auto-navigate');
});


test('narrow drawer and breakpoint changes disclose hidden selections without changing queue membership', async () => {
  const h = await processingHarness({ narrow: true });
  const calls = h.calls.length;
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  assert.match(h.byId('selected-review-list').textContent, /Hidden in file-list view/);
  await h.byId('files-toggle').click();
  assert.match(h.byId('hidden-selected-count').textContent, /0 selected hidden/);
  await h.row(0).querySelector('[data-testid="inspect-file"]').click();
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'false');
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  h.setNarrow(false);
  assert.match(h.byId('hidden-selected-count').textContent, /0 selected hidden/);
  assert.doesNotMatch(h.byId('selected-review-list').textContent, /Hidden in file-list view/);
  h.setNarrow(true);
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  assert.match(h.byId('selected-count').textContent, /^2 selected/);
  assert.equal(h.calls.length, calls);
});

test('R06 responsive focus: closed Encode drawer hands focus to the shown control on each breakpoint crossing', async () => {
  const h = await processingHarness();
  const before = JSON.stringify(h.draft.snapshot()), calls = [...h.calls];
  const trigger = h.byId('files-toggle'), collapse = h.byId('preview-collapse');
  for (const control of [h.row(0).querySelector('[data-testid="encode-file"]'), h.byId('batch-filter')]) {
    control.focus();
    h.setNarrow(true);
    assert.equal(h.document.activeElement.id, trigger.id, 'the focused desktop control is inside a region being closed');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
    h.setNarrow(false);
    assert.equal(h.document.activeElement.id, collapse.id, 'the narrow-only trigger gives focus to the desktop list toggle');
    assert.match(h.byId('hidden-selected-count').textContent, /0 selected hidden/);
  }
  assert.equal(h.byId('workspace-encode').hidden, false);
  assert.equal(h.byId('start-batch').disabled, false);
  assert.match(h.byId('selected-count').textContent, /^2 selected/);
  assert.equal(JSON.stringify(h.draft.snapshot()), before);
  assert.deepEqual(h.calls, calls);
});

test('R06 responsive focus: unrelated controls and Current Jobs retain focus instead of opening a drawer', async () => {
  const h = await processingHarness();
  const picker = h.byId('choose-input');
  picker.focus(); h.setNarrow(true);
  assert.equal(h.document.activeElement.id, picker.id);
  const before = [...h.calls];
  const jobs = h.snapshot('running');
  jobs.items[0].status = 'running'; jobs.items[1].status = 'pending';
  const trigger = h.byId('files-toggle');
  trigger.focus(); h.update(jobs); h.setNarrow(false);
  assert.equal(h.document.activeElement.id, 'workspace-encode', 'no visible Encode list: use its workspace, not a hidden Jobs control');
  await h.byId('tab-jobs').click();
  const viewport = h.byId('batch-viewport');
  viewport.focus(); h.setNarrow(true); h.setNarrow(false);
  assert.equal(h.document.activeElement.id, viewport.id, 'the Jobs list is not an editor drawer');
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.deepEqual(h.calls, before);
});

test('R06 responsive focus: CSS keeps a disappearing focus target visible until the renderer can hand it off', () => {
  // Static selector binding only. A real browser's resize/focus sequence, not
  // simulated by this fixture, must still be verified on the supported runtime.
  const css = fs.readFileSync(path.join(root, 'ui/styles.css'), 'utf8');
  const expected = ['encode', 'remux'].flatMap(workspace => [
    `#workspace-${workspace}:not(.files-drawer-open) #preview-list:not(:focus-within)`,
    `#workspace-${workspace}:not(.files-drawer-open) .preview-toolbar:not(:focus-within)`,
    `#workspace-${workspace}:not(.files-drawer-open) #reencode-toolbar:not(:focus-within)`,
    `#workspace-${workspace} #preview-collapse:not(:focus)`,
  ]);
  for (const selector of expected) assert(css.includes(selector), `layout-only focus preservation for ${selector}`);
  assert.match(css, /#files-toggle:focus, #remux-files-toggle:focus\s*\{\s*display:\s*inline-block;/);
});

for (const workspace of ['encode', 'remux']) test(`R06 drawer disclosure: ${workspace} reopens a desktop-collapsed list with one narrow press`, async () => {
  const h = workspace === 'encode' ? await processingHarness({ narrow: true }) : await remuxHarness({ narrow: true });
  if (workspace === 'remux') await h.byId('tab-remux').click();
  const panel = h.byId(`workspace-${workspace}`), preview = h.byId('preview-list');
  const trigger = h.byId(workspace === 'remux' ? 'remux-files-toggle' : 'files-toggle');
  const collapse = h.byId('preview-collapse'), selected = h.byId('selected-count').textContent;
  const before = [...h.calls];
  await trigger.click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(preview.hidden, false);
  trigger.focus(); h.setNarrow(false);
  assert.equal(h.document.activeElement.id, collapse.id);
  await collapse.click();
  assert.equal(preview.hidden, true);
  h.setNarrow(true);
  assert.equal(h.document.activeElement.id, trigger.id);
  assert.equal(preview.hidden, true, 'resizing never expands a deliberately collapsed list');
  assert.equal(trigger.getAttribute('aria-controls'), preview.id);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.className.includes('files-drawer-open'), false);
  const escape = await panel.emit('keydown', { key: 'Escape' });
  assert.equal(escape.defaultPrevented, false, 'a closed drawer does not consume Escape');
  await trigger.click();
  assert.equal(preview.hidden, false);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.className.includes('files-drawer-open'), true);
  trigger.focus(); h.setNarrow(false);
  await collapse.click();
  h.byId('batch-filter').focus(); h.setNarrow(true);
  assert.equal(h.document.activeElement.id, trigger.id, 'a collapsed drawer toolbar needs the same handoff as Collapse');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  await trigger.click();
  assert.equal(preview.hidden, false);
  assert.equal(h.byId('selected-count').textContent, selected);
  assert.deepEqual(h.calls, before);
});

test('R06 drawer disclosure: an existing open preference does not mislabel a newly auto-collapsed preview', async () => {
  const h = await processingHarness({ narrow: true });
  const trigger = h.byId('files-toggle'), preview = h.byId('preview-list'), collapse = h.byId('preview-collapse');
  await trigger.click();
  const before = [...h.calls], next = h.snapshot();
  next.planId = 'large-prepared-plan';
  next.items.push(...Array.from({ length: 19 }, (_, index) => ({ ...next.items[0], id: `owned-extra-${index}`, name: `Extra ${index}.mkv` })));
  h.update(next);
  assert.equal(preview.hidden, true, 'large-batch collapse is intentionally retained');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(h.byId('workspace-encode').className.includes('files-drawer-open'), false);
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  h.setNarrow(false);
  await collapse.click(); // The deliberate wide choice reuses the remembered open preference.
  h.setNarrow(true);
  assert.equal(preview.hidden, false);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(h.byId('workspace-encode').className.includes('files-drawer-open'), true);
  assert.match(h.byId('hidden-selected-count').textContent, /0 selected hidden/);
  assert.deepEqual(h.calls, before);
});

test('R06 Files ownership: an editor without a prepared list offers no drawer disclosure', async () => {
  const h = await harness({}, { narrow: true });
  assert.equal(h.byId('batch-panel').hidden, true);
  for (const id of ['files-toggle', 'remux-files-toggle']) {
    const trigger = h.byId(id);
    assert.equal(trigger.hidden, true);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  }
});

for (const workspace of ['encode', 'remux']) test(`R06 Files ownership: ${workspace} hides stale disclosure while Jobs owns the list and restores it without changing navigation`, async () => {
  const isRemux = workspace === 'remux';
  const h = isRemux ? await remuxHarness({ narrow: true }) : await processingHarness({ narrow: true });
  if (isRemux) await h.byId('tab-remux').click();
  const editor = h.byId(`workspace-${workspace}`), jobs = h.byId('workspace-jobs'), list = h.byId('batch-panel');
  const trigger = h.byId(isRemux ? 'remux-files-toggle' : 'files-toggle');
  const other = h.byId(isRemux ? 'files-toggle' : 'remux-files-toggle');
  const next = phase => isRemux ? h.snapshot({ phase }) : h.snapshot(phase);
  assert.equal(editor.contains(list), true);
  assert.equal(trigger.hidden, false);
  await trigger.click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const calls = [...h.calls], selected = h.byId('selected-count').textContent;
  trigger.focus();
  const running = next('running');
  running.items[isRemux ? 1 : 0].status = 'running';
  h.update(running);
  assert.equal(jobs.contains(list), true);
  assert.equal(jobs.hidden, true, 'ownership move is not workspace activation');
  assert.equal(trigger.hidden, true);
  assert.equal(other.hidden, true);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(h.document.activeElement.id, editor.id, 'recover focus before hiding its former target');
  assert.equal(h.byId(`tab-${workspace}`).getAttribute('aria-selected'), 'true');
  await trigger.emit('click'); // Direct stale event, not a user-visible pointer path.
  assert.equal((await editor.emit('keydown', { key: 'Escape' })).defaultPrevented, false);
  await h.byId('tab-jobs').click();
  assert.equal(jobs.hidden, false);
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.equal(list.hidden, false);
  assert.equal(h.byId('preview-list').hidden, false, 'editor drawer state does not collapse the Jobs list');
  const jobsTab = h.byId('tab-jobs');
  jobsTab.focus();
  h.update(next('ready'));
  assert.equal(editor.contains(list), true);
  assert.equal(h.document.activeElement.id, jobsTab.id);
  assert.equal(jobsTab.getAttribute('aria-selected'), 'true', 'restoring ownership does not navigate');
  await h.byId(`tab-${workspace}`).click();
  assert.equal(trigger.hidden, false);
  assert.equal(other.hidden, true);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true', 'remember and restore the user’s prior drawer preference');
  assert.equal(h.byId('selected-count').textContent, selected);
  assert.deepEqual(h.calls, calls);
});

test('selected-review disclosure reports expansion for its button and native summary toggles', async () => {
  const h = await processingHarness();
  await h.byId('review-selected').click();
  assert.equal(h.byId('review-selected').getAttribute('aria-expanded'), 'true');
  h.byId('selected-review').open = false; await h.byId('selected-review').emit('toggle');
  assert.equal(h.byId('review-selected').getAttribute('aria-expanded'), 'false');
  h.byId('selected-review').open = true; await h.byId('selected-review').emit('toggle');
  assert.equal(h.byId('review-selected').getAttribute('aria-expanded'), 'true');
});

test('Remux saved-target summary follows App Settings load/save without altering a prepared draft', async () => {
  const h = await processingHarness();
  const draft = JSON.stringify(h.draft.snapshot());
  await h.byId('tab-settings').click();
  assert.match(h.byId('remux-target-summary').textContent, /Selected: matroska.*Saved preference: matroska/);
  h.byId('default-remux-target').value = 'mp4'; await h.byId('default-remux-target').emit('change');
  await h.byId('app-settings-form').emit('submit');
  await h.byId('tab-remux').click();
  assert.match(h.byId('remux-target-summary').textContent, /Selected: mp4.*Saved preference: mp4/);
  assert.equal(JSON.stringify(h.draft.snapshot()), draft);
  assert.equal(h.calls.some(call => ['prepareBatch', 'updateFileOperations', 'updateBatchOperationDefaults', 'startBatch'].includes(call.name)), false);
});

async function remuxHarness({ unavailableEncoder = false, generated = false, narrow = false, onOmission } = {}) {
  let revision = 1, draftRevision = 0, planId = 'remux-plan-1', draftId = 'remux-draft-1', target = 'matroska';
  let phase = 'ready', decisions = ['decision-other'], sourceAuthorized = false;
  const snapshot = (changes = {}) => ({ revision: ++revision, phase, operation: 'remux', batchId: 'remux-batch', planId,
    counts: {}, settings: null, remuxSupport: { notice: 'Exact family qualification only; other inputs remain refused.', targets: ['matroska', 'mp4', 'mov'] },
    operationDraft: { id: draftId, revision: draftRevision, operation: 'remux', frozen: phase === 'running',
      batchDefaults: { values: { remuxTarget: target } }, files: ['remux-a', 'remux-b'].map(fileId => ({ fileId,
        request: { operation: 'remux', target, range: null, resolution: 'source', audioPolicy: 'copy' } })) },
    items: ['remux-a', 'remux-b'].map((id, index) => {
      const decisionId = index ? 'decision-other' : 'decision-a';
      const omitted = decisions.includes(decisionId);
      return { id, name: `Remux ${index + 1}.mkv`, outputName: `Remux ${index + 1}_Remux.mkv`,
        status: phase === 'running' ? index ? 'running' : 'unprocessed' : index ? generated && !sourceAuthorized ? 'generated' : 'ready' : 'unsupported',
        reason: index ? '' : 'Unknown relationships remain blocked.', origin: { kind: generated && index ? 'generated' : 'original' }, reencodeAuthorized: sourceAuthorized && index === 1,
        remux: { target, status: index ? 'qualified' : 'blocked', notice: 'Only main can qualify this file.',
          streams: [{ streamIndex: index + 5, codecType: 'subtitle', codecName: 'example', action: omitted ? 'explicitly-omitted' : index ? 'preserve-copy' : 'blocked',
            label: `<stream ${index + 5}>`, reasons: ['Representation needs review.'], representations: ['Declared equivalent representation.'] }],
          blockers: index ? [] : [{ code: 'RELATIONSHIPS_UNKNOWN', message: 'Unknown relationships remain blocked.', streamIndex: null }],
          omissionCandidates: [{ id: decisionId, streamIndex: index + 5, label: `<stream ${index + 5}>`, reasons: ['Exact unsupported stream.'], target }],
          omissionDecisionIds: omitted ? [decisionId] : [] } };
    }), ...changes });
  const h = await harness({
    getCapabilities: async () => ({ profiles: unavailableEncoder ? [] : [profile], recipes: [], versions: {} }),
    getPreferences: async () => ({ settingsByProfile: {}, inputFolder: { id: 'input-token', path: 'D:\\owned-input' }, outputFolder: { id: 'output-token', path: 'D:\\owned-output' }, notices: [] }),
    saveSettings: async () => ({ notices: [] }),
    prepareRemuxBatch: async request => { target = request.target; planId = `remux-plan-${revision}`; draftId = `remux-draft-${revision}`; draftRevision = 0; decisions = []; return snapshot(); },
    setRemuxOmissions: async request => {
      decisions = [...request.decisionIds]; draftRevision++; planId = `remux-plan-${revision}`;
      const changes = await onOmission?.({ request, snapshot, update: changes => h.update(snapshot(changes)) });
      return snapshot(changes);
    },
    reencodeOutputs: async () => { sourceAuthorized = true; return snapshot(); },
    startBatch: async () => { phase = 'running'; return snapshot({ progress: { stage: 'encoding', fileId: 'remux-b', seconds: 1, percent: 12 } }); },
    getEncodingDetails: async () => ({ kind: 'resolved-argument-template', args: ['-c', 'copy', '<owned-stage>'], executable: 'D:\\owned\\ffmpeg.exe', destination: 'D:\\owned-output\\result.mkv', notice: 'Canonical main plan.', outputPlaceholder: '<owned-stage>' }),
  }, { narrow });
  const initial = snapshot(); h.update(initial);
  return { ...h, initial, snapshot };
}

test('Encode timecode loss uses named exact-set IPC, clear functional warning and focus restoration', async () => {
  const { OperationDraft } = require('../src/operation-draft.cjs');
  const ids = ['11345678-1234-4234-8234-123456789abc', '22345678-1234-4234-8234-123456789abc'];
  const draft = new OperationDraft({ operation: 'encode', appDefaults: defaults().defaults, appDefaultsRevision: 4 });
  draft.addSources(ids.map(fileId => ({ fileId, identityRevision: 0 })));
  let decisions = ['decision-other'], revision = 1, planId = 'encode-preservation-plan-1';
  const snapshot = (phase = 'ready') => ({ revision: ++revision, phase, operation: 'encode', batchId: 'preservation-batch', planId,
    settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 }, operationDraft: draft.snapshot(), counts: {},
    items: ids.map((id, index) => { const decisionId = index ? 'decision-other' : 'decision-a', chosen = decisions.includes(decisionId);
      return { id, name: `Source ${index}.mov`, outputName: `Source ${index}_H265-CPU.mkv`, status: chosen ? 'ready' : 'unsupported',
        reason: chosen ? '' : 'Explicitly review this timed track and its link.', operationRequest: draft.fileRequest(id),
        encodePreservation: { target: 'matroska', status: chosen ? 'qualified' : 'blocked', notice: 'Full source; no settings change.',
          streams: [{ streamIndex: 0, action: 'encode-video', label: 'Video' }, { streamIndex: 1, action: 'preserve-copy', label: 'Audio' },
            { streamIndex: 2, action: chosen ? 'explicitly-omitted' : 'blocked', label: '<timed tmcd track>', reasons: ['Timed track and linked editing/synchronization relationship are lost. Starting text is not equivalent.'] }],
          omissionCandidates: [{ id: decisionId, streamIndex: 2, label: '<timed tmcd track> and link', target: 'matroska', reasons: ['Functional timing relationship loss; original preserved.'] }],
          omissionDecisionIds: chosen ? [decisionId] : [] } }; }) });
  const h = await harness({
    setEncodePreservationDecisions: async request => { request = plain(request);
      assert.deepEqual(Object.keys(request).sort(), ['decisionIds', 'draftId', 'planId', 'revision']);
      assert.equal(request.planId, planId); decisions = request.decisionIds;
      draft.invalidatePreparedChoices({ draftId: request.draftId, revision: request.revision });
      planId = `encode-preservation-plan-${revision}`; h.update(snapshot('preparing')); return snapshot(); },
    getEncodingDetails: async () => ({ kind: 'resolved-argument-template', args: [], notice: 'Main-selected mapping.' }),
  });
  h.update(snapshot());
  await h.byId('batch-items').children[0].querySelector('[data-testid="inspect-file"]').click();
  const slot = h.byId('focused-file-details-slot'), details = slot.querySelector('[data-testid="remux-preservation"]');
  assert.equal(details.hidden, false); assert.match(details.textContent, /Encode video.*Preserve by stream copy.*editing\/synchronization.*not equivalent/);
  let button = details.querySelector('[data-testid="encode-preservation-decision"]');
  assert.match(button.textContent, /Omit this timed track and link/); button.focus(); await button.click();
  assert.deepEqual(h.calls.find(call => call.name === 'setEncodePreservationDecisions').args[0].decisionIds, ['decision-other', 'decision-a']);
  assert.equal(h.calls.some(call => call.name === 'setRemuxOmissions'), false);
  button = slot.querySelector('[data-testid="encode-preservation-decision"]');
  assert.match(button.textContent, /Require preservation/); assert.equal(h.document.activeElement, button);
  assert.match(details.textContent, /<timed tmcd track> · Omission included in the prepared plan/);
  const refused = snapshot();
  refused.items[0].status = 'unsupported';
  refused.items[0].reason = 'The final command could not be prepared.';
  h.update(refused);
  assert.match(details.textContent, /<timed tmcd track> · Omission requested/);
  assert.match(details.textContent, /These effects apply only if the plan includes the omission\. Timed track and linked editing\/synchronization relationship are lost/);
  assert.match(details.textContent, /No prepared output is available for this file/);
  assert.doesNotMatch(details.textContent, /Omission included in the prepared plan|The prepared plan omits this stream/);
  const interrupted = snapshot();
  interrupted.planId = null;
  interrupted.items[0].status = 'unprocessed';
  h.update(interrupted);
  assert.match(details.textContent, /No prepared output is available for this file/);
  assert.doesNotMatch(details.textContent, /Omission included in the prepared plan|The prepared plan omits this stream/);
  h.update(snapshot());
  await details.querySelector('[data-testid="encode-preservation-decision"]').click();
  assert.deepEqual(h.calls.filter(call => call.name === 'setEncodePreservationDecisions').at(-1).args[0].decisionIds, ['decision-other']);
  h.update(snapshot('running')); assert.equal(slot.querySelector('[data-testid="encode-preservation-decision"]')?.disabled ?? true, true);
});

test('Remux preparation uses only folder capabilities and Full target while all encoders are unavailable', async () => {
  const h = await remuxHarness({ unavailableEncoder: true });
  await h.byId('tab-remux').click();
  assert.equal(h.byId('prepare-batch').disabled, true);
  assert.equal(h.byId('prepare-remux').disabled, false);
  assert.equal(h.byId('choose-input').disabled, false); assert.equal(h.byId('choose-output').disabled, false);
  h.byId('remux-target').value = 'mov'; await h.byId('remux-target').emit('change');
  await h.byId('prepare-remux').click();
  assert.deepEqual(h.calls.find(call => call.name === 'prepareRemuxBatch').args,
    [{ inputFolderId: 'input-token', outputFolderId: 'output-token', target: 'mov' }]);
  assert.equal(h.calls.some(call => ['prepareBatch', 'reprepareEncodingSettings'].includes(call.name)), false);
  assert.equal(h.byId('batch-panel').parentElement, h.byId('remux-batch-slot'));
  assert.match(h.byId('effective-settings').textContent, /Full stream copy.*mov.*No transcoding/);
  assert.match(h.byId('remux-support-notice').textContent, /Exact family qualification only/);
});

test('Remux target changes disable old Start and omission authority until new preparation or exact restoration', async () => {
  const h = await remuxHarness();
  assert.equal(h.byId('start-batch').disabled, false);
  const calls = h.calls.length;
  h.byId('remux-target').value = 'mp4'; await h.byId('remux-target').emit('change');
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.byId('remux-target-notice').hidden, false);
  assert.equal(h.byId('batch-items').children[0].querySelector('[data-testid="remux-omission"]').disabled, true);
  h.update(h.snapshot());
  assert.equal(h.byId('remux-target').value, 'mp4', 'unrelated snapshots retain the unprepared target choice');
  assert.equal(h.byId('start-batch').disabled, true);
  h.byId('remux-target').value = 'matroska'; await h.byId('remux-target').emit('change');
  assert.equal(h.byId('start-batch').disabled, false);
  assert.equal(h.byId('remux-target-notice').hidden, true);
  assert.equal(h.calls.length, calls, 'target editing does not call preparation or grant APIs');
});

test('Remux omission actions submit the exact main-issued decision set and retain unrelated file decisions', async () => {
  const h = await remuxHarness();
  const row = h.byId('batch-items').children[0];
  await row.querySelector('[data-testid="inspect-file"]').click();
  const details = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-preservation"]');
  assert.equal(details.hidden, false);
  assert.match(details.textContent, /<stream 5>.*Blocked.*Unknown relationships remain blocked/);
  const button = details.querySelector('[data-testid="remux-omission"]');
  assert.match(button.getAttribute('aria-label'), /<stream 5> for matroska/);
  await button.click();
  assert.deepEqual(h.calls.find(call => call.name === 'setRemuxOmissions').args,
    [{ planId: 'remux-plan-1', draftId: 'remux-draft-1', revision: 0, decisionIds: ['decision-other', 'decision-a'] }]);
  assert.equal(row.querySelector('[data-testid="encode-file"]').disabled, true, 'unresolved blockers cannot become selectable');
  assert.match(details.textContent, /<stream 5> · Omission requested.*Unknown relationships remain blocked/);
  assert.match(details.textContent, /Omission requested\. No prepared output is available for this file\./);
  assert.doesNotMatch(details.textContent, /Omission included in the prepared plan|The prepared plan omits this stream/);
  await details.querySelector('[data-testid="remux-omission"]').click();
  const requests = h.calls.filter(call => call.name === 'setRemuxOmissions');
  assert.deepEqual(requests[1].args[0].decisionIds, ['decision-other']);
  assert.deepEqual(Object.keys(requests[1].args[0]).sort(), ['decisionIds', 'draftId', 'planId', 'revision']);
  await h.byId('batch-items').children[1].querySelector('[data-testid="inspect-file"]').click();
  const qualifiedDetails = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-preservation"]');
  assert.match(qualifiedDetails.textContent, /<stream 6> · Omission included in the prepared plan/);
  assert.match(qualifiedDetails.textContent, /The prepared plan omits this stream/);
});

test('Remux discloses the exact audio shift and sends only an explicit current file choice', async () => {
  const seed = (await remuxHarness()).initial;
  let approved = false, revision = seed.revision;
  const view = () => ({
    ...seed, revision: ++revision, planId: 'audio-plan-' + revision,
    operationDraft: { ...seed.operationDraft, revision, batchDefaults: { values: { remuxTarget: 'mp4' } } },
    items: seed.items.map((item, index) => ({
      ...item, status: index === 0 && !approved ? 'unsupported' : 'ready',
      reason: index === 0 && !approved ? 'Choose the disclosed audio shift before starting this file.' : '',
      remux: { ...item.remux, target: 'mp4', blockers: [], omissionCandidates: [], omissionDecisionIds: [],
        ...(index === 0 ? { audioShift: { id: 'owned-shift', approved, shiftSamples: -3072, milliseconds: 64,
          message: 'This option moves audio 64 ms earlier. The app verifies every sample before saving.' } } : {}) },
    })),
  });
  const h = await harness({ setRemuxAudioChoices: async request => {
    approved = request.decisionIds.includes('owned-shift');
    return view();
  } });
  const start = view();
  h.update(start);
  await h.byId('batch-items').children[0].querySelector('[data-testid="inspect-file"]').click();
  const inspector = h.byId('focused-file-details-slot'), action = () => inspector.querySelector('[data-testid="remux-audio-shift"]');
  assert.match(inspector.textContent, /64 ms earlier/);
  assert.equal(action().textContent, 'Use audio 64 ms earlier');
  assert.equal(h.byId('batch-items').children[0].querySelector('[data-testid="encode-file"]').disabled, true);
  action().focus();
  await action().click();
  assert.deepEqual(h.calls.find(row => row.name === 'setRemuxAudioChoices').args, [{ planId: start.planId,
    draftId: start.operationDraft.id, revision: start.operationDraft.revision, decisionIds: ['owned-shift'] }]);
  assert.equal(action().textContent, 'Remove audio shift choice');
  assert.equal(h.document.activeElement, action());
  const select = h.byId('batch-items').children[0].querySelector('[data-testid="encode-file"]');
  select.checked = true; await select.emit('change');
  assert.match(h.byId('selected-review-list').textContent, /Audio 64 ms earlier/);
  await action().click();
  assert.deepEqual(h.calls.filter(row => row.name === 'setRemuxAudioChoices').at(-1).args[0].decisionIds, []);
  assert.equal(h.byId('batch-items').children[0].querySelector('[data-testid="encode-file"]').disabled, true);
});

test('DOM focus fixture clears removed descendants and refuses detached or disabled focus', () => {
  const h = dom(), container = h.document.createElement('div'), button = h.document.createElement('button');
  h.document.body.append(container); container.append(button); button.focus();
  assert.equal(h.document.activeElement, button);
  container.replaceChildren();
  assert.equal(h.document.activeElement, h.document.body);
  button.focus();
  assert.equal(h.document.activeElement, h.document.body);
  container.append(button); button.disabled = true; button.focus();
  assert.equal(h.document.activeElement, h.document.body);
});

for (const changedDecision of [false, true]) {
  test(`Remux decision reprepare restores ${changedDecision ? 'the same file heading when its decision changes' : 'the exact replacement control'} after inspector movement`, async () => {
    let finish;
    const response = new Promise(resolve => { finish = resolve; });
    const h = await remuxHarness({ onOmission: async ({ update, snapshot }) => {
      update({ phase: 'preparing' });
      await response;
      return changedDecision ? { items: snapshot().items.map(item => item.id === 'remux-a'
        ? { ...item, remux: { ...item.remux, omissionCandidates: [{ ...item.remux.omissionCandidates[0], id: 'replacement-authority' }] } } : item) } : {};
    } });
    await h.byId('tab-remux').click();
    const row = h.byId('batch-items').children[0], selectedRow = h.byId('batch-items').children[1];
    await row.querySelector('[data-testid="inspect-file"]').click();
    const details = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-preservation"]'); details.open = true;
    const original = details.querySelector('[data-testid="remux-omission"]'); original.focus();
    const pending = original.click(); await settle();
    assert.equal(h.byId('file-inspector').parentElement, h.byId('jobs-batch-slot'));
    assert.equal(h.document.activeElement, h.byId('tab-jobs'));
    assert.equal(h.byId('workspace-remux').hidden, false);
    assert.equal(h.document.contains(original), false, 'the preparing snapshot actually removed the activated control');
    finish(); await pending;
    const replacement = details.querySelector('[data-testid="remux-omission"]');
    assert.notEqual(replacement, original);
    assert.equal(h.document.activeElement, changedDecision ? h.byId('focused-file-name') : replacement);
    assert.equal(replacement.disabled, false, 'focus is restored after the final command render enables controls');
    assert.match(h.byId('focused-file-name').textContent, /Remux 1/);
    assert.equal(details.open, true);
    assert.equal(h.byId('file-inspector').parentElement, h.byId('remux-batch-slot'));
    assert.equal(row.querySelector('[data-testid="encode-file"]').checked, false);
    assert.equal(selectedRow.querySelector('[data-testid="encode-file"]').checked, true);
    assert.deepEqual(h.calls.filter(call => call.name === 'setRemuxOmissions').map(call => call.args[0].decisionIds), [['decision-other', 'decision-a']]);
    assert.equal(h.calls.some(call => ['reencodeOutputs', 'prepareRemuxBatch', 'prepareBatch', 'startBatch'].includes(call.name)), false);
  });
}

test('a pending Remux decision never takes focus back from a deliberate workspace change', async () => {
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  const h = await remuxHarness({ onOmission: async ({ update }) => { update({ phase: 'preparing' }); await response; } });
  await h.byId('tab-remux').click();
  await h.byId('batch-items').children[0].querySelector('[data-testid="inspect-file"]').click();
  const button = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-omission"]'); button.focus();
  const pending = button.click(); await settle();
  await h.byId('tab-help').click();
  const deliberateFocus = h.document.activeElement;
  finish(); await pending;
  assert.equal(h.byId('workspace-help').hidden, false);
  assert.equal(h.document.activeElement, deliberateFocus);
  assert.equal(h.calls.filter(call => call.name === 'setRemuxOmissions').length, 1);
});

for (const returnToJobs of [false, true]) {
  test(`pending Remux decision preserves manual tab focus ${returnToJobs ? 'back on Jobs' : 'on Remux'} without tab activation`, async () => {
    let finish;
    const response = new Promise(resolve => { finish = resolve; });
    const h = await remuxHarness({ onOmission: async ({ update }) => { update({ phase: 'preparing' }); await response; } });
    await h.byId('tab-remux').click();
    await h.byId('batch-items').children[0].querySelector('[data-testid="inspect-file"]').click();
    const button = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-omission"]'); button.focus();
    const pending = button.click(); await settle();
    assert.equal(h.document.activeElement, h.byId('tab-jobs'));
    await h.byId('tab-jobs').emit('keydown', { key: 'ArrowLeft' });
    if (returnToJobs) await h.byId('tab-remux').emit('keydown', { key: 'ArrowRight' });
    const deliberateFocus = h.document.activeElement;
    assert.equal(deliberateFocus, h.byId(returnToJobs ? 'tab-jobs' : 'tab-remux'));
    finish(); await pending;
    assert.equal(h.document.activeElement, deliberateFocus);
    assert.equal(h.byId('workspace-remux').hidden, false, 'manual tab focus never activated another workspace');
    assert.equal(h.calls.filter(call => call.name === 'setRemuxOmissions').length, 1);
  });
}

test('Remux uses generated-source authorization with copy wording and shares the actual Jobs and argument view', async () => {
  const h = await remuxHarness({ generated: true });
  await h.byId('tab-remux').click();
  const row = h.byId('batch-items').children[1];
  assert.match(row.querySelector('[data-testid="reencode-output"]').textContent, /Use this generated output as a Remux source/);
  assert.doesNotMatch(h.byId('reencode-warning').textContent, /additional quality loss/);
  assert.match(h.byId('location-source-permission').textContent, /permission as sources for this Remux batch/);
  assert.match(h.byId('generated-source-permission').textContent, /Remux source permission applies only to unchanged files in this preparation/);
  assert.doesNotMatch(h.byId('reencode-toolbar').textContent, /re-encoding/i);
  await h.byId('tab-encode').click();
  assert.match(h.byId('location-source-permission').textContent, /re-encoding permission/);
  await h.byId('tab-remux').click();
  await row.querySelector('[data-testid="reencode-output"]').click();
  assert.deepEqual(h.calls.find(call => call.name === 'reencodeOutputs').args, [{ planId: 'remux-plan-1', fileIds: ['remux-b'] }]);
  assert.match(row.querySelector('[data-testid="origin-label"]').textContent, /Remux source authorized/);
  const command = row.querySelector('[data-testid="encoding-details"]'); command.open = true; await command.emit('toggle');
  assert.deepEqual(h.calls.find(call => call.name === 'getEncodingDetails').args, [{ planId: 'remux-plan-1', fileId: 'remux-b' }]);
  assert.match(row.querySelector('[data-testid="resolved-args"]').textContent, /"copy"/);
  await h.byId('start-batch').click();
  assert.deepEqual(h.calls.find(call => call.name === 'startBatch').args, [{ planId: 'remux-plan-1', fileIds: ['remux-b'] }]);
  assert.equal(h.byId('workspace-jobs').hidden, false);
  assert.equal(h.byId('batch-items').children[1], row);
  assert.equal(h.byId('batch-panel').parentElement, h.byId('jobs-batch-slot'));
  assert.match(h.byId('phase-badge').textContent, /Remuxing/);
  assert.match(h.byId('progress-label').textContent, /Remux progress/);
  assert.equal(h.byId('cancel-batch').disabled, false);
});

test('Remux narrow drawer and Encode-only settings retain source selection without changing operation authority', async () => {
  const h = await remuxHarness({ narrow: true });
  await h.byId('tab-remux').click();
  const row = h.byId('batch-items').children[1];
  assert.match(h.byId('hidden-selected-count').textContent, /1 selected hidden/);
  await h.byId('remux-files-toggle').click();
  assert.equal(h.byId('remux-files-toggle').getAttribute('aria-expanded'), 'true');
  assert.equal(h.byId('workspace-remux').className.includes('files-drawer-open'), true);
  assert.match(h.byId('hidden-selected-count').textContent, /1 selected hidden/, 'attention filter still hides the selected qualified file');
  await h.byId('workspace-remux').emit('keydown', { key: 'Escape' });
  assert.equal(h.document.activeElement, h.byId('remux-files-toggle'));
  assert.match(h.byId('hidden-selected-count').textContent, /1 selected hidden/);
  await h.byId('tab-encode').click();
  h.byId('preset').value = 'medium'; await h.byId('preset').emit('change');
  assert.equal(h.byId('start-batch').disabled, false);
  assert.equal(row.querySelector('[data-testid="encode-file"]').checked, true);
  assert.equal(h.byId('batch-panel').parentElement, h.byId('remux-batch-slot'));
  assert.equal(h.calls.some(call => ['prepareRemuxBatch', 'prepareBatch', 'setRemuxOmissions', 'startBatch'].includes(call.name)), false);
});

test('R06 responsive focus: open Remux drawer keeps file-list focus but hands off the desktop-only collapse button', async () => {
  const h = await remuxHarness();
  await h.byId('tab-remux').click();
  const trigger = h.byId('remux-files-toggle'), collapse = h.byId('preview-collapse'), filter = h.byId('batch-filter');
  const row = h.byId('batch-items').children[1], selected = row.querySelector('[data-testid="encode-file"]');
  h.setNarrow(true);
  await trigger.click();
  const calls = [...h.calls];
  filter.focus();
  h.setNarrow(false); h.setNarrow(true);
  assert.equal(h.document.activeElement.id, filter.id, 'the open drawer filter remains visible');
  h.setNarrow(false);
  collapse.focus(); h.setNarrow(true);
  assert.equal(h.document.activeElement.id, trigger.id, 'Collapse is desktop-only even when the drawer is open');
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(h.byId('workspace-remux').hidden, false);
  assert.equal(selected.checked, true);
  assert.equal(h.byId('start-batch').disabled, false);
  assert.deepEqual(h.calls, calls);
});

test('Q06 subtitle cue disclosure follows the prepared range and the published result', async () => {
  const range = { startUs:480000, endUs:1920000 };
  const h = await processingHarness({durationSeconds:3.2,rangeLimitUs:3200000,fileOverrides:[{range}]});
  const changes = [
    { ordinal:2, original:{startTicks:'320',endTicks:'700',timestampScaleNs:'1000000'}, output:{startMs:'0',endMs:'220'}, text:'private cue sentinel' },
    { ordinal:6, original:{startTicks:'1700',endTicks:'2120',timestampScaleNs:'1000000'}, output:{startMs:'1220',endMs:'1440'} },
  ];
  const ready = h.snapshot(); ready.items[0].subtitleChanges = changes; h.update(ready);
  const disclosure = h.row(0).querySelector('[data-testid="subtitle-range-changes"]');
  assert.equal(disclosure.hidden,false);
  assert.match(disclosure.textContent,/Subtitle cues that will be clipped/);
  assert.deepEqual(disclosure.querySelector('ul').children.map(node=>node.textContent), [
    'Cue 2, 0.32–0.7 s in the source → 0–0.22 s in the export',
    'Cue 6, 1.7–2.12 s in the source → 1.22–1.44 s in the export',
  ]);
  assert.doesNotMatch(disclosure.textContent,/private cue sentinel/);
  h.control(0,'start').value='0.5'; await h.control(0,'start').emit('input');
  assert.equal(disclosure.hidden,true,'an unsent edit hides stale planned cue changes');
  assert.equal(disclosure.textContent,'');
  for (const status of ['cancelled','failed','skipped','success']) {
    const next = h.snapshot('completed');
    Object.assign(next.items[0],{status,subtitleChanges:changes,outputDisposition:{published:false}});
    h.update(next); assert.equal(disclosure.hidden,true,status);
  }
  const completed = h.snapshot('completed');
  Object.assign(completed.items[0],{status:'success',subtitleChanges:changes,outputDisposition:{published:true}});
  h.update(completed);
  assert.equal(disclosure.hidden,false);
  assert.equal(disclosure.querySelector('ul').getAttribute('aria-label'),'Clipped subtitle cues');
  await h.row(0).querySelector('[data-testid="inspect-file"]').click();
  assert.equal(h.byId('focused-file-details-slot').contains(disclosure),true);
  const malformed = h.snapshot('completed');
  Object.assign(malformed.items[0],{status:'success',subtitleChanges:[{ordinal:0}],outputDisposition:{published:true}});
  h.update(malformed); h.update({...malformed,revision:malformed.revision+1});
  assert.equal(disclosure.hidden,true);
});

test('packet-aligned audio discloses signed edges only for the current plan or published result', async () => {
  const range = { startUs: 1013000, endUs: 5546667 };
  const h = await processingHarness({ durationSeconds: 8, rangeLimitUs: 8000000, fileOverrides: [{ range }] });
  const edges = { start: { numerator: '1', denominator: '125' }, end: { numerator: '-1', denominator: '3000000' },
    startDifferenceUs: 8000, endDifferenceUs: 0 };
  const ready = h.snapshot(); ready.items[0].aacRangeEdges = edges; h.update(ready);
  const disclosure = h.row(0).querySelector('[data-testid="aac-range-edges"]');
  assert.equal(disclosure.hidden, false);
  assert.equal(disclosure.textContent, 'Planned AAC packet boundaries. Start about 8.000 ms later than requested. End less than 0.001 ms earlier than requested.');
  h.control(0, 'start').value = '1.2'; await h.control(0, 'start').emit('input');
  assert.equal(disclosure.hidden, true);
  const completed = h.snapshot('completed');
  Object.assign(completed.items[0], { status: 'success', aacRangeEdges: edges, outputDisposition: { published: false } });
  h.update(completed);
  assert.equal(disclosure.hidden, true);
  completed.items[0].outputDisposition.published = true;
  h.update({ ...completed, revision: completed.revision + 1 });
  assert.equal(disclosure.hidden, false);
  assert.match(disclosure.textContent, /^Copied AAC packet boundaries/);
});

test('chapter counts follow a current range plan and a confirmed published output', async () => {
  const range = { startUs: 600001, endUs: 1999999 };
  const h = await processingHarness({ durationSeconds: 3, rangeLimitUs: 3000000, fileOverrides: [{ range }] });
  const counts = { kept: 2, clipped: 2, removed: 0 };
  const ready = h.snapshot();
  ready.items[0].chapterRangeInfo = counts;
  h.update(ready);
  const detail = h.row(0).querySelector('[data-testid="chapter-range-info"]');
  assert.equal(detail.hidden, false);
  assert.equal(detail.textContent, 'Planned chapters. 2 kept, 2 clipped at the range edges, 0 outside the range.');
  h.control(0, 'start').value = '0.8';
  await h.control(0, 'start').emit('input');
  assert.equal(detail.hidden, true);

  const completed = h.snapshot('completed');
  Object.assign(completed.items[0], { status: 'success', chapterRangeInfo: counts, outputDisposition: { published: false } });
  h.update(completed);
  assert.equal(detail.hidden, true);
  completed.items[0].outputDisposition.published = true;
  h.update({ ...completed, revision: completed.revision + 1 });
  assert.equal(detail.hidden, false);
  assert.equal(detail.textContent, 'Saved chapters. 2 kept, 2 clipped at the range edges, 0 outside the range.');
});

test('a finished changed-path row shows asked versus kept timing and the AAC delay as plain read-only text', async () => {
  const h = await processingHarness({ durationSeconds: 4, rangeLimitUs: 4000000 });
  const timing = { timeline: 'request-relative', requested: { startUs: 3000000, endUs: null }, resolved: { startUs: 3000000, endUs: 4000000 },
    video: { startUs: 3000000, endUs: 4000000, frames: 30, outputStartUs: 0, outputEndUs: 1000000 },
    audio: [{ inputIndex: 1, mode: 'precision-aac', startUs: 2999979, endUs: 4000000, outputStartUs: 0, outputEndUs: 1000021,
      encoderDelaySamples: 1024, discardPaddingSamples: 448, sampleCountDifference: -1 }] };
  const finished = h.snapshot('completed');
  finished.items[0] = { ...finished.items[0], status: 'success', outcome: 'saved', timing };
  finished.items[1] = { ...finished.items[1], status: 'success', outcome: 'saved' };
  h.update(finished);
  const line = h.row(0).querySelector('[data-testid="operation-timing"]');
  assert.equal(line.hidden, false);
  assert.equal(line.textContent, 'Trim asked: 3 s to the file end (4 s). Video kept 3–4 s (30 frames). '
    + 'Audio 1: kept 2.999979–4 s; AAC start delay 1024 samples, end padding 448 samples; -1 samples versus the source.');
  assert.equal(line.children.length, 0);
  // Ordinary rows (no timing) and malformed timing show nothing; a row that is not a success shows nothing.
  assert.equal(h.row(1).querySelector('[data-testid="operation-timing"]').hidden, true);
  for (const bad of [{ ...timing, audio: 'x' }, { ...timing, video: { ...timing.video, endUs: 2000000 } }, { ...timing, resolved: null },
    { ...timing, audio: [{ ...timing.audio[0], inputIndex: '1' }] }, { ...timing, audio: Array(65).fill(timing.audio[0]) }]) {
    const next = h.snapshot('completed'); next.items[0] = { ...next.items[0], status: 'success', outcome: 'saved', timing: bad }; h.update(next);
    assert.equal(h.row(0).querySelector('[data-testid="operation-timing"]').hidden, true, JSON.stringify(bad).slice(0, 80));
  }
  const failed = h.snapshot('failed'); failed.items[0] = { ...failed.items[0], status: 'failed', timing }; h.update(failed);
  assert.equal(h.row(0).querySelector('[data-testid="operation-timing"]').hidden, true);
  const show = (value, status = 'success') => { const next = h.snapshot('completed');
    next.items[0] = { ...next.items[0], status, outcome: status === 'success' ? 'saved' : 'destination-collision', timing: value }; h.update(next);
    const element = h.row(0).querySelector('[data-testid="operation-timing"]'); return element.hidden ? null : element.textContent; };
  for (const status of ['skipped', 'cancelled', 'validating']) assert.equal(show(timing, status), null, status);
  for (const bad of [{ ...timing, timeline: undefined }, { ...timing, timeline: 'other' }, { ...timing, requested: { startUs: -1, endUs: null } },
    { ...timing, video: { ...timing.video, frames: -1 } }, { ...timing, audio: [{ ...timing.audio[0], inputIndex: -1 }] }]) assert.equal(show(bad), null, JSON.stringify(bad).slice(0, 80));
  // Negative delay or padding counts never print; the rest of the line still describes the kept span.
  assert.doesNotMatch(show({ ...timing, audio: [{ ...timing.audio[0], encoderDelaySamples: -1 }] }), /AAC/);
  assert.equal(show({ ...timing, requested: { startUs: null, endUs: 1000000 }, resolved: { startUs: 0, endUs: 1000000 },
    video: { ...timing.video, startUs: 0, endUs: 1000000 }, audio: [] }), 'Trim asked: the file start (0 s) to 1 s. Video kept 0–1 s (30 frames).');
  assert.equal(show({ timeline: 'source-timestamps', requested: null, resolved: null, video: timing.video, audio: [{ ...timing.audio[0], sampleCountDifference: 0 }] }),
    'Audio 1: AAC start delay 1024 samples, end padding 448 samples.');
});

test('a remux generation history line names copied and omitted streams and never shows encoder settings', async () => {
  const h = await harness(), previous = { version: 4, kind: 'remux', inputFamily: 'isobmff', target: 'matroska',
    streams: [{ codecType: 'video', codecName: 'h264' }, { codecType: 'audio', codecName: 'aac' }], omittedStreams: [{ codecType: 'subtitle', codecName: 'mov_text' }],
    bitstreamFilters: [], appVersion: '0.7.0-alpha.1', createdAt: '2026-11-12T18:00:00.000Z', runtimeVersion: '<img src=x> runtime' };
  h.update(completedSnapshot([completedItem({ status: 'generated', outputAccess: undefined, outputDisposition: undefined,
    origin: { kind: 'generated', previousGeneration: previous } })]));
  const row = h.byId('batch-items').children[0], summary = row.querySelector('[data-testid="previous-generation"]'), details = row.querySelector('[data-testid="previous-generation-details"]');
  assert.equal(summary.textContent, 'Remux · MP4/MOV to MKV · 2 streams copied · 1 omitted · no new encoding generation');
  assert.match(details.textContent, /no encoder settings were recorded/); assert.doesNotMatch(details.textContent, /undefined|\[\]/);
  assert.equal(details.querySelectorAll('img').length, 0);
  assert.equal(row.querySelector('.argument-list').hidden, true);
});

test('fixed candidate settings display does not claim production defaults or broad depth support',async()=>{
 const fixed={...profile,id:'h264-cpu',label:'H264 · CPU',candidateFixedSettings:true,presets:['veryfast'],defaultPreset:'veryfast',quality:{mode:'CRF',min:23,max:23,default:23},bitDepths:[8],supportedBitDepths:[8]};
 const h=await harness({getCapabilities:async()=>({profiles:[fixed],recipes:[],versions:{}}),getPreferences:async()=>({settingsByProfile:{},profileId:'h264-cpu',notices:[]})});
 assert.equal(h.byId('tested-default').textContent,'Candidate settings');assert.match(h.byId('default-help-text').textContent,/not the production Tested Default/);
 assert.equal(h.byId('tested-default-values').textContent,'Preset veryfast · CRF 23');
 assert.match(h.byId('profile-description').textContent,/8-bit supported/);assert.doesNotMatch(h.byId('profile-description').textContent,/10-bit/);
 const generic=await harness();assert.equal(generic.byId('tested-default').textContent,'Tested Default');
});


test('terminal batch elapsed retains whole multi-file total without live ETA and stays frozen', async () => {
 const h = await harness();
 const items = ['a','b'].map(id=>({id,name:id+'.mkv',status:'running',summary:{}}));
 const base = {batchId:'elapsed-batch',items,counts:{},settings:{profileId:'h265-cpu',preset:'slow',quality:25}};
 h.update({...base,revision:2,phase:'running',elapsedSeconds:60,progress:{fileId:'b',seconds:3,etaSeconds:7}});
 assert.equal(h.byId('monitor-panel').hidden,false);h.tick(2000);assert.equal(h.byId('elapsed').textContent,'01:02');
 h.update({...base,revision:3,phase:'completed',elapsedSeconds:125.9,items:items.map(x=>({...x,status:'success'})),progress:{fileId:'b',seconds:3,etaSeconds:7}});
 assert.equal(h.byId('monitor-panel').hidden,true);assert.equal(h.byId('results-panel').hidden,false);
 assert.equal(h.byId('result-elapsed').textContent,'02:05');assert.equal(h.byId('result-elapsed-label').textContent,'Batch elapsed');
 assert.match(h.byId('result-elapsed-note').textContent,/all selected files/);h.tick(10000);assert.equal(h.byId('result-elapsed').textContent,'02:05');
 h.update({...base,revision:4,phase:'preparing',elapsedSeconds:0,preparation:{total:2,resolved:0}});
 assert.equal(h.byId('results-panel').hidden,true);assert.equal(h.byId('result-elapsed').textContent,'—');assert.equal(h.byId('result-elapsed-note').textContent,'');
});
for (const phase of ['failed','cancelled']) test(phase+' retains settled elapsed without claiming completed encoding',async()=>{
 const h=await harness();h.update({revision:2,batchId:'stopped',phase,items:[],counts:{},elapsedSeconds:42,preparation:{total:2,resolved:1}});
 assert.equal(h.byId('result-elapsed').textContent,'00:42');assert.equal(h.byId('result-elapsed-label').textContent,'Operation elapsed');
 assert.match(h.byId('result-elapsed-note').textContent,/preparation if stopped before Start/);h.tick(5000);assert.equal(h.byId('result-elapsed').textContent,'00:42');
});
test('terminal missing or invalid elapsed is unavailable, not fabricated zero',async()=>{
 const h=await harness();let revision=1;for(const elapsedSeconds of [undefined,NaN,-1,Infinity]){
 h.update({revision:++revision,batchId:'missing',phase:'completed',items:[],counts:{},elapsedSeconds});assert.equal(h.byId('result-elapsed').textContent,'—');}
});

test('New batch navigates without erasing completed elapsed; actual Prepare clears terminal result',async()=>{
 let preparations=0;
 const h=await harness({getPreferences:async()=>({settingsByProfile:{},inputFolder:{id:'input',displayPath:'/input',available:true},outputFolder:{id:'output',displayPath:'/output',available:true},profileId:'h265-cpu',notices:[]}),
 saveSettings:async()=>({notices:[]}),
 prepareBatch:async()=>{preparations++;return {revision:3,phase:'ready',planId:'new-plan',items:[],counts:{},elapsedSeconds:0};}});
 h.update({revision:2,phase:'completed',batchId:'old-batch',planId:'old-plan',items:[],counts:{},elapsedSeconds:22.205});
 assert.equal(h.byId('result-elapsed').textContent,'00:22');
 await h.byId('new-batch').click();
 assert.equal(preparations,0);assert.equal(h.byId('workspace-encode').hidden,false);
 assert.equal(h.byId('results-panel').hidden,false);assert.equal(h.byId('result-elapsed').textContent,'00:22');
 await h.byId('prepare-batch').click();
 assert.equal(preparations,1);assert.equal(h.byId('results-panel').hidden,true);
 assert.equal(h.byId('result-elapsed').textContent,'—');assert.equal(h.byId('result-elapsed-note').textContent,'');
});

for (const operation of ['encode', 'remux']) {
  test(`New batch moves focus from completed Jobs to visible ${operation} setup without submitting work`, async () => {
    for (const detail of [0, 1]) { // Browser keyboard/assistive activation, then a pointer click.
      const h = await harness();
      h.update({ revision: 2, phase: 'completed', operation, batchId: `done-${operation}`, items: [], counts: {}, elapsedSeconds: 22 });
      await h.byId('tab-jobs').click();
      const jobs = h.byId('workspace-jobs'), setup = h.byId(`workspace-${operation}`), button = h.byId('new-batch');
      assert.equal(jobs.hidden, false);
      button.focus();
      assert.equal(h.document.activeElement, button);
      const callsBefore = h.calls.length;
      await button.emit('click', { detail });
      assert.equal(jobs.hidden, true);
      assert.equal(setup.hidden, false);
      assert.equal(setup.tabIndex, 0, 'native tabpanel is programmatically focusable');
      assert.equal(h.document.activeElement?.id, setup.id, 'focus must leave the button in the hidden Jobs panel');
      for (let node = h.document.activeElement; node; node = node.parentElement) assert.equal(Boolean(node.hidden), false, node.id);
      assert.equal(h.byId(`tab-${operation}`).getAttribute('aria-selected'), 'true');
      assert.equal(h.byId(operation === 'remux' ? 'remux-heading' : 'setup-heading').scrolled, true);
      assert.equal(h.byId('result-elapsed').textContent, '00:22');
      assert.equal(h.calls.slice(callsBefore).some(call => /^(?:prepare|start|cancel|save)/i.test(call.name)), false);
    }
  });
}

test('internal remux-only projection initializes real renderer without encoder availability', async () => {
  const h = await harness({
    getCapabilities: async () => ({ profiles: [], recipes: [], vendorProfiles: [], versions: {}, backendDiscovery: { profiles: [], notices: ['Internal MP4 stream-copy only; encoder discovery not run.'] } }),
    getSnapshot: async () => ({ revision: 1, phase: 'idle', items: [], counts: {}, remuxSupport: { targets: ['mp4'], notice: 'Internal MP4 only.' } }),
    getPreferences: async () => ({ settingsByProfile: {}, inputFolder: {id:'input-token',displayPath:'input'}, outputFolder:{id:'output-token',displayPath:'output'}, profileId:'',notices:[] }),
    prepareRemuxBatch: async () => ({revision:2,phase:'ready',operation:'remux',items:[],counts:{}}),
  });
  await h.byId('tab-remux').click();
  assert.equal(h.byId('prepare-batch').disabled,true);
  h.byId('remux-target').value='mp4';await h.byId('remux-target').emit('change');
  assert.equal(h.byId('prepare-remux').disabled,false);await h.byId('prepare-remux').click();
  assert.deepEqual(h.calls.find(call=>call.name==='prepareRemuxBatch').args,[{inputFolderId:'input-token',outputFolderId:'output-token',target:'mp4'}]);
  assert.equal(h.calls.some(call=>call.name==='prepareBatch'),false);
});

test('main target projection preserves saved unavailable choice and explicit selection without writes', async () => {
  const h = await remuxHarness();
  await h.byId('tab-settings').click();
  await h.byId('tab-remux').click();
  const update = targets => h.update(h.snapshot({ remuxSupport: { targets, notice: 'MP4 only.' } }));
  update(['mp4']);
  assert.equal(h.byId('remux-target').value, 'matroska');
  assert.equal(h.byId('prepare-remux').disabled, true);
  assert.match(h.byId('remux-target-notice').textContent, /unavailable.*Choose mp4 explicitly/);
  assert.equal(h.byId('remux-target').options[0].disabled, true);
  await h.byId('prepare-remux').emit('click');
  assert.equal(h.calls.some(call => call.name === 'prepareRemuxBatch'), false);
  h.byId('remux-target').value = 'mp4'; await h.byId('remux-target').emit('change');
  update(['mp4']); update(['mp4']);
  assert.equal(h.byId('remux-target').value, 'mp4');
  assert.equal(h.byId('prepare-remux').disabled, false);
  assert.match(h.byId('remux-target-notice').textContent, /Target changed from prepared matroska/);
  assert.match(h.byId('remux-target-summary').textContent, /Saved preference: matroska/);
  assert.equal(h.calls.some(call => ['saveAppSettings', 'saveSettings'].includes(call.name)), false);
  await h.byId('prepare-remux').click();
  assert.equal(h.calls.filter(call => call.name === 'prepareRemuxBatch').length, 1);
  update(['matroska', 'mp4', 'mov']);
  assert.equal(h.byId('remux-target').options.every(option => !option.disabled && !option.textContent.includes('unavailable')), true);
});

test('missing, empty or malformed target projection refuses synthetic prepare without rewriting choice', async () => {
  for (const targets of [undefined, [], 'mp4', ['mp4', 'unknown'], [null]]) {
    const h = await remuxHarness();
    h.update(h.snapshot({ remuxSupport: { targets } }));
    assert.equal(h.byId('prepare-remux').disabled, true);
    await h.byId('prepare-remux').emit('click');
    assert.equal(h.calls.some(call => call.name === 'prepareRemuxBatch'), false);
    assert.equal(h.byId('remux-target').value, 'matroska');
    assert.match(h.byId('remux-target-notice').textContent, /unavailable/);
  }
});

test('prepare rechecks current main target availability and selection after pending settings save', async () => {
  for (const change of ['capability', 'selection']) {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const h = await harness({
      getSnapshot: async () => ({ revision: 1, phase: 'idle', items: [], counts: {}, remuxSupport: { targets: ['matroska', 'mp4', 'mov'] } }),
      getPreferences: async () => ({ settingsByProfile: {}, profileId: 'h265-cpu', inputFolder: {id:'in'}, outputFolder:{id:'out'}, notices:[] }),
      saveSettings: async () => { await pending; return {notices:[]}; },
      prepareRemuxBatch: async () => { throw new Error('Must not dispatch stale target'); },
    });
    h.byId('quality').value = '24'; await h.byId('quality').emit('input');
    const clicked = h.byId('prepare-remux').emit('click');
    await settle();
    assert.equal(h.calls.some(call => call.name === 'saveSettings'), true);
    if (change === 'capability') h.update({revision:2,phase:'idle',items:[],counts:{},remuxSupport:{targets:['mp4']}});
    else { h.byId('remux-target').value = 'mov'; await h.byId('remux-target').emit('change'); }
    release(); await clicked; await settle();
    assert.equal(h.calls.some(call => call.name === 'prepareRemuxBatch'), false);
    assert.match(h.byId('error-banner').textContent, /availability or selection changed/);
  }
});

test('unified main snapshot permits explicit MP4 Remux after same-session encode completion', async () => {
 const marker={enabled:true,composition:'unified-linux-operations-v1',relaunchRequired:false};
 const state=(revision,phase)=>({revision,phase,batchId:'encode-owner',items:[],counts:{},developerProduct:marker,remuxSupport:{targets:['mp4']}});
 const h=await harness({getSnapshot:async()=>state(1,'idle'),getPreferences:async()=>({settingsByProfile:{},profileId:'h265-cpu',inputFolder:{id:'in'},outputFolder:{id:'out'},notices:[]}),prepareRemuxBatch:async()=>({...state(5,'ready'),operation:'remux'})});
 h.update(state(2,'running'));assert.equal(h.byId('prepare-remux').disabled,true);
 h.update(state(3,'completed'));await h.byId('new-batch').click();await h.byId('tab-remux').click();
 assert.equal(h.byId('remux-target').value,'matroska');assert.equal(h.byId('prepare-remux').disabled,true);
 h.byId('remux-target').value='mp4';await h.byId('remux-target').emit('change');
 assert.equal(h.byId('prepare-remux').disabled,false);await h.byId('prepare-remux').click();
 assert.deepEqual(h.calls.filter(c=>c.name==='prepareRemuxBatch').map(c=>c.args),[[{inputFolderId:'in',outputFolderId:'out',target:'mp4'}]]);
});

test('legacy and malformed developer snapshots cannot unlock Remux through target projection',async()=>{
 for(const developerProduct of [{enabled:true},{enabled:true,composition:'other',relaunchRequired:false},{enabled:true,composition:'unified-linux-operations-v1',relaunchRequired:true}]){
  const h=await harness({getSnapshot:async()=>({revision:1,phase:'idle',items:[],counts:{},developerProduct,remuxSupport:{targets:['mp4']}}),getPreferences:async()=>({settingsByProfile:{},profileId:'h265-cpu',inputFolder:{id:'in'},outputFolder:{id:'out'},notices:[]})});
  h.byId('remux-target').value='mp4';await h.byId('remux-target').emit('change');assert.equal(h.byId('prepare-remux').disabled,true);
  await h.byId('prepare-remux').emit('click');assert.equal(h.calls.some(c=>c.name==='prepareRemuxBatch'),false);
 }
});

test('unified remux permission is rechecked after pending settings persistence',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});
 const state=(revision,composition)=>({revision,phase:'idle',items:[],counts:{},developerProduct:{enabled:true,composition,relaunchRequired:false},remuxSupport:{targets:['mp4']}});
 const h=await harness({getSnapshot:async()=>state(1,'unified-linux-operations-v1'),getPreferences:async()=>({settingsByProfile:{},profileId:'h265-cpu',inputFolder:{id:'in'},outputFolder:{id:'out'},notices:[]}),saveSettings:async()=>{await pending;return {notices:[]};}});
 h.byId('remux-target').value='mp4';await h.byId('remux-target').emit('change');
 h.byId('quality').value='24';await h.byId('quality').emit('input');
 const clicked=h.byId('prepare-remux').emit('click');await settle();assert(h.calls.some(c=>c.name==='saveSettings'));
 h.update(state(2,'legacy-encode-only'));release();await clicked;await settle();
 assert.equal(h.calls.some(c=>c.name==='prepareRemuxBatch'),false);assert.equal(h.byId('prepare-remux').disabled,true);
});

for (const outcome of ['resolved', 'rejected']) test(`pending Cancel locks terminal setup until its ${outcome} promise settles`, async () => {
  let resolveCancel, rejectCancel;
  const cancellation = new Promise((resolve, reject) => { resolveCancel = resolve; rejectCancel = reject; });
  const h = await harness({ cancelBatch: () => cancellation });
  const running = { revision: 2, phase: 'running', batchId: 'cancel-race', planId: 'cancel-plan', items: [], counts: {},
    progress: { percent: 37.6, speed: 1.2, etaSeconds: 44, seconds: 3 } };
  h.update(running);
  await h.byId('tab-jobs').click();
  const pending = h.byId('cancel-batch').click();
  await settle();
  assert.equal(h.byId('phase-badge').textContent, 'Cancelling');
  assert.equal(h.byId('eta').textContent, '—');
  assert.equal(h.byId('speed').textContent, '—');
  assert.equal(h.byId('active-job-progress')._value, undefined);
  const terminal = { ...running, revision: 3, phase: 'cancelled', elapsedSeconds: 13.755, counts: { cancelled: 1 } };
  h.update(terminal); // Main terminal event arrives before the cancel IPC reply.
  for (const id of ['new-batch', 'prepare-batch', 'prepare-remux', 'choose-input', 'choose-output', 'profile', 'remux-target'])
    assert.equal(h.byId(id).disabled, true, id);
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.equal(h.byId('cancel-batch').disabled, true);
  assert.equal(h.byId('cancel-batch').textContent, 'Cancelling…');
  assert.match(h.byId('activity-message').textContent, /cancellation and cleanup to settle/);
  assert.match(h.byId('result-elapsed-note').textContent, /still being awaited/);
  assert.equal(h.byId('eta').textContent, '—');
  await h.byId('new-batch').emit('click'); // Guard also rejects queued/programmatic events.
  assert.equal(h.byId('workspace-jobs').hidden, false);
  assert.equal(h.calls.filter(x => x.name === 'cancelBatch').length, 1);
  if (outcome === 'resolved') resolveCancel(terminal);
  else rejectCancel(new Error('Cancellation reply failed; inspect the retained status.'));
  await pending;
  assert.equal(h.byId('new-batch').disabled, false);
  assert.equal(h.byId('cancel-bar').hidden, true);
  assert.equal(h.byId('phase-badge').textContent, 'Cancelled');
  if (outcome === 'rejected') {
    assert.match(h.byId('error-banner').textContent, /Cancellation reply failed/);
    assert.match(h.byId('result-elapsed-note').textContent, /Cleanup completion is unverified/);
    assert.doesNotMatch(h.byId('result-elapsed-note').textContent, /cleanup finished/);
  }
  await h.byId('new-batch').click();
  assert.equal(h.byId('workspace-encode').hidden, false);
  if (outcome === 'rejected') {
    assert.match(h.byId('result-elapsed-note').textContent, /Cleanup completion is unverified/);
    h.update({ ...terminal, revision: 4 });
    assert.match(h.byId('result-elapsed-note').textContent, /Cleanup completion is unverified/);
    h.update({ ...terminal, revision: 5, phase: 'ready', planId: 'new-accepted-plan' });
    h.update({ ...terminal, revision: 6, planId: 'new-accepted-plan', phase: 'completed' });
    assert.doesNotMatch(h.byId('result-elapsed-note').textContent, /unverified/);
  }
});


test('finished trim inspector labels retained inspection as source metadata, never output duration',async()=>{
 const h=await harness();const summary={width:1920,height:1080,frameRate:30,bitDepth:8,durationSeconds:31,streamCounts:{audio:1}};
 const item=completedItem({summary,reason:''});h.update(completedSnapshot([item]));
 const row=h.byId('batch-items').children[0];await row.querySelector('[data-testid="inspect-file"]').click();
 const text=row.querySelector('[data-testid="source-media-summary"]')||h.byId('focused-file-details-slot').querySelector('[data-testid="source-media-summary"]');
 assert.match(text.textContent,/^Source metadata: 1920 × 1080.*00:31.*1 audio/);
 assert.match(h.byId('focused-file-summary').textContent,/^Source metadata:/);assert.doesNotMatch(text.textContent,/Output metadata|2\.108|00:02/);
 assert.equal(summary.durationSeconds,31);
});
test('source summary stays explicit for resize or warnings and empty metadata stays hidden',async()=>{
 const h=await harness();h.update(completedSnapshot([completedItem({reason:'Output saved. AAC padding warning.',summary:{width:1920,height:1080,durationSeconds:31}})]));
 let row=h.byId('batch-items').children[0],summary=row.querySelector('[data-testid="source-media-summary"]');assert.match(summary.textContent,/^Source metadata: 1920 × 1080.*00:31/);
 await row.querySelector('[data-testid="inspect-file"]').click();assert.equal(h.byId('focused-file-summary').textContent,'Output saved. AAC padding warning.');
 h.update({...completedSnapshot([completedItem({summary:{},reason:''})]),revision:99});summary=h.byId('focused-file-details-slot').querySelector('[data-testid="source-media-summary"]');assert.equal(summary.textContent,'');assert.equal(summary.hidden,true);
});

test('reviewed Matroska capability enables existing MKV control without changing saved selection',async()=>{
 const h=await remuxHarness();await h.byId('tab-remux').click();h.update(h.snapshot({remuxSupport:{targets:['mp4'],notice:'MP4 only.'}}));assert.equal(h.byId('remux-target').value,'matroska');assert.equal(h.byId('prepare-remux').disabled,true);
 h.update(h.snapshot({remuxSupport:{targets:['mp4','matroska'],notice:'Internal MP4 source Full copy; MKV requires CFR30.'}}));assert.equal(h.byId('remux-target').value,'matroska');assert.equal(h.byId('prepare-remux').disabled,false);assert.match(h.byId('remux-support-notice').textContent,/CFR30/);assert.equal(h.byId('remux-target').options.find(o=>o.value==='mov').disabled,true);
});

test('MOV availability comes from main without changing selected target or saved preference',async()=>{
 const h=await remuxHarness();await h.byId('tab-remux').click();
 h.update(h.snapshot({remuxSupport:{targets:['mp4','matroska'],notice:'MOV pending.'}}));assert.equal(h.byId('remux-target').options.find(o=>o.value==='mov').disabled,true);
 const prior=h.byId('remux-target').value;h.update(h.snapshot({remuxSupport:{targets:['mp4','matroska','mov'],notice:'MOV restricted metadata, CFR30.'}}));assert.equal(h.byId('remux-target').options.find(o=>o.value==='mov').disabled,false);assert.equal(h.byId('remux-target').value,prior);assert.match(h.byId('remux-support-notice').textContent,/restricted metadata/);
});

function verifiedCopyItem(extra = {}) {
  const { remuxVerificationDescription } = require('../src/remux-contract.cjs');
  const verificationMethod = 'packet-identity-v1';
  return completedItem({ outputName: 'Source_Remux-MP4.mp4', outcome: 'saved',
    remux: { target: 'mp4', status: 'qualified', streams: [] },
    verificationMethod, verificationClaim: remuxVerificationDescription(verificationMethod, 'isobmff'), ...extra });
}

const copyResult = (items, revision, extra) => ({ ...completedSnapshot(items, revision), operation: 'remux', settings: null, ...extra });
const disclosureNode = (h, index = 0) => h.byId('batch-items').children[index].querySelector('[data-testid="remux-verification-coverage"]');

test('Q08 saved Remux explains the limited video decode and separate full checks from its own main claim', async () => {
  const h = await harness();
  h.update(copyResult([verifiedCopyItem()]));
  const row = h.byId('batch-items').children[0], disclosure = disclosureNode(h);
  assert.equal(disclosure?.hidden, false, 'main’s completed method and decode coverage should be visible');
  assert.match(disclosure.textContent, /compressed streams.*every video header/i);
  assert.match(disclosure.textContent, /only the start and end of the video were decoded; the middle was not decoded/i);
  assert.match(disclosure.textContent, /retained audio.*decoded and compared in full/i);
  assert.equal(disclosure.children.length, 0);
  const before = h.calls.length;
  await row.querySelector('[data-testid="inspect-file"]').click();
  assert.equal(h.byId('focused-file-details-slot').contains(disclosure), true);
  assert.equal(h.calls.length, before, 'a disclosure and viewing it must not request a new check or output action');
  assert(row.querySelector('[data-testid="completed-output-open"]') === null, 'the independent existing output action moves with the same body');
  assert(h.byId('focused-file-details-slot').querySelector('[data-testid="completed-output-open"]'));
});

test('Q08 selection, running verification, retention, collision, cancellation, and ordinary saving never imply completed Remux coverage', async () => {
  const h = await harness();
  const withheld = { published: false, kind: 'retained-completed' };
  const notSaved = [
    ['ready', { status: 'ready', outcome: undefined, outputDisposition: undefined }],
    ['running', { status: 'validating', outcome: undefined, outputDisposition: { published: false, kind: 'validated-staged' } }],
    ['failed', { status: 'failed', outcome: 'failed', outputDisposition: withheld }],
    ['cancelled', { status: 'cancelled', outcome: 'cancelled', outputDisposition: withheld }],
    ['completed', { status: 'skipped', outcome: 'destination-collision', outputDisposition: withheld }],
    ['completed', { outputDisposition: { published: null, kind: 'publication-uncertain' } }],
    ['completed', { outputDisposition: withheld }],
    ['completed', { outputDisposition: undefined }],
    ['completed', { outcome: undefined }],
    ['completed', { remux: { target: 'mp4', status: 'blocked', streams: [] } }],
  ];
  h.update(copyResult([verifiedCopyItem()], 2));
  const node = disclosureNode(h);
  assert.equal(node?.hidden, false);
  for (const [i, [phase, fields]] of notSaved.entries()) {
    h.update(copyResult([verifiedCopyItem(fields)], 3 + i, { phase }));
    assert.equal(disclosureNode(h), node);
    assert.equal(node.hidden, true, `no completed verification for ${phase} ${JSON.stringify(fields)}`);
    assert.equal(node.textContent, '');
  }
  h.update(completedSnapshot([verifiedCopyItem()], 50)); // publication from an ordinary Encode snapshot
  assert.equal(node.hidden, true);
});

test('Q08 unknown, missing, stale, and mismatched method or claim cannot supply a result even when a row is saved', async () => {
  const h = await harness(), item = verifiedCopyItem();
  const good = () => copyResult([item], 8);
  h.update(copyResult([verifiedCopyItem({ verificationClaim: undefined })], 7));
  const node = disclosureNode(h);
  assert.equal(node?.hidden, true);
  h.update(good()); // same row, status, output and reason; only the claim arrived
  assert.equal(node.hidden, false);
  const bad = [
    { verificationMethod: 'future-method' },
    { verificationMethod: undefined },
    { verificationClaim: { ...item.verificationClaim, version: 2 } },
    { verificationClaim: { ...item.verificationClaim, method: 'complete-native-v1' } },
    { verificationClaim: { ...item.verificationClaim, interiorVideoDecoded: true } },
    { verificationClaim: { ...item.verificationClaim, completeAudioDecoded: false } },
    { verificationClaim: { ...item.verificationClaim, statement: 'Unrecognized summary of the verification.' } },
  ];
  for (const [i, change] of bad.entries()) {
    h.update(copyResult([verifiedCopyItem(change)], 9 + i));
    assert.equal(node.hidden, true);
    assert.equal(node.textContent, '');
    h.update(good()); // ignored stale already completed snapshot
    assert.equal(node.hidden, true, 'an old successful report never repaints a newer result');
  }
  h.update(copyResult([], 20));
  assert.equal(h.byId('batch-items').children.length, 0);
});

test('Q08 mixed saved rows preserve separate transport and complete coverage and unrelated warnings', async () => {
  const h = await harness(), { remuxVerificationDescription } = require('../src/remux-contract.cjs');
  const packet = verifiedCopyItem({ id: 'packet', outcome: 'saved-with-warning', reason: 'Output saved. Descriptive tag not carried.' });
  const transport = verifiedCopyItem({ id: 'transport', verificationClaim: remuxVerificationDescription('packet-identity-v1', 'mpegts') });
  const native = verifiedCopyItem({ id: 'native', verificationMethod: 'complete-native-v1',
    verificationClaim: remuxVerificationDescription('complete-native-v1', 'matroska') });
  const unknown = verifiedCopyItem({ id: 'no-proof', verificationClaim: null });
  h.update(copyResult([packet, transport, native, unknown], 10));
  assert.match(h.byId('batch-items').children[0].textContent, /Saved with warning/);
  assert.match(h.byId('batch-items').children[0].textContent, /Descriptive tag not carried/);
  const messages = [0, 1, 2, 3].map(i => disclosureNode(h, i)?.textContent);
  assert.match(messages[0] || '', /retained audio.*decoded and compared in full/i);
  assert.match(messages[1] || '', /coded media and source timing.*no full audio decode/i);
  assert.match(messages[2] || '', /every retained video frame and audio sample were decoded and compared/i);
  assert.equal(messages[3], '');
  assert.equal(disclosureNode(h, 3).hidden, true);
});

function watchJobStatusWrites(h, ids = ['activity-message', 'active-job-summary', 'current-job-announcement', 'error-banner']) {
  const writes = [];
  for (const id of ids) {
    const node = h.byId(id);
    if (!node) continue;
    const text = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'textContent');
    Object.defineProperty(node, 'textContent', {
      get: () => text.get.call(node),
      set: value => {
        let status, hidden = false;
        for (let parent = node; parent; parent = parent.parentElement) {
          const role = parent.getAttribute('role');
          if (!status && (role === 'status' || role === 'alert' || parent.getAttribute('aria-live') === 'polite')) status = parent;
          hidden ||= parent.hidden || parent.getAttribute('aria-hidden') === 'true';
        }
        if (status) writes.push({ id, role: status.getAttribute('role'), value: String(value), hidden });
        text.set.call(node, value);
      },
    });
  }
  return writes;
}

test('Remux speaks updated support and target notices without repeating them on job snapshots', async () => {
  const h = await remuxHarness();
  await h.byId('tab-remux').click();
  const writes = watchJobStatusWrites(h, ['remux-support-notice', 'remux-target-notice']);

  h.update(h.snapshot({ phase: 'preparing' }));
  h.update(h.snapshot({ phase: 'ready' }));
  assert.deepEqual(writes, [], 'progress does not speak unchanged notices');

  const support = { notice: 'Current policy supports MP4.', targets: ['mp4'] };
  h.update(h.snapshot({ remuxSupport: support }));
  assert.deepEqual(writes.map(({ id, role }) => [id, role]),
    [['remux-support-notice', 'status'], ['remux-target-notice', 'status']]);
  assert.match(h.byId('remux-target-notice').textContent, /Choose mp4 explicitly/);
  assert.equal(h.byId('remux-target-notice').hidden, false);

  writes.length = 0;
  h.update(h.snapshot({ remuxSupport: { ...support }, phase: 'running', progress: { percent: 37 } }));
  h.update(h.snapshot({ remuxSupport: { ...support }, phase: 'running', progress: { percent: 61 } }));
  assert.deepEqual(writes, [], 'an unchanged unavailable target stays visible without re-announcement');
});

test('R06 Jobs contextual selection and attention status writes only when their text changes', async () => {
  const h = await harness(), writes = watchJobStatusWrites(h, ['selected-count', 'hidden-selected-count', 'attention-warning']);
  const film = { id: 'film', name: 'Film.mp4', status: 'ready', summary: {} };
  const unsupported = { id: 'other', name: 'Other.mp4', status: 'unsupported', summary: {}, reason: 'Unqualified streams.' };
  const ready = { revision: 2, phase: 'ready', operation: 'encode', batchId: 'job', planId: 'plan', items: [film, unsupported], counts: {} };
  h.update(ready);
  assert.equal(h.byId('start-batch').disabled, false);
  assert.equal(h.byId('hidden-selected-count').textContent, '1 selected hidden');
  writes.length = 0;
  await h.byId('clear-selection').click();
  assert.deepEqual(writes, [
    { id: 'selected-count', role: 'status', value: '0 selected · 2 found', hidden: false },
    { id: 'hidden-selected-count', role: 'status', value: '0 selected hidden', hidden: false },
  ], 'a real selection change still reaches its existing live parent');
  await h.byId('select-ready').click();
  const running = { ...ready, revision: 3, phase: 'running', items: [{ ...film, status: 'running' }, unsupported],
    progress: { fileId: film.id, stage: 'encoding', percent: 10.01 } };
  h.update(running);
  await h.byId('tab-jobs').click();
  assert.equal(h.byId('workspace-jobs').hidden, false);
  assert.equal(h.byId('workspace-jobs').contains(h.byId('selected-count')), true);
  assert.equal(h.byId('attention-warning').hidden, false);
  writes.length = 0;
  for (const [revision, percent] of [[4, 10.04], [5, 10.14], [6, 25.04]]) {
    h.update({ ...running, revision, progress: { ...running.progress, percent } });
  }
  assert.match(h.byId('active-job-summary').textContent, /25\.0%/);
  const validating = { ...running, revision: 7, items: [{ ...film, status: 'validating' }, unsupported],
    progress: { fileId: film.id, stage: 'output-validation' } };
  h.update(validating); h.update({ ...validating, revision: 8 });
  assert.match(h.byId('active-job-summary').textContent, /Validating output/);
  assert.deepEqual(writes, [], 'no text setter calls to visible contextual status nodes during telemetry and validation');
  h.update({ ...validating, revision: 9, items: [validating.items[0], { ...unsupported, status: 'failed', reason: 'Stopped.' }] });
  assert.deepEqual(writes, [{ id: 'attention-warning', role: 'status',
    value: 'Needs attention: 1 failed. Expand a filename for its reason and available actions.', hidden: false }]);
  assert.equal(h.calls.some(call => ['startBatch', 'cancelBatch', 'prepareBatch'].includes(call.name)), false);
});

test('R06 Jobs live status follows local Quality edits even with an unchanged main Ready flag', async () => {
  const film = { id: 'film', name: 'Film.mp4', status: 'ready', summary: {} };
  const ready = { revision: 2, phase: 'ready', operation: 'encode', planId: 'first-plan', batchId: 'first-batch',
    items: [film], counts: {}, encodingSettingsStale: false };
  const h = await harness({
    getPreferences: async () => ({ settingsByProfile: {}, profileId: 'h265-cpu', inputFolder: { id: 'in' }, outputFolder: { id: 'out' }, notices: [] }),
    saveSettings: async settings => { assert.equal(settings.quality, 24); return { notices: [] }; },
    prepareBatch: async request => {
      assert.equal(request.settings.quality, 24);
      return { ...ready, revision: 4, planId: 'fresh-plan', batchId: 'fresh-batch' };
    },
  });
  const writes = watchJobStatusWrites(h);
  h.update(ready);
  const live = h.byId('current-job-announcement');
  assert.match(live?.textContent || h.byId('activity-message').textContent, /Review the effective settings/);
  assert.equal(h.byId('start-batch').disabled, false);
  writes.length = 0;
  h.byId('quality').value = '24';
  await h.byId('quality').emit('input');
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.byId('batch-panel').hidden, true);
  assert.equal(h.byId('activity-message').textContent, 'Choose your settings, then review the batch.');
  assert.deepEqual(writes, [{ id: 'current-job-announcement', role: 'status', value: 'Choose your settings, then review the batch.', hidden: false }]);
  h.update({ ...ready, revision: 3 });
  assert.equal(writes.length, 1, 'a newer delivery of the same plan does not re-announce or reset local setup');
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.byId('prepare-batch').disabled, false);
  await h.byId('prepare-batch').click();
  assert.equal(h.byId('start-batch').disabled, false);
  assert.equal(writes.length, 2);
  assert.equal(writes.at(-1).id, 'current-job-announcement');
  assert.match(writes.at(-1).value, /Review the effective settings/);
  assert.deepEqual(h.calls.filter(call => ['startBatch', 'cancelBatch', 'prepareBatch'].includes(call.name)).map(call => call.name), ['prepareBatch']);
});

for (const operation of ['encode', 'remux']) test('R06 Jobs live status announces real '+operation+' file and stage transitions once', async () => {
  const h = await harness({}, { narrow: true });
  const writes = watchJobStatusWrites(h);
  const first = { id: 'first-file', name: 'Same name.mp4', status: 'running', summary: {} };
  const next = { ...first, id: 'next-file', status: 'pending' };
  const scope = { operation, phase: 'running', batchId: 'current-batch', planId: 'current-plan', items: [first, next], counts: {} };
  const moving = { ...scope, revision: 2, progress: { fileId: first.id, stage: 'encoding', percent: 10.01, speed: 2, etaSeconds: 30 } };
  const verb = operation === 'remux' ? 'Remuxing' : 'Encoding';
  h.update(moving);
  assert.equal(writes.length, 1, 'only one polite stage write');
  const live = h.byId('current-job-announcement');
  assert.equal(writes[0].id, 'current-job-announcement');
  assert.equal(live.getAttribute('role'), 'status');
  assert.equal(live.getAttribute('aria-live'), 'polite');
  assert.equal(live.getAttribute('aria-atomic'), 'true');
  assert.equal(writes[0].hidden, false);
  assert.match(writes[0].value, new RegExp(verb+'[.] File 1 of 2: Same name[.]mp4'));
  assert.match(h.byId('active-job-summary').textContent, /10\.0%/);
  h.update({ ...moving, revision: 3, progress: { ...moving.progress, percent: 10.04 } });
  h.update({ ...moving, revision: 3, progress: { ...moving.progress, speed: 1.5, etaSeconds: 31, percent: 10.12 } });
  assert.match(h.byId('active-job-summary').textContent, /10\.1%/);
  await h.byId('tab-jobs').click();
  h.setNarrow(false); h.tick(8000);
  assert.equal(writes.length, 1, 'percent changes, same-revision deliveries, elapsed ticks, layout and navigation do not speak');
  const validating = { ...scope, revision: 4, items: [{ ...first, status: 'validating' }, next],
    progress: { fileId: first.id, stage: 'output-validation', percent: 99, fps: 30, etaSeconds: 1 } };
  h.update(validating); h.update({ ...validating, revision: 5, progress: { ...validating.progress, percent: 100 } });
  h.update(moving); // Lower revision must not resurrect the previous stage.
  assert.equal(writes.length, 2);
  assert.match(writes.at(-1).value, /Validating output.*File 1 of 2/);
  assert.equal(h.byId('eta').textContent, '—');
  assert.match(h.byId('active-job-progress').getAttribute('aria-valuetext'), /indeterminate/);
  h.update({ ...validating, revision: 6, progress: { ...validating.progress, stage: 'publication' } });
  assert.match(writes.at(-1).value, /Publishing output/);
  const saved = { ...first, status: 'success', outcome: 'saved', outputDisposition: { kind: 'published', published: true } };
  h.update({ ...scope, revision: 7, items: [saved, next], counts: { success: 1 }, progress: { fileId: first.id, stage: 'publication' } });
  assert.match(writes.at(-1).value, /Saved.*File 1 of 2/);
  h.update({ ...scope, revision: 8, items: [saved, { ...next, status: 'running' }], counts: { success: 1 }, progress: { fileId: first.id, stage: 'publication' } });
  assert.match(writes.at(-1).value, new RegExp(verb+'[.] File 2 of 2: Same name[.]mp4'), 'stale stage for the prior ID cannot label the next same-name item');
  h.update({ ...scope, revision: 9, phase: 'completed', items: [saved, { ...next, status: 'failed' }], counts: { success: 1, failed: 1 } });
  assert.match(writes.at(-1).value, /Batch finished.*1 succeeded.*1 failed/i);
  assert.equal(h.byId('cancel-bar').hidden, true);
  assert.equal(h.byId('results-panel').hidden, false);
  assert.equal(writes.at(-1).hidden, false);
  assert.equal(h.byId('current-job-announcement'), live);
  assert.equal(writes.length, 6);
  h.update({ ...scope, revision: 10, phase: 'completed', items: [saved, { ...next, status: 'failed' }], counts: { success: 1, failed: 1 } });
  assert.equal(writes.length, 6);
  assert.equal(h.calls.some(call => ['startBatch', 'cancelBatch', 'prepareBatch', 'prepareRemuxBatch'].includes(call.name)), false);
});

test('terminal results and announcements distinguish failed jobs from files blocked before Start', async () => {
  const h = await harness();
  const statuses = ['success', 'failed', 'unsupported', 'provenance-issue', 'unprocessed'];
  h.update({ revision: 2, operation: 'remux', phase: 'completed', batchId: 'mixed-batch', planId: 'mixed-plan',
    counts: { success: 1, failed: 3, unprocessed: 1 },
    items: statuses.map(status => ({ id: status, name: status + '.mkv', status, summary: {} })) });
  for (const [key, expected] of Object.entries({ success: '1', failed: '1', blocked: '2', unprocessed: '1' })) {
    assert.equal(h.byId('count-' + key).textContent, expected);
  }
  assert.equal(h.byId('current-job-announcement').textContent, 'Batch finished. 1 succeeded, 1 failed, 2 blocked before Start, 1 unprocessed');
});

for (const settles of [true, false]) test('R06 Jobs live status follows the actual Cancel reply: '+(settles?'settled':'not confirmed'), async () => {
  let resolveCancel, rejectCancel;
  const reply = new Promise((resolve, reject) => { resolveCancel = resolve; rejectCancel = reject; });
  const h = await harness({ cancelBatch: () => reply });
  const writes = watchJobStatusWrites(h);
  const active = { revision: 2, operation: 'remux', phase: 'running', batchId: 'cancel-current', planId: 'cancel-plan',
    items: [{ id: 'one', name: 'Film.mp4', status: 'running', summary: {} }], counts: {}, progress: { stage: 'remuxing', fileId: 'one', percent: 20 } };
  h.update(active);
  const queued = h.byId('cancel-batch').click();
  await settle();
  assert.equal(writes.length, 2);
  assert.match(writes.at(-1).value, /Cancelling.*settle/i);
  h.update({ ...active, revision: 3, phase: 'cancelling' });
  h.update({ ...active, revision: 4, phase: 'cancelling' });
  const terminal = { ...active, revision: 5, phase: 'cancelled', ...(settles ? { batchId: null, planId: null } : {}),
    counts: { cancelled: 1 }, items: [{ ...active.items[0], status: 'cancelled' }] };
  h.update(terminal);
  assert.equal(writes.length, 2, 'waiting, duplicate Cancelling and a retained terminal snapshot are not extra announcements');
  assert.equal(h.byId('cancel-bar').hidden, false);
  if (settles) resolveCancel(terminal);
  else rejectCancel(new Error('Cancellation reply failed; cleanup is not confirmed.'));
  await queued;
  assert.equal(h.byId('cancel-bar').hidden, true);
  const announced = writes.filter(x => x.value);
  assert.equal(announced.length, 3);
  assert.equal(announced.at(-1).hidden, false);
  assert.equal(announced.at(-1).id, settles ? 'current-job-announcement' : 'error-banner');
  assert.match(announced.at(-1).value, settles ? /Operation cancelled/i : /Cancellation reply failed/);
  h.update({ ...terminal, revision: 6 });
  assert.equal(writes.filter(x => x.value).length, 3, 'retained result and error are not spoken twice');
  assert.deepEqual(h.calls.filter(call => call.name === 'cancelBatch').map(call => call.args), [[{ batchId: 'cancel-current' }]]);
});

test('R06 Jobs live status preserves startup checks and does not override an assertive stopped error', async () => {
  const h = await harness();
  const writes = watchJobStatusWrites(h);
  const checking = { revision: 2, phase: 'checking', batchId: 'boot', items: [], counts: {} };
  h.update(checking);
  assert.equal(writes.filter(x => x.value).length, 1);
  assert.match(writes.at(-1).value, /Checking.*encoders/i);
  h.update({ ...checking, revision: 3, phase: 'native-checking' });
  assert.match(writes.at(-1).value, /Checking.*native backend/i);
  const fail = { ...checking, revision: 4, phase: 'failed', error: 'Could not finish the final verification.' };
  h.update(fail); h.update({ ...fail, revision: 5 });
  assert.equal(writes.filter(x => x.value).length, 3);
  assert.deepEqual(writes.filter(x => x.value).at(-1), { id: 'error-banner', role: 'alert', value: fail.error, hidden: false });
  assert.equal(h.byId('result-message').textContent, fail.error);
  h.update({ ...fail, revision: 6, batchId: 'stopped-no-reason', error: '', counts: { failed: 2 } });
  assert.match(writes.filter(x => x.value).at(-1).value, /Batch stopped.*2 failed/i);
});

test('R06 Jobs live status distinguishes held, unconfirmed and warning saves without speaking private paths', async () => {
  const h = await harness();
  const writes = watchJobStatusWrites(h);
  const file = { id: 'active-file', name: 'Owned.mp4', status: 'validating', summary: {} };
  const base = { operation: 'remux', phase: 'running', batchId: 'one-run', planId: 'copy-plan', items: [file], counts: {},
    progress: { fileId: file.id, stage: 'publication' } };
  h.update({ ...base, revision: 2 });
  const status = { ...file, status: 'failed', reason: 'Private folder item failure' };
  for (const [revision, disposition, label] of [
    [3, { kind: 'retained-completed', published: false }, /^Completed stage retained; not saved/],
    [4, { kind: 'publication-uncertain', published: null }, /^Publication could not be confirmed/],
    [5, { kind: 'published', published: true }, /^Saved with warning/],
  ]) {
    const item = { ...(revision === 5 ? { ...status, status: 'success', outcome: 'saved-with-warning' } : status),
      outputDisposition: { ...disposition, file: '/private/output/should-not-be-announced.mp4' } };
    h.update({ ...base, revision, items: [item] });
    assert.match(writes.at(-1).value, label);
    assert.doesNotMatch(writes.at(-1).value, /private\/output|Private folder|active-file/);
  }
  assert.equal(writes.filter(row => row.value).length, 4);
});

test('R06 Jobs live status announces inspection and readiness without presentation or inspection counter churn', async () => {
  const h = await harness();
  const writes = watchJobStatusWrites(h);
  const file = { id: 'inspection-item', name: 'Original.mp4', status: 'pending', summary: {} };
  const base = { operation: 'encode', phase: 'preparing', batchId: 'inspection-batch', planId: 'inspection-plan', items: [file], counts: {} };
  h.update({ ...base, revision: 2, preparation: { fileId: file.id, resolved: 0, total: 1, stage: 'metadata' } });
  assert.match(writes.at(-1).value, /^Inspecting files.*Original\.mp4/);
  h.update({ ...base, revision: 3, preparation: { fileId: file.id, resolved: 1, total: 1, stage: 'frames', window: 'middle' } });
  assert.equal(writes.filter(row => row.value).length, 1);
  await h.byId('tab-help').click(); h.tick(10000);
  const ready = { ...base, revision: 4, phase: 'ready', items: [{ ...file, status: 'ready' }] };
  h.update(ready);
  assert.match(writes.at(-1).value, /Review the effective settings.*encode/);
  h.update({ ...ready, revision: 5 }); assert.equal(writes.filter(row => row.value).length, 2);
  assert.match(h.byId('activity-message').textContent, /Review the effective settings/);
});
