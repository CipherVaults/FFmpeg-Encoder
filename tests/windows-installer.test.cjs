'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { inventoryPackage, packageManifest } = require('../scripts/build-portable.cjs');
const { APP, PRODUCT, VERSION, SETUP, KEY, NSIS_ARCHIVE, REQUIRED, renderSetup } = require('../scripts/build-windows-installer.cjs');

const sha = data => createHash('sha256').update(data).digest('hex');
const row = (name, data = name) => ({ path: name, sizeBytes: Buffer.byteLength(data), sha256: sha(data) });
const rowsFor = (...extras) => [...REQUIRED, ...extras].sort().map(name => row(name));
const locations = { stage: path.resolve('fixture-stage'), out: path.resolve('fixture-out'), icon: path.resolve('Gauge.ico') };

test('package manifest is deterministic and rejects path escapes, aliases, collisions and state', () => {
  const files = rowsFor('chrome_elf.dll', 'locales/ja.pak');
  const view = packageManifest(files);
  assert.equal(view.sha256, sha(view.canonical));
  assert.equal(view.files, files.length);
  assert.deepEqual(view.directories, ['locales', 'resources', 'resources/ffmpeg', 'resources/third-party']);
  for (const name of ['', '../foreign', 'data/history.json', 'DATA/plain', 'Uninstall.exe',
    'Resources/App:asar', 'resources/PRN.ext', 'resources/file. ', 'resources//file', 'resources/a\b']) {
    assert.throws(() => packageManifest([row(name)]));
  }
  assert.throws(() => packageManifest([row('File'), row('file')]), /unique/);
  assert.throws(() => packageManifest([row('Assets/A'), row('assets/B')]), /case alias/);
  assert.throws(() => packageManifest([row('assets'), row('assets/B')]), /parent is a file/);
  assert.throws(() => packageManifest(files.toReversed()), /sorted/);
  assert.throws(() => packageManifest([{ ...row(APP), sizeBytes: 2 ** 32 }]), /bounded payload/);
});

test('ordinary inventory hashes every file and refuses an injected linked entry', async t => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-payload-test-'));
  const actualWork = await fs.realpath(work);
  t.after(async () => {
    assert.equal(await fs.realpath(work), actualWork);
    assert.equal(path.dirname(actualWork), await fs.realpath(os.tmpdir()));
    assert(path.basename(actualWork).startsWith('workbench-payload-test-'));
    await fs.rm(actualWork, { recursive: true });
  });
  await fs.mkdir(path.join(work, 'resources'));
  await fs.writeFile(path.join(work, 'x'), 'x');
  await fs.writeFile(path.join(work, 'resources', 'test'), 'sample');
  assert.deepEqual(await inventoryPackage(actualWork), [row('resources/test', 'sample'), row('x')]);
  await fs.link(path.join(work, 'x'), path.join(work, 'alias'));
  await assert.rejects(inventoryPackage(actualWork), /linked file/);
});

test('installer uses one isolated current-user location, preserves state, and removes exact owned payload only', () => {
  const rows = rowsFor('chrome_elf.dll', 'locales/ja.pak');
  const script = renderSetup({ rows, ...locations });
  assert.equal(script, renderSetup({ rows: structuredClone(rows), ...locations }));
  assert.match(script, /RequestExecutionLevel user/);
  assert.match(script, /SetShellVarContext current/);
  assert.match(script, /\$LOCALAPPDATA\\Programs\\FFmpeg Encoder 0\.7 Candidate/);
  assert(script.includes(KEY));
  assert(script.includes(PRODUCT));
  assert(script.includes(packageManifest(rows).sha256));
  assert(script.includes(NSIS_ARCHIVE.version) === false);
  assert.match(script, /SetOverwrite off/);
  assert.match(script, /SetCompressor lzma/);
  assert.doesNotMatch(script, /SetCompressor \/SOLID/);
  assert.match(script, /StrCmpS \$1 "data" next/);
  assert.match(script, /InstallState" "pending"/);
  assert.match(script, /InstallState" "installed"/);
  assert.doesNotMatch(script, /\bHKLM\b|RMDir \/r|Delete \/REBOOTOK|File \/r|\bExec |ExecShell|powershell\.exe|cmd\.exe/i);
  assert.deepEqual(script.split('\r\n').filter(line => /\bExecWait\b/i.test(line)), [
    '  ExecWait \'"$PLUGINSDIR\\Upgrade.exe" check\' $0',
    '  ExecWait \'"$PLUGINSDIR\\Upgrade.exe" apply\' $0',
  ]);
  assert.match(script, /File \/oname=Upgrade\.exe /);
  assert.match(script, /IfFileExists "\$INSTDIR\.update\\\*" unfinished/);
  assert(script.indexOf('ReadRegStr $0 HKCU') < script.indexOf('IfFileExists "$SMPROGRAMS'));
  assert(script.indexOf('" check\' $0') < script.indexOf('WriteRegStr '));
  assert.doesNotMatch(script, /uninstall the previous|delete.*\\data\\/i);
  assert.match(script, /Page custom ShowUpdate/);
  assert.match(script, /InstallButtonText "&Update"/);
  assert.match(script, /MB_RETRYCANCEL/);
  assert.match(script, /already installed\. No changes/);
  assert.match(script, /SetErrorLevel 3/);
  const update = script.slice(script.indexOf('Section "Install"'), script.indexOf('Function un.onInit'));
  assert.equal(update.match(/^  File /gm).length, rows.length);
  assert(update.indexOf('StrCmp $Upgrading 1 extract') < update.indexOf('WriteRegStr '));
  assert(update.indexOf('extract:') > update.indexOf('WriteRegDWORD '));
  assert(update.indexOf('StrCmp $Upgrading 1 update') > update.lastIndexOf('  File '));
  assert(update.indexOf('StrCmp $Upgrading 1 update') < update.indexOf('CreateShortCut'));
  assert(update.lastIndexOf('CreateShortCut') < update.indexOf('" apply\' $0'));
  assert(update.indexOf('WriteUninstaller') < update.indexOf('  File '));
  assert(update.lastIndexOf('  File ') < update.indexOf('CreateShortCut'));
  const remove = script.slice(script.indexOf('Section "Uninstall"'));
  const payloadDeletion = [...remove.matchAll(/^  Delete "\$INSTDIR\\([^"]+)"/gm)].map(match => match[1].replaceAll('\\', '/'));
  assert.deepEqual(payloadDeletion, [APP, ...rows.filter(file => file.path !== APP).map(file => file.path), 'Uninstall.exe']);
  assert.doesNotMatch(remove, /\\data(?:\b|[\\"])/);
  assert(remove.indexOf('Delete "$INSTDIR\\' + APP + '"') < remove.indexOf('  Delete "$SMPROGRAMS'));
});

test('the Beta 3 installer updates the labels and keeps the original 0.7 data directory', () => {
  const script = renderSetup({ rows: rowsFor(), ...locations });
  assert.equal(VERSION, require('../package.json').version);
  assert.equal(VERSION, '0.7.0-beta.3');
  assert.equal(PRODUCT, 'FFmpeg Encoder 0.7 Beta 3');
  assert.equal(SETUP, 'FFmpeg-Encoder-0.7.0-beta.3-Setup-win32-x64.exe');
  assert(script.includes('VIProductVersion 0.7.0.3'));
  assert(script.includes('VIAddVersionKey "ProductVersion" "' + VERSION + '"'));
  assert(script.includes('InstallDir "$LOCALAPPDATA\\Programs\\FFmpeg Encoder 0.7 Candidate"'));
  assert(script.includes('CreateShortCut "$SMPROGRAMS\\' + PRODUCT + '.lnk"'));
  assert(script.includes('Delete "$SMPROGRAMS\\' + PRODUCT + '.lnk"'));
  assert(script.includes('"DisplayName" "' + PRODUCT + '"'));
  assert(script.includes('"DisplayVersion" "' + VERSION + '"'));
  assert(script.includes('"DisplayIcon" "$INSTDIR\\FFmpeg Encoder.exe,0"'));
  assert(script.includes('DeleteRegValue HKCU "' + KEY + '" "DisplayIcon"'));
  assert.doesNotMatch(script, /0\.7\.0-alpha|FFmpegEncoder060Beta|FFmpeg Encoder 0\.6/);
});

test('rendering refuses incomplete packaging and untrusted NSIS literals', () => {
  assert.throws(() => renderSetup({ rows: [row(APP)], ...locations }), /incomplete/);
  assert.throws(() => renderSetup({ rows: rowsFor(), ...locations, icon: 'X:"forbidden' }), /Unsafe NSIS literal/);
  assert.throws(() => renderSetup({ rows: rowsFor(), ...locations, stage: 'X:/unsafe$variable' }), /Unsafe NSIS literal/);
  assert.match(NSIS_ARCHIVE.sha256, /^[a-f0-9]{64}$/);
  assert.equal(NSIS_ARCHIVE.version, '3.13');
});