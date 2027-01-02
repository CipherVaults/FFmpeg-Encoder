'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { WindowsTransformSelector, transformCollection } = require('../src/windows-transforms.cjs');
const { REGULAR_WINDOWS_PAIR: runtimeIdentity } = require('../src/regular-windows-runtime.cjs');
const { resolveFileRequest } = require('../src/operation-contract.cjs');
const { buildEncodeOperation, fingerprintEncodeSource } = require('../src/encode-operation.cjs');
const { ARCHIVE_RECIPES, classifyColor } = require('../src/media.cjs');
const { EVIDENCE_BUDGET: budget, EXECUTION_BUDGET_MS: executionBudgetMs } = require('../src/operation-controls.cjs');

const environment = { adapterIdentity: 'GPU-00000000-1234-4321-1111-0123456789ab', driverVersion: '123.22',
  runtimeVersion: 'FFmpeg9.1:' + runtimeIdentity };
const approved = { ...environment, adapterIdentity: 'sha256:' + createHash('sha256')
  .update('ffmpeg-encoder-nvenc-adapter-v1:' + environment.adapterIdentity.toLowerCase()).digest('hex') };

function source() {
  return { streams: [
    { index: 0, codec_type: 'video', codec_name: 'h264', profile: 'High', width: 3840, height: 2160, nb_frames: '60',
      pix_fmt: 'yuv420p', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9', field_order: 'progressive',
      avg_frame_rate: '30/1', r_frame_rate: '30/1', color_transfer: 'bt709', color_primaries: 'bt709', color_space: 'bt709',
      color_range: 'tv', chroma_location: 'left', time_base: '1/15360', start_pts: 0, start_time: '0', duration_ts: 30720,
      duration: '2', disposition: { default: 1 } },
    { index: 1, codec_type: 'audio', codec_name: 'pcm_s16le', sample_fmt: 's16', sample_rate: '48000', channels: 2,
      channel_layout: 'stereo', time_base: '1/48000', start_pts: 0, start_time: '0', duration_ts: 96000,
      duration: '2', disposition: { default: 1 } },
  ], format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '2', start_time: '0', size: '100000000',
    nb_streams: 2, nb_programs: 0, nb_stream_groups: 0, tags: { major_brand: 'qt  ' } },
  programs: [], stream_groups: [], chapters: [] };
}

function example({ edit = () => {}, codec = 'av1', quality, resolution = '1440', range = null, audioPolicy = 'precision-flac' } = {}) {
  const probe = source();
  edit(probe);
  const selector = new WindowsTransformSelector({ families: [], policyIdentity: 'synthetic-only' },
    { budget, executionBudgetMs, environment: approved, tolerances: {} });
  const profileId = codec + '-nvidia', mode = ARCHIVE_RECIPES.find(x => x.profileId === profileId);
  const settings = { profileId, quality: quality ?? mode.quality, recipeId: mode.id, preset: mode.preset };
  const sourceIdentity = { canonicalPath: path.resolve('input.mov'), dev: '1', ino: '2', size: probe.format.size,
    mtimeNs: '1', ctimeNs: '2', birthtimeNs: '3', sparseDigest: 'sha256-sparse-v1:' + 'b'.repeat(64) };
  const request = resolveFileRequest({ fileId: 'fixture', identityRevision: 1, draftRevision: 1, operation: 'encode',
    overrides: { range, resolution, audioPolicy } });
  const inspection = { probe, color: classifyColor(probe), duration: 2 };
  const input = { inspection, request, runtimeIdentity, settings };
  const orientation = selector.orientationQualification(input);
  const plan = buildEncodeOperation({ ...input, ...orientation, input: sourceIdentity.canonicalPath, output: path.resolve('output.mkv') });
  const bindings = { plan, settings, sourceIdentity, sourceProbeFingerprint: fingerprintEncodeSource(probe), runtimeIdentity,
    environment, budget, executionBudgetMs };
  const token = selector.select(bindings), result = selector.requireCurrent(token, bindings);
  return { selector, probe, bindings, token, result, plan, orientation };
}

test('supported NVIDIA revisions keep the exact Archive controls and do not change a smaller source', () => {
  for (const [codec, quality] of [['av1', 30], ['av1', 32], ['av1', 36], ['h265', 29], ['h264', 28]]) {
    const { plan, result } = example({ codec, quality });
    assert.equal(plan.args[plan.args.indexOf('-cq:v:0') + 1], String(quality));
    assert.equal(plan.args[plan.args.indexOf('-multipass:v:0') + 1], 'fullres');
    assert.equal(plan.args.includes('-bf:v:0'), codec === 'h265');
    assert.equal(plan.contract.geometry.output.width, 2560);
    assert.equal(result.controlsRequired, true);
  }
  const fit = example({ resolution: '720', range: { startUs: 250000, endUs: 1500000 },
    edit: probe => { Object.assign(probe.streams[0], { width: 640, height: 360 }); } });
  assert.deepEqual(fit.orientation, {});
  assert.equal(fit.plan.contract.geometry.filterRequired, false);
  assert.equal(fit.plan.expectedOutput.preservedOrientation.rotationDegrees.state, 'unknown');
  assert.ok(!fit.plan.args.some(arg => arg.includes('scale=w=')));
});

test('changing any checked binding revokes use, and collector rejects borrowed approval', () => {
  const { selector, plan, bindings, token, result, probe } = example({});
  for (const patch of [{ budget: { ...budget, maxRecords: 1 } }, { executionBudgetMs: 1 },
    { sourceIdentity: { ...bindings.sourceIdentity, mtimeNs: '99' } }, { settings: { ...bindings.settings, quality: 36 } },
    { environment: { ...environment, driverVersion: '555.55' } }, { runtimeIdentity: 'c'.repeat(64) },
    { environment: null }, { sourceProbeFingerprint: 'a'.repeat(64) }, { plan: structuredClone(plan) }]) {
    assert.throws(() => selector.requireCurrent(token, { ...bindings, ...patch }), { code: 'OPERATION_QUALIFICATION_STALE' });
  }
  const collected = { plan, sourcePath: bindings.sourceIdentity.canonicalPath, sourceProbe: probe,
    sourcePolicy: result.sourcePolicy, timingQualification: result.timingQualification, budget: result.budget };
  assert.equal(transformCollection(collected), 'flac');
  assert.equal(transformCollection(structuredClone(collected)), null);
  assert.throws(() => transformCollection({ ...collected, plan: structuredClone(plan) }));
  selector.invalidate('a new runtime');
  assert.throws(() => transformCollection(collected));
  assert.throws(() => selector.requireCurrent(token, bindings));
});

test('every decoded source frame and sample must agree, even if the first and last timestamps look right', () => {
  const { selector, bindings, token, result, plan } = example({});
  const receipt = { schema: 1, runtimeIdentity, status: 'completed', sourcePath: bindings.sourceIdentity.canonicalPath,
    planFingerprint: plan.planFingerprint, completeSource: { video: { frames: 60, firstTime: { n: '0', d: '1' },
      endTime: { n: '2', d: '1' }, properties: { framesChecked: 60, policy: result.sourcePolicy.id, sideDataPolicy: 'h26x-unregistered-sei-only' },
      maximumNominalCadenceErrorUs: 0, maximumNominalDurationErrorUs: 0, maximumNominalPhaseErrorUs: 0 },
    audio: [{ inputIndex: 1, gaps: 0, sampleCount: '96000', firstTime: { n: '0', d: '1' }, endTime: { n: '2', d: '1' } }] } };
  assert.equal(selector.verifyCollectedSource(token, receipt), true);
  for (const mutate of [s => { s.video.frames--; }, s => { s.video.maximumNominalPhaseErrorUs++; },
    s => { s.audio[0].sampleCount = '95999'; }, s => { s.audio[0].gaps++; }, s => { s.video.properties.framesChecked--; },
    s => { s.video.endTime.n = '3'; }, s => { s.audio[0].firstTime.n = '1'; }]) {
    const other = structuredClone(receipt);
    mutate(other.completeSource);
    assert.throws(() => selector.verifyCollectedSource(token, other));
  }
});

test('no settings guess, tracks lost, silent colour change or upward adjustment to make an edit work', () => {
  for (const edit of [p => { p.streams[0].nb_frames = '61'; }, p => { p.format.size = '900000000'; },
    p => { p.streams[0].color_range = 'pc'; }, p => { p.streams[1].channels = 1; },
    p => { p.streams[0].side_data_list = [{ side_data_type: 'unrecognized' }]; },
    p => { p.streams[1].duration_ts--; }, p => { p.streams[0].sample_aspect_ratio = '4:3'; },
    p => { p.streams.push({ ...p.streams[1], index: 2 }); p.format.nb_streams = 3; }]) {
    assert.throws(() => example({ edit }));
  }
  assert.throws(() => example({ quality: 35 }));
});


test('portrait output follows an actual quarter-turn, never a mirror or partial matrix', () => {
  const edit = p => {
    p.streams[0].side_data_list = [{ side_data_type: 'Display Matrix', rotation: 90,
      displaymatrix: '00000000: 0 -65536 0\n00000001: 65536 0 0\n00000002: 0 0 1073741824' }];
  };
  const { plan } = example({ edit, resolution: '720' });
  const out = plan.contract.geometry.output;
  assert.deepEqual([out.width, out.height], [720, 1280]);
  assert.equal(plan.args.filter(arg => arg.includes('transpose=cclock')).length, 1);
  assert.throws(() => example({ edit: probe => {
    edit(probe);
    const matrix = probe.streams[0].side_data_list[0];
    matrix.displaymatrix = matrix.displaymatrix.replace('-65536', '65536');
  } }));
});

test('batch edit advice checks the actual cuts and every ready peer without changing the request or exporting grants', async () => {
  const { selector, bindings, plan, probe } = example();
  const { sourceIdentity: identity, settings: current } = bindings;
  const inspection = { probe, color: classifyColor(probe), duration: 2 };
  const blocked = { id: 'a', status: 'unsupported', name: 'input.mov', reasonCode: 'OPERATION_QUALIFICATION_REQUIRED',
    operationRequest: plan.contract.request };
  const peer = { id: 'b', status: 'ready', name: 'peer.mov', operationRequest: plan.contract.request };
  const items = [blocked, peer, { id: 'c', status: 'skipped' }], before = structuredClone(items);
  const env = { current, items, caps: { profiles: [{ id: 'h265-nvidia', available: true, supportedBitDepths: [8] }] },
    runtimeIdentity, input: path.resolve('.'), output: path.resolve('destination'), signal: new AbortController().signal,
    device: () => ({ adapterIdentity: environment.adapterIdentity, driverVersion: environment.driverVersion }),
    controls: () => ({ budget, executionBudgetMs }),
    facts: new Map([[identity.canonicalPath, { inspection, identity }],
      [path.resolve('peer.mov'), { inspection, identity: { ...identity, canonicalPath: path.resolve('peer.mov') } }]]) };
  const suggestion = await selector.compareEdits(env);
  assert.deepEqual(suggestion, { settings: { profileId: 'h265-nvidia', preset: 'p5', quality: 25 },
    improved: ['a'], total: 3, matched: 2 });
  assert.deepEqual(items, before);
  assert.equal(await selector.compareEdits({ ...env, device: () => null }), null);
  assert.equal(await selector.compareEdits({ ...env, caps: { profiles: [] } }), null);
  assert.equal(await selector.compareEdits({ ...env, device: () => ({ ...env.device(), driverVersion: '123.11' }) }), null);
  assert.equal(await selector.compareEdits({ ...env, current: suggestion.settings }), null);
  assert.equal(await selector.compareEdits({ ...env, signal: AbortSignal.abort() }), null);
  assert.equal(await selector.compareEdits({ ...env, items: [{ ...blocked, encodePreservation: {} }] }), null);
  env.facts.delete(path.resolve('peer.mov'));
  assert.equal(await selector.compareEdits(env), null);
});
