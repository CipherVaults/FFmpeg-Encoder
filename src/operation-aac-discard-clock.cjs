'use strict';

const { ToolError } = require('./process-runner.cjs');
const { readNativeMetadata } = require('./remux-native-reader.cjs');

const TRANSFORM_AAC_CLOCK = 'matroska-edit-explicit-aac-discard-v1';
const WINDOWS_AAC_FAMILY = 'windows-pcm-aac-range-v1';
const EXPLICIT_AAC_DISCARD_CLOCK = 'matroska-explicit-aac-discard-v1';
const WINDOWS_NVENC_AAC_FAMILY = 'windows-nvenc-aac-range-v1';
const WINDOWS_NVENC_AAC_CLOCK = 'matroska-nvenc-explicit-aac-discard-v1';
const WINDOWS_NVENC_LONG_AAC_FAMILY = 'windows-nvenc-long-aac-range-v1';
const WINDOWS_NVENC_LONG_AAC_CLOCK = 'matroska-nvenc-long-explicit-aac-discard-v1';
const WINDOWS_NVENC_AAC_SETTINGS = Object.freeze({ profileId: 'h265-nvidia', preset: 'p5', quality: 25 });
const EXPLICIT_AAC_DISCARD_ALIGNMENT = 'decoded-after-signalled-skip-and-terminal-discard';
const AAC_UNIT = 1024n;

function isWindowsAacTuple(rate, channels, layout) {
  return (Number(rate) === 44100 && channels === 2 && layout === 'stereo')
    || (Number(rate) === 48000 && channels === 1 && layout === 'mono');
}
function nvencAacClockForFamily(id) {
  if (id === WINDOWS_NVENC_AAC_FAMILY) return WINDOWS_NVENC_AAC_CLOCK;
  if (id === WINDOWS_NVENC_LONG_AAC_FAMILY) return WINDOWS_NVENC_LONG_AAC_CLOCK;
  return null;
}
function isWindowsNvencAacClock(representation) {
  return representation === WINDOWS_NVENC_AAC_CLOCK || representation === WINDOWS_NVENC_LONG_AAC_CLOCK;
}
function isExplicitAacDiscardClock(representation) {
  return representation === TRANSFORM_AAC_CLOCK || representation === EXPLICIT_AAC_DISCARD_CLOCK || isWindowsNvencAacClock(representation);
}
function isWindowsNvencAacSource(stream) {
  return stream?.codec_name === 'aac' && stream.profile === 'LC' && stream.sample_fmt === 'fltp'
    && stream.sample_rate === '48000' && stream.channels === 2 && stream.channel_layout === 'stereo'
    && stream.time_base === '1/48000';
}
function requireClock(valid, reason) {
  if (!valid) throw new ToolError('OPERATION_EVIDENCE_AAC_DISCARD', reason);
}
function nearest(numerator, denominator) {
  const value = numerator < 0n ? -numerator : numerator;
  const magnitude = (2n * value + denominator) / (2n * denominator);
  return numerator < 0n ? -magnitude : magnitude;
}

async function observeExplicitAacClock({ file, identity, sampleRate, phaseSamples, selectedSamples, decodedFrames, packets,
  budget, signal, clockRepresentation = EXPLICIT_AAC_DISCARD_CLOCK }) {
  const rate = BigInt(sampleRate), phase = BigInt(phaseSamples), selected = BigInt(selectedSamples);
  const strictTail = isWindowsNvencAacClock(clockRepresentation) || clockRepresentation === TRANSFORM_AAC_CLOCK;
  const maximumSeconds = clockRepresentation === WINDOWS_NVENC_LONG_AAC_CLOCK || clockRepresentation === TRANSFORM_AAC_CLOCK ? 30n : 3n;
  requireClock(isExplicitAacDiscardClock(clockRepresentation) && (rate === 48000n || !strictTail && rate === 44100n)
    && (phase === 0n || phase === 1n) && selected > 0n && selected <= rate * maximumSeconds,
  'The explicit AAC clock needs its measured sample rate and selected interval.');
  const blocks = (selected + AAC_UNIT - 1n) / AAC_UNIT, tail = blocks * AAC_UNIT - selected;
  const codecDelayNs = nearest(AAC_UNIT * 1000000000n, rate);
  const discardPaddingNs = nearest(tail * 1000000000n, rate);
  const codecDelayTicks = nearest(codecDelayNs, 1000000n);
  requireClock(packets.length === Number(blocks + 1n) && decodedFrames.length === Number(blocks),
    'The complete coded and decoded AAC counts do not match the selected samples.');
  const normalDuration = AAC_UNIT * 1000n / rate;
  for (const [index, packet] of packets.entries()) {
    const head = index === 0, terminal = index === Number(blocks);
    const first = phase + (BigInt(index) - 1n) * AAC_UNIT;
    const duration = terminal && tail > 0n ? nearest((AAC_UNIT - tail) * 1000n, rate) : normalDuration;
    requireClock(packet.pts === nearest(first * 1000n, rate) && packet.duration === duration
      && packet.skip === (head ? AAC_UNIT : 0n) && packet.discard === (terminal ? tail : 0n)
      && packet.signalled === (head || terminal && tail > 0n),
    'AAC packets did not carry the exact sampled clock, priming and terminal discard.');
    if (!head) {
      const frame = decodedFrames[index - 1];
      requireClock(frame.pts === packet.pts && frame.samples === AAC_UNIT - (terminal ? tail : 0n),
        'A decoded AAC frame left the verified post-priming, post-discard sample grid.');
    }
  }
  return readNativeMetadata({ file, identity, signal, family: 'matroska', maxRecords: budget.maxRecords,
    timeoutMs: budget.timeoutMs, seekRecords: true, async withMetadata(meta) {
      const bytes = async (nodes, name, maximum = 8) => {
        const matches = nodes.filter(node => node.name === name);
        requireClock(matches.length === 1, 'A unique native Matroska ' + name + ' is required.');
        const { body, end } = matches[0];
        requireClock(end > body && end - body <= maximum, 'A native Matroska clock field exceeds its bound.');
        return meta.read(body, end - body);
      };
      const uint = buffer => BigInt('0x' + buffer.toString('hex'));
      const track = meta.nodes.filter(node => node.name === 'TrackEntry');
      requireClock(track.length === 2 && uint(await bytes(track[0].children, 'TrackType')) === 1n
        && uint(await bytes(track[1].children, 'TrackType')) === 2n
        && (await bytes(track[1].children, 'CodecID', 16)).toString('ascii') === 'A_AAC',
      'The staged Matroska must contain the expected video and native AAC tracks.');
      const audioTrack = String(uint(await bytes(track[1].children, 'TrackNumber')));
      requireClock(uint(await bytes(meta.nodes, 'TimestampScale')) === 1000000n
        && uint(await bytes(track[1].children, 'CodecDelay')) === codecDelayNs,
      'The Matroska output clock or native AAC priming differs.');
      const physical = meta.ebmlWalk.packets.filter(packet => packet.trackId === audioTrack);
      const padding = meta.ebmlWalk.paddings;
      requireClock(discardPaddingNs === 0n ? padding.length === 0 : padding.length === 1
        && padding[0].trackId === audioTrack && BigInt(padding[0].nanoseconds) === discardPaddingNs,
      'Native AAC discard is absent, interior, foreign or different from the exact sample count.');
      requireClock(physical.length === packets.length && physical.every((block, index) =>
        !block.lacing && BigInt(block.pts) === packets[index].pts + codecDelayTicks),
      'The physical Matroska AAC block clock differs from the complete observed packet clock.');
      if (strictTail && tail > 0n) {
        requireClock(physical.at(-1).duration === String(packets.at(-1).duration),
          'The terminal native block must declare its independently observed duration.');
      }
      const stored = await bytes(meta.nodes, 'Duration');
      requireClock(stored.length === 4 || stored.length === 8, 'Native Matroska duration has an unsupported representation.');
      const durationTicks = stored.length === 4 ? stored.readFloatBE() : stored.readDoubleBE();
      requireClock(Number.isSafeInteger(durationTicks) && durationTicks > 0, 'Native Matroska duration must retain exact 1 ms ticks.');
      return Object.freeze({ durationTicks, discardPaddingNs: Number(discardPaddingNs) });
    } });
}

async function observeFullCopyAacClock({ file, identity, audio, budget, signal }) {
  const rate = 48000n, tickNs = 1000000n, unitNs = nearest(AAC_UNIT * 1000000000n, rate);
  const count = BigInt(audio.packetIdentity.packets), discard = BigInt(audio.discardPaddingSamples);
  requireClock(count >= 2n && discard >= 0n && discard < AAC_UNIT && audio.encoderDelaySamples === Number(AAC_UNIT)
    && audio.firstOutputPtsUs === 0 && BigInt(audio.outputSampleCount) === (count - 1n) * AAC_UNIT - discard,
  'Copied AAC must reconcile the complete coded units, priming, decoded samples and terminal discard.');
  const discardNs = nearest(discard * 1000000000n, rate);
  return readNativeMetadata({ file, identity, signal, family: 'matroska', maxRecords: budget.maxRecords,
    timeoutMs: budget.timeoutMs, seekRecords: true, async withMetadata(meta) {
      async function field(nodes, name, limit = 8) {
        const matches = nodes.filter(node => node.name === name);
        requireClock(matches.length === 1 && matches[0].end > matches[0].body && matches[0].end - matches[0].body <= limit,
          'Copied AAC needs a unique bounded native ' + name + '.');
        return meta.read(matches[0].body, matches[0].end - matches[0].body);
      }
      const unsigned = async (nodes, name) => BigInt('0x' + (await field(nodes, name)).toString('hex'));
      const tracks = meta.nodes.filter(node => node.name === 'TrackEntry');
      requireClock(tracks.length === 2 && await unsigned(tracks[0].children, 'TrackType') === 1n
        && await unsigned(tracks[1].children, 'TrackType') === 2n
        && (await field(tracks[1].children, 'CodecID', 16)).toString('ascii') === 'A_AAC',
      'The native Full-copy output must have the mapped video and AAC tracks.');
      const track = tracks[1].children, trackId = String(await unsigned(track, 'TrackNumber'));
      const videoTrackId = String(await unsigned(tracks[0].children, 'TrackNumber'));
      requireClock(trackId !== '0' && videoTrackId !== '0' && videoTrackId !== trackId
        && !tracks.some(entry => entry.children.some(node => ['TrackTimestampScale', 'TrackOffset'].includes(node.name)))
        && meta.ebmlWalk.packets.every(packet => packet.trackId === trackId || packet.trackId === videoTrackId),
      'Native copied AAC and video must use distinct tracks on the shared clock.');
      requireClock(await unsigned(meta.nodes, 'TimestampScale') === tickNs
        && await unsigned(track, 'CodecDelay') === unitNs && await unsigned(track, 'DefaultDuration') === unitNs,
      'Native AAC track delay and default duration must match one 48 kHz coded unit.');
      const packets = meta.ebmlWalk.packets.filter(packet => packet.trackId === trackId);
      requireClock(BigInt(packets.length) === count, 'Native AAC blocks must cover every compared copied packet.');
      const defaultTicks = nearest(unitNs, tickNs);
      for (const [ordinal, packet] of packets.entries()) {
        // The mux rounds the coded PTS and the positive codec-delay offset independently.
        const codedTicks = nearest((BigInt(ordinal) - 1n) * AAC_UNIT * 1000n, rate);
        requireClock(!packet.lacing && !packet.discardable && packet.key
          && BigInt(packet.pts) === codedTicks + defaultTicks && (ordinal + 1 === packets.length || packet.duration === null),
        'Native AAC blocks must use the measured unlaced coded clock with only a possible terminal explicit duration.');
      }
      const padding = meta.ebmlWalk.paddings;
      requireClock(discard === 0n ? padding.length === 0 : padding.length === 1 && padding[0].trackId === trackId
        && BigInt(padding[0].nanoseconds) === discardNs,
      'Native padding must name the terminal copied AAC samples.');
      const terminal = packets.at(-1), codedDefaultDuration = terminal.duration === null;
      const terminalTicks = codedDefaultDuration ? defaultTicks : BigInt(terminal.duration);
      if (!codedDefaultDuration) requireClock(terminalTicks > 0n && terminalTicks === nearest((AAC_UNIT - discard) * 1000n, rate),
        'A shortened native terminal block must encode the exact effective sample count.');
      const stored = await field(meta.nodes, 'Duration');
      requireClock(stored.length === 4 || stored.length === 8, 'Native Matroska duration must be a bounded floating-point field.');
      const durationTicks = stored.length === 4 ? stored.readFloatBE() : stored.readDoubleBE();
      requireClock(Number.isSafeInteger(durationTicks) && durationTicks > 0 && BigInt(durationTicks) === BigInt(terminal.pts) + terminalTicks,
        'Native Matroska duration must agree with the physically stored terminal AAC block.');
      return Object.freeze({ durationTicks, codedDefaultDuration });
    } });
}

module.exports = { TRANSFORM_AAC_CLOCK, WINDOWS_AAC_FAMILY, EXPLICIT_AAC_DISCARD_CLOCK, EXPLICIT_AAC_DISCARD_ALIGNMENT,
  WINDOWS_NVENC_AAC_FAMILY, WINDOWS_NVENC_AAC_CLOCK, WINDOWS_NVENC_AAC_SETTINGS,
  WINDOWS_NVENC_LONG_AAC_FAMILY, WINDOWS_NVENC_LONG_AAC_CLOCK, nvencAacClockForFamily, isWindowsNvencAacClock,
  isExplicitAacDiscardClock, isWindowsAacTuple, isWindowsNvencAacSource, observeExplicitAacClock, observeFullCopyAacClock };
