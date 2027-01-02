'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { DiagnosticJournal } = require('../src/diagnostics.cjs');
const { BatchResultHistory, EVENTS } = require('../src/batch-result-history.cjs');
const { OutputAccess } = require('../src/output-access.cjs');
const { readSourceIdentity } = require('../src/source-identity.cjs');

test('restart keeps warnings, uncertain saves and retained work separate from ordinary successes', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'batch-outcomes-'));
  const journal = new DiagnosticJournal({ directory, isOwnerAlive: () => false });
  await journal.startSession();
  const history = new BatchResultHistory(journal), record = event => journal.append(event), batchId = randomUUID();
  const outputAccess = { outputId: randomUUID() };
  const items = [
    { status: 'success', outcome: 'saved', elapsedMs: 1234, outputDisposition: { published: true, bytes: 75 } },
    { status: 'success', outcome: 'saved-with-warning', warnings: [{ code: 'REMUX_AAC_SHIFT_VERIFIED', earlierMs: 64,
      message: 'Every audio sample was preserved. Audio moved 64 ms earlier.' }], outputDisposition: { published: true, bytes: 105 } },
    { status: 'failed', outputDisposition: { kind: 'publication-uncertain', published: null, bytes: 50 }, cleanup: { retained: true, file: directory } },
    { status: 'skipped', outputDisposition: { kind: 'retained-completed', published: false, file: directory } },
    { status: 'cancelled', outputDisposition: { kind: 'retained-unverified', published: false, file: directory } },
  ].map((row, index) => ({ id: randomUUID(), outputAccess, name: index + '.mkv', outputName: index + '.mp4',
    summary: { sizeBytes: 100 }, reason: directory, ...row }));
  await history.started(record, { batchId, operation: 'remux', selectedCount: items.length });
  await history.finished(record, { batchId, operation: 'remux', selected: new Set(items.map(row => row.id)),
    phase: 'completed', elapsedSeconds: 3, items });
  const next = new DiagnosticJournal({ directory, isOwnerAlive: () => false });
  await next.startSession();
  const reopened = new BatchResultHistory(next);
  const { result } = await reopened.read({ batchId });
  assert.deepEqual(result.rows.map(row => row.outcome), ['saved', 'saved-with-warning', 'publication-uncertain', 'retained-completed', 'retained-unverified']);
  assert.deepEqual(result.rows[1].notices, ['audio-shift']);
  assert.equal(result.rows[0].elapsedMs, 1234);
  assert.equal(Object.hasOwn(result.rows[1], 'elapsedMs'), false);
  assert.equal(result.rows[1].earlierMs, 64);
  assert.equal(result.rows[2].retained, true);
  assert.equal(result.rows[2].outputName, '2.mp4');
  assert.deepEqual(result.rows.map(row => row.outputBytes), [75, 105, null, null, null]);
  assert.equal(result.rows.some(row => row.outputAccess), false);
  assert.equal(JSON.stringify(result).includes(directory), false);
  assert.equal((await reopened.list()).records[0].reviewCount, 4);
});

test('earlier rows cannot claim known warning details or carry a forged file grant', async () => {
  const batchId = randomUUID(), sessionId = randomUUID();
  const row = { id: randomUUID(), name: 'Older.mp4', outputName: 'Earlier.mkv', status: 'success', selected: true,
    scope: 'full', originalBytes: 100, outputBytes: 80, outputAccess: { outputId: randomUUID() }, outcome: 'saved' };
  const counts = { success: 1, skipped: 0, failed: 0, cancelled: 0, unprocessed: 0, blocked: 0 };
  const events = [
    [EVENTS.start, { operation: 'encode', selectedCount: 1 }],
    [EVENTS.files, { index: 0, rows: [row] }],
    [EVENTS.finish, { phase: 'completed', elapsedSeconds: 7, fileCount: 1, chunkCount: 1, counts }],
  ].map(([reason, context]) => ({ sessionId, batchId, reason, at: 5, context: { schema: 1, ...context } }));
  const history = new BatchResultHistory({ batchResultEvents: async () => ({ events, status: {} }) });
  const { result } = await history.read({ batchId });
  assert.equal(result.rows[0].outcome, 'unknown');
  assert.equal(result.rows[0].outputAccess, undefined);
  assert.equal(result.reviewCount, null);
});

test('typed batches stay grouped after restart without restoring file or process authority', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'batch-results-'));
  const opened = [];
  const output = path.join(directory, 'Owned.mkv');
  await fs.writeFile(output, 'Synthetic identity receipt bytes');
  const file = await fs.realpath(output);
  const access = new OutputAccess({ openPath: async filename => { opened.push(filename); return ''; }, showItemInFolder() {} });
  const outputAccess = await access.issue({ file, identity: await readSourceIdentity(file) });
  const journal = new DiagnosticJournal({ directory, isOwnerAlive: () => false });
  await journal.startSession();
  const first = new BatchResultHistory(journal);
  const record = event => journal.append(event);
  const legacyId = randomUUID(), batchId = randomUUID(), interruptedId = randomUUID();
  await record({ batchId: legacyId, stage: 'session', reason: 'BATCH_FINISHED', context: { elapsedSeconds: 22 } });
  const rows = [
    { id: randomUUID(), status: 'success', name: 'Source.mkv', outputName: file,
      summary: { sizeBytes: 1_200_000 }, outputDisposition: { published: true, bytes: 800_000 }, outputAccess },
    { id: randomUUID(), status: 'success', name: 'nested\\Trimmed.mkv', outputName: 'Trim.mkv',
      summary: { sizeBytes: 20_000_000 }, outputDisposition: { published: true, bytes: 3_000_000 } },
    { id: randomUUID(), status: 'success', name: 'Unmeasured.mkv', outputName: 'Unmeasured out.mkv',
      outputDisposition: { published: true } },
    { id: randomUUID(), status: 'skipped', name: 'Skipped.mkv' },
  ];
  const draft = { files: [
    { fileId: rows[0].id, request: { range: null } },
    { fileId: rows[1].id, request: { range: { startUs: 1, endUs: 2 } } },
  ] };
  const begin = { batchId, operation: 'encode', selectedCount: 3 };
  const finish = { batchId, operation: 'encode', selected: new Set(rows.slice(0, 3).map(row => row.id)),
    phase: 'completed', elapsedSeconds: 61.5, items: rows, draft };
  assert.equal(await first.started(record, begin), true);
  await first.started(record, begin);
  await first.finished(record, finish);
  await first.finished(record, finish);
  await first.started(record, { batchId: interruptedId, operation: 'remux', selectedCount: 1 });
  const live = await first.list();
  assert.deepEqual(live.records.map(row => row.batchId), [batchId]);
  const current = (await first.read({ batchId })).result;
  assert.equal(current.rows[0].outputName, 'Owned.mkv');
  assert.deepEqual(current.rows[0].outputAccess, outputAccess);
  assert.deepEqual(current.rows.map(row => row.scope), ['full', 'trim', 'unknown', 'unknown']);
  assert.deepEqual(current.counts, { success: 3, failed: 0, blocked: 0, skipped: 1, cancelled: 0, unprocessed: 0 });
  assert.equal((await access.action({ ...outputAccess, action: 'open' })).dispatched, true);
  assert.deepEqual(opened, [file]);

  const reopenedJournal = new DiagnosticJournal({ directory, isOwnerAlive: () => false });
  const recovered = await reopenedJournal.startSession();
  assert.equal(recovered.recovered.length, 1);
  const reopened = new BatchResultHistory(reopenedJournal);
  const { result } = await reopened.read({ batchId });
  assert.equal(result.elapsedSeconds, 61.5);
  assert.deepEqual(result.rows.map(row => [row.originalBytes, row.outputBytes]), [
    [1_200_000, 800_000], [20_000_000, 3_000_000], [null, null], [null, null],
  ]);
  assert.ok(result.rows.every(row => !row.outputAccess));
  assert.ok(!JSON.stringify(result).includes(directory));
  assert.equal((await reopened.read({ batchId: interruptedId })).result.phase, 'interrupted');
  assert.equal((await reopened.read({ batchId: interruptedId })).result.rows, null);
  assert.equal((await reopened.list()).records.length, 2);
  assert.equal((await reopened.read({ batchId: legacyId })).result, null);
  const diagnostics = await reopenedJournal.list({ limit: 100 });
  assert.ok(diagnostics.events.some(event => event.reason === 'BATCH_FINISHED'));
  await assert.rejects(reopened.read({ batchId, outputPath: output }), { code: 'INVALID_BATCH_RESULT_REQUEST' });
  const files = await reopenedJournal.batchResultEvents({ batchId });
  assert.ok(!JSON.stringify(files).includes(outputAccess.outputId));
  assert.ok(!JSON.stringify(files).includes(directory));
});

test('a truncated or contradictory terminal record cannot manufacture historical measurements', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'batch-conflicting-'));
  const journal = new DiagnosticJournal({ directory, isOwnerAlive: () => false });
  await journal.startSession();
  const history = new BatchResultHistory(journal), record = event => journal.append(event), batchId = randomUUID();
  await history.started(record, { batchId, operation: 'encode', selectedCount: 1 });
  const selected = randomUUID();
  const finish = { batchId, operation: 'encode', selected: new Set([selected]), phase: 'completed', elapsedSeconds: 5,
    items: [{ id: selected, name: 'First.mkv', status: 'success', summary: { sizeBytes: 100 }, outputDisposition: { published: true, bytes: 80 } }],
    draft: { files: [{ fileId: selected, request: { range: null } }] } };
  await history.finished(record, finish);
  const corrupt = { schema: 1, index: 0, rows: [{
    id: selected, name: 'First.mkv', outputName: '', selected: true, scope: 'full', status: 'success', originalBytes: 100, outputBytes: 95,
  }] };
  await record({ batchId, stage: 'session', reason: EVENTS.files, context: corrupt });
  assert.equal((await history.read({ batchId })).result, null);
});

test('Recovery hints are bounded descriptive facts and cannot restore paths or grant access', async () => {
  const sessionId = randomUUID(), batchId = randomUUID(), fileId = randomUUID(), events = [];
  const record = async event => { events.push({ ...event, sessionId, at:100 }); return {persisted:true}; };
  const journal = { batchResultEvents:async () => ({events,status:{}}) };
  const read = async () => (await new BatchResultHistory(journal).read({batchId})).result;
  const h = new BatchResultHistory(journal);
  await h.started(record, {batchId,operation:'encode',selectedCount:1,firstName:'C:\\Media\\Reel.mov'});
  events.push({ type:'session-interrupted',sessionId });
  const crash = await read();
  assert.equal(crash.firstName,'Reel.mov');
  assert.equal(crash.phase,'interrupted');
  assert.equal(crash.rows,null);
  events[0].context.firstName='../local-settings.json';
  assert.equal((await read()).firstName,undefined);
  events.pop();
  await h.finished(record,{batchId,operation:'encode',phase:'failed',elapsedSeconds:1,selected:new Set([fileId]),
    items:[{ id:fileId, name:'Reel.mov', status:'failed', reasonCode:'ENOSPC', reason:'C:\\Private',
      outputDisposition:{ kind:'retained-completed', directory:'C:\\Exports\\.ffmpeg-encoder-6eTupV' } }]});
  const result=await read();
  assert.equal(result.rows[0].next,'space');
  assert.equal(result.rows[0].workFolder,'.ffmpeg-encoder-6eTupV');
  assert.doesNotMatch(JSON.stringify(result),/Private|Exports|outputId|local-settings/);
  const stored = events.find(event=>event.reason===EVENTS.files).context.rows[0];
  stored.workFolder='..\\private';
  assert.equal(await read(),null);
  delete stored.workFolder;
  stored.next='launch';
  assert.equal(await read(),null);
});
