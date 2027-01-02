'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { promisify } = require('node:util');
const { packageManifest } = require('../scripts/build-portable.cjs');
const { APP, PRODUCT, VERSION, REQUIRED } = require('../scripts/build-windows-installer.cjs');
const { upgradeCatalog, readManifest, rank } = require('../scripts/windows-setup/catalog.cjs');
const { compiler, compilerArgs } = require('../scripts/windows-setup/compiler.cjs');
const history = require('../scripts/windows-setup/previous.json');

const sha = str => createHash('sha256').update(str).digest('hex');
function fixture(names, text) {
  return [...names].sort().map(name => {
    const body = name === 'keep' ? 'shared' : text;
    return { path: name, sha256: sha(body), sizeBytes: Buffer.byteLength(body) };
  });
}

test('the original Candidate and published Beta 2 remain direct upgrade sources', () => {
  const current = { version: VERSION, product: PRODUCT, rows: fixture(REQUIRED, VERSION) };
  const list = upgradeCatalog(current);
  assert(list.startsWith(VERSION + '\t' + PRODUCT + '\t'));
  for (const [version, digest] of [
    ['0.7.0-alpha.1', 'df4ad25b4283bdb79ded1f142cf459ab3b1e8157cc90d624b74456ee91a7a6b0'],
    ['0.7.0-beta.2', '7eec4ca2b5c4e1644546bb7ab0b953a76f4ef8663c734595523b7e7c3df3c914'],
  ]) {
    const manifest = readManifest(version);
    assert.equal(manifest.sha256, digest);
    assert.equal(manifest.files, 101);
    assert(list.includes('\t' + digest + '\t'));
    assert(list.includes(manifest.canonical));
    assert(history.some(row => row.version === version && row.payload === digest));
  }
  for (const previous of [[], [history[1], history[1]], [{ ...history[1], version: VERSION }],
    [{ ...history[1], product: '../escape' }], [{ ...history[1], payload: sha('other') }],
    [{ ...history[1], uninstaller: '-' }], [{ ...history[0], version: '0.6.0-beta.1' }]]) {
    assert.throws(() => upgradeCatalog(current, previous));
  }
});

test('upgrade order is numeric and scoped to one regular 0.7 family', () => {
  const versions = ['0.7.0-alpha.1', '0.7.0-beta.2', '0.7.0-beta.10', '0.7.0-rc.1', '0.7.0', '0.7.1-alpha.1'];
  for (let i = 1; i < versions.length; i++) assert(rank(versions[i - 1]) < rank(versions[i]));
  for (const version of ['0.7.0-beta.0', '0.7.0-beta.01', '0.8.0', '0.6.0', '0.7.0/../../x']) assert.throws(() => rank(version));
});

test('Windows updater restores files after injected failures and recovers interrupted commits',
  { skip: process.platform !== 'win32' }, async t => {
    const run = promisify(execFile);
    const base = await fs.realpath(os.tmpdir());
    const cwd = await fs.mkdtemp(path.join(base, 'setup-update-test-'));
    t.after(async () => {
      assert.equal(await fs.realpath(cwd), cwd);
      assert.equal(path.dirname(cwd), base);
      assert(path.basename(cwd).startsWith('setup-update-test-'));
      await fs.rm(cwd, { recursive: true });
    });
    const resource = (version, member) => {
      const files = fixture([APP, 'keep', 'ui/view', member], version);
      const m = packageManifest(files);
      return [version, 'Test ' + version, m.sha256, sha(version), 1, m.files].join('\t') + '\n' + m.canonical;
    };
    await fs.writeFile(path.join(cwd, 'releases.tsv'), resource('2', 'added/file') + resource('1', 'removed/file'), { flag: 'wx' });
    const options = { cwd, windowsHide: true, timeout: 45000 };
    const tests = path.join(__dirname, 'fixtures', 'setup-upgrade', 'TransactionTests.cs');
    await run(compiler(), compilerArgs(cwd, ['/main:EncoderSetup.Tests', tests]), options);
    try { await run(path.join(cwd, 'Upgrade.exe'), [], options); }
    catch (error) {
      const failure = await fs.readFile(path.join(cwd, 'failure.txt'), 'utf8').catch(() => '');
      if (failure) assert.fail(failure);
      throw error;
    }
    assert.deepEqual((await fs.readFile(path.join(cwd, 'result.txt'), 'utf8')).trim().split('\n'),
      ['normal', 'beforeMove', 'lateFailure', 'interrupted', 'tampered', 'commitInterrupted', 'borrowed', 'changed']);
  });
