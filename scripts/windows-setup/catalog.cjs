'use strict';

// Only the regular, per-user Windows family participates. Release order is
// checked at build time. Runtime discovery requires a full manifest match.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { packageManifest } = require('../build-portable.cjs');

function rank(version) {
  const parts = /^0\.7\.(0|[1-9]\d{0,3})(?:-(alpha|beta|rc)\.([1-9]\d{0,3}))?$/.exec(version);
  assert(parts, 'Expected a regular 0.7 release version.');
  const [, patch, channel = 'stable', counter = '0'] = parts;
  return Number(patch) * 40000 + ['alpha', 'beta', 'rc', 'stable'].indexOf(channel) * 10000 + Number(counter);
}

function readManifest(version) {
  rank(version); // Reject paths before reading a versioned resource.
  const raw = fs.readFileSync(path.join(__dirname, version + '.tsv'), 'utf8');
  const rows = raw.trimEnd().split('\n').map(line => {
    const [name, size, sha256] = line.split('\t');
    return { path: name, sizeBytes: Number(size), sha256 };
  });
  const manifest = packageManifest(rows);
  assert.equal(manifest.canonical, raw, 'Expected the original UTF-8 LF installer inventory.');
  return manifest;
}

function upgradeCatalog({ version, product, rows }, previous = require('./previous.json')) {
  const current = packageManifest(rows);
  const target = rank(version);
  const releases = new Set([version]);
  const hashes = new Set([current.sha256]);
  const digest = /^[0-9a-f]{64}$/;
  function encode(v, label, manifest, uninstaller, displayIcon) {
    assert(/^FFmpeg Encoder 0\.7(?:[ .][A-Za-z0-9]+)*$/.test(label) && label.length <= 64);
    assert.equal(typeof displayIcon, 'boolean');
    assert(/^FFmpeg Encoder\.exe\t/m.test(manifest.canonical));
    return [v, label, manifest.sha256, uninstaller, Number(displayIcon), manifest.files].join('\t')
      + '\n' + manifest.canonical;
  }
  let text = encode(version, product, current, '-', true);
  assert(Array.isArray(previous) && previous.length, 'The supported upgrade history must be explicit.');
  for (const entry of previous) {
    assert(rank(entry.version) < target, 'Setup can only upgrade older versions.');
    assert(!releases.has(entry.version) && !hashes.has(entry.payload), 'Duplicate upgrade identity.');
    assert(digest.test(entry.uninstaller) && digest.test(entry.payload), 'Missing release hashes.');
    const prior = readManifest(entry.version);
    assert.equal(prior.sha256, entry.payload, 'Older payload must match its release receipt.');
    text += encode(entry.version, entry.product, prior, entry.uninstaller, entry.displayIcon);
    hashes.add(entry.payload);
    releases.add(entry.version);
  }
  return text;
}

module.exports = { upgradeCatalog, rank, readManifest };
