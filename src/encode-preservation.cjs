'use strict';

// Main-only Full Encode preservation authority. An explicit functional loss is
// distinct from the unchanged Full path and from range/decoded-evidence routes.
const { createHash } = require('node:crypto');
const { sameIdentity } = require('./source-identity.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { RESOLVE_SOURCE_CLASS, MAX_RESOLVE_FRAMES, requireResolveContainerColor } = require('./encode-resolve-color.cjs');
const selections = new WeakMap();
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const SOURCE_CLASS = 'mov-av1-main8-1080p60-bt709-aac48-stereo-linked-tmcd-v1';
const MODE = 'full-preservation-selection';
const WARNING = freeze({ code: 'TIMED_TIMECODE_TRACK_OMITTED',
  message: 'The named timed timecode track and its linked editing/synchronization relationship are omitted from this output by your per-file choice. The original is preserved. Any copied starting-timecode text is not equivalent to the timed track.' });
const normalized = probe => require('./inspection.cjs').normalizeProbe(probe);
const fingerprintEncodePreservationProbe = probe => hash(normalized(probe));
const fingerprintEncodePreservationIdentity = identity => hash(identity);
const fingerprintEncodePreservationSettings = settings => hash(settings);
const ordinary = request => request?.operation === 'encode' && request.target === 'matroska' && request.range === null
  && request.resolution === 'source' && request.audioPolicy === 'copy' && ['preserve', 'sdr'].includes(request.hdrPolicy)
  && Array.isArray(request.omissionRequestIds) && request.omissionRequestIds.length === 0;
function supportedSettings(settings, sourceClass) {
  if (!settings || settings.recipeId) return false;
  return sourceClass === RESOLVE_SOURCE_CLASS
    ? settings.profileId === 'h264-cpu' && settings.preset === 'slower' && settings.quality === 24
    : settings.profileId === 'h265-cpu' && settings.preset === 'slow' && settings.quality === 25;
}
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function exact(value, keys) {
  return plain(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key => {
    const property = Object.getOwnPropertyDescriptor(value, key);
    return property?.enumerable && Object.hasOwn(property, 'value');
  });
}
function canonicalRequest(request, settings, sourceClass) {
  const keys = ['version', 'fileId', 'identityRevision', 'draftRevision', 'operation', 'appDefaultsRevision', 'target',
    'resolution', 'hdrPolicy', 'range', 'audioPolicy', 'aacBitrateKbps', 'origins', 'omissionRequestIds', 'omissionAuthority'];
  const originKeys = ['target', 'resolution', 'hdrPolicy', 'range', 'audioPolicy', 'aacBitrateKbps'];
  if (!exact(request, keys) || request.version !== 1 || !uuid(request.fileId)
      || ['identityRevision', 'draftRevision', 'appDefaultsRevision'].some(key => !Number.isSafeInteger(request[key]) || request[key] < 0)
      || !ordinary(request) || request.aacBitrateKbps !== null || request.omissionAuthority !== 'unbound-request-ids'
      || !exact(request.origins, originKeys) || Object.values(request.origins).some(value => !['factory', 'app', 'batch', 'file', 'not-applicable'].includes(value))
      || !supportedSettings(settings, sourceClass)) fail('ENCODE_PRESERVATION_SETTINGS', 'A complete canonical Full source/settings request is required.');
  const validated = require('./media.cjs').validateSettings(settings);
  if (hash(validated) !== hash(settings)) fail('ENCODE_PRESERVATION_SETTINGS', 'Only canonical validated encoder settings are accepted.');
}

function describeTimedSource(rawProbe, resolveRemux = false) {
  const probe = normalized(rawProbe), evidence = probe.mediaEvidence;
  if (!probe.format.format_name?.split(',').includes('mov') || probe.streams.length !== 3 || probe.chapters.length
      || evidence.container.relationships.state !== 'known' || probe.programs.length || probe.stream_groups.length !== 1) return null;
  const video = probe.streams.find(stream => stream.codec_type === 'video' && Number(stream.disposition?.attached_pic || 0) !== 1);
  const audio = probe.streams.find(stream => stream.codec_type === 'audio');
  const timed = probe.streams.find(stream => stream.codec_type === 'data');
  if (!video || !audio || !timed || probe.streams.some(stream => ![video, audio, timed].includes(stream))) return null;
  const resolve = video.codec_name === 'hevc' && video.codec_tag_string === 'hvc1' && probe.format.tags?.major_brand === 'isom';
  if (resolveRemux && !resolve) return null;
  const rate = resolve && !(resolveRemux && video.avg_frame_rate === '60/1') ? 30 : 60;
  const cadence = `${rate}/1`;
  if ((!resolve && video.codec_name !== 'av1') || video.profile !== 'Main' || video.pix_fmt !== 'yuv420p'
      || video.width !== 1920 || video.height !== 1080 || video.coded_width !== 1920
      || (video.coded_height !== 1080 && !(resolve && video.coded_height === 1088))
      || !['1:1', '1/1'].includes(video.sample_aspect_ratio) || video.field_order !== 'progressive'
      || video.r_frame_rate !== cadence || video.avg_frame_rate !== cadence
      || video.color_transfer !== 'bt709' || video.color_primaries !== 'bt709' || video.color_space !== 'bt709' || video.color_range !== 'tv'
      || (video.side_data_list || []).length) return null;
  const geometry = evidence.streams.find(stream => stream.index === video.index).geometry;
  if (geometry.issues?.length || Object.values(geometry).some(value => value?.state === 'malformed')
      || geometry.rotationSource === 'display-matrix'
      || Object.hasOwn(video.tags || {}, 'rotate') && (geometry.legacyRotationDegrees.state !== 'known' || geometry.legacyRotationDegrees.value.numerator !== '0')) return null;
  const audioEvidence = evidence.streams.find(stream => stream.index === audio.index).audio;
  if (audio.codec_name !== 'aac' || audio.profile !== 'LC' || audioEvidence.sampleRate.state !== 'known' || audioEvidence.sampleRate.value !== '48000'
      || audioEvidence.channels.state !== 'known' || audioEvidence.channels.value !== '2' || audio.channel_layout !== 'stereo' || (audio.side_data_list || []).length) return null;
  if (resolve && (!/^[1-9][0-9]{0,5}$/.test(video.nb_frames) || Number(video.nb_frames) > MAX_RESOLVE_FRAMES
    || video.time_base !== '1/15360' || String(video.duration_ts) !== String(Number(video.nb_frames) * (15360 / rate))
    || !/^0x[0-9a-f]{1,8}$/i.test(video.id)
    || video.chroma_location !== 'left' || audio.sample_fmt !== 'fltp' || audio.time_base !== '1/48000'
    || String(video.start_pts) !== '0' || String(audio.start_pts) !== '0')) return null;
  if (timed.codec_tag_string !== 'tmcd' || Object.hasOwn(timed, 'codec_name') && timed.codec_name !== 'tmcd'
      || (timed.side_data_list || []).length) return null;
  if (evidence.streams.some(stream => [stream.timeline, stream.audio].some(section => Object.values(section).some(value => value?.state === 'malformed')))) return null;
  const group = probe.stream_groups[0], typed = evidence.container.streamGroups.value?.[0];
  if (!typed || typed.fields.type.state !== 'known' || typed.fields.type.value !== 'Track Reference'
      || typed.streamIndexes.length !== 2 || !typed.streamIndexes.includes(video.index) || !typed.streamIndexes.includes(timed.index)
      || Object.hasOwn(group, 'components') && (!Array.isArray(group.components) || group.components.length)
      || Object.hasOwn(group, 'tags') && (!group.tags || typeof group.tags !== 'object' || Array.isArray(group.tags) || Object.keys(group.tags).length)
      || Object.hasOwn(group, 'disposition') && (!plain(group.disposition)
        || Object.values(group.disposition).some(value => ![0, '0'].includes(value)))) return null;
  const timecode = stream => Object.entries(stream.tags || {}).filter(([key]) => key.toLowerCase() === 'timecode').map(([, value]) => String(value));
  const videoTime = timecode(video), timedTime = timecode(timed);
  if (videoTime.length !== 1 || timedTime.length !== 1 || videoTime[0] !== timedTime[0]
      || !/^\d{2}:\d{2}:\d{2}[:;]\d{2}$/.test(videoTime[0])) return null;
  return freeze({ sourceClass: resolve ? RESOLVE_SOURCE_CLASS : SOURCE_CLASS, ...(resolve ? { videoId: video.id } : {}), videoIndex: video.index, audioIndex: audio.index, streamIndex: timed.index,
    streamFingerprint: hash(timed), relationshipFingerprint: hash(group), probeFingerprint: hash(probe),
    relationshipIndex: group.index, label: `Stream ${timed.index}: timed timecode (tmcd) and its linked video relationship`,
    warning: WARNING, ...(resolveRemux ? { videoClock: { rate, scale: 15360, step: 15360 / rate } } : {}) });
}

function describeEncodePreservationSource(rawProbe) {
  return describeTimedSource(rawProbe);
}

function describeResolveRemuxPreservationSource(rawProbe) {
  return describeTimedSource(rawProbe, true);
}

function getEncodePreservationSelection(selection, probe, context = {}) {
  const state = selections.get(selection);
  if (!state) fail('ENCODE_PRESERVATION_UNBOUND', 'Only a genuine main-owned preservation selection may omit a stream.');
  state.requireCurrent();
  if (fingerprintEncodePreservationProbe(probe) !== state.probeFingerprint) fail('ENCODE_PRESERVATION_STALE', 'The original stream or relationship evidence changed. Prepare again.');
  if (context.settings !== undefined && hash(context.settings) !== state.expected.settingsFingerprint
      || context.input !== undefined && context.input !== state.identity.canonicalPath) fail('ENCODE_PRESERVATION_STALE', 'The selected source path or encoder settings changed.');
  return state.description;
}

function assertEncodePreservationBuilder(selection, { probe, input, settings, request, runtimeIdentity }) {
  const description = getEncodePreservationSelection(selection, probe, { input, settings }), state = selections.get(selection);
  canonicalRequest(request, settings, description.sourceClass);
  if (runtimeIdentity !== state.expected.runtimeIdentity || !ordinary(request)
      || request.fileId !== state.expected.fileId || request.identityRevision !== state.expected.identityRevision
      || request.draftRevision !== state.expected.draftRevision || hash(request) !== state.requestFingerprint) fail('ENCODE_PRESERVATION_STALE', 'The canonical builder context differs from the acknowledged source/runtime/draft.');
  return description;
}

class EncodePreservationOperations {
  #runtime; #policies; #policyIdentity; #epoch = 0; #latest = new Map();
  constructor({ runtimeIdentity, policies = [], policyIdentity }) {
    if (typeof runtimeIdentity !== 'string' || !/^[a-f0-9]{64}$/.test(runtimeIdentity)
        || typeof policyIdentity !== 'string' || policyIdentity.length > 256 || !Array.isArray(policies) || policies.length > 1) throw new TypeError('Invalid Full preservation policy.');
    this.#runtime = runtimeIdentity; this.#policyIdentity = policyIdentity;
    this.#policies = policies.map(policy => {
      if ((policy.sourceClass !== SOURCE_CLASS && (policy.sourceClass !== RESOLVE_SOURCE_CLASS || runtimeIdentity !== REGULAR_WINDOWS_PAIR))
          || policy.runtimeIdentity !== runtimeIdentity || typeof policy.id !== 'string'
          || !/^[A-Za-z0-9._:+-]{1,256}$/.test(policy.id) || !Array.isArray(policy.evidenceIds) || !policy.evidenceIds.length
          || policy.evidenceIds.length > 16 || policy.evidenceIds.some(id => typeof id !== 'string' || !/^[A-Za-z0-9._:+-]{1,256}$/.test(id))) {
        throw new TypeError('Unsupported or unbound Full preservation policy.');
      }
      return freeze(structuredClone(policy));
    });
  }
  invalidate() { this.#epoch++; this.#latest.clear(); }
  describe({ probe, request, settings }) {
    const source = describeEncodePreservationSource(probe);
    if (!source) return null;
    const resolve = source.sourceClass === RESOLVE_SOURCE_CLASS;
    // Recognizing a source does not make a track-loss decision actionable.
    // Decline before offering settings, collecting consent or preparing a job.
    if (!this.#policies.some(policy => policy.sourceClass === source.sourceClass))
      fail('TIMECODE_UNAVAILABLE', 'This conversion cannot keep the timecode track and its editing link. The file was left out.');
    const encoder = resolve ? 'H264 CPU / slower / CRF24' : 'H265 CPU / slow / CRF25';
    return { ...structuredClone(source), applicable: ordinary(request) && supportedSettings(settings, source.sourceClass),
      notice: 'This explicit route requires Full, Keep Source, SDR preservation, Matroska, copied audio and ' + encoder + ' with no recipe. No settings are changed automatically.' };
  }
  prepare({ probe, sourceIdentity, request, settings, planId, draftId, decisionIds, resolveDecision, nativeColor }) {
    const source = describeEncodePreservationSource(probe);
    canonicalRequest(request, settings, source?.sourceClass);
    if (!uuid(planId) || !uuid(draftId)) fail('ENCODE_PRESERVATION_STALE', 'The current plan and draft identifiers are required.');
    if (!source || !sameIdentity(sourceIdentity, sourceIdentity)) fail('ENCODE_PRESERVATION_SOURCE', 'Complete current source, stream and timecode-relationship evidence is required.');
    if (!Array.isArray(decisionIds) || decisionIds.length !== 1 || !uuid(decisionIds[0]) || typeof resolveDecision !== 'function') fail('ENCODE_PRESERVATION_DECISION_REQUIRED', 'Explicitly choose whether to omit this named timed timecode track and its relationship.');
    const decision = resolveDecision(decisionIds[0]);
    const expected = { id: decisionIds[0], planId, draftId, fileId: request.fileId, identityRevision: request.identityRevision,
      draftRevision: request.draftRevision, operation: 'encode', target: 'matroska', action: 'omit-timed-timecode',
      runtimeIdentity: this.#runtime, settingsFingerprint: hash(settings), sourceFingerprint: hash(sourceIdentity),
      probeFingerprint: source.probeFingerprint, streamIndex: source.streamIndex,
      streamFingerprint: source.streamFingerprint, relationshipFingerprint: source.relationshipFingerprint };
    if (!exact(decision, Object.keys(expected)) || Object.entries(expected).some(([key, value]) => decision[key] !== value)) fail('ENCODE_PRESERVATION_STALE', 'The decision does not belong to this exact source, track, relationship, settings and draft. Review again.');
    const policy = this.#policies.find(policy => policy.sourceClass === source.sourceClass);
    if (!policy) fail('ENCODE_PRESERVATION_QUALIFICATION_REQUIRED', 'The explicit Full timecode-omission route has not been qualified for the current runtime. No encode plan was admitted.');
    const resolve = source.sourceClass === RESOLVE_SOURCE_CLASS;
    if (resolve) requireResolveContainerColor(nativeColor, sourceIdentity, source.videoId);
    const epoch = this.#epoch, token = Object.freeze({}), identity = structuredClone(sourceIdentity);
    const description = freeze({ mode: MODE, sourceClass: source.sourceClass, videoIndex: source.videoIndex,
      ...(resolve ? { colorRepair: 'verified-limited-bt709' } : {}),
      retainedIndexes: [source.videoIndex, source.audioIndex], omittedStreams: [{ inputIndex: source.streamIndex, codecType: 'data', codecTag: 'tmcd' }],
      removedRelationships: [{ inputIndex: source.relationshipIndex, type: 'Track Reference' }],
      decisionIds: [...decisionIds], warning: WARNING });
    const requireCurrent = () => {
      if (this.#epoch !== epoch || this.#latest.get(expected.fileId) !== token) fail('ENCODE_PRESERVATION_STALE', 'The preservation selection expired. Prepare again.');
    };
    selections.set(token, { owner: this, expected: freeze(expected), identity, probeFingerprint: source.probeFingerprint,
      description, requireCurrent, policy, requestFingerprint: hash(request) });
    this.#latest.set(request.fileId, token);
    return token;
  }
  requireCurrent(selection, { probe, sourceIdentity, request, settings, planId, draftId, runtimeIdentity }) {
    const state = selections.get(selection);
    try { canonicalRequest(request, settings, state?.description.sourceClass); }
    catch { fail('ENCODE_PRESERVATION_STALE', 'The current canonical source/settings request changed. Prepare again.'); }
    if (!state || state.owner !== this) fail('ENCODE_PRESERVATION_UNBOUND', 'The selection belongs to another owner.');
    state.requireCurrent();
    const expected = state.expected;
    if (runtimeIdentity !== this.#runtime || planId !== expected.planId || draftId !== expected.draftId
        || request.fileId !== expected.fileId || request.identityRevision !== expected.identityRevision || request.draftRevision !== expected.draftRevision
        || hash(request) !== state.requestFingerprint || hash(settings) !== expected.settingsFingerprint || !sameIdentity(sourceIdentity, state.identity)
        || fingerprintEncodePreservationProbe(probe) !== state.probeFingerprint) fail('ENCODE_PRESERVATION_STALE', 'Current source, runtime, settings and prepared draft must match the acknowledged preservation decision.');
    return freeze({ evidenceIds: [...state.policy.evidenceIds], policyIdentity: this.#policyIdentity,
      validationMode: MODE, decodedEvidenceRequired: state.description.sourceClass === RESOLVE_SOURCE_CLASS, warning: WARNING });
  }
}

module.exports = { EncodePreservationOperations, SOURCE_CLASS, MODE, WARNING, describeEncodePreservationSource, describeResolveRemuxPreservationSource,
  getEncodePreservationSelection, assertEncodePreservationBuilder, fingerprintEncodePreservationProbe, fingerprintEncodePreservationIdentity,
  fingerprintEncodePreservationSettings };
