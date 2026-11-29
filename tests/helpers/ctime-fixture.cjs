'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { setTimeout: wait } = require('node:timers/promises');

async function withCtimeOnlyChange(file, verify) {
  const original = await fs.stat(file, { bigint: true });
  const originalBytes = await fs.readFile(file);
  const mode = Number(original.mode & 0o777n);
  // On Windows, chmod changes the read-only attribute. Alternate modes to
  // issue a real metadata change if the first shares the original clock tick.
  const toggle = process.platform === 'win32' ? 0o222 : 0o100;
  const change = async () => {
    let currentMode = mode;
    for (const intervalMs of [32, 64, 128]) {
      await wait(intervalMs);
      currentMode ^= toggle;
      await fs.chmod(file, currentMode);
      const changed = await fs.stat(file, { bigint: true });
      for (const key of ['dev', 'ino', 'size', 'nlink', 'birthtimeNs', 'mtimeNs']) {
        assert.equal(changed[key], original[key], key);
      }
      if (changed.ctimeNs !== original.ctimeNs) {
        assert.deepEqual(await fs.readFile(file), originalBytes);
        return;
      }
    }
    assert.fail('The fixture did not observe a ctime-only change after three metadata transitions.');
  };
  try {
    await verify(change);
  } finally {
    await fs.chmod(file, mode);
  }
}

module.exports = { withCtimeOnlyChange };
