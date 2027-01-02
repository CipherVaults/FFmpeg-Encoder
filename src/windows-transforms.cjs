'use strict';

// Windows 9.1. A regular SDR transform keeps the same compiler, private
// runtime observer, telemetry, stage, storage and complete-output validator
// as the other operations. Earlier exact recipes retain first refusal.
const { isDeepStrictEqual: same } = require('node:util');
const { ToolError } = require('./process-runner.cjs');
const { REGULAR_WINDOWS_PAIR: PAIR } = require('./regular-windows-runtime.cjs');
const path = require('node:path');
const { validateSettings, ARCHIVE_RECIPES, selectVideo } = require('./media.cjs');
const { catalogCapability, catalogProfile } = require('./encoder-catalog.cjs');
const { encodeOutputName } = require('./operation-names.cjs');
const { resolveGeometry } = require('./operation-contract.cjs');
const { buildEncodeOperation, fingerprintEncodeSource, describeEncodeOperationSource } = require('./encode-operation.cjs');
const { OperationFamilySelector, bindShortTransform, shortTransformSource, checkedResizeInput } = require('./operation-family.cjs');
const { isWindowsNvencAacSource, TRANSFORM_AAC_CLOCK, EXPLICIT_AAC_DISCARD_ALIGNMENT } = require('./operation-aac-discard-clock.cjs');

const REQUIRED = 'OPERATION_QUALIFICATION_REQUIRED';
const STALE = 'OPERATION_QUALIFICATION_STALE';
const POLICY = 'windows-sdr-edit-91-v1';
const COPY_CLOCK = 'matroska-copy-end-plus-codec-delay';
const ID = Object.freeze({ silent: POLICY + '-silent', flac: POLICY + '-flac', copy: POLICY + '-copy', aac: POLICY + '-aac' });
const fail = message => { throw new ToolError(REQUIRED, message); };
const need = (test, message) => { if (!test) fail(message); };
const freeze = object => {
  if (object && typeof object === 'object') { Object.values(object).forEach(freeze); Object.freeze(object); }
  return object;
};
function recipe(config) {
  if (config.recipeId) {
    const archive = ARCHIVE_RECIPES.find(item => item.profileId === config.profileId && item.id === config.recipeId);
    return archive && config.preset === archive.preset && (config.quality === archive.quality
      || archive.profileId === 'av1-nvidia' && [32, 36].includes(config.quality));
  }
  return (config.profileId === 'h265-cpu' && config.preset === 'slow' && config.quality === 25)
    || (config.profileId === 'h265-nvidia' && config.preset === 'p5' && config.quality === 25)
    || (config.profileId === 'h264-cpu' && config.preset === 'fast' && config.quality === 21);
}

function eligible(probe, source, geometry) {
  const [v, a] = probe.streams;
  need(probe.format.format_name === 'mov,mp4,m4a,3gp,3g2,mj2'
    && v.codec_name === 'h264' && v.profile === 'High' && v.pix_fmt === 'yuv420p'
    && v.field_order === 'progressive' && Number(v.disposition?.attached_pic || 0) === 0
    && v.width >= 256 && v.height >= 144 && v.width % 2 === 0 && v.height % 2 === 0
    && Math.max(v.width, v.height) <= 7680 && Math.min(v.width, v.height) <= 4320,
  'Use the original resolution and full duration. This edit requires a progressive H.264 MP4 or MOV source.');
  need(['color_transfer', 'color_primaries', 'color_space'].every(key => v[key] === 'bt709')
    && v.color_range === 'tv' && v.chroma_location === 'left',
  'Keep the original picture. This edit needs explicit limited-range BT.709 colour.');
  need(!a || isWindowsNvencAacSource(a) || a.codec_name === 'pcm_s16le' && a.sample_fmt === 's16'
    && a.sample_rate === '48000' && a.time_base === '1/48000' && a.channels === 2 && a.channel_layout === 'stereo',
  'This edit supports a silent video or one stereo 48 kHz AAC or 16-bit PCM track.');
  if (v.side_data_list?.some(entry => entry.side_data_type === 'Display Matrix' && Number(entry.rotation) !== 0)) {
    need(geometry?.filterRequired && geometry.display.rotationDegrees === 90,
      'This file uses a rotation tag. Keep the whole video at its original size to preserve its orientation.');
  }
  return shortTransformSource(probe, source, geometry);
}

function checkAudio(plan, probe) {
  const { range, geometry, request, audio } = plan.contract;
  const input = probe.streams[1];
  need(request.hdrPolicy === 'preserve' && request.target === 'matroska' && !request.omissionRequestIds.length
    && (geometry.filterRequired || range.kind === 'range') && audio.streams.length === (input ? 1 : 0),
  'This edit needs a complete SDR source with all tracks retained.');
  if (range.kind === 'range') {
    const span = range.resolved.endUs - range.resolved.startUs;
    need(span >= 500000 && span <= 30000000, 'Keep between half a second and 30 seconds on this trim path.');
  }
  if (!input) return 'silent';
  const [track] = audio.streams;
  need(track.index === 1 && (track.mode === 'copy' ? track.codec === input.codec_name
    : track.sampleRate === 48000 && track.channels === 2 && track.channelLayout === 'stereo'),
    'The audio layout must stay unchanged.');
  if (track.mode === 'precision-flac' && input.codec_name === 'pcm_s16le' && track.sourceSampleFormat === 's16') return 'flac';
  if (input.codec_name === 'aac') {
    if (track.mode === 'copy' && range.kind === 'full') return 'copy';
    if (track.mode === 'precision-aac' && range.kind === 'range' && track.bitrateKbps === 320) return 'aac';
    fail('Use Copy for the complete AAC track or Precision AAC to trim it.');
  }
  fail('Choose Precision FLAC to keep the exact samples of this PCM recording.');
}

function at(value, numerator, denominator) {
  return /^\d{1,40}$/.test(value?.n) && /^[1-9]\d{0,39}$/.test(value?.d)
    && BigInt(value.n) * BigInt(denominator) === BigInt(numerator) * BigInt(value.d);
}
function expectedSelection(options, controls) {
  const { plan, config, probe, source, device, budget, executionBudgetMs } = bindShortTransform(options);
  need(recipe(config), 'Keep your current encoder for the whole video, or choose a tested resize or trim preset.');
  need(!device || same(device, controls.environment), 'This NVIDIA device and driver have no verified trim or resize for these settings.');
  need(same(budget, controls.budget) && executionBudgetMs === controls.executionBudgetMs, 'The edit needs its complete verification budget.');
  const { frames, rate } = eligible(probe, source, plan.contract.geometry);
  const kind = checkAudio(plan, probe);
  const { width, height, sampleAspectRatio } = plan.contract.geometry.output;
  need(!plan.contract.geometry.filterRequired || sampleAspectRatio?.numerator === '1' && sampleAspectRatio.denominator === '1',
    'This size needs a pixel shape the output may not preserve. Choose a different size or Keep source.');
  const sourceVideo = probe.streams[0];
  const turned = plan.contract.geometry.filterRequired && plan.contract.geometry.display.rotationDegrees === 90;
  need(width <= (turned ? sourceVideo.height : sourceVideo.width)
    && height <= (turned ? sourceVideo.width : sourceVideo.height) && width >= 144 && height >= 144
    && Math.max(width, height) <= 3840 && Math.min(width, height) <= 2160,
  'This edit needs an output no smaller than 144 pixels on either side and no larger than 4K.');
  return { plan, state: freeze({ config, source, device, budget, executionBudgetMs, frames, rate, kind }) };
}

const active = new WeakMap();
function issue(plan, state, tolerances, current) {
  const { rate, kind, config } = state;
  const key = [ID[kind], config.profileId, config.recipeId || 'standard', config.preset, config.quality,
    plan.contract.request.resolution, plan.contract.range.kind].join(':');
  const evidenceIds = [key + ':endpoints', key + ':complete-interior'];
  const result = freeze({ controlsRequired: true, policyIdentity: POLICY, evidenceIds,
    sourcePolicy: { id: ID[kind], maximumExtentUs: 120000000, rate },
    budget: state.budget, executionBudgetMs: state.executionBudgetMs,
    qualification: { evidenceId: evidenceIds[0], runtimeIdentity: PAIR, tolerances,
      containerDuration: kind === 'aac' ? TRANSFORM_AAC_CLOCK : kind === 'copy' ? COPY_CLOCK : 'end-timestamp' },
    timingQualification: { evidenceId: evidenceIds[1], runtimeIdentity: PAIR, videoDurationUs: 1067, audioTimelineUs: 1042,
      aac: kind === 'aac' ? { alignment: EXPLICIT_AAC_DISCARD_ALIGNMENT, encoderDelaySamples: 1024, discardPaddingSamples: null } : null } });
  active.set(result.sourcePolicy, { plan, state, result, current });
  return result;
}

// No caller-created field or label grants admission to the collector.
function transformCollection({ plan, sourcePath, sourceProbe, sourcePolicy, budget, timingQualification }) {
  const item = active.get(sourcePolicy);
  if (!item) return null;
  need(item.current() && plan === item.plan && sourcePath === item.state.source.canonicalPath
    && timingQualification === item.result.timingQualification && budget === item.result.budget
    && fingerprintEncodeSource(sourceProbe) === fingerprintEncodeSource(describeEncodeOperationSource(plan)),
  'The active Windows edit or source has changed.');
  return item.state.kind;
}

class WindowsTransformSelector extends OperationFamilySelector {
  #controls; #epoch = 0; #edits = new WeakMap();
  constructor(catalog, controls) {
    super(catalog);
    this.#controls = freeze(structuredClone(controls));
  }
  // Compare the same cuts, audio, ceilings and processor with the measured
  // Standard H.265 choice. Only cached input facts are allowed here. A match
  // predicts media compatibility, never device availability or a free path.
  async compareEdits({ current, items, caps, runtimeIdentity, input, output, facts, signal, device, controls }) {
    if (runtimeIdentity !== PAIR || !/^(?:av1|h264|h265)-(?:cpu|nvidia)$/.test(current.profileId)) return null;
    const gpu = current.profileId.endsWith('-nvidia');
    const settings = { profileId: gpu ? 'h265-nvidia' : 'h265-cpu', preset: gpu ? 'p5' : 'slow', quality: 25 };
    if (current.profileId === settings.profileId && !current.recipeId &&
        current.quality === settings.quality && current.preset === settings.preset) return null;
    const blocked = items.filter(item => item.status === 'unsupported' && !item.encodePreservation &&
      (item.reasonCode === REQUIRED || item.reasonCode === 'OPERATION_RESIZE_UNQUALIFIED'
        || item.reasonCode === 'GEOMETRY_ORIENTATION_UNKNOWN') &&
      (item.operationRequest?.range || item.operationRequest?.resolution !== 'source'));
    if (!blocked.length || signal.aborted) return null;
    const capability = catalogCapability(caps, settings.profileId);
    if (!capability?.available) return null;
    const observed = gpu && device?.();
    if (gpu && !observed) return null;
    const environment = gpu ? { ...observed, runtimeVersion: 'FFmpeg9.1:' + PAIR } : null;
    const profile = catalogProfile(settings.profileId);
    const matches = item => {
      try {
        const file = path.join(input, item.name);
        const { inspection, identity } = facts.get(file) || {};
        if (!inspection?.color?.supported || inspection.color.classification !== 'sdr' || item.encodePreservation) return false;
        const depth = Number(/(?:10|12)/.exec(selectVideo(inspection.probe).pix_fmt)?.[0] || 8);
        if (!capability.supportedBitDepths.includes(depth)) return false;
        const options = { inspection, request: item.operationRequest, settings, runtimeIdentity };
        const plan = buildEncodeOperation({ ...options, input: file, ...this.orientationQualification(options),
          output: path.join(output, encodeOutputName(path.basename(file), profile.suffix)) });
        if (plan.compatibilityPath) return true;
        // Discard the private token immediately. The normal preparation must
        // obtain its own observation, evidence and current selection after consent.
        return Boolean(this.select({ plan, settings, sourceIdentity: identity, runtimeIdentity,
          sourceProbeFingerprint: fingerprintEncodeSource(inspection.probe), environment, ...controls(plan, settings) }));
      } catch { return false; }
    };
    const improved = [];
    let lastYield = performance.now();
    for (const item of [...blocked, ...items.filter(row => row.status === 'ready' || row.status === 'conflict')]) {
      if (performance.now() - lastYield >= 12) {
        await new Promise(resolve => setImmediate(resolve));
        lastYield = performance.now();
      }
      if (signal.aborted) return null;
      if (item.status === 'unsupported') {
        if (matches(item)) improved.push(item.id);
      } else if (!improved.length || !matches(item)) return null;
    }
    // Suppress the suggestion if it would break any currently viable edit.
    return improved.length ? freeze({ settings, improved, total: items.length,
      matched: items.filter(row => row.status === 'ready' || row.status === 'conflict').length + improved.length }) : null;
  }
  orientationQualification(options) {
    const prior = super.orientationQualification(options);
    if (prior.identityOrientationQualification) return prior;
    try {
      const probe = checkedResizeInput(options);
      if (probe && recipe(validateSettings(options.settings)) && eligible(probe).orientation === 'absent') {
        // The original 'not reported' must survive unchanged when the
        // ceiling already fits. A trim alone does not set rotate=0.
        try { resolveGeometry(probe.mediaEvidence.streams[0], options.request.resolution); return {}; }
        catch (error) { if (error.code !== 'GEOMETRY_ORIENTATION_UNKNOWN') return {}; }
        return freeze({ identityOrientationQualification: { evidenceId: POLICY + ':identity', runtimeIdentity: PAIR,
          sourceEvidenceFingerprint: fingerprintEncodeSource(probe), videoIndex: 0 } });
      }
    } catch { /* The compiler reports missing or conflicting geometry. */ }
    return {};
  }
  select(options) {
    try { return super.select(options); }
    catch (error) {
      if (error.code !== REQUIRED) throw error;
      try {
        const { plan, state } = expectedSelection(options, this.#controls);
        const token = Object.freeze({}), epoch = this.#epoch;
        const result = issue(plan, state, this.#controls.tolerances, () => this.#epoch === epoch);
        this.#edits.set(token, { epoch, plan, state, result });
        return token;
      } catch (cause) {
        if (cause.code === REQUIRED) throw cause;
        if (cause.code === 'INVALID_OPERATION_QUALIFICATION' && /(?:at most 120 seconds|Byte size exceeds)/.test(cause.message))
          fail('This edit supports clips up to two minutes and 512 MiB. Choose the full video and Keep source.');
        throw error;
      }
    }
  }
  requireCurrent(token, options) {
    const selected = this.#edits.get(token);
    if (!selected) return super.requireCurrent(token, options);
    try {
      const fresh = expectedSelection(options, this.#controls);
      need(selected.epoch === this.#epoch && fresh.plan === selected.plan && same(fresh.state, selected.state),
        'The edit changed. Review it before starting again.');
      return selected.result;
    } catch (error) { throw new ToolError(STALE, error.message); }
  }
  invalidate(reason) { super.invalidate(reason); this.#epoch++; }
  verifyCollectedSource(token, evidence) {
    const selected = this.#edits.get(token);
    if (!selected) return super.verifyCollectedSource(token, evidence);
    const { frames, rate, source, kind } = selected.state;
    const geometry = selected.plan.contract.geometry;
    const turned = geometry.filterRequired && geometry.display.rotationDegrees === 90;
    const { video: v, audio } = evidence?.completeSource || {};
    need(selected.epoch === this.#epoch && evidence?.status === 'completed' && evidence.schema === 1
      && evidence.sourcePath === source.canonicalPath && evidence.runtimeIdentity === PAIR
      && evidence.planFingerprint === selected.plan.planFingerprint && v?.properties?.policy === ID[kind]
      && v.properties.sideDataPolicy === (turned ? 'exact-90-degree-matrix-and-h26x-sei' : 'h26x-unregistered-sei-only')
      && v.frames === frames && v.properties.framesChecked === frames && at(v.firstTime, 0, 1) && at(v.endTime, frames, rate)
      && v.maximumNominalCadenceErrorUs === 0 && v.maximumNominalPhaseErrorUs === 0 && v.maximumNominalDurationErrorUs === 0,
    'The complete source frame count, timing or colour evidence differs from the inspected edit.');
    need(Array.isArray(audio) && (kind === 'silent' ? audio.length === 0 : audio.length === 1 && audio[0].inputIndex === 1
      && audio[0].gaps === 0 && audio[0].sampleCount === String(frames * (48000 / rate))
      && at(audio[0].firstTime, 0, 1) && at(audio[0].endTime, frames, rate)),
    'The complete source sound no longer matches the inspected duration.');
    return true;
  }
}
module.exports = { WindowsTransformSelector, transformCollection };
