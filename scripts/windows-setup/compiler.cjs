'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { hashFile } = require('../build-portable.cjs');

const sources = ['Images.cs', 'WindowsState.cs', 'Transaction.cs', 'Upgrade.cs'];
const compiler = () => path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

function compilerArgs(out, extra = []) {
  const framework = path.dirname(compiler());
  return ['/nologo', '/noconfig', '/target:winexe', '/platform:x64', '/optimize+', '/warn:4', '/warnaserror+', '/nostdlib+',
    ...['mscorlib', 'System', 'System.Core'].map(f => '/reference:' + path.join(framework, f + '.dll')),
    '/resource:' + path.join(out, 'releases.tsv') + ',releases', '/out:' + path.join(out, 'Upgrade.exe'),
    ...sources.map(f => path.join(__dirname, f)), ...extra];
}

async function compileUpgrade(out, prepared) {
  const files = [...sources.map(f => path.join(__dirname, f)), __filename,
    path.join(__dirname, 'pages.cjs'), path.join(__dirname, 'catalog.cjs'),
    path.join(__dirname, '..', 'build-windows-installer.cjs'), compiler(),
    path.join(out, 'setup.nsi'), path.join(out, 'releases.tsv')];
  const pins = async () => Promise.all(files.map(async f => ({ file: path.basename(f), ...await hashFile(f) })));
  assert.equal(await fs.readFile(path.join(out, 'releases.tsv'), 'utf8'), prepared.catalog);
  assert.equal(await fs.readFile(path.join(out, 'setup.nsi'), 'utf8'), prepared.script);
  const inputs = await pins();
  const log = await promisify(execFile)(compiler(), compilerArgs(out), { cwd: out, windowsHide: true, timeout: 60000 });
  await fs.writeFile(path.join(out, 'helper-compiler.log'), log.stdout + log.stderr, { flag: 'wx' });
  const helper = path.join(out, 'Upgrade.exe');
  const receipt = { inputs, exe: await hashFile(helper) };
  return { receipt, async verify() {
    assert.deepEqual(await pins(), inputs, 'Setup inputs changed during compilation.');
    assert.deepEqual(await hashFile(helper), receipt.exe, 'Update helper changed during compilation.');
  } };
}

module.exports = { compileUpgrade, compiler, compilerArgs };
