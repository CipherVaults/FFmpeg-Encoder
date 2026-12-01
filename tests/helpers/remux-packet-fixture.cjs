'use strict';

// Shared inert collector fixture. It injects every tool result and registers no tests.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { assessRemux } = require('../../src/remux-contract.cjs');
const { createRemuxValidator } = require('../../src/remux-validation.cjs');
const { collectRemuxEvidence, getCollectedRemuxEvidence } = require('../../src/remux-evidence.cjs');
const { EVIDENCE_BUDGET } = require('../../src/operation-controls.cjs');
const { MARKER_KEY, OUTPUT_ID_KEY } = require('../../src/provenance.cjs');
const admission = require('./remux-admission-fixture.cjs');
const HASH = 'a'.repeat(64), OUTPUT = '715e278f-1b7e-4d19-948d-a952b68c328e';
const clone = structuredClone, sha = n => createHash('sha256').update(String(n)).digest('hex');

function source() {
  return { streams: [{ index: 1, codec_type: 'video', codec_name: 'h264', profile: 'High', level: 40, width: 2, height: 2,
    pix_fmt: 'yuv420p', sample_aspect_ratio: '1:1', display_aspect_ratio: '1:1', field_order: 'progressive',
    color_transfer: 'bt709', color_primaries: 'bt709', color_space: 'bt709', color_range: 'tv', chroma_location: 'left',
    time_base: '1/30000', avg_frame_rate: '30/1', r_frame_rate: '30/1', has_b_frames: 2,
    codec_tag_string: 'avc1', extradata_size: 49, extradata_hash: 'SHA256:' + sha('video'), disposition: { default: 1 }, tags: { title: 'Video' } },
  { index: 2, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp', sample_rate: '48000', channels: 2,
    channel_layout: 'stereo', time_base: '1/48000', codec_tag_string: 'mp4a', extradata_size: 5,
    extradata_hash: 'SHA256:' + sha('audio'), disposition: { default: 1 }, tags: { title: 'Audio' } }],
  format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '2', size: '16384', nb_streams: 2, nb_programs: 0, nb_stream_groups: 0,
    tags: { title: 'Packet fixture' } }, chapters: [], programs: [], stream_groups: [] };
}
function packets(stream, side) {
  if (stream.codec_type === 'attachment') return [];
  if (stream.codec_type === 'subtitle') return [{ codec_type: 'subtitle', stream_index: stream.index, pts: 1000, dts: 1000,
    duration: 1000, size: '5', flags: 'K__', data_hash: 'SHA256:' + sha('subtitle') }];
  const video = stream.codec_type === 'video', grid = video ? [0, 3, 1, 2, 4, 5] : [0, 1, 2, 3],coarse=side==='output'||stream.time_base==='1/1000';
  return grid.map((unit, i) => ({ codec_type: stream.codec_type, stream_index: stream.index,
    pts: video ? coarse ? Math.round(unit * 1000 / 30) : unit * 1000 : unit * 1024,
    ...(video && side === 'output' && i < 2 ? {} : { dts: video ? coarse ? Math.round((i - 2) * 1000 / 30) : (i - 2) * 1000 : unit * 1024 }),
    duration: video ? coarse ? 33 : 1000 : 1024, size: String(video ? admission.packet(i).length : 8),
    flags: video && ![0, 4].includes(i) ? '___' : 'K__', data_hash: 'SHA256:' + (video ? admission.hash(admission.packet(i)) : sha(stream.codec_type + ':' + i)) }));
}
async function setup(t, { mutatePackets, mutateSource, mutateOutput, mutateHeaders, mutateNals, mutateAudioFrames, mutateRawPackets, mutateCodedHashes, extradata, window, pcm, abortAt, diagnostics, changeCapture, maxConcurrentChildren = 1, validatorApi = { createRemuxValidator }, api = { collectRemuxEvidence } } = {}) {
  // Hosted Windows may supply an abbreviated Temp path. Fixtures use the
  // canonical directory so the production ancestor check remains exercised.
  const temp = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temp, 'remux-packet-'));
  t.after(async () => { assert.equal(path.dirname(root), temp); assert.ok(path.basename(root).startsWith('remux-packet-')); await fs.rm(root, { recursive: true, force: true }); });
  const sourcePath = path.join(root, 'source.inert'), outputPath = path.join(root, 'output.inert');
  await fs.writeFile(outputPath, Buffer.alloc(16384, 2));
  const probe = source();
  for (const stream of probe.streams) {
    const data = admission.extra(stream); stream.extradata_size = data.length; stream.extradata_hash = 'SHA256:' + admission.hash(data);
  }
  mutateSource?.(probe); probe.format.nb_streams = probe.streams.length;
  await fs.writeFile(sourcePath, require('./mov-fixture.cjs').playbackFixture(probe, 16384));
  const request = { fileId: 'packet', identityRevision: 0, draftRevision: 0, operation: 'remux', target: 'matroska', range: null, omissionRequestIds: [] };
  const assessment = assessRemux({ request, probe, sourceFingerprint: HASH }); assert.equal(assessment.status, 'qualification-required');
  const output = clone(probe); output.streams.forEach((s, i) => { s.index = i; s.codec_tag_string = '[0][0][0][0]'; if (s.codec_type === 'video') s.time_base = '1/1000'; });
  output.format.format_name = 'matroska,webm'; output.format.tags[MARKER_KEY] = '1'; output.format.tags[OUTPUT_ID_KEY] = OUTPUT; mutateOutput?.(output);
  await fs.writeFile(outputPath,require('./matroska-fixture.cjs').matroskaFixture(output,16384));
  const calls = [], controller = new AbortController(); let active = 0, peakChildren = 0;
  const scanPackets = (stream, call = null) => {
    const values = Array.from({ length: 6 }, (_, i) => admission.packet(i));
    if (mutateNals) {
      const nals = [admission.sps({ width: stream.width, height: stream.height, level: stream.level }), admission.pps(), admission.sei()];
      const data = admission.avcNals([...(call ? mutateNals(nals, call) || nals : nals), admission.packet(0).subarray(4)]);
      const filler = Buffer.concat([Buffer.from([12]), Buffer.alloc(2048 - data.length - 6, 255), Buffer.from([128])]);
      values[0] = Buffer.concat([data, admission.avcNals([filler])]);
    }
    return values;
  };
  const run = async (file, args, options) => {
    assert.ok(active < maxConcurrentChildren); active++; peakChildren = Math.max(peakChildren, active);
    if (maxConcurrentChildren === 2) await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof options.onStdoutChunk, 'function');
    const input = args[args.indexOf('-i') + 1], side = input === sourcePath || path.basename(input).startsWith('source-') ? 'source' : 'output', media = side === 'source' ? probe : output;
    const call = { args, side, file }; calls.push(call); assert.ok(!args.includes('-show_frames') || args.includes('-read_intervals'));
    try {
      let bytes, auxBytes = 0;
      if (args.includes('-show_packets')) {
        assert.ok(!args.includes('-select_streams')); const records = media.streams.flatMap(s => {
          const rows = packets(s, side);
          if (s.codec_type === 'video') scanPackets(s).forEach((bytes, i) => { rows[i].size = String(bytes.length); rows[i].data_hash = 'SHA256:' + admission.hash(bytes); });
          return rows;
        });
        const headers = clone(media.streams); mutateHeaders?.(headers, side);
        bytes = Buffer.from(JSON.stringify({ packets: mutatePackets?.(records, side) || records, programs: [], stream_groups: [], streams: headers }));
      } else if (args.includes('-show_data')) {
        const index = Number(args[args.indexOf('-select_streams') + 1]), stream = media.streams.find(s => s.index === index);
        bytes = Buffer.from(admission.hexDump(extradata?.(call, stream) || admission.extra(stream)));
      } else if (args.includes('-show_frames')) {
        const index = Number(args[args.indexOf('-select_streams') + 1]), stream = media.streams.find(s => s.index === index);
        let frames = [{ media_type: 'audio', stream_index: index, pts: 0, nb_samples: 1024, sample_fmt: stream.sample_fmt,
          sample_rate: stream.sample_rate, channels: stream.channels, channel_layout: stream.channel_layout }];
        frames = mutateAudioFrames?.(frames, call) || frames; bytes = Buffer.from(JSON.stringify({ frames }));
      } else if (args.includes('-show_streams')) {
        const index = Number(args[args.indexOf('-select_streams') + 1]);
        bytes = Buffer.from(JSON.stringify({ programs: [], stream_groups: [], streams: [media.streams.find(s => s.index === index)] }));
      } else if (args.includes('-bsf:v')) {
        const stream = media.streams.find(s => s.codec_type === 'video');
        const values = scanPackets(stream, call); bytes = Buffer.concat(mutateRawPackets?.(values, call) || values);
        const selected = media.streams.filter(s => s.codec_type !== 'attachment');
        const records = selected.flatMap(s => { const result = packets(s, side);
          if (s.codec_type === 'video') scanPackets(s).forEach((bytes, i) => { result[i].size = String(bytes.length); result[i].data_hash = 'SHA256:' + admission.hash(bytes); });
          return result; });
        const codedRows = mutatePackets?.(records, side) || records;
        const text = '#hash: SHA256\n' + codedRows.map(p =>
          `${selected.findIndex(s => s.index === p.stream_index)}, 0, 0, 1, ${p.size}, ${String(p.data_hash).slice(7)}\n`).join('');
        const auxiliary = Buffer.from(mutateCodedHashes?.(text, call) ?? text);
        auxBytes = auxiliary.length; await options.onStdoutChunk(auxiliary, 3);
      } else if (args.includes('framehash')) {
        assert.equal(args[args.indexOf('-frames:v') + 1], '1'); assert.ok(input.endsWith('.h264') && !args.includes('-ss'));
        assert.ok(!args.includes('-vf') && !args.includes('-s'));
        const values = window?.(call) || [sha('frame0')];
        bytes = Buffer.from('#hash: SHA256\n' + values.map((hash, i) => `0, ${i}, ${i}, 1, 6, ${hash}\n`).join(''));
        if (args.includes('pipe:3')) {
          const tail = window?.({ ...call, windowPosition: 'end' }) || [sha('frame0')];
          const auxiliary = Buffer.from('#hash: SHA256\n' + tail.map((hash, i) => `0, ${i}, ${i}, 1, 6, ${hash}\n`).join(''));
          auxBytes = auxiliary.length; await options.onStdoutChunk(auxiliary, 3);
        }
      } else { assert.ok(args.includes('pcm_f32le')); bytes = pcm?.(call) || Buffer.alloc(4096 * 2 * 4, 7); }
      for (let offset = 0; offset < bytes.length; offset += 127) {
        await options.onStdoutChunk(bytes.subarray(offset, offset + 127));
        if (abortAt?.(call)) controller.abort();
      }
      const stderr = diagnostics?.(call, media) || '';
      const result = { exitCode: 0, stdout: '', stderr, stderrCapture: { truncated: false, totalBytes: Buffer.byteLength(stderr) },
        ...(args.includes('pipe:3') ? { auxCapture: { streamed: true, truncated: false, totalBytes: auxBytes } } : {}),
        stdoutCapture: { streamed: true, truncated: false, totalBytes: bytes.length } };
      return changeCapture?.(result, call) || result;
    } finally { active--; }
  };
  const options = { assessment, sourceProbe: probe, outputProbe: output, runtimeIdentity: HASH, outputId: OUTPUT,
    sourcePath, outputPath, stageDirectory: root, ffmpeg: path.join(root, 'fake-ffmpeg'), ffprobe: path.join(root, 'fake-ffprobe'),
    run, signal: controller.signal, budget: EVIDENCE_BUDGET, verificationMethod: 'packet-identity-v1', maxConcurrentChildren };
  const registry = validatorApi.createRemuxValidator({ requireQualification: p => ({ status: 'verified', ...Object.fromEntries(['runtimeIdentity', 'operation', 'inputFamily', 'target', 'cellId', 'requirementIds'].map(k => [k, p[k]])),
    evidenceId: 'injected-only', maxTimestampError: { numerator: '1', denominator: '500' }, maxChapterError: { numerator: '1', denominator: '500' } }) });
  const plan = registry.prepare({ assessment, runtimeIdentity: HASH, outputId: OUTPUT, cellId: 'injected-only' });
  return { calls, options, peakChildren: () => peakChildren, collect: more => api.collectRemuxEvidence({ ...options, ...more }), validate: (receipt, mutate) => {
    const essence = clone(getCollectedRemuxEvidence(receipt, { assessment, runtimeIdentity: HASH, outputId: OUTPUT })); mutate?.(essence);
    return registry.validate({ plan, outputProbe: output, essenceEvidence: essence });
  } };
}

module.exports = { HASH, OUTPUT, sha, source, packets, setup };
