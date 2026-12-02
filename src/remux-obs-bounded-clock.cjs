'use strict';

const FRAME = 8_333_333n;
const MP4_MAX_OFFSET = 0x7fff_ffffn;
const TICKS_PER_MS = 500_000n;
const MOVIE_TICKS_PER_MS = 1_500_000n;
const MOVIE_TICKS_PER_AUDIO_SAMPLE = 31_250n;
const AUDIO_UNIT = 1024n;
const AUDIO_PRIMING = 2112n;
const HISTORY = Number((MP4_MAX_OFFSET - FRAME) / FRAME);
const maximum = (a, b) => a > b ? a : b;
const minimum = (a, b) => a < b ? a : b;

function need(ok, message) {
  if (!ok) throw new Error(message);
}

// A fixed window is sufficient for this particular MP4 decode schedule.
// The bound does not assume an observed number of B-frames.
function buildClockObserver(segmentMs) {
  need(typeof segmentMs === 'bigint' && segmentMs > 0n, 'A positive exact Matroska duration is required.');
  const prior = new Array(HISTORY + 1);
  const recent = new Set();
  let slot = 0, minDelta = 0n, maxDelta = 0n, latestVideoPts = 0n, maximumHistory = 0;
  let videoCount = 0n, audioCount = 0n;

  function addVideo(ms) {
    need(typeof ms === 'bigint' && ms >= 0n && ms < segmentMs
      && (videoCount > 0n || ms === 0n), 'Invalid native picture presentation point.');
    const pts = ms * TICKS_PER_MS;
    const delta = pts - videoCount * FRAME;
    minDelta = minimum(minDelta, delta);
    maxDelta = maximum(maxDelta, delta);
    const lead = maximum(FRAME, -minDelta) + FRAME;
    // minDelta cannot increase and maxDelta cannot decrease. A failing
    // composition displacement cannot be rescued by a later sample.
    need(maxDelta + lead <= MP4_MAX_OFFSET, 'The native display positions exceed the qualified MP4 composition window.');
    need(!recent.has(pts), 'Duplicate native picture presentation point.');
    recent.add(pts);
    // If j-i is greater than HISTORY, equality of PTS at i and j would
    // require a delta spread of (j-i)*FRAME > MP4_MAX_OFFSET - FRAME.
    if (prior[slot] !== undefined) recent.delete(prior[slot]);
    prior[slot] = pts;
    slot = (slot + 1) % prior.length;
    maximumHistory = Math.max(maximumHistory, recent.size);
    latestVideoPts = maximum(latestVideoPts, pts);
    videoCount++;
  }

  function addAudio(ms) {
    need(typeof ms === 'bigint' && ms === ((audioCount * AUDIO_UNIT + 24n) / 48n),
      'The native AAC block point differs from the exact 48 kHz clock.');
    audioCount++;
  }

  function finish() {
    need(videoCount > 3n && audioCount > 3n, 'The complete two-track sample timeline is missing.');
    const lead = maximum(FRAME, -minDelta) + FRAME;
    const videoEnd = (latestVideoPts + FRAME) * 3n;
    const presentedAudioSamples = audioCount * AUDIO_UNIT - AUDIO_PRIMING;
    const audioEnd = presentedAudioSamples * MOVIE_TICKS_PER_AUDIO_SAMPLE;
    const movieEnd = segmentMs * MOVIE_TICKS_PER_MS;
    const tail = movieEnd - videoEnd;
    const oneFrame = 25_000_000n;
    const untrimmedAacEndMs = audioCount * AUDIO_UNIT * 1_000n / 48_000n;
    const exactAacDeclaredTail = segmentMs === untrimmedAacEndMs && tail < 2n * oneFrame;
    need(videoEnd >= audioEnd && tail >= 0n && (tail < oneFrame || exactAacDeclaredTail),
      'The declared source end exceeds the exact video-led edit.');
    return Object.freeze({ lead, videoCount, audioCount, videoEnd, audioEnd, movieEnd, tail, presentedAudioSamples, maximumHistory });
  }

  return { addVideo, addAudio, finish };
}

module.exports = { buildClockObserver, FRAME, HISTORY };
