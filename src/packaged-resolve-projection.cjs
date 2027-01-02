'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const SHA256 = /^[a-f0-9]{64}$/;
const MEMBER = /^(?:src\/[a-z0-9-]+\.cjs|ui\/(?:renderer\.js|index\.html|styles\.css|desktop\.js|desktop\.css)|main\.js|preload\.js|package\.json)(?![\s\S])/;
const LOCALE_FILES = ['ui/locale.js', 'ui/locale-catalog.js'];
const READER = 'src/packaged-resolve-projection.cjs';
const ELECTRON_VERSION = '44.7.0';
const MAX_ENTRY = 2 * 1024 ** 2;
const PROOF_FIELDS = ['electronVersion', 'packagedEvidenceSha256', 'packagedManifestSha256', 'packagedReaderSha256', 'policyIdentity',
  'projectionSha256', 'runtimeIdentity', 'schema', 'sourcePinsSha256'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function projectResolveMembers(sourcePins, readMember) {
  assert(sourcePins && Object.getPrototypeOf(sourcePins) === Object.prototype);
  const names = Object.keys(sourcePins).sort();
  assert(names.length >= 16 && names.length <= 128 && ['package.json', ...LOCALE_FILES].every(name => names.includes(name))
    && !names.includes(READER), 'Expected the exact scoped source pin set.');
  const sourceRows = [];
  const actualRows = [];
  let packagedManifestSha256;
  for (const name of names) {
    const expected = sourcePins[name];
    assert((MEMBER.test(name) || LOCALE_FILES.includes(name)) && SHA256.test(expected), 'Unexpected packaged preservation member.');
    const bytes = readMember(name);
    assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= MAX_ENTRY, 'Packaged member is not a bounded file.');
    const actual = digest(bytes);
    if (name === 'package.json') {
      packagedManifestSha256 = actual;
    } else {
      assert.equal(actual, expected, 'A packaged producer differs from its reviewed raw source: ' + name);
    }
    sourceRows.push([name, expected]);
    actualRows.push([name, bytes.length, actual]);
  }
  const reader = readMember(READER);
  assert(Buffer.isBuffer(reader) && reader.length > 0 && reader.length <= MAX_ENTRY, 'Packaged projection reader is missing or invalid.');
  const packagedReaderSha256 = digest(reader);
  actualRows.push([READER, reader.length, packagedReaderSha256]);
  return { sourcePinsSha256: digest(JSON.stringify(sourceRows)), packagedManifestSha256, packagedReaderSha256,
    projectionSha256: digest(JSON.stringify(actualRows)) };
}

function verifyPackagedResolve({ sourcePins, approval, readMember, policyIdentity, runtimeIdentity, electronVersion }) {
  try {
    assert(approval && Object.getPrototypeOf(approval) === Object.prototype);
    assert.deepEqual(Object.keys(approval).sort(), PROOF_FIELDS);
    assert(approval.schema === 1 && approval.policyIdentity === policyIdentity && approval.runtimeIdentity === runtimeIdentity);
    assert(approval.electronVersion === ELECTRON_VERSION && electronVersion === ELECTRON_VERSION);
    assert(SHA256.test(approval.packagedEvidenceSha256), 'Independent packaged proof digest is required.');
    const actual = projectResolveMembers(sourcePins, readMember);
    for (const [key, value] of Object.entries(actual)) assert.equal(approval[key], value);
    return true;
  } catch { return false; }
}

function readPackagedResolve(options, app, originalFs, virtualFs = fs) {
  if (!options.approval) return false;
  try {
    originalFs ||= require('original-fs');
    const resources = options.resourcesPath;
    assert(typeof resources === 'string' && path.isAbsolute(resources) && path.resolve(resources) === resources);
    const archive = path.join(resources, 'app.asar');
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    assert(app.isPackaged === true && same(app.getAppPath(), archive));
    const root = path.parse(resources).root;
    let directory = root;
    for (const name of resources.slice(root.length).split(path.sep)) {
      directory = path.join(directory, name);
      const stat = originalFs.lstatSync(directory);
      assert(stat.isDirectory() && !stat.isSymbolicLink() && same(originalFs.realpathSync(directory), directory));
    }
    for (const unexpected of [path.join(resources, 'app'), archive + '.unpacked']) {
      assert.throws(() => originalFs.lstatSync(unexpected), { code: 'ENOENT' });
    }
    const before = originalFs.lstatSync(archive, { bigint: true });
    assert(before.isFile() && !before.isSymbolicLink() && before.nlink === 1n && before.size > 0n && before.size <= 32n * 1024n ** 2n);
    assert(same(originalFs.realpathSync(archive), archive));
    const readMember = name => {
      const slash = name.indexOf('/');
      if (slash !== -1) {
        const parent = virtualFs.lstatSync(path.join(archive, name.slice(0, slash)));
        assert(parent.isDirectory() && !parent.isSymbolicLink(), 'A packaged producer directory is redirected.');
      }
      const file = path.join(archive, ...name.split('/'));
      const fact = virtualFs.lstatSync(file);
      assert(fact.isFile() && !fact.isSymbolicLink() && fact.size > 0 && fact.size <= MAX_ENTRY);
      return virtualFs.readFileSync(file);
    };
    if (!verifyPackagedResolve({ ...options, readMember })) return false;
    const after = originalFs.lstatSync(archive, { bigint: true });
    return ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs', 'nlink'].every(key => before[key] === after[key])
      && same(originalFs.realpathSync(archive), archive);
  } catch { return false; }
}

module.exports = { ELECTRON_VERSION, projectResolveMembers, verifyPackagedResolve, readPackagedResolve };
