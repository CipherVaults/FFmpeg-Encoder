'use strict';

const path = require('node:path');

const EVENTS = Object.freeze({
  start: 'BATCH_RESULT_STARTED',
  files: 'BATCH_RESULT_FILES',
  finish: 'BATCH_RESULT_FINISHED',
});
const COUNTS = ['success', 'failed', 'blocked', 'skipped', 'cancelled', 'unprocessed'];
const PHASES = ['completed', 'failed', 'cancelled'];
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const FILES_PER_RECORD = 8;
const RECENT_BATCH_LIMIT = 50;
const SESSION_GRANT_LIMIT = 512;
const positive = value => Number.isSafeInteger(value) && value > 0;
const natural = value => Number.isSafeInteger(value) && value >= 0;
const uuid = value => typeof value === 'string' && UUID.test(value);
const invalid = (code, message) => Object.assign(new Error(message), { code });
const WARNING_KINDS = new Map([
  ['REMUX_AAC_SHIFT_VERIFIED', 'audio-shift'], ['REMUX_LINKED_TIMECODE_OMITTED', 'timecode'],
  ['TIMED_TIMECODE_TRACK_OMITTED', 'timecode'],
  ['REMUX_MP3_COMPATIBILITY', 'audio-compatibility'], ['SOURCE_CTIME_ONLY', 'source-time'],
  ['RESOLVE_BT709_LABELS_APPLIED', 'color-labels'], ['REMUX_DESCRIPTIVE_METADATA_DIFFERENCE', 'metadata'],
  ['REMUX_SINGLETON_DEFAULT_MARKED', 'default-track'], ['REMUX_OBS_MP4_SINGLETON_AUDIO_DEFAULT', 'default-track'],
]);
const NOTICES = new Set([...WARNING_KINDS.values(), 'validation', 'open', 'index', 'evidence', 'cleanup']);
const RETAINED = new Set(['retained-completed', 'retained-changed-stage', 'retained-unverified']);
const needsReview = row => row.retained || row.outcome === 'saved-with-warning' || row.outcome === 'publication-uncertain';

// Save a small action category only. Do not trust journal strings as paths,
// commands, output access, proof of a live file, or proof of validation.
const NEXT = new Map([
  ['INPUT_CHANGED', 'source'], ['UNSAFE_SOURCE', 'source'],
  ['ENOSPC', 'space'], ['EDQUOT', 'space'], ['EEXIST', 'exists'],
  ['TOOL_FAILED', 'worker'], ['TOOL_TIMEOUT', 'worker'], ['INVALID_OUTPUT', 'verification'],
  ['REMUX_NATIVE_AV1C', 'verification'], ['REMUX_MKV_AAC_COPY_UNVERIFIED', 'verification'],
]);
const GUIDANCE = new Set(NEXT.values());
const workFolder = name => typeof name === 'string' && /^\.ffmpeg-encoder-[a-zA-Z0-9]{6}$/.test(name);
const plainName = name => typeof name === 'string' && name.length > 0 && !/[\\/:]/.test(name)
  && !['.', '..'].includes(name) && displayName(name) === name;
function recoveryFacts(item) {
  const next = NEXT.get(item.reasonCode) || (item.status === 'skipped'
    && ['Output appeared since preview.', 'Output already exists.'].includes(item.reason) ? 'exists' : null);
  const disposition = item.outputDisposition;
  const stage = disposition?.kind === 'publication-uncertain' ? disposition.stage : disposition;
  const kept = RETAINED.has(stage?.kind) ? stage : item.cleanup?.retained ? item.cleanup : null;
  const leaf = typeof kept?.directory === 'string' ? path.win32.basename(kept.directory) : '';
  return { ...(next ? { next } : {}), ...(workFolder(leaf) ? { workFolder: leaf } : {}) };
}

// Keep only typed facts, never diagnostic text, full paths, or file authority.
function resultFacts(item, published) {
  const notices = new Set();
  let earlierMs = null;
  for (const warning of item.warnings || []) {
    notices.add(WARNING_KINDS.get(warning.code) || 'validation');
    if (warning.code === 'REMUX_AAC_SHIFT_VERIFIED' && Number.isFinite(warning.earlierMs)
        && warning.earlierMs > 0) earlierMs = warning.earlierMs;
  }
  if (item.outputAccessWarning) notices.add('open');
  if (item.bookkeepingPending) notices.add('index');
  if (item.evidenceWarning) notices.add('evidence');
  if (item.cleanup?.retained || item.muxerStageCleanup?.retained) notices.add('cleanup');
  if (!notices.size && item.outcome === 'saved-with-warning') notices.add('validation');
  const kind = item.outputDisposition?.kind;
  const retained = RETAINED.has(kind) || notices.has('cleanup');
  const outcome = published ? notices.size ? 'saved-with-warning' : 'saved'
    : kind === 'publication-uncertain' || item.reasonCode === 'PUBLICATION_UNCERTAIN' ? 'publication-uncertain'
    : RETAINED.has(kind) ? kind : item.cleanup?.retained ? 'retained-unverified' : 'unsaved';
  return { outcome, retained, notices: [...notices], earlierMs, ...(!published ? recoveryFacts(item) : {}) };
}

function displayName(name) {
  if (typeof name !== 'string') return '';
  // The intake layer may present relative subfolder labels. Keep those, while
  // reducing absolute names to their final component. Never archive a location.
  const relative = path.win32.isAbsolute(name) || path.posix.isAbsolute(name) || /^[A-Za-z]:/.test(name)
    ? path.win32.basename(name) : name;
  const readable = relative.length > 480 ? path.win32.basename(relative) : relative;
  return readable.replace(/[\x00-\x1f\x7f]/g, '\ufffd').slice(0, 480);
}

function fileRow(item, selected, ranges, operation) {
  const status = COUNTS.includes(item.status) ? item.status : 'blocked';
  const published = item.status === 'success' && item.outputDisposition?.published === true;
  const facts = resultFacts(item, published);
  const range = ranges.get(item.id);
  return {
    id: item.id,
    name: displayName(item.name),
    outputName: published || facts.outcome === 'publication-uncertain' ? displayName(item.outputName) : '',
    ...facts,
    ...(selected.has(item.id) && natural(item.elapsedMs) ? { elapsedMs: item.elapsedMs } : {}),
    status,
    selected: selected.has(item.id),
    scope: operation === 'remux' || range === null ? 'full' : range && typeof range === 'object' ? 'trim' : 'unknown',
    originalBytes: positive(item.summary?.sizeBytes) ? item.summary.sizeBytes : null,
    outputBytes: published && positive(item.outputDisposition?.bytes) ? item.outputDisposition.bytes : null,
  };
}

function countsOf(rows) {
  const counts = Object.fromEntries(COUNTS.map(key => [key, 0]));
  for (const row of rows) counts[row.status]++;
  return counts;
}

function validFacts(row) {
  if (typeof row.retained !== 'boolean' || !Array.isArray(row.notices) || row.notices.length > NOTICES.size
      || row.notices.some(tag => !NOTICES.has(tag)) || new Set(row.notices).size !== row.notices.length
      || !(row.earlierMs === null || Number.isFinite(row.earlierMs) && row.earlierMs > 0 && row.notices.includes('audio-shift'))) return false;
  if (row.next !== undefined && (row.status === 'success' || !GUIDANCE.has(row.next))) return false;
  if (row.workFolder !== undefined && (!row.retained || !workFolder(row.workFolder))) return false;
  if (row.status === 'success') return row.outcome === (row.notices.length ? 'saved-with-warning' : 'saved');
  return (RETAINED.has(row.outcome) && row.retained) || ['publication-uncertain', 'unsaved'].includes(row.outcome);
}

function validRow(row, schema) {
  return row && uuid(row.id) && typeof row.name === 'string' && row.name === displayName(row.name)
    && (schema === 1 || (validFacts(row)
      && (row.elapsedMs === undefined || row.selected && natural(row.elapsedMs))))
    && typeof row.outputName === 'string' && row.outputName === displayName(row.outputName)
    && COUNTS.includes(row.status) && typeof row.selected === 'boolean' && ['full', 'trim', 'unknown'].includes(row.scope)
    && (row.originalBytes === null || positive(row.originalBytes))
    && (row.outputBytes === null || positive(row.outputBytes) && row.status === 'success');
}

function groupsOf(events) {
  const sessions = new Map(), batches = new Map();
  for (const event of events) {
    if (['session-interrupted', 'session-end'].includes(event.type)) {
      sessions.set(event.sessionId, event.type);
    } else if (Object.values(EVENTS).includes(event.reason) && uuid(event.batchId)) {
      if (!batches.has(event.batchId)) batches.set(event.batchId, []);
      batches.get(event.batchId).push(event);
    }
  }
  return { sessions, batches };
}

function consistent(events, reason) {
  const matches = events.filter(event => event.reason === reason);
  if (!matches.length || matches.some(event => event.contextTruncated || event.context?.schema !== 1
    || JSON.stringify(event.context) !== JSON.stringify(matches[0].context))) return null;
  return matches[0];
}

function summaryOf(batchId, events, sessions) {
  const started = consistent(events, EVENTS.start);
  if (!started || events.some(event => event.sessionId !== started.sessionId)) return null;
  const start = started.context;
  if (!['encode', 'remux'].includes(start.operation) || !positive(start.selectedCount)) return null;
  const finished = consistent(events, EVENTS.finish);
  const base = { batchId, operation: start.operation, startedAt: started.at, selectedCount: start.selectedCount };
  if (!finished) {
    const disposition = sessions.get(started.sessionId);
    if (!disposition) return null;
    return { ...base, at: started.at, phase: disposition === 'session-interrupted' ? 'interrupted' : 'incomplete',
      elapsedSeconds: null, counts: null, rows: null,
      ...(plainName(start.firstName) ? { firstName: start.firstName } : {}) };
  }
  const finish = finished.context;
  if (!PHASES.includes(finish.phase) || !natural(finish.fileCount) || !natural(finish.chunkCount)
      || !Number.isFinite(finish.elapsedSeconds) || finish.elapsedSeconds < 0
      || finish.fileCount < start.selectedCount || finish.chunkCount !== Math.ceil(finish.fileCount / FILES_PER_RECORD)
      || !COUNTS.every(key => natural(finish.counts?.[key]))
      || COUNTS.reduce((total, key) => total + finish.counts[key], 0) !== finish.fileCount) return null;
  if (finish.detailVersion !== undefined && (finish.detailVersion !== 2 || !natural(finish.reviewCount) || finish.reviewCount > finish.fileCount)) return null;
  return { ...base, at: finished.at, phase: finish.phase, elapsedSeconds: finish.elapsedSeconds,
    detailVersion: finish.detailVersion ?? 1, reviewCount: finish.reviewCount ?? null,
    counts: Object.fromEntries(COUNTS.map(key => [key, finish.counts[key]])),
    fileCount: finish.fileCount, chunkCount: finish.chunkCount };
}

function detailsOf(summary, events) {
  if (summary.rows === null) return summary;
  const parts = new Map(), ids = new Set();
  for (const event of events) {
    if (event.reason !== EVENTS.files) continue;
    const { schema, index, rows } = event.context || {};
    if (event.contextTruncated || schema !== summary.detailVersion || !natural(index) || index >= summary.chunkCount
        || !Array.isArray(rows) || rows.length !== Math.min(FILES_PER_RECORD, summary.fileCount - index * FILES_PER_RECORD)
        || rows.some(row => !validRow(row, schema))) return null;
    if (parts.has(index) && JSON.stringify(parts.get(index)) !== JSON.stringify(rows)) return null;
    parts.set(index, rows);
  }
  if (parts.size !== summary.chunkCount) return null;
  const rows = [];
  for (let index = 0; index < summary.chunkCount; index++) {
    for (const row of parts.get(index)) {
      if (ids.has(row.id)) return null;
      ids.add(row.id);
      // Reconstruct a strict projection. Even a hand-edited journal cannot
      // manufacture a live token or invent a disposition on an older record.
      const { id, name, outputName, status, selected, scope, originalBytes, outputBytes } = row;
      const { outcome, retained, notices, earlierMs } = row;
      rows.push({ id, name, outputName, status, selected, scope, originalBytes, outputBytes,
        ...(summary.detailVersion === 2 && natural(row.elapsedMs) ? { elapsedMs: row.elapsedMs } : {}),
        ...(summary.detailVersion === 2 && row.next ? { next: row.next } : {}),
        ...(summary.detailVersion === 2 && row.workFolder ? { workFolder: row.workFolder } : {}),
        ...(summary.detailVersion === 2 ? { outcome, retained, notices, earlierMs }
          : { outcome: 'unknown', retained: null, notices: [], earlierMs: null }) });
    }
  }
  if (summary.detailVersion === 2 && rows.filter(needsReview).length !== summary.reviewCount) return null;
  const counts = countsOf(rows);
  if (rows.filter(row => row.selected).length !== summary.selectedCount
      || COUNTS.some(key => counts[key] !== summary.counts?.[key])) return null;
  return { ...summary, counts, rows };
}

// The journal has already loaded these records. Reduce the latest batches
// here without copying the whole journal to the renderer, opening each file
// or storing duplicate totals. Opening one result still rereads its events.
function recentBatchResults(events) {
  const { sessions, batches } = groupsOf(events);
  return [...batches].map(([batchId, batch]) => summaryOf(batchId, batch, sessions))
    .filter(Boolean).sort((a, b) => b.at - a.at || a.batchId.localeCompare(b.batchId))
    .slice(0, RECENT_BATCH_LIMIT).map(summary => {
      if (summary.rows === null) return summary;
      const details = detailsOf(summary, batches.get(summary.batchId));
      if (!details) return { ...summary, detailsUnavailable: true };
      const first = details.rows.find(row => row.selected);
      const name = first && path.win32.basename(first.name);
      if (plainName(name)) summary.firstName = name;
      // Unknown outcomes on older records, cuts and incomplete measurements
      // do not establish a change in size for a complete video.
      let count = 0, original = 0, output = 0;
      for (const row of details.rows) {
        if (!row.selected || row.status !== 'success' || row.outcome === 'unknown' || row.scope !== 'full'
            || !positive(row.originalBytes) || !positive(row.outputBytes)) continue;
        count++;
        original += row.originalBytes;
        output += row.outputBytes;
      }
      if (count && positive(original) && positive(output)) summary.comparison = { count, original, output };
      return summary;
    });
}

class BatchResultHistory {
  #grants = new Map();

  constructor(journal) { this.journal = journal; }

  async started(record, { batchId, operation, selectedCount, firstName }) {
    // A crash can precede the first disposition. Retain one recognizable
    // basename for orientation, never a conclusion about where work stopped.
    const name = typeof firstName === 'string' ? displayName(path.win32.basename(firstName)) : '';
    const result = await record({ batchId, stage: 'session', reason: EVENTS.start,
      context: { schema: 1, operation, selectedCount, ...(plainName(name) ? { firstName: name } : {}) } });
    return result.persisted === true;
  }

  async finished(record, { batchId, operation, selected, phase, elapsedSeconds, items, draft }) {
    const ranges = new Map((draft?.files || []).map(file => [file.fileId, file.request?.range]));
    const rows = items.map(item => fileRow(item, selected, ranges, operation));
    const chunkCount = Math.ceil(rows.length / FILES_PER_RECORD);
    for (let index = 0; index < chunkCount; index++) {
      const result = await record({ batchId, stage: 'session', reason: EVENTS.files,
        context: { schema: 2, index, rows: rows.slice(index * FILES_PER_RECORD, (index + 1) * FILES_PER_RECORD) } });
      if (!result.persisted) return;
    }
    const result = await record({ batchId, stage: 'session', reason: EVENTS.finish, context: {
      schema: 1, detailVersion: 2, reviewCount: rows.filter(needsReview).length,
      phase, elapsedSeconds, fileCount: rows.length, chunkCount, counts: countsOf(rows),
    } });
    if (!result.persisted) return;
    for (const item of items) {
      const outputId = item.outputAccess?.outputId;
      if (item.status === 'success' && item.outputDisposition?.published === true && uuid(outputId)) {
        const reference = batchId + ':' + item.id;
        this.#grants.delete(reference);
        this.#grants.set(reference, outputId);
        if (this.#grants.size > SESSION_GRANT_LIMIT) this.#grants.delete(this.#grants.keys().next().value);
      }
    }
  }

  async list() {
    return this.journal.batchResultEvents({ summaries: true });
  }

  async read(request) {
    if (!request || typeof request !== 'object' || Reflect.ownKeys(request).length !== 1
        || !Object.hasOwn(request, 'batchId') || !uuid(request.batchId)) {
      throw invalid('INVALID_BATCH_RESULT_REQUEST', 'Choose one saved batch ID.');
    }
    const { batchId } = request;
    const { events, status } = await this.journal.batchResultEvents({ batchId });
    const { sessions, batches } = groupsOf(events);
    const batch = batches.get(batchId);
    const summary = batch && summaryOf(batchId, batch, sessions);
    const details = summary && detailsOf(summary, batch);
    if (!details) return { result: null, status };
    const rows = details.rows?.map(row => {
      // This registry only receives live, main-issued tokens. Recorded data
      // cannot issue a grant after restart or extend an old token's lifetime.
      const outputId = this.#grants.get(batchId + ':' + row.id);
      return { ...row, ...(outputId && row.status === 'success' ? { outputAccess: { outputId } } : {}) };
    }) ?? null;
    return { result: { ...details, rows }, status };
  }
}

module.exports = { BatchResultHistory, EVENTS, resultFacts, recentBatchResults };
