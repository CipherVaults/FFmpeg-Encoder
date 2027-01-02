(function (root, createLocale) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = createLocale(require('./locale-catalog.js'));
  } else {
    Object.defineProperty(root, 'encoderLocale', { value: createLocale(root.encoderLocaleCatalog) });
  }
})(globalThis, function (catalog) {
  'use strict';

  const languages = Object.freeze([
    ['en', 'English'], ['ar', 'العربية'], ['es', 'Español'], ['fr', 'Français'],
    ['de', 'Deutsch'], ['pt-BR', 'Português (Brasil)'], ['zh-CN', '简体中文'], ['ja', '日本語']
  ].map(([code, label]) => Object.freeze({code, label, dir: code === 'ar' ? 'rtl' : 'ltr'})));
  const supported = new Set(languages.map(({code}) => code));
  const rawSelector = 'script,style,pre,code,kbd,samp,textarea,[contenteditable],[data-i18n-raw]';
  const attributes = ['aria-label', 'aria-description', 'aria-placeholder', 'title', 'placeholder', 'alt'];
  const rawAttributes = 'script,style,[contenteditable],[data-i18n-raw]';
  const listeners = new Set();
  const bindings = [];
  const commaLocales = new Set(['es', 'fr', 'de', 'pt-BR']);
  let language = 'en';
  let persisted = false;
  let documentRoot;
  let adapter;
  let generation = 0;

  const own = (obj, key) => Object.hasOwn(obj, key);
  const normalizeKey = source => source.trim().replace(/\s+/gu, ' ');

  function t(source, values = {}) {
    const messages = catalog.messages[language];
    const key = String(source ?? '');
    const template = own(messages, key) ? messages[key] : key;
    return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,
      (whole, name) => own(values, name) ? String(values[name] ?? '') : whole);
  }

  function isolate(value) {
    return '\u2068' + String(value ?? '') + '\u2069';
  }

  function normalizeDigits(value) {
    return String(value ?? '').trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/gu,
      digit => String(digit.charCodeAt(0) - (digit < '\u06f0' ? 0x660 : 0x6f0)));
  }

  // For measured values only. Leave filenames, timecodes and the engine's
  // numeric inputs unchanged, including trailing zeroes and exact precision.
  function displayDecimal(value) {
    const raw = String(value);
    return commaLocales.has(language) && /^-?\d+\.\d+$/.test(raw) ? raw.replace('.', ',') : raw;
  }

  function normalizeDecimal(value) {
    let candidate = normalizeDigits(value).replaceAll('\u066b', '.');
    if (commaLocales.has(language)) candidate = candidate.replace(',', '.');
    return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(candidate) ? candidate : null;
  }

  function normalizeTimestamp(value) {
    let candidate = normalizeDigits(value).replaceAll('\u066b', '.');
    if (commaLocales.has(language)) candidate = candidate.replace(',', '.');
    return candidate;
  }

  function snapshot() {
    return { language, dir: language === 'ar' ? 'rtl' : 'ltr', persisted };
  }

  function refresh() {
    if (documentRoot) {
      documentRoot.documentElement.lang = language;
      documentRoot.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    }
    for (const item of bindings) {
      if (!item.attached() || item.read() !== item.last) continue;
      item.last = item.leading + t(item.source) + item.trailing;
      item.write(item.last);
    }
    const next = snapshot();
    for (const notify of listeners) notify(next);
    return next;
  }

  function remember(read, write, attached) {
    const raw = read();
    if (!raw) return;
    const source = normalizeKey(raw);
    if (!own(catalog.messages.en, source)) return;
    bindings.push({
      source, read, write, attached, last: raw,
      leading: raw.match(/^\s*/u)[0], trailing: raw.match(/\s*$/u)[0]
    });
  }

  // Snapshot only during page bootstrap. Renderer-owned and IPC text is
  // translated at its call site, never by observing future DOM mutations.
  function mount(doc) {
    if (documentRoot) return refresh();
    documentRoot = doc;
    const walker = doc.createTreeWalker(doc.documentElement, 4); // SHOW_TEXT
    for (let node; (node = walker.nextNode()); ) {
      const textNode = node;
      if (textNode.parentElement?.closest(rawSelector)) continue;
      remember(() => textNode.nodeValue, text => { textNode.nodeValue = text; }, () => textNode.isConnected);
    }
    for (const element of doc.querySelectorAll(attributes.map(attribute => '[' + attribute + ']').join(','))) {
      if (element.closest(rawAttributes)) continue;
      for (const attribute of attributes) {
        if (!element.hasAttribute(attribute)) continue;
        remember(() => element.getAttribute(attribute), text => element.setAttribute(attribute, text), () => element.isConnected);
      }
    }
    for (const element of doc.querySelectorAll('pre,code,kbd,samp,[data-i18n-raw]')) element.dir = 'ltr';
    return refresh();
  }

  function subscribe(notify) {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }

  function bindSelect(select) {
    if (!select) return () => {};
    select.replaceChildren();
    for (const item of languages) {
      const option = select.ownerDocument.createElement('option');
      option.value = item.code;
      option.textContent = item.label;
      option.lang = item.code;
      option.dir = item.dir;
      select.append(option);
    }
    const update = status => { select.value = status.language; };
    update(snapshot());
    const unsubscribe = subscribe(update);
    const change = () => { void setLanguage(select.value); };
    select.addEventListener('change', change);
    return () => { unsubscribe(); select.removeEventListener('change', change); };
  }

  function persistedValue(reply) {
    return reply?.schema === 1 && supported.has(reply.language) && reply.persistence?.persisted === true;
  }

  async function connect(preferences) {
    adapter = preferences;
    const start = generation;
    try {
      const reply = await adapter.load();
      if (start !== generation) return snapshot();
      if (reply?.schema === 1 && supported.has(reply.language)) {
        language = reply.language;
        persisted = persistedValue(reply);
      }
    } catch {
      if (start !== generation) return snapshot();
      persisted = false;
    }
    return refresh();
  }

  async function setLanguage(code) {
    if (!supported.has(code)) return snapshot();
    const operation = ++generation;
    language = code;
    persisted = false;
    refresh();
    if (typeof adapter?.save !== 'function') return snapshot();
    try {
      const reply = await adapter.save(code);
      if (operation === generation) persisted = reply?.language === code && persistedValue(reply);
    } catch {
      if (operation === generation) persisted = false;
    }
    return operation === generation ? refresh() : snapshot();
  }

  return Object.freeze({ languages, mount, connect, setLanguage, bindSelect, subscribe,
    current: () => language, snapshot, t, has: source => typeof source === 'string' && own(catalog.messages.en, source), isolate, displayDecimal, normalizeDecimal, normalizeTimestamp });
});

