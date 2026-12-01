'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { WorkspaceToolPool } = require('../src/workspace-tool-pool.cjs');

function fixture() {
  const started = [];
  const pending = new Map();
  const pool = new WorkspaceToolPool(executable => new Promise(resolve => {
    started.push(executable);
    pending.set(executable, resolve);
  }));
  return { pool, started, closeChild: name => pending.get(name)?.() };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('real runner promises occupy at most three shared and two per-lane slots', async () => {
  const { pool, started, closeChild } = fixture();
  const encode = pool.runner('encode'), remux = pool.runner('remux');
  const running = [encode('e1', []), remux('r1', []), remux('r2', []), remux('r3', []), encode('e2', [])];
  await tick();
  assert.deepEqual(started, ['e1', 'r1', 'r2']);
  closeChild('e1'); await tick();
  assert.deepEqual(started, ['e1', 'r1', 'r2', 'e2']);
  closeChild('r1'); await tick();
  assert.deepEqual(started, ['e1', 'r1', 'r2', 'e2', 'r3']);
  closeChild('r2'); closeChild('r3'); closeChild('e2');
  await Promise.all(running);
  await pool.close();
});

test('queued AbortSignal never starts a tool and close awaits all active owners', async () => {
  const { pool, started, closeChild } = fixture();
  const run = pool.runner('encode');
  const gate = new AbortController();
  const first = run('e1', []), second = run('e2', []);
  const queued = run('e3', [], { signal: gate.signal });
  gate.abort();
  await assert.rejects(queued, { code: 'CANCELLED' });
  await tick();
  const waiting = run('e4', []);
  let complete = false;
  const drain = pool.close().then(() => { complete = true; });
  await assert.rejects(waiting, { code: 'SHUTTING_DOWN' });
  await assert.rejects(run('e5', []), { code: 'SHUTTING_DOWN' });
  assert.deepEqual(started, ['e1', 'e2']);
  closeChild('e1'); await first;
  assert.equal(complete, false);
  closeChild('e2'); await second; await drain;
  assert.equal(complete, true);
});

