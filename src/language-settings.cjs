'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const LANGUAGE_NAMESPACE = 'language-v1';
const LANGUAGE_FILE = 'settings.json';
const SUPPORTED_LANGUAGES = Object.freeze(['en', 'ar', 'es', 'fr', 'de', 'pt-BR', 'zh-CN', 'ja']);
const MAX_BYTES = 512;
const MAX_ACCEPTED_WRITES = 8;
const pendingByFile = new Map();
const identity = ['dev', 'ino', 'birthtimeNs'];
const stamp = [...identity, 'size', 'mtimeNs', 'ctimeNs', 'nlink'];
const same = (a, b, fields) => a && b && fields.every(field => a[field] === b[field]);
const sameFile = (a, b) => same(a, b, stamp);
const reliable = stat => stat.dev !== 0n && stat.ino !== 0n;
const ioError = (code, message) => Object.assign(new Error(message), {code});

function exactRecord(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(descriptors).length === fields.length && fields.every(key => {
    const descriptor = descriptors[key];
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
}

function validateLanguageRequest(request) {
  if (!exactRecord(request, ['language']) || !SUPPORTED_LANGUAGES.includes(request.language)) {
    throw ioError('INVALID_LANGUAGE', 'Choose a supported application language.');
  }
  return request.language;
}

class LanguageSettings {
  #load;
  #boundDirectories = new Map();
  #baseline;
  #language = 'en';
  #readOnly = false;
  #closed = false;
  #accepted = new Set();
  #persistence = {state: 'default', persisted: false};
  #notices = [];

  constructor({directory}) {
    if (typeof directory !== 'string' || !path.isAbsolute(directory)
      || /[\u0000-\u001f]/.test(directory) || /^\\\\[.?]\\/.test(directory)) {
      throw new TypeError('LanguageSettings requires an absolute app-owned directory.');
    }
    Object.defineProperties(this, {
      rootDirectory: {value: path.resolve(directory), enumerable: true},
      directory: {value: path.join(path.resolve(directory), LANGUAGE_NAMESPACE), enumerable: true},
      filename: {value: path.join(path.resolve(directory), LANGUAGE_NAMESPACE, LANGUAGE_FILE), enumerable: true}
    });
  }

  snapshot() {
    return structuredClone({schema: 1, language: this.#language,
      persistence: this.#persistence, notices: this.#notices});
  }

  async #ensureDirectory(create = false) {
    for (const directory of [this.rootDirectory, this.directory]) {
      const prior = this.#boundDirectories.get(directory);
      let observed;
      try {
        observed = await fs.lstat(directory, {bigint: true});
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (prior) throw ioError('LANGUAGE_CHANGED', 'The language settings directory changed.');
        if (!create) return false;
        await fs.mkdir(directory, {recursive: directory === this.rootDirectory});
        observed = await fs.lstat(directory, {bigint: true});
      }
      if (!observed.isDirectory() || observed.isSymbolicLink() || !reliable(observed)
        || prior && !same(prior.stat, observed, identity)) {
        throw ioError('LANGUAGE_UNSAFE_PATH', 'Language settings require ordinary app-owned directories.');
      }
      const canonical = await fs.realpath(directory);
      if (prior && prior.canonical !== canonical) {
        throw ioError('LANGUAGE_CHANGED', 'The language settings directory changed.');
      }
      this.#boundDirectories.set(directory, {stat: observed, canonical});
    }
    return true;
  }

  async #observe() {
    if (!await this.#ensureDirectory()) return null;
    let observed;
    try {
      observed = await fs.lstat(this.filename, {bigint: true});
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    if (!observed.isFile() || observed.isSymbolicLink() || !reliable(observed)
      || observed.nlink !== 1n || observed.size > BigInt(MAX_BYTES)) {
      throw ioError('LANGUAGE_UNSAFE_FILE', 'The stored language preference could not be read safely.');
    }
    const handle = await fs.open(this.filename, 'r');
    try {
      const opened = await handle.stat({bigint: true});
      if (!sameFile(observed, opened)) throw ioError('LANGUAGE_CHANGED', 'The stored language preference changed.');
      const bytes = Buffer.alloc(Number(observed.size) + 1);
      let length = 0;
      while (length < bytes.length) {
        const {bytesRead} = await handle.read(bytes, length, bytes.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      const after = await handle.stat({bigint: true});
      const named = await fs.lstat(this.filename, {bigint: true});
      await this.#ensureDirectory();
      if (length !== Number(opened.size) || !sameFile(opened, after) || !sameFile(after, named)) {
        throw ioError('LANGUAGE_CHANGED', 'The stored language preference changed.');
      }
      return {stat: after, text: bytes.subarray(0, length).toString('utf8')};
    } finally {
      await handle.close();
    }
  }

  #unavailable() {
    this.#persistence = {state: 'unavailable', persisted: false};
    this.#notices = ['A saved language preference could not be confirmed.'];
  }

  load() {
    this.#load ||= (async () => {
      try {
        this.#baseline = await this.#observe();
        if (!this.#baseline) return;
        const data = JSON.parse(this.#baseline.text);
        if (!exactRecord(data, ['namespace', 'schema', 'language']) || data.namespace !== LANGUAGE_NAMESPACE
          || data.schema !== 1 || !SUPPORTED_LANGUAGES.includes(data.language)) {
          throw ioError('LANGUAGE_SCHEMA', 'The stored language preference has an unknown format.');
        }
        this.#language = data.language;
        this.#persistence = {state: 'saved', persisted: true};
      } catch {
        this.#readOnly = true;
        this.#unavailable();
      }
    })();
    return this.#load.then(() => this.snapshot());
  }

  async #verifyBaseline() {
    const current = await this.#observe();
    const prior = this.#baseline;
    if (Boolean(current) !== Boolean(prior) || prior && (!sameFile(prior.stat, current.stat) || prior.text !== current.text)) {
      throw ioError('LANGUAGE_CHANGED', 'The stored language preference changed.');
    }
  }

  async #save(language) {
    await this.#ensureDirectory(true);
    await this.#verifyBaseline();
    const temporary = path.join(this.directory, randomUUID() + '.tmp');
    const text = JSON.stringify({namespace: LANGUAGE_NAMESPACE, schema: 1, language});
    let handle, written;
    try {
      handle = await fs.open(temporary, 'wx');
      written = await handle.stat({bigint: true});
      await handle.writeFile(text, 'utf8');
      await handle.sync();
      written = await handle.stat({bigint: true});
      await handle.close();
      handle = undefined;
      await this.#verifyBaseline();
      if (!sameFile(written, await fs.lstat(temporary, {bigint: true}))) {
        throw ioError('LANGUAGE_CHANGED', 'The temporary language preference changed.');
      }
      if (this.#baseline) {
        await fs.rename(temporary, this.filename);
      } else {
        await fs.link(temporary, this.filename); // The first save cannot replace a new foreign file.
        const named = await fs.lstat(temporary, {bigint: true});
        const linked = await fs.lstat(this.filename, {bigint: true});
        if (named.nlink !== 2n || !same(written, named, identity) || !sameFile(named, linked)) {
          throw ioError('LANGUAGE_WRITE_UNCERTAIN', 'The first language preference link could not be confirmed.');
        }
        await fs.unlink(temporary);
      }
      const confirmed = await this.#observe();
      if (!confirmed || !same(written, confirmed.stat, identity) || confirmed.text !== text) {
        throw ioError('LANGUAGE_WRITE_UNCERTAIN', 'The committed language preference could not be confirmed.');
      }
      this.#baseline = confirmed;
    } finally {
      await handle?.close().catch(() => {});
      if (written) {
        try {
          await this.#ensureDirectory();
          const named = await fs.lstat(temporary, {bigint: true});
          if (named.isFile() && named.nlink === 1n && same(named, written, identity)) await fs.unlink(temporary);
        } catch { /* An unknown or replaced file never authorizes deletion. */ }
      }
    }
  }

  set(request) {
    if (this.#closed) throw ioError('LANGUAGE_CLOSED', 'Language changes close while the application exits.');
    if (this.#accepted.size >= MAX_ACCEPTED_WRITES) {
      throw ioError('LANGUAGE_BUSY', 'Wait for the application language to finish saving.');
    }
    const language = validateLanguageRequest(request);
    const idle = pendingByFile.get(this.filename) ?? Promise.resolve();
    const operation = idle.then(async () => {
      await this.load();
      this.#language = language;
      if (this.#readOnly) return this.snapshot();
      try {
        await this.#save(language);
        this.#persistence = {state: 'saved', persisted: true};
        this.#notices = [];
      } catch {
        this.#readOnly = true;
        this.#unavailable();
      }
      return this.snapshot();
    });
    const settled = operation.then(() => undefined, () => undefined);
    pendingByFile.set(this.filename, settled);
    void settled.then(() => { if (pendingByFile.get(this.filename) === settled) pendingByFile.delete(this.filename); });
    const accepted = operation.finally(() => this.#accepted.delete(accepted));
    this.#accepted.add(accepted);
    return accepted;
  }

  closeAdmission() { this.#closed = true; }

  async flush() {
    while (this.#accepted.size) await Promise.allSettled([...this.#accepted]);
    return this.snapshot();
  }
}

module.exports = {LanguageSettings, validateLanguageRequest, SUPPORTED_LANGUAGES, LANGUAGE_NAMESPACE, LANGUAGE_FILE};

