'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { MAX_FILES } = require('./operation-draft.cjs');

const refuse = message => Object.assign(new Error(message), { code: 'INVALID_INPUT_SELECTION' });
const samePath = (left, right) => path.relative(left, right) === '';
const isStage = name => /^\.ffmpeg-encoder-[a-z0-9]{6}$/i.test(name);
function assertOutsideStage(file) {
  if (path.resolve(file).split(path.sep).some(isStage)) throw refuse('Choose media outside the application’s temporary work folders.');
}
const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

// Only paths returned by the native picker reach this function. The common
// directory anchors names and identity checks. It is never enumerated for a file grant.
async function selectedInputFiles(paths, retained = []) {
  if (!Array.isArray(paths) || !paths.length || paths.length > MAX_FILES) throw refuse('Choose between one and ' + MAX_FILES + ' files.');
  // Retained names came from the last main-owned intake. They are checked
  // again at admission. Never enumerate the parent of a picker selection.
  const selected = [...retained];
  for (const file of paths) {
    if (typeof file !== 'string' || !path.isAbsolute(file) || /[\x00-\x1f]/.test(file)) throw refuse('Select a local media file.');
    const absolute = path.resolve(file);
    assertOutsideStage(absolute);
    const stat = await fs.lstat(absolute);
    const canonical = await fs.realpath(absolute);
    if (!stat.isFile() || stat.isSymbolicLink() || !samePath(absolute, canonical)) throw refuse('Choose the original file instead of a link.');
    selected.push(canonical);
  }
  let directory = path.dirname(selected[0]);
  for (const file of selected) {
    if (!samePath(path.parse(directory).root, path.parse(file).root)) throw refuse('Choose files from one drive for this batch.');
    while (!inside(directory, file)) directory = path.dirname(directory);
  }
  const files = [...new Set(selected.map(file => path.relative(directory, file)))];
  if (files.length > MAX_FILES) throw refuse('Choose between one and ' + MAX_FILES + ' files.');
  return { path: directory, files };
}

function intakeOptions(request) {
  if (!Object.hasOwn(request || {}, 'includeSubfolders')) return [];
  if (typeof request.includeSubfolders !== 'boolean') throw refuse('Choose whether to include subfolders.');
  return ['includeSubfolders'];
}

async function inputEntries(grant, recursive, signal) {
  assertOutsideStage(grant.path);
  if (grant.files) {
    if (recursive) throw refuse('Subfolder scanning applies to a folder selection.');
    return grant.files.map(name => ({ name, isFile: () => true, isSymbolicLink: () => false }));
  }
  if (!recursive) return fs.readdir(grant.path, { withFileTypes: true });
  const files = [], folders = [''];
  while (folders.length) {
    signal.throwIfAborted();
    const relative = folders.pop(), directory = path.join(grant.path, relative);
    const stat = await fs.lstat(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory() || !samePath(await fs.realpath(directory), directory)) {
      throw refuse('A source folder changed during discovery. Prepare the folder again.');
    }
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const name = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        if (!isStage(entry.name)) folders.push(name);
      } else if (entry.isFile()) files.push({ name, isFile: () => true, isSymbolicLink: () => false });
    }
  }
  return files;
}

module.exports = { assertOutsideStage, inputEntries, intakeOptions, selectedInputFiles };
