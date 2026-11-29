'use strict';

const { ToolError } = require('./process-runner.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { RESOLVE_SOURCE_CLASS } = require('./encode-resolve-color.cjs');
const { describeEncodePreservationSource } = require('./encode-preservation.cjs');
const { observeResolveRemuxSource, requireResolveRemuxSource } = require('./remux-resolve-timecode.cjs');

const RESOLVE_TIMECODE_ENVELOPE = 'resolve-isom-hevc-aac-omit-linked-timecode-windows-v1';
const RESOLVE_TIMECODE_METHOD = 'resolve-iso-copy-v1';
const RESOLVE_TIMECODE_ACTION = 'omit-timed-timecode-and-link';
const RESOLVE_TIMECODE_NOTICE = 'The MP4 copy omits the timed timecode track, its editing link and its starting-timecode label. The original file keeps them.';

async function observeResolveRemuxConsent({ file, identity, probe, signal, target, runtimeIdentity }) {
  if (runtimeIdentity !== REGULAR_WINDOWS_PAIR || target !== 'mp4'
      || describeEncodePreservationSource(probe)?.sourceClass !== RESOLVE_SOURCE_CLASS) return null;
  const witness = await observeResolveRemuxSource({ file, identity, probe, signal });
  return Object.freeze({ witness, identity: Object.freeze(structuredClone(identity)), runtimeIdentity });
}

function requireResolveRemuxConsent(observation, probe, target) {
  if (!observation || observation.runtimeIdentity !== REGULAR_WINDOWS_PAIR || target !== 'mp4') {
    throw new ToolError('REMUX_RESOLVE_TIMECODE_EVIDENCE', 'The linked timecode choice requires its measured Windows 9.1 MP4 source.');
  }
  return requireResolveRemuxSource(observation.witness, { identity: observation.identity, probe });
}

module.exports = { RESOLVE_TIMECODE_ENVELOPE, RESOLVE_TIMECODE_METHOD, RESOLVE_TIMECODE_ACTION, RESOLVE_TIMECODE_NOTICE,
  observeResolveRemuxConsent, requireResolveRemuxConsent };
