'use strict';

// Existing portable build report -> independently inspect the exact ASAR and
// package.json transformation. Never writes a production approval.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');
const { readBoundedJson, verifyPinnedFile } = require('../src/candidate-runtime.cjs');
const { verifySourceCatalogSeals } = require('../src/source-catalog-seals.cjs');
const { projectResolveMembers, ELECTRON_VERSION } = require('../src/packaged-resolve-projection.cjs');
const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
const { appFiles, appDirectories, readAsarSource } = require('./build-portable.cjs');

function getResolvePins(catalog) {
  const match = /^const RESOLVE_PRODUCERS = Object\.freeze\((\{[\s\S]*?\n\})\);$/m.exec(catalog);
  assert(match, 'Exact Resolve pin block is required.');
  return JSON.parse(match[1]);
}

function getResolvePolicyIdentity(catalog) {
  if (catalog.includes('const RESOLVE_BETA3_MAINTENANCE')) {
    const current = /^const RESOLVE_BETA3_MAINTENANCE = '([a-f0-9]{64})';\r?$/m.exec(catalog);
    assert(current, 'Current Beta 3 Resolve maintenance ID is required.');
    assert.match(catalog, /^const RESOLVE_ENCODE_PRESERVATION_POLICY_ID = 'regular-windows-9\.1-resolve-color-v3:beta3-sha256:'\r?\n  \+ RESOLVE_BETA3_MAINTENANCE;\r?$/m);
    return 'regular-windows-9.1-resolve-color-v3:beta3-sha256:' + current[1];
  }
  // Read-only audits of the original, separately scoped workbench.
  const maintenance = /^const RESOLVE_ASSEMBLED_MAINTENANCE = '([a-f0-9]{64})';\r?$/m.exec(catalog);
  assert(maintenance, 'Current assembled Resolve maintenance ID is required.');
  assert.match(catalog, /^const RESOLVE_ENCODE_PRESERVATION_POLICY_ID = 'regular-windows-9\.1-resolve-color-v2:workbench-sha256:'\r?\n  \+ RESOLVE_ASSEMBLED_MAINTENANCE;\r?$/m);
  return 'regular-windows-9.1-resolve-color-v2:workbench-sha256:' + maintenance[1];
}

function expectedPackagedManifest(raw, sanitize) {
  const source = JSON.parse(raw.toString('utf8'));
  assert(source.main === 'main.js' && source.type === 'commonjs' && ['0.7.0-alpha.1', '0.7.0-beta.2', '0.7.0-beta.3'].includes(source.version));
  const sanitized = sanitize(structuredClone(source));
  // The current official inputs have only scripts and devDependencies removed.
  const expected = structuredClone(source);
  delete expected.scripts;
  delete expected.devDependencies;
  assert.deepEqual(sanitized, expected, 'Review changes to the real Packager transform separately.');
  return Buffer.from(JSON.stringify(sanitized, null, 2) + '\n');
}

async function inspect({ sourceRoot, reportFile, reportSha256 }) {
  assert([sourceRoot, reportFile].every(path.isAbsolute) && /^[a-f0-9]{64}$/.test(reportSha256));
  const built = await readBoundedJson(reportFile, 256 * 1024, reportSha256);
  assert(path.basename(reportFile) === 'build-report.json');
  assert.equal(built.status, 'build-verified-runtime-acceptance-pending');
  assert(['0.7.0-alpha.1', '0.7.0-beta.2', '0.7.0-beta.3'].includes(built.version));
  assert.equal(built.runtimeSelection.enginePair, REGULAR_WINDOWS_PAIR);
  assert.equal(built.tools.electron, ELECTRON_VERSION);
  assert.equal(built.tools['@electron/packager'], '20.3.0');
  assert(/^[a-f0-9]{40}$/.test(built.git?.commit));
  const directory = path.join(path.dirname(reportFile), 'package', 'FFmpeg Encoder-win32-x64');
  assert.equal(built.packageDir, directory);
  const archive = path.join(directory, 'resources', 'app.asar');
  const archiveBefore = await verifyPinnedFile(archive, built.asar);
  const catalog = await fs.readFile(path.join(sourceRoot, 'src', 'encode-preservation-catalog.cjs'), 'utf8');
  const pins = getResolvePins(catalog);
  const policyIdentity = getResolvePolicyIdentity(catalog);
  assert(verifySourceCatalogSeals(pins, sourceRoot), 'Existing loose-source qualification must already pass for the exact source.');
  const packagePath = path.join(sourceRoot, 'package.json');
  const raw = await fs.readFile(packagePath);
  assert.equal(createHash('sha256').update(raw).digest('hex'), pins['package.json']);

  const sourceRequire = createRequire(packagePath);
  const packagerPath = sourceRequire.resolve('@electron/packager');
  const version = JSON.parse(await fs.readFile(path.join(path.dirname(packagerPath), '..', 'package.json'), 'utf8')).version;
  assert.equal(version, '20.3.0');
  const packager = await import(pathToFileURL(packagerPath).href);
  const asarPath = createRequire(packagerPath).resolve('@electron/asar');
  const asar = await import(pathToFileURL(asarPath).href);
  const sourcePackage = JSON.parse(raw);
  assert.equal(built.version, sourcePackage.version, 'Build report version must match the source manifest.');
  const files = appFiles(sourceRoot, sourcePackage);
  const members = [...appDirectories(sourcePackage), ...files].sort();
  assert.deepEqual(asar.listPackage(archive).map(item => item.replaceAll('\\', '/').replace(/^\//, '')).sort(), members);
  assert.equal(new Set(members.map(member => member.toLowerCase())).size, members.length);
  const read = name => readAsarSource(asar, archive, name);
  const recorded = built.asar.files;
  assert(Array.isArray(recorded) && recorded.length === files.length);
  assert.deepEqual(recorded.map(file => file.path).sort(), files);
  for (const file of recorded) {
    const archiveBytes = read(file.path);
    assert.equal(archiveBytes.length, file.sizeBytes);
    assert.equal(createHash('sha256').update(archiveBytes).digest('hex'), file.sha256);
    const expected = file.path === 'package.json' ? expectedPackagedManifest(raw, packager.defaultSanitizePackageJson)
      : await fs.readFile(path.join(sourceRoot, file.path));
    assert.deepEqual(archiveBytes, expected, 'Independent ASAR content mismatch: ' + file.path);
  }
  const projection = projectResolveMembers(pins, read);
  assert.deepEqual(await verifyPinnedFile(archive, built.asar), archiveBefore);
  const launcher = await verifyPinnedFile(path.join(directory, 'FFmpeg Encoder.exe'), built.executable);
  return { schema: 1, status: 'projection-readback-only-requires-independent-packaged-media-proof',
    gitCommit: built.git.commit, portableReportSha256: reportSha256, archive: { sizeBytes: archiveBefore.sizeBytes, sha256: archiveBefore.sha256 },
    launcher: { sizeBytes: launcher.sizeBytes, sha256: launcher.sha256 }, regularEnginePair: REGULAR_WINDOWS_PAIR,
    electronVersion: ELECTRON_VERSION, policyIdentity, ...projection };
}

module.exports = { getResolvePins, getResolvePolicyIdentity, expectedPackagedManifest, inspect };
if (require.main === module) {
  const { values } = parseArgs({ options: { 'source-root': { type: 'string' }, report: { type: 'string' }, 'report-sha256': { type: 'string' } } });
  inspect({ sourceRoot: values['source-root'], reportFile: values.report, reportSha256: values['report-sha256'] })
    .then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
}
