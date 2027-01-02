'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { PROFILES, ARCHIVE_RECIPES, validateSettings } = require('./media.cjs');
const { catalogProfile, resolveCatalogSettings } = require('./encoder-catalog.cjs');
const { VendorPreferences } = require('./vendor-preferences.cjs');

const PREFERENCES_NAMESPACE = 'localpreferences-v1';
const PREFERENCES_FILE = 'preferences.json';
const MODES_FILE = 'encoder-modes.json';
const SELECTION_FILE = 'encode-selection.json';
const MAX_PREFERENCES_BYTES = 256 * 1024;
const MAX_PATH_LENGTH = 32768;
const ENCODE_RESOLUTIONS = new Set(require('./resolution-limits.cjs').RESOLUTIONS);
const object = value => value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const exactKeys = (value, keys) => object(value) && Reflect.ownKeys(value).length === keys.length
  && keys.every(key => Object.hasOwn(value, key));

function defaultPreferences() {
  return {
    inputPath: null, outputPath: null, profileId: 'h265-cpu',
    settingsByProfile: Object.fromEntries(PROFILES.map(profile => [profile.id,
      { preset: profile.defaultPreset, quality: profile.quality.default }])),
  };
}

function validPath(value) {
  // Disk paths are preferences, never IPC authority. Relative/device paths and
  // control characters have no useful remembered-folder meaning.
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_PATH_LENGTH
    && !/[\u0000-\u001f]/.test(value) && path.isAbsolute(value)
    && !/^\\\\[.?]\\/.test(value);
}

function decodePreferences(record) {
  const keys = ['namespace', 'version', 'inputPath', 'outputPath', 'profileId', 'settingsByProfile',
    ...(record?.version === 3 ? ['encodeResolution'] : [])];
  if (!exactKeys(record, keys) || record.namespace !== PREFERENCES_NAMESPACE || ![1, 2, 3].includes(record.version)
      || !object(record.settingsByProfile)
      || Object.keys(record.settingsByProfile).some(key => !PROFILES.some(profile => profile.id === key))) {
    throw new Error('Unrecognized preference schema.');
  }
  const data = defaultPreferences();
  const notices = [];
  if (record.version === 3) {
    if (!ENCODE_RESOLUTIONS.has(record.encodeResolution)) throw new Error('Invalid remembered Encode resolution.');
    data.encodeResolution = record.encodeResolution;
  }
  for (const role of ['input', 'output']) {
    const key = `${role}Path`;
    if (record[key] === null || validPath(record[key])) data[key] = record[key];
    else notices.push(`The remembered ${role} location is invalid. Choose a folder again.`);
  }
  if (catalogProfile(record.profileId)) data.profileId = record.profileId;
  else notices.push('The remembered profile is invalid. H265 · CPU Tested Default is selected.');
  for (const profile of PROFILES) {
    const value = record.settingsByProfile[profile.id];
    try {
      const recipe = record.version >= 2 && value && Object.hasOwn(value, 'recipeId') ? { recipeId: value.recipeId } : {};
      if (!exactKeys(value, ['preset', 'quality', ...Object.keys(recipe)])) throw new Error('Invalid profile settings.');
      const settings = validateSettings({ profileId: profile.id, preset: value.preset, quality: value.quality, ...recipe });
      const { profileId, ...saved } = settings;
      data.settingsByProfile[profile.id] = saved;
    } catch {
      notices.push(`${profile.label}: invalid or missing remembered settings; using Tested Default (${profile.defaultPreset} / ${profile.quality.mode} ${profile.quality.default}).`);
    }
  }
  return { data, notices };
}

// Preserve the v1–v3 active record for rollback. Only a profile that has
// used both modes needs a companion. Nothing here can select a GPU, provide
// arguments or make an untested recipe available.
function decodeModes(record) {
  if (!exactKeys(record, ['namespace', 'version', 'profiles']) || record.version !== 1
      || record.namespace !== 'encoder-modes' || !object(record.profiles)) throw new Error('Unknown mode history.');
  const modes = {};
  for (const [profileId, pair] of Object.entries(record.profiles)) {
    const recipe = ARCHIVE_RECIPES.find(entry => entry.profileId === profileId);
    if (!recipe || !exactKeys(pair, ['standard', 'archive'])
        || !exactKeys(pair.standard, ['preset', 'quality'])
        || !exactKeys(pair.archive, ['preset', 'quality', 'recipeId'])
        || pair.archive.recipeId !== recipe.id) throw new Error('Invalid mode history.');
    for (const mode of ['standard', 'archive']) validateSettings({ profileId, ...pair[mode] });
    modes[profileId] = pair;
  }
  return modes;
}

class Preferences {
  #loaded;
  #pending = Promise.resolve();
  #data = defaultPreferences();
  #notices = [];
  #readOnly = false;
  #vendor;
  #includePreviousOutputs;
  #selectionUnavailable = false;
  #modes = {};
  #modeReadOnly = false;
  #modeDirty = false;

  constructor({ directory }) {
    if (typeof directory !== 'string' || !path.isAbsolute(directory)) throw new TypeError('Preferences require an absolute app-owned directory.');
    this.directory = path.join(directory, PREFERENCES_NAMESPACE);
    this.filename = path.join(this.directory, PREFERENCES_FILE);
    this.modesFile = path.join(this.directory, MODES_FILE);
    this.selectionFile = path.join(this.directory, SELECTION_FILE);
    this.#vendor = new VendorPreferences({ directory });
  }

  snapshot() {
    const vendor = this.#vendor.snapshot(), profile = catalogProfile(this.#data.profileId);
    const selected = profile?.tier === 'untested' ? { [profile.id]: { preset: profile.defaultPreset, quality: profile.quality.default } } : {};
    return structuredClone({ ...this.#data, settingsByProfile: { ...this.#data.settingsByProfile, ...selected, ...vendor.settingsByProfile },
      ...(Object.keys(this.#modes).length ? { modeSettings: this.#modes } : {}),
      ...(this.#includePreviousOutputs === true ? { includePreviousOutputs: true } : {}),
      ...(this.#selectionUnavailable ? { selectionUnavailable: true } : {}),
      notices: [...this.#notices, ...vendor.notices] });
  }

  #notice(message) { if (!this.#notices.includes(message)) this.#notices.push(message); }

  async #ensureDirectory(create = false) {
    let stat;
    try { stat = await fs.lstat(this.directory); }
    catch (error) {
      if (error.code !== 'ENOENT' || !create) throw error;
      await fs.mkdir(this.directory, { recursive: true });
      stat = await fs.lstat(this.directory);
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Preference namespace must be an ordinary app-owned directory.');
  }

  async #read(filename = this.filename) {
    await this.#ensureDirectory();
    const before = await fs.lstat(filename);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size > MAX_PREFERENCES_BYTES) throw new Error('Invalid preference file.');
    const handle = await fs.open(filename, 'r');
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== before.dev || opened.ino !== before.ino
          || opened.size > MAX_PREFERENCES_BYTES) throw new Error('Preference file changed.');
      const buffer = Buffer.alloc(opened.size + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      const after = await handle.stat();
      if (length !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) {
        throw new Error('Preference file changed during reading.');
      }
      return JSON.parse(buffer.subarray(0, length).toString('utf8'));
    } finally { await handle.close(); }
  }

  // Independent of the profile and mode schemas read by earlier builds.
  async #readSelection() {
    let record;
    try { record = await this.#read(this.selectionFile); }
    catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
    if (!exactKeys(record, ['namespace', 'version', 'includePreviousOutputs'])
        || record.namespace !== 'encode-selection' || record.version !== 1
        || typeof record.includePreviousOutputs !== 'boolean') throw new Error('Invalid Encode selection preference.');
    return record.includePreviousOutputs;
  }

  async #checkSelection() {
    try {
      if (await this.#readSelection() === this.#includePreviousOutputs) return;
    } catch { /* Preserve an unreadable companion. */ }
    this.#selectionUnavailable = true;
    throw new Error('The Encode selection preference changed outside this session.');
  }

  #preserveModes() {
    this.#modeReadOnly = true;
    this.#notice('Saved encoder modes could not be read. The file is preserved. Alternate settings apply to this session only.');
  }

  async #loadModes() {
    try {
      this.#modes = decodeModes(await this.#read(this.modesFile));
      // An interrupted two-file write, or a later edit in Beta 2, can
      // leave the companion behind. The active selection always wins.
      for (const [id, pair] of Object.entries(this.#modes)) {
        const current = this.#data.settingsByProfile[id];
        pair[current.recipeId ? 'archive' : 'standard'] = current;
      }
    } catch (error) { if (error.code !== 'ENOENT') this.#preserveModes(); }
  }

  load() {
    // One load per process. Re-reading preferences must not replace live manual
    // settings or create a second set of folder authority tokens.
    this.#loaded ||= (async () => {
      await this.#vendor.load();
      try { this.#includePreviousOutputs = await this.#readSelection(); }
      catch { this.#selectionUnavailable = true; }
      try {
        const decoded = decodePreferences(await this.#read());
        this.#data = decoded.data;
        this.#notices = decoded.notices;
        await this.#loadModes();
      } catch (error) {
        if (error.code !== 'ENOENT') {
          this.#readOnly = true;
          this.#notice('Remembered preferences could not be read or use an unknown schema. They are preserved; changes apply this session only until Forget remembered locations/settings is used.');
        }
      }
      return this.snapshot();
    })();
    return this.#loaded.then(() => this.snapshot());
  }

  async #write() {
    if (this.#readOnly) return false;
    // Older readers preserve a schema they cannot represent. Read ordinary v1
    // and recipe v2 records, and write v3 only with an explicit resolution.
    const recipeSaved = Object.values(this.#data.settingsByProfile).some(settings => settings.recipeId);
    const version = this.#data.encodeResolution !== undefined ? 3 : recipeSaved ? 2 : 1;
    const record = { namespace: PREFERENCES_NAMESPACE, version, ...this.#data };
    const serialized = JSON.stringify(record);
    if (Buffer.byteLength(serialized) > MAX_PREFERENCES_BYTES) throw new Error('Preferences exceed the bounded storage limit.');
    await this.#ensureDirectory(true);
    // Never overwrite a replacement with an unknown version even if another
    // application changed it after our initial load.
    try { decodePreferences(await this.#read()); }
    catch (error) {
      if (error.code !== 'ENOENT') {
        this.#readOnly = true;
        this.#notice('Stored preferences changed or became unreadable. They are preserved; changes apply this session only until Forget remembered locations/settings is used.');
        return false;
      }
    }
    if (this.#modeDirty && !this.#modeReadOnly) {
      try {
        try { decodeModes(await this.#read(this.modesFile)); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        const modes = { namespace: 'encoder-modes', version: 1, profiles: this.#modes };
        decodeModes(modes);
        // Write the second choice first. The old active file remains
        // authoritative if the process closes between these two replaces.
        await this.#replace(this.modesFile, JSON.stringify(modes));
        this.#modeDirty = false;
      } catch { this.#preserveModes(); }
    }
    await this.#replace(this.filename, serialized);
    return !this.#modeDirty;
  }

  async #replace(filename, serialized) {
    const temporary = path.join(this.directory, `${randomUUID()}.tmp`);
    let handle;
    let created = false;
    try {
      handle = await fs.open(temporary, 'wx');
      created = true;
      await handle.writeFile(serialized, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await this.#ensureDirectory();
      if (filename === this.selectionFile) await this.#checkSelection();
      await fs.rename(temporary, filename);
      created = false;
    } finally {
      await handle?.close().catch(() => {});
      if (created) await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }

  #change(mutate) {
    const pending = this.#pending.then(async () => {
      await this.load();
      const vendorPersisted = await mutate(this.#data);
      let persisted = false;
      try { persisted = await this.#write() && vendorPersisted !== false; }
      catch { this.#notice('Preferences could not be saved. The current choices remain usable for this session.'); }
      return { ...this.snapshot(), persisted };
    });
    this.#pending = pending.then(() => undefined, () => undefined);
    return pending;
  }

  rememberFolder(role, canonicalPath) {
    if (!['input', 'output'].includes(role) || !validPath(canonicalPath)) throw new TypeError('A validated folder role and absolute path are required.');
    return this.#change(data => { data[`${role}Path`] = canonicalPath; });
  }

  saveSettings(request) {
    const resolved = resolveCatalogSettings(request);
    const settings = resolved.settings || resolved;
    if (resolved.twinSettings) return this.#change(async data => {
      const saved = await this.#vendor.saveSettings(settings);
      data.profileId = settings.profileId;
      return saved.persisted;
    });
    return this.#change(data => {
      data.profileId = settings.profileId;
      const { profileId, ...saved } = settings;
      const previous = data.settingsByProfile[profileId];
      if (previous?.recipeId || saved.recipeId || this.#modes[profileId]) {
        const profile = catalogProfile(profileId);
        const standard = previous.recipeId ? { preset: profile.defaultPreset, quality: profile.quality.default } : previous;
        const pair = this.#modes[profileId] ||= { standard, archive: previous.recipeId ? previous : saved };
        pair[saved.recipeId ? 'archive' : 'standard'] = saved;
        this.#modeDirty = true;
      }
      data.settingsByProfile[settings.profileId] = saved;
    });
  }

  rememberEncodeSelection(includePreviousOutputs) {
    if (typeof includePreviousOutputs !== 'boolean') {
      throw Object.assign(new Error('Expected a boolean Encode selection choice.'), { code: 'INVALID_SETTINGS' });
    }
    const pending = this.#pending.then(async () => {
      await this.load();
      if (this.#selectionUnavailable) return { ...this.snapshot(), persisted: false };
      try {
        await this.#ensureDirectory(true);
        await this.#replace(this.selectionFile, JSON.stringify({
          namespace: 'encode-selection', version: 1, includePreviousOutputs,
        }));
        if (await this.#readSelection() !== includePreviousOutputs) throw new Error('Selection was not saved.');
        this.#includePreviousOutputs = includePreviousOutputs;
        return { ...this.snapshot(), persisted: true };
      } catch { return { ...this.snapshot(), persisted: false }; }
    });
    this.#pending = pending.then(() => undefined, () => undefined);
    return pending;
  }

  rememberEncodeResolution(resolution) {
    if (resolution !== null && !ENCODE_RESOLUTIONS.has(resolution)) {
      throw Object.assign(new Error('Choose a supported Encode resolution or use App Settings.'), { code: 'INVALID_SETTINGS' });
    }
    return this.#change(data => {
      if (resolution === null) delete data.encodeResolution;
      else data.encodeResolution = resolution;
    });
  }

  resetProfile(profileId) {
    const profile = catalogProfile(profileId);
    if (!profile) throw Object.assign(new Error('Choose a supported encoding profile.'), { code: 'INVALID_SETTINGS' });
    return this.saveSettings({ profileId, preset: profile.defaultPreset, quality: profile.quality.default });
  }

  forget() {
    const pending = this.#pending.then(async () => {
      await this.load();
      // Only these exact preferences files are forgotten. No paths from their
      // contents, cache entries, provenance records or media are ever deleted.
      if (!this.#selectionUnavailable) {
        try { await this.#checkSelection(); }
        catch { /* Leave unrelated or unrecognized data alone. */ }
      }
      const owned = [this.modesFile, this.filename];
      if (!this.#selectionUnavailable && this.#includePreviousOutputs !== undefined) owned.push(this.selectionFile);
      for (const filename of owned) {
        try {
          await this.#ensureDirectory();
          const stat = await fs.lstat(filename);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('Preference file must be an ordinary file.');
          await fs.unlink(filename);
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      this.#includePreviousOutputs = undefined;
      this.#modes = {};
      this.#modeDirty = this.#modeReadOnly = false;
      this.#data = defaultPreferences();
      this.#notices = [];
      this.#readOnly = false;
      await this.#vendor.forget();
      return this.snapshot();
    });
    this.#pending = pending.then(() => undefined, () => undefined);
    return pending;
  }
}

module.exports = { Preferences, defaultPreferences, decodePreferences, PREFERENCES_NAMESPACE, PREFERENCES_FILE, MAX_PREFERENCES_BYTES };
