'use strict';

// Bounded readers shared by native container checks, transport streams and
// the file collector. No planner, receipts, runtime or output ownership here.
// The collector and validation policy must still check the assembled evidence.
const { createHash } = require('node:crypto');
const { TextDecoder } = require('node:util');
const { setImmediate: yieldIO } = require('node:timers/promises');
const { ToolError } = require('./process-runner.cjs');

const HASH = /^[a-f0-9]{64}$/, PACKET_HASH = /^SHA256:([a-f0-9]{64})$/i;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = (message, code = 'REMUX_EVIDENCE_INVALID') => { throw new ToolError(code, message); };
const need = (value, message, code) => { if (!value) fail(message, code); };
const own = (value, key) => Object.hasOwn(value, key);
const plain = value => value && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const canonical = value => Array.isArray(value) ? value.map(canonical) : plain(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
function integer(value, label, minimum = -9223372036854775807n) {
  need(['string', 'number'].includes(typeof value) && /^-?\d{1,20}$/.test(String(value))
    && (typeof value !== 'number' || Number.isSafeInteger(value)), `${label} needs an exact native integer.`);
  const result = BigInt(value); need(result >= minimum && result <= 9223372036854775807n, `${label} is negative or exceeds its bound.`); return result;
}
function gcd(a, b) { a = a < 0n ? -a : a; while (b) [a, b] = [b, a % b]; return a || 1n; }
function rational(n, d = 1n) { n = BigInt(n); d = BigInt(d); need(d > 0n, 'Positive exact rational denominator required.'); const g = gcd(n, d); return { n: n / g, d: d / g }; }
const add = (a, b) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a, b) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
const abs = a => rational(a.n < 0n ? -a.n : a.n, a.d);
const greater = (a, b) => a.n * b.d > b.n * a.d;
const encoded = a => ({ numerator: String(a.n), denominator: String(a.d) });
function base(value) { const m = /^([1-9]\d{0,15})\/([1-9]\d{0,15})$/.exec(String(value)); need(m, 'Known positive native time base required.'); return rational(m[1], m[2]); }
function decimal(value) { const m = /^(-?)(\d{1,15})(?:\.(\d{1,12}))?$/.exec(String(value)); need(m, 'Exact observed decimal time required.'); const digits = m[3] || '', d = 10n ** BigInt(digits.length); return rational((BigInt(m[2]) * d + BigInt(digits || '0')) * (m[1] ? -1n : 1n), d); }
const time = (ticks, stream) => { const b = base(stream.time_base); return rational(integer(ticks, 'Native PTS/duration') * b.n, b.d); };
function duration(frame, stream) {
  if (stream.codec_type === 'audio') return rational(integer(frame.nb_samples, 'Decoded sample count', 1n), integer(stream.sample_rate, 'Sample rate', 1n));
  const ticks = frame.duration ?? frame.pkt_duration;
  const result = ticks !== undefined ? time(ticks, stream) : decimal(frame.duration_time ?? frame.pkt_duration_time);
  need(result.n > 0n, 'A complete observed positive presentation duration is required; nominal FPS is not evidence.'); return result;
}
// Packet proof is valid only with the same decoder initialization and native
// interpretation. Container tags avc1/mp4a and Matroska's zero tag name the same
// codec; all other tags must match exactly. Timestamps/rate summaries are checked
// separately as rationals, never hashed as container-dependent strings.
function remuxCodecParameters(stream) {
  need(plain(stream), 'Missing codec parameters.', 'REMUX_CODEC_PARAMETERS');
  const fields = ['codec_type', 'codec_name', 'profile', 'level', 'width', 'height', 'pix_fmt', 'bits_per_raw_sample',
    'field_order', 'color_transfer', 'color_primaries', 'color_space', 'color_range', 'chroma_location',
    'sample_fmt', 'sample_rate', 'channels', 'channel_layout', 'bits_per_sample', 'initial_padding', 'trailing_padding', 'seek_preroll'];
  const result = Object.fromEntries(fields.filter(key => own(stream, key)).map(key => [key, String(stream[key])]));
  for (const key of ['coded_width', 'coded_height']) if (Number(stream[key]) > 0) result[key] = String(stream[key]);
  for (const key of ['sample_aspect_ratio', 'display_aspect_ratio']) if (own(stream, key)) {
    const m = /^(\d{1,16}):(\d{1,16})$/.exec(stream[key]);
    need(m && BigInt(m[2]) > 0n, 'Unknown codec geometry ratio.', 'REMUX_CODEC_PARAMETERS');
    result[key] = encoded(rational(m[1], m[2]));
  }
  const bytes = stream.extradata_size === undefined ? 0n : integer(stream.extradata_size, 'Extradata bytes', 0n);
  need(bytes <= 8n * 1024n * 1024n && (bytes ? PACKET_HASH.test(String(stream.extradata_hash))
    : stream.extradata_hash === undefined || String(stream.extradata_hash).toLowerCase() === 'sha256:' + sha(Buffer.alloc(0))),
  'Missing or excessive decoder extradata.', 'REMUX_CODEC_PARAMETERS');
  need(!['h264', 'aac'].includes(stream.codec_name) || bytes > 0n, 'H264/AAC requires complete decoder extradata.', 'REMUX_CODEC_PARAMETERS');
  result.extradata = { bytes: String(bytes), sha256: bytes ? PACKET_HASH.exec(stream.extradata_hash)[1].toLowerCase() : sha(Buffer.alloc(0)) };
  const tag = stream.codec_tag_string;
  need(typeof tag === 'string' && tag.length <= 64, 'Missing codec tag interpretation.', 'REMUX_CODEC_PARAMETERS');
  const equivalent = { h264: ['avc1', '[0][0][0][0]'], aac: ['mp4a', '[0][0][0][0]'] }[stream.codec_name];
  result.codecTag = equivalent?.includes(tag) ? stream.codec_name : tag;
  return canonical(result);
}

// ISO/IEC 14496-15 length-prefixed AVC initialization; all parsing below is
// bounded by codec syntax, not source duration. No pixels are decoded here.
function h264Bits(nal) {
  need(Buffer.isBuffer(nal) && nal.length > 1 && nal.length <= 65535 && !(nal[0] & 128), 'Malformed H264 parameter NAL.', 'REMUX_H264_BITSTREAM');
  const raw = Buffer.alloc(nal.length - 1); let length = 0, zeros = 0;
  for (let i = 1; i < nal.length; i++) {
    const b = nal[i];
    if (zeros === 2 && b === 3) { need(i + 1 < nal.length && nal[i + 1] <= 3, 'Invalid H264 emulation prevention.', 'REMUX_H264_BITSTREAM'); zeros = 0; continue; }
    need(zeros !== 2 || b > 2, 'Unescaped H264 start code.', 'REMUX_H264_BITSTREAM');
    raw[length++] = b; zeros = b === 0 ? zeros + 1 : 0;
  }
  return remuxBits(raw, length);
}
function remuxBits(raw, length = raw.length) {
  let at = 0;
  const bits = n => { need(Number.isInteger(n) && n >= 0 && n <= 32 && at + n <= length * 8, 'Truncated H264 syntax.', 'REMUX_H264_BITSTREAM');
    let value = 0; while (n--) { value = value * 2 + ((raw[at >> 3] >> (7 - (at & 7))) & 1); at++; } return value; };
  const ue = (maximum = 2147483647) => { let n = 0; while (!bits(1)) need(++n <= 30, 'Excessive H264 Exp-Golomb value.', 'REMUX_H264_BITSTREAM');
    const value = 2 ** n - 1 + bits(n); need(value <= maximum, 'H264 syntax value exceeds its bound.', 'REMUX_H264_BITSTREAM'); return value; };
  return { bits, ue, se: () => { const v = ue(); return v & 1 ? (v + 1) / 2 : -v / 2; } };
}
function inspectRemuxSps(nal, stream) {
  const r = h264Bits(nal); need((nal[0] & 31) === 7, 'Expected an SPS.', 'REMUX_H264_BITSTREAM');
  const profile = r.bits(8), constraints = r.bits(8), level = r.bits(8), id = r.ue(31);
  const profiles = { 66: ['Baseline', 'Constrained Baseline'], 77: ['Main'], 88: ['Extended'], 100: ['High', 'Constrained High', 'Progressive High'],
    110: ['High 10', 'High 10 Intra'], 122: ['High 4:2:2', 'High 4:2:2 Intra'], 244: ['High 4:4:4 Predictive', 'High 4:4:4 Intra'], 44: ['CAVLC 4:4:4'] };
  need(profiles[profile]?.includes(stream.profile) && (constraints & 3) === 0, 'SPS leaves the admitted profile.', 'REMUX_H264_PROFILE');
  need([9, 10, 11, 12, 13, 20, 21, 22, 30, 31, 32, 40, 41, 42, 50, 51, 52, 60, 61, 62].includes(level)
    && level === Number(stream.level), 'SPS leaves the admitted level.', 'REMUX_H264_LEVEL');
  let chroma = 1;
  if ([100, 110, 122, 244, 44].includes(profile)) {
    chroma = r.ue(3); need(chroma === 1, 'Only admitted 4:2:0 SPS chroma is supported.', 'REMUX_H264_CHROMA');
    need(r.ue(6) === 0 && r.ue(6) === 0, 'SPS leaves admitted eight-bit precision.', 'REMUX_H264_BIT_DEPTH');
    r.bits(1);
    if (r.bits(1)) for (let i = 0; i < 8; i++) if (r.bits(1)) {
      let last = 8, next = 8;
      for (let j = 0; j < (i < 6 ? 16 : 64); j++) { if (next) next = (last + r.se() + 256) % 256; last = next || last; }
    }
  }
  r.ue(12); const order = r.ue(2);
  if (order === 0) r.ue(12);
  else if (order === 1) { r.bits(1); r.se(); r.se(); const n = r.ue(255); for (let i = 0; i < n; i++) r.se(); }
  r.ue(16); r.bits(1); const widthMbs = r.ue(255) + 1, heightMap = r.ue(255) + 1;
  const frameOnly = r.bits(1); need(frameOnly === 1, 'SPS leaves progressive frame coding.', 'REMUX_H264_FIELD_CODING');
  r.bits(1); let left = 0, right = 0, top = 0, bottom = 0;
  if (r.bits(1)) { left = r.ue(8192); right = r.ue(8192); top = r.ue(8192); bottom = r.ue(8192); }
  need(widthMbs * 16 - 2 * (left + right) === stream.width && heightMap * 16 - 2 * (top + bottom) === stream.height,
    'SPS dimensions/cropping leave admitted geometry.', 'REMUX_H264_GEOMETRY');
  if (r.bits(1)) {
    if (r.bits(1)) {
      const sarId = r.bits(8), table = [[0, 0], [1, 1], [12, 11], [10, 11], [16, 11], [40, 33], [24, 11], [20, 11], [32, 11],
        [80, 33], [18, 11], [15, 11], [64, 33], [160, 99], [4, 3], [3, 2], [2, 1]];
      const sar = sarId === 255 ? [r.bits(16), r.bits(16)] : table[sarId];
      if (sarId !== 0) {
        const expected = /^(\d+):(\d+)$/.exec(stream.sample_aspect_ratio);
        need(sar && sar[0] > 0 && sar[1] > 0 && expected && BigInt(sar[0]) * BigInt(expected[2]) === BigInt(sar[1]) * BigInt(expected[1]),
          'SPS VUI leaves admitted sample aspect ratio.', 'REMUX_H264_SAR');
      }
    }
    if (r.bits(1)) r.bits(1);
    if (r.bits(1)) {
      r.bits(3); const full = r.bits(1);
      need(full === 0 && stream.color_range === 'tv', 'SPS VUI changes native colour range.', 'REMUX_H264_COLOUR_RANGE');
      if (r.bits(1)) {
        need(r.bits(8) === 1, 'SPS VUI leaves admitted BT709 primaries.', 'REMUX_H264_COLOUR_PRIMARIES');
        need(r.bits(8) === 1, 'SPS VUI leaves admitted BT709 transfer.', 'REMUX_H264_COLOUR_TRANSFER');
        need(r.bits(8) === 1, 'SPS VUI leaves admitted BT709 matrix.', 'REMUX_H264_COLOUR_MATRIX');
      }
    }
    // Remaining VUI cannot override colour/geometry. Exact complete SPS byte
    // membership below still covers timing, HRD and all unprojected fields.
  }
  need(stream.pix_fmt === 'yuv420p' && ['color_primaries', 'color_transfer', 'color_space'].every(k => stream[k] === 'bt709')
    && stream.color_range === 'tv', 'Unknown admitted SDR interpretation.', 'REMUX_H264_COLOUR');
  return { id, profile, level, chroma, widthMbs, heightMap };
}
function parseRemuxAvcc(data, stream) {
  need(Buffer.isBuffer(data) && data.length >= 7 && data.length <= 8 * 1024 ** 2 && data[0] === 1
    && (data[4] & 252) === 252 && (data[5] & 224) === 224, 'Malformed admitted AVC configuration.', 'REMUX_H264_CONFIG');
  const sps = new Map(), pps = new Map(), ids = new Set(); let at = 6;
  const take = () => { need(at + 2 <= data.length, 'Truncated AVC parameter length.', 'REMUX_H264_CONFIG'); const n = data.readUInt16BE(at); at += 2;
    need(n > 1 && at + n <= data.length, 'Truncated AVC parameter bytes.', 'REMUX_H264_CONFIG'); const nal = data.subarray(at, at + n); at += n; return nal; };
  const nsps = data[5] & 31; need(nsps > 0, 'Missing admitted SPS.', 'REMUX_H264_CONFIG');
  for (let i = 0; i < nsps; i++) { const nal = take(), parsed = inspectRemuxSps(nal, stream);
    need(!ids.has(parsed.id) && nal[1] === data[1] && nal[2] === data[2] && nal[3] === data[3], 'Ambiguous AVC SPS initialization.', 'REMUX_H264_CONFIG');
    ids.add(parsed.id); sps.set(sha(nal), Buffer.from(nal)); }
  need(at < data.length, 'Missing AVC PPS count.', 'REMUX_H264_CONFIG'); const npps = data[at++], pids = new Set();
  need(npps > 0, 'Missing admitted PPS.', 'REMUX_H264_CONFIG');
  for (let i = 0; i < npps; i++) { const nal = take(), r = h264Bits(nal), id = r.ue(255), sid = r.ue(31);
    need((nal[0] & 31) === 8 && ids.has(sid) && !pids.has(id), 'PPS has an unknown SPS or duplicate identity.', 'REMUX_H264_PPS');
    pids.add(id); pps.set(sha(nal), Buffer.from(nal)); }
  if (at < data.length) {
    need([100, 110, 122, 244, 44].includes(data[1]) && at + 4 === data.length && data[at] === 253
      && data[at + 1] === 248 && data[at + 2] === 248 && data[at + 3] === 0,
    'Unsupported AVC extension or trailing data.', 'REMUX_H264_CONFIG'); at += 4;
  }
  need(at === data.length, 'Unexamined AVC initialization data.', 'REMUX_H264_CONFIG');
  return { lengthBytes: (data[4] & 3) + 1, sps, pps, configurationSha256: sha(data), bytes: data.length };
}
function parseRemuxAsc(data, stream) {
  need(Buffer.isBuffer(data) && data.length >= 2 && data.length <= 64, 'Missing bounded AAC configuration.', 'REMUX_AAC_CONFIG');
  let at = 0; const bits = n => { need(at + n <= data.length * 8, 'Truncated AAC configuration.', 'REMUX_AAC_CONFIG');
    let v = 0; while (n--) { v = v * 2 + ((data[at >> 3] >> (7 - (at & 7))) & 1); at++; } return v; };
  need(bits(5) === 2 && stream.profile === 'LC', 'Only admitted AAC LC initialization is supported.', 'REMUX_AAC_PROFILE');
  const index = bits(4), rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const rate = index === 15 ? bits(24) : rates[index], channels = bits(4);
  need(rate === Number(stream.sample_rate) && [44100, 48000].includes(rate), 'AAC initialization changes admitted sample rate.', 'REMUX_AAC_RATE');
  need([1, 2].includes(channels) && channels === stream.channels && stream.channel_layout === (channels === 1 ? 'mono' : 'stereo'),
    'AAC initialization changes admitted channel layout or requires an unobserved PCE.', 'REMUX_AAC_LAYOUT');
  const samples = bits(1) ? 960 : 1024;
  need(bits(1) === 0 && bits(1) === 0, 'Unsupported dependent/extended AAC configuration.', 'REMUX_AAC_CONFIG');
  if (data.length * 8 - at >= 17) {
    const remainder = at; const extension = bits(11);
    if (extension === 695) need(bits(5) === 5 && bits(1) === 0, 'AAC SBR changes the admitted LC interpretation.', 'REMUX_AAC_PROFILE');
    else at = remainder;
  }
  while (at < data.length * 8) need(bits(1) === 0, 'Unknown AAC configuration extension.', 'REMUX_AAC_CONFIG');
  return { samples, rate, channels, configurationSha256: sha(data) };
}
function createRemuxHexSink(expectedBytes, expectedHash) {
  need(Number.isSafeInteger(expectedBytes) && expectedBytes > 0 && expectedBytes <= 8 * 1024 ** 2 && PACKET_HASH.test(expectedHash),
    'Bounded complete extradata is required.', 'REMUX_CODEC_PARAMETERS');
  const data = Buffer.alloc(expectedBytes); let at = 0;
  const lineSink = createLineSink(line => {
    if (!line) return;
    need(/^[a-f0-9]{8}: /i.test(line), 'Unexpected extradata dump record.', 'REMUX_CODEC_PARAMETERS');
    need(parseInt(line.slice(0, 8), 16) === at, 'Extradata dump offset changed.', 'REMUX_CODEC_PARAMETERS');
    const hex = line.slice(10, 49).replace(/ /g, '');
    need(/^[a-f0-9]+$/i.test(hex) && hex.length % 2 === 0 && hex.length <= 32 && at + hex.length / 2 <= data.length,
      'Malformed or excessive extradata dump.', 'REMUX_CODEC_PARAMETERS');
    const bytes = Buffer.from(hex, 'hex'); bytes.copy(data, at); at += bytes.length;
  }, 256);
  return { push: c => lineSink.push(c), async finish() { await lineSink.finish();
    need(at === data.length && sha(data) === expectedHash.slice(7).toLowerCase(), 'Extradata dump differs from its admitted bytes/hash.', 'REMUX_CODEC_PARAMETERS'); return data; } };
}
// Main checks every NAL header and the bounded slice prefix; FFmpeg's CBS
// h264_metadata branch validates the entire slice header, never entropy data.
// VCL bodies are discarded with native Buffer searches, not retained or walked
// byte-by-byte in JS. Parameter/SEI bodies retain the existing streaming checks.
function createRemuxHeaderSink(admitted, stream, limits, framing = 'annexb') {
  const parameters = createRemuxParameterSink(admitted, stream, limits), marker = Buffer.from([0, 0, 1]);
  // One lookahead byte validates an escape at the edge of the64-byte prefix.
  let tail = Buffer.alloc(0), started = false, prefix = Buffer.alloc(65), used = 0, type = null;
  let bytes = 0, units = 0, slices = 0, fillerBytes = 0, fillerTail = Buffer.alloc(0);
  const fillerBlock = Buffer.alloc(65536, 255);
  let length = 0, lengthBytes = 0, left = 0;
  need(framing === 'annexb' || framing === 'avcc', 'Unknown H264 framing.', 'REMUX_H264_HEADER_SYNTAX');
  function filler(data) {
    fillerBytes += data.length;
    const joined = fillerTail.length ? Buffer.concat([fillerTail, data]) : data, bodyEnd = Math.max(0, joined.length - 4);
    for (let at = 0; at < bodyEnd;) {
      const take = Math.min(fillerBlock.length, bodyEnd - at);
      need(joined.subarray(at, at + take).equals(fillerBlock.subarray(0, take)), 'Invalid H264 filler byte.', 'REMUX_H264_HEADER_SYNTAX'); at += take;
    }
    fillerTail = Buffer.from(joined.subarray(bodyEnd));
  }
  const pictures = new Map([...admitted.sps.values()].map(nal => {
    const s = inspectRemuxSps(nal, stream); return [s.id, s.widthMbs * s.heightMap];
  }));
  const ppsPictures = new Map([...admitted.pps.values()].map(nal => {
    const reader = h264Bits(nal); return [reader.ue(255), pictures.get(reader.ue(31))];
  }));
  async function part(data) {
    if (!data.length) return;
    const first = type === null;
    if (type === null) {
      const header = data[0]; type = header & 31;
      need(!(header & 128), 'Forbidden H264 NAL header bit.', 'REMUX_H264_HEADER_SYNTAX');
      need([1, 5, 6, 7, 8, 9, 10, 11, 12].includes(type), 'Reserved or unadmitted H264 NAL type.',
        type >= 13 && type <= 23 || type >= 30 ? 'REMUX_H264_PARAMETER_EXTENSION' : 'REMUX_H264_HEADER_SYNTAX');
      need([5, 7, 8].includes(type) ? (header & 96) !== 0 : ![6, 9, 10, 11, 12].includes(type) || (header & 96) === 0,
        'H264 NAL reference priority contradicts its type.', 'REMUX_H264_HEADER_SYNTAX');
      if ([6, 7, 8].includes(type)) await parameters.push(Buffer.from([0, 0, 0, 1]));
    }
    if ([1, 5].includes(type)) { const take = Math.min(data.length, prefix.length - used); data.copy(prefix, used, 0, take); used += take; }
    else if ([6, 7, 8].includes(type)) await parameters.push(data);
    else if (type === 12) filler(data.subarray(first ? 1 : 0));
  }
  function end() {
    need(type !== null, 'Empty H264 NAL unit.', 'REMUX_H264_HEADER_SYNTAX');
    need(++units <= limits.maxUnits, 'Excessive H264 NAL units.', 'REMUX_PROPORTIONAL_BUDGET');
    if ([6, 7, 8].includes(type)) parameters.endNal();
    if ([1, 5].includes(type)) {
      // Only bytes needed by the first three ue fields are interpreted here.
      // CBS handles all remaining context-dependent fields in the same child.
      const rbsp = []; let zeros = 0;
      for (let i = 1; i < Math.min(used, 64); i++) {
        const byte = prefix[i];
        if (zeros === 2 && byte === 3) {
          need(i + 1 < used && prefix[i + 1] <= 3, 'Invalid slice-header emulation prevention.', 'REMUX_H264_SLICE_ESCAPE');
          zeros = 0; continue;
        }
        need(zeros !== 2 || byte > 2, 'Unescaped slice-header byte sequence.', 'REMUX_H264_SLICE_ESCAPE');
        rbsp.push(byte); zeros = byte === 0 ? zeros + 1 : 0;
      }
      try {
        const reader = remuxBits(Buffer.from(rbsp));
        const firstMb = reader.ue();
        reader.ue(9);
        const picture = ppsPictures.get(reader.ue(255));
        need(picture !== undefined, 'Slice references an unadmitted PPS.', 'REMUX_H264_HEADER_SYNTAX');
        need(firstMb < picture, 'First macroblock exceeds the referenced SPS picture.', 'REMUX_H264_HEADER_SYNTAX');
      } catch (error) { throw new ToolError('REMUX_H264_HEADER_SYNTAX', 'Invalid or truncated H264 slice header.', { cause: error }); }
      slices++;
    }
    if (type === 12) {
      let end = fillerTail.length; while (end && fillerTail[end - 1] === 0) end--;
      need(end > 0 && fillerTail[end - 1] === 128 && fillerTail.subarray(0, end - 1).every(b => b === 255),
        'Invalid H264 filler trailing bits.', 'REMUX_H264_HEADER_SYNTAX'); fillerTail = Buffer.alloc(0);
    }
    used = 0; type = null;
  }
  function addBytes(count) {
    bytes += count;
    need(Number.isSafeInteger(bytes) && bytes <= limits.maxBytes, 'Header scan exceeds source-derived bytes.', 'REMUX_PROPORTIONAL_BUDGET');
  }
  function endPacket() {
    need(framing === 'avcc' && left === 0 && lengthBytes === 0 && type === null,
      'An AVC packet ends inside a NAL.', 'REMUX_H264_HEADER_SYNTAX');
  }
  return {
    endPacket,
    async pushCompleteAvccPacket(nals) {
      endPacket();
      need(admitted.lengthBytes === 4, 'A complete canonical packet requires four-byte AVC lengths.', 'REMUX_H264_HEADER_SYNTAX');
      addBytes(nals.reduce((total, nal) => total + 4 + nal.length, 0));
      for (const nal of nals) {
        need(nal.length > 0 && nal.length <= limits.maxBytes, 'Invalid original AVC NAL length.', 'REMUX_H264_HEADER_SYNTAX');
        started = true;
        await part(nal);
        end();
      }
    },
    async push(chunk) {
      addBytes(chunk.length);
      if (framing === 'avcc') {
        for (let at = 0; at < chunk.length;) {
          if (!left) {
            while (at < chunk.length && lengthBytes < admitted.lengthBytes) { length = length * 256 + chunk[at++]; lengthBytes++; }
            if (lengthBytes !== admitted.lengthBytes) break;
            need(length > 0 && length <= limits.maxBytes, 'Invalid original AVC NAL length.', 'REMUX_H264_HEADER_SYNTAX');
            left = length; length = 0; lengthBytes = 0; started = true;
          }
          const take = Math.min(left, chunk.length - at);
          await part(chunk.subarray(at, at + take)); at += take; left -= take;
          if (!left) end();
        }
        return;
      }
      const data = tail.length ? Buffer.concat([tail, chunk]) : chunk; let at = 0, next;
      while ((next = data.indexOf(marker, at)) !== -1) {
        if (started) { await part(data.subarray(at, next)); end(); }
        else need(data.subarray(at, next).every(b => b === 0), 'Missing H264 Annex-B prefix.', 'REMUX_H264_HEADER_SYNTAX');
        started = true; at = next + 3;
      }
      const stopAt = Math.max(at, data.length - 3);
      if (started) await part(data.subarray(at, stopAt));
      else need(data.subarray(at, stopAt).every(b => b === 0), 'Invalid H264 prefix.', 'REMUX_H264_HEADER_SYNTAX');
      tail = Buffer.from(data.subarray(stopAt));
    },
    async finish() {
      need(started, 'No complete H264 header stream.', 'REMUX_H264_HEADER_SYNTAX');
      if (framing === 'avcc') need(left === 0 && lengthBytes === 0, 'Truncated original AVC NAL.', 'REMUX_H264_HEADER_SYNTAX');
      else { await part(tail); end(); }
      need(slices > 0, 'No validated H264 slices.', 'REMUX_H264_HEADER_SYNTAX');
      return { ...await parameters.finish(), headerSyntax: { version: 1, complete: true, method: 'ffmpeg-cbs-h264-v1',
        nalUnits: units, sliceHeaders: slices, fillerBytes, interiorDecoded: false } };
    },
  };
}
// One compressed-data pipe, bounded by the independently acquired packet
// sizes. Each packet is hashed in main while every original NAL is inspected;
// a missing/extra/reordered/truncated packet cannot hide in a hash summary.
function createRemuxPacketHeaderSink(admitted, stream, limits, cursor, expectedCount, onKeyChunk = null, onPacketEnd = null) {
  const headers = createRemuxHeaderSink(admitted, stream, limits, 'avcc');
  const payload = createHash('sha256'); let packet = null, remaining = 0, count = 0, digest;
  return {
    async push(chunk) {
      for (let at = 0; at < chunk.length;) {
        if (!packet) {
          const next = await cursor.next();
          need(!next.done && count < expectedCount, 'An extra video packet entered header validation.', 'REMUX_H264_SCAN_COVERAGE');
          packet = next.value; remaining = Number(packet.size);
          need(Number.isSafeInteger(remaining) && remaining > 0 && remaining <= limits.maxBytes, 'Invalid header-scan packet size.', 'REMUX_H264_SCAN_COVERAGE');
          need(HASH.test(packet.hash) || limits.deferredPacketHashes === true && packet.hash === null,
            'An independently completed packet hash pass is required.', 'REMUX_H264_SCAN_COVERAGE');
          digest = createHash('sha256');
        }
        const take = Math.min(remaining, chunk.length - at), part = chunk.subarray(at, at + take);
        await headers.push(part); digest.update(part); await onKeyChunk?.(count, part);
        at += take; remaining -= take;
        if (!remaining) {
          headers.endPacket();
          const hash = digest.digest('hex');
          need(packet.hash === null || hash === packet.hash, 'A video packet changed during complete header validation.', 'REMUX_H264_SCAN_COVERAGE');
          payload.update(packet.size + ':' + hash + '\n');
          await onPacketEnd?.(count); count++; packet = null;
        }
      }
    },
    async finish() {
      need(!packet && count === expectedCount && (await cursor.next()).done,
        'The complete video header pass was truncated.', 'REMUX_H264_SCAN_COVERAGE');
      return { ...await headers.finish(), packetPayloadSha256: payload.digest('hex') };
    },
  };
}
function createRemuxParameterSink(admitted, stream, { maxBytes, maxUnits }) {
  let bytes = 0, units = 0, parameters = 0, seis = 0, zeros = 0, started = false, type = null, nalBytes = 0, parts = [];
  let rbspZeros = 0, prevent = false, phase = 'type', seiType = 0, size = 0, left = 0, trailing = false;
  function emit(b) {
    if (type === null) {
      need(!(b & 128), 'Forbidden H264 NAL header bit.', 'REMUX_H264_BITSTREAM');
      need([6, 7, 8].includes(b & 31), 'Unadmitted extension/parameter NAL in the complete scan.', 'REMUX_H264_PARAMETER_EXTENSION'); type = b & 31;
    }
    need(++nalBytes <= (type === 6 ? 64 * 1024 ** 2 : 65535), 'Parameter/SEI unit exceeds its byte ceiling.', 'REMUX_PROPORTIONAL_BUDGET');
    if (type !== 6) { parts.push(b); return; }
    if (nalBytes === 1) return;
    if (prevent) { need(b <= 3, 'Malformed SEI emulation prevention.', 'REMUX_H264_BITSTREAM'); prevent = false; }
    else if (rbspZeros === 2 && b === 3) { prevent = true; rbspZeros = 0; return; }
    else need(rbspZeros !== 2 || b > 2, 'Unescaped SEI byte sequence.', 'REMUX_H264_BITSTREAM');
    rbspZeros = b === 0 ? rbspZeros + 1 : 0;
    if (trailing) { need(b === 0, 'SEI data follows trailing bits.', 'REMUX_H264_BITSTREAM'); return; }
    if (phase === 'body') { if (--left === 0) { phase = 'type'; seiType = 0; } return; }
    if (phase === 'type') {
      if (b === 128 && seiType === 0) { trailing = true; return; }
      seiType += b; need(seiType <= 65535, 'Excessive SEI type.', 'REMUX_PROPORTIONAL_BUDGET');
      if (b !== 255) {
        need(![4, 23, 137, 142, 144, 147, 148, 149].includes(seiType), 'HDR/registered or alternative-colour SEI is outside admitted SDR.', 'REMUX_H264_HDR_SEI');
        // Only timing, filler, unregistered opaque bytes and recovery points
        // cannot carry a standard colour override or nested parameter/SEI set.
        // In particular scalable/MVC nesting must not hide an HDR payload.
        need([0, 1, 3, 5, 6].includes(seiType), 'Uninterpreted or nested SEI is outside admitted SDR.', 'REMUX_H264_SEI_UNSUPPORTED');
        phase = 'size'; size = 0;
      }
    } else {
      size += b; need(size <= 64 * 1024 ** 2, 'Excessive SEI payload.', 'REMUX_PROPORTIONAL_BUDGET');
      if (b !== 255) { if (size) { left = size; phase = 'body'; } else { phase = 'type'; seiType = 0; } }
    }
  }
  function finishNal() {
    if (type === null) return;
    need(++units <= maxUnits, 'Parameter NAL count exceeds source budget.', 'REMUX_PROPORTIONAL_BUDGET');
    if (type === 6) { need(!prevent && phase === 'type' && trailing, 'Truncated SEI message.', 'REMUX_H264_BITSTREAM'); seis++; }
    else {
      const nal = Buffer.from(parts);
      if (type === 7) { inspectRemuxSps(nal, stream); need(admitted.sps.has(sha(nal)), 'An in-band SPS differs from admitted extradata.', 'REMUX_H264_SPS_CHANGED'); }
      else need(admitted.pps.has(sha(nal)), 'An in-band PPS differs from admitted extradata.', 'REMUX_H264_PPS_CHANGED');
      parameters++;
    }
    type = null; nalBytes = 0; parts = []; rbspZeros = 0; prevent = false; phase = 'type'; seiType = 0; size = 0; left = 0; trailing = false;
  }
  return { endNal() { finishNal(); zeros = 0; }, async push(chunk) {
    bytes += chunk.length; need(Number.isSafeInteger(bytes) && bytes <= maxBytes, 'Parameter scan exceeds source-derived bytes.', 'REMUX_PROPORTIONAL_BUDGET');
    for (let i = 0; i < chunk.length; i++) {
      const b = chunk[i]; if (b === 0) { zeros++; continue; }
      if (b === 1 && zeros >= 2) { if (started) finishNal(); started = true; zeros = 0; continue; }
      need(started, 'Missing Annex-B parameter start code.', 'REMUX_H264_BITSTREAM');
      while (zeros > 0) { emit(0); zeros--; } emit(b);
    }
    await yieldIO();
  }, async finish() { need(started || bytes === 0, 'Incomplete Annex-B parameter scan.', 'REMUX_H264_BITSTREAM'); finishNal();
    return { version: 1, complete: true, kind: 'h264-parameter-sei-v1', configurationSha256: admitted.configurationSha256,
      parameterSets: parameters, seiUnits: seis, scannedBytes: bytes }; } };
}
function createRemuxAvccClipSink(admitted, writer) {
  let length = 0, lengthBytes = 0, left = 0, units = 0;
  return { async push(chunk) {
    for (let at = 0; at < chunk.length;) {
      if (!left) {
        while (at < chunk.length && lengthBytes < admitted.lengthBytes) { length = length * 256 + chunk[at++]; lengthBytes++; }
        if (lengthBytes !== admitted.lengthBytes) break;
        need(length > 0 && length <= 64 * 1024 ** 2 && ++units <= 1024, 'Malformed bounded AVC key packet.', 'REMUX_PACKET_WINDOW_ANCHOR');
        left = length; length = 0; lengthBytes = 0; await writer.write(Buffer.from([0, 0, 0, 1]));
      }
      const n = Math.min(left, chunk.length - at); if (n) await writer.write(chunk.subarray(at, at + n)); left -= n; at += n;
    }
  }, async finish() { need(units > 0 && left === 0 && lengthBytes === 0, 'Truncated AVC key packet.', 'REMUX_PACKET_WINDOW_ANCHOR'); } };
}

const PACKET_TOLERANCE = rational(1, 500), MAX_REORDER = 16;
const PACKET_FIELDS = new Set(['codec_type', 'stream_index', 'pts', 'pts_time', 'dts', 'dts_time', 'duration', 'duration_time',
  'size', 'pos', 'flags', 'data_hash', 'side_data_list', 'sample_rate', 'sample_fmt', 'channels', 'channel_layout', 'profile', 'codec_name']);
function createRemuxSampleReader(stage, fileBytes, stop) {
  const windowSize = 1024 * 1024;
  let window, windowStart = -1, previousEnd = 0, inFileOrder = true;
  async function readExactly(bytes, position) {
    for (let read = 0; read < bytes.length;) {
      stop();
      const result = await stage.read(bytes, read, bytes.length - read, position + read);
      need(result.bytesRead > 0, 'Native sample is incomplete.', 'REMUX_NATIVE_SAMPLE_EXTENT');
      read += result.bytesRead;
    }
    return bytes;
  }
  return async ({ start, end }) => {
    stop();
    // Native inventory has already bounded the extents and rejected overlap.
    // Read each aligned window at most once while packet offsets increase.
    inFileOrder &&= start >= previousEnd;
    previousEnd = end;
    if (!inFileOrder) return readExactly(Buffer.alloc(end - start), start);
    const base = Math.floor(start / windowSize) * windowSize;
    const limit = Math.min(base + windowSize, fileBytes);
    if (end > limit) return readExactly(Buffer.alloc(end - start), start);
    if (base !== windowStart) {
      window ??= Buffer.alloc(windowSize);
      await readExactly(window.subarray(0, limit - base), base);
      windowStart = base;
    }
    // Preserve each sample's ownership when a later read refreshes the window.
    return Buffer.from(window.subarray(start - base, end - base));
  };
}

function createRemuxPacketAccumulator(stream, { maxRecords, maxSourceBytes, maxDurationSeconds, family, semanticAudio = false, deferPayloadHash = false }) {
  let count = 0, bytes = 0n, first = null, end = null, previous = null, firstStep = null, differingStep = null;
  let firstKey = null, lastKey = null, keyCount = 0, lastDecodePts = null, reordered = false, peakRows = 0;
  const presentation = [], presentationHash = createHash('sha256');
  if (stream.codec_type === 'video' && stream.has_b_frames !== undefined) need(Number.isSafeInteger(stream.has_b_frames) && stream.has_b_frames >= 0 && stream.has_b_frames <= MAX_REORDER,
    'A bounded H264 presentation reorder depth is required.', 'REMUX_PACKET_REORDER');
  function present(row) {
    presentationHash.update(row.packetIndex + ':' + row.hash + '\n');
    const pts = rational(row.pts.numerator, row.pts.denominator);
    if (previous) {
      const delta = sub(pts, previous); need(delta.n > 0n, 'Packet presentation order exceeds the H264 reorder bound.', 'REMUX_PACKET_REORDER');
      if (!firstStep) firstStep = delta; else if (!differingStep && sub(firstStep, delta).n) differingStep = delta;
    }
    previous = pts;
  }
  return {
    push(packet) {
      need(plain(packet) && packet.stream_index === stream.index && packet.codec_type === stream.codec_type,
        'Packet belongs to another mapped stream.', 'REMUX_PACKET_STREAM');
      const sideData = packet.side_data_list || [];
      need(Array.isArray(sideData) && sideData.length <= 16 && sideData.every(plain), 'Malformed packet side metadata.', 'REMUX_PACKET_SIDE_DATA');
      for (const entry of sideData) {
        need(typeof entry.side_data_type === 'string', 'Unknown packet side metadata.', 'REMUX_PACKET_SIDE_DATA');
        need(!/new[ _]?extradata/i.test(entry.side_data_type), 'Mid-stream decoder initialization changed.',
          stream.codec_type === 'audio' ? 'REMUX_AUDIO_EXTRADATA_CHANGED' : 'REMUX_H264_EXTRADATA_CHANGED');
        need(!/param(?:eter)?[ _]?change/i.test(entry.side_data_type), 'Mid-stream codec parameters changed.',
          stream.codec_type === 'audio' ? 'REMUX_AUDIO_PARAMETERS_CHANGED' : 'REMUX_H264_PARAMETERS_CHANGED');
      }
      for (const field of ['sample_rate', 'sample_fmt', 'channels', 'channel_layout', 'profile', 'codec_name'])
        need(!own(packet, field) || String(packet[field]) === String(stream[field]), `Packet ${field} changes admitted codec parameters.`,
          stream.codec_type === 'audio' ? 'REMUX_AUDIO_PARAMETERS_CHANGED' : 'REMUX_H264_PARAMETERS_CHANGED');
      need(Object.keys(packet).every(key => PACKET_FIELDS.has(key)), 'Uninterpreted packet fields cannot establish identity.', 'REMUX_PACKET_SCHEMA');
      need(++count <= maxRecords, 'Packet record budget exceeded.', 'REMUX_PROPORTIONAL_BUDGET');
      const size = integer(packet.size, 'Packet size', 1n); bytes += size;
      need(size <= 64n * 1024n * 1024n && bytes <= BigInt(maxSourceBytes), 'Packet payload exceeds its source-derived byte budget.', 'REMUX_PROPORTIONAL_BUDGET');
      need(deferPayloadHash || PACKET_HASH.test(String(packet.data_hash)), 'Missing complete packet payload SHA256.', 'REMUX_PACKET_PAYLOAD');
      need(typeof packet.flags === 'string' && /^[K_][D_][C_]$/.test(packet.flags) && packet.flags[2] !== 'C',
        'Unknown or corrupt packet flags.', 'REMUX_PACKET_FLAGS');
      const pts = time(packet.pts, stream), extent = time(packet.duration, stream);
      need(extent.n > 0n, 'A complete positive packet duration is required.', 'REMUX_PACKET_TIMING');
      let dts = packet.dts === undefined ? null : time(packet.dts, stream);
      for (const field of ['pts', 'dts', 'duration']) if (packet[field + '_time'] !== undefined) {
        need(packet[field] !== undefined && !greater(abs(sub(time(packet[field], stream), decimal(packet[field + '_time']))), PACKET_TOLERANCE),
          'Packet native ticks contradict reported seconds.', 'REMUX_PACKET_TIMING');
      }
      // Event and audio streams cannot reorder. Matroska video's leading DTS
      // prefix is reconstructed later from its first concrete decode clock.
      if (!dts && stream.codec_type !== 'video') dts = pts;
      need(dts || family === 'matroska' && stream.codec_type === 'video',
        'Packet DTS is unavailable outside the Matroska reorder prefix.', 'REMUX_PACKET_DTS');
      need(Array.isArray(sideData) && sideData.length <= 16 && sideData.every(entry => plain(entry)
        && entry.side_data_type === 'Skip Samples' && Object.keys(entry).every(key => ['side_data_type', 'skip_samples', 'discard_padding', 'skip_reason', 'discard_reason'].includes(key))
        && ['skip_samples', 'discard_padding', 'skip_reason', 'discard_reason'].every(key => own(entry, key) && integer(entry[key], key, 0n) <= 4294967295n)),
      'Uninterpreted packet side metadata cannot establish identity.', 'REMUX_PACKET_SIDE_DATA');
      if (semanticAudio) need(stream.codec_type === 'audio' && sideData.length <= 1,
        'Ambiguous duplicate audio trim side data.', 'REMUX_PACKET_SIDE_DATA');
      const row = { packetIndex: count - 1, size: String(size), hash: deferPayloadHash ? null : PACKET_HASH.exec(packet.data_hash)[1].toLowerCase(), key: packet.flags[0] === 'K',
        discard: packet.flags[1] === 'D', sideSha256: sha(JSON.stringify(canonical(sideData))),
        pts: encoded(pts), dts: dts && encoded(dts), duration: encoded(extent),
        ...(semanticAudio ? { trim: { skip: String(sideData[0]?.skip_samples || 0), padding: String(sideData[0]?.discard_padding || 0) } } : {}) };
      if (!first || greater(first, pts)) first = pts;
      const tail = add(pts, extent); if (!end || greater(tail, end)) end = tail;
      need(!greater(sub(end, first), rational(maxDurationSeconds)), 'Packet extent exceeds the probed duration budget.', 'REMUX_PROPORTIONAL_BUDGET');
      if (stream.codec_type === 'video') {
        reordered ||= lastDecodePts !== null && greater(lastDecodePts, pts); lastDecodePts = pts;
        presentation.push(row); presentation.sort((a, b) => { const d = sub(rational(a.pts.numerator, a.pts.denominator), rational(b.pts.numerator, b.pts.denominator)); return d.n < 0n ? -1 : d.n > 0n ? 1 : 0; });
        peakRows = Math.max(peakRows, presentation.length);
        if (presentation.length > MAX_REORDER) present(presentation.shift());
        if (row.key) { const key = { pts: row.pts, dts: row.dts, packetIndex: count - 1, hash: row.hash, size: row.size }; firstKey ||= key; lastKey = key; keyCount++; }
      }
      return row;
    },
    finish() {
      need(stream.codec_type === 'subtitle' || count > 0, 'Copied stream has no complete packets.', 'REMUX_PACKET_COUNT');
      for (const row of presentation) present(row); presentation.length = 0;
      if (stream.codec_type === 'video') need(firstKey && lastKey, 'Bounded decoding requires actual random-access packets.', 'REMUX_PACKET_WINDOW');
      return { count, bytes: String(bytes), firstPts: first && encoded(first), endPts: end && encoded(end), firstKey, lastKey,
        keyCount, reordered, peakRows, presentationSha256: presentationHash.digest('hex'), ...(stream.codec_type === 'video' ? { cadence: { version: 1,
          classification: !firstStep ? 'insufficient' : differingStep ? 'variable' : 'constant', intervalCount: String(count - 1),
          firstStep: firstStep && encoded(firstStep), differingStep: differingStep && encoded(differingStep) } } : {}) };
    },
  };
}

// Incremental, strict FFprobe JSON-array reader. It retains one bounded object,
// never the entire array. The original JSON argv and native record contents are
// unchanged. Reject duplicate/unknown outer sections, bad UTF-8 and partial EOF.
function createRemuxJsonSink(key, { maxRecords, maxRecordBytes = 8 * 1024 * 1024, onRecord, onAuxRecord = null }) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let state = 'root', field = '', token = '', tokenBytes = 0, depth = 0, quoted = false, escaped = false;
  let count = 0, auxCount = 0, maximumRetainedBytes = 0, selected = false;
  const seen = new Set(), ws = c => /[\x20\t\r\n]/.test(c);
  const syntax = condition => need(condition, 'Missing, unexpected or excessive complete probe records; incomplete or malformed JSON.', 'REMUX_EVIDENCE_INVALID');
  function append(text) {
    tokenBytes += Buffer.byteLength(text); maximumRetainedBytes = Math.max(maximumRetainedBytes, tokenBytes);
    need(tokenBytes <= maxRecordBytes, 'A native JSON record exceeds its byte ceiling.', 'REMUX_PROPORTIONAL_BUDGET'); token += text;
  }
  async function consume(text) {
    for (let i = 0; i < text.length;) {
      const c = text[i];
      if (state === 'object') {
        const start = i;
        for (; i < text.length; i++) {
          const ch = text[i];
          if (quoted) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') quoted = false; }
          else if (ch === '"') quoted = true;
          else if (ch === '{' || ch === '[') { depth++; need(depth <= 64, 'Native JSON nesting exceeded its bound.', 'REMUX_PROPORTIONAL_BUDGET'); }
          else if (ch === '}' || ch === ']') { depth--; if (depth === 0) { i++; break; } }
        }
        append(text.slice(start, i));
        if (depth === 0) {
          let record; try { record = JSON.parse(token); } catch { fail('Malformed native JSON record.'); }
          syntax(plain(record));
          if (field === key) {
            need(++count <= maxRecords, 'Excessive native record count exceeds the source-derived limit.', 'REMUX_PROPORTIONAL_BUDGET');
            await onRecord(record);
          } else { need(++auxCount <= 32, 'Excessive codec header records.', 'REMUX_PROPORTIONAL_BUDGET'); await onAuxRecord(record); }
          token = ''; tokenBytes = 0; state = 'item-separator';
        }
        continue;
      }
      if (state !== 'key-text' && ws(c)) { i++; continue; }
      if (state === 'root') { syntax(c === '{'); state = 'key-or-end'; }
      else if (state === 'key-or-end' && c === '}') { syntax(selected); state = 'end'; }
      else if (state === 'key' || state === 'key-or-end') { syntax(c === '"'); token = '"'; state = 'key-text'; }
      else if (state === 'key-text') {
        // FFprobe emits literal ASCII section names. Escapes cannot conceal a
        // second spelling of a section, and section names are structural data.
        syntax(/[A-Za-z_]/.test(c) || c === '"'); token += c; syntax(token.length <= 64);
        if (c === '"') {
          field = JSON.parse(token); syntax(!seen.has(field) && (field === key || (key === 'streams' || onAuxRecord) && ['programs', 'stream_groups'].includes(field)
            || onAuxRecord && field === 'streams'));
          seen.add(field); selected ||= field === key; token = ''; state = 'colon';
        }
      } else if (state === 'colon') { syntax(c === ':'); state = 'array'; }
      else if (state === 'array') { syntax(c === '['); state = 'item-or-end'; }
      else if ((state === 'item-or-end' || state === 'item') && c === '{') {
        syntax(field === key || onAuxRecord && field === 'streams'); token = ''; tokenBytes = 0; depth = 0; quoted = false; escaped = false; state = 'object'; continue;
      } else if (state === 'item-or-end' && c === ']') state = 'root-separator';
      else if (state === 'item-separator') { syntax(c === ',' || c === ']'); state = c === ',' ? 'item' : 'root-separator'; }
      else if (state === 'root-separator') { syntax(c === ',' || c === '}'); state = c === ',' ? 'key' : 'end'; }
      else syntax(false);
      i++;
    }
  }
  return {
    async push(chunk) {
      need(Buffer.isBuffer(chunk), 'Native JSON requires byte chunks.');
      for (let offset = 0; offset < chunk.length; offset += 65536) {
        let text; try { text = decoder.decode(chunk.subarray(offset, offset + 65536), { stream: true }); } catch { fail('Invalid UTF-8 in native JSON.'); }
        await consume(text); await yieldIO();
      }
    },
    async finish() { let text; try { text = decoder.decode(); } catch { fail('Incomplete UTF-8 in native JSON.'); } await consume(text); syntax(state === 'end' && selected && (!onAuxRecord || seen.has('streams'))); return { count, maximumRetainedBytes }; },
  };
}
function createLineSink(onLine, maximum = 2048) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }); let pending = '';
  async function consume(text) {
    let start = 0;
    for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', start)) {
      const line = pending + text.slice(start, end); pending = ''; start = end + 1;
      need(Buffer.byteLength(line) <= maximum, 'Native line exceeds its structural limit.', 'REMUX_PROPORTIONAL_BUDGET');
      await onLine(line.endsWith('\r') ? line.slice(0, -1) : line);
    }
    pending += text.slice(start); need(Buffer.byteLength(pending) <= maximum, 'Unterminated native line exceeds its limit.', 'REMUX_PROPORTIONAL_BUDGET');
  }
  return { async push(chunk) { for (let i = 0; i < chunk.length; i += 65536) {
    let text; try { text = decoder.decode(chunk.subarray(i, i + 65536), { stream: true }); } catch { fail('Invalid native UTF-8.'); } await consume(text);
  } }, async finish() { let text; try { text = decoder.decode(); } catch { fail('Incomplete native UTF-8.'); } await consume(text); need(pending === '', 'Incomplete native line.'); } };
}

module.exports = Object.freeze({
  HASH, PACKET_HASH, sha, fail, need, own, plain, freeze, canonical,
  integer, rational, add, sub, abs, greater, encoded, decimal, time, duration,
  remuxCodecParameters, inspectRemuxSps, parseRemuxAvcc, parseRemuxAsc,
  createRemuxHexSink, createRemuxHeaderSink, createRemuxPacketHeaderSink,
  createRemuxParameterSink, createRemuxAvccClipSink, PACKET_TOLERANCE, MAX_REORDER,
  createRemuxSampleReader, createRemuxPacketAccumulator, createRemuxJsonSink, createLineSink,
});
