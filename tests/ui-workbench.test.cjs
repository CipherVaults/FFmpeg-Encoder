'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'ui/index.html'), 'utf8');
const renderer = ['ui/desktop.js', 'ui/renderer.js'].map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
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
    get isConnected() { return document.contains(this); }
    get ownerDocument() { return document; }
    get dir() { return this.getAttribute('dir'); }
    set dir(value) { this.setAttribute('dir', value); }
    get lang() { return this.getAttribute('lang'); }
    set lang(value) { this.setAttribute('lang',value); }
    hasAttribute(name) { return Object.hasOwn(this.attributes,name); }
    closest(selector) { return selector.split(',').some(item=>this.matches(item.trim())) ? this : this.parentElement?.closest(selector); }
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
      if (/^\[[\w-]+\]$/.test(selector)) return this.hasAttribute(selector.slice(1,-1));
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
  document.documentElement = document.querySelector('html');
  document.createTreeWalker = root => {
    const all = [];
    const visit = element => {
      if (element._text) all.push({
        get nodeValue() { return element._text; }, set nodeValue(value) { element._text = value; },
        get isConnected() { return element.isConnected; }, parentElement: element,
      });
      for (const child of element.children) visit(child);
    };
    visit(root);
    return { nextNode: () => all.shift() };
  };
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

async function harness(overrides = {}, { narrow = false, subscribe, localizing = false, viewport = [1120, 760] } = {}) {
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
  let clock = 100, timerId = 0; const intervals = [], timers = new Map();
  const mediaQuery = { matches: narrow, addEventListener: (_name, listener) => { layoutListener = listener; } };
  const window = { encoder: api, innerWidth: viewport[0], innerHeight: viewport[1], addEventListener() {}, matchMedia: () => mediaQuery };
  if (localizing) {
    delete require.cache[require.resolve('../ui/locale.js')];
    window.encoderLocale = require('../ui/locale.js');
  }
  vm.runInNewContext(renderer, { window, document: view.document, performance: { now: () => clock }, setTimeout: callback => { const id = ++timerId; timers.set(id,callback); return id; }, clearTimeout: id => { timers.delete(id); }, setInterval: callback => { intervals.push(callback); return intervals.length; }, clearInterval() {} }, { filename: 'ui/renderer.js' });
  await settle();
  assert.equal(view.byId('error-banner').textContent, '');
  return { ...view, calls, async flushTimers() { const pending = [...timers.values()]; timers.clear(); for (const callback of pending) await callback(); }, tick: ms => { clock += ms; for (const callback of intervals) callback(); }, update: value => update(value), setNarrow: value => { mediaQuery.matches = value; layoutListener?.(); } };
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
  assert.match(h.byId('appearance-error').textContent, /Terminal, Light, or Classic/);
});

test('workbench has unique IDs, matched tab/panel semantics, and no executable renderer content', () => {
  const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(allIds).size, allIds.length);
  const view = dom();
  assert.deepEqual(view.byId('workspace-tabs').children.map(tab => tab.id), ['tab-encode', 'tab-remux', 'tab-jobs']);
  for (const name of ['encode', 'remux', 'jobs', 'history', 'settings', 'help']) {
    assert.equal(view.byId(`tab-${name}`).getAttribute('role'), ['encode', 'remux', 'jobs'].includes(name) ? 'tab' : null);
    assert.equal(view.byId(`tab-${name}`).getAttribute('aria-controls'), `workspace-${name}`);
    const panel = view.byId(`workspace-${name}`);
    assert.equal(panel.getAttribute('role'), ['settings', 'help'].includes(name) ? 'region' : 'tabpanel');
    assert.equal(panel.getAttribute('aria-labelledby'), name === 'history' ? 'tab-jobs' : `tab-${name}`);
    assert.equal(panel.hidden, name !== 'encode');
  }
  assert.doesNotMatch(renderer, /innerHTML|insertAdjacentHTML|eval\(/);
});

test('Activity panel and app-menu regions expose current roles, labels and keyboard focus', async () => {
  const catalog = require('../ui/locale-catalog.js').messages;
  for (const language of ['en', 'ar']) {
    const preference = { schema: 1, language, persistence: { state: 'saved', persisted: true }, notices: [] };
    const h = await harness({ getLanguage: async () => preference, saveLanguage: async () => preference }, { localizing: true });
    const label = (node, attribute = 'aria-labelledby') => node.getAttribute(attribute).split(' ')
      .map(id => h.byId(id).textContent.trim()).join(' ');
    const text = catalog[language];
    const tab = h.byId('tab-jobs');
    const subview = h.byId('tab-history');
    const history = h.byId('workspace-history');
    const current = h.byId('workspace-jobs');
    const currentButton = h.byId('activity-current');
    const unchangedCalls = new Set(['prepareBatch', 'prepareRemuxBatch', 'startBatch', 'cancelBatch', 'saveSettings']);
    assert.equal(h.document.documentElement.lang, language);
    await tab.emit('keydown', { key: 'Enter' });
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(tab.getAttribute('aria-controls'), current.id);
    assert.equal(label(current), text.Activity);
    assert.equal(history.hidden, true);
    await subview.click();
    assert.equal(subview.getAttribute('aria-pressed'), 'true');
    assert.equal(currentButton.getAttribute('aria-pressed'), 'false');
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(tab.getAttribute('aria-controls'), history.id);
    assert.equal(history.getAttribute('role'), 'tabpanel');
    assert.equal(label(history), text.Activity);
    assert.equal(label(history, 'aria-describedby'), text['Saved activity']);
    assert.equal(h.document.activeElement, history);
    assert.equal(current.hidden, true);
    await currentButton.click();
    assert.equal(tab.getAttribute('aria-controls'), current.id);
    assert.equal(subview.getAttribute('aria-pressed'), 'false');
    assert.equal(currentButton.getAttribute('aria-pressed'), 'true');
    assert.equal(h.document.activeElement, current);
    for (const [name, title] of [['settings', 'App Settings'], ['help', 'Help']]) {
      h.byId('app-menu').open = true;
      await h.byId('tab-' + name).click();
      const panel = h.byId('workspace-' + name);
      assert.equal(h.byId('app-menu').open, false);
      assert.equal(panel.hidden, false);
      assert.equal(panel.getAttribute('role'), 'region');
      assert.equal(label(panel), text[title]);
      assert.equal(h.document.activeElement, panel);
      assert.equal(tab.getAttribute('aria-selected'), 'false');
      assert.deepEqual(workspaceTabStops(h), ['tab-jobs']);
    }
    await h.byId('help-open-about').click();
    const about = h.byId('about-panel');
    assert.equal(about.hidden, false);
    assert.equal(label(about), text['About FFmpeg Encoder']);
    assert.equal(h.document.activeElement, h.byId('help-heading'));
    await h.byId('about-back').click();
    assert.equal(about.hidden, true);
    assert.equal(h.document.activeElement, h.byId('help-open-about'));
    assert.equal(h.calls.some(call => unchangedCalls.has(call.name)), false);
  }
});

test('keyboard tab navigation is manual, preserves controls, and never submits a queue action', async () => {
  const h = await harness();
  const profileValue = h.byId('profile').value;
  await h.byId('tab-encode').emit('keydown', { key: 'End' });
  assert.equal(h.document.activeElement?.id, 'tab-jobs');
  assert.equal(h.byId('workspace-encode').hidden, false);
  assert.equal(h.calls.filter(call => call.name === 'getRuntimeInformation').length, 0);
  await h.byId('tab-jobs').emit('keydown', { key: 'Enter' });
  assert.equal(h.byId('workspace-jobs').hidden, false);
  assert.equal(h.byId('activity-nav').hidden, false);
  assert.equal(h.byId('tab-jobs').getAttribute('aria-selected'), 'true');
  assert.equal(h.byId('tab-encode').tabIndex, -1);
  await h.byId('tab-jobs').emit('keydown', { key: 'Home' });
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
  const encode = h.byId('tab-encode'), activity = h.byId('tab-jobs'), remux = h.byId('tab-remux');
  const callsBefore = [...h.calls];
  encode.focus();
  for (const [from, key, to] of [[encode, 'ArrowLeft', activity], [activity, 'ArrowRight', encode], [encode, 'ArrowRight', remux]]) {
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
  const encode = h.byId('tab-encode'), remux = h.byId('tab-remux'), activity = h.byId('tab-jobs');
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
  for (const [from, key, to] of [[remux, 'End', activity], [activity, 'Home', encode]]) {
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

test('workbench resolution stages the first Prepare and exposes accessible help', async () => {
  const h = await harness({
    getPreferences: async () => ({ profileId: 'h265-cpu', settingsByProfile: {}, notices: [],
      inputFolder: { id: 'input-token', path: 'F:\\owned-input' }, outputFolder: { id: 'output-token', path: 'F:\\owned-output' } }),
    saveSettings: async () => ({ notices: [] }),
    prepareBatch: async () => ({ revision: 2, phase: 'ready', planId: 'first-plan', items: [], counts: {} }),
  });
  const select = h.byId('workbench-resolution');
  assert.deepEqual(select.options.map(option => option.value), ['source', '2160', '1440', '1080', '720']);
  assert.equal(select.value, 'source');
  assert.equal(select.disabled, false);
  const help = h.byId('resolution-help');
  await help.click();
  assert.equal(help.getAttribute('aria-label'), 'Output resolution');
  assert.equal(help.getAttribute('aria-expanded'), 'true');
  assert.match(h.byId(help.getAttribute('aria-controls')).textContent, /without upscaling/);
  await help.click();
  select.value = '1440';
  await select.emit('change');
  assert.equal(h.calls.some(call => ['prepareBatch', 'updateBatchOperationDefaults', 'saveSettings', 'saveAppSettings'].includes(call.name)), false);
  await h.byId('prepare-batch').click();
  const prepares = h.calls.filter(call => call.name === 'prepareBatch');
  assert.equal(prepares.length, 1);
  assert.deepEqual(prepares[0].args[0].batchOverrides, { resolution: '1440' });
  assert.equal(h.calls.some(call => call.name === 'saveAppSettings'), false);
});

test('remembered Encode choices prepare the next and reopened batches and can return to App Settings resolution', async () => {
  const { PROFILES, ARCHIVE_RECIPE } = require('../src/media.cjs');
  const archive = ARCHIVE_RECIPE;
  const nvidia = { ...PROFILES.find(value => value.id === archive.profileId), available: true };
  const calls = [];
  let saved = { profileId: archive.profileId, settingsByProfile: { [archive.profileId]: { preset: 'p6', quality: 28, recipeId: archive.id } },
    encodeResolution: '1080', notices: [], inputFolder: { id: 'in' }, outputFolder: { id: 'out' } };
  const reopen = () => harness({
    getCapabilities: async () => ({ profiles: [nvidia], recipes: [{ ...archive, available: true }], versions: {} }),
    getPreferences: async () => saved,
    getAppSettings: async () => { const app = defaults(); app.defaults.resolution = '720'; return app; },
    rememberEncodeResolution: async request => {
      if (request.resolution === null) delete saved.encodeResolution;
      else saved.encodeResolution = request.resolution;
      return saved;
    },
    saveSettings: async () => saved,
    prepareBatch: async request => { calls.push(plain(request)); return { revision: 2 + calls.length, phase: 'ready', items: [], counts: {} }; },
  });
  const first = await reopen();
  const button = first.byId('archive-quality');
  assert.ok(first.byId('setup-panel').contains(button));
  assert.equal(first.byId('advanced-encoding-dialog').contains(button), false);
  assert.equal(button.getAttribute('aria-describedby'), 'archive-tradeoff');
  assert.match(first.byId('archive-tradeoff').textContent, /recordings you plan to keep.*preserve detail with fewer bits.*Lower CQ.*larger file/);
  assert.match(first.byId('active-recipe').textContent, /active.*modified preset\/quality/);
  assert.equal(first.byId('workbench-resolution').value, '1080');
  await first.byId('prepare-batch').click();
  assert.deepEqual(calls[0].settings, { profileId: archive.profileId, preset: 'p6', quality: 28, recipeId: archive.id });
  assert.deepEqual(calls[0].batchOverrides, { resolution: '1080' });
  first.update({ revision: 8, phase: 'completed', batchId: 'last', items: [], counts: {} });
  await first.byId('new-batch').click();
  assert.equal(first.byId('workbench-resolution').value, '1080');
  assert.equal(first.byId('quality').value, '28');
  const restarted = await reopen();
  assert.equal(restarted.byId('workbench-resolution').value, '1080');
  const reset = restarted.byId('workbench-resolution-reset');
  assert.equal(reset.hidden, false);
  await reset.click();
  assert.equal(reset.hidden, true);
  assert.equal(restarted.document.activeElement.id, 'workbench-resolution');
  assert.equal(restarted.byId('workbench-resolution').value, '720');
  await restarted.byId('prepare-batch').click();
  assert.equal(Object.hasOwn(calls[1], 'batchOverrides'), false);
  assert.equal(calls[1].settings.recipeId, archive.id);
  assert.equal(restarted.calls.some(call => ['startBatch', 'saveAppSettings'].includes(call.name)), false);
});

test('the remembered unavailable Archive recipe stays explicit without enabling Prepare', async () => {
  const { PROFILES, ARCHIVE_RECIPE } = require('../src/media.cjs');
  const archive = ARCHIVE_RECIPE;
  const gpu = { ...PROFILES.find(value => value.id === archive.profileId), available: true };
  const h = await harness({
    getCapabilities: async () => ({ profiles: [gpu], recipes: [{ ...archive, available: false }], versions: {} }),
    getPreferences: async () => ({ profileId: gpu.id, settingsByProfile: { [gpu.id]: { preset: 'p7', quality: 32, recipeId: archive.id } },
      inputFolder: { id: 'in' }, outputFolder: { id: 'out' }, notices: [] }),
  });
  assert.equal(h.byId('archive-quality').disabled, true);
  assert.equal(h.byId('prepare-batch').disabled, true);
  assert.match(h.byId('active-recipe').textContent, /is remembered/);
  assert.equal(h.byId('recipe-unavailable').hidden, false);
  assert.equal(h.byId('quality').value, '32');
});

test('workbench resolution edits the current draft once and keeps file choices', async () => {
  const h = await processingHarness({ batchOverrides: { fullAudioPolicy: 'precision-aac' },
    fileOverrides: [{ resolution: '720', range: { startUs: 1234567, endUs: 9000000 } }] });
  const before = h.draft.snapshot();
  const select = h.byId('workbench-resolution');
  assert.equal(select.disabled, false);
  select.value = '1440';
  await select.emit('change');
  assert.deepEqual(h.calls.filter(call => call.name === 'updateBatchOperationDefaults').map(call => call.args[0]),
    [{ planId: 'processing-plan-1', draftId: before.id, revision: before.revision,
      overrides: { fullAudioPolicy: 'precision-aac', resolution: '1440' } }]);
  const after = h.draft.snapshot();
  assert.equal(after.id, before.id);
  assert.deepEqual(after.files[0].overrides, before.files[0].overrides);
  assert.equal(after.files[0].request.resolution, '720');
  assert.equal(after.files[1].request.resolution, '1440');
  assert.equal(select.value, '1440');
  h.control(0, 'end').value = '8.25';
  await h.control(0, 'end').emit('input');
  assert.equal(select.disabled, true);
  h.update(h.snapshot('running'));
  assert.equal(select.disabled, true);
  assert.equal(h.calls.some(call => ['prepareBatch', 'reprepareEncodingSettings', 'saveSettings', 'saveAppSettings'].includes(call.name)), false);
});

test('workbench resolution displays main-owned effective geometry and ignores previous plans', async () => {
  const resolves = [];
  const h = await harness({ getEncodingDetails: () => new Promise(resolve => resolves.push(resolve)) });
  const snapshot = (revision, planId, width, height) => ({ revision, phase: 'ready', planId, batchId: 'batch', counts: {},
    items: [{ id: 'source-id', name: 'Source.mkv', status: 'ready', summary: { width, height } }] });
  const geometry = (width, height) => ({ operation: { expectedOutput: { geometry: { output: { width, height } } } } });
  const hint = h.byId('workbench-resolution-geometry');
  h.update(snapshot(2, 'old-plan', 3840, 2160));
  assert.match(hint.textContent, /Checking/);
  h.update(snapshot(3, 'current-plan', 2160, 3840));
  assert.deepEqual(h.calls.filter(call => call.name === 'getEncodingDetails').map(call => call.args[0]),
    [{ planId: 'old-plan', fileId: 'source-id' }, { planId: 'current-plan', fileId: 'source-id' }]);
  resolves[0](geometry(2560, 1440));
  await settle();
  assert.match(hint.textContent, /Checking/);
  resolves[1](geometry(1440, 2560));
  await settle();
  assert.equal(hint.textContent, 'Source 2160 × 3840 · Output 1440 × 2560');
  h.update(snapshot(4, 'current-plan', 2160, 3840));
  assert.equal(h.calls.filter(call => call.name === 'getEncodingDetails').length, 2);
});

test('a hidden AAC draft cannot block switching back to audio copy', async () => {
  const h = await processingHarness();
  const policy = h.control(0, 'audioPolicy'), rate = h.control(0, 'aacBitrateKbps');
  policy.value = 'precision-aac'; await policy.emit('change');
  rate.value = 'oops'; await rate.emit('input');
  await h.row(0).querySelector('form').emit('submit');
  assert.equal(h.calls.some(call => call.name === 'updateFileOperations'), false);
  policy.value = 'copy'; await policy.emit('change');
  assert.equal(rate.disabled, true);
  await h.row(0).querySelector('form').emit('submit');
  const change = h.calls.find(call => call.name === 'updateFileOperations');
  assert.deepEqual(change.args[0].overrides, { audioPolicy: 'copy', aacBitrateKbps: null });
});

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
  assert.match(h.control(0, 'summary').textContent, /Full.*720p \(File override\).*Copy compatible audio \(App default\)/);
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
  assert.match(h.byId('batch-operation-summary').textContent, /1080 \(Batch override\)/);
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
      assert.ok(['encoder:update', 'encoder:drain-encode-preferences'].includes(channel));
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
  assert.match(summary(0), /Keep source \(File override\)/); assert.match(summary(1), /Keep source \(App default\)/);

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
  assert.match(summary(1), /720p \(App default\)/);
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
    assert.match(summary(index), /720p \(App default\)/);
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

test('a prepared file refresh keeps its focused dialog and workspace intact', async () => {
  const h = await processingHarness();
  await h.row(0).querySelector('[data-testid="inspect-file"]').click();
  const heading = h.byId('focused-file-name'); heading.focus();
  h.update({ ...h.snapshot('preparing'), progress: { stage: 'metadata' } });
  assert.equal(h.byId('file-inspector').parentElement.id, 'file-details-body');
  assert.equal(h.byId('file-details-dialog').open, true);
  assert.equal(h.document.activeElement.id, heading.id);
  assert.equal(h.byId('workspace-encode').hidden, false, 'update does not auto-navigate');
});


test('narrow drawer and breakpoint changes disclose hidden selections without changing queue membership', async () => {
  const h = await processingHarness({ narrow: true });
  const calls = h.calls.length;
  assert.match(h.byId('hidden-selected-count').textContent, /2 selected hidden/);
  assert.match(h.byId('selected-review-list').textContent, /Hidden in file-list view/);
  await h.byId('files-toggle').click();
  assert.match(h.byId('hidden-selected-count').textContent, /0 selected hidden/);
  const opener = h.row(0).querySelector('[data-testid="inspect-file"]');
  await opener.click();
  assert.equal(h.byId('files-toggle').getAttribute('aria-expanded'), 'true');
  await h.byId('close-file-details').click();
  assert.ok(h.document.activeElement === opener, 'opening details keeps the drawer available to restore focus');
  await h.byId('files-toggle').click();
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

async function remuxHarness({ unavailableEncoder = false, generated = false, narrow = false, onOmission, language } = {}) {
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
    ...(language ? { getLanguage: async () => ({ schema: 1, language, persistence: { state: 'saved', persisted: true }, notices: [] }),
      saveLanguage: async () => assert.fail('An MP4 refusal must not change language preferences.') } : {}),
  }, { narrow, localizing: Boolean(language) });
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

test('Remux MP4 audio clock refusal suggests only an available explicit Matroska retry', async () => {
  const strings = require('../ui/locale-catalog.js').messages;
  const refusal = 'The app could not verify this file’s audio timing for MP4.';
  const suggestion = 'To try a stream copy, choose Matroska (.mkv) and prepare again.';
  for (const catalog of Object.values(strings)) {
    assert.ok(catalog[refusal]);
    assert.ok(catalog[suggestion]);
  }
  for (const language of ['en', 'ar']) {
    const h = await remuxHarness({ language });
    const select = h.byId('remux-target');
    select.value = 'mp4'; await select.emit('change');
    await h.byId('prepare-remux').click();
    const { items: [first], remuxSupport } = h.snapshot();
    const reason = 'The AAC copy requires a current bounded local source.';
    const code = 'REMUX_MKV_AAC_CLOCK_UNQUALIFIED';
    const blocked = { ...first, reason, reasonCode: code, remux: { ...first.remux, omissionCandidates: [],
      blockers: [{ code, message: reason, streamIndex: 1 }] } };
    const callCount = h.calls.length;
    h.update(h.snapshot({ items: [blocked] }));
    const row = h.byId('batch-items').children[0];
    await row.querySelector('[data-testid="inspect-file"]').click();
    const focus = h.byId('focused-file-summary');
    const details = h.byId('focused-file-details-slot').querySelector('[data-testid="remux-preservation"]');
    assert.ok(focus.textContent.includes(strings[language][refusal]), JSON.stringify({ language, actual: focus.textContent, expected: strings[language][refusal] }));
    assert.ok(focus.textContent.includes(strings[language][suggestion]));
    assert.ok(details.textContent.includes(strings[language][suggestion]));
    assert.ok(details.textContent.includes(reason), 'The original refusal remains in technical details.');
    assert.equal(select.value, 'mp4');
    assert.equal(h.byId('start-batch').disabled, true);
    assert.equal(h.calls.length, callCount);
    h.update(h.snapshot({ items: [blocked], remuxSupport: { ...remuxSupport, targets: ['mp4'] } }));
    assert.ok(focus.textContent.includes(strings[language][refusal]), JSON.stringify({ language, actual: focus.textContent, expected: strings[language][refusal] }));
    assert.ok(!focus.textContent.includes(strings[language][suggestion]));
    assert.ok(!details.textContent.includes(strings[language][suggestion]));
  }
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
  test(`Remux decision reprepare restores ${changedDecision ? 'the same file heading when its decision changes' : 'the exact replacement control'} inside the retained dialog`, async () => {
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
    try {
      assert.equal(h.byId('file-inspector').parentElement.id, 'file-details-body');
      assert.equal(h.byId('file-details-dialog').open, true);
      assert.equal(h.document.activeElement.id, 'focused-file-name');
      assert.equal(h.byId('workspace-remux').hidden, false);
      assert.equal(h.document.contains(original), false, 'the preparing snapshot actually removed the activated control');
    } finally { finish(); await pending; }
    const replacement = details.querySelector('[data-testid="remux-omission"]');
    assert.notEqual(replacement, original);
    assert.equal(h.document.activeElement, changedDecision ? h.byId('focused-file-name') : replacement);
    assert.equal(replacement.disabled, false, 'focus is restored after the final command render enables controls');
    assert.match(h.byId('focused-file-name').textContent, /Remux 1/);
    assert.equal(details.open, true);
    assert.equal(h.byId('file-inspector').parentElement.id, 'file-details-body');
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
  await h.byId('close-file-details').click();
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
    let deliberateFocus;
    try {
      assert.equal(h.document.activeElement.id, 'focused-file-name');
      await h.byId('file-details-dialog').emit('cancel');
      assert.equal(h.document.activeElement.id, 'tab-remux');
      if (returnToJobs) await h.byId('tab-remux').emit('keydown', { key: 'ArrowRight' });
      deliberateFocus = h.document.activeElement;
      assert.equal(deliberateFocus.id, returnToJobs ? 'tab-jobs' : 'tab-remux');
    } finally { finish(); await pending; }
    assert.equal(h.document.activeElement, deliberateFocus);
    assert.equal(h.byId('workspace-remux').hidden, false, 'manual tab focus never activated another workspace');
    assert.equal(h.calls.filter(call => call.name === 'setRemuxOmissions').length, 1);
  });
}


for (const operation of ['encode', 'remux']) {
  test('Select all eligible prepares generated sources once in ' + operation + ' and leaves refusals unselected', async () => {
    const mp4 = operation === 'remux', planId = operation + '-batch-plan';
    const output = name => name + (mp4 ? '.mp4' : '.mkv');
    const item = (id, status, origin = 'original', reason = '') => ({ id, name: id + '.mkv',
      outputName: output(id), status, origin: { kind: origin }, reason, summary: {} });
    const sourceRows = [
      ...(mp4 ? [] : [item('original', 'ready')]),
      item('generated-eligible', 'generated', 'generated'),
      item('generated-incompatible', 'generated', 'generated'),
      item('generated-collides', 'generated', 'generated'),
      item('ambiguous', 'ambiguous', 'legacy', 'Possible prior output.'),
    ];
    const base = { revision: 2, phase: 'ready', operation, planId, batchId: 'mixed-batch', counts: {},
      ...(mp4 ? { operationDraft: { id: 'copy-draft', operation, revision: 1,
        batchDefaults: { values: { remuxTarget: 'mp4' } }, files: [] } } : {}), items: sourceRows };
    const granted = { ...base, revision: 3, items: sourceRows.map(row => {
      if (row.id === 'generated-eligible') return { ...row, status: 'ready', reencodeAuthorized: true };
      if (row.id === 'generated-incompatible') return { ...row, status: 'unsupported', reason: 'Incompatible track layout.' };
      if (row.id === 'generated-collides') return { ...row, status: 'skipped', reason: 'Output already exists.' };
      return row;
    }) };
    const h = await harness({
      reencodeOutputs: async () => granted,
      startBatch: async () => ({ ...granted, revision: 4, phase: 'running' }),
    });
    if (mp4) await h.byId('tab-remux').click();
    h.update(base);
    if (mp4) {
      h.byId('remux-target').value = 'mp4';
      await h.byId('remux-target').emit('change');
      assert.equal(h.byId('selected-count').textContent, '0 selected · 4 found');
    }
    h.byId('batch-filter').value = 'attention';
    await h.byId('batch-filter').emit('change');
    assert.equal(h.calls.some(call => call.name === 'reencodeOutputs'), false);
    assert.equal(h.byId('select-ready').disabled, false, 'the action also works with generated-only candidates');
    assert.doesNotMatch(h.byId('preview-message').textContent, /Nothing to (encode|remux)/);
    if (mp4) assert.equal(h.byId('start-batch').disabled, true, 'previous outputs still require validation before Start');
    await h.byId('select-ready').click();
    assert.deepEqual(h.calls.filter(call => call.name === 'reencodeOutputs').map(call => call.args[0]), [
      { planId, fileIds: ['generated-eligible','generated-incompatible','generated-collides'] },
    ]);
    assert.ok(!h.calls.some(call => ['startBatch','setRemuxOmissions'].includes(call.name)));
    assert.equal(h.byId('selected-count').textContent, mp4 ? '1 selected · 4 found' : '2 selected · 5 found');
    assert.match(h.byId('batch-items').textContent, /Incompatible track layout/);
    h.byId('batch-filter').value = 'skipped';
    await h.byId('batch-filter').emit('change');
    assert.match(h.byId('batch-items').textContent, /Output already exists/);
    await h.byId('select-ready').click();
    assert.equal(h.calls.filter(call => call.name === 'reencodeOutputs').length, 1,
      'reselecting an authorized current batch does not reprepare');
    await h.byId('start-batch').click();
    assert.deepEqual(h.calls.find(call => call.name === 'startBatch').args[0],
      { planId, fileIds: mp4 ? ['generated-eligible'] : ['original', 'generated-eligible'] });
  });
}

test('Windows Encode switches modes only on the chosen NVIDIA encoder and remembers both sets of controls', async () => {
  const { ARCHIVE_RECIPES, PROFILES, describeRecipe } = require('../src/media.cjs');
  const profiles = PROFILES.map(row => ({ ...row, available: true }));
  const recipes = ARCHIVE_RECIPES.map(row => ({ ...row, available: true }));
  const { api } = autoEncodeFixture();
  const h = await harness({ ...api, getCapabilities: async () => ({ profiles, recipes, versions: {} }),
    getRecipe: async args => describeRecipe(plain(args)) });
  const by = h.byId;
  for (const recipe of recipes) {
    const gpu = profiles.find(row => row.id === recipe.profileId);
    by('profile').value = profiles.find(row => row.hardware === 'CPU' && row.codec === gpu.codec).id;
    await by('profile').emit('change');
    assert.equal(by('archive-quality-row').hidden, true);
    assert.equal(by('archive-quality').disabled, true);
    by('profile').value = gpu.id;
    await by('profile').emit('change');
    assert.equal(by('archive-quality').textContent, 'Ada / Blackwell');
    assert.equal(by('archive-quality').getAttribute('aria-pressed'), 'false');
    by('preset').value = 'p3'; await by('preset').emit('change');
    by('quality').value = '35'; await by('quality').emit('change');
    assert.equal(by('archive-quality').getAttribute('aria-describedby'), 'archive-target archive-tradeoff');
    assert.equal(by('archive-quality').disabled, false);
    assert.equal(by('archive-target').textContent, gpu.codec + ' · p7 · CQ ' + recipe.quality);
    await by('archive-quality').click();
    assert.equal(by('profile').value, gpu.id);
    assert.equal(by('archive-quality').getAttribute('aria-pressed'), 'true');
    const expected = { profileId: gpu.id, preset: 'p7', quality: recipe.quality, recipeId: recipe.id };
    const saved = () => h.calls.filter(c => c.name === 'saveSettings').at(-1)?.args[0];
    assert.deepEqual(saved(), expected);
    by('quality').value = '26';
    await by('quality').emit('input');
    await by('quality').emit('change');
    await by('archive-quality').click();
    assert.deepEqual(saved(), { profileId: gpu.id, preset: 'p3', quality: 35 });
    assert.equal(by('archive-quality').getAttribute('aria-pressed'), 'false');
    await by('archive-quality').click();
    assert.equal(by('quality').value, '26');
    assert.equal(by('restore-archive').hidden, false);
    await by('restore-archive').click();
    assert.equal(by('quality').value, String(recipe.quality));
    assert.equal(by('restore-archive').hidden, true);
    assert.deepEqual(saved(), expected);
  }
  assert.equal(h.calls.some(c => ['prepareBatch', 'startBatch'].includes(c.name)), false);
});

test('Windows Expert discards a draft, ignores late recipe replies and commits one exact change', async () => {
  const { PROFILES, ARCHIVE_RECIPES, describeRecipe } = require('../src/media.cjs');
  const profileId = 'av1-nvidia', recipeId = 'archive-quality-av1-v1';
  const { api } = autoEncodeFixture();
  const archive = { recipeId, preset: 'p6', quality: 31 };
  const standard = { preset: 'p4', quality: 25 };
  const writes = [];
  let deliver;
  const h = await harness({ ...api,
    getCapabilities: async () => ({ profiles: PROFILES.map(row => ({ ...row, available: true })),
      recipes: ARCHIVE_RECIPES.map(r => ({ ...r, available: true })), versions: {} }),
    getPreferences: async () => ({ profileId, settingsByProfile: { [profileId]: archive },
      modeSettings: { [profileId]: { archive, standard } }, notices: [] }),
    saveSettings: async request => { writes.push(plain(request)); return { persisted: true, notices: [] }; },
    rememberEncodeResolution: async ({resolution}) => ({encodeResolution: resolution, persisted: true}),
    getRecipe: async settings => {
      if (settings.quality === 35) await new Promise(resolve => { deliver = resolve; });
      return describeRecipe(plain(settings));
    }
  });
  const by = h.byId;
  for (const id of ['expert-cancel', 'expert-close', 'Escape']) {
    await by('toggle-encoder-settings').click();
    assert.equal(by('expert-panel').hidden, false);
    assert.equal(by('expert-preset').value, 'p6');
    await by('expert-36').click();
    by('expert-resolution').value = '720'; await by('expert-resolution').emit('change');
    assert.match(by('expert-args').textContent, /-cq:v:0 36/);
    if (id === 'Escape') await by('advanced-encoding-dialog').emit('cancel');
    else await by(id).click();
    assert.equal(by('quality').value, '31');
    assert.equal(by('workbench-resolution').value, 'source');
    assert.equal(h.document.activeElement.id, 'toggle-encoder-settings');
    assert.equal(writes.length, 0);
    assert.equal(h.calls.some(call => call.name === 'rememberEncodeResolution'), false);
  }
  await by('toggle-encoder-settings').click();
  by('expert-quality').value = '999'; await by('expert-quality').emit('input');
  assert.equal(by('expert-apply').disabled, true);
  by('expert-quality').value = '35';
  const waiting = by('expert-quality').emit('input');
  await by('expert-32').click(); deliver(); await waiting;
  assert.match(by('expert-args').textContent, /-cq:v:0 32/);
  by('expert-resolution').value = '1080'; await by('expert-resolution').emit('change');
  await by('expert-apply').click();
  assert.deepEqual(writes, [{profileId, recipeId, preset: 'p6', quality: 32}]);
  assert.equal(by('workbench-resolution').value, '1080');
  await by('archive-quality').click();
  assert.deepEqual(writes.at(-1), {profileId,...standard});
  await by('archive-quality').click();
  assert.deepEqual(writes.at(-1), {profileId,recipeId,preset:'p6',quality:32});
});

test('Windows Encode cannot switch to an unavailable NVIDIA profile or recipe', async () => {
  const { ARCHIVE_RECIPES, PROFILES } = require('../src/media.cjs');
  const profiles = PROFILES.map(row => ({ ...row, available: row.id !== 'h265-nvidia' }));
  const recipes = ARCHIVE_RECIPES.map(row => ({ ...row, available: row.profileId !== 'av1-nvidia' }));
  const { api } = autoEncodeFixture();
  const h = await harness({ ...api, getCapabilities: async () => ({ profiles, recipes, versions: {} }) });
  for (const codec of ['h265', 'av1']) {
    h.byId('profile').value = codec + '-cpu';
    await h.byId('profile').emit('change');
    assert.equal(h.byId('archive-quality-row').hidden, true);
    assert.equal(h.byId('archive-quality').disabled, true);
    assert.equal(h.byId('profile').value, codec + '-cpu');
  }
});

test('Windows Encode keeps unchanged rows quiet, with live controls and a fresh selection review during inspection', async () => {
  const { api, items, state } = autoEncodeFixture({ includePreviousOutputs: true });
  let finish;
  const h = await harness({ ...api, prepareBatch: () => new Promise(resolve => { finish = resolve; }) });
  const by = h.byId;
  await by('welcome-folder').click();
  const pending = by('choose-output').click();
  await settle();
  const progress = (revision, ready) => state(revision, 'preparing', {
    planId: 'one', preparation: { resolved: ready, total: items.length, active: 1, reused: ready },
    items: items.map((item, index) => index < ready ? { ...item } : { ...item, status: 'pending' }),
  });
  h.update(progress(2, 1));
  const row = by('batch-items').children[0], checkbox = row.querySelector('[data-testid="encode-file"]');
  const stateCell = row.children[row.children.length - 1].children[0];
  const later = by('batch-items').children[1];
  assert.equal(row.hidden, false);
  assert.equal(later.hidden, true, 'pending entries stay out of the accessibility tree');
  assert.equal(by('start-batch').disabled, true);
  const writes = [];
  for (const node of [row, stateCell, row.querySelector('[data-testid="inspect-file"]')]) {
    const set = node.setAttribute.bind(node);
    node.setAttribute = (...args) => { writes.push(args[0]); set(...args); };
  }
  const replace = row.children[5].replaceChildren.bind(row.children[5]);
  row.children[5].replaceChildren = (...args) => { writes.push('size'); replace(...args); };
  checkbox.focus();
  h.update(progress(3, 2));
  assert.deepEqual(writes, []);
  assert.equal(by('batch-items').children[0], row);
  assert.equal(checkbox.ownerDocument.activeElement, checkbox);
  assert.equal(later.hidden, false, 'a new result appears without replacing the first row');
  assert.equal(later.querySelector('[data-testid="encode-file"]').checked, true);
  assert.equal(row.querySelector('.file-detail-body'), null);
  await row.querySelector('[data-testid="inspect-file"]').click();
  const editor = by('focused-file-details-slot').querySelector('.file-detail-body');
  assert.ok(editor);
  await by('close-file-details').click();
  await by('batch-items').children[1].querySelector('[data-testid="inspect-file"]').click();
  assert.equal(editor.isConnected, false);
  await by('close-file-details').click();
  await row.querySelector('[data-testid="inspect-file"]').click();
  assert.equal(by('focused-file-details-slot').querySelector('.file-detail-body'), editor);
  await by('close-file-details').click();
  assert.equal(by('selected-count').textContent, '2 selected · 6 found');
  assert.equal(by('selected-review-list').dataset.count, '2');
  await by('review-selected').click();
  assert.match(by('selected-review-list').textContent, /clip1\.mkv/);
  checkbox.checked = false;
  await checkbox.emit('change');
  h.update(progress(4, 3));
  assert.equal(checkbox.checked, false);
  assert.doesNotMatch(by('selected-review-list').textContent, /clip0\.mkv/);
  await by('library-filter-generated').click();
  assert.equal(row.hidden, true);
  assert.equal(by('batch-items').children[1].hidden, false);
  await by('library-filter-all').click();
  assert.equal(row.hidden, false);
  const changed = progress(5, 4);
  changed.workspaces.encode.items[0].status = 'unsupported';
  h.update(changed);
  assert.equal(checkbox.disabled, true);
  assert.equal(checkbox.checked, false);
  assert.match(stateCell.textContent, /Unsupported/);
  finish(state(6, 'ready', { planId: 'one' }));
  await pending;
  assert.equal(checkbox.disabled, false);
  assert.equal(checkbox.checked, false);
  assert.equal(by('selected-count').textContent, '1 selected · 6 found');
  assert.equal(h.calls.some(c => c.name === 'startBatch'), false);
});

test('Windows Encode respects Clear for later arrivals and returns to the folders after cancelling inspection', async () => {
  const { api, state, items } = autoEncodeFixture();
  let finish;
  const stopped = state(5, 'cancelled', { planId: null, queuedFileIds: [], operationDraft: null });
  const h = await harness({ ...api,
    prepareBatch: () => new Promise(resolve => { finish = resolve; }),
    cancelBatch: async () => { finish(stopped); return stopped; },
  });
  const by = h.byId;
  await by('welcome-folder').click();
  const pending = by('choose-output').click();
  await settle();
  const preparation = { resolved: 1, total: 6, active: 1, reused: 0 };
  h.update(state(2, 'preparing', { preparation, items: items.slice(0, 1) }));
  await by('clear-selection').click();
  h.update(state(3, 'preparing', { preparation: { ...preparation, resolved: 2 } }));
  assert.equal(by('selected-count').textContent, '0 selected · 6 found');
  assert.equal(by('included-outputs').textContent, '');
  await by('select-ready').click();
  assert.equal(by('selected-count').textContent, '2 selected · 6 found');
  await by('cancel-intake').click();
  await pending;
  await h.flushTimers();
  assert.equal(by('monitor-panel').hidden, true);
  assert.equal(by('results-panel').hidden, true);
  assert.equal(by('prepare-batch').textContent, 'Load files');
  assert.equal(by('prepare-batch').disabled, false);
  assert.equal(by('prepare-batch').hidden, false);
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 1);
  assert.equal(h.calls.filter(c => c.name === 'cancelBatch').length, 1);
  assert.equal(h.calls.some(c => c.name === 'startBatch'), false);
});

test('Windows Encode with previous outputs enabled discloses name-only candidates and sends only the picked members of both groups', async () => {
  const { api, items } = autoEncodeFixture({ includePreviousOutputs: true });
  items[2] = { ...items[2], status: 'ready', origin: { kind: 'legacy' } };
  const h = await harness(api);
  const by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  assert.equal(by('selected-count').textContent, '3 selected · 6 found');
  assert.equal(by('library-filter-generated').textContent, 'Previous outputs (2)');
  assert.match(by('included-outputs').textContent, /1 confirmed, 1 by filename only/);
  await by('library-filter-generated').click();
  assert.match(by('batch-items').textContent, /Possible previous output/);
  const prior = [...by('batch-items').querySelectorAll('[data-testid="encode-file"]')].find(el => el.dataset.fileId === items[1].id);
  prior.checked = false;
  await prior.emit('change');
  assert.match(by('included-outputs').textContent, /0 confirmed, 1 by filename only/);
  await by('start-batch').click();
  assert.deepEqual(h.calls.find(c => c.name === 'startBatch').args[0],
    { planId: 'plan3', fileIds: [items[0].id, items[2].id], possibleOutputFileIds: [items[2].id] });
});

function autoEncodeFixture({ includePreviousOutputs = false } = {}) {
  const id = n => '11345678-1234-4234-8234-123456789ab' + n;
  const items = ['ready', 'ready', 'skipped', 'unsupported', 'conflict', 'conflict'].map((status, n) => ({
    id: id(n), name: 'clip' + n + '.mkv', outputName: (n > 3 ? 'collision' : 'encoded' + n) + '.mkv',
    origin: { kind: [1,2].includes(n) ? 'generated' : 'original' }, status, summary: {},
  }));
  const { OperationDraft } = require('../src/operation-draft.cjs');
  const draft = new OperationDraft({ operation: 'encode', appDefaults: defaults().defaults, appDefaultsRevision: 4 });
  draft.addSources(items.map(file => ({ fileId: file.id, identityRevision: 0 })));
  const remux = { phase: 'idle', operation: 'remux', revision: 1, items: [], counts: {} };
  const settings = { profileId: profile.id, preset: 'slow', quality: 25 };
  const state = (revision, phase, fields = {}) => {
    const encode = { phase, revision, operation: 'encode', backgroundEncode: true, items: [], counts: {}, ...(phase === 'idle' ? {} : {
      planId: 'plan' + revision, batchId: 'batch', settings, operationDraft: draft.snapshot(), items,
    }), ...fields };
    return { ...encode, workspaces: { encode, remux }, activeOperations: phase === 'preparing' ? ['encode'] : [] };
  };
  const api = {
    getPreferences: async () => ({ includePreviousOutputs, settingsByProfile: {}, inputFolder: null, outputFolder: null, profileId: profile.id, notices: [] }),
    getSnapshot: async () => state(1, 'idle'),
    chooseInputFolder: async () => ({ id: 'input', path: 'inputs' }),
    chooseOutputFolder: async () => ({ id: 'output', path: 'outputs' }),
    prepareBatch: async () => state(3, 'ready'),
    saveSettings: async () => ({ persisted: true, notices: [] }),
    reprepareEncodingSettings: async request => state(5, 'ready', { settings: request.settings }),
    startBatch: async () => state(6, 'running'),
  };
  return { state, api, items };
}

test('Windows Encode with previous outputs enabled loads once from the folder controls and selects only ready files including earlier outputs', async () => {
  const { api, items } = autoEncodeFixture({ includePreviousOutputs: true });
  const h = await harness(api), button = h.byId;
  await button('welcome-folder').click();
  assert.equal(h.calls.some(c => c.name === 'prepareBatch'), false);
  assert.equal(button('prepare-batch').textContent, 'Choose output folder');
  await button('prepare-batch').click();
  assert.equal(button('error-banner').textContent, '');
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 1);
  assert.equal(button('selected-count').textContent, '2 selected · 6 found');
  assert.equal(button('prepare-batch').hidden, true);
  assert.equal(button('reencode-toolbar').hidden, true);
  assert.match(button('included-outputs').textContent, /selected: 1/);
  assert.doesNotMatch(button('batch-items').textContent, /Generated output · Excluded/);
  await button('clear-selection').click();
  assert.equal(button('included-outputs').hidden, true);
  assert.equal(button('start-batch').disabled, true);
  await button('library-filter-attention').click();
  await button('select-ready').click();
  assert.equal(button('selected-count').textContent, '2 selected · 6 found');
  assert.equal(h.calls.some(c => ['reencodeOutputs','startBatch','reprepareEncodingSettings'].includes(c.name)), false);
  await button('start-batch').click();
  assert.deepEqual(h.calls.find(c => c.name === 'startBatch').args[0],
    { planId: 'plan3', fileIds: [items[0].id,items[1].id], reencodeFileIds: [items[1].id] });
  assert.equal(button('batch-panel').hidden, true);
});

test('Windows Encode with previous outputs enabled keeps edits and manual exclusions as more files arrive, including across a settings change', async () => {
  const { api, items, state } = autoEncodeFixture({ includePreviousOutputs: true });
  let finish;
  const h = await harness({ ...api, prepareBatch: () => new Promise(resolve => { finish = resolve; }) });
  const button = h.byId;
  await button('welcome-folder').click();
  const pending = button('choose-output').click();
  await settle();
  const partial = state(2, 'preparing', { planId: 'plan3', preparation: { resolved: 1, total: 6, active: 2, reused: 0 },
    items: items.map((item, index) => index ? { ...item, status: 'pending' } : item) });
  h.update(partial);
  assert.equal(button('encode-intake').hidden, false);
  assert.equal(button('monitor-panel').hidden, true);
  assert.equal(button('batch-panel').hidden, false);
  assert.equal(button('profile').disabled, false);
  assert.equal(button('start-batch').disabled, true);
  assert.equal(button('selected-count').textContent, '1 selected · 6 found');
  const [original] = button('batch-items').querySelectorAll('[data-testid="encode-file"]');
  assert.ok(original.checked && !original.disabled);
  original.checked = false;
  await original.emit('change');
  await button('library-filter-ready').click();
  button('preset').value = 'medium';
  await button('preset').emit('change');
  assert.equal(h.calls.some(c => ['saveSettings','reprepareEncodingSettings'].includes(c.name)), false);
  finish(state(3, 'ready'));
  await pending;
  await h.flushTimers();
  assert.equal(button('error-banner').textContent, '');
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 1);
  assert.equal(h.calls.filter(c => c.name === 'reprepareEncodingSettings').length, 1);
  assert.equal(h.calls.find(c => c.name === 'reprepareEncodingSettings').args[0].settings.preset, 'medium');
  assert.equal(button('selected-count').textContent, '1 selected · 6 found');
  assert.equal(button('start-batch').disabled, false);
  await button('start-batch').click();
  assert.deepEqual(h.calls.find(c => c.name === 'startBatch').args[0],
    { planId: 'plan5', fileIds: [items[1].id], reencodeFileIds: [items[1].id] });
});

test('Select all eligible leaves a newer plan untouched after a superseded authorization response', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const h = await harness({ reencodeOutputs: () => pending });
  const generated = { id: 'same', name: 'Generated.mkv', status: 'generated', origin: { kind: 'generated' }, summary: {} };
  const old = { revision: 2, phase: 'ready', operation: 'encode', planId: 'old', batchId: 'one', counts: {},
    operationDraft: { id: 'unchanged-draft', operation: 'encode', revision: 1, files: [] }, items: [generated] };
  h.update(old);
  const selecting = h.byId('select-ready').click();
  await settle();
  const newer = { ...old, revision: 10, planId: 'new', batchId: 'two', items: [{ ...generated, status: 'ready' }] };
  h.update(newer);
  finish({ ...old, revision: 3, items: [{ ...generated, status: 'ready', reencodeAuthorized: true }] });
  await selecting;
  assert.equal(h.byId('selected-count').textContent, '0 selected · 1 found');
  assert.equal(h.calls.filter(call => call.name === 'reencodeOutputs').length, 1);
  assert.ok(!h.calls.some(call => call.name === 'startBatch'));
});

test('Remux uses generated-source authorization with copy wording and shares the actual Jobs and argument view', async () => {
  const h = await remuxHarness({ generated: true });
  await h.byId('tab-remux').click();
  const row = h.byId('batch-items').children[1];
  assert.match(row.querySelector('[data-testid="reencode-output"]').textContent, /Use this generated output as a Remux source/);
  assert.doesNotMatch(h.byId('reencode-warning').textContent, /additional quality loss/);
  assert.match(h.byId('location-source-permission').textContent, /Select all eligible includes compatible generated outputs/);
  assert.match(h.byId('generated-source-permission').textContent, /Remux source permission applies only to unchanged files in this preparation/);
  assert.doesNotMatch(h.byId('reencode-toolbar').textContent, /re-encoding/i);
  await h.byId('tab-encode').click();
  assert.match(h.byId('location-source-permission').textContent, /Select all eligible includes compatible generated outputs/);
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
  assert.equal(h.document.activeElement, h.byId('tab-jobs'));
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
  assert.equal(h.byId('monitor-count').textContent, 'File 2 of 2');
  assert.equal(h.byId('phase-badge').textContent, verb);
  assert.doesNotMatch(h.byId('active-job-summary').textContent, /Publishing|Saving|%/);
  assert.equal(h.byId('eta').textContent, '—');
  h.update({ ...scope, revision: 9, phase: 'completed', items: [saved, { ...next, status: 'failed' }], counts: { success: 1, failed: 1 } });
  assert.match(writes.at(-1).value, /Some files failed.*1 succeeded.*1 failed/i);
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
  assert.equal(h.byId('current-job-announcement').textContent, 'Some files failed. 1 succeeded, 1 failed, 2 blocked before Start, 1 unprocessed');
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

test('coordinated workbench keeps native picks, live foreground and terminal output independent', async () => {
  let revision = 1;
  const lane = operation => ({ revision: 1, operation, phase: 'idle', items: [], counts: {},
    ...(operation === 'remux' ? { remuxSupport: { targets: ['matroska', 'mp4'] } } : {}) });
  const workspaces = { encode: lane('encode'), remux: lane('remux') };
  const state = (selected = 'encode') => ({
    ...workspaces[selected], revision: ++revision, workspaces: { ...workspaces },
    activeOperations: Object.keys(workspaces).filter(key => workspaces[key].phase === 'running'),
  });
  const put = (key, change) => {
    workspaces[key] = { ...workspaces[key], ...change, revision: workspaces[key].revision + 1 };
    return state(key);
  };
  const encode = { id: 'encode-file', name: 'Harbor.mkv', status: 'ready', summary: { sizeBytes: 100_000_000_000 } };
  const remux = { id: 'remux-file', name: 'Studio.mp4', status: 'ready', summary: { sizeBytes: 112_000_000 }, remux: { target: 'matroska' } };
  const expectedOutput = '12345678-1234-4234-8234-123456789abc';
  let remuxPickCount = 0;
  const ready = (key, file) => ({
    phase: 'ready', planId: key + '-plan', batchId: key + '-batch', items: [file], elapsedSeconds: 0,
    operationDraft: { id: key + '-draft', operation: key, revision: 1,
      batchDefaults: { values: { ...defaults().defaults, remuxTarget: 'matroska' }, origins: {} },
      files: [{ fileId: file.id, request: { range: null, resolution: 'source', audioPolicy: 'copy' }, overrides: {} }] },
  });
  const h = await harness({
    getSnapshot: async () => state(),
    getPreferences: async () => ({ settingsByProfile: {}, profileId: 'h265-cpu', notices: [],
      inputFolder: { id: 'encode-input', path: 'F:\\owned-encode' }, outputFolder: { id: 'encode-output', path: 'F:\\encode-output' } }),
    chooseInputFiles: async ({ operation }) => {
      assert.equal(operation, 'remux');
      remuxPickCount++;
      return remuxPickCount === 2 ? null : { id: 'file-pick-' + remuxPickCount, path: 'F:\\owned-remux', kind: 'files', count: 1 };
    },
    chooseOutputFolder: async ({ operation }) => ({ id: operation + '-output', path: 'F:\\remux-output' }),
    saveSettings: async () => ({ notices: [] }),
    prepareBatch: async request => {
      assert.deepEqual(plain(request), { inputFolderId: 'encode-input', outputFolderId: 'encode-output', includeSubfolders: true,
        settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 } });
      return put('encode', ready('encode', encode));
    },
    prepareRemuxBatch: async request => {
      assert.deepEqual(plain(request), { inputFolderId: 'file-pick-' + remuxPickCount, outputFolderId: 'remux-output', target: 'matroska' });
      return put('remux', ready('remux', remux));
    },
    startBatch: async request => {
      const key = request.planId.split('-')[0], source = key === 'encode' ? encode : remux;
      assert.deepEqual(plain(request.fileIds), [source.id]);
      return put(key, { phase: 'running', queuedFileIds: [source.id],
        items: [{ id: key + '-excluded', name: 'Excluded.mkv', status: 'skipped' }, { ...source, status: 'running' }], elapsedSeconds: 30,
        progress: { fileId: source.id, stage: key === 'encode' ? 'encoding' : 'remuxing', percent: 25,
          duration: 120, seconds: 30, speed: 0.97, fps: 35, bytes: 50_000_000, etaSeconds: 93 } });
    },
    cancelBatch: async ({ batchId }) => {
      assert.equal(batchId, 'encode-batch');
      return put('encode', { phase: 'cancelled', progress: null });
    },
    openCompletedOutput: async request => {
      assert.deepEqual(plain(request), { outputId: expectedOutput, action: 'open' });
      return { dispatched: true };
    },
  });
  assert.equal(h.byId('source-scope-row').hidden, false);
  h.byId('include-subfolders').checked = true;
  await h.byId('include-subfolders').emit('change');
  await h.byId('prepare-batch').click();
  await h.byId('start-batch').click();
  assert.equal(h.byId('monitor-panel').parentElement?.id, 'encode-run-slot');
  assert.equal(h.byId('current-file').textContent, encode.name);
  assert.equal(h.byId('monitor-count').textContent, 'File 1 of 1');
  assert.match(h.byId('current-job-announcement').textContent, /File 1 of 1/);
  assert.equal(h.byId('speed').textContent, '0.97×');
  assert.notEqual(h.byId('estimated-output-size').textContent, '—');

  await h.byId('tab-remux').click();
  assert.equal(h.byId('input-path').textContent, 'No files or folder selected');
  assert.equal(h.byId('include-subfolders').checked, false);
  assert.equal(h.byId('prepare-remux').hidden, true);
  assert.equal(h.byId('remux-setup-panel').hidden, false, 'target is available before picking files');
  assert.equal(h.byId('cancel-peer-operation').textContent, 'Cancel Encode');
  await h.byId('add-input-files').click();
  await h.byId('choose-output').click();
  assert.equal(h.byId('source-scope-row').hidden, true);
  assert.equal(h.calls.filter(call => call.name === 'prepareRemuxBatch').length, 1);
  assert.equal(h.calls.filter(call => call.name === 'startBatch').length, 1, 'only Encode has started');
  await h.byId('start-batch').click();
  assert.equal(h.byId('monitor-panel').parentElement?.id, 'remux-run-slot');
  assert.equal(h.byId('current-file').textContent, remux.name);
  assert.equal(h.byId('estimated-output-size').textContent, 'Unavailable');
  assert.equal(h.byId('cancel-batch').textContent, 'Cancel Remux');
  await h.byId('tab-jobs').click();
  assert.equal(h.byId('monitor-panel').hidden, true);
  const cards = h.byId('operation-overview-list').children;
  assert.equal(cards.length, 2);
  assert.equal(h.byId('cancel-bar').hidden, true, 'Current jobs has one Cancel control per running job');
  assert.equal(h.byId('peer-operation-bar').hidden, true);
  assert.match(cards[0].textContent, /Harbor\.mkv.*25\.0%.*0\.97×.*≈.*01:33.*Cancel Encode/);
  assert.match(cards[1].textContent, /Studio\.mp4.*25\.0%.*0\.97×.*Unavailable.*01:33.*Cancel Remux/);
  await h.byId('tab-remux').click();
  assert.equal(h.byId('monitor-panel').hidden, false);
  assert.equal(h.byId('cancel-bar').hidden, false);
  assert.equal(h.byId('peer-operation-bar').hidden, false);

  h.update(put('remux', { phase: 'completed', elapsedSeconds: 5, progress: null, counts: { success: 1 },
    items: [{ ...remux, status: 'success', outputName: 'Studio.mkv', outputDisposition: { published: true, bytes: 113_000_000 },
      outputAccess: { outputId: expectedOutput } }] }));
  assert.equal(h.byId('results-panel').parentElement?.id, 'remux-run-slot');
  assert.equal(h.byId('result-elapsed').textContent, '00:05');
  assert.equal(h.byId('result-size-change').textContent, '1 MB larger · 0.9% growth');
  assert.equal(h.byId('peer-operation-bar').hidden, false);
  await h.byId('result-open-output').click();
  await h.byId('new-batch').click();
  assert.equal(h.byId('results-panel').hidden, false, 'dismissing the file picker preserves its result');
  await h.byId('new-batch').click();
  assert.equal(h.byId('results-panel').hidden, true);
  assert.match(h.byId('input-path').textContent, /^1 files? selected/);
  await h.byId('tab-jobs').click();
  assert.equal(h.calls.filter(call => call.name === 'prepareRemuxBatch').length, 2, 'choosing new files checks the new selection');
  assert.equal(h.calls.filter(call => call.name === 'startBatch').length, 2, 'choosing new files never starts the next batch');
  assert.equal(h.byId('tab-history').hidden, false);
  await h.byId('view-peer-operation').click();
  assert.equal(h.byId('current-file').textContent, encode.name);
  assert.equal(h.byId('include-subfolders').checked, true);
  assert.equal(h.byId('cancel-batch').textContent, 'Cancel Encode');
  await h.byId('cancel-batch').click();
  assert.deepEqual(h.calls.filter(call => call.name === 'cancelBatch'), [{ name: 'cancelBatch', args: [{ batchId: 'encode-batch' }] }]);
});

test('regular Remux automatically checks the newest target and never starts or retries on navigation', async () => {
  let revision = 1, pending, rejectNext = false;
  const targets = ['matroska', 'mp4', 'mov'];
  const encode = { revision: 1, operation: 'encode', phase: 'idle', items: [], counts: {} };
  let remux = { ...encode, operation: 'remux', remuxSupport: { targets } };
  const aggregate = () => ({ revision: revision++, workspaces: { encode, remux }, activeOperations: [] });
  function update(phase, extra = {}) {
    remux = { ...remux, ...extra, revision: revision++, phase };
    const next = aggregate();
    h.update(next);
    return next;
  }
  const h = await harness({
    getSnapshot: async () => aggregate(),
    chooseInputFolder: async () => ({ id: 'source', path: 'F:\\source' }),
    chooseOutputFolder: async () => ({ id: 'output', path: 'F:\\output' }),
    prepareRemuxBatch: async ({ target }) => {
      if (rejectNext) throw Error('File check interrupted.');
      update('preparing', { batchId: 'check-' + revision, planId: null, items: [] });
      return new Promise(resolve => { pending = terminal => resolve(terminal ?? update('ready', { planId: 'plan-' + revision,
        items: [{ id: 'source-file', name: 'Film.mkv', status: 'ready', remux: { target } }] })); });
    },
    cancelBatch: async () => {
      const next = update('cancelled');
      const settleOld = pending;
      pending = null;
      settleOld(next);
      return next;
    },
  });
  await h.byId('tab-remux').click();
  const target = h.byId('remux-target');
  target.value = 'mp4'; await target.emit('change');
  await h.byId('choose-input').click();
  assert.equal(h.calls.some(call => call.name === 'prepareRemuxBatch'), false);
  const selecting = h.byId('choose-output').click();
  await settle();
  assert.equal(target.disabled, false);
  assert.equal(h.byId('remux-setup-panel').hidden, false);
  target.value = 'mov'; await target.emit('change');
  await settle();
  assert.deepEqual(h.calls.filter(c => c.name === 'prepareRemuxBatch').map(c => c.args[0].target), ['mp4', 'mov']);
  assert.equal(h.calls.filter(c => c.name === 'cancelBatch').length, 1);
  await h.byId('tab-encode').click();
  pending(); await selecting;
  assert.equal(h.byId('tab-encode').getAttribute('aria-selected'), 'true');
  await h.byId('tab-remux').click();
  assert.equal(target.value, 'mov');
  assert.equal(h.byId('start-batch').disabled, false);
  rejectNext = true;
  h.byId('include-subfolders').checked = true;
  await h.byId('include-subfolders').emit('change');
  assert.equal(h.calls.filter(c => c.name === 'prepareRemuxBatch').at(-1).args[0].includeSubfolders, true);
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.byId('retry-remux-inspection').hidden, false);
  await h.byId('tab-jobs').click();
  await h.byId('tab-remux').click();
  assert.equal(h.calls.filter(c => c.name === 'prepareRemuxBatch').length, 3);
  rejectNext = false;
  const retry = h.byId('retry-remux-inspection').click();
  await settle(); pending(); await retry;
  assert.equal(h.byId('retry-remux-inspection').hidden, true);
  assert.equal(h.byId('start-batch').disabled, false);
  assert.equal(h.calls.some(c => c.name === 'startBatch'), false);
});

test('Encode progress and new-batch setup use the same workflow in every interface language', async () => {
  const languages = require('../ui/locale-catalog.js').messages;
  const chosenFolders = {
    inputFolder: { id: 'owned-input', path: 'F:\\owned-input' },
    outputFolder: { id: 'owned-output', path: 'F:\\owned-output' },
  };
  const file = { id: 'chosen', name: 'On the pier.mkv', status: 'ready', outputName: 'On the pier_encoded.mkv' };
  const encode = { revision: 2, operation: 'encode', phase: 'ready', planId: 'old-plan', batchId: 'old-batch',
    counts: {}, items: [file], settings: { profileId: 'h265-cpu', preset: 'slow', quality: 26 } };
  const remux = { revision: 1, operation: 'remux', phase: 'idle', counts: {}, items: [] };
  const running = { ...encode, revision: 3, phase: 'running', queuedFileIds: [file.id],
    items: [{ ...file, status: 'running' }], elapsedSeconds: 12,
    progress: { stage: 'encoding', fileId: file.id, percent: 25, speed: 1.25, fps: 30, bytes: 10_485_760, etaSeconds: 36 } };
  const state = lane => ({ ...lane, workspaces: { encode: lane, remux }, activeOperations: lane.phase === 'running' ? ['encode'] : [] });

  for (const [language, messages] of Object.entries(languages)) {
    const h = await harness({
      getSnapshot: async () => state(encode),
      getLanguage: async () => ({ schema: 1, language, persistence: { state: 'saved', persisted: true }, notices: [] }),
      saveLanguage: async () => assert.fail('The fixture only reads the saved language.'),
      getPreferences: async () => ({ ...chosenFolders, profileId: 'h265-cpu',
        settingsByProfile: { 'h265-cpu': { preset: 'slow', quality: 26 } }, notices: [] }),
      chooseInputFiles: async () => assert.fail('Returning to setup must not open a picker.'),
      startBatch: async request => {
        assert.deepEqual(plain(request), { planId: 'old-plan', fileIds: [file.id] });
        return state(running);
      },
    }, { localizing: true, narrow: language === 'ar' });
    const check = h.byId('batch-items').querySelector('[data-testid="encode-file"]');
    assert.equal(check.checked, true, language);
    assert.equal(h.byId('location-panel').hidden, false, language);
    assert.equal(h.byId('preview-preference').hidden, true, language);
    h.setNarrow(true);
    const view = h.document.documentElement.dataset;
    assert.equal(h.byId('encode-switcher').hidden, false, language);
    assert.equal(view.compactPane, 'files', language);
    await h.byId('compact-options').click();
    assert.equal(view.compactPane, 'options', language);
    assert.equal(h.byId('compact-options').getAttribute('aria-pressed'), 'true', language);
    assert.equal(h.byId('quality').valueAsNumber, 26, language);
    await h.byId('compact-places').click();
    assert.equal(h.byId('compact-back').hidden, false, language);
    await h.byId('compact-back').click();
    assert.equal(h.document.activeElement, h.byId('compact-files'), language);
    h.setNarrow(false);
    assert.equal(h.byId('encode-switcher').hidden, true, language);
    assert.equal(h.document.activeElement, h.byId('batch-heading'), language);
    if (language === 'ar') h.setNarrow(true);
    assert.equal(check.checked, true, language);
    await h.byId('start-batch').click();
    assert.equal(h.byId('encode-switcher').hidden, true, language);
    for (const id of ['location-panel', 'setup-panel', 'source-heading-bar', 'batch-panel', 'workbench-context']) {
      assert.equal(h.byId(id).hidden, true, language + ': ' + id);
    }
    assert.equal(h.byId('tab-remux').hidden, false, language);
    assert.equal(h.byId('monitor-panel').hidden, false, language);
    assert.equal(h.document.activeElement, h.byId('monitor-heading'), language);
    assert.equal(h.byId('current-file').textContent, file.name, language);
    const comma = ['es','fr','de','pt-BR'].includes(language);
    assert.equal(h.byId('output-size').textContent, comma ? '10,49 MB' : '10.49 MB', language);
    assert.equal(h.byId('speed').textContent, comma ? '1,25×' : '1.25×', language);

    const phase = language === 'ar' ? 'cancelled' : language === 'fr' ? 'failed' : 'completed';
    const item = { ...file, status: phase === 'completed' ? 'success' : phase };
    const settled = { ...running, revision: 4, phase, items: [item], progress: null, elapsedSeconds: 23 };
    h.update(state(settled));

    assert.equal(h.byId('monitor-panel').hidden, true, language);
    assert.equal(h.byId('results-panel').hidden, false, language);
    assert.equal(h.byId('batch-panel').hidden, false, language);
    assert.equal(h.byId('preview-list').hidden, false, language);
    assert.equal(h.byId('result-elapsed').textContent, '00:23', language);
    assert.equal(h.document.activeElement, h.byId('results-heading'), language);
    assert.equal(h.byId('new-batch').textContent, messages['Set up a new batch'], language);
    await h.byId('new-batch').click();

    assert.equal(h.byId('location-panel').hidden, false, language);
    assert.equal(h.byId('setup-panel').hidden, false, language);
    assert.equal(h.byId('results-panel').hidden, true, language);
    assert.equal(h.byId('batch-panel').hidden, true, language);
    assert.equal(h.byId('input-path').textContent, chosenFolders.inputFolder.path, language);
    assert.equal(h.byId('output-path').textContent, chosenFolders.outputFolder.path, language);
    assert.equal(h.byId('profile').value, 'h265-cpu', language);
    assert.equal(h.byId('preset').value, 'slow', language);
    assert.equal(h.byId('quality').valueAsNumber, 26, language);
    assert.equal(h.document.activeElement, h.byId('choose-input'), language);
    assert.equal(check.checked, false, language);
    assert.equal(h.byId('start-batch').disabled, true, language);
    assert.equal(h.calls.filter(call => call.name === 'startBatch').length, 1, language);

    h.update(state({ ...settled, revision: 5 }));
    assert.equal(h.byId('results-panel').hidden, true, language);
    await h.byId('tab-jobs').click();
    assert.equal(h.byId('results-panel').hidden, false, language);
    assert.equal(h.byId('result-elapsed').textContent, '00:23', language);
    assert.match(h.byId('batch-items').textContent, /On the pier\.mkv/, language);
  }
});

test('returning from a stopped Encode points focus to the visible source picker', async () => {
  for (const items of [[], [{ id: 'old', name: 'Old fixture.mkv', status: 'cancelled' }]]) {
    const encode = { revision: 1, operation: 'encode', phase: 'cancelled', batchId: 'stopped', counts: {}, items };
    const remux = { revision: 1, operation: 'remux', phase: 'idle', counts: {}, items: [] };
    const h = await harness({
      getSnapshot: async () => ({ ...encode, workspaces: { encode, remux }, activeOperations: [] }),
      getPreferences: async () => ({ profileId: 'h265-cpu', settingsByProfile: {}, notices: [],
        inputFolder: { path: 'F:\\unavailable-input', available: false },
        outputFolder: { id: 'owned-output', path: 'F:\\owned-output' } }),
    });
    await h.byId('new-batch').click();
    assert.equal(h.byId('results-panel').hidden, true);
    assert.equal(h.byId('batch-panel').hidden, true);
    const picker = items.length ? 'choose-input' : 'welcome-folder';
    assert.equal(h.document.activeElement, h.byId(picker));
    assert.equal(h.byId(picker).disabled, false);
  }
});

test('completed results compare only measured verified Full files at sensible scales', async () => {
  const cases = [
    [100_000_000_000, 30_000_000_000, '100 GB', '30 GB', '70 GB saved · 70% smaller'],
    [1_200_000, 800_000, '1.2 MB', '800 KB', '400 KB saved · 33.3% smaller'],
    [14_200, 14_200, '14.2 KB', '14.2 KB', 'Same size · 0 B (0%)'],
    [400, 650, '400 B', '650 B', '250 B larger · 62.5% growth'],
  ];
  const h = await harness();
  let revision = 1;
  for (const [original, output, before, after, change] of cases) {
    const full = { id: 'full', name: 'Whole.mkv', status: 'success', summary: { sizeBytes: original }, outputDisposition: { published: true, bytes: output } };
    const trim = { ...full, id: 'trim', name: 'Trimmed.mkv', summary: { sizeBytes: 80_000_000 }, outputDisposition: { published: true, bytes: 1_000_000 } };
    const unknown = { ...full, id: 'unknown', name: 'Unmeasured.mkv', outputDisposition: { published: true } };
    h.update({ revision: ++revision, operation: 'encode', phase: 'completed', batchId: 'batch-' + revision,
      items: [full, trim, unknown], counts: { success: 3 }, operationDraft: { files: [
        { fileId: full.id, request: { range: null }, overrides: {} },
        { fileId: trim.id, request: { range: { startUs: 1, endUs: 2 } }, overrides: {} },
        { fileId: unknown.id, request: { range: null }, overrides: {} },
      ] } });
    assert.equal(h.byId('result-original-size').textContent, before);
    assert.equal(h.byId('result-output-size').textContent, after);
    assert.equal(h.byId('result-size-change').textContent, change);
    assert.match(h.byId('result-size-basis').textContent, /^1 comparable full file/);
  }
});

test('saved Activity names a startup check and preparation without claiming a live Encode', async () => {
  const result = { batchId: '12345678-1234-4234-8234-123456789abd', phase: 'completed', operation: 'encode',
    at: 1_700_000_000_000, elapsedSeconds: 12, selectedCount: 1,
    counts: { success: 1, failed: 0, blocked: 0, skipped: 0, cancelled: 0, unprocessed: 0 },
    rows: [{ id: 'one', name: 'Studio.mp4', status: 'success', outputName: 'Studio.mkv', scope: 'full' }] };
  const state = (revision, phase, extra = {}) => {
    const encode = { revision, phase, operation: 'encode', items: [], counts: {}, ...extra };
    const remux = { revision: 0, phase: 'idle', operation: 'remux', items: [], counts: {} };
    return { ...encode, workspaces: { encode, remux }, activeOperations: phase === 'idle' ? [] : ['encode'] };
  };
  const h = await harness({
    getSnapshot: async () => state(1, 'checking'),
    getBatchResultHistory: async () => ({ records: [{ ...result, rows: undefined, firstName: 'Studio.mp4' }], status: { available: true } }),
    getBatchResult: async () => ({ result, status: { available: true } }),
  });
  await h.byId('tab-jobs').click();
  await h.byId('tab-history').click(); await settle();
  await h.byId('saved-batches-list').querySelector('button').click(); await settle();
  const action = h.byId('saved-batch-new');
  assert.equal(action.disabled, true);
  assert.equal(action.textContent, 'Checking encoders');
  for (const [revision, phase, text, extra] of [
    [2, 'preparing', 'Inspecting files'], [3, 'preparing', 'Applying settings…', { preparation: { updatingSettings: true } }],
    [4, 'running', 'Encode is running'], [5, 'cancelling', 'Cancelling'], [6, 'idle', 'Choose files for another batch'],
  ]) {
    h.update(state(revision, phase, extra));
    assert.equal(action.textContent, text);
    assert.equal(action.disabled, phase !== 'idle');
  }
});

test('saved Activity reopens a read-only result after restart and starts a real new pick', async () => {
  const archived = {
    batchId: '12345678-1234-4234-8234-123456789abc', operation: 'remux', phase: 'completed',
    at: 1_700_000_000_000, elapsedSeconds: 62, selectedCount: 2,
    counts: { success: 2, failed: 0, blocked: 0, skipped: 1, cancelled: 0, unprocessed: 0 },
    rows: [
      { id: 'one', name: 'First.mp4', outputName: 'First.mkv', status: 'success', scope: 'full', originalBytes: 10_000_000, outputBytes: 11_000_000 },
      { id: 'two', name: 'Second.mp4', outputName: 'Second.mkv', status: 'success', elapsedMs: 12123, scope: 'full', originalBytes: 22_000_000, outputBytes: 24_000_000,
        outcome: 'saved-with-warning', notices: ['audio-shift','timecode'], earlierMs: 64 },
      { id: 'skip', name: 'Skipped.mp4', outputName: '', status: 'skipped', scope: 'full' },
    ],
  };
  const currentEncode = { revision: 2, operation: 'encode', phase: 'running', batchId: 'encoder-live', items: [],
    counts: {}, progress: { stage: 'encoding', speed: 0.9 } };
  const idleRemux = { revision: 0, operation: 'remux', phase: 'idle', items: [], counts: {} };
  const h = await harness({
    getSnapshot: async () => ({ ...currentEncode, workspaces: { encode: currentEncode, remux: idleRemux }, activeOperations: ['encode'] }),
    getBatchResultHistory: async () => ({ records: [{ ...archived, rows: undefined, firstName: 'First.mp4',
      comparison: { count: 2, original: 32_000_000, output: 35_000_000 }, reviewCount: 1 }], status: { available: true } }),
    getBatchResult: async request => {
      assert.deepEqual(plain(request), { batchId: archived.batchId });
      return { result: archived, status: { available: true } };
    },
    chooseInputFiles: async request => {
      assert.deepEqual(plain(request), { operation: 'remux' });
      return { kind: 'files', count: 1, id: 'new-file-set', path: 'F:\\owned-remux' };
    },
    openCompletedOutput: async () => assert.fail('A restarted result must not send a shell request.'),
  });
  await h.byId('tab-jobs').click();
  await h.byId('tab-history').click();
  await settle();
  assert.equal(h.byId('saved-batches').hidden, false);
  const list = h.byId('saved-batches-list');
  assert.match(list.textContent, /First\.mp4/);
  assert.match(list.textContent, /2 saved.*1 skipped.*1 to review/);
  assert.match(list.textContent, /3 MB larger · 9.4% growth/);
  assert.match(list.textContent, /32 MB.*35 MB/);
  const open = list.querySelector('button');
  assert.match(open.getAttribute('aria-label'), /First\.mp4/);
  assert.equal(open.textContent, 'View batch result');
  await open.click();
  assert.equal(h.byId('saved-batch-heading').textContent, 'Batch complete');
  assert.equal(h.byId('saved-batch-time').textContent, '01:02');
  assert.equal(h.byId('saved-batch-original').textContent, '32 MB');
  assert.equal(h.byId('saved-batch-output').textContent, '35 MB');
  assert.equal(h.byId('saved-batch-change').textContent, '3 MB larger · 9.4% growth');
  assert.match(h.byId('saved-batch-files').textContent, /Saved with warning.*00:12.*Audio moved 64 ms earlier.*Timecode track and editing link omitted/);
  assert.match(h.byId('saved-batch-basis').textContent, /2 saved.*1 skipped.*2 comparable full files/);
  assert.match(h.byId('saved-batch-files').textContent, /First\.mp4.*First\.mkv.*10 MB original.*Second\.mp4.*Second\.mkv/);
  assert.equal(h.byId('saved-batch-files').querySelector('button'), null);
  assert.match(h.byId('saved-batch-output-notice').textContent, /verified file access/);
  await h.byId('saved-batch-back').click();
  assert.equal(h.document.activeElement?.textContent, 'View batch result');
  await open.click();
  await h.byId('saved-batch-new').click();
  assert.equal(h.byId('workspace-remux').hidden, false);
  assert.match(h.byId('input-path').textContent, /1 file selected/);
  assert.equal(h.byId('peer-operation-bar').hidden, false);
  assert.equal(h.byId('cancel-peer-operation').textContent, 'Cancel Encode');
  assert.equal(h.calls.some(call => ['startBatch', 'cancelBatch', 'openCompletedOutput'].includes(call.name)), false);
});

test('closing Encode drains the last coalesced choice and an explicit resolution waiting on it', async () => {
  let drain, releaseFirst, releaseLatest;
  const first = new Promise(resolve => { releaseFirst = resolve; });
  const latest = new Promise(resolve => { releaseLatest = resolve; });
  const writes = [];
  const h = await harness({
    onDrainEncodePreferences: callback => { drain = callback; },
    saveSettings: async settings => {
      writes.push(['quality', settings.quality]);
      return settings.quality === 26 ? first : latest;
    },
    rememberEncodeResolution: async ({ resolution }) => {
      writes.push(['resolution', resolution]);
      return { encodeResolution: resolution, persisted: true };
    },
  });
  const quality = h.byId('quality');
  for (const value of ['26', '27', '29']) { quality.value = value; await quality.emit('input'); }
  assert.deepEqual(writes, [['quality', 26]]);
  const field = h.byId('workbench-resolution'); field.value = '1080';
  const resolution = field.emit('change');
  let settled = false;
  const closing = drain().then(result => { settled = true; return result; });
  assert.equal(quality.disabled, true); assert.equal(field.disabled, true);
  releaseFirst({ persisted: true }); await settle();
  assert.deepEqual(writes, [['quality', 26], ['quality', 29]]);
  assert.equal(settled, false);
  releaseLatest({ persisted: true });
  await resolution;
  assert.equal(await closing, true);
  assert.deepEqual(writes, [['quality', 26], ['quality', 29], ['resolution', '1080']]);
  await h.flushTimers();
  assert.equal(writes.length, 3);
});

test('the close worker distinguishes an unconfirmed preference write from an acknowledged one', async () => {
  for (const throwWrite of [false, true]) {
    let drain;
    const h = await harness({ onDrainEncodePreferences: callback => { drain = callback; },
      saveSettings: async () => { if (throwWrite) throw Error('disk unavailable'); return { persisted: false }; } });
    h.byId('quality').value = '26'; await h.byId('quality').emit('input');
    assert.equal(await drain(), false);
  }
});

test('Archive Quality stays separately editable and removable for each Windows NVENC codec', async () => {
  const { ARCHIVE_RECIPES, PROFILES, describeRecipe } = require('../src/media.cjs');
  const profiles = PROFILES.filter(row => row.hardware === 'NVIDIA').map(row => ({ ...row, available: true }));
  const recipes = ARCHIVE_RECIPES.map(row => ({ ...row, available: true }));
  const submitted = [];
  const h = await harness({
    getCapabilities: async () => ({ profiles, recipes, versions: {} }),
    getPreferences: async () => ({ settingsByProfile: {}, profileId: 'h265-nvidia', notices: [] }),
    saveSettings: async settings => { submitted.push(plain(settings)); return { notices: [] }; },
  });
  for (const recipe of recipes) {
    h.byId('profile').value = recipe.profileId;
    await h.byId('profile').emit('change');
    assert.equal(h.byId('archive-quality').disabled, false);
    await h.byId('archive-quality').click();
    assert.equal(h.byId('preset').value, recipe.preset);
    assert.equal(h.byId('quality').value, String(recipe.quality));
    assert.equal(submitted.at(-1)?.recipeId, recipe.id);
    const applied = describeRecipe(submitted.at(-1));
    assert.equal(applied.args[applied.args.indexOf('-multipass:v:0') + 1], 'fullres');
    assert.equal(applied.args[applied.args.indexOf('-tune:v:0') + 1], recipe.profileId === 'h264-nvidia' ? 'hq' : 'uhq');

    h.byId('preset').value = 'p6';
    await h.byId('preset').emit('change');
    h.byId('quality').value = String(recipe.quality - 1);
    await h.byId('quality').emit('input');
    await h.byId('quality').emit('change');
    assert.equal(submitted.at(-1)?.recipeId, recipe.id);
    assert.match(h.byId('active-recipe').textContent, /modified preset\/quality/);
    await h.byId('clear-recipe').click();
    assert.deepEqual(submitted.at(-1), { profileId: recipe.profileId, preset: 'p6', quality: recipe.quality - 1 });
    assert.equal(h.byId('active-recipe').hidden, true);
  }
});

test('About is available while idle and returns keyboard focus to the app menu', async () => {
  const h = await harness();
  h.byId('app-menu').open = true;
  await h.byId('open-about').click();
  assert.equal(h.byId('app-menu').open, false);
  assert.equal(h.byId('about-panel').hidden, false);
  assert.equal(h.document.activeElement?.id, 'help-heading');
  assert.equal(h.byId('about-app-version').textContent, '0.7.0-alpha.1');
  assert.equal(h.byId('about-ffprobe-version').textContent, '9.0.1');
  assert.match(h.byId('about-notices').textContent, /FFmpeg Encoder contributors.*Alliance for Open Media.*Mark Adler/s);
  await h.byId('about-back').click();
  assert.equal(h.byId('workspace-encode').hidden, false);
  assert.equal(h.document.activeElement?.id, 'app-menu-trigger');
  assert.equal(h.calls.some(call => ['prepareBatch', 'startBatch', 'cancelBatch'].includes(call.name)), false);
});

test('eight live interface language switches preserve a committed job and raw arguments', async () => {
  const catalog = require('../ui/locale-catalog.js').messages;
  const rawName = 'Harbor ١٢ {index} 4K.mkv';
  const rawOutput = 'Output ١٢ {total}.mkv';
  const rawArgs = ['-y', '-i', 'D:\\Owned\\' + rawName, '-c:v', 'hevc_nvenc', rawOutput];
  const snapshot = { revision: 3, batchId: 'injected-encode', planId: 'injected-plan', phase: 'running', operation: 'encode',
    settings: { profileId: 'h265-cpu', preset: 'slow', quality: 25 },
    items: [{ id: 'a', name: rawName, outputName: rawOutput, status: 'running' }], counts: {}, elapsedSeconds: 491,
    progress: { stage: 'encoding', fileId: 'a', percent: 43, speed: .97, fps: 58.2, bytes: 1610612736, duration: 1104, seconds: 475, etaSeconds: 649 } };
  const peer = { revision: 2, phase: 'running', batchId: 'injected-remux', operation: 'remux',
    items: [{ id: 'b', name: 'Studio walk.mkv', status: 'running' }], counts: {}, elapsedSeconds: 4,
    progress: { stage: 'remuxing', fileId: 'b', percent: 94, speed: 9.9, bytes: 106000000, duration: 42, seconds: 39, etaSeconds: 0.3 } };
  const current = { ...snapshot, workspaces: { encode: snapshot, remux: peer }, activeOperations: ['encode','remux'] };
  const ready = { ...snapshot, revision: 2, phase: 'ready', progress: null, items: snapshot.items.map(item => ({ ...item, status: 'ready' })) };
  const preferences = ({ language, persisted = true }) => ({ schema: 1, language, persistence: { state: persisted ? 'saved' : 'unavailable', persisted }, notices: [] });
  const h = await harness({
    getSnapshot: async () => ({ ...ready, workspaces: { encode: ready, remux: peer }, activeOperations: ['remux'] }),
    getLanguage: async () => preferences({ language: 'en' }),
    saveLanguage: async ({ language }) => preferences({ language, persisted: language !== 'ja' }),
    getEncodingDetails: async () => ({ kind: 'actual-invocation', notice: 'Untranslated tool receipt',
      executable: 'D:\\Owned\\ffmpeg.exe', destination: rawOutput, args: rawArgs }),
  }, { localizing: true });
  h.update(current);
  const heading = h.byId('monitor-heading'), language = h.byId('app-language'), root = h.document.documentElement;
  assert.deepEqual(language.options.map(item => item.value), Object.keys(catalog));
  assert.equal(language.disabled, false);
  await h.byId('tab-settings').click();
  const monitorLabels = [];
  for (const code of Object.keys(catalog)) {
    language.value = code;
    await language.emit('change');
    const messages = catalog[code];
    assert.equal(root.lang, code);
    assert.equal(root.dir, code === 'ar' ? 'rtl' : 'ltr');
    assert.equal(root.dataset.theme, 'dark');
    assert.equal(heading.textContent, messages['Encoding monitor']);
    monitorLabels.push(heading.textContent);
    assert.equal(h.byId('current-file').textContent, rawName);
    assert.equal(h.byId('current-file').dir, 'auto');
    const comma = ['es','fr','de','pt-BR'].includes(code);
    assert.equal(h.byId('output-size').textContent, comma ? '1,61 GB' : '1.61 GB');
    assert.equal(h.byId('monitor-count').textContent, messages['File {index} of {total}'].replace('{index}','1').replace('{total}','1'));
    assert.match(h.byId('peer-operation-metrics').textContent, comma ? /9,90×/ : /9\.90×/);
    assert.equal(h.byId('language-status').textContent, code === 'ja'
      ? messages['A saved language preference could not be confirmed.']
      : messages['The application language is saved on this device.']);
  }
  assert.equal(new Set(monitorLabels).size,8);
  const row = h.byId('batch-items').querySelector('[data-testid="resolved-args"]');
  const details = h.byId('batch-items').querySelector('[data-testid="encoding-details"]');
  details.open = true;
  await details.emit('toggle');
  assert.equal(row.dir,'ltr');
  assert.deepEqual(JSON.parse(row.textContent),rawArgs);
  assert.equal(h.calls.filter(call=>call.name==='saveLanguage').length,8);
  assert.equal(h.calls.some(call=>['startBatch','cancelBatch','prepareBatch','saveSettings','saveAppearance'].includes(call.name)),false);
});



test('specialist locale confirms exact 64 ms and named timecode consequences before grants in every language', async () => {
  const { OperationDraft } = require('../src/operation-draft.cjs');
  const catalog = require('../ui/locale-catalog.js').messages;
  const timed = 'The named timed timecode track and its linked editing/synchronization relationship are omitted from this output by your per-file choice. The original is preserved. Any copied starting-timecode text is not equivalent to the timed track.';
  const remuxTimed = 'The MP4 copy omits the timed timecode track, its editing link and its starting-timecode label. The original file keeps them.';
  const beforeTimed = 'If you approve, the output omits the named timed timecode track and its linked editing or synchronization relationship. The original is preserved. Any copied starting-timecode text is not equivalent to the timed track.';
  const liveShift = 'This option moves audio 64 ms earlier. The app verifies every sample before saving.';
  const nativeReason = 'The ordinary encoder command does not match the reviewed vendor overlay shape.';
  const named = 'Stream 2: timed timecode (tmcd) and its linked video relationship';
  const [encodeId, audioId, remuxTimedId, nativeId] = [1,2,3,4].map(n => n + '2345678-1234-4234-8234-123456789abc');
  const settings = { profileId: 'h265-cpu', preset: 'slow', quality: 25 };
  const defaultDTO = { ...defaults(), revision: 0, persistence: { state: 'default', persisted: false, resetRequired: false } };
  const checked = {
    encode: new OperationDraft({ operation: 'encode', appDefaults: defaults().defaults, appDefaultsRevision: 4 }),
    remux: new OperationDraft({ operation: 'remux', appDefaults: { ...defaults().defaults, remuxTarget: 'mp4' }, appDefaultsRevision: 4 }),
  };
  checked.encode.addSources([encodeId,nativeId].map(fileId => ({ fileId, identityRevision: 0 })));
  checked.remux.addSources([audioId,remuxTimedId].map(fileId => ({ fileId, identityRevision: 0 })));
  let revision = 1;
  const granted = { encode: false, audio: false, remux: false };
  const namedRow = (lane, target, reason, warning) => {
    const approved = granted[lane], fileId = lane === 'encode' ? encodeId : remuxTimedId;
    return {
      id: fileId, name: 'Resolve توقيت.mp4', outputName: 'Resolve out.' + (target === 'mp4' ? 'mp4' : 'mkv'),
      status: approved ? 'ready' : 'unsupported',
      reasonCode: lane === 'encode' ? 'ENCODE_PRESERVATION_DECISION_REQUIRED' : 'REMUX_RESOLVE_TIMECODE_CHOICE_REQUIRED',
      reason: approved ? '' : reason,
      [lane === 'encode' ? 'encodePreservation' : 'remux']: {
        status: approved ? 'qualified' : 'blocked', target,
        streams: [{ streamIndex: 2, label: named, action: approved ? 'explicitly-omitted' : 'blocked', reasons: [warning] }],
        omissionCandidates: [{ id: lane + '-timecode', streamIndex: 2, label: named, target, reasons: [warning] }],
        omissionDecisionIds: approved ? [lane + '-timecode'] : [],
      },
    };
  };
  const snapshot = () => {
    const seq = ++revision;
    const encode = { revision: seq, phase: 'ready', planId: 'encode-' + seq, settings, operation: 'encode', batchId: 'encoding-fixture',
      operationDraft: checked.encode.snapshot(), items: [
        namedRow('encode', 'matroska', 'This source contains a timed timecode track and linked editing/synchronization relationship that cannot be preserved in this Encode output. Review the explicit per-file choice.', timed),
        { id: nativeId, name: 'Native.mkv', status: 'unsupported', reasonCode: 'VENDOR_ARGV_SHAPE', reason: nativeReason },
      ], counts: {} };
    const remux = { revision: seq, phase: 'ready', planId: 'remux-' + seq, operation: 'remux', batchId: 'remux-fixture',
      remuxSupport: { targets: ['mp4'], notice: '' }, operationDraft: checked.remux.snapshot(), counts: {},
      items: [{ id: audioId, name: 'Studio walk.mkv', status: granted.audio ? 'ready' : 'unsupported',
        reason: granted.audio ? '' : 'Choose the disclosed audio shift before starting this file.', reasonCode: 'REMUX_AUDIO_SHIFT_CHOICE_REQUIRED',
        remux: { target: 'mp4', status: granted.audio ? 'qualified' : 'blocked', streams: [], omissionCandidates: [],
          audioShift: { id: '64-ms-choice', approved: granted.audio, milliseconds: 64, shiftSamples: -3072, message: liveShift } },
      }, namedRow('remux', 'mp4', remuxTimed + ' Choose whether to continue with this file.', remuxTimed)] };
    return { ...encode, workspaces: { encode, remux }, activeOperations: [] };
  };
  const languageState = language => ({ schema: 1, language, persistence: { persisted: true, state: 'saved' }, notices: [] });
  const h = await harness({
    getSnapshot: async () => snapshot(), getAppSettings: async () => defaultDTO,
    getAppearance: async () => ({ schema: 1, theme: 'classic', persistence: { state: 'saved', persisted: true }, notices: [] }),
    getLanguage: async () => languageState('en'), saveLanguage: async ({ language }) => languageState(language),
    setRemuxAudioChoices: async ({ decisionIds }) => { granted.audio = decisionIds.includes('64-ms-choice'); return snapshot(); },
    setEncodePreservationDecisions: async ({ decisionIds }) => { granted.encode = decisionIds.includes('encode-timecode'); return snapshot(); },
    setRemuxOmissions: async ({ decisionIds }) => { granted.remux = decisionIds.includes('remux-timecode'); return snapshot(); },
  }, { localizing: true });
  const field = h.byId('app-language');
  const inspect = async index => h.byId('batch-items').children[index].querySelector('[data-testid="inspect-file"]').click();
  const details = h.byId('focused-file-details-slot');
  const proof = () => details.querySelector('[data-testid="remux-preservation"]').querySelector('[data-testid="technical-evidence"]');
  const action = name => details.querySelector('[data-testid="' + name + '"]');
  const consequence = button => h.byId(button.getAttribute('aria-describedby'));
  const bare = text => text.replace(/[\u2068\u2069]/g, '');
  for (const [language, messages] of Object.entries(catalog)) {
    await h.byId('tab-settings').click();
    h.byId('default-resolution').value = '720';
    await h.byId('default-resolution').emit('change');
    field.value = language; await field.emit('change');
    assert.equal(h.byId('appearance-status').textContent, messages['{theme} theme saved on this device.'].replace('{theme}',messages.Classic));
    assert.equal(h.byId('app-settings-status').textContent, messages['Revision {revision}.'].replace('{revision}','0') + ' ' + messages['Current defaults are not yet confirmed saved.']);
    assert.equal(h.byId('default-resolution').value,'720');
    await h.byId('tab-encode').click();
    await inspect(0);
    const timecode = action('encode-preservation-decision');
    assert.ok(consequence(timecode).textContent.includes(messages[beforeTimed]));
    assert.equal(timecode.textContent, messages['Omit timecode and link for this file']);
    assert.equal(consequence(timecode).textContent.split(messages[beforeTimed]).length, 2);
    assert.equal(consequence(timecode).textContent.includes(messages['These effects apply only if the plan includes the omission.']), false);
    const streamLabel = messages['Stream {index}: timed timecode (tmcd) and its linked video relationship'].replace('{index}','2');
    assert.ok(consequence(timecode).textContent.includes(streamLabel));
    assert.ok(bare(consequence(timecode).textContent).includes('matroska'));
    assert.ok(proof().textContent.split('\n').includes(timed));
    assert.equal(proof().dir,'ltr');
    assert.equal(h.byId('batch-items').children[0].querySelector('[data-testid="encode-file"]').disabled,true);
    await inspect(1);
    const backend = details.querySelector('.item-reason'), raw = details.querySelector('[data-testid="technical-evidence"]');
    assert.equal(backend.textContent, messages['The selected backend cannot prepare this file with these settings.']);
    assert.equal(raw.textContent,'VENDOR_ARGV_SHAPE\n' + nativeReason);
    assert.equal(Boolean(raw.parentElement.open),false);
    await h.byId('tab-remux').click();
    await inspect(0);
    const audio = action('remux-audio-shift');
    assert.equal(audio.textContent,messages['Use audio {milliseconds} ms earlier'].replace('{milliseconds}','64'));
    assert.equal(consequence(audio).textContent,messages['This option moves audio {milliseconds} ms earlier. The app verifies every sample before saving.'].replace('{milliseconds}','64'));
    assert.ok(proof().textContent.split('\n').includes(liveShift));
    assert.equal(h.byId('batch-items').children[0].querySelector('[data-testid="encode-file"]').disabled,true);
    await inspect(1);
    assert.ok(consequence(action('remux-omission')).textContent.includes(messages[remuxTimed]));
    assert.ok(proof().textContent.split('\n').includes(remuxTimed));
  }
  assert.equal(h.calls.some(call => /setRemux|setEncodePreservation|startBatch|saveAppSettings/.test(call.name)),false);
  await inspect(0);
  await action('remux-audio-shift').click();
  assert.deepEqual(h.calls.filter(call=>call.name==='setRemuxAudioChoices').map(call=>call.args[0].decisionIds),[['64-ms-choice']]);
  await inspect(1);
  await action('remux-omission').click();
  assert.deepEqual(h.calls.filter(call=>call.name==='setRemuxOmissions').map(call=>call.args[0].decisionIds),[['remux-timecode']]);
  await h.byId('tab-encode').click();
  await inspect(0);
  await action('encode-preservation-decision').click();
  assert.deepEqual(h.calls.filter(call=>call.name==='setEncodePreservationDecisions').map(call=>call.args[0].decisionIds),[['encode-timecode']]);
  assert.equal(h.calls.some(call=>call.name==='startBatch'),false);
});



test('localized Archive recipe keeps the original producer notes and exact encoder arguments', async () => {
  const { PROFILES, ARCHIVE_RECIPES, describeRecipe } = require('../src/media.cjs');
  const catalog = require('../ui/locale-catalog.js').messages;
  const hardware = { ...PROFILES.find(item => item.id === 'h265-nvidia'), available: true };
  const recipe = { ...ARCHIVE_RECIPES.find(item => item.profileId === hardware.id), available: true };
  const languageState = language => ({ schema: 1, language, persistence: { persisted: true, state: 'saved' }, notices: [] });
  const settings = { profileId: hardware.id, preset: hardware.defaultPreset, quality: hardware.quality.default };
  const regular = describeRecipe(settings), archival = describeRecipe({ profileId: hardware.id, recipeId: recipe.id, preset: recipe.preset, quality: recipe.quality });
  const h = await harness({
    getCapabilities: async () => ({ profiles: [hardware], recipes: [recipe], versions: {} }),
    getPreferences: async () => ({ settingsByProfile: {}, inputFolder: null, outputFolder: null, profileId: hardware.id, notices: [] }),
    getRecipe: async request => describeRecipe(plain(request)),
    getLanguage: async () => languageState('en'), saveLanguage: async ({ language }) => languageState(language),
  }, { localizing: true });
  for (const [language, messages] of Object.entries(catalog)) {
    h.byId('app-language').value = language;
    await h.byId('app-language').emit('change');
    await h.flushTimers();
    assert.equal(h.byId('preset-help-text').textContent, messages[regular.presetHelp]);
    assert.equal(h.byId('quality-help-text').textContent, messages[regular.qualityHelp]);
    assert.equal(h.byId('archive-evidence-note').textContent, messages[recipe.evidenceNote]);
    assert.equal(h.byId('recipe-raw').textContent, [regular.mediaNote,regular.presetHelp,regular.qualityHelp,recipe.evidenceNote].join('\n\n'));
    assert.deepEqual(JSON.parse(h.byId('archive-args').textContent),archival.args);
    assert.equal(h.byId('recipe-raw').dir,'ltr');
    assert.equal(h.byId('preset').value,settings.preset);
  }
  assert.equal(h.calls.some(call=>['startBatch','prepareBatch','saveSettings'].includes(call.name)),false);
});

test('Advanced keeps the sole encoder controls and exact arguments in the Arabic 640-wide dialog', async () => {
  const { PROFILES, describeRecipe } = require('../src/media.cjs');
  const catalog = require('../ui/locale-catalog.js').messages;
  const nvidia = { ...PROFILES.find(item => item.id === 'h265-nvidia'), available: true };
  const languageState = language => ({ schema: 1, language, persistence: { persisted: true, state: 'saved' }, notices: [] });
  const h = await harness({
    getCapabilities: async () => ({ profiles: [nvidia], recipes: [], versions: {} }),
    getPreferences: async () => ({ settingsByProfile: {}, inputFolder: null, outputFolder: null, profileId: nvidia.id, notices: [] }),
    getRecipe: async request => describeRecipe(plain(request)), getLanguage: async () => languageState('ar'),
    saveLanguage: async ({ language }) => languageState(language), saveSettings: async () => ({ notices: [] }),
  }, { narrow: true, localizing: true, viewport: [640,480] });
  await h.flushTimers();
  const grid = h.byId('setup-panel').querySelector('.settings-grid'), home = grid.parentElement;
  const originalFields = [...grid.children];
  const resolution = h.byId('workbench-resolution'), resolutionValue = resolution.value;
  const trigger = h.byId('toggle-encoder-settings'), sheet = h.byId('advanced-encoding-dialog');
  const profileControl = h.byId('profile'), quality = h.byId('quality');
  assert.equal(h.document.documentElement.dir,'rtl');
  assert.equal(trigger.textContent,catalog.ar['Advanced encoding…']);
  assert.equal(trigger.getAttribute('aria-expanded'),'false');
  assert.notEqual(sheet.open,true);
  await trigger.click();
  assert.equal(sheet.open,true);
  assert.equal(trigger.getAttribute('aria-expanded'),'true');
  assert.equal(h.document.activeElement.id,'advanced-encoding-heading');
  assert.equal(h.document.activeElement.textContent,catalog.ar['Advanced Encode']);
  assert.ok(h.byId('advanced-controls-slot').contains(profileControl));
  assert.ok(grid.contains(resolution));
  assert.equal(resolution.value,resolutionValue);
  assert.strictEqual(h.byId('profile'),profileControl);
  assert.equal(h.document.querySelectorAll('[id="profile"]').length,1);
  assert.equal(quality.valueAsNumber,nvidia.quality.default);
  const exact = h.byId('advanced-options-rows').children.flatMap(row=>row.children.map(cell=>cell.textContent));
  assert.deepEqual(exact,describeRecipe({ profileId:nvidia.id,preset:nvidia.defaultPreset,quality:nvidia.quality.default }).args);
  assert.ok(h.byId('advanced-options-rows').children.every(row=>row.children.every(cell=>cell.dir==='ltr')));
  quality.value = String(nvidia.quality.default + 1); await quality.emit('input'); await h.flushTimers();
  assert.equal(h.byId('advanced-options-rows').children.find(row=>row.children[0].textContent==='-cq:v:0').children[1].textContent,quality.value);
  const dismiss = await sheet.emit('cancel');
  assert.equal(dismiss.defaultPrevented,true);
  assert.equal(sheet.open,false);
  assert.equal(trigger.getAttribute('aria-expanded'),'false');
  assert.strictEqual(h.document.activeElement,trigger);
  assert.strictEqual(grid.parentElement,home);
  assert.ok(originalFields.every((field,index)=>grid.children[index] === field));
  assert.strictEqual(h.byId('quality'),quality);
  assert.equal(quality.valueAsNumber,nvidia.quality.default + 1);
  assert.equal(h.calls.some(call=>['prepareBatch','startBatch','cancelBatch'].includes(call.name)),false);
});

test('Compact Info is anchored, clamped and dismisses before its owning dialog', async () => {
  const h = await harness({}, { narrow: true, viewport: [640,480] });
  const main = h.byId('control-help-display'), resolution = h.byId('resolution-help');
  resolution.getBoundingClientRect = () => ({ left: 595, right: 625, top: 425, bottom: 452 });
  main.style = {};
  main.getBoundingClientRect = () => ({ width: 290, height: 150 });
  const target = h.byId('workbench-resolution');
  let picker;
  target.disabled = false;
  target.showPicker = () => { picker = true; };
  await resolution.click();
  assert.equal(main.hidden,false);
  assert.equal(h.byId('control-help-title').textContent,'Output resolution');
  assert.equal(main.style.left,'335px');
  assert.equal(main.style.top,'267px');
  assert.equal(resolution.getAttribute('aria-expanded'),'true');
  await h.byId('control-help-action').click();
  assert.equal(picker,true);
  assert.equal(main.hidden,true);
  assert.strictEqual(h.document.activeElement,target);
  await h.byId('toggle-encoder-settings').click();
  const advanced = h.byId('advanced-encoding-dialog'), profile = h.byId('profile-help');
  await profile.click();
  assert.equal(main.hidden,false);
  assert.strictEqual(main.parentElement,advanced);
  await advanced.emit('cancel');
  assert.equal(main.hidden,true);
  assert.equal(advanced.open,true);
  assert.strictEqual(h.document.activeElement,profile);
  await advanced.emit('cancel');
  assert.equal(advanced.open,false);
  assert.strictEqual(h.document.activeElement,h.byId('toggle-encoder-settings'));
  assert.equal(h.calls.some(call=>['prepareBatch','startBatch','cancelBatch'].includes(call.name)),false);
});

test('File-details name, Inspect and library openers restore individually while leaving the selected file set intact', async () => {
  const h = await processingHarness();
  const state = h.snapshot(); state.items[1].status = 'unsupported'; state.items[1].reason = 'The source color evidence is unsupported or incomplete.';
  h.update(state);
  h.byId('batch-filter').value = 'all'; await h.byId('batch-filter').emit('change');
  const before = JSON.stringify(h.draft.snapshot()), selected = h.byId('selected-count').textContent;
  const row = h.row(0), sheet = h.byId('file-details-dialog');
  for (const opener of [row.querySelector('.file-name'),row.querySelector('[data-testid="inspect-file"]'),h.byId('show-file-details')]) {
    await opener.click();
    assert.equal(sheet.open,true);
    assert.equal(h.document.activeElement.id,'focused-file-name');
    assert.equal(h.byId('file-readiness-peer').hidden,false);
    assert.match(h.byId('file-readiness-peer-reason').textContent,/source color evidence/);
    await h.byId('close-file-details-header').click();
    assert.equal(sheet.open,false);
    assert.ok(h.document.activeElement===opener);
  }
  assert.equal(JSON.stringify(h.draft.snapshot()),before);
  assert.equal(h.byId('selected-count').textContent,selected);
  assert.equal(h.calls.some(call=>['startBatch','prepareBatch','treatAsOriginal'].includes(call.name)),false);
});

test('compact workbench repaints the setup status and CRF fields in English and Arabic without touching values', async () => {
  const messages = require('../ui/locale-catalog.js').messages;
  const preference = language => ({ schema: 1, language, persistence: { state: 'saved', persisted: true }, notices: [] });
  const h = await harness({ getLanguage: async () => preference('en'), saveLanguage: async ({ language }) => preference(language) },
    { localizing: true, narrow: true, viewport: [640, 480] });
  const fields = ['profile', 'preset', 'quality', 'workbench-resolution'].map(id => h.byId(id));
  const values = fields.map(field => field.value);
  for (const language of ['en', 'ar', 'en']) {
    const choice = h.byId('app-language');
    choice.value = language; await choice.emit('change');
    assert.equal(h.document.documentElement.dir, language === 'ar' ? 'rtl' : 'ltr');
    assert.equal(h.byId('activity-message').textContent, messages[language]['Choose your settings, then review the batch.']);
    const mode = language === 'ar' ? '\u2068CRF\u2069' : 'CRF';
    assert.equal(h.byId('quality-label').textContent, messages[language]['{mode} quality ({min}–{max})'].replace('{mode}', mode).replace('{min}', '0').replace('{max}', '51'));
    assert.equal(h.byId('slider-label').textContent, messages[language]['Adjust {mode}'].replace('{mode}', mode));
    assert.deepEqual(fields.map(field => field.value), values);
  }
  assert.equal(h.calls.some(call => ['prepareBatch', 'startBatch', 'saveSettings', 'saveAppSettings'].includes(call.name)), false);
});

const sourceMatrixCatalog = require('../ui/locale-catalog.js').messages;
for (const [code, messages] of Object.entries(sourceMatrixCatalog)) {
  for (const theme of ['dark', 'light', 'classic']) test('locale/theme source matrix ' + code + '/' + theme, async () => {
    const rawName = 'Harbor ١٢ {index} 4K.mkv';
    const peerName = 'Studio 64 ms.mkv';
    const profile = { id: 'h264-nvidia', label: 'H.264 NVIDIA', available: true,
      presets: ['p7'], defaultPreset: 'p7', quality: { mode: 'CQ', min: 0, max: 51, default: 28 },
      suffix: 'H264-NVENC', supportedBitDepths: [8, 10] };
    const recipeId = 'archive-quality-h264-v1';
    const settings = { profileId: profile.id, preset: 'p7', quality: 28, recipeId };
    const language = value => ({ schema: 1, language: value, persistence: { state: 'saved', persisted: true }, notices: [] });
    const appearance = value => ({ schema: 1, theme: value, persistence: { state: 'saved', persisted: true }, notices: [] });
    const missing = 'This remembered folder is missing or disconnected. Choose a folder to continue.';
    const support = 'Full stream copy only. Each source/target and every retained stream needs a qualified preservation path; unsupported cases are explained per file.';
    const file = { id: 'encode-file', name: rawName, outputName: 'Result ١٢.mp4', status: 'ready',
      summary: { durationSeconds: 1104, sizeBytes: 8400000000, width: 3840, height: 2160 } };
    const blocked = { id: 'blocked-file', name: 'Blocked file.mkv', status: 'unsupported', reason: 'Fixture technical reason.' };
    const remuxed = { id: 'remux-file', name: peerName, status: 'ready', remux: { target: 'mp4' } };
    const { OperationDraft } = require('../src/operation-draft.cjs');
    const draft = new OperationDraft({ operation: 'encode', appDefaults: defaults().defaults, appDefaultsRevision: 4 });
    draft.addSources([{ fileId: file.id = '11345678-1234-4234-8234-123456789abc', identityRevision: 0 }]);
    const exact = { startUs: 1234567, endUs: 9000000 };
    draft.patchFiles({ draftId: draft.id, revision: draft.snapshot().revision, fileIds: [file.id], overrides: { range: exact } });
    file.rangeLimitUs = 21000000;
    const diagnosticAt = Date.parse('2026-12-01T08:15:24Z');
    const rawStderr = '[aac @ 0xABC0] Raw FFmpeg diagnostic';
    const diagnosticEvent = { id: 'diagnostic-record', at: diagnosticAt, stage: 'encoding', reason: 'JOB_FAILED',
      severity: 'warning', outcome: 'failed', message: 'Raw technical record', messageTruncated: true };
    const diagnosticStatus = { available: true, incomplete: true, notices: ['Unrecognized diagnostic files were preserved.'] };
    const ready = { phase: 'ready', revision: 2, operation: 'encode', batchId: 'mock-encode', planId: 'mock-plan',
      items: [file, blocked], counts: {}, settings, operationDraft: draft.snapshot() };
    const remuxIdle = { phase: 'idle', revision: 2, operation: 'remux', items: [], counts: {},
      remuxSupport: { targets: ['mp4'], notice: support } };
    const aggregate = (revision, encode, remux, activeOperations = []) =>
      ({ ...encode, revision, workspaces: { encode, remux }, activeOperations });
    const get = (id, key) => assert.equal(h.byId(id).textContent, messages[key], id);
    const h = await harness({
      getCapabilities: async () => ({ profiles: [profile], recipes: [
        { id: recipeId, profileId: profile.id, label: 'H.264 Archive Quality', available: true }], versions: {} }),
      getSnapshot: async () => aggregate(2, ready, remuxIdle),
      getPreferences: async () => ({ profileId: profile.id, settingsByProfile: {},
        inputFolder: { available: false, path: 'D:\\Lost', reason: missing }, outputFolder: null, notices: [] }),
      getDiagnosticHistory: async () => ({ events: [diagnosticEvent], nextCursor: null, status: diagnosticStatus }),
      getDiagnosticRecord: async () => ({ event: { ...diagnosticEvent, stderr: { text: rawStderr, totalBytes: 1024, truncated: true } }, status: diagnosticStatus }),
      getLanguage: async () => language('en'),
      saveLanguage: async request => language(request.language),
      getAppearance: async () => appearance('dark'),
      saveAppearance: async request => appearance(request.theme),
      startBatch: async () => { throw Error('The source matrix must not start a real operation.'); },
      cancelBatch: async () => { throw Error('The source matrix must not cancel a real operation.'); },
      prepareBatch: async () => { throw Error('The source matrix must not prepare real media.'); },
    }, { localizing: true, narrow: true, viewport: [640, 480] });

    const ctl = h.byId('app-language'), color = h.byId('appearance-theme'), root = h.document.documentElement;
    await h.byId('tab-settings').click();
    color.value = theme; await color.emit('change');
    ctl.value = code; await ctl.emit('change');
    assert.equal(root.lang, code);
    assert.equal(root.dir, code === 'ar' ? 'rtl' : 'ltr');
    assert.equal(root.dataset.theme, theme);
    assert.equal(h.byId('recipe-args').getAttribute('aria-label'), messages['Current encoder arguments, one JSON string per argument']);
    assert.equal(h.byId('history-stderr-text').getAttribute('aria-label'), messages['Captured stderr tail']);

    await h.byId('tab-encode').click();
    get('input-unavailable', missing);
    const batchOptions = h.byId('open-batch-options'), dialog = h.byId('batch-options-dialog');
    assert.equal(batchOptions.hidden, false);
    await batchOptions.click();
    assert.equal(dialog.open, true);
    assert.equal(batchOptions.getAttribute('aria-expanded'), 'true');
    assert.equal(h.document.activeElement.id, 'batch-options-heading');
    assert.equal(dialog.contains(h.byId('batch-operation-editor')), true);
    assert.equal(h.byId('batch-operation-summary').textContent.includes(messages['HDR handling']), false);
    const resolution = h.byId('batch-operation-resolution');
    resolution.value = '1080'; await resolution.emit('change');
    await dialog.emit('cancel');
    assert.equal(dialog.open, false);
    assert.equal(batchOptions.getAttribute('aria-expanded'), 'false');
    assert.equal(h.document.activeElement.id, 'open-batch-options');
    assert.equal(h.byId('start-batch').disabled, true);
    const pendingEdits = h.byId('review-operation-edits');
    assert.equal(pendingEdits.hidden, false);
    assert.equal(h.byId('prepared-readiness').hidden, true);
    await pendingEdits.click();
    assert.equal(dialog.open, true);
    assert.equal(resolution.value, '1080');
    await h.byId('batch-operation-discard').click();
    assert.equal(resolution.value, 'source');
    assert.equal(pendingEdits.hidden, true);
    assert.equal(h.byId('prepared-readiness').hidden, false);
    await h.byId('back-from-batch-options').click();
    assert.equal(dialog.open, false);
    assert.equal(h.document.activeElement.id, 'open-batch-options');
    const issue = messages['{count} {status}'].replace('{count}', '1').replace('{status}', code === 'en' ? 'unsupported' : messages.Unsupported);
    const guidance = messages['Choose a filename for details and available fixes.'];
    assert.equal(h.byId('attention-warning').textContent, [messages['Needs attention'], issue, guidance].join(' · '));
    const headers = h.byId('batch-viewport').querySelectorAll('th').map(node => node.textContent);
    assert(headers.includes(messages.Duration) && headers.includes(messages['File size']));

    const operation = h.byId('batch-items').querySelector('[data-testid="file-operation-editor"]');
    const rangeStart = operation.querySelector('[data-testid="file-operation-start"]');
    const startSlider = operation.querySelector('[data-testid="file-operation-start-slider"]');
    assert.equal(rangeStart.value, '1.234567');
    assert.equal(startSlider.max, '21');
    assert.equal(startSlider.getAttribute('aria-valuetext'),
      messages['Slider approximation {seconds} seconds; exact field {value}. Apply changes to use the exact field.']
        .replace('{seconds}', startSlider.value).replace('{value}', '1.234567'));
    assert(h.byId('batch-operation-summary').textContent.includes(messages['App default']));
    assert.deepEqual(draft.snapshot().files[0].request.range, exact);
    await h.byId('tab-history').click();
    const rows = h.byId('history-items');
    assert(rows.querySelector('.history-event-title').textContent.startsWith(messages.Encoding));
    assert(rows.querySelector('.history-event-title').textContent.includes('JOB_FAILED'));
    assert.equal(rows.querySelector('.history-event-time').textContent, new Date(diagnosticAt).toLocaleString(code));
    assert.equal(rows.querySelector('.history-event-severity').textContent, [messages.Warning, messages.Failed].join(' · '));
    await rows.querySelector('button').click();
    assert(h.byId('history-status').textContent.includes(messages['Known gaps: diagnostic history is incomplete.']));
    assert(h.byId('history-record-notice').textContent.includes(messages['Message was truncated.']));
    assert.equal(h.byId('history-stderr-text').textContent, rawStderr);
    assert.equal(h.byId('history-record-json').textContent, JSON.stringify(diagnosticEvent, null, 2));
    const diagnosticsRead = h.calls.filter(call => ['getDiagnosticRecord', 'getDiagnosticHistory'].includes(call.name)).length;
    const alternate = code === 'ar' ? 'en' : 'ar';
    ctl.value = alternate; await ctl.emit('change');
    assert(h.byId('history-record-notice').textContent.includes(sourceMatrixCatalog[alternate]['Message was truncated.']));
    assert.equal(h.byId('history-stderr-text').textContent, rawStderr);
    assert.equal(h.calls.filter(call => ['getDiagnosticRecord', 'getDiagnosticHistory'].includes(call.name)).length, diagnosticsRead);
    ctl.value = code; await ctl.emit('change');
    await h.byId('tab-remux').click();
    get('remux-support-notice', 'Choose files, an output folder and a container. Compatible files appear here automatically.');
    assert.equal(h.byId('prepare-remux').hidden, true);
    assert(h.byId('remux-target-summary').textContent.includes(messages['Selected: {target} · Saved preference: {saved} · Full stream copy'].split('{target}')[0]));
    const target = h.byId('remux-target').options.find(node => node.value === 'mov');
    assert.equal(target.disabled, true);
    assert.equal(target.textContent, messages['{target} — unavailable here'].replace('{target}', 'QuickTime (.mov)'));
    assert(h.byId('remux-target-notice').textContent.includes(messages['Selected target is unavailable in this app session. Choose {targets} explicitly; your saved preference has not changed.'].split('{targets}')[0]));

    const encodeRun = { ...ready, phase: 'running', revision: 3, elapsedSeconds: 491, queuedFileIds: [file.id],
      items: [{ ...file, summary: { ...file.summary, width: 1920, height: 1080, frameRate: 59.94 }, status: 'running' }, blocked],
      progress: { stage: 'encoding', fileId: file.id, percent: 43, speed: .97, fps: 58.2, bytes: 1610612736,
        duration: 1104, seconds: 475, etaSeconds: 649 } };
    const remuxRun = { ...remuxIdle, phase: 'running', revision: 3, elapsedSeconds: 4, batchId: 'mock-remux',
      items: [{ ...remuxed, status: 'running' }],
      progress: { stage: 'remuxing', fileId: remuxed.id, percent: 94, speed: 9.9, bytes: 106000000,
        duration: 42, seconds: 39, etaSeconds: .3 } };
    h.update(aggregate(3, encodeRun, remuxRun, ['encode','remux']));
    await h.byId('tab-encode').click();
    get('monitor-heading','Encoding monitor');
    if (code === 'ar') {
      assert.match(h.byId('monitor-source').textContent, /\u20681920 × 1080\u2069/);
      assert.match(h.byId('monitor-source').textContent, /\u206859\.94 fps\u2069/);
      assert.match(h.byId('monitor-settings').textContent, /\u2066\u2068CQ\u2069 28\u2069/);
    }
    assert(h.byId('monitor-settings').textContent.includes(messages['H.264 Archive Quality']));
    assert(h.byId('monitor-settings').textContent.includes(messages['{profile} · preset {preset} · {mode} {quality}'].split('{profile}')[1].split('{preset}')[0]));
    assert.equal(h.byId('current-file').textContent, rawName);
    assert.equal(h.byId('current-file').dir, 'auto');
    const comma = ['es','fr','de','pt-BR'].includes(code);
    const measured = comma
      ? { 'output-size': '1,61 GB', 'estimated-output-size': '≈3,74 GB', speed: '0,97×', fps: '58,2' }
      : { 'output-size': '1.61 GB', 'estimated-output-size': '≈3.74 GB', speed: '0.97×', fps: '58.2' };
    for (const [id, text] of Object.entries({ ...measured, elapsed: '08:11', eta: '10:49' }))
      assert.equal(h.byId(id).textContent, text, id);

    await h.byId('tab-remux').click();
    get('monitor-heading','Remux monitor');
    get('encoded-time-label','Copied media');
    assert.equal(h.byId('current-file').textContent, peerName);
    assert.equal(h.byId('speed').textContent, comma ? '9,90×' : '9.90×');
    get('eta','<1 s');
    get('estimated-output-size','Unavailable');
    assert(h.byId('peer-operation-metrics').textContent.includes(measured.speed));

    const processing = { ...remuxRun, revision: 4, elapsedSeconds: 5,
      progress: { ...remuxRun.progress, stage: 'source-check' } };
    h.update(aggregate(4, encodeRun, processing, ['encode','remux']));
    get('progress-label','Checking source');
    assert.equal(h.byId('elapsed').textContent,'00:05');
    for (const id of ['speed','eta','output-size','estimated-output-size']) assert.equal(h.byId(id).textContent,'—',id);
    assert(h.byId('active-job-progress').getAttribute('aria-valuetext').includes(messages['Checking source']));
    assert(h.byId('peer-operation-metrics').textContent.includes(measured.speed), 'Remux source check does not erase concurrent Encode progress');
    assert.equal(h.calls.some(call => ['prepareBatch','startBatch','cancelBatch'].includes(call.name)),false);
  });
}

test('coordinated UI keeps Encode settings and ready-draft edits working while Remux prepares and runs', async t => {
  const { randomUUID } = require('node:crypto');
  const { EventEmitter } = require('node:events');
  const fsp = require('node:fs/promises');
  const os = require('node:os');
  const { WorkspaceCoordinator } = require('../src/workspace-coordinator.cjs');
  const { EncoderService } = require('../src/encoder-service.cjs');
  const { OperationDraft } = require('../src/operation-draft.cjs');
  const { Preferences } = require('../src/preferences.cjs');
  const { ARCHIVE_RECIPE, ARCHIVE_RECIPES, PROFILES } = require('../src/media.cjs');

  const stateDir = await fsp.mkdtemp(path.join(await fsp.realpath(os.tmpdir()), 'ui-encode-overlap-'));
  const encodeInput = path.join(stateDir, 'encode-in'), encodeOutput = path.join(stateDir, 'encode-out');
  await fsp.mkdir(encodeInput); await fsp.mkdir(encodeOutput);
  t.after(() => fsp.rm(stateDir, { recursive: true, force: true }));

  const encode = new EncoderService({
    ffmpeg: 'fixture-ffmpeg.exe', ffprobe: 'fixture-ffprobe.exe', stateDir,
    run: () => assert.fail('UI overlap test must not start any media tool.'),
  });
  encode.capabilityResult = {
    profiles: PROFILES.map(item => ({ ...item, available: true })),
    recipes: ARCHIVE_RECIPES.map(item => ({ ...item, available: true })),
    versions: {},
  };
  const fileId = randomUUID();
  encode.prepareSourceBatch = async (request, operation) => {
    const settings = structuredClone(request.settings);
    const app = await encode.getAppSettings();
    const draft = new OperationDraft({ operation, appDefaults: app.defaults, appDefaultsRevision: app.revision });
    if (request.batchOverrides) draft.setBatchOverrides({ draftId: draft.id, revision: 0, overrides: request.batchOverrides });
    draft.addSources([{ fileId, identityRevision: 0 }]);
    const planId = randomUUID();
    encode.plan = {
      operation, id: planId, input: encodeInput, output: encodeOutput, settings, sameFolder: false, draft,
      entries: new Map(), baseline: new Map(), reservedPaths: new Set(), reservedIdentities: new Set(),
      overrides: new Map(), ambiguities: new Map(), generated: new Map(), reencodeAuthorizations: new Map(),
      encodePreservationGrants: new Map(), encodePreservationCandidates: new Map(), encodingSettingsStale: false,
    };
    encode.state = {
      ...encode.state, operation, phase: 'ready', planId, batchId: randomUUID(), settings,
      operationDraft: draft.snapshot(), encodingSettingsStale: false,
      items: [{ id: fileId, name: 'clip.mkv', outputName: 'clip_out.mkv', status: 'ready', reason: '', reencodeAuthorized: false, summary: { width: 1920, height: 1080, durationSeconds: 20 } }],
    };
    encode.emitState();
    return encode.snapshot();
  };
  encode.reprepareDraft = async () => {
    encode.state.phase = 'preparing';
    encode.emitState();
    encode.plan.id = randomUUID();
    encode.state.planId = encode.plan.id;
    encode.state.settings = encode.plan.settings;
    encode.state.operationDraft = encode.plan.draft.snapshot();
    encode.state.phase = 'ready';
    encode.state.items[0].status = 'ready';
    encode.emitState();
    return encode.snapshot();
  };

  class RemuxLane extends EventEmitter {
    constructor() {
      super();
      this.folders = new Map();
      this.rememberedFolders = {};
      this.plan = { output: path.join(stateDir, 'remux-out') };
      this.state = { operation: 'remux', revision: 0, phase: 'idle', planId: null, batchId: null, items: [], counts: {}, remuxSupport: { targets: ['mp4', 'matroska'], notice: '' } };
    }
    get busy() { return ['preparing', 'running', 'cancelling'].includes(this.state.phase); }
    snapshot() { return structuredClone(this.state); }
    project(values) { Object.assign(this.state, values); this.state.revision++; this.emit('update', this.snapshot()); }
    requireIdle() { if (this.busy) throw Object.assign(new Error('busy'), { code: 'BUSY' }); }
    async registerFolder(folder, role) {
      this.requireIdle();
      const id = 'remux-' + role;
      this.folders.set(id, { path: folder, role });
      return (this.rememberedFolders[role] = { id, path: folder, available: true });
    }
    async prepareRemuxBatch() {
      this.requireIdle();
      this.project({ phase: 'preparing', planId: null, batchId: 'remux-batch-1' });
      if (this.prepareGate) await this.prepareGate;
      this.project({ phase: 'ready', planId: 'remux-plan-1', batchId: 'remux-batch-1', items: [{ id: 'remux-file-1', name: 'obs.mkv', status: 'ready', remux: { target: 'mp4' } }] });
      return this.snapshot();
    }
    workspaceWriteClaims() { return [{ source: 'remux/obs.mkv', destination: 'remux/obs.mp4', identity: '9:91' }]; }
    startBatch() {
      this.requireIdle();
      this.project({ phase: 'running', items: [{ id: 'remux-file-1', name: 'obs.mkv', status: 'running', remux: { target: 'mp4' } }],
        progress: { stage: 'remuxing', fileId: 'remux-file-1', percent: 35, speed: 8.5, bytes: 50000000, duration: 40, seconds: 14, etaSeconds: 3 } });
      return this.snapshot();
    }
    async cancelCurrent() { this.project({ phase: 'cancelled', planId: null }); }
    closeAdmission() {}
    async closeOperationResources() {}
  }

  const remux = new RemuxLane();
  const coordinator = new WorkspaceCoordinator({ encode, remux, storage: { closeAdmission() {}, async close() {} } });
  t.after(() => coordinator.closeOperationResources());
  await coordinator.registerFolder(encodeInput, 'input', { operation: 'encode' });
  await coordinator.registerFolder(encodeOutput, 'output', { operation: 'encode' });
  const remuxIn = await coordinator.registerFolder(path.join(stateDir, 'remux-in'), 'input', { operation: 'remux' });
  const remuxOut = await coordinator.registerFolder(path.join(stateDir, 'remux-out'), 'output', { operation: 'remux' });

  let startupPreferencesLoaded;
  const startupReady = new Promise(resolve => { startupPreferencesLoaded = resolve; });
  const h = await harness({
    getSnapshot: async () => plain(coordinator.snapshot()),
    getCapabilities: async () => plain(await coordinator.getCapabilities()),
    getPreferences: async () => {
      const result = plain(await coordinator.getPreferences());
      startupPreferencesLoaded();
      return result;
    },
    getRecipe: async request => plain(coordinator.getRecipe(plain(request))),
    getAppSettings: async () => plain(await coordinator.getAppSettings()),
    saveSettings: async request => plain(await coordinator.saveSettings(plain(request))),
    rememberEncodeResolution: async request => plain(await coordinator.rememberEncodeResolution(plain(request))),
    resetProfile: async request => plain(await coordinator.resetProfile(plain(request))),
    prepareBatch: async request => plain(await coordinator.prepareBatch(plain(request))),
    updateBatchOperationDefaults: async request => plain(await coordinator.updateBatchOperationDefaults(plain(request))),
    reprepareEncodingSettings: async request => plain(await coordinator.reprepareEncodingSettings(plain(request))),
    updateFileOperations: async request => plain(await coordinator.updateFileOperations(plain(request))),
    applyAppDefaultsToBatch: async request => plain(await coordinator.applyAppDefaultsToBatch(plain(request))),
    selectWorkspace: async request => plain(coordinator.selectWorkspace(plain(request))),
  }, { subscribe: callback => {
    const listener = snap => callback(plain(snap));
    coordinator.on('update', listener);
    return () => coordinator.off('update', listener);
  } });
  await startupReady;
  await settle();

  // 1. Encode is idle while Remux is preparing: all Encode controls stay enabled and preference saves succeed.
  let releaseRemuxPrepare;
  remux.prepareGate = new Promise(resolve => { releaseRemuxPrepare = resolve; });
  const remuxPreparing = coordinator.prepareRemuxBatch({ inputFolderId: remuxIn.id, outputFolderId: remuxOut.id, target: 'mp4' });
  await settle();
  assert.equal(remux.state.phase, 'preparing');
  assert.equal(h.byId('peer-operation-bar').hidden, false);
  h.byId('profile').value = 'h265-nvidia'; await h.byId('profile').emit('change');
  for (const id of ['profile', 'preset', 'quality', 'quality-slider', 'archive-quality', 'tested-default', 'workbench-resolution', 'prepare-batch']) {
    assert.equal(h.byId(id).disabled, false, id + ' while idle Encode + preparing Remux');
  }
  await h.byId('archive-quality').click();
  h.byId('preset').value = 'p6'; await h.byId('preset').emit('change');
  h.byId('quality-slider').value = '28'; await h.byId('quality-slider').emit('input'); await h.byId('quality-slider').emit('change');
  h.byId('workbench-resolution').value = '1440'; await h.byId('workbench-resolution').emit('change');
  await h.byId('tested-default').click();
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(remux.state.phase, 'preparing');

  // 2. Start Remux running, prepare an Encode draft while Remux runs, then edit resolution, Archive Quality/CQ/preset, Tested Default, file & batch ops.
  releaseRemuxPrepare();
  const remuxReady = (await remuxPreparing).workspaces.remux;
  coordinator.startBatch({ planId: remuxReady.planId });
  await settle();
  assert.equal(remux.state.phase, 'running');
  await h.byId('prepare-batch').click();
  assert.equal(encode.state.phase, 'ready');
  assert.equal(h.byId('error-banner').textContent, '');
  const originalDraftId = encode.state.operationDraft.id;

  // Emit a live Remux progress update while Encode is Ready.
  remux.project({ progress: { stage: 'remuxing', fileId: 'remux-file-1', percent: 62, speed: 9.1, bytes: 80000000, duration: 40, seconds: 24.8, etaSeconds: 1.6 } });
  await settle();
  for (const id of ['profile', 'preset', 'quality', 'quality-slider', 'archive-quality', 'tested-default', 'workbench-resolution', 'prepare-batch']) {
    assert.equal(h.byId(id).disabled, false, id + ' while ready Encode + running Remux');
  }

  // Resolution dropdown edit on Ready Encode draft while Remux runs (rememberEncodeResolution + updateBatchOperationDefaults).
  h.byId('workbench-resolution').value = '1080';
  await h.byId('workbench-resolution').emit('change');
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(encode.state.operationDraft.id, originalDraftId);
  assert.equal(encode.state.operationDraft.batchDefaults.values.resolution, '1080');
  assert.equal(remux.state.phase, 'running');

  // Archive Quality + preset/CQ edit + Prepare on Ready Encode draft while Remux runs (saveSettings + reprepareEncodingSettings).
  await h.byId('archive-quality').click();
  assert.equal(h.byId('quality').value, '28', 'Archive values edited while Remux prepared are remembered');
  assert.equal(h.byId('preset').value, 'p6');
  h.byId('preset').value = 'p6'; await h.byId('preset').emit('change');
  h.byId('quality').value = '27'; await h.byId('quality').emit('input'); await h.byId('quality').emit('change');
  await h.byId('prepare-batch').click();
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(encode.state.operationDraft.id, originalDraftId);
  assert.deepEqual(encode.state.settings, { profileId: 'h265-nvidia', preset: 'p6', quality: 27, recipeId: ARCHIVE_RECIPE.id });
  assert.equal(encode.state.operationDraft.batchDefaults.values.resolution, '1080');
  assert.equal(h.calls.some(call => call.name === 'reprepareEncodingSettings'), true);
  assert.equal(remux.state.phase, 'running');

  // Per-file edit (updateFileOperations) and App Settings apply (applyAppDefaultsToBatch) while Remux runs.
  const fileResolution = h.byId('batch-items').children[0].querySelector('[data-testid="file-operation-resolution"]');
  fileResolution.value = '720'; await fileResolution.emit('change');
  await h.byId('batch-items').children[0].querySelector('form').emit('submit');
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(encode.state.operationDraft.files[0].request.resolution, '720');
  await h.byId('batch-app-defaults-apply').click();
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(encode.state.operationDraft.batchDefaults.values.resolution, 'source');
  assert.equal(encode.state.operationDraft.files[0].request.resolution, '720');

  // Tested Default + reprepare while Remux runs, then restore the edited Archive mode for persistence.
  await h.byId('tested-default').click();
  await h.byId('prepare-batch').click();
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(encode.state.settings.recipeId, undefined);
  await h.byId('archive-quality').click();
  await h.byId('prepare-batch').click();
  assert.equal(h.byId('error-banner').textContent, '');
  assert.equal(remux.state.phase, 'running');
  assert.equal(remux.state.batchId, 'remux-batch-1');

  const restored = await new Preferences({ directory: stateDir }).load();
  assert.deepEqual(restored.settingsByProfile['h265-nvidia'], { preset: 'p6', quality: 27, recipeId: ARCHIVE_RECIPE.id });
  assert.equal(restored.modeSettings['h265-nvidia'].standard.preset, 'p5');
  assert.equal(restored.encodeResolution, '1080');
});

test('Windows Archive buttons use the production AV1 recipe and expose exact, editable values in every language', async () => {
  const { PROFILES, ARCHIVE_RECIPES, describeRecipe } = require('../src/media.cjs');
  const profiles = PROFILES.filter(p => p.hardware === 'NVIDIA').map(p => ({...p, available: true}));
  const recipes = ARCHIVE_RECIPES.map(r => ({...r, available: true}));
  const av1 = recipes.find(r => r.profileId === 'av1-nvidia');
  const encode = { revision: 1, phase: 'idle', operation: 'encode', counts: {}, items: [] };
  const remux = { ...encode, operation: 'remux' };
  for (const [language, messages] of Object.entries(require('../ui/locale-catalog.js').messages)) {
    const writes = [];
    const h = await harness({
      getLanguage: async () => ({ schema: 1, language, persistence: { state: 'saved', persisted: true }, notices: [] }),
      saveLanguage: async () => assert.fail('Opening a saved language must not write it.'),
      getSnapshot: async () => ({...encode, workspaces:{encode, remux}, activeOperations: []}),
      getCapabilities: async () => ({ profiles, recipes, versions: {} }),
      getPreferences: async () => ({ settingsByProfile: {}, profileId: av1.profileId, notices: [] }),
      saveSettings: async args => { writes.push(plain(args)); return { notices: [] }; },
      getRecipe: async args => describeRecipe(plain(args))
    }, {localizing: true});
    const el = h.byId;
    assert.equal(el('archive-quick').hidden, true);
    assert.equal(el('setup-panel').contains(el('archive-quality')), true);
    assert.equal(el('av1-standard-quick').hidden, false);
    assert.equal(el('av1-p5-30').getAttribute('aria-pressed'), 'true');
    await el('av1-p5-32').click();
    assert.deepEqual(writes.at(-1), {profileId: av1.profileId, preset: 'p5', quality: 32});
    assert.equal(el('av1-p5-32').getAttribute('aria-pressed'), 'true');
    const ordinary = describeRecipe(writes.at(-1)).args;
    assert.equal(ordinary.includes('uhq'), false);
    assert.equal(ordinary[ordinary.indexOf('-preset:v:0')+1], 'p5');
    await el('av1-p5-36').click();
    assert.deepEqual(writes.at(-1), {profileId: av1.profileId, preset: 'p5', quality: 36});
    await el('av1-p5-30').click();
    assert.deepEqual(writes.at(-1), {profileId: av1.profileId, preset: 'p5', quality: 30});
    assert.equal(el('advanced-encoding-dialog').contains(el('archive-quality')), false);
    await el('archive-quality').click();
    assert.equal(el('archive-quick').hidden, false, language);
    assert.equal(el('av1-standard-quick').hidden, true);
    assert.equal(el('av1-p5-32').disabled, true);
    assert.equal(el('quality').value, '30');
    for (const [key, label, quality] of [['archive-small','Smaller 36',36],['archive-detail','Detail 30',30],['archive-balanced','Balanced 32',32]]) {
      assert.equal(el(key).textContent, messages[label] || label);
      await el(key).click();
      assert.equal(el(key).getAttribute('aria-pressed'), 'true');
      assert.equal(el('quality-slider').value, String(quality));
      assert.deepEqual(writes.at(-1), {profileId: av1.profileId, preset:'p7', quality, recipeId: av1.id});
      const args = describeRecipe(writes.at(-1)).args;
      for (const [flag,value] of [['-cq:v:0',String(quality)], ['-multipass:v:0','fullres'],['-tune:v:0','uhq']]) {
        assert.equal(args[args.indexOf(flag)+1], value);
      }
    }
    await h.flushTimers();
    assert.match(el('archive-recipe-label').textContent, /32/);
    assert.match(el('archive-quality').title, /32/);
    assert.deepEqual(JSON.parse(el('archive-args').textContent), describeRecipe(writes.at(-1)).args);
    const before = writes.length;
    await el('archive-balanced').click();
    assert.equal(writes.length, before, 'Clicking the same values leaves the draft untouched');
    el('quality').value = '33';
    await el('quality').emit('input'); await el('quality').emit('change');
    assert.equal(el('archive-balanced').getAttribute('aria-pressed'), 'false');
    assert.equal(writes.at(-1).recipeId, av1.id);
    await el('archive-quality').click();
    assert.deepEqual(writes.at(-1), { profileId: av1.profileId, preset: 'p5', quality: 30 });
    await el('archive-quality').click();
    assert.equal(el('quality').valueAsNumber, 33, 'Switching back restores exact manual settings');
    el('preset').value = 'p6'; await el('preset').emit('change');
    await el('archive-balanced').click();
    assert.deepEqual(writes.at(-1), { profileId: av1.profileId, preset: 'p6', quality: 32, recipeId: av1.id });
    await el('clear-recipe').click();
    assert.equal(el('archive-quick').hidden, true);
    assert.deepEqual(writes.at(-1), { profileId: av1.profileId, preset: 'p5', quality: 30 });
    el('profile').value = 'h265-nvidia';
    await el('profile').emit('change'); await el('archive-quality').click();
    assert.equal(el('archive-quick').hidden, true);
    assert.equal(el('quality').value, '29');
    assert.equal(writes.at(-1).recipeId, 'archive-quality-hevc-v1');
    assert.equal(el('av1-standard-quick').hidden, true);
    assert.equal(el('av1-p5-32').disabled, true);
  }
});

test('size changes reach only appearance storage and a failed save restores the last acknowledged size', async () => {
  const encode = { revision: 1, phase: 'idle', operation: 'encode', counts: {}, items: [] };
  const remux = { ...encode, operation: 'remux' };
  const h = await harness({
    getSnapshot: async () => ({ ...encode, workspaces: { encode, remux }, activeOperations: [] }),
    saveAppearance: async request => {
      if (request.interfaceSize === 'extra-large') throw Error('save refused');
      return { schema: 2, theme: 'dark', interfaceSize: request.interfaceSize, persistence: {state:'saved', persisted: true}, notices:[] };
    },
    saveSettings: async () => assert.fail('sizing cannot change media settings'),
    saveAppSettings: async () => assert.fail('sizing cannot change new-batch defaults')
  });
  const size = h.byId('interface-size');
  assert.equal(size.value, 'comfortable');
  size.value = 'large'; await size.emit('change');
  assert.equal(h.document.documentElement.dataset.interfaceSize, 'large');
  size.value = 'extra-large'; await size.emit('change');
  assert.equal(h.document.documentElement.dataset.interfaceSize, 'large');
  assert.equal(size.value,'large');
  assert.equal(size.disabled,false);
  assert.match(h.byId('size-status').textContent, /Could not save/);
  assert.deepEqual(h.calls.filter(c=>c.name==='saveAppearance').map(c=>c.args[0]), [{interfaceSize:'large'},{interfaceSize:'extra-large'}]);
});

test('live Encode keeps late geometry with its file, ignores header-only size estimates, and clears controls on exit', async () => {
  const remux = { revision: 1, phase: 'idle', operation: 'remux', counts: {}, items: [] };
  const items = ['a','b'].map((id,n)=>({id,name:id+'.mp4',status:'pending',outputName:id+'.mkv',summary:{
    codec:'av1',width:n?3840:1920,height:n?2160:1080,frameRate:59.94,bitDepth:8,sizeBytes:1000000000,
    durationSeconds:60,streamCounts:{audio:2,subtitle:1}}}));
  const calls = [];
  const state = (revision, phase, n=0, bytes=1557) => {
    const encode = { revision, phase, operation:'encode', planId:'test-plan', batchId:'test-batch',
      counts:{},queuedFileIds:['a','b'],settings:{profileId:'h265-cpu',preset:'slow',quality:26},
      preparation:phase==='preparing'?{fileId:items[n].id,total:2,resolved:0}:null,
      progress:phase==='running'?{stage:'encoding',fileId:items[n].id,percent:25,bytes,seconds:15,duration:60}:null,
      items:items.map((row,i)=>({...row,status:phase==='running'&&i===n?'running':phase==='completed'?'success':'pending'})) };
    return {...encode,workspaces:{encode,remux},activeOperations:phase==='completed'?[]:['encode']};
  };
  const h = await harness({
    getSnapshot: async () => state(1,'preparing'),
    getEncodingDetails: req => new Promise(resolve => calls.push({id:req.fileId, resolve}))
  });
  const get = h.byId;
  assert.equal(get('batch-panel').hidden,true);
  assert.equal(get('monitor-source').hidden,true);
  h.update(state(2,'running',0));
  assert.match(get('monitor-source').textContent,/AV1.*1920 × 1080.*59.94 fps.*8-bit.*1 GB/);
  assert.equal(get('estimated-output-size').textContent,'Calculating…');
  h.update(state(3,'running',0,10485760));
  assert.equal(get('estimated-output-size').textContent,'≈41.94 MB');
  h.update(state(4,'running',1));
  assert.match(get('monitor-source').textContent,/3840 × 2160/);
  assert.equal(get('current-file').textContent,'b.mp4');
  assert.deepEqual(calls.map(c=>c.id), ['a','b']);
  const answer = (width,height)=>({operation:{expectedOutput:{geometry:{output:{width,height}}}}});
  calls[1].resolve(answer(2560,1440));await settle();
  assert.match(get('monitor-dimensions').textContent,/2560 × 1440/);
  calls[0].resolve(answer(1280,720));await settle();
  assert.match(get('monitor-dimensions').textContent,/2560 × 1440/);
  h.update(state(5,'completed'));
  assert.equal(get('monitor-dimensions').hidden,true);
  assert.equal(get('monitor-source').hidden,true);
  assert.equal(get('results-panel').hidden,false);
  assert.equal(get('result-files').contains(get('batch-panel')), true);
  const terminal = state(6, 'completed');
  terminal.workspaces.encode.items.forEach(item => {
    item.outputDisposition = { published:true, bytes:200000000 };
  });
  h.update(terminal);
  await get('new-batch').click();
  assert.equal(get('phase-badge').textContent, 'Ready');
  await get('tab-jobs').click();
  assert.equal(get('previous-job-result').hidden, false);
  assert.equal(get('previous-job-result').open, false);
  assert.match(get('previous-job-summary').textContent, /Encode.*2.*View batch result/);
  const previous = get('previous-job-result');
  previous.open = true;
  await previous.emit('toggle');
  assert.match(get('previous-job-summary').textContent, /Encode.*2.*Hide batch result/);
  previous.open = false;
  await previous.emit('toggle');
  assert.match(get('previous-job-summary').textContent, /Encode.*2.*View batch result/);
  assert.equal(get('previous-job-body').contains(get('results-panel')), true);
  assert.equal(get('result-files').contains(get('batch-panel')), true);
  const failed = state(7, 'failed');
  failed.workspaces.encode.items[1].status = 'failed';
  h.update(failed);
  assert.equal(get('previous-job-result').hidden, true);
  assert.equal(get('results-panel').parentElement.id, 'jobs-run-slot');
  assert.equal(get('results-panel').hidden, false);
});

test('unavailable AV1 Archive cannot expose quality shortcuts even with a remembered recipe', async () => {
  const {PROFILES, ARCHIVE_RECIPES} = require('../src/media.cjs');
  const profile={...PROFILES.find(p=>p.id==='av1-nvidia'),available:true};
  const recipe={...ARCHIVE_RECIPES.find(r=>r.profileId===profile.id),available:false,reason:'Device unavailable'};
  const encode = { revision:1,operation:'encode',phase:'idle',counts:{},items:[] };
  const h=await harness({
    getSnapshot:async()=>({...encode,workspaces:{encode,remux:{...encode,operation:'remux'}},activeOperations:[]}),
    getCapabilities:async()=>({profiles:[profile],recipes:[recipe],versions:{}}),
    getPreferences:async()=>({settingsByProfile:{[profile.id]:{preset:'p7',quality:32,recipeId:recipe.id}},profileId:profile.id,notices:[]})
  });
  assert.equal(h.byId('archive-quality').disabled,true);
  assert.equal(h.byId('archive-quick').hidden,true);
  for(const key of ['archive-detail','archive-balanced','archive-small'])assert.equal(h.byId(key).disabled,true);
  assert.equal(h.byId('recipe-unavailable').hidden,false);
  assert.equal(h.byId('prepare-batch').disabled,true);
});

test('Windows Add files keeps checkbox intent by identity when relative names and the destination change', async () => {
  const { api, items, state } = autoEncodeFixture({ includePreviousOutputs: true });
  const added = { ...items[1], id: 'brand-new-id', name: 'other/clip0.mkv', outputName: 'new-destination.mkv' };
  let revision = 1, picks = 0, appendRequest;
  const h = await harness({
    ...api,
    chooseInputFiles: async request => {
      appendRequest = plain(request);
      return { id: 'more', path: 'parent', kind: 'files', count: 3 };
    },
    chooseOutputFolder: async () => ({id:'destination'+(++picks), path:'destination'+picks}),
    prepareBatch: async request => {
      const rows = request.inputFolderId === 'more'
        ? [{...items[0],name:'original/clip0.mkv'},items[1],added] : items.slice(0,2);
      const next = state(++revision,'ready',{items:rows});
      next.workspaces.encode.operationDraft = next.operationDraft = { ...next.operationDraft, id:'d' + revision };
      return next;
    }
  });
  const by = h.byId;
  await by('welcome-folder').click(); await by('choose-output').click();
  const checks = () => by('batch-items').querySelectorAll('[data-testid="encode-file"]');
  assert.equal(checks().length, 2);
  checks()[0].checked = false; await checks()[0].emit('change');
  await by('library-filter-ready').click();
  await by('choose-input').click();
  assert.equal(by('replace-sources').open, true);
  await by('replace-cancel').click();
  assert.equal(h.calls.filter(call=>call.name==='chooseInputFolder').length,1);
  await by('add-input-files').click();
  assert.deepEqual(appendRequest,{operation:'encode',extendPlanId:'plan2'});
  assert.equal(by('error-banner').textContent,'');
  assert.deepEqual(checks().map(box => box.checked), [false,true,true]);
  assert.equal(by('library-filter-ready').getAttribute('aria-pressed'),'true');
  await by('choose-output').click();
  assert.deepEqual(checks().map(box => box.checked),[false,true,true]);
  await by('clear-selection').click();
  await by('choose-output').click();
  assert.deepEqual(checks().map(box => box.checked),[false,false,false]);
  assert.equal(h.calls.some(call=>call.name==='startBatch'),false);
});


test('the regular Windows menus share the offered size list and a remembered ceiling', async () => {
  const sizeMenu = { version: 1, choices: ['source', '2160', '1440', '1080', '720', '480', '360', '144'] };
  const h = await harness({ getPreferences: async () => ({ profileId: 'h265-cpu', settingsByProfile: {}, notices: [],
    sizeMenu, encodeResolution: '480' }) });
  for (const key of ['default-resolution', 'workbench-resolution', 'batch-operation-resolution']) {
    assert.deepEqual(h.byId(key).options.map(item => item.value), sizeMenu.choices);
  }
  assert.equal(h.byId('workbench-resolution').value, '480');
});


test('Windows desktop names a chapter trim remedy and protects unavailable timecode before selection', async () => {
  const { api, items } = autoEncodeFixture();
  const cases = [
    ['CHAPTER_TRIM_AUDIO', /Precision FLAC/, 'Needs attention'],
    ['TIMECODE_UNAVAILABLE', /timecode track.*editing link/, 'Unsupported'],
    ['ENCODE_PRESERVATION_SETTINGS', /H\.264 CPU.*CRF 24.*copied audio/, 'Needs attention'],
  ];
  for (const [i, [reasonCode]] of cases.entries()) {
    Object.assign(items[i], { status: 'unsupported', reasonCode, reason: i === 2 ? 'Full H264 CPU / slower / CRF24' : 'See details.' });
  }
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  for (const [i, [, reason, status]] of cases.entries()) {
    by('studio-search').value = items[i].name;
    await by('studio-search').emit('input');
    assert.match(by('studio-reason').textContent, reason);
    assert.equal(by('studio-status').textContent, status);
    assert.equal(by('start-batch').disabled, true);
  }
  assert.equal(h.calls.some(c => ['setEncodePreservationDecisions','startBatch','reprepareEncodingSettings'].includes(c.name)), false);
});

test('Windows desktop takes Review timecode to the named decision, and returns without a grant', async () => {
  const { api, items } = autoEncodeFixture();
  const track = { streamIndex: 2, label: 'Timed link', reasons: ['Original kept.'] };
  Object.assign(items[0], {
    status: 'unsupported', reason: 'Review the timed track.', reasonCode: 'ENCODE_PRESERVATION_DECISION_REQUIRED',
    encodePreservation: { target: 'matroska', status: 'blocked', notice: 'Only this file.',
      streams: [{ ...track, action: 'blocked' }], omissionDecisionIds: [],
      omissionCandidates: [{ ...track, id: 'one', target: 'matroska' }] },
  });
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  by('studio-search').value = items[0].name;
  await by('studio-search').emit('input');
  assert.equal(by('show-file-details').textContent, 'Review timecode');
  assert.match(by('studio-reason').textContent, /removes the timecode track/);
  await by('show-file-details').click();
  const group = by('focused-file-details-slot').querySelector('[data-testid="remux-preservation"]');
  assert.equal(group.open, true);
  assert.equal(h.document.activeElement === group.querySelector('summary'), true);
  assert.match(group.textContent, /Timed link/);
  await by('close-file-details-header').click();
  assert.equal(h.document.activeElement === by('show-file-details'), true);
  assert.equal(h.calls.some(c => ['setEncodePreservationDecisions','startBatch','reprepareEncodingSettings'].includes(c.name)), false);
});

test('Windows desktop edits one exact cut, keeps checked rows through filtering and blocks a reversed interval', async () => {
  const { api, items, state } = autoEncodeFixture({ includePreviousOutputs: true });
  items[0].rangeLimitUs = 2350000;
  items[0].fitsWithin = ['2160', '1440'];
  items[1].fitsWithin = ['2160'];
  api.updateFileOperations = async () => state(6, 'ready');
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  assert.equal(by('studio-name').textContent, items[0].name);
  assert.equal(by('cut-to').max, '2350000');
  const sizes = by('workbench-resolution').options;
  assert.match(sizes.find(option => option.value === '2160').textContent, /Already fits/);
  assert.doesNotMatch(sizes.find(option => option.value === '1440').textContent, /Already fits/);
  by('studio-search').value = 'clip1';
  await by('studio-search').emit('input');
  assert.equal(by('studio-name').textContent, items[1].name);
  assert.equal(by('selected-count').textContent, '2 selected · 6 found');
  assert.match(by('studio-queue').textContent, /1 hidden/);
  by('studio-search').value = '';
  await by('studio-search').emit('input');
  const name = by('batch-items').children[0].querySelector('summary');
  await name.click();
  assert.equal(Boolean(by('file-details-dialog').open), false);
  by('cut-start').value = '0.400001'; await by('cut-start').emit('input');
  by('cut-end').value = '0.2'; await by('cut-end').emit('input');
  assert.equal(by('cut-apply').disabled, true);
  assert.equal(by('start-batch').disabled, true);
  assert.match(by('cut-error').textContent, /later/);
  assert.equal(by('cut-fields').hidden, false);
  assert.equal(by('cut-expand').hidden, true);
  by('cut-end').value = '2.350001'; await by('cut-end').emit('input');
  assert.equal(by('cut-apply').disabled, true);
  assert.equal(by('cut-end').value, '2.350001');
  await by('cut-discard').click();
  assert.equal(by('cut-expand').hidden, false);
  assert.equal(by('cut-start').value, '');
  assert.equal(by('start-batch').disabled, false);
  await by('cut-from').emit('keydown', { key: 'ArrowRight' });
  assert.equal(by('cut-start').value, '0.1');
  by('cut-end').value = '2.345678'; await by('cut-end').emit('input');
  await by('cut-apply').click();
  const update = h.calls.find(call => call.name === 'updateFileOperations');
  assert.deepEqual(plain(update.args[0].overrides), { range: { startUs: 100000, endUs: 2345678 } });
  assert.deepEqual(plain(update.args[0].fileIds), [items[0].id]);
  assert.equal(h.calls.filter(call => call.name === 'prepareBatch').length, 1);
});

test('Windows monitor keeps the frozen queue, counts only published files and clears the last output on New batch', async () => {
  const { api, state, items } = autoEncodeFixture();
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  const [first, second] = items.slice(0, 2).map(row => ({ ...row, summary: { sizeBytes: 2000, durationSeconds: 36 } }));
  const queuedFileIds = [first.id, second.id];
  const progress = { fileId: first.id, stage: 'encoding', bytes: 1568, duration: 36, seconds: 2 };
  h.update(state(7, 'running', { queuedFileIds, progress, items: [{ ...first, status: 'running' }, { ...second, status: 'pending' }] }));
  assert.equal(by('monitor-count').textContent, 'File 1 of 2');
  assert.equal(by('monitor-saved').textContent, '0 of 2 saved');
  assert.equal(by('next-first').children[1].textContent, second.name);
  assert.equal(by('next-second').hidden, true);
  assert.equal(by('elapsed-meter').parentElement, by('monitor-time'));
  assert.equal(by('batch-panel').hidden, true);
  const published = { ...first, status: 'success', elapsedMs: 3304, outputDisposition: { published: true, bytes: 1000 } };
  h.update(state(8, 'running', { queuedFileIds, progress: { stage: 'publication', fileId: second.id },
    items: [published, { ...second, status: 'validating' }] }));
  assert.equal(by('monitor-saved').textContent, '1 of 2 saved');
  assert.equal(by('monitor-heading').textContent, 'Saving');
  assert.equal(by('next-files').hidden, true);
  assert.equal(by('eta').textContent, '—');
  h.update(state(9, 'completed', { queuedFileIds, counts: { success: 1, failed: 1 }, elapsedSeconds: 5,
    items: [published, { ...second, status: 'failed', elapsedMs: 950, outputDisposition: { published: false, bytes: 1200 } }] }));
  assert.equal(by('results-heading').textContent, 'Some files failed');
  assert.equal(by('result-output-size').textContent, '1 KB');
  assert.match(by('batch-items').textContent, /00:03/);
  assert.match(by('batch-items').textContent, /<1 s/);
  assert.equal(by('studio-result-dock').hidden, false);
  await by('new-batch').click();
  assert.equal(by('studio-result-dock').hidden, true);
  assert.equal(by('studio-output').textContent, '');
  assert.equal(by('batch-panel').hidden, true);
});

test('Remux verification reports checked frames without inventing a job percent, ETA or process count', async () => {
  const { api, items, state } = autoEncodeFixture();
  const h = await harness(api), by = h.byId;
  const encode = state(1, 'idle').workspaces.encode;
  const file = { ...items[0], status: 'validating' };
  const update = (revision, progress, phase = 'running') => {
    const remux = { operation: 'remux', revision, batchId: 'copy', phase, backgroundRemux: true,
      items: [file], queuedFileIds: [file.id], counts: {}, progress: { fileId: file.id, stage: 'evidence-collection',
        verificationStage: 'obs-mp4-paged-presentation', percent: 12, completed: 520, total: 900, ...progress } };
    h.update({ ...remux, workspaces: { encode, remux }, activeOperations: ['remux'] });
  };
  update(3);
  await by('tab-remux').click();
  assert.equal(by('monitor-heading').textContent, 'Checking video timing');
  assert.equal(by('progress-note').textContent, '520 of 900 frames checked');
  assert.equal(by('encode-progress').getAttribute('aria-valuetext'), '520 of 900 frames checked');
  assert.equal(by('eta').textContent, '—');
  assert.doesNotMatch(by('percent').textContent, /%/);
  update(4, { completed: 901 });
  assert.doesNotMatch(by('progress-note').textContent, /frames/);
  update(5, { verificationStage: 'obs-mp4-complete-picture-clock', completed: 2, total: 9 });
  assert.doesNotMatch(by('progress-note').textContent, /frames/);
  update(6, {}, 'cancelling');
  assert.doesNotMatch(by('progress-note').textContent, /frames/);
});

test('A finished queue cannot claim a successful save when verification failed', async () => {
  const { api, state, items } = autoEncodeFixture();
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  h.update(state(6, 'running', { queuedFileIds: [items[0].id], items: [{ ...items[0], status: 'running' }, items[1]] }));
  h.update(state(7, 'completed', { queuedFileIds: [items[0].id], counts: { success: 0, failed: 2 },
    items: [{ ...items[0], status: 'failed', reason: 'Verification failed', outputDisposition: { published: false } },
      { ...items[1], status: 'unsupported' }] }));
  assert.equal(by('results-heading').textContent, 'No files verified and saved');
  assert.equal(by('results-panel').dataset.hadFailures, 'true');
  assert.equal(by('count-failed').textContent, '1');
  assert.equal(by('count-blocked').textContent, '1');
  assert.match(by('current-job-announcement').textContent, /No files verified and saved/);
});

test('Recovery keeps an uncertain name out of Open and takes the user to the exact affected batch', async () => {
  const { api, state, items } = autoEncodeFixture();
  const outcome = { outcome:'publication-uncertain', retained:true, notices:['cleanup'], workFolder:'.ffmpeg-encoder-Ab34fG' };
  const counts = { success:0, failed:1, blocked:0, skipped:0, cancelled:0, unprocessed:0 };
  const stored = { operation:'encode', batchId:'batch', at:1_710_000_000_000, selectedCount:1, counts, phase:'completed',
    rows:[{...outcome, name:'Trip.mp4', outputName:'Trip.mkv', status:'failed', scope:'full', elapsedMs:700}] };
  const h = await harness({...api,
    getBatchResultHistory:async()=>({records:[stored],status:{available:true}}),
    getBatchResult:async request=>{assert.equal(request.batchId,stored.batchId);return {result:stored}},
    openCompletedOutput:async()=>assert.fail('unconfirmed saves are never opened'),
  });
  const by=h.byId, job={ ...items[0], name:'Trip.mp4', outputName:'Trip.mkv' };
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  h.update(state(6,'running',{items:[{...job,status:'running'}],queuedFileIds:[job.id]}));
  h.update(state(7,'completed',{items:[{...job,status:'failed',result:outcome,outputDisposition:{kind:outcome.outcome,published:null}}],
    queuedFileIds:[job.id],counts}));
  assert.equal(by('result-open-output').hidden,true);
  assert.match(by('result-recovery-title').textContent,/Save unconfirmed.*Trip.mkv/);
  assert.match(by('result-recovery-work').textContent,/ffmpeg-encoder-Ab34fG/);
  assert.equal(by('result-recovery-history').hidden,false);
  await by('result-recovery-history').click();
  await settle();
  assert.match(by('saved-batch-files').textContent,/Trip.mp4.*Save unconfirmed.*Check the output folder.*ffmpeg-encoder-Ab34fG.*Trip.mkv/);
  assert.equal(by('saved-batch-files').querySelector('button'),null);
  assert.equal(by('saved-batch-output-notice').textContent,'');
  assert.equal(by('saved-batch-metrics').dataset.sizes,'false');
});

test('Desktop lists the filename first and never uses an approximate duration as a cut boundary', async () => {
  const { api, items } = autoEncodeFixture();
  items[0].name = 'Course\\Section A\\Lesson.mp4';
  items[0].outputName = 'Saved\\Lesson_AV1-Nvidia-GPU.mkv';
  items[1].outputName = 'Another.output.mkv';
  items[0].summary = { durationSeconds: 85 };
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  assert.equal(by('studio-name').textContent, 'Lesson.mp4');
  assert.deepEqual(['studio-output','studio-suffix','studio-extension'].map(id => by(id).textContent),
    ['Lesson','_AV1-Nvidia-GPU','.mkv']);
  assert.equal(by('studio-suffix').title, items[0].outputName);
  assert.equal(by('studio-parent').textContent, 'Course\\Section A');
  const name = by('batch-items').children[0].querySelector('.file-name');
  assert.equal(name.textContent, 'Lesson.mp4');
  assert.equal(name.title, items[0].name);
  assert.equal(name.getAttribute('aria-label'), items[0].name);
  assert.equal(by('cut-duration').textContent, '≈ 01:25');
  assert.equal(by('cut-track').hidden, true);
  assert.equal(by('cut-end').value, '');
  await by('clear-selection').click();
  assert.equal(by('start-batch').textContent, 'Start encoding');
  assert.equal(by('start-batch').disabled, true);
  await by('batch-items').children[1].querySelector('summary').click();
  assert.equal(by('studio-parent').hidden, true);
  assert.deepEqual(['studio-output','studio-suffix','studio-extension'].map(id => by(id).textContent),
    ['Another.output','','.mkv']);
});

test('a cancelled desktop startup offers one retry, restores preferences and never prepares a batch', async () => {
  const { api, state } = autoEncodeFixture();
  let count = 0, send;
  const update = (revision, phase) => send(state(revision, phase, { items: [], planId: null, operationDraft: null,
    batchId: phase === 'idle' ? null : 'initial-check', queuedFileIds: [] }));
  api.getCapabilities = async () => {
    if (++count === 1) {
      update(2, 'checking');
      update(3, 'cancelled');
      throw new Error('Operation cancelled.');
    }
    update(4, 'checking');
    update(5, 'idle');
    return { profiles: [profile], recipes: [], versions: {} };
  };
  const h = await harness(api, { subscribe: callback => { send = callback; return () => {}; } });
  const by = h.byId;
  assert.equal(by('checking-encoders').hidden, false);
  assert.equal(by('setup-panel').hidden, true);
  assert.equal(by('retry-capabilities').disabled, false);
  assert.equal(h.calls.filter(c => c.name === 'getPreferences').length, 0);
  await by('retry-capabilities').click();
  assert.equal(count, 2);
  assert.equal(h.calls.filter(c => c.name === 'getPreferences').length, 1);
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 0);
  assert.equal(by('checking-encoders').hidden, true);
  assert.equal(by('source-welcome').hidden, false);
  assert.equal(by('cancel-batch').parentElement, by('view-jobs').parentElement);
  assert.equal(by('error-banner').hidden, true);
});

test('A missing video duration disables an impossible cut without removing manual fallback on other files', async () => {
  const { api, items } = autoEncodeFixture({ includePreviousOutputs: true });
  Object.assign(items[0], { rangeLimitUs: null, missingVideoEnd: true, summary: { durationSeconds: 85 } });
  items[1].rangeLimitUs = null;
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  assert.equal(by('cut-duration').textContent, '≈ 01:25');
  assert.equal(by('cut-fields').hidden, true);
  assert.equal(by('cut-expand').hidden, true);
  assert.equal(by('cut-start').disabled, true);
  assert.equal(by('cut-track').hidden, true);
  assert.equal(by('cut-unavailable').hidden, false);
  assert.match(by('cut-unavailable').textContent, /exact video duration is unknown/);
  await by('studio-file-options').click();
  const editor = by('file-details-dialog').querySelector('.operation-editor');
  assert.equal(editor.querySelector('[data-testid="file-operation-mode"]').disabled, true);
  assert.match(editor.textContent, /exact video duration is unknown/);
  await by('close-file-details').click();
  await by('batch-items').children[1].querySelector('summary').click();
  assert.equal(by('cut-unavailable').hidden, true);
  assert.equal(by('cut-fields').hidden, false);
  assert.equal(by('cut-start').disabled, false);
  assert.equal(by('cut-track').hidden, true);
  assert.equal(by('selected-count').textContent, '2 selected · 6 found');
});

test('Large background intake mounts decided rows in source order and preserves the focused editor', async () => {
  const { api, items, state } = autoEncodeFixture({ includePreviousOutputs: true });
  const pending = Array.from({ length: 50 }, (_, i) =>
    ({ ...items[0], id: 'pending-' + i, name: 'Lesson ' + i, status: 'pending' }));
  api.prepareBatch = async () => state(3, 'preparing', { items: [pending[0], items[0], ...pending.slice(1)] });
  const h = await harness(api), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  const rows = by('batch-items').children;
  assert.equal(rows.length, 1);
  const first = rows[0];
  h.update(state(4, 'preparing', { items: [items[1], items[0], ...pending.slice(1)] }));
  assert.equal(rows.length, 2);
  assert.equal(rows[1], first);
  h.update(state(5, 'ready', { items: [items[1], items[0]] }));
  assert.equal(rows.length, 2);
  assert.equal(rows[1], first);
  assert.equal(by('selected-count').textContent, '2 selected · 2 found');
});

test('The same-batch H.265 comparison never rewrites a cut or commits after the draft changes', async () => {
  const { api, items, state } = autoEncodeFixture();
  const settings = { profileId: profile.id, preset: 'slow', quality: 25 };
  const editComparison = { settings, improved: [items[0].id], total: 6, matched: 2 };
  Object.assign(items[0], { status: 'unsupported', reasonCode: 'OPERATION_QUALIFICATION_REQUIRED', reason: 'Unknown transform' });
  api.prepareBatch = async () => state(3, 'ready', { editComparison });
  const h = await harness(api, { localizing: true }), by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  assert.equal(by('compare-edit').hidden, false);
  assert.match(by('studio-reason').textContent, /edit is unavailable/);
  assert.equal(by('studio-status').textContent, 'Needs attention');
  await by('compare-edit').click();
  assert.match(by('compare-counts').textContent, /2 of 6/);
  await by('compare-cancel').click();
  assert.equal(by('compare-edits').open, false);
  await by('compare-edit').click();
  h.update(state(4, 'ready', { editComparison }));
  await by('compare-apply').click();
  await settle();
  assert.equal(h.calls.filter(c => ['saveSettings', 'updateFileOperations', 'reprepareEncodingSettings', 'startBatch'].includes(c.name)).length, 0);
  h.update(state(5, 'ready', { items: [{ ...items[0], reasonCode: 'RANGE_ORIGIN_UNKNOWN' }] }));
  assert.equal(by('compare-edit').hidden, true);
  assert.match(by('studio-reason').textContent, /Full video/);
});

test('replay a filtered queue across saving, a late callback, checking, and cancellation without a document', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'ui/desktop.js'), 'utf8'), { window });
  const { progressView, measurements } = window.encoderDesktop.batchModel;
  const a = { id: 'a', name: 'take.mkv', status: 'running' };
  const b = { ...a, id: 'b', status: 'pending' };
  const other = { ...a, id: 'other', status: 'unsupported' };
  const event = { stage: 'encoding', fileId: 'a', bytes: 524288, seconds: 10, duration: 40, percent: 25, etaSeconds: 30 };
  const start = { phase: 'running', items: [other, b, a], queuedFileIds: ['a', 'b'], progress: event };
  const saved = { ...a, status: 'success' };
  const finishing = { ...start, progress: { ...event, stage: 'publication' } };
  const next = { ...finishing, items: [other, { ...b, status: 'running' }, saved] };
  const checking = { ...start, items: [other, { ...b, status: 'validating' }, saved],
    progress: { ...event, fileId: 'b', stage: 'evidence-collection' } };
  const events = [start, finishing, next, checking, { ...checking, phase: 'cancelling' }];
  const before = plain(events);
  const replay = events.map(e => progressView(e));
  assert.deepEqual(replay.map(p => [p.item.id, p.position.index, p.position.total, p.percent, p.moving]), [
    ['a', 1, 2, 25, true], ['a', 1, 2, null, false], ['b', 2, 2, null, true],
    ['b', 2, 2, null, false], ['b', 2, 2, null, false],
  ]);
  assert.deepEqual(plain(replay[2].progress), {});
  assert.equal(measurements(start, 'encode', event, false).estimate, 2097152);
  assert.equal(measurements(start, 'remux', event, false).estimate, null);
  assert.equal(measurements(start, 'encode', event, true).estimate, null);
  assert.equal(progressView(start, true).percent, null);
  assert.deepEqual(plain(events), before);
});

test('finished and reopened size totals use the same verified full files and refuse unsafe sums', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'ui/desktop.js'), 'utf8'), { window });
  const { liveTotals, historyTotals } = window.encoderDesktop.batchModel;
  const file = { status: 'success', outcome: 'saved', originalBytes: 10000000000, outputBytes: 3000000000, scope: 'full' };
  const rows = [file, { ...file, scope: 'trim' }, { ...file, scope: 'unknown' }, { ...file, outcome: 'unknown' },
    { ...file, outputBytes: null }, { ...file, status: 'failed' }, { ...file, outcome: 'saved-with-warning' }];
  const items = rows.map(row => ({ ...row, summary: { sizeBytes: row.originalBytes },
    outputDisposition: { bytes: row.outputBytes, published: row.status === 'success' } }));
  items.push({ ...items[0], outputDisposition: { bytes: file.outputBytes, published: false } });
  const totals = plain(historyTotals(rows));
  assert.deepEqual(totals, { count: 2, original: 20000000000, output: 6000000000, available: true });
  assert.deepEqual(plain(liveTotals(items, item => item.scope === 'full')), totals);
  const overflow = historyTotals([file, { ...file, originalBytes: Number.MAX_SAFE_INTEGER }]);
  assert.equal(overflow.available, false);
  assert.equal(overflow.original, null);
  assert.equal(overflow.output, null);
});

test('a primed audio clock cannot move video progress backwards at the first encoded frame', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'ui/desktop.js'), 'utf8'), { window });
  const { progressView } = window.encoderDesktop.batchModel;
  const row = { id: 'four-k', status: 'running' };
  const base = { operation: 'encode', phase: 'running', items: [row], queuedFileIds: [row.id] };
  // A short 30 fps NVENC job reported advancing AAC while no picture had
  // been encoded yet, followed by one frame at 0.033x during initialization.
  const check = (frame, seconds, etaSeconds, percent, ended = false) => {
    const progress = { fileId: row.id, stage: 'encoding', frame, seconds, etaSeconds, percent, ended, bytes: 1498, speed: 0.033 };
    const state = progressView({ ...base, progress });
    assert.equal(progress.etaSeconds, etaSeconds);
    assert.equal(state.progress.bytes, 1498);
    return [state.percent, state.progress.seconds, state.progress.etaSeconds];
  };
  assert.deepEqual(check(0, 0.405333, 1.49, 25.33), [null, null, null]);
  assert.deepEqual(check(1, 0.033333, 47.47, 2.08), [2.08, 0.033333, null]);
  assert.deepEqual(check(12, 0.4, 4.54, 25), [25, 0.4, null]);
  assert.deepEqual(check(36, 1.2, 0.41, 75), [75, 1.2, 0.41]);
  assert.deepEqual(check(15, 0.5, 0, 99, true), [99, 0.5, 0]);
  const copy = { fileId: row.id, stage: 'remuxing', frame: 0, seconds: 0.41, etaSeconds: 1, percent: 25 };
  assert.equal(progressView({ ...base, operation: 'remux', progress: copy }).progress, copy);
});

test('Windows Settings holds an unsaved default across panels and About, and discards without saving', async () => {
  const { api } = autoEncodeFixture(), h = await harness(api);
  const by = h.byId;
  await by('studio-settings').click();
  await by('settings-defaults').click();
  by('default-resolution').value = '1080';
  await by('default-resolution').emit('change');
  await by('settings-appearance').click();
  assert.equal(by('settings-unsaved').hidden, false);
  assert.equal(by('options-defaults').hidden, true);
  await by('settings-about').click();
  assert.equal(by('about-panel').hidden, false);
  await by('about-back').click();
  assert.equal(by('options-appearance').hidden, false);
  await by('settings-unsaved').click();
  assert.equal(by('options-defaults').hidden, false);
  for (const id of ['app-settings-reset', 'app-settings-reload']) {
    await by(id).click();
    assert.equal(h.document.activeElement, by('reset-cancel'));
    await by('reset-options').emit('cancel');
    assert.equal(by('default-resolution').value, '1080');
  }
  await by('app-settings-discard').click();
  assert.equal(by('default-resolution').value, defaults().defaults.resolution);
  assert.equal(by('settings-unsaved').hidden, true);
  assert.equal(h.calls.filter(c => ['resetAppSettings','saveAppSettings','prepareBatch'].includes(c.name)).length, 0);
  await by('settings-back').click();
  assert.equal(by('workspace-encode').hidden, false);
});

test('Windows Forget explains both lanes, preserves manual selection on cancel and refuses while a peer runs', async () => {
  const { api, state } = autoEncodeFixture();
  const h = await harness({ ...api, forgetPreferences: async () => ({ settingsByProfile: {}, inputFolder: null, outputFolder: null, profileId: profile.id }) });
  const by = h.byId;
  await by('welcome-folder').click();
  await by('prepare-batch').click();
  await by('clear-selection').click();
  const count = by('selected-count').textContent;
  await by('studio-settings').click();
  await by('settings-folders').click();
  assert.equal(by('places-input').textContent, 'inputs');
  await by('forget-preferences').click();
  assert.match(by('reset-warning').textContent, /Encode and Remux/);
  await by('reset-cancel').click();
  await by('settings-back').click();
  assert.equal(by('selected-count').textContent, count);
  await by('studio-settings').click();
  await by('forget-preferences').click();
  h.update({ ...state(8, 'ready'), activeOperations: ['remux'] });
  assert.equal(by('forget-preferences').disabled, true);
  await by('reset-confirm').click();
  assert.equal(h.calls.some(c => c.name === 'forgetPreferences'), false);
  h.update(state(9, 'idle'));
  await by('forget-preferences').click();
  await by('reset-confirm').click();
  assert.equal(h.calls.filter(c => c.name === 'forgetPreferences').length, 1);
  assert.equal(by('places-input').textContent, 'No folder selected');
});

test('Encode defaults to originals, leaves likely and confirmed outputs available and respects Select all for one batch', async () => {
  const { api, items } = autoEncodeFixture();
  items[2] = { ...items[2], status: 'ready', origin: { kind: 'legacy' } };
  const h = await harness({ ...api, rememberEncodeSelection: async () => { throw new Error('Unexpected preference write'); } });
  const by = h.byId;
  await by('welcome-folder').click();
  await by('choose-output').click();
  const picks = () => [...by('batch-items').querySelectorAll('[data-testid="encode-file"]')].filter(el => el.checked).map(el => el.dataset.fileId);
  assert.deepEqual(picks(), [items[0].id]);
  assert.equal(by('include-previous-outputs').checked, false);
  assert.equal(by('selected-count').textContent, '1 selected · 6 found');
  assert.match(by('included-outputs').textContent, /Previous outputs left unchecked \(2\)/i);
  await by('library-filter-generated').click();
  await by('select-ready').click();
  assert.equal(by('selected-count').textContent, '3 selected · 6 found');
  assert.equal(by('include-previous-outputs').checked, false);
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 1);
  assert.equal(h.calls.filter(c => c.name === 'rememberEncodeSelection').length, 0);
  await by('start-batch').click();
  assert.deepEqual(h.calls.find(c => c.name === 'startBatch').args[0],
    { planId: 'plan3', fileIds: items.slice(0,3).map(x => x.id), reencodeFileIds: [items[1].id], possibleOutputFileIds: [items[2].id] });
});

test('Encode selection saved in Files and folders affects the next batch only and leaves Remux alone', async () => {
  let saved = false;
  const { api, items, state } = autoEncodeFixture();
  let preparation = 3;
  const h = await harness({ ...api,
    prepareBatch: async () => state(preparation++, 'ready'),
    rememberEncodeSelection: async request => {
      assert.deepEqual(plain(request), { includePreviousOutputs: true });
      saved = true;
      return { persisted: true, includePreviousOutputs: true };
    },
  });
  const by = h.byId;
  await by('welcome-folder').click();
  await by('choose-output').click();
  const first = () => by('selected-count').textContent;
  assert.equal(first(), '1 selected · 6 found');
  await by('studio-settings').click();
  await by('settings-folders').click();
  const field = by('include-previous-outputs');
  assert.equal(field.disabled, false);
  field.checked = true;
  await field.emit('change'); await settle();
  assert.equal(saved, true);
  assert.equal(field.checked, true);
  await by('settings-back').click();
  assert.equal(first(), '1 selected · 6 found');
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 1);
  assert.equal(h.calls.filter(c => c.name === 'reprepareEncodingSettings').length, 0);
  assert.equal(h.calls.some(c => c.name === 'startBatch' || c.name === 'prepareRemuxBatch'), false);
  await by('choose-input').click();
  assert.equal(by('replace-sources').open, true);
  await by('replace-confirm').click(); await settle();
  assert.equal(h.calls.filter(c => c.name === 'prepareBatch').length, 2);
  assert.equal(first(), '2 selected · 6 found');
  assert.equal(by('include-previous-outputs').checked, true);
});

test('Encode selection leaves an all-previous folder visible and unselected until explicitly included', async () => {
  const { api, items } = autoEncodeFixture();
  items[0] = { ...items[0], origin: {kind: 'legacy'} };
  const h = await harness(api);
  await h.byId('welcome-folder').click(); await h.byId('choose-output').click();
  assert.equal(h.byId('selected-count').textContent, '0 selected · 6 found');
  assert.equal(h.byId('start-batch').disabled, true);
  assert.equal(h.byId('select-ready').disabled, false);
  await h.byId('select-ready').click();
  assert.equal(h.byId('selected-count').textContent, '2 selected · 6 found');
  assert.equal(h.byId('start-batch').disabled, false);
});

test('A failed selection preference save restores the switch and never opts into previous outputs', async () => {
  for (const reply of [async () => ({ persisted: false, includePreviousOutputs: true }),
    async () => { throw new Error('Write failed'); }]) {
    const { api, items } = autoEncodeFixture();
    const h = await harness({ ...api, rememberEncodeSelection: reply });
    const by = h.byId;
    await by('studio-settings').click();
    await by('settings-folders').click();
    const field = by('include-previous-outputs');
    field.checked = true;
    await field.emit('change');
    assert.equal(field.checked, false);
    assert.equal(field.disabled, false);
    assert.match(by('previous-outputs-status').textContent, /Could not save/);
    await by('settings-back').click();
    await by('welcome-folder').click(); await by('choose-output').click();
    assert.equal(by('selected-count').textContent, '1 selected · 6 found');
    await by('start-batch').click();
    assert.deepEqual(h.calls.find(c => c.name === 'startBatch').args[0],
      { planId: 'plan3', fileIds: [items[0].id] });
  }
});

test('Adding files and changing destination use the original rule and manual choices until the batch ends', async () => {
  const { api, state, items } = autoEncodeFixture();
  const added = [
    { ...items[0], id: 'next-original', name: 'new.mkv', outputName: 'new-out.mkv' },
    { ...items[1], id: 'next-previous', name: 'prior.mkv', outputName: 'prior-out.mkv' },
    { ...items[1], id: 'next-likely', name: 'likely.mkv', outputName: 'likely-out.mkv', origin: { kind: 'legacy' } },
  ];
  let rev = 2;
  const h = await harness({ ...api,
    rememberEncodeSelection: async request => ({ persisted: true, ...request }),
    chooseInputFiles: async () => ({ id: 'more', path: 'new batch files', kind: 'files', count: 5 }),
    chooseOutputFolder: async () => ({ id: 'destination' + rev, path: 'folder' + rev }),
    prepareBatch: async request => {
      const rows = request.inputFolderId === 'more' ? [...items.slice(0, 2), ...added] : items.slice(0, 2);
      const next = state(++rev, 'ready', { items: rows });
      next.workspaces.encode.operationDraft = next.operationDraft = { ...next.operationDraft, id: 'selection' + rev };
      return next;
    },
  });
  const by = h.byId;
  const boxes = () => by('batch-items').querySelectorAll('[data-testid="encode-file"]');
  const picks = () => boxes().map(box => box.checked);
  await by('welcome-folder').click(); await by('choose-output').click();
  assert.deepEqual(picks(), [true, false]);
  for (const box of boxes()) { box.checked = !box.checked; await box.emit('change'); }
  assert.deepEqual(picks(), [false, true]);
  await by('studio-settings').click(); await by('settings-folders').click();
  by('include-previous-outputs').checked = true;
  await by('include-previous-outputs').emit('change');
  await by('settings-back').click();
  await by('add-input-files').click();
  assert.deepEqual(picks(), [false, true, true, false, false]);
  await by('choose-output').click();
  assert.deepEqual(picks(), [false, true, true, false, false]);
  await by('clear-selection').click();
  await by('choose-output').click();
  assert.deepEqual(picks(), [false, false, false, false, false]);
  await by('select-ready').click();
  assert.deepEqual(picks(), [true, true, true, true, true]);
});

test('Files and folders allows an idle Encode preference while Remux checks or copies files', async () => {
  for (const phase of ['preparing', 'running']) {
    const { api, state } = autoEncodeFixture();
    const h = await harness({ ...api, rememberEncodeSelection: async request => ({ persisted: true, ...request }) });
    const next = state(2, 'idle');
    next.workspaces.remux = { ...next.workspaces.remux, phase, revision: 2, planId: 'copy-plan' };
    next.activeOperations = ['remux'];
    h.update(next);
    await h.byId('studio-settings').click();
    await h.byId('settings-folders').click();
    const field = h.byId('include-previous-outputs');
    assert.equal(field.disabled, false);
    field.checked = true; await field.emit('change');
    assert.match(h.byId('previous-outputs-status').textContent, /Saved for new/);
    assert.equal(h.calls.filter(call => call.name === 'rememberEncodeSelection').length, 1);
    assert.equal(h.byId('forget-preferences').disabled, true);
    assert.equal(h.calls.some(call => ['prepareBatch', 'prepareRemuxBatch', 'startBatch', 'cancelBatch'].includes(call.name)), false);
  }
});
