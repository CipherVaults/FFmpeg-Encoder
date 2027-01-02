'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { ToolError } = require('./process-runner.cjs');
const { getRemuxAssessmentSource, validateRemuxRequest, buildRemuxQualificationArgs, getRemuxMp3Source, getRemuxMkvAacClock, getRemuxResolveTimecode, getRemuxObsMp4, remuxVerificationDescription } = require('./remux-contract.cjs');
const { createRemuxValidator, remuxProbeFingerprint, qualifiedSingletonDefault } = require('./remux-validation.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { ENVELOPE: OBS_MP4, METHOD: OBS_MP4_METHOD, observeSource: observeObsMp4, requireObservation: requireObsMp4 } = require('./remux-obs-mp4.cjs');
const { OBS_MKV, OBS_METHOD, hasObsVideo, assertObsProbe } = require('./remux-obs-copy.cjs');
const { WINDOWS_TWO_AAC, assertTwoAacProbe } = require('./remux-windows-two-aac.cjs');
const { WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA, assertWindowsTimedMatroskaProbe,
  assertWindowsRichMatroskaProbe, hasWindowsRichMatroskaStreams } = require('./remux-windows-chapters.cjs');
const { requireRestoredStage } = require('./outputs.cjs');
const { RESOLVE_TIMECODE_ENVELOPE, RESOLVE_TIMECODE_METHOD, requireResolveRemuxConsent } = require('./remux-resolve-consent.cjs');
const WINDOWS_ISO_MATROSKA = 'windows-iso-matroska-stereo-aac-v1';
const WINDOWS_ISO_MATROSKA_VIDEO = 'windows-iso-matroska-video-v1';
const WINDOWS_ISO_MP4_AAC = 'windows-iso-mp4-stereo-aac-v1';
const WINDOWS_MKV_MP4_VIDEO = 'windows-mkv-mp4-video-v1';
const WINDOWS_ISO_CFR_ENVELOPES = Object.freeze([WINDOWS_ISO_MATROSKA, WINDOWS_ISO_MATROSKA_VIDEO, WINDOWS_ISO_MP4_AAC]);
const { validateMp3SourceProbe, COPY_NOTICE, MAX_SOURCE_BYTES, MAX_OUTPUT_BYTES, MAX_PACKETS } = require('./remux-mp3-copy.cjs');
const { requireMp3Source } = require('./remux-mp3-source.cjs');
const { VERIFICATION_METHOD: AAC_CLOCK_METHOD, requireMkvAacClock, AV1_ENVELOPE } = require('./remux-mkv-aac-clock.cjs');

// Main-private ownership, not a renderer registry or a codec-table permission.
// A policy is supplied only after main reviews its retained route/lifecycle
// evidence and measured runtime. Every actual output still
// needs complete independent native collection and the strict remux validator.
const INVALID = 'INVALID_REMUX_OPERATION', REQUIRED = 'REMUX_QUALIFICATION_REQUIRED';
const STALE = 'REMUX_OPERATION_STALE', PLAN_REQUIRED = 'REMUX_OPERATION_PLAN_REQUIRED';
const HASH = /^[a-f0-9]{64}$/, ID = /^[A-Za-z0-9._:-]{1,128}$/;
const SOURCE_FIELDS = ['canonicalPath', 'dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs', 'sparseDigest'];
const BINDINGS = ['plan', 'settings', 'sourceIdentity', 'sourceProbeFingerprint', 'runtimeIdentity', 'environment', 'budget', 'executionBudgetMs'];
const BUDGET = Object.freeze({ sourceDecode: 'complete', timeoutMs: 120000, maxFrameBytes: 8 * 1024 * 1024,
  maxPcmBytes: 128 * 1024 * 1024, maxRecords: 20000, maxSpoolBytes: 32 * 1024 * 1024 });
const TIMING = Object.freeze({ numerator: '1', denominator: '500' });
const EXACT_TIMING = Object.freeze({ numerator: '0', denominator: '1' });
const EXECUTION_MS = 600000;
const MiB = 1024 * 1024, EVIDENCE_SANITY_BYTES = 64 * 1024 ** 4;
// Root's Q2o decision: these existing main-owned routes use complete compressed
// admission plus packet identity. Future/unknown routes retain native decoding.
const PACKET_ROUTES = Object.freeze({
  'full-remux-isobmff-matroska-v1': 'isobmff:matroska', 'full-remux-isobmff-mp4-v1': 'isobmff:mp4',
  'full-remux-matroska-matroska-v1': 'matroska:matroska', 'full-remux-matroska-mp4-v1': 'matroska:mp4',
  'full-remux-isobmff-mov-v1': 'isobmff:mov',
  'full-remux-mpegts-mp4-v1': 'mpegts:mp4',
});
const own = (value, key) => Object.hasOwn(value, key);
const plain = value => value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fail = (message, code = INVALID) => { throw new ToolError(code, message); };
const need = (value, message, code) => { if (!value) fail(message, code); };
function record(value, fields, required = fields, label = 'Remux operation record') {
  need(plain(value) && required.every(key => own(value, key)), `${label} is incomplete.`);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    need(typeof key === 'string' && fields.includes(key) && descriptor.enumerable && own(descriptor, 'value'), `${label} contains an unsupported field.`);
  }
}
function list(value, maximum, label) {
  need(Array.isArray(value) && value.length <= maximum, `${label} exceeds its list bound.`);
  need(Reflect.ownKeys(value).length === value.length + 1 && Reflect.ownKeys(value).every(key => key === 'length'
    || typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key) && Number(key) < value.length
      && Object.getOwnPropertyDescriptor(value, key).enumerable && own(Object.getOwnPropertyDescriptor(value, key), 'value')),
  `${label} must be dense data without extra properties.`); return value;
}
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value;
}
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function id(value, label) { need(typeof value === 'string' && ID.test(value), `${label} needs a bounded identity.`); return value; }
function digest(value, label) { need(typeof value === 'string' && HASH.test(value), `${label} needs a SHA256 digest.`); return value; }
function localPath(value) {
  need(typeof value === 'string' && value.length > 0 && value.length <= 32767 && !/[\x00-\x1f\x7f]/.test(value)
    && (path.win32.isAbsolute(value) || path.posix.isAbsolute(value))
    && (!/^[a-z][a-z0-9+.-]*:/i.test(value) || /^[a-z]:[\\/]/i.test(value)), 'A main-resolved absolute local path is required.'); return value;
}
const samePath = (a, b) => path.win32.normalize(a).toLowerCase() === path.win32.normalize(b).toLowerCase();
function sourceIdentity(value) {
  // Identity readers may add bounded scalar diagnostics. They are never part of
  // media identity, never evaluated through getters and never retained as grants.
  need(plain(value) && SOURCE_FIELDS.every(key => own(value, key)) && Reflect.ownKeys(value).length <= 32, 'Complete bounded source identity is required.');
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    need(typeof key === 'string' && key.length <= 128 && d.enumerable && own(d, 'value'), 'Source identity cannot contain accessors or hidden fields.');
    if (!SOURCE_FIELDS.includes(key)) need(d.value === null || typeof d.value === 'boolean'
      || typeof d.value === 'number' && Number.isFinite(d.value) || typeof d.value === 'string' && d.value.length <= 1024, 'Source diagnostics must be bounded scalar data.');
  }
  const result = { canonicalPath: localPath(value.canonicalPath) };
  for (const key of SOURCE_FIELDS.slice(1, -1)) {
    need(typeof value[key] === 'string' && /^(0|-?[1-9]\d{0,19})$/.test(value[key]), 'Source identity needs exact filesystem integers.');
    const integer = BigInt(value[key]); need(integer >= (['dev', 'ino', 'size'].includes(key) ? 1n : -9223372036854775808n)
      && integer <= 18446744073709551615n, 'Source identity integer exceeds its bound.'); result[key] = value[key];
  }
  need(BigInt(result.size) <= BigInt(Number.MAX_SAFE_INTEGER), 'Source size exceeds exact local-file addressing.', REQUIRED);
  need(typeof value.sparseDigest === 'string' && /^sha256-sparse-v1:[a-f0-9]{64}$/.test(value.sparseDigest), 'Source identity needs its complete bounded sparse digest.');
  result.sparseDigest = value.sparseDigest; return result;
}
function fingerprintRemuxSourceIdentity(value) { return hash(sourceIdentity(value)); }
function deriveRemuxAssessmentBudget(assessment, sourceBytes, verificationMethod) {
  need(['packet-identity-v1', 'complete-native-v1', AAC_CLOCK_METHOD, RESOLVE_TIMECODE_METHOD, OBS_METHOD, OBS_MP4_METHOD].includes(verificationMethod),
    'A main-selected verification method is required for Remux accounting.', 'REMUX_VERIFICATION_METHOD');
  if (assessment.inputFamily === 'mp3') {
    const mp3 = getRemuxMp3Source(assessment);
    need(verificationMethod === 'complete-native-v1' && sourceBytes === mp3.size,
      'MP3 requires its complete source-bound verification budget.', 'REMUX_VERIFICATION_METHOD');
    const maxPcmBytes = mp3.sampleFrames * mp3.channels * 4;
    const maxSpoolBytes = BUDGET.maxSpoolBytes;
    const pipeBytes = 2 * maxPcmBytes + maxSpoolBytes;
    return freeze({ budget: { sourceDecode: 'complete', timeoutMs: BUDGET.timeoutMs, maxFrameBytes: BUDGET.maxFrameBytes,
      maxPcmBytes, maxRecords: MAX_PACKETS, maxSpoolBytes, maxTextBytes: 4 * MiB,
      maxDurationSeconds: Math.ceil(mp3.sampleFrames / mp3.rate) + 2, maxSourceBytes: Number(sourceBytes), maxOutputBytes: MAX_OUTPUT_BYTES },
    executionBudgetMs: EXECUTION_MS, resources: { pipeBytes, evidenceBytes: pipeBytes, maxChildren: 16, stallMs: 120000,
      outputReserveBytes: MAX_OUTPUT_BYTES + 64 * MiB, evidenceReserveBytes: maxSpoolBytes } });
  }
  const retained = assessment.expectedOutput.streams.map(stream => stream.inputIndex);
  const costs = deriveRemuxBudget(getRemuxAssessmentSource(assessment), sourceBytes,
    verificationMethod === 'packet-identity-v1' ? null : retained, retained);
  const obs = verificationMethod === OBS_MP4_METHOD && getRemuxObsMp4(assessment);
  if (!obs || !requireObsMp4(obs).budget) return costs;
  // The paged collector streams tool output and PCM into bounded hashes.
  // Only the 16-byte-per-picture witness and its small JSON receipt are
  // retained. Keep the normal 32 MiB initial reserve plus receipt headroom.
  const maxSpoolBytes = obs.videoPackets * 16 + 36 * MiB;
  need(Number.isSafeInteger(maxSpoolBytes), 'The retained OBS witness exceeds its exact size bound.', 'REMUX_PROPORTIONAL_BUDGET');
  return freeze({ ...costs, budget: { ...costs.budget, maxSpoolBytes },
    resources: { ...costs.resources, evidenceReserveBytes: maxSpoolBytes, maxChildren: Math.min(costs.resources.maxChildren, 16) } });
}
function policy(value) {
  const fields = ['id', 'inputFamily', 'target', 'evidenceIds', 'allowAncillary', 'runtimeIdentity', 'allowRotation90', 'audio', 'sourceEnvelope', 'verificationMethod', 'resolve60EvidenceId', 'resolve24EvidenceId', 'obsLongEvidenceId'];
  record(value, fields, fields.slice(0, 6), 'Main-reviewed Remux route policy');
  need(['isobmff', 'matroska', 'mpegts', 'mp3'].includes(value.inputFamily) && ['matroska', 'mp4', 'mov'].includes(value.target), 'Only the finite reviewed local Remux families are available.');
  need(!own(value, 'verificationMethod') || ['packet-identity-v1', 'complete-native-v1', AAC_CLOCK_METHOD, RESOLVE_TIMECODE_METHOD, OBS_METHOD, OBS_MP4_METHOD].includes(value.verificationMethod),
    'Only a main-reviewed Remux verification method is available.');
  need(!PACKET_ROUTES[value.id] || !own(value, 'verificationMethod') || value.verificationMethod === 'packet-identity-v1',
    'Every current production route uses the fast verifier.', 'REMUX_VERIFICATION_METHOD');
  need(typeof value.allowAncillary === 'boolean' && (!own(value, 'allowRotation90') || typeof value.allowRotation90 === 'boolean'), 'Route options must be explicit booleans.');
  need(!value.allowAncillary || value.inputFamily === 'matroska' && value.target === 'matroska', 'Ancillary collection is available only for reviewed Matroska-to-Matroska routes.');
  if (own(value, 'audio')) need(value.audio === 'explicitly-omitted-only' && value.inputFamily === 'matroska' && value.target === 'mp4',
    'The explicitly-omitted-only audio policy is available only for reviewed Matroska-to-MP4 routes.');
  if (value.verificationMethod === AAC_CLOCK_METHOD) need(value.inputFamily === 'matroska' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio'),
  'AAC sample-clock copy requires the exact regular Windows Matroska-to-MP4 policy.');
  const transport = value.inputFamily === 'mpegts' && value.target === 'mp4' && value.sourceEnvelope === 'h264-adts-lc-48k-v1';
  const standaloneMp3 = value.inputFamily === 'mp3' && value.target === 'mp4' && value.runtimeIdentity === REGULAR_WINDOWS_PAIR
    && value.sourceEnvelope === 'mpeg1-layer3-untagged-v1' && value.verificationMethod === 'complete-native-v1'
    && !value.allowAncillary && value.allowRotation90 !== true;
  need(value.inputFamily !== 'mp3' || standaloneMp3, 'MP3 requires the exact regular Windows runtime and finite audio-only envelope.');
  need(value.inputFamily !== 'mpegts' || transport && value.verificationMethod === 'packet-identity-v1' && value.allowRotation90 !== true, 'TS requires its explicit unrotated fast transport envelope.');
  const twoAac = value.sourceEnvelope === WINDOWS_TWO_AAC && value.inputFamily === 'isobmff' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === 'packet-identity-v1'
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  const windowsTimed = [WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA].includes(value.sourceEnvelope) && value.inputFamily === 'matroska' && value.target === 'matroska'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === 'packet-identity-v1'
    && value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  const windowsIsoMatroska = [WINDOWS_ISO_MATROSKA, WINDOWS_ISO_MATROSKA_VIDEO].includes(value.sourceEnvelope)
    && value.inputFamily === 'isobmff' && value.target === 'matroska'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === 'packet-identity-v1'
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  const windowsIsoMp4Aac = value.sourceEnvelope === WINDOWS_ISO_MP4_AAC && value.inputFamily === 'isobmff' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === 'packet-identity-v1'
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  const windowsMkvMp4Video = value.sourceEnvelope === WINDOWS_MKV_MP4_VIDEO && value.inputFamily === 'matroska' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === 'packet-identity-v1'
    && !value.allowAncillary && value.allowRotation90 !== true && value.audio === 'explicitly-omitted-only';
  const obsMkv = value.sourceEnvelope === OBS_MKV && value.inputFamily === 'matroska' && value.target === 'matroska'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === OBS_METHOD
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  need(value.verificationMethod !== OBS_METHOD || obsMkv, 'OBS preservation requires its exact Windows Matroska route.');
  const obsMp4 = value.sourceEnvelope === OBS_MP4 && value.inputFamily === 'matroska' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === OBS_MP4_METHOD
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  need((value.verificationMethod === OBS_MP4_METHOD) === obsMp4,
    'OBS MP4 requires its own exact Windows native preservation policy.');
  const linkedResolve = value.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE && value.inputFamily === 'isobmff' && value.target === 'mp4'
    && value.runtimeIdentity === REGULAR_WINDOWS_PAIR && value.verificationMethod === RESOLVE_TIMECODE_METHOD
    && !value.allowAncillary && value.allowRotation90 !== true && !own(value, 'audio');
  need(value.verificationMethod !== RESOLVE_TIMECODE_METHOD || linkedResolve, 'Resolve copy requires its exact Windows MP4 route.');
  const av1Copy = value.sourceEnvelope === AV1_ENVELOPE && value.verificationMethod === AAC_CLOCK_METHOD;
  if (own(value, 'sourceEnvelope')) need(av1Copy || transport || standaloneMp3 || twoAac || windowsTimed || windowsIsoMatroska || windowsIsoMp4Aac || linkedResolve
    || obsMkv || obsMp4 || windowsMkvMp4Video || ['h264-aac-lc-48k-stereo-v1', 'h264-aac-lc-48k-stereo-v2'].includes(value.sourceEnvelope)
    && value.inputFamily === 'isobmff' && value.target === 'mov' && value.allowRotation90 !== true,
  'The source envelope requires its exact measured container, target, runtime and stream policy.');
  const evidenceIds = list(value.evidenceIds, 32, 'Retained route evidence').map(item => id(item, 'Retained route evidence'));
  need((evidenceIds.length > 0 || transport) && new Set(evidenceIds).size === evidenceIds.length, 'A reviewed route needs unique retained evidence IDs.');
  need(!own(value, 'resolve60EvidenceId') || linkedResolve && evidenceIds.indexOf(value.resolve60EvidenceId) > 0,
    'The measured 60 fps Windows Resolve copy requires a distinct retained evidence ID.');
  need(!own(value, 'resolve24EvidenceId') || linkedResolve && evidenceIds.indexOf(value.resolve24EvidenceId) > 0
    && value.resolve24EvidenceId !== value.resolve60EvidenceId,
    'The measured 24 fps QuickTime Resolve copy requires its own distinct retained evidence ID.');
  need(!own(value, 'obsLongEvidenceId') || obsMp4 && evidenceIds.indexOf(value.obsLongEvidenceId) > 0,
    'The paged Windows OBS route requires its distinct retained evidence.');
  return freeze({ id: id(value.id, 'Route policy'), inputFamily: value.inputFamily, target: value.target, evidenceIds,
    allowAncillary: value.allowAncillary, runtimeIdentity: digest(value.runtimeIdentity, 'Qualified paired runtime'),
    allowRotation90: value.allowRotation90 === true, ...(own(value, 'audio') ? { audio: value.audio } : {}),
    ...(own(value, 'sourceEnvelope') ? { sourceEnvelope: value.sourceEnvelope } : {}),
    ...(own(value, 'resolve60EvidenceId') ? { resolve60EvidenceId: value.resolve60EvidenceId } : {}),
    ...(own(value, 'resolve24EvidenceId') ? { resolve24EvidenceId: value.resolve24EvidenceId } : {}),
    ...(own(value, 'obsLongEvidenceId') ? { obsLongEvidenceId: value.obsLongEvidenceId } : {}),
    verificationMethod: value.verificationMethod || (PACKET_ROUTES[value.id] === value.inputFamily + ':' + value.target
      ? 'packet-identity-v1' : 'complete-native-v1') });
}
function ratio(value, separator = '/') {
  const parts = typeof value === 'string' && value.split(separator);
  need(parts && parts.length === 2 && parts.every(part => /^\d{1,16}$/.test(part)) && BigInt(parts[1]) > 0n, 'An exact positive-denominator ratio is required.', REQUIRED);
  return { n: BigInt(parts[0]), d: BigInt(parts[1]) };
}
function positiveTime(value, label) {
  need(value?.state === 'known' && /^-?\d{1,40}$/.test(value.value?.numerator) && /^[1-9]\d{0,39}$/.test(value.value?.denominator), `Known ${label} is required.`, REQUIRED);
  const n = BigInt(value.value.numerator), d = BigInt(value.value.denominator);
  need(n > 0n && n <= BigInt(Number.MAX_SAFE_INTEGER) * d, `${label} must be positive and exactly addressable.`, REQUIRED);
  return { n, d };
}

// These are main-derived cost bounds, not qualification from duration or size.
// Configuration bindings still use the legacy budget, so ordinary/range callers
// and preparation remain unchanged. Only a genuine selection exposes this
// immutable actual budget. All arithmetic refuses before losing integer precision.
function deriveRemuxBudget(source, sourceBytes, selectedIndexes = null, pcmIndexes = selectedIndexes) {
  const t = positiveTime(source.mediaEvidence.container.durationSeconds, 'container duration');
  const seconds = Number((t.n + t.d - 1n) / t.d);
  need(typeof sourceBytes === 'string' && /^[1-9]\d{0,19}$/.test(sourceBytes)
    && BigInt(sourceBytes) <= BigInt(Number.MAX_SAFE_INTEGER), 'Exact positive source bytes are required.', 'REMUX_PROPORTIONAL_BUDGET');
  const bytes = Number(sourceBytes);
  const exact = value => { need(Number.isSafeInteger(value) && value > 0, 'Remux proportional budget overflow.', 'REMUX_PROPORTIONAL_BUDGET'); return value; };
  let records = 0, pcm = 0;
  need(Array.isArray(source.streams) && source.streams.length > 0 && source.streams.length <= 32,
    'Remux budgets require a bounded complete stream set.', 'REMUX_PROPORTIONAL_BUDGET');
  // Both verification methods inspect every source block for native seeking,
  // including omitted tracks. Selection restricts decoding, never that walk.
  for (const s of source.streams) {
    if (s.codec_type === 'video') {
      let n = 60n, d = 1n;
      for (const key of ['r_frame_rate', 'avg_frame_rate']) {
        const rate = typeof s[key] === 'string' && /^(\d+)\/(\d+)$/.exec(s[key]);
        if (!rate) continue; // Unknown/malformed hints keep the existing floor.
        need(rate[1].length <= 40 && rate[2].length <= 40,
          'Remux proportional rate exceeds exact arithmetic bounds.', 'REMUX_PROPORTIONAL_BUDGET');
        const rn = BigInt(rate[1]), rd = BigInt(rate[2]);
        if (rn > 0n && rd > 0n && rn * d > n * rd) { n = rn; d = rd; }
      }
      // These summaries forecast cost only; complete record guards still prove
      // coverage. Ceil before conversion so fractional rates never round down.
      const videoRecords = ((BigInt(seconds) + 2n) * n + d - 1n) / d + 4096n;
      need(videoRecords <= BigInt(Number.MAX_SAFE_INTEGER), 'Remux proportional budget overflow.', 'REMUX_PROPORTIONAL_BUDGET');
      records = exact(records + Number(videoRecords));
    }
    else if (s.codec_type === 'audio') {
      const rate = Number(s.sample_rate), channels = s.channels;
      need(Number.isSafeInteger(rate) && rate > 0 && rate <= 768000,
        'Known bounded sample rate is required for packet accounting.', 'REMUX_PROPORTIONAL_BUDGET');
      // AAC-LC access units are 960/1024 samples; 512 provides conservative
      // headroom for priming/tail and decoder segmentation. PCM can segment at
      // every sample and receives that larger bound. No frame is sampled away.
      const divisor = s.codec_name === 'aac' && s.profile === 'LC' ? 512 : 1;
      records = exact(records + Math.ceil(exact((seconds + 2) * rate) / divisor) + 4096);
      // Omitted audio is still encountered by the packet traversal but is never
      // decoded. Only retained streams spend PCM or require a native layout.
      if (pcmIndexes === null || pcmIndexes.includes(s.index)) {
        need([1, 2].includes(channels), 'Known mono/stereo layout is required for a complete decode budget.', 'REMUX_PROPORTIONAL_BUDGET');
        pcm = exact(pcm + exact((seconds + 2) * rate * channels * 8));
      }
    } else if (s.codec_type === 'subtitle') records = exact(records + bytes);
  }
  const maxRecords = Math.max(BUDGET.maxRecords, records), streams = source.streams.length;
  const maxPcmBytes = Math.max(BUDGET.maxPcmBytes, pcm);
  const maxTextBytes = Math.max(BUDGET.maxFrameBytes, exact(maxRecords * 2048));
  // Both sides: raw JSON/framehash/packet evidence + 512-byte timeline rows;
  // fixed-window PCM digests (160 bytes/MiB), per-stream header headroom and
  // four retained closed key clips (64MiB packets + <=8MiB parameters each).
  const maxSpoolBytes = exact(32 * MiB + 384 * MiB + exact(maxRecords * 2 * 3072)
    + Math.ceil(maxPcmBytes / MiB) * 320 + streams * 8 * MiB);
  need(maxSpoolBytes + 1024 ** 3 <= EVIDENCE_SANITY_BYTES,
    'Derived retained evidence exceeds the 64TiB accounting sanity bound.', 'REMUX_PROPORTIONAL_BUDGET');
  const timeoutMs = Math.max(BUDGET.timeoutMs, exact(60000 + seconds * 6000 + Math.ceil(bytes / (8 * MiB)) * 1000));
  const executionBudgetMs = Math.max(EXECUTION_MS, exact(120000 + seconds * 24000 + Math.ceil(bytes / (8 * MiB)) * 4000));
  const maxOutputBytes = exact(bytes + Math.ceil(bytes / 4) + 16 * MiB + exact(maxRecords * 128));
  // Parameter-only Annex-B output can grow length prefixes (<=4x file bytes)
  // and inject admitted initialization before random-access units. Account for
  // both complete scans without retaining their stdout. Missing probe lengths
  // receive the existing 8MiB per-header sanity ceiling, never a smaller cap.
  const parameterHeaders = source.streams.filter(s => s.codec_type === 'video').reduce((sum, s) => {
    const n = Number(s.extradata_size); return exact(sum + (Number.isSafeInteger(n) && n > 0 && n <= 8 * MiB ? n : 8 * MiB) + 16);
  }, 0);
  const parameterPipeBytes = exact(8 * maxOutputBytes + exact(2 * maxRecords * parameterHeaders));
  const pipeBytes = exact(maxSpoolBytes + maxPcmBytes * 2 + parameterPipeBytes + 16 * MiB + Math.ceil(executionBudgetMs / 100) * 2048);
  return freeze({ budget: { sourceDecode: 'complete', timeoutMs, maxFrameBytes: BUDGET.maxFrameBytes,
    maxPcmBytes, maxRecords, maxSpoolBytes, maxTextBytes, maxDurationSeconds: exact(seconds + 2),
    maxSourceBytes: bytes, maxOutputBytes }, executionBudgetMs,
    resources: { pipeBytes, evidenceBytes: pipeBytes, maxChildren: Math.max(64, 8 + streams * 8), stallMs: 120000,
      outputReserveBytes: exact(maxOutputBytes + 64 * MiB), evidenceReserveBytes: maxSpoolBytes } });
}
function geometry(evidence, route) {
  const g = evidence?.geometry; need(g && !g.issues?.length, 'Complete unambiguous source geometry is required.', REQUIRED);
  const sar = g.sampleAspectRatio; need(sar.state === 'known' && BigInt(sar.value.numerator) === BigInt(sar.value.denominator), 'Only explicit square-pixel Remux source geometry is qualified.', REQUIRED);
  const fields = [g.rotationDegrees, g.legacyRotationDegrees, g.displayMatrix];
  need(fields.every(value => value && value.state !== 'malformed'), 'Malformed source orientation is unqualified.', REQUIRED);
  if (g.rotationSource === 'not-reported' && fields.every(value => value.state === 'unknown')) return;
  const angle = g.rotationDegrees;
  need(angle.state === 'known' && angle.value.denominator === '1', 'An exact measured source orientation is required.', REQUIRED);
  const degrees = Number(angle.value.numerator); need(degrees === 0 || degrees === 90 && route.allowRotation90, 'This route has no reviewed90-degree rotation evidence.', REQUIRED);
  need(g.legacyRotationDegrees.state === 'unknown' || g.legacyRotationDegrees.state === 'known'
    && g.legacyRotationDegrees.value.numerator === String(degrees) && g.legacyRotationDegrees.value.denominator === '1', 'Conflicting legacy rotation is unqualified.', REQUIRED);
  if (g.displayMatrix.state === 'known') need(isDeepStrictEqual(g.displayMatrix.value, degrees === 90
    ? ['0', '-65536', '0', '65536', '0', '0', '0', '0', '1073741824']
    : ['65536', '0', '0', '0', '65536', '0', '0', '0', '1073741824']), 'Only the exact reviewed native display matrix is qualified.', REQUIRED);
  else need(degrees === 0 && g.rotationSource === 'legacy-rotate-tag', 'A rotated source needs its exact native display matrix.', REQUIRED);
}
function hasWindowsMkvVideoShape(source) {
  return source.streams.length <= 3 && source.streams.filter(stream => stream.codec_type === 'video').length === 1
    && source.streams.every(stream => ['video', 'audio'].includes(stream.codec_type));
}

function sourcePolicy(assessment, source, identity, route) {
  if (route.inputFamily === 'mp3') {
    const mp3 = getRemuxMp3Source(assessment);
    requireMp3Source(mp3, identity);
    validateMp3SourceProbe(source, mp3);
    return freeze({ id: route.id, inputFamily: 'mp3', target: 'mp4', maximumSourceBytes: MAX_SOURCE_BYTES,
      maximumDurationSeconds: Math.ceil(mp3.sampleFrames / mp3.rate), videoInputIndex: null, audioInputIndexes: [0], ancillary: false });
  }
  const mapped = assessment.expectedOutput.streams.map(mapping => source.streams.find(stream => stream.index === mapping.inputIndex));
  if (route.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE) {
    const observation = getRemuxResolveTimecode(assessment);
    const timecode = requireResolveRemuxConsent(observation, source, route.target);
    need(fingerprintRemuxSourceIdentity(observation.identity) === fingerprintRemuxSourceIdentity(identity)
      && (timecode.videoClock.rate === 30 || timecode.videoClock.rate === 60 && route.resolve60EvidenceId
        || timecode.videoClock.rate === 24 && route.resolve24EvidenceId)
      && mapped.length === 2 && mapped.every((stream, index) => stream.index === index)
      && assessment.expectedOutput.omittedStreams.length === 1
      && assessment.expectedOutput.omittedStreams[0].inputIndex === timecode.streamIndex,
    'Resolve copy must retain the two approved streams and omit only its named timed track.', REQUIRED);
    return freeze({ id: route.id, inputFamily: 'isobmff', target: 'mp4', videoInputIndex: 0, audioInputIndexes: [1],
      ancillary: false, resolveFrameRate: timecode.videoClock.rate });
  }
  if (route.sourceEnvelope === WINDOWS_TWO_AAC) {
    assertTwoAacProbe(source);
    need(mapped.length === 3 && mapped.every((stream, index) => stream.index === index)
      && assessment.expectedOutput.omittedStreams.length === 0,
    'The measured two-track audio route preserves all three tracks in source order.', 'REMUX_TWO_AAC_SOURCE_UNQUALIFIED');
  }
  if (route.sourceEnvelope === OBS_MP4) {
    const obs = getRemuxObsMp4(assessment);
    const observation = requireObsMp4(obs, identity);
    need((observation.budget ? route.obsLongEvidenceId : route.evidenceIds[0]) === obs.evidenceId,
      'The genuine OBS source observation does not belong to this route.');
    const { MAX_SOURCE_BYTES, MAX_DURATION_MS } = require('./remux-obs-mp4-clock.cjs');
    assertObsProbe(source, observation.budget?.maxSourceBytes ?? MAX_SOURCE_BYTES,
      (observation.budget?.maxDurationMs ?? MAX_DURATION_MS) / 1000);
    need(mapped.length === 2 && mapped.every((stream, index) => stream.index === index)
      && !assessment.expectedOutput.omittedStreams.length, 'The OBS MP4 route keeps both original tracks.', 'REMUX_OBS_MP4_UNQUALIFIED');
  }
  if (route.sourceEnvelope === OBS_MKV) {
    assertObsProbe(source);
    need(mapped.length === 2 && mapped.every((stream, index) => stream.index === index)
      && !assessment.expectedOutput.omittedStreams.length, 'The OBS route keeps both original streams in order.', 'REMUX_OBS_SOURCE_UNQUALIFIED');
  }
  if ([WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA].includes(route.sourceEnvelope)) {
    if (route.sourceEnvelope === WINDOWS_RICH_MATROSKA) assertWindowsRichMatroskaProbe(source);
    else assertWindowsTimedMatroskaProbe(source);
    need(mapped.length === source.streams.length && mapped.every((stream, index) => stream.index === index)
      && assessment.expectedOutput.omittedStreams.length === 0,
    'This Matroska route preserves the complete ordered stream and chapter selection.', 'REMUX_TIMED_MATROSKA_SOURCE_UNQUALIFIED');
  }
  if (WINDOWS_ISO_CFR_ENVELOPES.includes(route.sourceEnvelope)) {
    const [video, audio] = source.streams;
    const mp4 = route.sourceEnvelope === WINDOWS_ISO_MP4_AAC;
    const videoOnly = route.sourceEnvelope === WINDOWS_ISO_MATROSKA_VIDEO;
    const brands = mp4 ? ['isom'] : ['isom', 'qt  '];
    const trackCount = videoOnly ? 1 : 2;
    const audioMatches = videoOnly || audio?.codec_type === 'audio' && audio.codec_name === 'aac' && audio.codec_tag_string === 'mp4a'
      && audio.profile === 'LC' && audio.sample_fmt === 'fltp' && audio.sample_rate === '48000'
      && audio.channels === 2 && audio.channel_layout === 'stereo';
    need(brands.includes(source.format.tags?.major_brand) && source.streams.length === trackCount && mapped.length === trackCount
      && mapped.every((stream, index) => stream.index === index) && assessment.expectedOutput.omittedStreams.length === 0
      && source.chapters.length === 0 && video?.codec_type === 'video' && video.codec_name === 'h264' && video.codec_tag_string === 'avc1'
      && video.profile === 'High' && audioMatches,
    videoOnly ? 'This MP4/MOV to MKV route needs one H.264 High video track, without original audio, omissions or chapters.'
      : `This ${mp4 ? 'MP4' : 'MP4/MOV to MKV'} route needs one H.264 High video and one 48 kHz stereo AAC-LC track, without omissions or chapters.`,
    mp4 ? 'REMUX_ISO_MP4_AAC_UNQUALIFIED' : 'REMUX_ISO_MATROSKA_SOURCE_UNQUALIFIED');
    need(['30/1', '60/1'].includes(video.avg_frame_rate) && video.r_frame_rate === video.avg_frame_rate,
      `This ${mp4 ? 'MP4' : 'MP4/MOV to MKV'} route requires 30 or 60 fps. The complete source cadence is checked before saving.`,
      mp4 ? 'REMUX_ISO_MP4_AAC_UNQUALIFIED' : 'REMUX_ISO_MATROSKA_CADENCE_UNQUALIFIED');
  }
  // This measured MOV cell cannot borrow the broader AAC/omission envelopes of
  // other routes. Inspect the whole source, so an omission cannot hide a track
  // whose muxer relationships or decoder alignment have not been measured.
  if (['h264-aac-lc-48k-stereo-v1', 'h264-aac-lc-48k-stereo-v2'].includes(route.sourceEnvelope)) {
    need(source.streams.length === 2 && mapped.length === 2 && assessment.expectedOutput.omittedStreams.length === 0
      && source.chapters.length === 0 && source.streams.filter(stream => stream.codec_type === 'video').length === 1
      && source.streams.filter(stream => stream.codec_type === 'audio').length === 1,
    'The MOV route requires exactly one video and one AAC track, no chapters or omitted/extra streams.', 'REMUX_MOV_SOURCE_SHAPE_UNQUALIFIED');
    const audio = source.streams.find(stream => stream.codec_type === 'audio');
    need(audio.codec_name === 'aac' && audio.profile === 'LC' && audio.sample_fmt === 'fltp' && audio.sample_rate === '48000'
      && audio.channels === 2 && audio.channel_layout === 'stereo',
    'The MOV route qualifies only 48kHz stereo AAC LC/fltp audio.', 'REMUX_MOV_AUDIO_UNQUALIFIED');
    // Summaries are only a pre-Start filter, never a cadence certificate. v1
    // retains its measured 30/60-only rule. v2 admits unequal positive summaries
    // up to 60fps; complete matching cadence is still required after collection.
    const video = source.streams.find(stream => stream.codec_type === 'video');
    const rates = ['avg_frame_rate', 'r_frame_rate'].map(key =>
      typeof video[key] === 'string' && /^([1-9]\d{0,15})\/([1-9]\d{0,15})$/.exec(video[key]));
    if (route.sourceEnvelope === 'h264-aac-lc-48k-stereo-v1') need(rates.every(rate => rate && [30n, 60n].some(fps => BigInt(rate[1]) === fps * BigInt(rate[2])))
      && BigInt(rates[0][1]) * BigInt(rates[1][2]) === BigInt(rates[1][1]) * BigInt(rates[0][2]),
    'MOV requires matching known 30/60fps average and nominal summaries; these summaries alone do not prove constant cadence.',
    'REMUX_MOV_RATE_UNQUALIFIED');
    else need(rates.every(rate => rate && BigInt(rate[1]) <= 60n * BigInt(rate[2])),
      'MOV v2 requires known positive average and nominal rate summaries no greater than60fps; complete cadence is checked after collection.',
      'REMUX_MOV_RATE_UNQUALIFIED');
  }
  // The genuine immutable assessment records only main-resolved, current
  // per-stream omission decisions. A missing output track alone is no grant.
  if (route.audio === 'explicitly-omitted-only') need(source.streams.filter(stream => stream.codec_type === 'audio')
    .every(stream => assessment.expectedOutput.omittedStreams.some(item => item.inputIndex === stream.index
      && item.codecType === 'audio' && item.action === 'explicitly-omitted' && assessment.request.omissionRequestIds.includes(item.decisionId))),
  'Matroska-to-MP4 requires a current explicit omission decision for every audio stream; audio preservation is not qualified.', 'REMUX_AUDIO_OMISSION_REQUIRED');
  if (route.sourceEnvelope === WINDOWS_MKV_MP4_VIDEO) need(mapped.length === 1 && hasWindowsMkvVideoShape(source)
    && assessment.expectedOutput.omittedStreams.every(stream => stream.codecType === 'audio'),
  'The Windows video copy covers one video stream and up to two explicitly omitted audio streams.', 'REMUX_MKV_VIDEO_SOURCE_UNQUALIFIED');
  if (['matroska', 'mpegts'].includes(assessment.inputFamily) && assessment.target === 'mp4'
    || assessment.inputFamily === 'isobmff' && assessment.target === 'mov') {
    for (const stream of assessment.expectedOutput.streams) {
      const metadata = stream.metadata;
      for (const item of metadata.classifications) if (item.mismatch === 'error') need(
        metadata.representations.some(rep => rep.key === item.key)
          || metadata.allowedAdditions.some(addition => addition.key.toLowerCase() === item.normalizedKey
            && addition.match === 'exact' && addition.value === metadata.preserved[item.key]),
        assessment.target === 'mp4'
          ? `${route.inputFamily === 'mpegts' ? 'MPEG-TS' : 'Matroska'}-to-MP4 cannot preserve required track tag '${item.key}' on stream ${stream.inputIndex}; no MP4 representation is declared.`
          : `ISOBMFF-to-MOV cannot preserve required track tag '${item.key}' on stream ${stream.inputIndex}; no MOV representation is declared.`,
        'REMUX_TRACK_TAG_UNREPRESENTABLE');
    }
  }
  need(source.mediaEvidence.container.relationships.state === 'known' && (route.inputFamily === 'mpegts' ? source.programs.length === 1 : source.programs.length === 0) && source.stream_groups.length === 0
    && source.streams.every(stream => stream.codec_type !== 'data'), 'Programs, unknown relationships, groups and timed data/timecode remain unqualified.', REQUIRED);
  need(source.format.size === identity.size, 'Observed source size must match the current exact source identity.', REQUIRED);
  positiveTime(source.mediaEvidence.container.durationSeconds, 'container duration');
  need(source.streams.filter(stream => stream.codec_type === 'video' && Number(stream.disposition?.attached_pic || 0) === 0).length === 1,
    'The initial Remux envelope requires exactly one non-cover primary video.', REQUIRED);
  const videos = mapped.filter(stream => stream.codec_type === 'video'), audio = mapped.filter(stream => stream.codec_type === 'audio');
  need(videos.length === 1 && videos[0].index === assessment.expectedOutput.selectedVideoInputIndex && Number(videos[0].disposition?.attached_pic || 0) === 0,
    'The single primary video must remain mapped.', REQUIRED);
  const video = videos[0], ve = source.mediaEvidence.streams.find(item => item.index === video.index);
  // Root's explicit singleton policy has no selection effect only when the
  // source AND actual output contain one track of that type. Output validation
  // checks the latter and emits the single disclosed normalization warning.
  need(!(route.inputFamily === 'matroska' && route.target === 'mp4') || Number(video.disposition?.default || 0) === 1
    || qualifiedSingletonDefault(source, route.inputFamily, route.target, 'video'),
  'MP4 cannot preserve this non-singleton default disposition with the qualified muxer.', 'REMUX_DEFAULT_DISPOSITION_UNREPRESENTABLE');
  const av1Copy = route.sourceEnvelope === AV1_ENVELOPE;
  const mkvAacClock = getRemuxMkvAacClock(assessment);
  need(Boolean(mkvAacClock?.av1) === av1Copy, 'AV1 requires its own measured MP4 clock.', REQUIRED);
  if (av1Copy) {
    const format = mkvAacClock.av1;
    need(video.codec_name === 'av1' && video.pix_fmt === 'yuv420p' && video.field_order === 'progressive'
      && video.width === format.width && video.height === format.height && video.r_frame_rate === format.fps + '/1'
      && video.avg_frame_rate === video.r_frame_rate && mapped.length === 2 && !mkvAacClock.shiftSamples
      && video.extradata_hash === 'SHA256:' + mkvAacClock.videoConfig,
    'The exact AV1 and AAC clock does not match this source.', REQUIRED);
  } else {
    need(([OBS_MKV, OBS_MP4].includes(route.sourceEnvelope) || video.codec_name === 'h264' && video.field_order === 'progressive') && video.pix_fmt === 'yuv420p'
      && Number.isSafeInteger(video.width) && Number.isSafeInteger(video.height) && video.width > 0 && video.height > 0
      && video.width <= 1920 && video.height <= 1920 && video.width * video.height <= 1920 * 1080,
    'Only bounded progressive8-bit H264 yuv420p video is in the reviewed Remux envelope.', REQUIRED);
  }
  need(['color_transfer', 'color_primaries', 'color_space'].every(key => video[key] === 'bt709') && video.color_range === 'tv'
    && ve && ve.hdr.entries.length === 0, 'Explicit coherent BT709 limited-range SDR without HDR metadata is required.', REQUIRED);
  for (const field of ['avg_frame_rate', 'r_frame_rate']) { const r = ratio(video[field]); need(r.n > 0n && r.n <= 60n * r.d, 'Source video rate exceeds the reviewed60fps envelope.', REQUIRED); }
  geometry(ve, route);
  need((video.side_data_list || []).every(item => item.side_data_type === 'Display Matrix'), 'Unreviewed video stream side data is unavailable.', REQUIRED);
  need(audio.length <= 2, 'At most two measured AAC audio tracks are qualified.', REQUIRED);
  if (route.verificationMethod === AAC_CLOCK_METHOD) {
    need(audio.length === 1 && mkvAacClock && !assessment.request.omissionRequestIds.length,
      'The measured AAC clock route needs a current exact source without omissions.', REQUIRED);
    requireMkvAacClock(mkvAacClock, identity);
  } else {
    need(!mkvAacClock, 'A Matroska audio clock cannot select a different Remux policy.', REQUIRED);
    if (route.sourceEnvelope !== OBS_MP4 && assessment.inputFamily === 'matroska' && assessment.target !== 'matroska' && audio.some(stream => stream.codec_name === 'aac'))
      fail('Matroska AAC to MP4/MOV remains refused: retained priming, decoded tail and delayed-track samples change.', REQUIRED);
  }
  if (assessment.target === 'matroska' && audio.some(stream => /^pcm_/.test(stream.codec_name)))
    fail('PCM to Matroska remains refused: explicit native channel-layout semantics were lost in retained evidence.', REQUIRED);
  for (const stream of audio) need(stream.codec_name === 'aac' && stream.profile === 'LC' && stream.sample_fmt === 'fltp'
    && ['44100', '48000'].includes(stream.sample_rate) && (stream.channels === 1 && stream.channel_layout === 'mono'
      || stream.channels === 2 && stream.channel_layout === 'stereo') && !(stream.side_data_list || []).length,
  'Only measured44.1/48kHz AAC LC mono/stereo audio belongs to this Remux envelope.', REQUIRED);
  // The measured frame-probe diagnostic covers one preserved TTF only. An
  // omitted attachment is still encountered by source FFprobe, but has no
  // complete payload proof in this route; refuse before offering Start.
  const sourceAttachments = source.streams.filter(stream => stream.codec_type === 'attachment');
  need(sourceAttachments.length <= 1 && sourceAttachments.every(stream => mapped.some(item => item.index === stream.index)),
    'This route requires preserving its single attachment. Restore the attachment selection; omitted or multiple attachments need separate inspection qualification.', REQUIRED);
  const ancillary = mapped.filter(stream => !['video', 'audio'].includes(stream.codec_type));
  need(!ancillary.length && !source.chapters.length || route.allowAncillary, 'This route has no complete ancillary/chapter qualification.', REQUIRED);
  need(ancillary.every(stream => stream.codec_type === 'subtitle' && ['subrip', 'ass'].includes(stream.codec_name)
    || stream.codec_type === 'attachment' && stream.codec_name === 'ttf'), 'Only the measured SubRip/ASS coded events and TTF attachment payload representation are in this ancillary subset.', REQUIRED);
  need(!assessment.expectedOutput.auxiliaryStreams.chapterCarrierQualificationRequired, 'MP4/MOV chapter carriers remain unqualified.', REQUIRED);
  return freeze({ id: route.id, inputFamily: route.inputFamily, target: route.target, maximumSourceBytes: null, maximumDurationSeconds: null,
    videoInputIndex: video.index, audioInputIndexes: audio.map(stream => stream.index), ancillary: ancillary.length > 0 || source.chapters.length > 0 });
}

class RemuxOperations {
  #runtime; #policyIdentity; #policies; #epoch = 0; #plans = new WeakMap(); #selections = new WeakMap(); #latest = new Map(); #outputIds = new Set(); #obsMp4Observations = new WeakSet(); #obsLong = null;
  constructor(options) {
    record(options, ['runtimeIdentity', 'policies', 'policyIdentity', 'obsLongPreparation'], ['runtimeIdentity', 'policyIdentity'], 'Main Remux policy catalog');
    this.#runtime = digest(options.runtimeIdentity, 'Paired runtime'); this.#policyIdentity = id(options.policyIdentity, 'Remux policy');
    this.#policies = (own(options, 'policies') ? list(options.policies, 32, 'Reviewed Remux policies') : []).map(policy);
    const isoCopies = this.#policies.filter(item => item.inputFamily === 'isobmff' && item.target === 'mp4');
    const isoEnvelopes = new Set(isoCopies.map(item => item.sourceEnvelope));
    const disjointIso = isoCopies.length > 1 && isoEnvelopes.size === isoCopies.length
      && isoCopies.every(item => item.runtimeIdentity === this.#runtime
        && [WINDOWS_TWO_AAC, WINDOWS_ISO_MP4_AAC, RESOLVE_TIMECODE_ENVELOPE].includes(item.sourceEnvelope));
    const isoMkvCopies = this.#policies.filter(item => item.inputFamily === 'isobmff' && item.target === 'matroska');
    const disjointIsoMkv = isoMkvCopies.length === 2 && isoMkvCopies.every(item => item.runtimeIdentity === this.#runtime)
      && isoMkvCopies.some(item => item.sourceEnvelope === WINDOWS_ISO_MATROSKA)
      && isoMkvCopies.some(item => item.sourceEnvelope === WINDOWS_ISO_MATROSKA_VIDEO);
    const mkvCopies = this.#policies.filter(item => item.inputFamily === 'matroska' && item.target === 'mp4');
    const mkvMethods = mkvCopies.map(item => [AV1_ENVELOPE, WINDOWS_MKV_MP4_VIDEO].includes(item.sourceEnvelope)
      ? item.sourceEnvelope : item.verificationMethod);
    const disjointMkv = mkvCopies.length > 1 && mkvCopies.every(item => item.runtimeIdentity === this.#runtime)
      && new Set(mkvMethods).size === mkvMethods.length
      && mkvMethods.every(method => [AAC_CLOCK_METHOD, AV1_ENVELOPE, OBS_MP4_METHOD, WINDOWS_MKV_MP4_VIDEO].includes(method))
      ? mkvCopies.length - 1 : 0;
    const timedMkvCopies = this.#policies.filter(item => item.inputFamily === 'matroska' && item.target === 'matroska');
    const disjointTimed = timedMkvCopies.length > 1 && timedMkvCopies.every(item => item.runtimeIdentity === this.#runtime
      && [WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA, OBS_MKV].includes(item.sourceEnvelope))
      && new Set(timedMkvCopies.map(item => item.sourceEnvelope)).size === timedMkvCopies.length;
    need(new Set(this.#policies.map(item => item.id)).size === this.#policies.length
      && new Set(this.#policies.map(item => `${item.inputFamily}:${item.target}`)).size
        + (disjointIso ? isoCopies.length - 1 : 0) + Number(disjointIsoMkv) + disjointMkv + (disjointTimed ? timedMkvCopies.length - 1 : 0) === this.#policies.length,
    'Reviewed Remux policies must have unique identities and routes. Only the disjoint Windows ISO and Matroska pairs can share a target.');
    if (own(options, 'obsLongPreparation')) {
      const { isObsLongPreparation } = require('./remux-obs-long-preparation.cjs');
      need(this.#runtime === REGULAR_WINDOWS_PAIR && this.#policies.some(row => row.obsLongEvidenceId)
        && isObsLongPreparation(options.obsLongPreparation), 'The paged OBS clock requires current Windows policy ownership.');
      this.#obsLong = options.obsLongPreparation;
    }
    freeze(this.#policies);
  }
  allowsResolveTimecode(target, cadence = '30/1') {
    return target === 'mp4' && this.#policies.some(row => row.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE
      && row.runtimeIdentity === this.#runtime && (cadence === '30/1' || cadence === '60/1' && Boolean(row.resolve60EvidenceId)
        || cadence === '24/1' && Boolean(row.resolve24EvidenceId)));
  }
  allowsStandaloneMp3(target) {
    return target === 'mp4' && this.#policies.some(row => row.inputFamily === 'mp3' && row.runtimeIdentity === this.#runtime);
  }
  allowsMkvAacClock(target) {
    return target === 'mp4' && this.#policies.some(row => row.verificationMethod === AAC_CLOCK_METHOD && row.runtimeIdentity === this.#runtime);
  }
  allowsObsMp4(target) {
    return target === 'mp4' && this.#policies.some(row => row.sourceEnvelope === OBS_MP4 && row.runtimeIdentity === this.#runtime);
  }
  async observeObsMp4({ file, identity, probe, signal }) {
    const route = this.#policies.find(row => row.sourceEnvelope === OBS_MP4 && row.runtimeIdentity === this.#runtime);
    need(route, 'No OBS MP4 native shape policy is available on this runtime.', 'REMUX_OBS_MP4_UNQUALIFIED');
    const epoch = this.#epoch;
    const observation = await observeObsMp4({ file, identity, probe, signal, evidenceId: route.evidenceIds[0], longOwner: this.#obsLong, longEvidenceId: route.obsLongEvidenceId });
    need(this.#epoch === epoch, 'The OBS MP4 inspection was invalidated.', STALE);
    this.#obsMp4Observations.add(observation);
    return observation;
  }
  allowsMkvVideoCopy(target) {
    return target === 'mp4' && this.#policies.some(row => row.sourceEnvelope === WINDOWS_MKV_MP4_VIDEO && row.runtimeIdentity === this.#runtime);
  }
  #current(plan) {
    const state = plan && typeof plan === 'object' ? this.#plans.get(plan) : null;
    need(state && state.epoch === this.#epoch && this.#latest.get(state.request.fileId) === plan, 'Only this owner\'s current genuine Remux plan is usable.', PLAN_REQUIRED); return state;
  }
  prepare(options) {
    record(options, ['assessment', 'input', 'output', 'outputId', 'sourceIdentity', 'request']);
    const request = validateRemuxRequest(options.request); this.#latest.delete(request.fileId);
    const source = getRemuxAssessmentSource(options.assessment), identity = sourceIdentity(options.sourceIdentity);
    need(options.input === identity.canonicalPath && isDeepStrictEqual(request, options.assessment.request)
      && options.assessment.sourceFingerprint === hash(identity), 'Assessment, request, path and exact current source identity must agree.');
    const routes = this.#policies.filter(item => item.inputFamily === options.assessment.inputFamily && item.target === request.target);
    const resolveTimecode = getRemuxResolveTimecode(options.assessment);
    const obsMp4 = getRemuxObsMp4(options.assessment);
    need(!obsMp4 || this.#obsMp4Observations.has(obsMp4), 'The exact OBS MP4 inspection belongs to another policy owner.', REQUIRED);
    let route = routes[0];
    if (options.assessment.inputFamily === 'isobmff' && request.target === 'mp4'
        && (routes.length > 1 || resolveTimecode || routes[0]?.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE)) {
      const envelope = resolveTimecode ? RESOLVE_TIMECODE_ENVELOPE
        : source.streams.length === 2 ? WINDOWS_ISO_MP4_AAC : WINDOWS_TWO_AAC;
      route = routes.find(item => item.sourceEnvelope === envelope);
    } else if (options.assessment.inputFamily === 'matroska' && request.target === 'matroska'
        && (routes.length > 1 || routes[0]?.sourceEnvelope === OBS_MKV)) {
      const envelope = routes.some(item => item.sourceEnvelope === OBS_MKV) && hasObsVideo(source) ? OBS_MKV
        : hasWindowsRichMatroskaStreams(source) ? WINDOWS_RICH_MATROSKA : WINDOWS_TIMED_MATROSKA;
      route = routes.find(item => item.sourceEnvelope === envelope);
    } else if (options.assessment.inputFamily === 'matroska' && request.target === 'mp4'
        && (routes.length > 1 || routes[0]?.verificationMethod === OBS_MP4_METHOD)) {
      if (obsMp4 || this.allowsObsMp4(request.target) && hasObsVideo(source)) {
        route = obsMp4 && routes.find(item => item.verificationMethod === OBS_MP4_METHOD);
      } else {
        // The clock is a private held-file witness. Any failure in its chosen
        // route must refuse the file without retrying an omission plan.
        const clock = getRemuxMkvAacClock(options.assessment);
        route = clock
          ? routes.find(item => item.verificationMethod === AAC_CLOCK_METHOD && (item.sourceEnvelope === AV1_ENVELOPE) === Boolean(clock.av1))
          : routes.find(item => item.sourceEnvelope === WINDOWS_MKV_MP4_VIDEO);
      }
    } else if (routes.length === 2 && request.target === 'matroska') {
        route = routes.find(item => item.sourceEnvelope === (source.streams.length === 1 ? WINDOWS_ISO_MATROSKA_VIDEO : WINDOWS_ISO_MATROSKA));
    }
    need(route && route.runtimeIdentity === this.#runtime,
      'No reviewed main-private route applies to this Remux source, target and exact paired runtime.', REQUIRED);
    const facts = sourcePolicy(options.assessment, source, identity, route), epoch = this.#epoch;
    need(route.evidenceIds.length > 0, 'MPEG-TS to MP4 awaits measured route evidence; Start is disabled.', REQUIRED);
    const evidenceId = obsMp4?.evidenceId ?? (facts.resolveFrameRate === 60 ? route.resolve60EvidenceId
      : facts.resolveFrameRate === 24 ? route.resolve24EvidenceId : route.evidenceIds[0]);
    const costs = deriveRemuxAssessmentBudget(options.assessment, identity.size, route.verificationMethod);
    const twoAac = route.sourceEnvelope === WINDOWS_TWO_AAC;
    const linkedResolve = route.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE;
    const windowsRich = route.sourceEnvelope === WINDOWS_RICH_MATROSKA;
    const windowsTimed = windowsRich || route.sourceEnvelope === WINDOWS_TIMED_MATROSKA;
    const obsMkv = route.sourceEnvelope === OBS_MKV;
    const aacTailRestoration = route.sourceEnvelope === WINDOWS_ISO_MP4_AAC;
    const args = buildRemuxQualificationArgs({ assessment: options.assessment, input: options.input, output: options.output, outputId: options.outputId,
      ...(twoAac || linkedResolve || obsMp4 ? { sourceEnvelope: route.sourceEnvelope } : {}) });
    const outputId = options.outputId.toLowerCase();
    need(!this.#outputIds.has(outputId), 'Every prepare requires a fresh output identity; cancelled or superseded output identities cannot be reused.');
    const validator = createRemuxValidator({ requireQualification: binding => {
      need(this.#epoch === epoch && binding.assessment === options.assessment && binding.runtimeIdentity === this.#runtime
        && binding.cellId === route.id && binding.inputFamily === route.inputFamily && binding.target === route.target,
      'Current genuine assessment and reviewed route qualification are required.', REQUIRED);
      // A new assessment requirement cannot silently inherit an older reviewed
      // policy merely because a future contract adds its name to this list.
      need(binding.requirementIds.every(requirement => /^(?:codec:|dispositions:|track-tags:|side-data:)/.test(requirement)
        || ['media-content-and-timeline', 'chapters-and-container-tags', `provenance:${route.target}`,
          'publication-and-lifecycle', 'mov-family-metadata-mode', ...(linkedResolve ? [RESOLVE_TIMECODE_ENVELOPE] : []), ...(route.inputFamily === 'mpegts' ? ['transport-timestamps-and-framing'] : [])].includes(requirement)), 'This route contains an unreviewed qualification requirement.', REQUIRED);
      return { status: 'verified', runtimeIdentity: this.#runtime, operation: 'remux', inputFamily: route.inputFamily, target: route.target,
        cellId: route.id, evidenceId, requirementIds: [...binding.requirementIds], maxTimestampError: route.inputFamily === 'mpegts' || twoAac || linkedResolve || aacTailRestoration || windowsRich || obsMkv || obsMp4 || route.sourceEnvelope === AV1_ENVELOPE ? EXACT_TIMING : TIMING,
        maxChapterError: windowsTimed ? EXACT_TIMING : TIMING };
    } });
    const innerPlan = validator.prepare({ assessment: options.assessment, runtimeIdentity: this.#runtime, cellId: route.id, outputId: options.outputId });
    const sourceProbeFingerprint = remuxProbeFingerprint(source, route.inputFamily), contract = freeze({ operation: 'remux', range: { kind: 'full' }, target: request.target, request });
    const description = { operation: 'remux', compatibilityPath: false, verificationMethod: route.verificationMethod,
      verificationClaim: remuxVerificationDescription(route.verificationMethod, route.inputFamily), args, contract, expectedOutput: options.assessment.expectedOutput,
      sourceProbeFingerprint, runtimeIdentity: this.#runtime, ...((twoAac || windowsTimed || linkedResolve || obsMkv || obsMp4) ? { sourceEnvelope: route.sourceEnvelope } : {}),
      ...(aacTailRestoration ? { aacTailRestoration } : {}) };
    const plan = freeze({ ...description, planFingerprint: hash({ ...description, sourceIdentity: identity, outputId: options.outputId.toLowerCase(),
      policyIdentity: this.#policyIdentity, route, epoch,
      ...(route.inputFamily === 'mp3' ? { sourceSha256: getRemuxMp3Source(options.assessment).sha256 } : {}),
      ...(obsMp4 ? { obsMp4 } : {}),
      ...(route.verificationMethod === AAC_CLOCK_METHOD ? { mkvAacClock: getRemuxMkvAacClock(options.assessment) } : {}) }) });
    this.#plans.set(plan, { epoch, request, identity: freeze(identity), sourceProbeFingerprint, route, facts, costs, evidenceId, validator, innerPlan,
      assessment: options.assessment, input: options.input, outputId: options.outputId.toLowerCase(), invocationOutput: null, selected: false });
    this.#outputIds.add(outputId); this.#latest.set(request.fileId, plan); return plan;
  }
  #bindings(options) {
    record(options, BINDINGS); const state = this.#current(options.plan);
    need(options.settings === null && options.environment === null && options.runtimeIdentity === this.#runtime
      && options.sourceProbeFingerprint === state.sourceProbeFingerprint && isDeepStrictEqual(sourceIdentity(options.sourceIdentity), state.identity),
    'Prepared source, probe, runtime and null Remux encoder settings/environment must remain current.');
    record(options.budget, Object.keys(BUDGET)); need(isDeepStrictEqual(options.budget, BUDGET) && options.executionBudgetMs === EXECUTION_MS,
      'The exact complete Remux evidence and active execution budgets are required.');
    return state;
  }
  select(options) {
    try {
      const state = this.#bindings(options), token = Object.freeze({});
      const result = freeze({ controlsRequired: true, remux: true, ...state.costs, verificationMethod: state.route.verificationMethod,
        verificationClaim: remuxVerificationDescription(state.route.verificationMethod, state.route.inputFamily),
        evidenceIds: state.route.evidenceIds, policyIdentity: this.#policyIdentity,
        qualification: { status: 'verified', operation: 'remux', runtimeIdentity: this.#runtime, inputFamily: state.route.inputFamily,
          target: state.route.target, cellId: state.route.id, evidenceId: state.evidenceId,
          maxTimestampError: state.route.inputFamily === 'mpegts' || [WINDOWS_TWO_AAC, WINDOWS_ISO_MP4_AAC, WINDOWS_RICH_MATROSKA, RESOLVE_TIMECODE_ENVELOPE, OBS_MKV, OBS_MP4].includes(state.route.sourceEnvelope) ? EXACT_TIMING : TIMING,
          maxChapterError: [WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA].includes(state.route.sourceEnvelope) ? EXACT_TIMING : TIMING }, sourcePolicy: state.facts });
      state.selected = true; this.#selections.set(token, { epoch: this.#epoch, plan: options.plan, result }); return token;
    } catch (error) { throw new ToolError(REQUIRED, error.message); }
  }
  requireCurrent(selection, options) {
    try {
      const entry = selection && typeof selection === 'object' ? this.#selections.get(selection) : null;
      need(entry && entry.epoch === this.#epoch && options?.plan === entry.plan, 'A current genuine selection from this owner is required.');
      this.#bindings(options); return entry.result;
    } catch (error) { throw new ToolError(STALE, error.message); }
  }
  resolveInvocation(plan, options) {
    record(options, ['output']); const state = this.#current(plan), output = localPath(options.output);
    need(state.selected && !samePath(output, state.input), 'A selected genuine plan and distinct main-owned stage are required.');
    need(state.invocationOutput === null || state.invocationOutput === output, 'A prepared Remux invocation cannot be rebound to another stage.', STALE);
    state.invocationOutput = output; const args = [...plan.args]; args[args.length - 1] = output; return freeze(args);
  }
  bindRestoredStage(plan, original, stage) {
    const state = this.#current(plan);
    need(state.selected && [WINDOWS_ISO_MP4_AAC, OBS_MP4].includes(state.route.sourceEnvelope) && state.invocationOutput === original?.file
      && !state.restoredOutput, 'This selected invocation cannot accept a restored validation stage.', STALE);
    state.restoredOutput = requireRestoredStage(stage, original);
  }
  validate(plan, outputProbe, collectorReceipt, optional = {}) {
    record(optional, ['movRepresentationReceipt', 'outputFileSha256'], []); const state = this.#current(plan);
    need(state.selected && state.invocationOutput !== null, 'Validation requires a selected plan and its bound actual invocation stage.');
    const { getCollectedRemuxEvidence, getCollectedMovRepresentation } = require('./remux-evidence.cjs');
    const bindings = { assessment: state.assessment, runtimeIdentity: this.#runtime, outputId: state.outputId };
    const essence = getCollectedRemuxEvidence(collectorReceipt, bindings), collectedMov = getCollectedMovRepresentation(collectorReceipt, bindings);
    need(essence.verificationMethod === state.route.verificationMethod,
      'Collected verification method differs from the main-reviewed route.', 'REMUX_VERIFICATION_METHOD');
    need(state.route.sourceEnvelope !== WINDOWS_TWO_AAC || collectorReceipt.windowsTwoAac?.complete === true,
      'This two-track MP4 copy needs complete exact clocks and native track evidence.', 'REMUX_TWO_AAC_NATIVE');
    need(state.route.sourceEnvelope !== WINDOWS_ISO_MP4_AAC || collectorReceipt.windowsSingleAac?.complete === true,
      'This single-track MP4 copy needs the complete exact AAC timing and PCM witness.', 'REMUX_AAC_TAIL_UNVERIFIED');
    if (state.route.sourceEnvelope === WINDOWS_RICH_MATROSKA) {
      const evidence = collectorReceipt.nativeInventory;
      need(evidence?.complete === true && [evidence.source,evidence.output].every(side =>
        side.chapterDisplays?.length === 2 && side.subtitleTracks?.length === 2
        && side.subtitleTracks.every((track,i) => track.index === i + 2 && track.blocks.length > 0)),
      'Both subtitle tracks and the exact chapters are required on both sides.', 'REMUX_NATIVE_TIMED_MATROSKA');
    } else if (state.route.sourceEnvelope === WINDOWS_TIMED_MATROSKA) {
      const evidence = collectorReceipt.nativeInventory;
      const property = state.assessment.expectedOutput.chapters.length ? 'chapterDisplays' : 'subtitleBlocks';
      need(evidence?.complete === true && evidence.source[property]?.length > 0 && evidence.output[property]?.length > 0,
        'This Matroska copy requires complete native chapter or timed text evidence on both sides.', 'REMUX_NATIVE_TIMED_MATROSKA');
    }
    if (WINDOWS_ISO_CFR_ENVELOPES.includes(state.route.sourceEnvelope)) {
      const sourceVideo = essence.streams.find(stream => stream.codecType === 'video')?.source;
      const cadence = sourceVideo?.cadence;
      const rate = getRemuxAssessmentSource(state.assessment).streams[0].avg_frame_rate.split('/')[0];
      const mp4 = state.route.sourceEnvelope === WINDOWS_ISO_MP4_AAC;
      // Matroska's millisecond clock can alternate adjacent frame durations.
      // The validator still checks every staged interval at the existing bound.
      need(sourceVideo?.complete === true && cadence?.classification === 'constant'
        && cadence.firstStep?.numerator === '1' && cadence.firstStep.denominator === rate,
      `This ${mp4 ? 'MP4' : 'MP4/MOV to MKV'} route needs complete constant cadence matching the inspected source rate.`,
      mp4 ? 'REMUX_ISO_MP4_AAC_UNQUALIFIED' : 'REMUX_ISO_MATROSKA_CADENCE_UNQUALIFIED');
    }
    // The collector's own observation is the MOV representation; a caller may
    // pass only that same receipt, never a different one in its place.
    need(!own(optional, 'movRepresentationReceipt') || collectedMov !== null && optional.movRepresentationReceipt === collectedMov,
      "A MOV representation must be the collector's own observation of this output.");
    need(collectorReceipt.sourcePath === state.input && collectorReceipt.outputPath === (state.restoredOutput?.file || state.invocationOutput)
      && collectorReceipt.sourceProbeFingerprint === state.sourceProbeFingerprint
      && collectorReceipt.outputProbeFingerprint === remuxProbeFingerprint(outputProbe, state.route.inputFamily), 'Collected evidence belongs to another actual source, output path or probe.');
    for (const stamp of [collectorReceipt.sourceBefore, collectorReceipt.sourceAfter]) need(stamp
      && SOURCE_FIELDS.slice(1, -1).every(key => stamp[key] === state.identity[key]), 'Collected source identity differs from its prepared identity.');
    digest(essence.outputFileSha256, 'Complete owned output seal');
    need(!state.restoredOutput || essence.outputFileSha256 === state.restoredOutput.sha256,
      'The sealed stage bytes differ from the exclusively written restoration.', 'REMUX_AAC_TAIL_UNVERIFIED');
    need(!own(optional, 'outputFileSha256') || optional.outputFileSha256 === essence.outputFileSha256, 'The supplied output seal differs from complete collected bytes.');
    if (state.route.inputFamily === 'mp3') {
      const source = getRemuxMp3Source(state.assessment), copy = essence.mp3Copy;
      need(copy && copy.sourceSha256 === source.sha256 && copy.orderedPacketPayloadSha256 === source.sha256
        && copy.rate === source.rate && copy.channels === source.channels && copy.packets === source.packets
        && copy.sampleFrames === source.sampleFrames && copy.outputSha256 === essence.outputFileSha256
        && HASH.test(copy.pcmS32leSha256), 'Complete MP3 copy verification differs from the prepared source.', 'MP3_COPY_UNVERIFIED');
      return freeze({ valid: true, errors: [], warnings: [{ code: 'REMUX_MP3_COMPATIBILITY', message: COPY_NOTICE }],
        version: 1, operation: 'remux', target: 'mp4', verificationMethod: essence.verificationMethod,
        verificationClaim: essence.verificationClaim });
    }
    if (state.route.sourceEnvelope === 'h264-aac-lc-48k-stereo-v1') {
      // Rate summaries are only an early filter. Publication requires complete
      // source/output cadence from this plan's genuine bound collector receipt;
      // caller copies and optional metadata receipts cannot supply this fact.
      const videos = essence.streams.filter(stream => stream.codecType === 'video');
      need(videos.length === 1 && ['source', 'output'].every(side => videos[0][side]?.cadence?.classification === 'constant'),
        'MOV requires complete constant cadence on both collected source and output video.', 'REMUX_MOV_CADENCE_UNQUALIFIED');
    }
    if (state.route.sourceEnvelope === 'h264-aac-lc-48k-stereo-v2') {
      // Only this plan's genuine collector receipt can supply these witnesses.
      // The unchanged validator below checks their full structure and every
      // native unit, PTS, duration and interval at the existing 1/500s ceiling.
      const videos = essence.streams.filter(stream => stream.codecType === 'video');
      const before = videos[0]?.source, after = videos[0]?.output;
      need(videos.length === 1 && before?.complete === true && after?.complete === true
        && ['constant', 'variable'].includes(before.cadence?.classification)
        && before.cadence.classification === after.cadence?.classification,
      'MOV v2 requires matching complete constant or variable source/output cadence; insufficient cadence is unqualified.',
      'REMUX_MOV_CADENCE_UNQUALIFIED');
      if (before.cadence.classification === 'constant') {
        // Equal rate summaries alone can also describe VFR. Once complete
        // collection establishes CFR, retain v1's exact source-rate envelope;
        // the unchanged validator still compares the actual output's timing.
        const video = getRemuxAssessmentSource(state.assessment).streams.find(stream => stream.codec_type === 'video');
        const rates = ['avg_frame_rate', 'r_frame_rate'].map(key =>
          typeof video[key] === 'string' && /^([1-9]\d{0,15})\/([1-9]\d{0,15})$/.exec(video[key]));
        need(rates.every(rate => rate && [30n, 60n].some(fps => BigInt(rate[1]) === fps * BigInt(rate[2])))
          && BigInt(rates[0][1]) * BigInt(rates[1][2]) === BigInt(rates[1][1]) * BigInt(rates[0][2]),
        'MOV v2 constant cadence requires the matching known30/60fps average and nominal summaries qualified by v1.',
        'REMUX_MOV_RATE_UNQUALIFIED');
      }
    }
    return state.validator.validate({ plan: state.innerPlan, outputProbe, essenceEvidence: essence,
      ...(collectedMov ? { movRepresentationReceipt: collectedMov } : {}) });
  }
  invalidate() { this.#epoch++; this.#latest.clear(); this.#obsLong?.invalidate(); }
  drainPreparationEvidence() { return this.#obsLong?.drain(); }
  discardPreparationSource(identity) { this.#obsLong?.discard(identity); }
}

module.exports = { RemuxOperations, fingerprintRemuxSourceIdentity, deriveRemuxBudget, deriveRemuxAssessmentBudget,
  WINDOWS_ISO_MATROSKA, WINDOWS_ISO_MATROSKA_VIDEO, WINDOWS_ISO_MP4_AAC, WINDOWS_MKV_MP4_VIDEO, hasWindowsMkvVideoShape };
