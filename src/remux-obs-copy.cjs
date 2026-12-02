'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { ToolError } = require('./process-runner.cjs');
const { readSourceIdentity, sameIdentity } = require('./source-identity.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { MARKER_KEY, OUTPUT_ID_KEY, GENERATION_KEY } = require('./provenance.cjs');

const OBS_MKV = 'windows-mkv-obs-hevc-aac-v1';
const OBS_METHOD = 'obs-ordered-copy-v1';
const MAX_SOURCE_BYTES = 128 * 1024 ** 2;
const MAX_DURATION_SECONDS = 660;
const TRACK_FIELDS = ['profile', 'codec_name', 'pix_fmt', 'width', 'height', 'coded_width', 'coded_height', 'color_space',
  'color_primaries', 'color_transfer', 'color_range', 'chroma_location', 'field_order', 'sample_aspect_ratio',
  'display_aspect_ratio', 'avg_frame_rate', 'r_frame_rate', 'sample_fmt', 'sample_rate', 'initial_padding',
  'seek_preroll', 'channels', 'channel_layout', 'time_base', 'start_pts', 'extradata_hash'];

function need(value, message, code = 'REMUX_OBS_COPY_UNVERIFIED') {
  if (!value) throw new ToolError(code, message);
}

function hasObsVideo(probe) {
  return probe.streams?.[0]?.codec_name === 'hevc' && probe.format?.format_name === 'matroska,webm';
}

function assertObsProbe(probe, maximumBytes = MAX_SOURCE_BYTES, maximumSeconds = MAX_DURATION_SECONDS) {
  const [video, audio] = probe.streams;
  const shape = (stream, fields) => stream && Object.entries(fields).every(([key, value]) => stream[key] === value)
    && !(stream.side_data_list || []).length && /^SHA256:[a-f0-9]{64}$/.test(stream.extradata_hash || '');
  const duration = Number(probe.format.duration), bytes = Number(probe.format.size);
  need(hasObsVideo(probe) && probe.streams.length === 2 && Array.isArray(probe.chapters) && probe.chapters.length === 0
    && Array.isArray(probe.programs) && probe.programs.length === 0 && Array.isArray(probe.stream_groups) && probe.stream_groups.length === 0
    && Number.isSafeInteger(bytes) && bytes > 0 && bytes <= maximumBytes
    && duration > 0 && duration <= maximumSeconds
    && shape(video, { index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main', pix_fmt: 'yuv420p',
      width: 1920, height: 1080, coded_width: 1920, coded_height: 1088, time_base: '1/1000',
      start_pts: 0, avg_frame_rate: '60/1', r_frame_rate: '60/1', color_range: 'tv', color_space: 'bt709',
      color_transfer: 'bt709', color_primaries: 'bt709', chroma_location: 'left', sample_aspect_ratio: '1:1', display_aspect_ratio: '16:9' })
    && (video.field_order === 'progressive' || video.field_order === undefined)
    && shape(audio, { index: 1, codec_type: 'audio', codec_name: 'aac', profile: 'LC', sample_fmt: 'fltp',
      sample_rate: '48000', channels: 2, channel_layout: 'stereo', time_base: '1/1000',
      start_pts: 0, initial_padding: 2112, seek_preroll: 1024, extradata_size: 2 }),
  'Only the observed 1080p60 HEVC Main BT.709 and 48 kHz stereo AAC Matroska clock is supported.', 'REMUX_OBS_SOURCE_UNQUALIFIED');
}

async function nativeClock(file, identity, budget, signal) {
  return readNativeMetadata({ file, identity, family: 'matroska', maxRecords: budget.maxRecords,
    timeoutMs: budget.timeoutMs, signal, async withMetadata(meta) {
      const field = async (nodes, name, optional = false) => {
        const rows = nodes.filter(node => node.name === name);
        if (optional && rows.length === 0) return null;
        need(rows.length === 1 && rows[0].end - rows[0].body <= 1024 && rows[0].end > rows[0].body,
          'Missing or oversized native Matroska ' + name + '.');
        return meta.read(rows[0].body, rows[0].end - rows[0].body);
      };
      const uint = async (nodes, key, optional) => {
        const bytes = await field(nodes, key, optional);
        if (!bytes) return null;
        need(bytes.length <= 6, 'Matroska clock identity exceeds integer precision.');
        return bytes.readUIntBE(0, bytes.length);
      };
      const text = async (nodes, key) => (await field(nodes, key)).toString('ascii');
      const [v, a, ...other] = meta.nodes.filter(node => node.name === 'TrackEntry').map(entry => entry.children);
      need(v && a && !other.length && await uint(meta.nodes, 'TimestampScale') === 1_000_000
        && await uint(v, 'TrackNumber') === 1 && await uint(v, 'TrackType') === 1
        && await uint(a, 'TrackNumber') === 2 && await uint(a, 'TrackType') === 2
        && await text(v, 'CodecID') === 'V_MPEGH/ISO/HEVC' && await text(a, 'CodecID') === 'A_AAC'
        && await uint(v, 'DefaultDuration') === 16_666_666 && await uint(a, 'CodecDelay') === 44_000_000
        && [null, 21_333_333].includes(await uint(a, 'DefaultDuration', true))
        && [null, 0].includes(await uint(a, 'SeekPreRoll', true))
        && [null, 2].includes(await uint(v, 'FlagInterlaced', true))
        && !meta.nodes.some(node => ['TrackTimestampScale', 'TrackOffset', 'ContentEncodings', 'DiscardPadding', 'BlockAdditions'].includes(node.name)),
      'The native track order, clock, AAC priming or supported block representation changed.');
      return { videoConfig: createHash('sha256').update(await field(v, 'CodecPrivate')).digest('hex'),
        audioConfig: createHash('sha256').update(await field(a, 'CodecPrivate')).digest('hex'),
        duration: (await field(meta.nodes, 'Duration')).toString('hex') };
    } });
}

function packetSink(maxRecords, onProgress) {
  const hashes = [createHash('sha256'), createHash('sha256')], counts = [0, 0];
  let tail = '', records = 0, reordered = false, priorVideoPts = null, priorVideoDts = null;
  const expect = /^(?:packet\|stream_index=)([01])\|pts=(-?\d+)\|dts=(-?\d+|N\/A)\|duration=(\d+)\|size=([1-9]\d*)\|flags=([A-Z_]+)\|data_hash=SHA256:([a-f0-9]{64})(\|.+)?$/;
  function accept(line) {
    const match = expect.exec(line);
    need(match && ++records <= maxRecords, 'An ordered OBS packet row is missing or outside its bound.');
    const stream = Number(match[1]), sequence = counts[stream]++;
    if (stream === 0) {
      const pts = Number(match[2]);
      need(sequence === 0 ? match[3] === 'N/A' && pts === 0 : match[3] !== 'N/A', 'Unexpected OBS decode timestamp prefix.');
      const dts = match[3] === 'N/A' ? null : Number(match[3]);
      need(Number.isSafeInteger(pts) && pts >= 0 && (dts === null || Number.isSafeInteger(dts))
        && (priorVideoDts === null || dts > priorVideoDts), 'Invalid OBS video clock.');
      if (priorVideoPts !== null && pts < priorVideoPts) reordered = true;
      priorVideoPts = pts; priorVideoDts = dts;
    } else need(match[3] === match[2], 'Unexpected OBS AAC decode ordering.');
    const firstAudio = stream === 1 && sequence === 0;
    need(firstAudio ? match[8] === '|side_datum/skip_samples:side_data_type=Skip Samples|side_datum/skip_samples:skip_samples=2112|side_datum/skip_samples:discard_padding=0'
      && match[2] === '-44' : match[8] === undefined, 'Unexpected AAC trim or other packet side data.');
    need(stream === 0 ? Number(match[4]) === 17 : Number(match[4]) === 21, 'The native packet duration differs from the OBS envelope.');
    hashes[stream].update(line + '\n');
    if (records % 1024 === 0) onProgress?.(records);
  }
  return {
    push(chunk) {
      tail += chunk.toString('ascii');
      for (let next; (next = tail.indexOf('\n')) !== -1;) {
        const line = tail.slice(0, next).replace(/\r$/, '');
        tail = tail.slice(next + 1);
        accept(line);
      }
      need(tail.length <= 1024, 'The streamed OBS packet row exceeded its bound.');
    },
    finish() {
      need(tail.length === 0 && counts[0] > 1 && counts[1] > 3 && reordered, 'Incomplete OBS packet transcript.');
      return { videoPackets: counts[0], audioPackets: counts[1], videoTimelineSha256: hashes[0].digest('hex'), audioTimelineSha256: hashes[1].digest('hex') };
    },
  };
}

async function shaFile(file, identity, signal, maximum) {
  const handle = await fs.open(file, 'r');
  const stat = async () => {
    const info = await handle.stat({ bigint: true });
    need(info.isFile() && info.nlink === 1n && info.size <= BigInt(maximum)
      && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs'].every(key => String(info[key]) === identity[key]),
    'The owned OBS file or stage changed.');
  };
  try {
    await stat();
    const hash = createHash('sha256'), bytes = Number(identity.size), chunk = Buffer.alloc(1024 * 1024);
    for (let at = 0; at < bytes;) {
      if (signal?.aborted) throw new ToolError('CANCELLED', 'OBS verification cancelled.');
      const { bytesRead } = await handle.read(chunk, 0, Math.min(bytes - at, chunk.length), at);
      need(bytesRead > 0, 'A held OBS file changed length while hashing.');
      hash.update(chunk.subarray(0, bytesRead));
      at += bytesRead;
    }
    await stat();
    need(sameIdentity(identity, await readSourceIdentity(file, { signal })), 'The owned OBS file or stage changed during hashing.');
    return hash.digest('hex');
  } finally { await handle.close(); }
}

async function verifyObsCopy({ assessment, sourcePath, outputPath, sourceProbe, outputProbe, ffmpeg, ffprobe, run, signal, budget, onProgress }) {
  const { getRemuxAssessmentSource } = require('./remux-contract.cjs');
  const { fingerprintRemuxSourceIdentity } = require('./remux-operation.cjs');
  const source = getRemuxAssessmentSource(assessment);
  assertObsProbe(source); assertObsProbe(outputProbe, budget.maxOutputBytes);
  need(source.streams.every((track, i) => TRACK_FIELDS.every(field => track[field] === outputProbe.streams[i][field])),
    'The staged OBS stream parameters differ from the prepared source.');
  need(source.format.duration === outputProbe.format.duration, 'Exact visible OBS container duration changed.');
  const selectedTags = tags => Object.fromEntries(Object.entries(tags || {}).sort(([a], [b]) => a.localeCompare(b)));
  const application = new Set(['ENCODER', MARKER_KEY, OUTPUT_ID_KEY, GENERATION_KEY]);
  const containerTags = file => Object.fromEntries(Object.entries(selectedTags(file.format.tags)).filter(([key]) => !application.has(key.toUpperCase())));
  need(isDeepStrictEqual(containerTags(source), containerTags(outputProbe))
    && source.streams.every((stream, i) => isDeepStrictEqual(selectedTags(stream.tags), selectedTags(outputProbe.streams[i].tags))),
  'Meaningful OBS container or track tags changed.');
  const before = await readSourceIdentity(sourcePath, { signal }), after = await readSourceIdentity(outputPath, { signal });
  need(fingerprintRemuxSourceIdentity(before) === assessment.sourceFingerprint, 'Source identity differs from the prepared OBS batch.');
  const observe = async (file, identity, stage, maximum) => {
    onProgress?.({ stage, completed: 0, total: 0 });
    const fileSha256 = await shaFile(file, identity, signal, maximum);
    const native = await nativeClock(file, identity, budget, signal);
    const packet = packetSink(budget.maxRecords, completed => onProgress?.({ stage: stage + '-packets', completed, total: 0 }));
    const packetArgs = ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_packets', '-show_data_hash', 'SHA256', '-show_entries',
      'packet=stream_index,pts,dts,duration,size,flags,data_hash:packet_side_data=side_data_type,skip_samples,discard_padding', '-of', 'compact=p=1:nk=0', file];
    await run(stage + '-packets', ffprobe, packetArgs, budget.maxTextBytes, bytes => packet.push(bytes));
    const rows = packet.finish(), pcm = createHash('sha256');
    const audioArgs = ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', file,
      '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1'];
    const result = await run(stage + '-pcm', ffmpeg, audioArgs, budget.maxPcmBytes, bytes => pcm.update(bytes));
    const bytes = result.stdoutCapture.totalBytes;
    need(Number.isSafeInteger(bytes) && bytes / 8 === rows.audioPackets * 1024 - 2112,
      'The complete decoded AAC output does not retain the measured priming and tail.');
    need(fileSha256 === await shaFile(file, identity, signal, maximum), 'A held OBS file changed during complete verification.');
    return { rows, pcmSha256: pcm.digest('hex'), sampleFrames: bytes / 8, native, fileSha256 };
  };
  const a = await observe(sourcePath, before, 'obs-source', MAX_SOURCE_BYTES);
  const b = await observe(outputPath, after, 'obs-stage', budget.maxOutputBytes);
  need(isDeepStrictEqual(a.rows, b.rows) && isDeepStrictEqual(a.native, b.native) && a.pcmSha256 === b.pcmSha256
    && a.sampleFrames === b.sampleFrames && sourceProbe.streams[0].extradata_hash === 'SHA256:' + a.native.videoConfig
    && sourceProbe.streams[1].extradata_hash === 'SHA256:' + a.native.audioConfig,
  'Complete OBS packet identity, native clocks or decoded AAC samples changed.');
  return { before, after, copy: { ...a.rows, sampleFrames: a.sampleFrames, pcmSha256: a.pcmSha256,
    sourceSha256: a.fileSha256, outputSha256: b.fileSha256 } };
}

async function collectObsEvidence(options) {
  const { assessment, runtimeIdentity, outputId, sourceProbe, outputProbe, sourcePath, outputPath, stageDirectory, run, signal, budget } = options;
  need(runtimeIdentity === REGULAR_WINDOWS_PAIR && assessment.inputFamily === 'matroska' && assessment.target === 'matroska'
    && options.sourceEnvelope === OBS_MKV && options.verificationMethod === OBS_METHOD && (options.maxConcurrentChildren ?? 1) === 1,
  'OBS verification requires the exact Windows Matroska stream-copy route.');
  const { remuxProbeFingerprint, REMUX_VALIDATION_VERSION } = require('./remux-validation.cjs');
  const { remuxVerificationDescription } = require('./remux-contract.cjs');
  const sourceProbeFingerprint = remuxProbeFingerprint(sourceProbe), outputProbeFingerprint = remuxProbeFingerprint(outputProbe);
  need(sourceProbeFingerprint === assessment.sourceEvidenceFingerprint, 'The source probe differs from the selected OBS assessment.');
  await assertOrdinaryPath(stageDirectory, 'directory');
  const directory = await fs.mkdtemp(path.join(stageDirectory, 'remux-obs-evidence-'));
  const verificationClaim = remuxVerificationDescription(OBS_METHOD, 'matroska');
  const receipt = { version: 1, scope: 'exact-native-obs-matroska-packet-and-pcm-copy', verificationMethod: OBS_METHOD,
    verificationClaim, sourcePath, outputPath, sourceProbeFingerprint, outputProbeFingerprint, directory, invocations: [] };
  const invoke = async (label, tool, argv, stdoutLimit, onStdoutChunk) => {
    const call = { label, started: Date.now() };
    receipt.invocations.push(call);
    try {
      const result = await run(tool, argv, { signal, stdoutLimit, timeoutMs: budget.timeoutMs, stderrLimit: 64 * 1024, onStdoutChunk });
      need(result.exitCode === 0 && !result.stderr && result.stderrCapture?.truncated === false
        && result.stdoutCapture?.streamed === true && result.stdoutCapture?.truncated === false,
      'An OBS verification child did not close with complete output.');
      call.exitCode = result.exitCode;
      return result;
    } finally { call.ended = Date.now(); }
  };
  try {
    const { before, after, copy } = await verifyObsCopy({ ...options, run: invoke });
    receipt.sourceBefore = before; receipt.sourceAfter = before;
    receipt.outputBefore = after; receipt.outputAfter = after;
    receipt.essenceEvidence = { version: REMUX_VALIDATION_VERSION, complete: true, runtimeIdentity, outputId: outputId.toLowerCase(),
      sourceFingerprint: assessment.sourceFingerprint, sourceEvidenceFingerprint: sourceProbeFingerprint,
      outputEvidenceFingerprint: outputProbeFingerprint, outputFileSha256: copy.outputSha256, verificationMethod: OBS_METHOD,
      verificationClaim, streams: [], obsCopy: copy };
    receipt.status = 'completed';
    if (signal?.aborted) throw new ToolError('CANCELLED', 'OBS verification cancelled.');
    await fs.writeFile(path.join(directory, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    receipt.status = signal?.aborted ? 'cancelled' : 'failed'; receipt.essenceEvidence = null;
    receipt.failure = { code: error.code || 'REMUX_OBS_COPY_UNVERIFIED', message: error.message };
    try { await fs.writeFile(path.join(directory, 'failure.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' }); }
    catch { receipt.persistenceFailed = true; }
  }
  return receipt;
}

async function requireObsPublication(sourcePath, sourceIdentity, sealedStage, receipt, signal) {
  const copy = receipt?.essenceEvidence?.obsCopy;
  need(copy && copy.outputSha256 === sealedStage.sha256
    && copy.sourceSha256 === await shaFile(sourcePath, sourceIdentity, signal, MAX_SOURCE_BYTES),
  'The fully checked OBS source or stage changed before publication.');
}

module.exports = { OBS_MKV, OBS_METHOD, hasObsVideo, assertObsProbe, collectObsEvidence, requireObsPublication, packetSink };
