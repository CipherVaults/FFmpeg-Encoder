'use strict';

const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ToolError } = require('./process-runner.cjs');
const { assertOrdinaryPath } = require('./candidate-runtime.cjs');
const { readSourceIdentity, assertIdentityMatches } = require('./source-identity.cjs');
const { getRemuxResolveTimecode, remuxVerificationDescription } = require('./remux-contract.cjs');
const { remuxProbeFingerprint } = require('./remux-validation.cjs');
const { observeResolveRemuxSamplePair } = require('./remux-resolve-samples.cjs');
const { observeNativeInventory, compareNativeInventories } = require('./remux-native-checks.cjs');
const { observeRemuxSourcePlayback } = require('./remux-edit-lists.cjs');
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { RESOLVE_TIMECODE_ENVELOPE, RESOLVE_TIMECODE_METHOD } = require('./remux-resolve-consent.cjs');

const SHA = /^[a-f0-9]{64}$/;
const fields = ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'birthtimeNs'];
const hash = () => createHash('sha256');
function need(condition, message) {
  if (!condition) throw new ToolError('REMUX_RESOLVE_COPY_UNVERIFIED', message);
}
function clean(signal) {
  if (signal?.aborted) throw new ToolError('CANCELLED', 'Resolve copy verification was cancelled.');
}
function bindFile(identity, stat) {
  need(stat.isFile() && stat.nlink === 1n && fields.every(key => String(stat[key]) === identity[key]),
    'The held Resolve media does not match its current file identity.');
}
async function held(binding, signal, action) {
  await assertOrdinaryPath(binding.file);
  const handle = await fs.open(binding.file, 'r');
  try {
    bindFile(binding.identity, await handle.stat({ bigint: true }));
    const bytes = Buffer.alloc(65536);
    const digest = async (start, size) => {
      const result = hash();
      for (let offset = 0; offset < size;) {
        clean(signal);
        const { bytesRead } = await handle.read(bytes, 0, Math.min(bytes.length, size - offset), start + offset);
        need(bytesRead > 0, 'A verified Resolve extent was truncated.');
        result.update(bytes.subarray(0, bytesRead));
        offset += bytesRead;
      }
      return result.digest('hex');
    };
    const value = await action(digest);
    bindFile(binding.identity, await handle.stat({ bigint: true }));
    await assertOrdinaryPath(binding.file);
    assertIdentityMatches(binding.identity, await readSourceIdentity(binding.file, { signal }),
      { digest: true, stage: 'resolve-remux-evidence', message: 'Resolve media changed during complete inspection.' });
    return value;
  } finally {
    await handle.close();
  }
}

async function comparePlayback(source, output, observation, assessment, budget, signal) {
  const options = { target: 'mp4', selectedIndexes: [0, 1], timeoutMs: budget.timeoutMs, maxRecords: budget.maxRecords, signal };
  const original = await observeNativeInventory({ ...source, ...options, family: 'isobmff', resolveTimecodeObservation: observation });
  const copied = await observeNativeInventory({ ...output, ...options, family: 'isobmff' });
  const omitted = assessment.expectedOutput.relationships.removedTimecode;
  const references = original.fields.find(row => row.id === 'isobmff:tref');
  need(references?.instances === 1 && isDeepStrictEqual(references.values, [
    { index: omitted.videoIndex, value: [{ kind: 'tmcd', members: [omitted.streamIndex] }] },
  ]), 'The observed native reference differs from the single approved Resolve link.');
  const selected = { ...original, fields: original.fields.map(row => row === references ? { ...row, values: [] } : row) };
  compareNativeInventories(selected, copied, assessment.expectedOutput.streams);
  const sourcePlayback = await observeRemuxSourcePlayback({ ...source, ...options, resolveTimecodeObservation: observation });
  const savedPlayback = await observeRemuxSourcePlayback({ ...output, ...options });
  need(isDeepStrictEqual(sourcePlayback.tracks.filter(row => row.selected !== false), savedPlayback.tracks),
    'The retained native Resolve playback controls or track edits changed.');
  return { complete: true, inventory: 'common-remux-with-one-approved-native-link-omitted',
    tracks: savedPlayback.tracks };
}

function packetSideData(row, index, ordinal, tracks, audioSamples) {
  const observed = row.side_data_list ?? [];
  const track = tracks[index];
  const lead = index === 1 && ordinal === 0 ? Number(track.interval.mediaStart) : 0;
  const end = index === 1 && ordinal === track.rows.length - 1
    ? Number(track.interval.mediaDuration - track.interval.mediaStart) - audioSamples : 0;
  need(Number.isSafeInteger(lead) && lead >= 0 && lead <= 1024 && Number.isSafeInteger(end) && end >= 0 && end < 1024,
    'Resolve AAC sample trimming exceeds the measured whole-packet presentation envelope.');
  const expected = lead || end ? [{ side_data_type: 'Skip Samples', skip_samples: lead,
    discard_padding: end, skip_reason: 0, discard_reason: 0 }] : [];
  need(isDeepStrictEqual(observed, expected), 'An unproved Resolve packet side-data record or AAC trim was observed.');
  return expected;
}

function seekTime(tick, scale) {
  const micros = (BigInt(tick) * 1000000n) / BigInt(scale);
  need((micros * BigInt(scale) + 500000n) / 1000000n === BigInt(tick), 'The seek argument lost a native video tick.');
  return String(micros / 1000000n) + '.' + String(micros % 1000000n).padStart(6, '0');
}

function seekTicks(track, step) {
  const last = (track.rows.length - 1) * step;
  const candidates = track.indexRows.map(ordinal => Number(track.rows[ordinal - 1].pts)).sort((a, b) => a - b);
  const chosen = [candidates[0], candidates[Math.floor(candidates.length / 2)], candidates.at(-1)];
  return [...new Set([0, ...chosen.flatMap(tick => [tick - 1, tick, tick + 1]), last])]
    .filter(tick => tick >= 0 && tick <= last).sort((a, b) => a - b);
}

async function collectResolveRemuxEvidence(options, { createRemuxJsonSink, createLineSink }) {
  const { assessment, runtimeIdentity, outputId, sourceProbe, outputProbe, sourcePath, outputPath, stageDirectory,
    ffmpeg, ffprobe, run, signal, budget, verificationMethod, onProgress } = options;
  const observed = getRemuxResolveTimecode(assessment);
  need(observed && verificationMethod === RESOLVE_TIMECODE_METHOD && options.sourceEnvelope === RESOLVE_TIMECODE_ENVELOPE
    && runtimeIdentity === REGULAR_WINDOWS_PAIR && (options.maxConcurrentChildren ?? 1) === 1 && typeof run === 'function'
    && sourcePath === observed.identity.canonicalPath && sourcePath !== outputPath,
  'Resolve copy requires its measured runtime, exact approved source and queue-owned serial tools.');
  await assertOrdinaryPath(stageDirectory, 'directory');
  const directory = await fs.mkdtemp(path.join(stageDirectory, 'remux-resolve-evidence-'));
  const owner = await fs.lstat(directory, { bigint: true });
  const verificationClaim = remuxVerificationDescription(verificationMethod, 'isobmff');
  const receipt = { version: 1, verificationMethod, verificationClaim, scope: 'complete-windows-resolve-copy',
    status: 'collecting', runtimeIdentity, outputId: outputId.toLowerCase(), sourcePath, outputPath, directory, invocations: [] };
  async function save(name, value) {
    await assertOrdinaryPath(directory, 'directory');
    const current = await fs.lstat(directory, { bigint: true });
    need(['dev', 'ino', 'birthtimeNs'].every(key => current[key] === owner[key]), 'The Resolve evidence directory changed.');
    await fs.writeFile(path.join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  }
  async function invoke(label, executable, args, limit, sink) {
    clean(signal);
    const child = { label, argv: args, startedAt: new Date().toISOString() };
    receipt.invocations.push(child);
    try {
      const result = await run(executable, args, { signal, timeoutMs: budget.timeoutMs, stdoutLimit: limit,
        stderrLimit: 65536, onStdoutChunk: sink });
      need(result.exitCode === 0 && result.stderr === '' && result.stderrCapture?.truncated === false
        && result.stdoutCapture?.streamed === true && result.stdoutCapture?.truncated === false,
      'A Resolve verification child did not return complete clean evidence.');
      child.stdoutBytes = result.stdoutCapture.totalBytes;
      child.status = 'completed';
    } catch (error) {
      child.status = 'failed';
      throw error;
    } finally {
      child.finishedAt = new Date().toISOString();
    }
  }

  try {
    receipt.sourceProbeFingerprint = remuxProbeFingerprint(sourceProbe);
    receipt.outputProbeFingerprint = remuxProbeFingerprint(outputProbe);
    need(receipt.sourceProbeFingerprint === assessment.sourceEvidenceFingerprint, 'Resolve evidence requires the original unmodified inspected probe.');
    const source = { file: sourcePath, identity: await readSourceIdentity(sourcePath, { signal }), probe: sourceProbe };
    const output = { file: outputPath, identity: await readSourceIdentity(outputPath, { signal }), probe: outputProbe };
    assertIdentityMatches(observed.identity, source.identity, { digest: true, stage: 'resolve-remux-source', message: 'Approved Resolve source changed.' });
    need(source.identity.dev !== output.identity.dev || source.identity.ino !== output.identity.ino, 'Resolve output aliases its source.');
    need(Number(source.identity.size) <= budget.maxSourceBytes && Number(output.identity.size) <= budget.maxOutputBytes,
      'Resolve source or temporary output exceeds its measured resource budget.');
    receipt.sourceBefore = source.identity;
    receipt.outputBefore = output.identity;
    const native = await observeResolveRemuxSamplePair({ source, output, sourceWitness: observed.witness, signal });
    receipt.movie = Object.fromEntries(Object.entries(native.durationSummary).map(([key, value]) => [key, String(value)]));
    const { step, scale } = native.videoClock;
    receipt.videoClock = native.videoClock;
    need([sourceProbe, outputProbe].every(probe => probe.format.start_time === '0.000000'), 'Resolve accurate seeks need the measured zero container start.');
    receipt.nativePlayback = await comparePlayback(source, output, observed, assessment, budget, signal);
    onProgress?.({ stage: 'verification-content', completed: 1, total: 6 });

    async function packets(side, binding, tracks) {
      const ordinals = tracks.map(() => 0), digests = tracks.map(hash);
      const hashRows = await held(binding, signal, async digest => {
        const parser = createRemuxJsonSink('packets', { maxRecords: budget.maxRecords, maxRecordBytes: 4096,
          async onRecord(row) {
            const index = row.stream_index;
            need(Number.isSafeInteger(index) && index >= 0 && index < tracks.length, 'Resolve probe emitted an unrelated packet.');
            const ordinal = ordinals[index]++, packet = tracks[index].rows[ordinal];
            need(packet && row.codec_type === ['video', 'audio', 'data'][index] && String(packet.offset) === String(row.pos) && String(packet.size) === String(row.size)
              && String(packet.pts) === String(row.pts) && String(packet.dts) === String(row.dts)
              && String(packet.duration) === String(row.duration) && typeof row.flags === 'string' && /^[K_][D_]_$/.test(row.flags)
              && row.flags.startsWith('K') === packet.key, 'Resolve packet position, size, clock or access point disagrees with the native table.');
            const physical = await digest(packet.offset, packet.size);
            need(row.data_hash === 'SHA256:' + physical, 'Resolve packet hash disagrees with its physical bytes.');
            const sideData = packetSideData(row, index, ordinal, tracks, Number(sourceProbe.streams[1].duration_ts));
            digests[index].update(JSON.stringify([row.pts, row.dts, row.duration, row.size, row.flags, physical, sideData]) + '\n');
          } });
        await invoke(side + '-packets', ffprobe, ['-v', 'error', '-err_detect', 'explode', '-protocol_whitelist', 'file',
          '-format_whitelist', 'mov', '-show_packets', '-show_data_hash', 'sha256', '-of', 'json', '-i', binding.file],
        budget.maxTextBytes, chunk => parser.push(chunk));
        await parser.finish();
        need(ordinals.every((count, index) => count === tracks[index].rows.length), 'Resolve packet proof did not cover every native sample.');
        const sha256 = side === 'output' ? await digest(0, Number(binding.identity.size)) : null;
        return { sha256, tracks: ordinals.map((count, index) => ({ count, sha256: digests[index].digest('hex') })) };
      });
      return hashRows;
    }
    const inputPackets = await packets('source', source, native.source);
    const outputPackets = await packets('output', output, native.output);
    need(isDeepStrictEqual(inputPackets.tracks.slice(0, 2), outputPackets.tracks), 'The ordered coded packet bytes, flags, clocks or side data changed.');
    receipt.packets = { source: inputPackets.tracks, output: outputPackets.tracks };
    onProgress?.({ stage: 'verification-content', completed: 2, total: 6 });

    const videoRows = native.source[0].rows.length;
    const samples = Number(sourceProbe.streams[1].duration_ts);
    const pcmBytes = samples * 8;
    need(Number.isSafeInteger(pcmBytes) && pcmBytes > 0 && pcmBytes <= budget.maxPcmBytes,
      'The exact PCM envelope exceeds its budget.');
    const prefix = ['-hide_banner', '-nostdin', '-v', 'warning', '-xerror', '-copyts', '-noautorotate',
      '-protocol_whitelist', 'file,pipe', '-format_whitelist', 'mov'];
    async function video(label, file, tick) {
      const result = [], args = [...prefix, '-threads', '4'];
      let timeline = false, sha256 = false;
      const parser = createLineSink(line => {
        if (!line) return;
        if (line === `#tb 0: 1/${scale}`) { timeline = true; return; }
        if (line === '#hash: SHA256') { sha256 = true; return; }
        if (line.startsWith('#')) return;
        const [stream, dts, pts, duration, size, digest, ...rest] = line.split(',').map(value => value.trim());
        need(timeline && sha256 && stream === '0' && pts === dts && /^\d{1,12}$/.test(pts)
          && duration === String(step) && size === '3110400' && SHA.test(digest) && !rest.length
          && result.length < (tick === undefined ? videoRows : 1), 'Decoded Resolve frame evidence is incomplete or changed.');
        result.push({ pts: Number(pts), sha256: digest });
      });
      if (tick !== undefined) args.push('-seek_timestamp', '0', '-ss', seekTime(tick, scale), '-accurate_seek');
      args.push('-i', file, '-map', '0:v:0', '-an', '-sn', '-dn', '-map_metadata', '-1', '-c:v', 'rawvideo',
        '-threads:v', '1', '-pix_fmt:v', '+yuv420p', '-fps_mode:v', 'passthrough', '-enc_time_base:v', 'demux');
      if (tick !== undefined) args.push('-frames:v', '1');
      args.push('-avoid_negative_ts', 'disabled', '-hash', 'sha256', '-f', 'framehash', '-format_version', '1', 'pipe:1');
      await invoke(label, ffmpeg, args, Math.min(budget.maxTextBytes, (tick === undefined ? videoRows : 1) * 160 + 65536),
        chunk => parser.push(chunk));
      await parser.finish();
      need(result.length === (tick === undefined ? videoRows : 1), 'Decoded Resolve frame count differs from the complete expected count.');
      return result;
    }
    const linear = await video('source-linear', sourcePath);
    need(linear.every((row, index) => row.pts === index * step), 'The independent source frames do not cover the exact linear clock.');
    need(isDeepStrictEqual(linear, await video('output-linear', outputPath)), 'Decoded Resolve content or presentation time changed.');
    receipt.linearSha256 = hash().update(JSON.stringify(linear)).digest('hex');
    onProgress?.({ stage: 'verification-content', completed: 3, total: 6 });
    receipt.seeks = [];
    for (const tick of seekTicks(native.source[0], step)) {
      const [frame] = await video('output-seek-' + tick, outputPath, tick);
      need(isDeepStrictEqual(frame, linear[Math.ceil(tick / step)]), 'Resolve seek presented the wrong frame or timestamp.');
      receipt.seeks.push({ tick, ...frame });
    }
    onProgress?.({ stage: 'verification-content', completed: 4, total: 6 });

    async function audio(side, file) {
      const digest = hash();
      let bytes = 0;
      await invoke(side + '-pcm', ffmpeg, [...prefix, '-i', file, '-map', '0:a:0', '-vn', '-sn', '-dn',
        '-map_metadata', '-1', '-c:a', 'pcm_s32le', '-f', 's32le', 'pipe:1'], pcmBytes,
      chunk => { bytes += chunk.length; digest.update(chunk); });
      need(bytes === pcmBytes, 'The independently decoded Resolve PCM span changed.');
      return digest.digest('hex');
    }
    const pcmSha256 = await audio('source', sourcePath);
    need(pcmSha256 === await audio('output', outputPath), 'Complete decoded Resolve PCM changed.');
    onProgress?.({ stage: 'verification-content', completed: 5, total: 6 });

    receipt.sourceAfter = await readSourceIdentity(sourcePath, { signal });
    receipt.outputAfter = await readSourceIdentity(outputPath, { signal });
    assertIdentityMatches(source.identity, receipt.sourceAfter, { digest: true, stage: 'resolve-remux-source', message: 'Resolve input changed.' });
    assertIdentityMatches(output.identity, receipt.outputAfter, { digest: true, stage: 'resolve-remux-stage', message: 'Resolve output changed.' });
    const sealed = await held(output, signal, digest => digest(0, Number(output.identity.size)));
    need(sealed === outputPackets.sha256, 'The Resolve output changed after its packet verification.');
    receipt.essenceEvidence = { version: 1, complete: true, runtimeIdentity, outputId: receipt.outputId,
      sourceFingerprint: assessment.sourceFingerprint, sourceEvidenceFingerprint: receipt.sourceProbeFingerprint,
      outputEvidenceFingerprint: receipt.outputProbeFingerprint, outputFileSha256: sealed, verificationMethod, verificationClaim,
      streams: [], resolveCopy: { videoFrames: videoRows, audioPackets: outputPackets.tracks[1].count, samples,
        videoSha256: receipt.linearSha256, pcmSha256, indexedPoints: native.source[0].indexRows.length, seekChecks: receipt.seeks.length } };
    clean(signal);
    onProgress?.({ stage: 'verification-content', completed: 6, total: 6 });
    receipt.status = 'completed';
    await save('receipt.json', receipt);
    clean(signal);
  } catch (error) {
    receipt.status = signal?.aborted ? 'cancelled' : 'failed';
    receipt.essenceEvidence = null;
    receipt.failure = { code: error.code || 'REMUX_RESOLVE_COPY_UNVERIFIED',
      message: error instanceof ToolError ? error.message : 'Complete Resolve evidence could not be verified. The temporary copy was retained.' };
    try { await save('failure.json', receipt); } catch { receipt.persistenceFailed = true; }
  }
  return receipt;
}

module.exports = { collectResolveRemuxEvidence };
