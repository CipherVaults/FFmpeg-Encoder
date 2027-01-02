'use strict';

// Main's production wiring. Neither persisted state nor renderer requests can
// choose a catalog, executable, device observation or evidence namespace.
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const { OperationRuntimeObserver, parseNvidiaObservation } = require('./operation-runtime.cjs');
const { OperationFamilySelector, WINDOWS_FLAC_RANGE, WINDOWS_LONG_FULL_COPY, WINDOWS_LONG_FULL_COPY_RESOURCE_POLICY,
  usesWindowsLongFullCopyBudget } = require('./operation-family.cjs');
const { openEvidenceStorage } = require('./operation-storage.cjs');
const { RemuxOperations } = require('./remux-operation.cjs');
const { REMUX_POLICIES, REMUX_POLICY_ID, REGULAR_WINDOWS_REMUX_POLICIES, REGULAR_WINDOWS_REMUX_POLICY_ID } = require('./remux-catalog.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { checkCapabilities } = require('./capabilities.cjs');
const { WINDOWS_SUBRIP_FAMILY } = require('./operation-subrip.cjs');
const { WINDOWS_AAC_PACKET_RANGE, AAC_PACKET_RANGE_CLOCK } = require('./operation-aac-range-source.cjs');
const { WINDOWS_CHAPTER_RANGE, WINDOWS_CHAPTER_FLAC_RANGE } = require('./operation-chapter-range.cjs');
const { WINDOWS_AAC_FAMILY, EXPLICIT_AAC_DISCARD_CLOCK, EXPLICIT_AAC_DISCARD_ALIGNMENT,
  WINDOWS_NVENC_AAC_FAMILY, WINDOWS_NVENC_AAC_CLOCK, WINDOWS_NVENC_AAC_SETTINGS,
  WINDOWS_NVENC_LONG_AAC_FAMILY, WINDOWS_NVENC_LONG_AAC_CLOCK } = require('./operation-aac-discard-clock.cjs');
const { FAMILIES, POLICY_ID } = require('./operation-catalog.cjs');
const { UHD_FULL_FAMILY_ID, UHD_FULL_RESOURCE_POLICY, RESIZE_1440_FAMILY_ID, RESIZE_1440_RESOURCE_POLICY,
  WINDOWS_LONG_FLAC_FAMILY_ID, WINDOWS_LONG_FLAC_RESOURCE_POLICY } =
  require('./operation-resource-budget.cjs');
const { HdrOperations } = require('./hdr-operation.cjs');
const { HDR_POLICIES, HDR_POLICY_ID } = require('./hdr-catalog.cjs');
const { EncodePreservationOperations } = require('./encode-preservation.cjs');
const { loadEncodePreservationPolicies, ENCODE_PRESERVATION_POLICY_ID,
  loadResolveEncodePolicies, RESOLVE_ENCODE_PRESERVATION_POLICY_ID } = require('./encode-preservation-catalog.cjs');

const EVIDENCE_BUDGET = Object.freeze({ sourceDecode: 'complete', timeoutMs: 120000,
  maxFrameBytes: 8 * 1024 * 1024, maxPcmBytes: 128 * 1024 * 1024,
  maxRecords: 20000, maxSpoolBytes: 32 * 1024 * 1024 });
const EXECUTION_BUDGET_MS = 600000;

const RESIZE_SETTINGS = Object.freeze({ profileId: 'h265-cpu', preset: 'slow', quality: 25 });
const RESIZE_TOLERANCES = Object.freeze({ videoTimestampUs: 1067, audioTimestampUs: 1042,
  avSyncUs: 2109, durationUs: 1088, sampleCount: 0 });
const RESIZE_LONG_RUN = '73532990-b3ff-4aef-81fd-2e8809d56f80';

function resizeFamily(id, resourcePolicy, evidence, shortRun) {
  const endpointId = `windows-91-q2n:${RESIZE_LONG_RUN}:${evidence}:endpoints`;
  const interiorId = `windows-91-q2n:${RESIZE_LONG_RUN}:${evidence}:interior`;
  return Object.freeze({
    id, resourcePolicy, runtimeIdentity: REGULAR_WINDOWS_PAIR, environment: null, settings: RESIZE_SETTINGS,
    qualification: Object.freeze({ evidenceId: endpointId, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      containerDuration: 'end-timestamp', tolerances: RESIZE_TOLERANCES }),
    timingQualification: Object.freeze({ evidenceId: interiorId, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      videoDurationUs: 1067, audioTimelineUs: 1042, aac: null }),
    evidenceIds: Object.freeze([endpointId, interiorId, `windows-91-q2n:${shortRun}:${evidence}:short`]),
  });
}

const WINDOWS_AAC_LAB = 'c38c5ef3-0e2f-428d-ad66-0bd7c61faf3f';
const WINDOWS_AAC_SERVICE = '6822d578-d758-4f1b-91a1-e5f7bcf8973c';
const WINDOWS_AAC_ENDPOINT = WINDOWS_AAC_LAB + ':endpoints';
const WINDOWS_AAC_INTERIOR = WINDOWS_AAC_LAB + ':interior';
const WINDOWS_AAC_RANGE = Object.freeze({
  id: WINDOWS_AAC_FAMILY, runtimeIdentity: REGULAR_WINDOWS_PAIR, environment: null, settings: RESIZE_SETTINGS,
  budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
  qualification: Object.freeze({ evidenceId: WINDOWS_AAC_ENDPOINT, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    containerDuration: EXPLICIT_AAC_DISCARD_CLOCK,
    tolerances: Object.freeze({ videoTimestampUs: 1067, audioTimestampUs: 1046, avSyncUs: 2113, durationUs: 1088, sampleCount: 0 }) }),
  timingQualification: Object.freeze({ evidenceId: WINDOWS_AAC_INTERIOR, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    videoDurationUs: 1067, audioTimelineUs: 1046, aac: Object.freeze({ alignment: EXPLICIT_AAC_DISCARD_ALIGNMENT,
      encoderDelaySamples: 1024, discardPaddingSamples: null }) }),
  evidenceIds: Object.freeze([WINDOWS_AAC_ENDPOINT, WINDOWS_AAC_INTERIOR, WINDOWS_AAC_SERVICE + ':two-published-holdouts']),
});
const NVIDIA_AAC_NATIVE = 'b0440cff-3bca-4a36-8190-2c3ecac362bd';
const NVIDIA_AAC_PROSPECTIVE = 'f09bcc65-fe26-4b55-9220-4f197ba5e112';
const NVIDIA_AAC_ENDPOINT = NVIDIA_AAC_PROSPECTIVE + ':exact-endpoints';
const NVIDIA_AAC_INTERIOR = NVIDIA_AAC_PROSPECTIVE + ':exact-interior';
const WINDOWS_NVIDIA_AAC_RANGE = Object.freeze({
  id: WINDOWS_NVENC_AAC_FAMILY, runtimeIdentity: REGULAR_WINDOWS_PAIR, settings: WINDOWS_NVENC_AAC_SETTINGS,
  environment: Object.freeze({ adapterIdentity: 'sha256:6c88d966f050c9fe8b122d57aaaf6a5c25bd5da0b58e1d8c882798f4b3de4d4c',
    driverVersion: '621.40', runtimeVersion: `FFmpeg9.1:${REGULAR_WINDOWS_PAIR}` }),
  budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
  qualification: Object.freeze({ evidenceId: NVIDIA_AAC_ENDPOINT, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    containerDuration: WINDOWS_NVENC_AAC_CLOCK,
    tolerances: Object.freeze({ videoTimestampUs: 1067, audioTimestampUs: 1042, avSyncUs: 2109, durationUs: 1088, sampleCount: 0 }) }),
  timingQualification: Object.freeze({ evidenceId: NVIDIA_AAC_INTERIOR, runtimeIdentity: REGULAR_WINDOWS_PAIR,
    videoDurationUs: 1067, audioTimelineUs: 1042, aac: Object.freeze({ alignment: EXPLICIT_AAC_DISCARD_ALIGNMENT,
      encoderDelaySamples: 1024, discardPaddingSamples: null }) }),
  evidenceIds: Object.freeze([NVIDIA_AAC_ENDPOINT, NVIDIA_AAC_INTERIOR, NVIDIA_AAC_NATIVE + ':native-discard-corroboration']),
});
const NVIDIA_LONG_AAC_NATIVE = 'c36e2e55-d4c3-4373-b359-da4fa6731a36';
const NVIDIA_LONG_AAC_PROSPECTIVE = 'aa7a1f8e-abda-44c7-8867-3eac30d9febd';
const NVIDIA_LONG_AAC_ENDPOINT = NVIDIA_LONG_AAC_PROSPECTIVE + ':exact-endpoints';
const NVIDIA_LONG_AAC_INTERIOR = NVIDIA_LONG_AAC_PROSPECTIVE + ':exact-interior';
const WINDOWS_NVIDIA_LONG_AAC_RANGE = Object.freeze({
  ...WINDOWS_NVIDIA_AAC_RANGE,
  id: WINDOWS_NVENC_LONG_AAC_FAMILY,
  qualification: Object.freeze({ ...WINDOWS_NVIDIA_AAC_RANGE.qualification,
    evidenceId: NVIDIA_LONG_AAC_ENDPOINT, containerDuration: WINDOWS_NVENC_LONG_AAC_CLOCK }),
  timingQualification: Object.freeze({ ...WINDOWS_NVIDIA_AAC_RANGE.timingQualification, evidenceId: NVIDIA_LONG_AAC_INTERIOR }),
  evidenceIds: Object.freeze([NVIDIA_LONG_AAC_ENDPOINT, NVIDIA_LONG_AAC_INTERIOR, NVIDIA_LONG_AAC_NATIVE + ':native-discard-corroboration']),
});
const SUBRIP_EXACT = '77784f84-d619-4201-9bb7-f2c1969fdf4d:exact-timing';
const WINDOWS_SUBRIP_RANGE = Object.freeze({
  id:WINDOWS_SUBRIP_FAMILY, runtimeIdentity:REGULAR_WINDOWS_PAIR, environment:null, settings:RESIZE_SETTINGS,
  budget:EVIDENCE_BUDGET, executionBudgetMs:EXECUTION_BUDGET_MS,
  qualification:Object.freeze({evidenceId:SUBRIP_EXACT,runtimeIdentity:REGULAR_WINDOWS_PAIR,containerDuration:'end-timestamp',
    tolerances:Object.freeze({videoTimestampUs:0,audioTimestampUs:0,avSyncUs:0,durationUs:0,sampleCount:0})}),
  timingQualification:Object.freeze({evidenceId:SUBRIP_EXACT,runtimeIdentity:REGULAR_WINDOWS_PAIR,videoDurationUs:0,audioTimelineUs:0,aac:null}),
  evidenceIds:Object.freeze([SUBRIP_EXACT,'8c90d6bf-4eba-4c5b-b6e9-c6b17c85d992:off-frame-range',
    'fa4e43fb-3bd7-4fe7-ab45-1d8d6d26832d:stereo','a6bb64f8-12b3-4a27-aa4b-649d9e1c3bac:720p-stereo']),
});
function chapterRangeFamily(id, evidenceId, supportingEvidence) {
  return Object.freeze({ id, runtimeIdentity: REGULAR_WINDOWS_PAIR, environment: null, settings: RESIZE_SETTINGS,
    budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
    qualification: Object.freeze({ evidenceId, runtimeIdentity: REGULAR_WINDOWS_PAIR, containerDuration: 'end-timestamp',
      tolerances: Object.freeze({ videoTimestampUs: 500, audioTimestampUs: 0, avSyncUs: 0, durationUs: 0, sampleCount: 0 }) }),
    timingQualification: Object.freeze({ evidenceId, runtimeIdentity: REGULAR_WINDOWS_PAIR, videoDurationUs: 0, audioTimelineUs: 0, aac: null }),
    evidenceIds: Object.freeze([evidenceId, ...supportingEvidence]) });
}

function windowsChapterRangeFamily(evidenceId, ...supportingEvidence) {
  return chapterRangeFamily(WINDOWS_CHAPTER_RANGE, evidenceId, supportingEvidence);
}
function windowsChapterFlacRangeFamily(evidenceId, ...supportingEvidence) {
  return chapterRangeFamily(WINDOWS_CHAPTER_FLAC_RANGE, evidenceId, supportingEvidence);
}

function windowsAacPacketRangeFamily(evidenceId, ...supportingEvidence) {
  return Object.freeze({
    id: WINDOWS_AAC_PACKET_RANGE, runtimeIdentity: REGULAR_WINDOWS_PAIR, environment: null, settings: RESIZE_SETTINGS,
    budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
    qualification: Object.freeze({ evidenceId, runtimeIdentity: REGULAR_WINDOWS_PAIR, containerDuration: AAC_PACKET_RANGE_CLOCK,
      tolerances: Object.freeze({ videoTimestampUs: 1067, audioTimestampUs: 500, avSyncUs: 1567, durationUs: 0, sampleCount: 0 }) }),
    timingQualification: Object.freeze({ evidenceId, runtimeIdentity: REGULAR_WINDOWS_PAIR, videoDurationUs: 1067, audioTimelineUs: 0, aac: null }),
    evidenceIds: Object.freeze([evidenceId, ...supportingEvidence]),
  });
}

function windowsFullCopy(settings, environment, evidence, corroboratingEvidence, resourceBinding = {
  id: 'full-sdr-resize-copy-v1', budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
}) {
  const endpoint = evidence + ':exact-endpoints', interior = evidence + ':exact-interior';
  const { id, ...budgetBinding } = resourceBinding;
  return Object.freeze({
    id, runtimeIdentity: REGULAR_WINDOWS_PAIR, settings, environment, ...budgetBinding,
    qualification: Object.freeze({ evidenceId: endpoint, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      containerDuration: 'matroska-copy-end-plus-codec-delay', tolerances: RESIZE_TOLERANCES }),
    timingQualification: Object.freeze({ evidenceId: interior, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      videoDurationUs: 1067, audioTimelineUs: 1042, aac: null }),
    evidenceIds: Object.freeze([endpoint, interior, corroboratingEvidence]),
  });
}

function windowsFlacRange(settings, environment, primary, companion, resourceBinding = {
  id: WINDOWS_FLAC_RANGE, budget: EVIDENCE_BUDGET, executionBudgetMs: EXECUTION_BUDGET_MS,
}) {
  const endpoint = primary + ':exact-endpoints', interior = primary + ':exact-interior';
  return Object.freeze({
    ...resourceBinding, runtimeIdentity: REGULAR_WINDOWS_PAIR, settings, environment,
    qualification: Object.freeze({ evidenceId: endpoint, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      containerDuration: 'end-timestamp', tolerances: RESIZE_TOLERANCES }),
    timingQualification: Object.freeze({ evidenceId: interior, runtimeIdentity: REGULAR_WINDOWS_PAIR,
      videoDurationUs: 1067, audioTimelineUs: 1042, aac: null }),
    evidenceIds: Object.freeze([endpoint, interior, companion]),
  });
}

const REGULAR_WINDOWS_ENCODE = Object.freeze({
  policyIdentity: 'encode-windows-9.1-v14:2026-11-30:chapter-flac-range',
  families: Object.freeze([
    resizeFamily(UHD_FULL_FAMILY_ID, UHD_FULL_RESOURCE_POLICY, 'uhd-full', '7a86e7e6-296b-4b7a-b478-171b58c6263a'),
    resizeFamily(RESIZE_1440_FAMILY_ID, RESIZE_1440_RESOURCE_POLICY, '1440p-range', '382855fe-cf94-41e2-a4a7-cf30ccf58a78'),
    WINDOWS_AAC_RANGE,
    WINDOWS_SUBRIP_RANGE,
    windowsChapterRangeFamily('windows-q06:sha256:646db3b39f54fa87b5599b609195e6a419addeb6d0306123a727d4c7940567d5',
      'windows-q06-carrier:sha256:60fe68c3b6804eb4c6613ecefb501e7bfb3c8cd77aaafdc16fc679666a736c5e'),
    windowsChapterFlacRangeFamily('windows-q06-flac:sha256:80314037b09fb7d2127fabda5018ef678f4adb220ca231ecbf38697b9cd9f98e',
      'windows-q06-flac-late:sha256:80fb2cd288a07c9f2c5e20230794ee084c217429fcdfb07e9cd189f7ea16d642',
      'windows-q06-flac-component:sha256:af903798aa8d1e7048ef7c8b6ec94ef9c08c2f6db5d970e276c831d6f401e5ba'),
    windowsAacPacketRangeFamily(
      'windows-q04:sha256:d4d4e1856b0e07988724ff140ad0f64c6ae4b20d4aeaa7d35946864cfdbe4fe2',
      'windows-q04-long-saved-case:sha256:f03fdd9afa261b2e0ac355327ec59b7d2012253cd4f2a3797245087483a2764b',
      'windows-q04-audio-dominant-saved-case:sha256:c5a83cb65123e03091b56cac997310506310f3d08f9d2bd985a8ba2670f9c5f1'),
    WINDOWS_NVIDIA_AAC_RANGE,
    WINDOWS_NVIDIA_LONG_AAC_RANGE,
    windowsFullCopy(WINDOWS_NVENC_AAC_SETTINGS, WINDOWS_NVIDIA_AAC_RANGE.environment,
      '95dbab19-02d0-4c75-9eb9-6b67b7a16c74', '1e91ae76-84fc-4243-bd82-087d7760f307:verified-a-output'),
    windowsFullCopy(RESIZE_SETTINGS, null,
      'b3952a4c-068f-41d0-a826-f6d9201877fc', 'b3952a4c-068f-41d0-a826-f6d9201877fc:two-native-outputs'),
    windowsFlacRange(RESIZE_SETTINGS, null,
      'a3fcc152-0107-4e61-8c00-18014aafedff', 'abdcd9b0-1e47-4521-8c22-ce35cf0458cc:verified-a-b-c-d'),
    windowsFlacRange(WINDOWS_NVENC_AAC_SETTINGS, WINDOWS_NVIDIA_AAC_RANGE.environment,
      '8ade06b5-8f0d-437a-ae64-3b52e661c05f', 'aa90c87a-e6b4-461a-a69f-e3823d3a077f:verified-a-b-c'),
    windowsFlacRange(RESIZE_SETTINGS, null,
      'ca07041e-6e08-4b06-96df-346bec027df3', 'ca07041e-6e08-4b06-96df-346bec027df3:native-corroboration',
      { id: WINDOWS_LONG_FLAC_FAMILY_ID, resourcePolicy: WINDOWS_LONG_FLAC_RESOURCE_POLICY }),
    windowsFullCopy(RESIZE_SETTINGS, null,
      'bacd7903-341a-409d-8f21-10ad21e5505e', '6e09e269-abc5-44b9-88f2-03e65966e6ff:verified-service-save',
      { id: WINDOWS_LONG_FULL_COPY, resourcePolicy: WINDOWS_LONG_FULL_COPY_RESOURCE_POLICY }),
  ]),
});

// Only choose the kind of budget here. The selector still requires a genuine
// plan, exact source family, runtime observation and frozen quality settings.
function usesRegularEncodeBudget(plan, settings) {
  if (plan?.runtimeIdentity !== REGULAR_WINDOWS_PAIR || plan.compatibilityPath
      || plan.expectedOutput?.color?.classification !== 'sdr'
      || settings?.profileId !== RESIZE_SETTINGS.profileId
      || settings.preset !== RESIZE_SETTINGS.preset || settings.quality !== RESIZE_SETTINGS.quality) return false;
  const { request, geometry, range } = plan.contract;
  if (request.audioPolicy === 'copy') return usesWindowsLongFullCopyBudget(plan, settings);
  if (request.target !== 'matroska' || request.audioPolicy !== 'precision-flac') return false;
  const { width, height } = geometry.source;
  if (!geometry.filterRequired) return range.kind === 'range'
    && request.resolution === 'source' && width === 1280 && height === 720
    && range.resolved.endUs - range.resolved.startUs > 30000000;
  return (range.kind === 'full' && width === 3840 && height === 2160 && ['1440', '1080', '720'].includes(request.resolution))
    || (range.kind === 'range' && width === 2560 && height === 1440 && request.resolution === '720');
}
async function observeNvidia({ signal } = {}) {
  const executable = path.join(process.env.SystemRoot, 'System32', 'nvidia-smi.exe');
  const { stdout } = await promisify(execFile)(executable,
    ['--query-gpu=uuid,driver_version', '--format=csv,noheader,nounits'],
    { windowsHide: true, timeout: 10000, maxBuffer: 65536, signal });
  return parseNvidiaObservation(stdout);
}
function createOperationControls({ runtime, stateDir, run, families, policyIdentity,
  remuxPolicies, remuxPolicyIdentity,
  hdrPolicies = HDR_POLICIES, hdrPolicyIdentity = HDR_POLICY_ID,
  encodePreservationPolicies, encodePreservationPolicyIdentity }) {
  const observer = new OperationRuntimeObserver({ runtime: { ffmpeg: runtime.ffmpeg, ffprobe: runtime.ffprobe },
    pins: Object.fromEntries(['ffmpeg', 'ffprobe'].map((name, index) => [name,
      { sizeBytes: runtime.verified[index].sizeBytes, sha256: runtime.verified[index].sha256 }])), observeNvidia, run });
  const runtimeIdentity = createHash('sha256').update(JSON.stringify(runtime.verified.slice(0, 2)
    .map(({ sizeBytes, sha256 }) => ({ sizeBytes, sha256 })))).digest('hex');
  const regularWindows = runtimeIdentity === REGULAR_WINDOWS_PAIR;
  const obsLongPreparation = regularWindows && remuxPolicies === undefined && remuxPolicyIdentity === undefined
    ? require('./remux-obs-long-preparation.cjs').createObsLongPreparation(stateDir) : null;
  const defaultEncodeCatalog = families === undefined && policyIdentity === undefined;
  const encodeCatalog = defaultEncodeCatalog
    ? (regularWindows ? REGULAR_WINDOWS_ENCODE : { families: FAMILIES, policyIdentity: POLICY_ID })
    : { families, policyIdentity };
  const operationQualifications = encodeCatalog === REGULAR_WINDOWS_ENCODE
    ? new (require('./windows-transforms.cjs').WindowsTransformSelector)(encodeCatalog, {
      environment: WINDOWS_NVIDIA_AAC_RANGE.environment, budget: EVIDENCE_BUDGET,
      executionBudgetMs: EXECUTION_BUDGET_MS, tolerances: RESIZE_TOLERANCES })
    : new OperationFamilySelector(encodeCatalog);
  return { operationQualifications,
    ...(encodeCatalog === REGULAR_WINDOWS_ENCODE ? {
      usesProportionalEncodeBudget: usesRegularEncodeBudget,
      capabilities: options => checkCapabilities({ ...options, ffmpeg: runtime.ffmpeg, ffprobe: runtime.ffprobe,
        runtimeIdentity, includeAdditionalArchiveRecipes: true }),
    } : {}),
    remuxOperations: new RemuxOperations({ runtimeIdentity,
      policies: remuxPolicies ?? (regularWindows ? REGULAR_WINDOWS_REMUX_POLICIES : REMUX_POLICIES),
      policyIdentity: remuxPolicyIdentity ?? (regularWindows ? REGULAR_WINDOWS_REMUX_POLICY_ID : REMUX_POLICY_ID),
      ...(obsLongPreparation ? { obsLongPreparation } : {}) }),
    hdrOperations: new HdrOperations({ runtimeIdentity, policies: hdrPolicies, policyIdentity: hdrPolicyIdentity }),
    encodePreservationOperations: new EncodePreservationOperations({ runtimeIdentity,
      policies: encodePreservationPolicies ?? (regularWindows ? loadResolveEncodePolicies() : loadEncodePreservationPolicies()),
      policyIdentity: encodePreservationPolicyIdentity ?? (regularWindows ? RESOLVE_ENCODE_PRESERVATION_POLICY_ID : ENCODE_PRESERVATION_POLICY_ID) }),
    operationRuntime: observer, operationTelemetry: true, operationEvidenceBudget: EVIDENCE_BUDGET,
    operationDeadlineMs: EXECUTION_BUDGET_MS,
    // Lazy admission: unavailable retained-evidence storage refuses a changed
    // operation without preventing ordinary Full application startup.
    operationStorage: () => openEvidenceStorage({ root: path.join(stateDir, 'operation-evidence') }) };
}
module.exports = { windowsChapterRangeFamily, windowsChapterFlacRangeFamily, windowsAacPacketRangeFamily, createOperationControls, EVIDENCE_BUDGET, EXECUTION_BUDGET_MS };
