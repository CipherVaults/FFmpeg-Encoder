'use strict';

// The installer consumes the final, independently verified, local portable
// payload. Planning emits only its manifest and a reviewed .nsi. Compilation
// is explicit and never installs NSIS or runs the manufactured installer.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify, parseArgs } = require('node:util');
const { assertOrdinaryPath, readBoundedJson } = require('../src/candidate-runtime.cjs');
const { verifyRegularWindowsRuntime } = require('../src/regular-windows-runtime.cjs');
const { hashFile, packageManifest, inventoryPackage } = require('./build-portable.cjs');

const { pages } = require('./windows-setup/pages.cjs');
const { upgradeCatalog } = require('./windows-setup/catalog.cjs');
const { compileUpgrade } = require('./windows-setup/compiler.cjs');

const APP = 'FFmpeg Encoder.exe';
const VERSION = '0.7.0-beta.3';
const PRODUCT = 'FFmpeg Encoder 0.7 Beta 3';
const SETUP = 'FFmpeg-Encoder-' + VERSION + '-Setup-win32-x64.exe';
const KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\FFmpegEncoder070RegularCandidate';
// The installed profile is stored beside the application. Retain the original
// 0.7 directory and registration key across versions, even as the label changes.
const ROOT = '$LOCALAPPDATA\\Programs\\FFmpeg Encoder 0.7 Candidate';
const SHORTCUT = '$SMPROGRAMS\\' + PRODUCT + '.lnk';
const NSIS_ARCHIVE = Object.freeze({
  filename: 'nsis-3.13.zip',
  version: '3.13',
  sha256: 'ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8',
  upstream: 'https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/nsis-3.13.zip/download',
  corroboration: 'https://community.chocolatey.org/packages/nsis.portable/3.13.0',
});
const VALUES = ['InstallLocation', 'PayloadSha256', 'InstallState', 'DisplayName', 'DisplayVersion', 'DisplayIcon', 'UninstallString', 'NoModify', 'NoRepair'];
const REQUIRED = ['LICENSE', 'LICENSES.chromium.html', APP, 'resources/app.asar', 'resources/binary-manifest.json',
  'resources/ffmpeg/ffmpeg.exe', 'resources/ffmpeg/ffprobe.exe', 'resources/third-party/ffmpeg-COPYING.GPLv3', 'resources/PORTABLE_README.txt'];

function quote(value) {
  assert(typeof value === 'string' && !/["$\x00-\x1f\x7f]/.test(value), 'Unsafe NSIS literal.');
  return '"' + value + '"';
}

function renderSetup({ rows, stage, out, icon }) {
  const manifest = packageManifest(rows);
  assert(REQUIRED.every(name => rows.some(row => row.path === name)), 'Portable payload is incomplete.');
  const q = value => '"' + value + '"';
  const installed = member => '$INSTDIR\\' + member.replaceAll('/', '\\');
  const fields = name => 'HKCU ' + quote(KEY) + ' ' + quote(name);
  const check = (filename, kind, prefix = '') => ['  Push ' + kind, '  Push ' + q(filename), '  Call ' + prefix + 'CheckPath'];
  const update = pages({ product: PRODUCT, fields, quote, helper: path.join(out, 'Upgrade.exe'),
    shortcut: ['$PLUGINSDIR\\Current.lnk', installed(APP), '', installed(APP)].map(q).join(' ') });
  const guard = prefix => [
    'Function ' + prefix + 'CheckPath',
    '  Exch $0', '  Exch', '  Exch $1', '  Push $2', '  Push $3',
    "  System::Call 'kernel32::GetFileAttributesW(w r0)i.r2 ?e'", '  Pop $3',
    '  IntCmp $2 -1 missing', '  IntOp $2 $2 & 0x410',
    '  IntCmp $2 $1 ordinary denied denied',
    '  missing:', '  IntCmp $3 2 ordinary', '  IntCmp $3 3 ordinary',
    '  denied:', '  SetErrorLevel 3',
    '  MessageBox MB_OK|MB_ICONSTOP "Setup found a redirected or inaccessible path." /SD IDOK', '  Abort',
    '  ordinary:', '  Pop $3', '  Pop $2', '  Pop $1', '  Pop $0', 'FunctionEnd',
  ];
  const mutex = prefix => [
    'Function ' + prefix + 'TakeSetupLock',
    "  System::Call 'kernel32::CreateMutexW(p 0, i 0, w \"Local\\FFmpegEncoder070RegularSetup\") p.r0 ?e'",
    '  Pop $1', '  StrCmp $0 0 denied', '  IntCmp $1 183 denied',
    '  Return', '  denied:', '  SetErrorLevel 2',
    '  MessageBox MB_OK|MB_ICONEXCLAMATION "Another Setup window is open. Close it, then try again." /SD IDOK', '  Abort', 'FunctionEnd',
  ];
  const common = prefix => [
    '  SetShellVarContext current', '  SetRegView 64', '  Call ' + prefix + 'TakeSetupLock',
    ...check('$LOCALAPPDATA', 16, prefix), ...check('$LOCALAPPDATA\\Programs', 16, prefix),
    ...check('$INSTDIR', 16, prefix), ...check('$INSTDIR.update', 16, prefix), ...check('$SMPROGRAMS', 16, prefix), ...check(SHORTCUT, 0, prefix),
  ];
  let parent = null;
  const files = [];
  for (const { path: member } of rows) {
    const directory = path.posix.dirname(member);
    if (parent !== directory) {
      files.push('  SetOutPath ' + q(directory === '.' ? '$Payload' : '$Payload\\' + directory.replaceAll('/', '\\')), '  IfErrors failed');
      parent = directory;
    }
    files.push('  File ' + quote(path.join(stage, member)), '  IfErrors failed');
  }
  const orderedRemoval = [APP, ...rows.map(row => row.path).filter(member => member !== APP)];
  return [
    'Unicode true', '!include "LogicLib.nsh"', '!include "x64.nsh"', 'Name ' + quote(PRODUCT), 'OutFile ' + quote(path.join(out, SETUP)),
    'Icon ' + quote(icon), 'UninstallIcon ' + quote(icon),
    // Each file is independently compressed so a busy app or a cancelled
    // update never requires unpacking the full app to read the uninstaller.
    'RequestExecutionLevel user', 'CRCCheck force', 'SetCompressor lzma', 'SetCompressorDictSize 16',
    'XPStyle on', 'BrandingText "FFmpeg Encoder for Windows x64"',
    'VIProductVersion 0.7.0.3', 'VIAddVersionKey "ProductName" ' + quote(PRODUCT),
    'VIAddVersionKey "FileVersion" ' + quote(VERSION), 'VIAddVersionKey "ProductVersion" ' + quote(VERSION),
    'VIAddVersionKey "FileDescription" "FFmpeg Encoder 0.7 Beta 3 setup"',
    'VIAddVersionKey "CompanyName" "FFmpeg Encoder project"', 'VIAddVersionKey "LegalCopyright" "See bundled notices"',
    'InstallDir ' + q(ROOT), 'ShowInstDetails hide', 'ShowUninstDetails hide',
    'InstallColors /windows', 'InstProgressFlags smooth',
    ...update.declarations, 'Page instfiles', 'UninstPage uninstConfirm', 'UninstPage instfiles',
    ...guard(''), ...guard('un.'), ...mutex(''), ...mutex('un.'),
    ...update.functions, 'Function .onInit',
    '  ' + '$' + '{IfNot} ' + '$' + '{RunningX64}', '    SetErrorLevel 2', '    Abort', '  ' + '$' + '{EndIf}',
    '  StrCpy $INSTDIR ' + q(ROOT), ...common(''), ...check('$INSTDIR\\data', 16),
    ...update.detect, '  IfFileExists ' + q(SHORTCUT) + ' occupied',
    '  ClearErrors', '  EnumRegValue $0 HKCU ' + quote(KEY) + ' 0',
    '  IfErrors check_root occupied',
    '  check_root:', '  ClearErrors', '  EnumRegKey $0 HKCU ' + quote(KEY) + ' 0',
    '  IfErrors check_files occupied',
    '  check_files:', '  StrCpy $0 $INSTDIR', "  System::Call 'kernel32::GetFileAttributesW(w r0)i.r1 ?e'", '  Pop $2',
    '  IntCmp $1 -1 absent',
    '  ClearErrors', '  FindFirst $0 $1 "$INSTDIR\\*"', '  IfErrors occupied',
    '  inspect:', '  StrCmp $1 "." next', '  StrCmp $1 ".." next', '  StrCmpS $1 "data" next',
    '  FindClose $0', '  Goto occupied', '  next:', '  FindNext $0 $1', '  IfErrors complete', '  Goto inspect',
    '  complete:', '  FindClose $0', '  Return',
    '  absent:', '  IntCmp $2 2 done', '  IntCmp $2 3 done', '  Goto occupied', '  done:', '  Return',
    '  occupied:', '  SetErrorLevel 2',
    '  MessageBox MB_OK|MB_ICONSTOP "Setup found existing files or an incomplete installation it cannot identify. Check the 0.7 installation folder and Start menu. Keep the data folder in place." /SD IDOK',
    '  Abort', ...update.check, 'FunctionEnd',
    'Section "Install"',
    '  StrCmp $Upgrading 1 extract',
    '  SetOverwrite off', '  ClearErrors', '  SetOutPath "$INSTDIR"', '  IfErrors failed',
    '  WriteUninstaller "$INSTDIR\\Uninstall.exe"', '  IfErrors failed',
    '  WriteRegStr ' + fields('InstallLocation') + ' "$INSTDIR"',
    '  WriteRegStr ' + fields('PayloadSha256') + ' ' + quote(manifest.sha256),
    '  WriteRegStr ' + fields('InstallState') + ' "pending"',
    '  WriteRegStr ' + fields('DisplayName') + ' ' + quote(PRODUCT),
    '  WriteRegStr ' + fields('DisplayVersion') + ' ' + quote(VERSION),
    '  WriteRegStr ' + fields('DisplayIcon') + ' ' + q(installed(APP) + ',0'),
    '  WriteRegStr ' + fields('UninstallString') + " '$\\\"$INSTDIR\\Uninstall.exe$\\\"'",
    '  WriteRegDWORD ' + fields('NoModify') + ' 1', '  WriteRegDWORD ' + fields('NoRepair') + ' 1',
    '  IfErrors failed', '  extract:', '  SetOverwrite off', '  ClearErrors',
    '  DetailPrint "Preparing ' + PRODUCT + '..."', '  SetDetailsPrint listonly', ...files,
    '  SetDetailsPrint both',
    '  StrCmp $Upgrading 1 update',
    '  SetOutPath "$INSTDIR"', '  IfErrors failed',
    '  CreateShortCut ' + [SHORTCUT, installed(APP), '', installed(APP)].map(q).join(' '), '  IfErrors failed',
    '  WriteRegStr ' + fields('InstallState') + ' "installed"', '  IfErrors failed', '  Goto installed',
    ...update.apply, '  failed:', '  StrCmp $Upgrading 1 update_failed', '  SetErrorLevel 4',
    '  MessageBox MB_OK|MB_ICONSTOP "Setup stopped. Use the FFmpeg Encoder uninstaller to remove files from a partial installation. Your data has been retained." /SD IDOK',
    '  Abort', '  installed:', '  DetailPrint "' + PRODUCT + ' is ready. Open it from the Start menu."', 'SectionEnd',
    'Function un.onInit',
    '  StrCmp $INSTDIR ' + q(ROOT) + ' 0 invalid', ...common('un.'),
    '  IfFileExists "$INSTDIR.update\\*" unfinished',
    '  ReadRegStr $0 ' + fields('InstallLocation'), '  StrCmp $0 $INSTDIR 0 invalid',
    '  ReadRegStr $0 ' + fields('PayloadSha256'), '  StrCmp $0 ' + quote(manifest.sha256) + ' 0 invalid',
    '  ReadRegStr $0 ' + fields('InstallState'), '  StrCmp $0 "installed" verify', '  StrCmp $0 "pending" verify', '  Goto invalid',
    '  unfinished:', '  MessageBox MB_OK|MB_ICONSTOP "Run the same Setup update again to finish recovery before removing the app." /SD IDOK',
    '  invalid:', '  SetErrorLevel 2', '  Abort', '  verify:',
    ...manifest.directories.flatMap(member => check(installed(member), 16, 'un.')),
    ...[...orderedRemoval, 'Uninstall.exe'].flatMap(member => check(installed(member), 0, 'un.')),
    'FunctionEnd',
    'Section "Uninstall"',
    '  ClearErrors',
    ...orderedRemoval.flatMap(member => ['  Delete ' + q(installed(member)), '  IfErrors removal_failed']),
    '  Delete ' + q(SHORTCUT), '  IfErrors removal_failed',
    ...[...manifest.directories].reverse().map(member => '  RMDir ' + q(installed(member))),
    '  ClearErrors', '  Delete "$INSTDIR\\Uninstall.exe"', '  IfErrors removal_failed',
    ...VALUES.map(name => '  DeleteRegValue ' + fields(name)),
    '  DeleteRegKey /ifempty HKCU ' + quote(KEY), '  RMDir "$INSTDIR"', '  Goto removed',
    '  removal_failed:', '  SetErrorLevel 5',
    '  MessageBox MB_OK|MB_ICONSTOP "An application file is in use. Close FFmpeg Encoder and try again. Your data has been retained." /SD IDOK',
    '  Abort', '  removed:', 'SectionEnd', '',
  ].join('\r\n');
}

async function prepareInstaller({ reportFile, reportSha256, correspondingSource, out }) {
  assert(path.isAbsolute(reportFile) && path.isAbsolute(correspondingSource) && path.isAbsolute(out));
  assert(/^[a-f0-9]{64}$/.test(reportSha256), 'A final portable report SHA-256 is required.');
  const report = await readBoundedJson(reportFile, 256 * 1024, reportSha256);
  const build = path.dirname(reportFile);
  const root = path.resolve(__dirname, '..');
  const icon = path.join(root, 'assets', 'app-icon', 'app-icon.ico');
  const stage = path.join(build, 'package', 'FFmpeg Encoder-win32-x64');
  assert(path.basename(reportFile) === 'build-report.json' && report.buildRoot === build && report.packageDir === stage);
  assert(report.status === 'build-verified-runtime-acceptance-pending' && report.version === VERSION
    && report.platform === 'win32' && report.arch === 'x64' && /^[a-f0-9]{40}$/.test(report.git?.commit),
    'Use the frozen regular Windows portable build report.');
  assert(report.runtimeSelection.mode === 'candidate-0.7' && report.tools.electron === '44.7.0');
  const payload = packageManifest(report.packageFiles);
  const runtime = await verifyRegularWindowsRuntime({ root, resourcesPath: path.join(stage, 'resources'), isPackaged: true });
  const source = runtime.manifest.correspondingSource;
  assert.equal(path.basename(correspondingSource), source.fileName);
  assert.deepEqual(await hashFile(correspondingSource), { sizeBytes: source.sizeBytes, sha256: source.sha256 });
  assert.deepEqual(report.runtimeSelection.correspondingSource, source);
  assert.equal(report.runtimeSelection.enginePair, runtime.manifest.enginePair);
  assert.deepEqual(report.packageInventory, report.packageFiles.map(row => row.path));
  assert.deepEqual(await inventoryPackage(stage), report.packageFiles, 'The packaged payload changed since portable build.');
  for (const pin of [report.zip, report.executable, report.asar]) {
    assert(pin && /^[a-f0-9]{64}$/.test(pin.sha256) && Number.isSafeInteger(pin.sizeBytes) && pin.sizeBytes > 0);
  }
  assert.equal(report.executable.path, path.join(stage, APP));
  assert.equal(path.dirname(report.zip.path), path.join(build, 'zip'));
  assert.deepEqual(await hashFile(report.zip.path), { sizeBytes: report.zip.sizeBytes, sha256: report.zip.sha256 });
  for (const [member, pin] of [[APP, report.executable], ['resources/app.asar', report.asar]]) {
    assert(report.packageFiles.some(row => row.path === member && row.sizeBytes === pin.sizeBytes && row.sha256 === pin.sha256));
  }
  const iconPin = report.sources.find(row => row.path === 'assets/app-icon/app-icon.ico');
  assert.deepEqual(await hashFile(icon), { sizeBytes: iconPin?.sizeBytes, sha256: iconPin?.sha256 });
  await assertOrdinaryPath(path.dirname(out), 'directory');
  const within = path.relative(build, out);
  assert(within === '..' || within.startsWith('..' + path.sep) || path.isAbsolute(within), 'Installer output must be outside the portable build.');
  const script = '\uFEFF' + renderSetup({ rows: report.packageFiles, stage, out, icon });
  const catalog = upgradeCatalog({ version: VERSION, product: PRODUCT, rows: report.packageFiles });
  return { report, payload, runtime, source, icon, stage, script, catalog, correspondingSource };
}

async function compile({ nsisArchive, out, prepared }) {
  assert(path.isAbsolute(nsisArchive) && path.basename(nsisArchive) === NSIS_ARCHIVE.filename);
  await assertOrdinaryPath(nsisArchive);
  const archive = await hashFile(nsisArchive);
  assert.equal(archive.sha256, NSIS_ARCHIVE.sha256, 'The official NSIS portable ZIP SHA-256 differs.');
  const unpacked = path.join(out, 'nsis-tool');
  await fs.mkdir(unpacked);
  const run = promisify(execFile);
  const zip = 'C:\\Program Files\\7-Zip\\7z.exe';
  await run(zip, ['x', '-y', '-o' + unpacked, nsisArchive], { cwd: out, windowsHide: true, timeout: 60000, maxBuffer: 1024 * 1024 });
  const toolRoot = path.join(unpacked, 'nsis-' + NSIS_ARCHIVE.version);
  const compiler = path.join(toolRoot, 'Bin', 'makensis.exe');
  const compilerPin = await hashFile(compiler);
  const options = { cwd: out, env: { ...process.env, NSISDIR: toolRoot }, windowsHide: true, timeout: 720000, maxBuffer: 2 * 1024 ** 2 };
  const { stdout } = await run(compiler, ['/VERSION'], { ...options, timeout: 10000 });
  assert.equal(stdout.trim().replace(/^v/i, ''), NSIS_ARCHIVE.version);
  const def = path.join(out, 'setup.nsi');
  const upgrade = await compileUpgrade(out, prepared);
  const result = await run(compiler, ['/NOCONFIG', '/WX', '/V2', def], options);
  await fs.writeFile(path.join(out, 'compiler.log'), result.stdout + result.stderr, { flag: 'wx' });
  assert.deepEqual(await hashFile(nsisArchive), archive, 'NSIS ZIP changed during compilation.');
  assert.deepEqual(await hashFile(compiler), compilerPin, 'NSIS compiler changed during compilation.');
  assert.deepEqual(await inventoryPackage(prepared.stage), prepared.report.packageFiles, 'Portable payload changed during compilation.');
  const setup = await hashFile(path.join(out, SETUP));
  assert(setup.sizeBytes > 1024 * 1024, 'Compiled setup does not include a plausible payload.');
  await upgrade.verify();
  return { setup, compiler: compilerPin, nsisArchive: archive, upgrade: upgrade.receipt };
}

async function main(argv) {
  const { values } = parseArgs({ args: argv, options: {
    report: { type: 'string' }, 'report-sha256': { type: 'string' }, source: { type: 'string' },
    out: { type: 'string' }, 'nsis-archive': { type: 'string' }, compile: { type: 'boolean' },
  } });
  assert(process.platform === 'win32' && process.arch === 'x64');
  assert(values.report && values['report-sha256'] && values.source && values.out);
  assert(Boolean(values.compile) === Boolean(values['nsis-archive']), 'Pass the official NSIS ZIP only with --compile.');
  const out = values.out;
  const prepared = await prepareInstaller({ reportFile: values.report, reportSha256: values['report-sha256'], correspondingSource: values.source, out });
  await fs.mkdir(out);
  await fs.writeFile(path.join(out, 'payload.sha256.tsv'), prepared.payload.canonical, { flag: 'wx' });
  await fs.writeFile(path.join(out, 'setup.nsi'), prepared.script, { flag: 'wx' });
  await fs.writeFile(path.join(out, 'releases.tsv'), prepared.catalog, { flag: 'wx' });
  const receipt = { schema: 2, status: 'setup-plan-only', product: PRODUCT, version: VERSION, setupFile: SETUP,
    commit: prepared.report.git.commit, portableReportSha256: values['report-sha256'], portableZipSha256: prepared.report.zip.sha256,
    manifest: { files: prepared.payload.files, bytes: prepared.payload.bytes, sha256: prepared.payload.sha256 },
    correspondingSource: prepared.source, enginePair: prepared.runtime.manifest.enginePair, nsis: NSIS_ARCHIVE,
    script: await hashFile(path.join(out, 'setup.nsi')), acceptance: 'Offline native lifecycle pending.' };
  try {
    if (values.compile) {
      Object.assign(receipt, await compile({ nsisArchive: values['nsis-archive'], out, prepared }), { status: 'compiled-native-acceptance-pending' });
    }
    await fs.writeFile(path.join(out, 'installer-receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    await fs.writeFile(path.join(out, 'failed-installer-receipt.json'), JSON.stringify({ ...receipt, status: 'failed-retained',
      reason: error.message.slice(0, 4000) }, null, 2) + '\n', { flag: 'wx' });
    throw error;
  }
}

module.exports = { APP, VERSION, PRODUCT, SETUP, KEY, NSIS_ARCHIVE, REQUIRED, renderSetup, prepareInstaller };
if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});