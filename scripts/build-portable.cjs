'use strict';

// Builds an unsigned local ZIP only. It never launches Electron or publishes.
// Each attempt retains its own output and report; there is no cleanup/replacement
// of earlier artifacts. Runtime/offline acceptance is a separate explicit step.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { expectedCandidateManifest, resolveCandidateRuntime, assertOrdinaryPath, verifyPinnedFile } = require('../src/candidate-runtime.cjs');
const { MANIFEST_NAME, MANIFEST_SHA256, verifyRegularWindowsRuntime } = require('../src/regular-windows-runtime.cjs');

function selectPortableRuntime(packageJson) {
  if (/^0\.6\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(packageJson.version)) {
    return { mode: 'legacy-0.6', electronVersion: '44.2.0', manifestName: 'binary-manifest.json' };
  }
  assert(['0.7.0-alpha.1', '0.7.0-beta.2', '0.7.0-beta.3'].includes(packageJson.version),
    'Expected approved legacy 0.6.x or local Windows 0.7.0-alpha.1 / 0.7.0-beta.2 / 0.7.0-beta.3 candidate.');
  return { mode: 'candidate-0.7', electronVersion: '44.7.0', manifestName: MANIFEST_NAME };
}

const CANDIDATE_ICON_FILES = Object.freeze([
  'assets/app-icon/app-icon.ico',
  'assets/app-icon/app-icon-256.png',
  'assets/app-icon/app-icon.svg',
  'assets/app-icon/LICENSE.txt',
  'assets/app-icon/PROVENANCE.md',
]);

function appDirectories(packageJson) {
  return selectPortableRuntime(packageJson).mode === 'candidate-0.7'
    ? ['assets', 'assets/app-icon', 'src', 'ui'] : ['src', 'ui'];
}

function appFiles(root, packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))) {
  const modules = fs.readdirSync(path.join(root, 'src'), { withFileTypes: true })
    .filter(entry => entry.name.endsWith('.cjs'))
    .map(entry => {
      assert(entry.isFile(), `Source module must be a regular file: ${entry.name}`);
      return `src/${entry.name}`;
    });
  const assets = selectPortableRuntime(packageJson).mode === 'candidate-0.7' ? CANDIDATE_ICON_FILES : [];
  if (assets.length) {
    // Missing/linked artwork must fail closed rather than let Packager silently
    // keep Electron's executable icon. Ancestors are explicit, never a glob.
    for (const name of ['assets', 'assets/app-icon']) {
      const stat = fs.lstatSync(path.join(root, name));
      assert(stat.isDirectory() && !stat.isSymbolicLink(), `Icon parent must be an ordinary directory: ${name}`);
    }
    for (const name of assets) {
      const stat = fs.lstatSync(path.join(root, name));
      assert(stat.isFile() && !stat.isSymbolicLink(), `Icon asset must be a regular file: ${name}`);
    }
  }
  const desktopAssets = assets.length ? ['ui/locale-catalog.js', 'ui/locale.js', 'ui/desktop.js', 'ui/desktop.css'] : [];
  return ['main.js', 'preload.js', 'package.json', 'ui/index.html', 'ui/renderer.js', 'ui/styles.css', ...desktopAssets, ...modules, ...assets].sort();
}

async function hashFile(file) {
  const stat = await fsp.lstat(file);
  assert(stat.isFile() && !stat.isSymbolicLink(), `Expected a regular file: ${file}`);
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return { sizeBytes: stat.size, sha256: hash.digest('hex') };
}

async function appSources(root, packageJson) {
  const sources = [];
  for (const name of appFiles(root, packageJson)) sources.push({ path: name, ...await hashFile(path.join(root, name)) });
  return sources;
}

function readAsarSource(asar, archive, sourcePath) {
  // ASAR splits lookup paths on the host separator. Keep receipt paths in
  // canonical slash form and normalize only at this shared readback boundary.
  const archivedPath = path.normalize(sourcePath);
  const info = asar.statFile(archive, archivedPath, false);
  assert(!info.link && !info.unpacked, `ASAR contains a link or unpacked file: ${sourcePath}`);
  return asar.extractFile(archive, archivedPath, false);
}

async function walkFiles(directory, relative = '') {
  const results = [];
  for (const entry of await fsp.readdir(path.join(directory, relative), { withFileTypes: true })) {
    const child = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) results.push(...await walkFiles(directory, child));
    else {
      assert(entry.isFile(), `Unexpected link or non-regular packaged entry: ${child}`);
      results.push(child);
    }
  }
  return results.sort();
}

async function stageFile(root, staged, source, destination, expected = {}) {
  const before = await hashFile(path.join(root, source));
  if (expected.sha256) assert.equal(before.sha256, expected.sha256.toLowerCase(), `Source SHA-256 mismatch: ${source}`);
  if (expected.sizeBytes !== undefined) assert.equal(before.sizeBytes, expected.sizeBytes, `Source size mismatch: ${source}`);
  const target = path.join(staged, destination);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.copyFile(path.join(root, source), target, fs.constants.COPYFILE_EXCL);
  assert.deepEqual(await hashFile(target), before, `Staged resource differs: ${source}`);
  return { source, path: destination, ...before };
}

const MAX_FILES = 500;
const MAX_BYTES = 2 * 1024 ** 3;
const sha = value => createHash('sha256').update(value).digest('hex');

function payloadPath(relative) {
  assert(typeof relative === 'string' && relative.length <= 180);
  const parts = relative.split('/');
  assert(parts.every(part => /^[A-Za-z0-9_.+ -]+$/.test(part) && !/^[ .]|[ .]$/.test(part)
    && !/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(part)), 'Unsafe package member.');
  assert(!['data', 'uninstall.exe'].includes(parts[0].toLowerCase()), 'Application data and setup metadata are not payload.');
  return relative;
}

function packageManifest(rows) {
  assert(Array.isArray(rows) && rows.length > 0 && rows.length <= MAX_FILES, 'Unexpected package file count.');
  const used = new Map();
  let previous = '', total = 0;
  for (const row of rows) {
    const member = payloadPath(row.path);
    assert(member > previous && !used.has(member.toLowerCase()), 'Package manifest must be sorted and paths unique.');
    assert(Number.isSafeInteger(row.sizeBytes) && row.sizeBytes >= 0 && /^[a-f0-9]{64}$/.test(row.sha256),
      'Invalid package file pin.');
    previous = member;
    total += row.sizeBytes;
    assert(total <= MAX_BYTES, 'Package manifest exceeds the bounded payload size.');
    used.set(member.toLowerCase(), member);
  }
  const directories = new Map();
  for (const { path: member } of rows) {
    for (let parent = path.posix.dirname(member); parent !== '.'; parent = path.posix.dirname(parent)) {
      const key = parent.toLowerCase();
      assert(!used.has(key) && (!directories.has(key) || directories.get(key) === parent), 'Package parent is a file or case alias.');
      directories.set(key, parent);
    }
  }
  const canonical = rows.map(row => [row.path, row.sizeBytes, row.sha256].join('\t')).join('\n') + '\n';
  return { files: rows.length, bytes: total, sha256: sha(canonical), canonical,
    directories: [...directories.values()].sort() };
}

async function inventoryPackage(directory) {
  const rows = [], used = new Set();
  let objects = 0, total = 0;
  async function walk(relative) {
    const parent = path.join(directory, relative);
    for (const entry of await fsp.readdir(parent, { withFileTypes: true })) {
      const member = payloadPath(path.posix.join(relative, entry.name));
      const canonical = member.toLowerCase();
      assert(++objects <= MAX_FILES && !used.has(canonical), 'Too many payload entries or case alias.');
      used.add(canonical);
      const filename = path.join(directory, member);
      const before = await fsp.lstat(filename);
      assert(!before.isSymbolicLink() && entry.isDirectory() === before.isDirectory(), 'Package contains a link or changed type.');
      if (before.isDirectory()) {
        await assertOrdinaryPath(filename, 'directory');
        await walk(member);
      } else {
        assert(before.isFile() && before.nlink === 1, 'Package contains a special or linked file.');
        total += before.size;
        assert(total <= MAX_BYTES, 'Package exceeds the bounded payload size.');
        const handle = await fsp.open(filename);
        try {
          const same = actual => actual.isFile() && ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs', 'nlink'].every(key => before[key] === actual[key]);
          assert(same(await handle.stat()), 'Package changed before hashing.');
          const hash = createHash('sha256');
          for await (const bytes of handle.createReadStream({ autoClose: false })) hash.update(bytes);
          assert(same(await handle.stat()) && same(await fsp.lstat(filename)), 'Package changed during hashing.');
          rows.push({ path: member, sizeBytes: before.size, sha256: hash.digest('hex') });
        } finally {
          await handle.close();
        }
      }
    }
  }
  await assertOrdinaryPath(directory, 'directory');
  await walk('');
  rows.sort((first, second) => first.path < second.path ? -1 : Number(first.path > second.path));
  packageManifest(rows);
  return rows;
}

async function runPackaging(root, buildRoot, packageJson, electronZipDir = null) {
  const { packager } = await import('@electron/packager');
  const options = require('../packaging.config.cjs')(root, buildRoot, packageJson);
  if (electronZipDir) {
    // Packager's supported local-archive option refuses a missing ZIP instead
    // of downloading. Candidate activation/provisioning remains separate.
    options.electronZipDir = electronZipDir;
    delete options.download;
  }
  const packages = await packager(options);
  assert.deepEqual(packages, [path.join(buildRoot, 'package', 'FFmpeg Encoder-win32-x64')]);
  const zipDirectory = path.join(buildRoot, 'zip');
  await fsp.mkdir(zipDirectory);
  const version = selectPortableRuntime(packageJson).mode === 'candidate-0.7' ? `${packageJson.version}-regular-integration` : packageJson.version;
  const zip = path.join(zipDirectory, `FFmpeg-Encoder-${version}-win32-x64.zip`);
  const executable = 'C:\\Program Files\\7-Zip\\7z.exe';
  const args = ['a', '-tzip', '-mx=5', '-mmt=on', zip, '.'];
  await new Promise((resolve, reject) => execFile(executable, args, { cwd: packages[0], windowsHide: true, timeout: 180000, maxBuffer: 2 * 1024 * 1024 }, async (error, stdout, stderr) => {
    try { await fsp.writeFile(path.join(buildRoot, 'zip-build.log'), stdout + stderr, {flag:'wx'}); }
    catch (writeError) { reject(writeError); return; }
    if(error) reject(error); else resolve();
  }));
  return { packager: '@electron/packager', executable, args, ...(electronZipDir ? { electronZipDir } : {}) };
}

async function main({ root = path.resolve(__dirname, '..'), sourceProvenance = null } = {}) {
  assert.equal(process.platform, 'win32', 'The local portable build targets Windows x64.');
  const packageJson = JSON.parse(await fsp.readFile(path.join(root, 'package.json'), 'utf8'));
  const selection = selectPortableRuntime(packageJson);
  assert.equal(packageJson.main, 'main.js');
  const versions = {};
  for (const [name, required] of Object.entries({ electron: selection.electronVersion, '@electron/packager': '20.3.0' })) {
    assert.equal(packageJson.devDependencies?.[name], required, `${name} must be exactly pinned before building.`);
    versions[name] = JSON.parse(await fsp.readFile(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
    assert.equal(versions[name], required, `Installed ${name} differs from its pin.`);
  }
  const candidate = selection.mode === 'candidate-0.7';
  const candidateProof = candidate ? await verifyRegularWindowsRuntime({ root }) : null;
  const manifest = candidate ? candidateProof.manifest
    : JSON.parse(await fsp.readFile(path.join(root, 'resources', 'binary-manifest.json'), 'utf8'));
  assert.equal(manifest.platform, 'win32-x64');
  assert.deepEqual(manifest.binaries.map(entry => entry.name).sort(), ['ffmpeg.exe', 'ffprobe.exe']);
  let electronArchive = null;
  const electronPin = candidate ? expectedCandidateManifest().electron.archive : null;
  if (candidate) {
    electronArchive = await verifyPinnedFile(resolveCandidateRuntime({ root }).electronArchive, electronPin);
  } else {
    assert.deepEqual(manifest.notices.map(entry => entry.repositoryPath).sort(), [
      'resources/third-party/FFmpeg-LICENSE.txt', 'resources/third-party/FFmpeg-README.txt',
    ]);
  }
  const sources = await appSources(root, packageJson);
  const out = path.join(root, 'out');
  await fsp.mkdir(out, { recursive: true });
  assert(!(await fsp.lstat(out)).isSymbolicLink(), 'The project output directory must not be a link.');
  assert.equal(await fsp.realpath(out), path.join(await fsp.realpath(root), 'out'));
  const buildRoot = await fsp.mkdtemp(path.join(out, `portable-${new Date().toISOString().replace(/[:.]/g, '-')}-`));
  console.log(`Fresh local build: ${buildRoot}`);
  const report = {
    schemaVersion: 1, startedAtUtc: new Date().toISOString(), status: 'building', buildRoot,
    product: 'FFmpeg Encoder', version: packageJson.version, platform: 'win32', arch: 'x64',
    tools: versions, sources, resources: [],
    runtimeSelection: { mode: selection.mode, release: manifest.release, sourceManifest: `resources/${selection.manifestName}`,
      ...(candidate ? { enginePair: manifest.enginePair, correspondingSource: manifest.correspondingSource } : {}) },
    acceptance: { extractedApp: 'not-run', offline: 'not-run', realEncodeCancelSkip: 'not-run', cleanMachine: 'not-run' },
    distribution: 'Unsigned local ZIP only; no publication or complete corresponding-source claim.',
  };
  try {
    if (candidate) { report.candidateRuntime = candidateProof.verified; report.electronArchive = electronArchive; }
    report.git = sourceProvenance || {
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim(),
      status: execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim(),
    };
    const staged = path.join(buildRoot, 'staged-resources');
    for (const entry of manifest.binaries) {
      assert.equal(entry.runtimePath, `ffmpeg/${entry.name}`);
      assert.match(entry.sha256, /^[a-f0-9]{64}$/i);
      report.resources.push(await stageFile(root, staged, candidate ? entry.developmentPath : entry.runtimePath, entry.runtimePath, entry));
    }
    for (const entry of manifest.notices) {
      assert.match(entry.sha256, /^[a-f0-9]{64}$/i);
      report.resources.push(await stageFile(root, staged, entry.repositoryPath, candidate ? entry.packagedPath : entry.repositoryPath.slice('resources/'.length), entry));
    }
    // Only the fresh package receives the candidate manifest under the normal
    // runtime filename. The repository/benchmark legacy manifest is untouched.
    report.resources.push(await stageFile(root, staged, `resources/${selection.manifestName}`, 'binary-manifest.json',
      candidate ? { sha256: MANIFEST_SHA256 } : {}));
    if (candidate) await verifyRegularWindowsRuntime({ root, resourcesPath: staged, isPackaged: true });
    const readme = candidate ? 'resources/REGULAR_WINDOWS_PACKAGE_README.txt' : 'resources/PORTABLE_README.txt';
    report.resources.push(await stageFile(root, staged, readme, 'PORTABLE_README.txt'));
    report.electronNotices = [];
    for (const name of ['LICENSE', 'LICENSES.chromium.html']) {
      report.electronNotices.push({ path: name, ...await hashFile(path.join(root, 'node_modules', 'electron', 'dist', name)) });
    }
    if (candidate) await verifyPinnedFile(electronArchive.path, electronPin);
    report.command = await runPackaging(root, buildRoot, packageJson, candidate ? path.dirname(electronArchive.path) : null);
    if (candidate) await verifyPinnedFile(electronArchive.path, electronPin);
    report.electronExtraction = JSON.parse(await fsp.readFile(path.join(buildRoot, 'electron-extraction.json'), 'utf8'));
    assert.equal(report.electronExtraction.electronVersion, versions.electron);

    const packageDir = path.join(buildRoot, 'package', 'FFmpeg Encoder-win32-x64');
    const archive = path.join(packageDir, 'resources', 'app.asar');
    // Resolve ASAR through Packager's own dependencies, including nested npm
    // layouts, instead of relying on a global CLI or top-level hoisting.
    const packagerRequire = createRequire(require.resolve('@electron/packager'));
    const importedAsar = await import(pathToFileURL(packagerRequire.resolve('@electron/asar')).href);
    const asar = importedAsar.default || importedAsar;
    const entries = asar.listPackage(archive).map(name => name.replaceAll('\\', '/').replace(/^\//, '')).sort();
    assert.deepEqual(entries, [...sources.map(entry => entry.path), ...appDirectories(packageJson)].sort(), 'ASAR inventory differs from the exact application allowlist.');
    report.asar = { ...await hashFile(archive), entries, files: [] };
    for (const source of sources) {
      const content = readAsarSource(asar, archive, source.path);
      const sha256 = createHash('sha256').update(content).digest('hex');
      if (source.path === 'package.json') {
        // Packager removes development dependencies and scripts from the
        // runtime manifest. Require exactly that documented sanitization while
        // retaining both source and archive hashes in the build evidence.
        const expected = structuredClone(packageJson);
        delete expected.devDependencies;
        delete expected.scripts;
        if (expected.config) delete expected.config.forge;
        assert.deepEqual(JSON.parse(content.toString('utf8')), expected, 'Bundled package metadata/version differs.');
      } else assert.equal(sha256, source.sha256, `Bundled source differs: ${source.path}`);
      report.asar.files.push({ path: source.path, sizeBytes: content.length, sha256 });
      assert.deepEqual(await hashFile(path.join(root, source.path)), { sizeBytes: source.sizeBytes, sha256: source.sha256 }, `Source changed during build: ${source.path}`);
    }
    const expectedResources = ['app.asar', ...report.resources.map(entry => entry.path)].sort();
    assert.deepEqual(await walkFiles(path.join(packageDir, 'resources')), expectedResources, 'Unexpected packaged resources or loose application files.');
    for (const entry of report.resources) {
      assert.deepEqual(await hashFile(path.join(packageDir, 'resources', entry.path)), { sizeBytes: entry.sizeBytes, sha256: entry.sha256 }, `Bundled resource differs: ${entry.path}`);
    }
    for (const entry of report.electronNotices) {
      assert.deepEqual(await hashFile(path.join(packageDir, entry.path)), { sizeBytes: entry.sizeBytes, sha256: entry.sha256 }, `Electron notice differs: ${entry.path}`);
    }
    if (candidate) report.packageFiles = await inventoryPackage(packageDir);
    const packageInventory = candidate ? report.packageFiles.map(file => file.path) : await walkFiles(packageDir);
    assert(!packageInventory.some(name => name.startsWith('data/')), 'A fresh package must not contain prior user data.');
    assert(!packageInventory.includes('electron.exe'), 'Executable was not renamed.');
    report.executable = { path: path.join(packageDir, 'FFmpeg Encoder.exe'), ...await hashFile(path.join(packageDir, 'FFmpeg Encoder.exe')) };
    report.packageDir = packageDir;
    report.packageInventory = packageInventory;
    const zips = (await walkFiles(path.join(buildRoot, 'zip'))).filter(name => name.toLowerCase().endsWith('.zip'));
    assert.equal(zips.length, 1, 'Expected exactly one portable ZIP.');
    const zip = path.join(buildRoot, 'zip', zips[0]);
    const handle = await fsp.open(zip, 'r');
    try {
      const signature = Buffer.alloc(4);
      await handle.read(signature, 0, 4, 0);
      assert.equal(signature.toString('hex'), '504b0304', 'Artifact does not begin with a ZIP local-file header.');
    } finally { await handle.close(); }
    report.zip = { path: zip, ...await hashFile(zip) };
    report.status = 'build-verified-runtime-acceptance-pending';
    report.completedAtUtc = new Date().toISOString();
    await fsp.writeFile(path.join(buildRoot, 'build-report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    if (sourceProvenance) return report;
    console.log(JSON.stringify({ status: report.status, zip: report.zip, report: path.join(buildRoot, 'build-report.json') }, null, 2));
  } catch (error) {
    report.status = 'failed';
    report.error = error.stack || String(error);
    report.completedAtUtc = new Date().toISOString();
    await fsp.writeFile(path.join(buildRoot, 'failed-build-report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }).catch(() => {});
    throw error;
  }
}

module.exports = { main, appFiles, appDirectories, appSources, readAsarSource, hashFile, selectPortableRuntime, packageManifest, inventoryPackage };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
