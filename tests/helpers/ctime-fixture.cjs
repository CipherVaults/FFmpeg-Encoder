'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function withCtimeOnlyChange(file, verify) {
  const original = await fs.stat(file, { bigint: true });
  const mode = Number(original.mode & 0o777n);
  // Windows chmod exposes the read-only attribute; execute alone leaves ctime unchanged.
  const change = async () => {
    await fs.chmod(file, mode ^ (process.platform === 'win32' ? 0o222 : 0o100));
    const changed = await fs.stat(file, { bigint: true });
    assert.notEqual(changed.ctimeNs, original.ctimeNs);
    assert.equal(changed.mtimeNs, original.mtimeNs);
  };
  try {
    await verify(change);
  } finally {
    await fs.chmod(file, mode);
  }
}

module.exports = { withCtimeOnlyChange };
