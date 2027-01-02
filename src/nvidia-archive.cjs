'use strict';

// The production recipe trials and jobs use FFmpeg's default NVIDIA adapter.
// Until a distinct CUDA device can be mapped and verified end to end, an
// ambiguous adapter list must never be presented as a checked GPU.
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { parseNvidiaObservation } = require('./operation-runtime.cjs');
const { ToolError } = require('./process-runner.cjs');

const reasons = Object.freeze({
  ambiguous: 'Ada / Blackwell needs one verified NVIDIA GPU. More than one was found.',
  missing: 'The NVIDIA model and driver could not be verified. Standard settings are still available on supported encoders.',
  generation: 'This NVIDIA GPU is outside the verified Ada / Blackwell families.',
  changed: 'The NVIDIA GPU or driver changed. Restart the app to check it again.',
});

function readDevice(stdout) {
  if (typeof stdout !== 'string' || !stdout.trim() || Buffer.byteLength(stdout) > 65536) return { issue: 'missing' };
  const rows = stdout.trim().split(/\r?\n/);
  if (rows.length !== 1) return { issue: 'ambiguous' };
  const columns = rows[0].split(',').map(s => s.trim());
  if (columns.length !== 4) return { issue: 'missing' };
  const [uuid, driver, name, sm] = columns;
  if (!/^NVIDIA (?:GeForce |RTX |[A-Z])[A-Za-z0-9 ._-]{1,76}$/.test(name)) return { issue: 'missing' };
  let observation;
  try { observation = parseNvidiaObservation([uuid, driver].join(',')); }
  catch { return { issue: 'missing' }; }
  // Keep unknown/future generations and non-RTX boards out of this preset,
  // even if a particular encoder happened to accept its options.
  const family = sm === '8.9' && /^NVIDIA (?:GeForce RTX 40\d\d\b|RTX .*Ada\b)/.test(name) ? 'Ada'
    : sm === '12.0' && /^NVIDIA (?:GeForce RTX 50\d\d\b|RTX .*Blackwell\b)/.test(name) ? 'Blackwell' : null;
  if (!family) return { issue: 'generation', name, driver };
  return { name, driver, family, identity: observation.adapterIdentity };
}

async function observe(signal) {
  const executable = path.join(process.env.SystemRoot, 'System32', 'nvidia-smi.exe');
  const { stdout, stderr } = await promisify(execFile)(executable,
    ['--query-gpu=uuid,driver_version,name,compute_cap', '--format=csv,noheader,nounits'],
    { windowsHide: true, timeout: 10000, maxBuffer: 65536, signal });
  return stderr?.trim() ? '' : stdout;
}

function same(a, b) {
  return a && b && !a.issue && !b.issue && a.identity === b.identity && a.driver === b.driver
    && a.name === b.name && a.family === b.family;
}

function bindArchiveDevice(check, query = observe) {
  let selected = null;
  async function current(signal) {
    try {
      const raw = await query(signal);
      if (signal?.aborted) throw new ToolError('CANCELLED', 'Device check cancelled.');
      return readDevice(raw);
    } catch {
      if (signal?.aborted) throw new ToolError('CANCELLED', 'Device check cancelled.');
      return { issue: 'missing' };
    }
  }
  return {
    async capabilities(options) {
      selected = null;
      const before = await current(options.signal);
      const result = await check(options);
      const after = before.issue ? before : await current(options.signal);
      if (same(before, after)) selected = after;
      const issue = selected ? null : before.issue || after.issue || 'changed';
      const device = selected ? { name: selected.name, driver: selected.driver, family: selected.family } : null;
      return { ...result, recipes: result.recipes.map(recipe => issue
        ? { ...recipe, available: false, supportedBitDepths: [], reason: reasons[issue], deviceIssue: issue }
        : { ...recipe, device }) };
    },
    // Main-only, read-only advice. A comparison neither refreshes a grant
    // nor sends the adapter identity to the window.
    comparisonDevice() {
      return selected && { adapterIdentity: selected.identity, driverVersion: selected.driver };
    },
    async requireArchiveDevice(signal) {
      const now = await current(signal);
      if (!same(selected, now)) {
        selected = null;
        throw new ToolError('ARCHIVE_DEVICE_CHANGED', reasons.changed);
      }
    },
  };
}

module.exports = { bindArchiveDevice, readDevice };
