'use strict';

// Checks evidence captured after the private intake and target setup. This
// command reads one receipt and never runs either binary or changes policy.
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

const FILES = Object.freeze({
  ffmpeg: '0bda40fd4ce5f39321f5aa5a69a1aba42ce72a8fa246470777c3153d62d15dc0',
  ffprobe: '97fba1d88bb8bbec6d3cc85aa2597075a676fb25413d24b3a9489c09452b9383',
  'config.h': '0a26d4c4c1bcf77f08538e37949e802ffe799fc9daffd086ed3d883c149b63ac',
  'config_components.h': '7bcb9414b8567de14f87954d96bdda3f3bfe9f784105fddea369c8dbe37eeafb',
  'ffbuild/config.mak': 'db4c32f7cf89ea37726e1be512a9c9d2bfdae6347b4c20e91adb959a2bb5ebc8',
});
const LIBRARIES = Object.freeze(['libc.so.6', 'libm.so.6', 'libmvec.so.1', 'libgcc_s.so.1', 'libstdc++.so.6']);
const INTERPRETER = '/lib64/ld-linux-x86-64.so.2';
const LOADER = 'ld-linux-x86-64.so.2';
const MAX_RECEIPT_BYTES = 256 * 1024;
const SHA256 = /^[a-f0-9]{64}$/;

function requireFields(record, fields, label) {
  assert.ok(record && typeof record === 'object' && !Array.isArray(record), label);
  assert.deepEqual(Object.keys(record).sort(), [...fields].sort(), label);
}

function readLines(text, label) {
  assert.ok(typeof text === 'string' && text.length > 0 && text.length <= MAX_RECEIPT_BYTES
    && /^[\t\r\n -~]+$/.test(text), label + ' must be bounded C-locale text.');
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function successfulOutput(capture, label) {
  requireFields(capture, ['exitCode', 'stdout', 'stderr'], 'Incomplete ' + label + ' capture.');
  assert.ok(capture.exitCode === 0 && capture.stderr === '', label + ' did not finish cleanly.');
  return capture.stdout;
}

function checkProgramHeaders(header, program) {
  const elf = readLines(header, 'ELF header');
  for (const [field, expected] of [['Class', 'ELF64'], ['Data', "2's complement, little endian"],
    ['Machine', 'Advanced Micro Devices X86-64']]) {
    assert.deepEqual(elf.filter(line => line.startsWith(field + ':')).map(line => line.split(':')[1].trim()),
      [expected], 'Unexpected ELF ' + field + '.');
  }
  const lines = readLines(program, 'Program headers');
  assert.deepEqual(lines.filter(line => line.startsWith('[Requesting program interpreter:')),
    ['[Requesting program interpreter: ' + INTERPRETER + ']'], 'Unexpected program interpreter.');
  assert.equal(lines.filter(line => /^INTERP\s/.test(line)).length, 1, 'Expected one ELF interpreter segment.');
  const stacks = lines.filter(line => /^GNU_STACK\b/.test(line));
  assert.ok(stacks.length === 1 && /^GNU_STACK(?:\s+0x[0-9a-f]+){5}\s+RW\s+0x[0-9a-f]+$/i.test(stacks[0]),
    'Expected exactly one readable, writable, non-executable GNU stack.');
}

function readDynamic(text) {
  const lines = readLines(text, 'Dynamic section');
  const header = /^Dynamic section at offset 0x[0-9a-f]+ contains (\d+) entries:$/.exec(lines[0]);
  const rows = lines.slice(2).map(line => /^0x[0-9a-f]+\s+\(([A-Z0-9_]+)\)(?:\s+(.+))?$/.exec(line));
  assert.ok(header && /^Tag\s+Type\s+Name\/Value$/.test(lines[1]) && rows.length === Number(header[1])
    && rows.every(Boolean) && rows.at(-1)?.[1] === 'NULL' && rows.slice(0, -1).every(row => row[1] !== 'NULL'),
  'Incomplete dynamic section.');
  assert.ok(rows.every(row => !['RPATH', 'RUNPATH', 'AUDIT', 'DEPAUDIT', 'FILTER', 'AUXILIARY'].includes(row[1])),
    'Unexpected dynamic search path or loading directive.');
  const needed = rows.filter(row => row[1] === 'NEEDED').map(row => /^Shared library: \[([^\]]+)\]$/.exec(row[2])?.[1]);
  assert.ok(needed.length >= 2 && new Set(needed).size === needed.length && needed.every(name => LIBRARIES.includes(name)),
    'Unexpected or duplicate direct dependency.');
  const count = rows.filter(row => row[1] === 'VERNEEDNUM').map(row => row[2]);
  assert.ok(count.length === 1 && /^[1-9]\d*$/.test(count[0]) && Number(count[0]) <= needed.length,
    'Missing complete version-needs count.');
  return { needed, versionFiles: Number(count[0]) };
}

function readVersionNeeds(text, dynamic) {
  const lines = readLines(text, 'Version needs');
  const start = lines.findIndex(line => /^Version needs section '\.gnu\.version_r' contains \d+ entr(?:y|ies):$/.test(line));
  const header = /^Version needs section '\.gnu\.version_r' contains (\d+) entr(?:y|ies):$/.exec(lines[start]);
  assert.ok(header && Number(header[1]) === dynamic.versionFiles && /^Addr:\s+0x[0-9a-f]+\s+Offset:/.test(lines[start + 1]),
    'Version needs must include the complete dependency table.');
  const dependencies = new Map();
  let group;
  for (const line of lines.slice(start + 2)) {
    const library = /^(?:0x)?[0-9a-f]+:\s+Version: 1\s+File: (\S+)\s+Cnt: ([1-9]\d*)$/.exec(line);
    if (library) {
      const [, name, count] = library;
      assert.ok(dynamic.needed.includes(name) && !dependencies.has(name), 'Unexpected or duplicate version dependency.');
      group = { count: Number(count), versions: [] };
      dependencies.set(name, group);
    } else {
      const entry = /^(?:0x)?[0-9a-f]+:\s+Name: ((?:GLIBCXX|GLIBC|CXXABI|GCC)_[0-9]+(?:\.[0-9]+)+)\s+Flags:\s+none\s+Version:\s+[1-9]\d*$/.exec(line);
      assert.ok(group && entry && !group.versions.includes(entry[1]), 'Unexpected or duplicate version requirement.');
      group.versions.push(entry[1]);
    }
  }
  assert.ok(dependencies.size === dynamic.versionFiles && [...dependencies.values()].every(row => row.count === row.versions.length),
    'Truncated version requirements.');
  const versions = [...dependencies.values()].flatMap(group => group.versions);
  const glibc = versions.filter(name => name.startsWith('GLIBC_')).map(name => name.slice(6).split('.').map(Number));
  assert.ok(glibc.some(parts => parts.join('.') === '2.38')
    && glibc.every(([major, minor, patch = 0, ...extra]) => !extra.length && major === 2 && (minor < 38 || minor === 38 && patch === 0)),
  'The observed GLIBC ceiling must match the paired Noble build.');
  return Object.fromEntries([...dependencies].map(([name, row]) => [name, row.versions]));
}

function readLoader(text) {
  const lines = readLines(text, 'Loader listing');
  assert.equal(lines.length, LIBRARIES.length + 2, 'Incomplete loader closure.');
  const addresses = /\s+\(0x[0-9a-f]+\)$/;
  const entries = lines.map(line => {
    assert.match(line, addresses, 'Unresolved or malformed loader entry.');
    return line.replace(addresses, '');
  });
  assert.equal(entries.filter(item => item === 'linux-vdso.so.1').length, 1);
  assert.equal(entries.filter(item => item === INTERPRETER).length, 1);
  const resolved = new Map([[LOADER, INTERPRETER]]);
  for (const row of entries.filter(item => item !== 'linux-vdso.so.1' && item !== INTERPRETER)) {
    const match = /^(\S+)\s+=>\s+(\/\S+)$/.exec(row);
    assert.ok(match, 'Unexpected loader entry.');
    const [, name, location] = match;
    assert.ok(LIBRARIES.includes(name) && !resolved.has(name)
      && ['/lib', '/usr/lib'].some(dir => location === dir + '/x86_64-linux-gnu/' + name),
    'Unexpected or duplicate resolved library.');
    resolved.set(name, location);
  }
  return resolved;
}

function libraryEvidence(rows, resolved) {
  const names = [...LIBRARIES, LOADER];
  requireFields(rows, names, 'Complete measured library identity set required.');
  for (const name of names) {
    const row = rows[name];
    requireFields(row, ['sonamePath', 'path', 'size', 'sha256'], 'Incomplete library identity.');
    assert.equal(row.sonamePath, resolved.get(name), 'Library identity belongs to a different loader path.');
    assert.ok(typeof row.path === 'string'
      && /^\/(?:usr\/)?lib\/x86_64-linux-gnu\/[A-Za-z0-9._+-]+$/.test(row.path), 'Unexpected canonical library path.');
    const basename = row.path.split('/').at(-1);
    assert.ok(basename === name || basename.startsWith(name + '.') && /^[0-9]+(?:\.[0-9]+)*$/.test(basename.slice(name.length + 1)),
      'Canonical library identity belongs to a different soname.');
    assert.ok(Number.isSafeInteger(row.size) && row.size > 0 && typeof row.sha256 === 'string' && SHA256.test(row.sha256),
      'Exact measured library size and hash required.');
  }
  assert.equal(new Set(Object.values(rows).map(row => row.path)).size, names.length, 'Library path cannot identify two sonames.');
  assert.ok(rows['libmvec.so.1'].size === 1018144
    && rows['libmvec.so.1'].sha256 === '0d658201b7db51447c7b860f3d9eddb04017439955f7b13d28541d609012c32d',
    'The held libmvec bytes do not match the pinned Noble library.');
}

function checkNobleEngineLoader(receipt) {
  requireFields(receipt, ['version', 'target', 'files', 'tools', 'libraries'], 'Unexpected Noble loader receipt.');
  assert.equal(receipt.version, 1);
  requireFields(receipt.target, ['distribution', 'versionId', 'architecture', 'provisioningSha256'], 'Missing clean-target reference.');
  const { distribution, versionId, architecture, provisioningSha256 } = receipt.target;
  assert.ok(distribution === 'ubuntu' && versionId === '24.04' && architecture === 'x86_64'
    && typeof provisioningSha256 === 'string' && SHA256.test(provisioningSha256), 'Unexpected Noble target or missing provisioning receipt hash.');
  assert.deepEqual(receipt.files, FILES, 'The five engine handoff digests differ from the paired build.');
  requireFields(receipt.tools, ['ffmpeg', 'ffprobe'], 'Both engine observations are required.');
  const checked = {};
  for (const [role, tool] of Object.entries(receipt.tools)) {
    requireFields(tool, ['binarySha256', 'elfHeader', 'programHeaders', 'dynamic', 'versionNeeds', 'loader'], 'Incomplete observation for ' + role + '.');
    assert.equal(tool.binarySha256, FILES[role], 'Observation belongs to a different executable.');
    checkProgramHeaders(successfulOutput(tool.elfHeader, 'ELF header'), successfulOutput(tool.programHeaders, 'Program headers'));
    const dynamic = readDynamic(successfulOutput(tool.dynamic, 'Dynamic section'));
    const versionNeeds = readVersionNeeds(successfulOutput(tool.versionNeeds, 'Version needs'), dynamic);
    const resolved = readLoader(successfulOutput(tool.loader, 'Loader'));
    libraryEvidence(receipt.libraries, resolved);
    checked[role] = { directDependencies: dynamic.needed, versionNeeds, resolved: Object.fromEntries(resolved) };
  }
  return { status: 'checked-noble-loader-receipt', target: receipt.target, files: FILES, tools: checked };
}

if (require.main === module) {
  (async () => {
    assert.equal(process.argv.length, 3, 'Usage: node scripts/check-noble-engine-loader.cjs <receipt.json>');
    const file = await fs.open(process.argv[2], 'r');
    try {
      const stat = await file.stat();
      assert.ok(stat.isFile() && stat.size > 0 && stat.size <= MAX_RECEIPT_BYTES, 'Expected one bounded receipt file.');
      const bytes = Buffer.alloc(stat.size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      const after = await file.stat();
      assert.ok(offset === stat.size && after.size === stat.size && after.mtimeMs === stat.mtimeMs && after.ctimeMs === stat.ctimeMs,
        'Receipt changed during read.');
      console.log(JSON.stringify(checkNobleEngineLoader(JSON.parse(bytes.subarray(0, offset).toString('utf8')))));
    } finally { await file.close(); }
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { checkNobleEngineLoader, FILES };
