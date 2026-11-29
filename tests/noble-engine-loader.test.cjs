'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkNobleEngineLoader, FILES } = require('../scripts/check-noble-engine-loader.cjs');

const ABI_DIR = '/lib/x86_64-linux-gnu/';
const CANONICAL_DIR = '/usr/lib/x86_64-linux-gnu/';
const INTERPRETER = '/lib64/ld-linux-x86-64.so.2';
const SONAMES = ['libc.so.6', 'libm.so.6', 'libmvec.so.1', 'libgcc_s.so.1', 'libstdc++.so.6'];
const capture = stdout => ({ exitCode: 0, stdout, stderr: '' });

function fixture() {
  const libraries = Object.fromEntries(SONAMES.map(name => [name,
    { sonamePath: ABI_DIR + name, path: CANONICAL_DIR + name, size: 8, sha256: 'a'.repeat(64) }]));
  libraries['libstdc++.so.6'].path += '.0.33';
  libraries['libmvec.so.1'].size = 1018144;
  libraries['libmvec.so.1'].sha256 = '0d658201b7db51447c7b860f3d9eddb04017439955f7b13d28541d609012c32d';
  libraries['ld-linux-x86-64.so.2'] = {
    sonamePath: INTERPRETER, path: CANONICAL_DIR + 'ld-linux-x86-64.so.2', size: 10, sha256: 'b'.repeat(64),
  };
  const entries = [
    '  linux-vdso.so.1 (0x0123)',
    ...SONAMES.map(name => '  ' + name + ' => ' + ABI_DIR + name + ' (0x2345)'),
    '  ' + INTERPRETER + ' (0x3456)',
  ];
  const tool = {
    elfHeader: capture([
      'ELF Header:',
      '  Class:                             ELF64',
      "  Data:                              2's complement, little endian",
      '  Machine:                           Advanced Micro Devices X86-64',
    ].join('\n')),
    programHeaders: capture([
      'Program Headers:',
      '  INTERP         0x000318 0x0000000000000318 0x0000000000000318 0x00001c 0x00001c R 0x1',
      '      [Requesting program interpreter: ' + INTERPRETER + ']',
      '  GNU_STACK      0x000000 0x0000000000000000 0x0000000000000000 0x000000 0x000000 RW 0x10',
    ].join('\n')),
    dynamic: capture([
      'Dynamic section at offset 0xb2f0 contains 5 entries:',
      '  Tag        Type                         Name/Value',
      ' 0x0000000000000001 (NEEDED)             Shared library: [libm.so.6]',
      ' 0x0000000000000001 (NEEDED)             Shared library: [libc.so.6]',
      ' 0x000000006fffffff (VERNEEDNUM)          2',
      ' 0x000000006ffffffb (FLAGS_1)             Flags: PIE',
      ' 0x0000000000000000 (NULL)               0x0',
    ].join('\n')),
    versionNeeds: capture([
      "Version needs section '.gnu.version_r' contains 2 entries:",
      ' Addr: 0x000000000000d400  Offset: 0x00d400  Link: 7 (.dynstr)',
      '  000000: Version: 1  File: libm.so.6  Cnt: 1',
      '  0x0010:   Name: GLIBC_2.29  Flags: none  Version: 3',
      '  0x0020: Version: 1  File: libc.so.6  Cnt: 2',
      '  0x0030:   Name: GLIBC_2.38  Flags: none  Version: 5',
      '  0x0040:   Name: GLIBC_2.2.5  Flags: none  Version: 2',
    ].join('\n')),
    loader: capture(entries.join('\r\n') + '\r\n'),
  };
  return {
    version: 1,
    target: { distribution: 'ubuntu', versionId: '24.04', architecture: 'x86_64', provisioningSha256: 'f'.repeat(64) },
    files: { ...FILES },
    tools: { ffmpeg: { ...structuredClone(tool), binarySha256: FILES.ffmpeg },
      ffprobe: { ...structuredClone(tool), binarySha256: FILES.ffprobe } },
    libraries,
  };
}

test('checks the pair and distinguishes direct requirements from the Noble loader closure', () => {
  const receipt = fixture();
  const checked = checkNobleEngineLoader(receipt);
  assert.equal(checked.status, 'checked-noble-loader-receipt');
  for (const tool of Object.values(checked.tools)) {
    assert.deepEqual(tool.directDependencies, ['libm.so.6', 'libc.so.6']);
    assert.equal(tool.resolved['libmvec.so.1'], ABI_DIR + 'libmvec.so.1');
    assert.equal(tool.resolved['ld-linux-x86-64.so.2'], INTERPRETER);
    assert.deepEqual(tool.versionNeeds['libc.so.6'], ['GLIBC_2.38', 'GLIBC_2.2.5']);
  }
});

test('the standalone command reads a bounded receipt and reports its checked roles', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'noble-loader-test-'));
  const file = path.join(directory, 'target-loader.json');
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(directory);
  });
  await fs.writeFile(file, JSON.stringify(fixture()), { flag: 'wx' });
  const command = path.resolve(__dirname, '../scripts/check-noble-engine-loader.cjs');
  const result = JSON.parse(execFileSync(process.execPath, [command, file], { encoding: 'utf8', timeout: 5000 }));
  assert.equal(result.status, 'checked-noble-loader-receipt');
  assert.deepEqual(Object.keys(result.tools), ['ffmpeg', 'ffprobe']);
});

const refusalCases = [
  ['different engine bytes', r => { r.files.ffprobe = '3'.repeat(64); }, /handoff digests/],
  ['missing generated input', r => { delete r.files['config.h']; }, /handoff digests/],
  ['different target', r => { r.target.versionId = '22.04'; }, /Noble target/],
  ['missing tool observation', r => { delete r.tools.ffprobe; }, /Both engine/],
  ['other executable observation', r => { r.tools.ffprobe = r.tools.ffmpeg; }, /different executable/],
  ['foreign ELF architecture', r => { const x = r.tools.ffprobe.elfHeader; x.stdout = x.stdout.replace('Advanced Micro Devices X86-64', 'AArch64'); }, /ELF Machine/],
  ['different interpreter', r => { const x = r.tools.ffprobe.programHeaders; x.stdout = x.stdout.replace(INTERPRETER, '/lib64/foreign.so'); }, /program interpreter/],
  ['executable stack', r => { const x = r.tools.ffprobe.programHeaders; x.stdout = x.stdout.replace(' RW ', ' RWE '); }, /non-executable GNU stack/],
  ['runtime search path', r => { const x = r.tools.ffprobe.dynamic; x.stdout = x.stdout.replace('(FLAGS_1)', '(RUNPATH)'); }, /dynamic search path/],
  ['incomplete dynamic table', r => { const x = r.tools.ffprobe.dynamic; x.stdout = x.stdout.replace('contains 5', 'contains 6'); }, /Incomplete dynamic/],
  ['early end of dynamic table', r => { const x = r.tools.ffprobe.dynamic; x.stdout = x.stdout.replace('(FLAGS_1)', '(NULL)'); }, /Incomplete dynamic/],
  ['unsupported direct dependency', r => { const x = r.tools.ffprobe.dynamic; x.stdout = x.stdout.replace('libm.so.6', 'libatomic.so.1'); }, /direct dependency/],
  ['truncated version needs', r => { const x = r.tools.ffprobe.versionNeeds; x.stdout = x.stdout.split('\n').slice(0, -1).join('\n'); }, /Truncated version/],
  ['newer GLIBC requirement', r => { const x = r.tools.ffprobe.versionNeeds; x.stdout = x.stdout.replace('GLIBC_2.2.5', 'GLIBC_2.39'); }, /GLIBC ceiling/],
  ['readelf warning despite successful exit', r => { r.tools.ffprobe.versionNeeds.stderr = 'readelf: Warning: invalid version link\n'; }, /Version needs did not finish cleanly/],
  ['readelf exit failure with plausible stdout', r => { r.tools.ffprobe.dynamic.exitCode = 1; }, /Dynamic section did not finish cleanly/],
  ['loader error even with stdout', r => { r.tools.ffprobe.loader.stderr = 'version not found'; }, /Loader did not finish cleanly/],
  ['different library root', r => { r.tools.ffprobe.loader.stdout = r.tools.ffprobe.loader.stdout.replace(ABI_DIR + 'libm.so.6', '/opt/libm.so.6'); }, /resolved library/],
  ['duplicated library', r => { r.tools.ffprobe.loader.stdout = r.tools.ffprobe.loader.stdout.replaceAll('libm.so.6', 'libc.so.6'); }, /duplicate resolved library/],
  ['incomplete library seal', r => { delete r.libraries['libgcc_s.so.1']; }, /library identity set/],
  ['wrong alias seal', r => { r.libraries['libc.so.6'].sonamePath = '/usr/lib/x86_64-linux-gnu/libc.so.6'; }, /different loader path/],
  ['unrecognized alias target', r => { r.libraries['libc.so.6'].path = CANONICAL_DIR + 'libm.so.6'; }, /different soname/],
  ['different held libmvec', r => { r.libraries['libmvec.so.1'].sha256 = 'b'.repeat(64); }, /libmvec bytes/],
  ['impossible held libmvec size', r => { r.libraries['libmvec.so.1'].size--; }, /libmvec bytes/],
];

for (const [name, mutate, reason] of refusalCases) {
  test('refuses ' + name, () => {
    const receipt = fixture();
    mutate(receipt);
    assert.throws(() => checkNobleEngineLoader(receipt), reason);
  });
}
