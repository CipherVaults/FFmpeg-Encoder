'use strict';

const { ToolError } = require('./process-runner.cjs');

const VIDEO_SCALE = 500_000_000;
const VIDEO_DURATION = 8_333_333;
const MOVIE_SCALE = 1_500_000_000;
const AUDIO_RATE = 48_000;
const AAC_UNIT = 1_024;
const AAC_PRIMING = 2_112;
const MAX_RECORDS = 208_000;
// Protect the maximum one-lane native indexing and storage work independently.
const MAX_SOURCE_BYTES = 4 * 1024 ** 3;
const MAX_MOOV_BYTES = 32 * 1024 ** 2;
const MAX_DURATION_MS = 1_800_000;
const METHOD = 'obs-mp4-exact-presentation-v1';

function requireSource(test, message) {
  if (!test) throw new ToolError('REMUX_OBS_MP4_UNQUALIFIED', message);
}

function safeTrackLength(rows) {
  return Array.isArray(rows) && rows.length > 3 && rows.length <= MAX_RECORDS;
}

// This receives the two ordered native Block timelines only after the
// held-file reader has checked the complete track layout and codec delay.
function compileClock({ videoMs, audioMs, segmentMs }) {
  requireSource(safeTrackLength(videoMs) && safeTrackLength(audioMs) && videoMs.length + audioMs.length <= MAX_RECORDS
    && Number.isSafeInteger(segmentMs) && segmentMs > 0 && segmentMs <= MAX_DURATION_MS,
  'This OBS recording exceeds the finite native clock envelope.');
  requireSource(videoMs[0] === 0 && videoMs.every(ms => Number.isSafeInteger(ms) && ms >= 0 && ms < segmentMs)
    && new Set(videoMs).size === videoMs.length,
  'Every native picture must have a distinct nonnegative presentation position beginning at zero.');
  // At 48 kHz the nearest integer millisecond is unique for every 1,024-sample
  // unit. The equality checks native ticks, with no acceptance tolerance.
  requireSource(audioMs.every((ms, i) => ms === Math.floor((i * AAC_UNIT + 24) / 48)),
    'The native AAC block positions do not represent the measured exact 48 kHz sample clock.');

  const videoPts = videoMs.map(ms => ms * (VIDEO_SCALE / 1_000));
  let lead = VIDEO_DURATION;
  let lastVideoPts = 0;
  for (const [i, pts] of videoPts.entries()) {
    lead = Math.max(lead, i * VIDEO_DURATION - pts);
    lastVideoPts = Math.max(lastVideoPts, pts);
  }
  lead += VIDEO_DURATION;
  requireSource(videoPts.every((pts, i) => {
    const offset = pts - (i * VIDEO_DURATION - lead);
    return offset >= VIDEO_DURATION && offset <= 0x7fff_ffff;
  }), 'The native display positions cannot be expressed alongside the ordered MP4 decode clock.');

  const videoEnd = (lastVideoPts + VIDEO_DURATION) * (MOVIE_SCALE / VIDEO_SCALE);
  const presentedAudioSamples = audioMs.length * AAC_UNIT - AAC_PRIMING;
  const audioEnd = presentedAudioSamples * (MOVIE_SCALE / AUDIO_RATE);
  const movieEnd = segmentMs * (MOVIE_SCALE / 1_000);
  const terminalEmpty = movieEnd - videoEnd;
  const oneFrame = MOVIE_SCALE / 60;
  // Some OBS captures declare the whole coded AAC duration in integer
  // milliseconds. The final empty video edit preserves that declaration;
  // the independent AAC edit still skips precisely the existing priming.
  const untrimmedAacEndMs = Math.floor(audioMs.length * AAC_UNIT * 1_000 / AUDIO_RATE);
  const exactAacDeclaredTail = segmentMs === untrimmedAacEndMs && terminalEmpty < 2 * oneFrame;
  requireSource(videoEnd >= audioEnd && terminalEmpty >= 0 && (terminalEmpty < oneFrame || exactAacDeclaredTail),
    'The declared segment duration cannot be expressed by this qualified video-led terminal edit.');

  return Object.freeze({ videoPts: Object.freeze(videoPts), videoPackets: videoPts.length, audioPackets: audioMs.length,
    lead, videoEnd, audioEnd, movieEnd, terminalEmpty, presentedAudioSamples,
    videoFilter: 'setts=time_base=1/500000000:prescale=1:pts=PTS:dts=N*8333333-' + lead + ':duration=8333333',
    audioFilter: 'setts=time_base=1/48000:prescale=1:ts=N*1024-2112:duration=1024' });
}

module.exports = { METHOD, VIDEO_SCALE, VIDEO_DURATION, MOVIE_SCALE, AUDIO_RATE, AAC_UNIT, AAC_PRIMING, MAX_SOURCE_BYTES, MAX_DURATION_MS, MAX_MOOV_BYTES, MAX_RECORDS, compileClock };
