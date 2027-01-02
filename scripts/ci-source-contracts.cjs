'use strict';

// Source-contract CI: no npm lifecycle scripts, FFmpeg/Electron, network or real media.
// Process tests include bounded owned Node helpers; no application is launched.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const shared = [
  'tests/encode-entry-controls.test.cjs',
  'tests/media.test.cjs',
  'tests/container-clock.test.cjs',
  'tests/remux-contract.test.cjs',
  'tests/remux-validation.test.cjs',
  'tests/operation-resource-budget.test.cjs',
  'tests/workspace-capacity.test.cjs',
  'tests/workspace-coordinator.test.cjs',
  'tests/locale.test.cjs',
  'tests/language-settings.test.cjs',
  'tests/batch-result-history.test.cjs',
  'tests/remux-obs-copy.test.cjs',
  'tests/workspace-storage-monitor.test.cjs',
  'tests/workspace-tool-pool.test.cjs',
  // Portable checks of recorded evidence; these tests never invoke their native labs.
  'tests/q2f-precision-aac-clock.test.cjs',
  'tests/q2l-multiaudio-copy.test.cjs',
  'tests/q2n-clock-pair.test.cjs',
  'tests/appearance.test.cjs',
  'tests/ui-workbench.test.cjs',
  'tests/app-settings.test.cjs',
  'tests/main-lifecycle.test.cjs',
  'tests/process-runner.test.cjs',
  'tests/completed-output-retention.test.cjs',
  'tests/output-access.test.cjs',
  'tests/windows-adapters.test.cjs',
  // The Windows runner compiles the transaction against temporary fixture
  // files and fake registration, without installing or launching the app.
  'tests/windows-installer.test.cjs',
  'tests/windows-setup-update.test.cjs',
  'tests/windows-ffmpeg-startup.test.cjs',
  'tests/windows-hosted-archive-check.test.cjs',
  'tests/windows-hosted-diagnostics.test.cjs',
];
// Keep POSIX paths, descriptor custody and the temporary shell launcher on
// Linux. The launcher fixture uses a short-lived shell stub, never Electron.
const linux = [
  'tests/linux-ordinary-service.test.cjs',
  'tests/linux-mov-qualification.test.cjs',
  'tests/linux-product-remux-service.test.cjs',
  'tests/aac-range-qualification.test.cjs',
  'tests/aac-range-binding.test.cjs',
  'tests/linux-unified-service.test.cjs',
  'linux-blue/ui-policy.test.cjs',
  'tests/linux-runtime-staging.test.cjs',
  'tests/linux-product-proposal.test.cjs',
  'tests/linux-ordinary-shell.test.cjs',
  'tests/linux-product-remux-shell.test.cjs',
  'tests/linux-unified-shell.test.cjs',
  'tests/linux-remux-acquisition.test.cjs',
  'tests/linux-candidate-launcher.test.cjs',
  'tests/linux-product-mp3-source.test.cjs',
  'tests/linux-two-aac-custody.test.cjs',
];

function run(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: root, stdio: 'inherit', windowsHide: true, timeout: 120000,
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(1);
}

// Enumerate explicitly scoped source folders, without following links or shell globs.
function sourceFiles(relative) {
  return fs.readdirSync(path.join(root, relative), { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(?:cjs|js)$/.test(entry.name))
    .map(entry => path.posix.join(relative, entry.name)).sort();
}
const files = ['main.js', 'preload.js', 'scripts/ci-source-contracts.cjs',
  'scripts/build-windows-installer.cjs', ...sourceFiles('scripts/windows-setup'),
  ...sourceFiles('src'), ...sourceFiles('ui'), ...sourceFiles('linux-blue')];
console.log(`Node ${process.version}; platform ${process.platform}; syntax files ${files.length}`);
for (const file of files) run(['--check', file]);
console.log('Shared unit contracts: media settings/argv, container clocks, remux assessment and validation, resource forecasts and portable timing/track evidence, appearance, app settings, main shutdown, process cancellation/closure, completed-output retention/access, and injected Windows adapter/archive/startup safeguards.');
run(['--test', ...shared]);
run(['--test', '--test-name-pattern=^(a late collision |an unconfirmed saved name |main composition passes the check )',
  'tests/encoder-service.test.cjs', 'tests/vendor-capabilities-service.test.cjs']);
if (process.platform === 'linux') {
  console.log('Additional Linux UI admission-policy, inert staging and internal-product composition unit contracts.');
  run(['--test', ...linux]);
} else {
  console.log('Linux-only admission-policy suite not selected on this platform.');
}
console.log('PASS: selected source contracts only. No full regression, Electron launch, real FFmpeg, GPU, packaging or release qualification.');
