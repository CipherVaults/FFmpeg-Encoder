'use strict';

// Main-only range planning and native evidence (record 47, Q04). Selects whole
// copied packets of one stream for a start-inclusive/end-exclusive interval
// and reports, exactly, how far the kept packets start and end from the asked
// edges. A copied packet cannot be cut, so the edge rule is explicit:
//   'inside' keeps only packets wholly inside the interval (may start late / end early);
//   'cover'  keeps every packet that overlaps it (may start early / end late).
// QD1 keeps complete packets inside the requested range. Only a current service
// family grants range-copy support. Inputs are inert plain data; refusals carry codes.
//
// Scope: copied audio-style streams only, where every packet is a key packet.
// Presentation order alone cannot show which reference frames a video B-frame
// needs, so video selection is refused until decode-order evidence (decode
// timestamps and anchor closure) is part of the input. Codecs with decoder
// pre-roll (AAC, Opus) may also need priming before the first kept packet; the
// reported differences describe packet edges, not decoded-sample edges.
const { types } = require('node:util');
const { createHash } = require('node:crypto');
const { readNativeMetadata } = require('./remux-native-reader.cjs');

const LIMIT = 1048576;
const DIGITS = /^-?\d{1,20}$/;
const EDGES = Object.freeze(['inside', 'cover']);

function fail(code, message) { return Object.assign(new Error(message), { code }); }
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
}
function record(value, allowed, required, label) {
  if (!value || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw fail('PACKET_RANGE_INVALID', `${label} must be a plain record.`);
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !allowed.includes(key) || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw fail('PACKET_RANGE_INVALID', `${label} contains an unsupported field.`);
    out[key] = descriptor.value;
  }
  for (const key of required) if (!Object.hasOwn(out, key)) throw fail('PACKET_RANGE_INVALID', `${label} is missing ${key}.`);
  return out;
}
function denseArray(value, label) {
  if (types.isProxy(value) || !Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw fail('PACKET_RANGE_INVALID', `${label} must be a plain list.`);
  const length = Object.getOwnPropertyDescriptor(value, 'length').value;
  if (length > LIMIT) throw fail('PACKET_RANGE_LIMIT_EXCEEDED', `At most ${LIMIT} packets are handled.`);
  if (Reflect.ownKeys(value).length !== length + 1) throw fail('PACKET_RANGE_INVALID', `${label} must be a dense list without extra fields.`);
  const items = [];
  for (let index = 0; index < length; index++) {
    const item = Object.getOwnPropertyDescriptor(value, String(index));
    if (!item || !Object.hasOwn(item, 'value')) throw fail('PACKET_RANGE_INVALID', `${label} must contain data values only.`);
    items.push(item.value);
  }
  return items;
}
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
function rational(n, d) { const g = gcd(n, d); return { n: n / g, d: d / g }; }
const sub = (a, b) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
const cmp = (a, b) => { const left = a.n * b.d, right = b.n * a.d; return left < right ? -1 : left > right ? 1 : 0; };
const packed = value => ({ numerator: value.n.toString(), denominator: value.d.toString() });
// Display only: nearest microsecond, ties away from zero. The packed value is exact.
function microseconds(value) {
  const scaled = value.n * 1000000n, q = scaled / value.d, r = scaled % value.d;
  const twice = (r < 0n ? -r : r) * 2n;
  return Number(twice >= value.d ? q + (scaled < 0n ? -1n : 1n) : q);
}
function integer(value, label) {
  if (Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && DIGITS.test(value)) return BigInt(value);
  throw fail('PACKET_RANGE_INVALID', `${label} must be an exact integer.`);
}
function timeBase(value) {
  const match = typeof value === 'string' && /^(\d{1,20})\/(\d{1,20})$/.exec(value);
  if (!match || BigInt(match[1]) <= 0n || BigInt(match[2]) <= 0n) throw fail('PACKET_RANGE_TIME_BASE_INVALID', 'A positive "numerator/denominator" time base is required.');
  return rational(BigInt(match[1]), BigInt(match[2]));
}
function packedRational(value, label) {
  const item = record(value, ['numerator', 'denominator'], ['numerator', 'denominator'], label);
  if (typeof item.numerator !== 'string' || typeof item.denominator !== 'string' || !/^-?\d{1,40}$/.test(item.numerator)
      || !/^\d{1,40}$/.test(item.denominator) || BigInt(item.denominator) <= 0n) throw fail('PACKET_RANGE_INVALID', `${label} must be an exact packed rational.`);
  return rational(BigInt(item.numerator), BigInt(item.denominator));
}

/**
 * selectPacketRange({ packets, timeBase, interval: { absoluteStart, absoluteEnd }, edge, everyPacketKey })
 * packets: presentation-ordered { pts, duration, flags } of one stream (ffprobe ticks/flags).
 * everyPacketKey: true for audio-style streams where each packet must be independently decodable.
 */
function selectPacketRange(options) {
  const input = record(options, ['packets', 'timeBase', 'interval', 'edge', 'everyPacketKey'], ['packets', 'timeBase', 'interval', 'edge', 'everyPacketKey'], 'Packet range request');
  if (!EDGES.includes(input.edge)) throw fail('PACKET_RANGE_EDGE_INVALID', 'The edge rule must be "inside" or "cover".');
  if (typeof input.everyPacketKey !== 'boolean') throw fail('PACKET_RANGE_INVALID', 'everyPacketKey must be true or false.');
  if (!input.everyPacketKey) throw fail('PACKET_RANGE_REORDER_UNVERIFIED', 'Video-style packet ranges need decode-order evidence this module does not take; only every-key-packet streams are handled.');
  const base = timeBase(input.timeBase);
  const interval = record(input.interval, ['absoluteStart', 'absoluteEnd'], ['absoluteStart', 'absoluteEnd'], 'Packet interval');
  const start = packedRational(interval.absoluteStart, 'Interval start'), end = packedRational(interval.absoluteEnd, 'Interval end');
  if (cmp(end, start) <= 0) throw fail('PACKET_RANGE_INVALID', 'The interval must be nonempty.');
  const raw = denseArray(input.packets, 'Packets');
  const packets = raw.map((value, index) => {
    const packet = record(value, ['pts', 'duration', 'flags'], ['pts', 'duration', 'flags'], `Packet ${index}`);
    const pts = integer(packet.pts, `Packet ${index} pts`), duration = integer(packet.duration, `Packet ${index} duration`);
    if (duration <= 0n) throw fail('PACKET_RANGE_DURATION_UNKNOWN', `Packet ${index} has no positive duration.`);
    // ffprobe's positional flags: K (key), D (discard), C (corrupt), '_' when clear.
    if (typeof packet.flags !== 'string' || !/^[K_][D_][C_]?$/.test(packet.flags)) throw fail('PACKET_RANGE_INVALID', `Packet ${index} flags are not ffprobe K/D/C flags.`);
    if (packet.flags[2] === 'C') throw fail('PACKET_RANGE_CORRUPT', `Packet ${index} is marked corrupt.`);
    return { index, pts, end: pts + duration, key: packet.flags[0] === 'K', discard: packet.flags[1] === 'D' };
  });
  for (let index = 1; index < packets.length; index++) {
    if (packets[index].pts <= packets[index - 1].pts) throw fail('PACKET_RANGE_ORDER', 'Packets must be in strictly increasing presentation order.');
  }
  const time = ticks => rational(ticks * base.n, base.d);
  // Scale both edges into stream ticks once; each packet then costs two
  // integer cross-multiplications, not fresh rational reductions.
  const startTicks = rational(start.n * base.d, start.d * base.n), endTicks = rational(end.n * base.d, end.d * base.n);
  const at = (ticks, edge) => { const left = ticks * edge.d; return left < edge.n ? -1 : left > edge.n ? 1 : 0; };
  const selected = packets.filter(packet => input.edge === 'inside'
    ? at(packet.pts, startTicks) >= 0 && at(packet.end, endTicks) <= 0
    : at(packet.end, startTicks) > 0 && at(packet.pts, endTicks) < 0);
  if (!selected.length) throw fail('PACKET_RANGE_EMPTY', 'No whole packet satisfies this interval with the chosen edge rule.');
  if (selected.some(packet => packet.discard)) throw fail('PACKET_RANGE_DISCARD', 'A selected packet is marked discard; a copied range cannot carry it.');
  if (!selected[0].key || input.everyPacketKey && selected.some(packet => !packet.key)) throw fail('PACKET_RANGE_NONKEY', 'Every copied range must start on, and where required consist of, independently decodable packets.');
  for (let index = 1; index < selected.length; index++) {
    if (selected[index].pts !== selected[index - 1].end) throw fail('PACKET_RANGE_GAP', 'The selected packets are not contiguous; a gap or overlap would be copied.');
  }
  const first = selected[0], last = selected.at(-1);
  const startDifference = sub(time(first.pts), start), endDifference = sub(time(last.end), end);
  return freeze({ edge: input.edge, timeBase: `${base.n}/${base.d}`,
    firstPacket: first.index, lastPacket: last.index, packetCount: selected.length,
    kept: { startTicks: first.pts.toString(), endTicks: last.end.toString() },
    // Negative: the kept audio starts/ends before the asked edge; positive: after it.
    startDifference: packed(startDifference), endDifference: packed(endDifference),
    startDifferenceUs: microseconds(startDifference), endDifferenceUs: microseconds(endDifference) });
}

// The measured AAC-LC carrier uses the same millisecond Matroska clock as
// the final file. Translate to physical block ticks once, including the exact
// fractional CodecDelay. Later reads compare the physical ticks independently.
const AAC_RATE = 48000n;
const AAC_PACKET = 1024n;
const AAC_DELAY_NS = 21333333n;
const MATROSKA_TICK_NS = 1000000n;
const AAC_CONFIGURATION = '119056e500';
const aacPlans = new WeakMap();
const aacCarriers = new WeakMap();
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function planAacPacketRange({ packets, interval, configurationSha256 }) {
  if (configurationSha256 !== sha256(Buffer.from(AAC_CONFIGURATION, 'hex')))
    throw fail('PACKET_RANGE_AAC_CONFIGURATION', 'Only the measured 48 kHz stereo AAC-LC decoder configuration is supported.');
  const clip = selectPacketRange({ packets, timeBase: '1/48000', interval, edge: 'inside', everyPacketKey: true });
  const first = BigInt(clip.kept.startTicks), end = BigInt(clip.kept.endTicks);
  const context = packets[clip.firstPacket - 1];
  if (!context || !/^K_[_]?$/.test(context.flags) || BigInt(context.duration) !== AAC_PACKET || BigInt(context.pts) !== first - AAC_PACKET
      || packets.slice(clip.firstPacket, clip.lastPacket + 1).some(packet => BigInt(packet.duration) !== AAC_PACKET)) {
    throw fail('PACKET_RANGE_AAC_CONTEXT', 'The AAC clip needs complete 1024-sample units and their immediate non-discard predecessor.');
  }
  // Compare exact differences at the source clock before rounding for UI.
  const start = packedRational(interval.absoluteStart, 'Interval start');
  const finish = packedRational(interval.absoluteEnd, 'Interval end');
  if (start.n < 0n || first * start.d - start.n * AAC_RATE > AAC_PACKET * start.d
      || finish.n * AAC_RATE - end * finish.d > AAC_PACKET * finish.d) {
    throw fail('PACKET_RANGE_AAC_EDGES', 'The kept AAC edges must stay within one complete packet of the request.');
  }

  const denominator = AAC_RATE * start.d;
  const ticks = [];
  for (let i = 0; i <= clip.packetCount; i++) {
    const source = first + (BigInt(i) - 1n) * AAC_PACKET;
    const wantedNs = (source * start.d - start.n * AAC_RATE) * 1000000000n;
    const wantedPhysical = wantedNs + AAC_DELAY_NS * denominator;
    if (wantedPhysical < 0n) throw fail('PACKET_RANGE_AAC_CLOCK', 'The AAC context needs a nonnegative physical block time.');
    const tick = (2n * wantedPhysical + MATROSKA_TICK_NS * denominator) / (2n * MATROSKA_TICK_NS * denominator);
    const playbackNs = tick * MATROSKA_TICK_NS - AAC_DELAY_NS;
    const error = playbackNs * denominator - wantedNs;
    if ((i === 0 ? playbackNs >= 0n : playbackNs < 0n) || error < -500000n * denominator || error > 500000n * denominator
        || (i && tick <= ticks[i - 1]) || playbackNs > 0x7fff_ffff_ffff_ffffn) {
      throw fail('PACKET_RANGE_AAC_CLOCK', 'The Matroska clock cannot represent this AAC cut and its non-playing context within half a millisecond.');
    }
    ticks.push(tick);
  }
  const plan = freeze({ ...clip, contextPacket: clip.firstPacket - 1, presentationSampleFrames: Number(end - first),
    expectedNativeTicks: ticks.map(String), codecDelayNs: Number(AAC_DELAY_NS) });
  aacPlans.set(plan, ticks);
  return plan;
}

function ebmlElement(id, body) {
  let width = 1;
  const size = BigInt(body.length);
  while (size >= (1n << BigInt(7 * width)) - 1n) width++;
  let encoded = size | (1n << BigInt(7 * width));
  const length = Buffer.alloc(width);
  for (let index = width - 1; index >= 0; index--) {
    length[index] = Number(encoded & 255n);
    encoded >>= 8n;
  }
  return Buffer.concat([Buffer.from(id, 'hex'), length, body]);
}

function ebmlNumber(id, value) {
  const hex = BigInt(value).toString(16);
  return ebmlElement(id, Buffer.from(hex.length % 2 ? '0' + hex : hex, 'hex'));
}

// The caller supplies the selected bytes from its held source observation,
// including the context packet. These in-memory bytes never select a path.
function buildAacPacketRangeCarrier(plan, accessUnits, maximumBytes) {
  const ticks = aacPlans.get(plan);
  if (!ticks || !Number.isSafeInteger(maximumBytes) || maximumBytes <= 0 || maximumBytes > 32 * 1024 * 1024) {
    throw fail('PACKET_RANGE_AAC_CARRIER', 'A genuine AAC selection and finite owned carrier budget are required.');
  }
  const bytes = denseArray(accessUnits, 'AAC access units');
  if (bytes.length !== ticks.length || bytes.some(packet => !Buffer.isBuffer(packet) || !packet.length || packet.length > 4096)) {
    throw fail('PACKET_RANGE_AAC_CARRIER', 'Supply the context and every measured AAC access unit in order.');
  }
  // Bound the aggregate before allocating individual element buffers. The
  // formula allows the largest headers this writer can emit, then checks size.
  if (bytes.reduce((total, packet) => total + packet.length + 64, 512) > maximumBytes) {
    throw fail('PACKET_RANGE_AAC_CARRIER', 'The AAC carrier exceeds its owned byte budget.');
  }
  const master = (id, content) => ebmlElement(id, Buffer.concat(content));
  const text = (id, value) => ebmlElement(id, Buffer.from(value, 'utf8'));
  const header = master('1a45dfa3', [ebmlNumber('4286', 1), ebmlNumber('42f7', 1), ebmlNumber('42f2', 4),
    ebmlNumber('42f3', 8), text('4282', 'matroska'), ebmlNumber('4287', 4), ebmlNumber('4285', 2)]);
  const info = master('1549a966', [ebmlNumber('2ad7b1', MATROSKA_TICK_NS),
    text('4d80', 'FFmpeg Encoder'), text('5741', 'FFmpeg Encoder')]);
  const rate = Buffer.alloc(8);
  rate.writeDoubleBE(Number(AAC_RATE));
  const tracks = master('1654ae6b', [master('ae', [
    ebmlNumber('d7', 1), ebmlNumber('73c5', 1), ebmlNumber('83', 2), ebmlNumber('b9', 1), ebmlNumber('9c', 0),
    text('86', 'A_AAC'), ebmlElement('63a2', Buffer.from(AAC_CONFIGURATION, 'hex')),
    ebmlNumber('56aa', AAC_DELAY_NS), ebmlNumber('23e383', AAC_DELAY_NS),
    master('e1', [ebmlElement('b5', rate), ebmlNumber('9f', 2)]),
  ])]);
  const clusters = bytes.map((packet, index) => master('1f43b675', [
    ebmlNumber('e7', ticks[index]),
    ebmlElement('a3', Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), packet])),
  ]));
  const carrier = Buffer.concat([header, master('18538067', [info, tracks, ...clusters])]);
  if (carrier.length > maximumBytes) throw fail('PACKET_RANGE_AAC_CARRIER', 'The complete carrier exceeds its owned byte budget.');
  const evidence = freeze({ sha256: sha256(carrier), bytes: carrier.length, codedPackets: ticks.length });
  aacCarriers.set(evidence, { ticks, packetHashes: bytes.map(sha256) });
  return { bytes: carrier, evidence };
}

// Match a separate sealed destination, which may include the encoded video.
async function verifyAacPacketRangeFile({ evidence, file, identity, audioTrackNumber, stageSha256, maxRecords, maxBytes, timeoutMs, signal, videoRange }) {
  const expected = aacCarriers.get(evidence);
  if (!expected || !/^[1-9]\d{0,7}$/.test(audioTrackNumber || '') || !/^[a-f0-9]{64}$/.test(stageSha256 || '')
      || !Number.isSafeInteger(maxRecords) || maxRecords < expected.ticks.length || maxRecords > LIMIT) {
    throw fail('PACKET_RANGE_AAC_EVIDENCE', 'Exact AAC carrier evidence, a native audio track, a complete stage seal and a finite record budget are required.');
  }
  return readNativeMetadata({ file, identity, maxRecords, timeoutMs, signal, family: 'matroska', seekRecords: true,
    completeContent: { maxBytes, maxElements: maxRecords * 12 + 8192, maxNodes: maxRecords * 6 + 8192 },
    async withMetadata(meta) {
      const need = (valid, reason) => { if (!valid) throw fail('PACKET_RANGE_AAC_EVIDENCE', reason); };
      const field = async (nodes, name, maximum) => {
        const found = nodes.filter(node => node.name === name);
        need(found.length === 1 && found[0].end > found[0].body && found[0].end - found[0].body <= maximum,
          'Missing or invalid native AAC ' + name + '.');
        return meta.read(found[0].body, found[0].end - found[0].body);
      };
      const uint = async (nodes, name) => BigInt('0x' + (await field(nodes, name, 8)).toString('hex'));
      need(meta.contentSha256 === stageSha256, 'The AAC file differs from its complete seal.');
      need(await uint(meta.nodes, 'TimestampScale') === MATROSKA_TICK_NS, 'The original AAC millisecond clock is required.');
      const tracks = [];
      for (const node of meta.nodes.filter(entry => entry.name === 'TrackEntry')) {
        if (String(await uint(node.children, 'TrackNumber')) === audioTrackNumber) tracks.push(node);
      }
      need(tracks.length === 1, 'Use the unique mapped native AAC track.');
      const nodes = tracks[0].children;
      const knownTrackFields = new Set(['TrackNumber', 'TrackUID', 'TrackType', 'CodecID', 'CodecPrivate', 'CodecDelay',
        'DefaultDuration', 'FlagEnabled', 'FlagLacing', 'FlagDefault', 'FlagForced', 'Name', 'Language', 'LanguageBCP47',
        'MaxBlockAdditionID', 'Audio', 'CRC-32', 'Void']);
      need(nodes.every(node => knownTrackFields.has(node.name))
        && (!nodes.some(node => node.name === 'FlagEnabled') || await uint(nodes, 'FlagEnabled') === 1n)
        && (!nodes.some(node => node.name === 'MaxBlockAdditionID') || await uint(nodes, 'MaxBlockAdditionID') === 0n),
        'The mapped AAC track is disabled or has unqualified playback controls.');
      need(await uint(nodes, 'TrackType') === 2n && (await field(nodes, 'CodecID', 32)).toString('ascii') === 'A_AAC'
        && (await field(nodes, 'CodecPrivate', 64)).toString('hex') === AAC_CONFIGURATION
        && await uint(nodes, 'CodecDelay') === AAC_DELAY_NS && await uint(nodes, 'DefaultDuration') === AAC_DELAY_NS,
        'The native AAC configuration or playback delay changed.');
      const audio = nodes.filter(node => node.name === 'Audio');
      need(audio.length === 1 && await uint(audio[0].children, 'Channels') === 2n
        && audio[0].children.every(node => ['Channels', 'SamplingFrequency', 'BitDepth', 'CRC-32', 'Void'].includes(node.name)),
        'The native AAC channel layout or sample clock changed.');
      const sampleRate = await field(audio[0].children, 'SamplingFrequency', 8);
      need((sampleRate.length === 4 ? sampleRate.readFloatBE() : sampleRate.length === 8 ? sampleRate.readDoubleBE() : 0) === Number(AAC_RATE),
        'The native AAC track must retain its 48 kHz sample rate.');
      need(!meta.ebmlWalk.paddings.some(padding => padding.trackId === audioTrackNumber),
        'The selected complete AAC units cannot carry discard padding.');
      const packets = meta.ebmlWalk.packets.filter(packet => packet.trackId === audioTrackNumber);
      need(packets.length === expected.ticks.length, 'The AAC context or selected packet count changed.');
      for (const [index, packet] of packets.entries()) {
        const size = packet.end - packet.body;
        need(!packet.lacing && packet.key && !packet.discardable && packet.duration === null && size > 0 && size <= 4096
          && BigInt(packet.pts) === expected.ticks[index], 'The AAC physical block clock or framing changed.');
        need(sha256(await meta.read(packet.body, size)) === expected.packetHashes[index], 'A selected native AAC payload changed.');
      }
      let video;
      if (videoRange) {
        const entries = meta.nodes.filter(entry => entry.name === 'TrackEntry');
        const track = entries.find(entry => entry !== tracks[0]);
        const allowedVideoTrack = new Set(['TrackNumber', 'TrackUID', 'FlagLacing', 'Language', 'LanguageBCP47', 'Name', 'FlagDefault',
          'FlagForced', 'FlagEnabled', 'CodecID', 'TrackType', 'DefaultDuration', 'Video', 'MaxBlockAdditionID', 'CodecPrivate', 'CRC-32', 'Void']);
        need(entries.length === 2 && track && audioTrackNumber === '2' && track.children.every(node => allowedVideoTrack.has(node.name))
          && await uint(track.children, 'TrackNumber') === 1n
          && await uint(track.children, 'TrackType') === 1n
          && (await field(track.children, 'CodecID', 32)).toString('ascii') === 'V_MPEGH/ISO/HEVC'
          && await uint(track.children, 'DefaultDuration') === 33333333n
          && await uint(track.children, 'FlagLacing') === 0n
          && (!track.children.some(node => node.name === 'MaxBlockAdditionID') || await uint(track.children, 'MaxBlockAdditionID') === 0n)
          && (!track.children.some(node => node.name === 'FlagEnabled') || await uint(track.children, 'FlagEnabled') === 1n),
        'The packet-aligned output requires its exact native 30 fps HEVC video track.');
        const settings = track.children.filter(node => node.name === 'Video');
        need(settings.length === 1 && settings[0].children.every(node => ['PixelWidth', 'PixelHeight', 'FlagInterlaced', 'Colour'].includes(node.name))
          && await uint(settings[0].children, 'PixelWidth') === 1920n && await uint(settings[0].children, 'PixelHeight') === 1080n
          && await uint(settings[0].children, 'FlagInterlaced') === 2n, 'Unexpected native Matroska video display controls.');
        const colour = settings[0].children.filter(node => node.name === 'Colour');
        const measuredColour = { TransferCharacteristics: 1n, MatrixCoefficients: 1n, Primaries: 1n, Range: 1n,
          ChromaSitingHorz: 1n, ChromaSitingVert: 2n };
        need(colour.length === 1 && colour[0].children.length === Object.keys(measuredColour).length,
          'The native BT.709 limited-range colour controls must be complete.');
        for (const [name, value] of Object.entries(measuredColour)) {
          need(await uint(colour[0].children, name) === value, 'The native Matroska video colour or chroma siting changed.');
        }
        const { absoluteStart, absoluteEnd } = videoRange;
        const nearest = (n, d) => n < 0n ? -((-2n * n + d) / (2n * d)) : (2n * n + d) / (2n * d);
        const frame = time => (BigInt(time.numerator) * 30n + BigInt(time.denominator) - 1n) / BigInt(time.denominator);
        const origin = nearest(BigInt(absoluteStart.numerator) * 15360n, BigInt(absoluteStart.denominator));
        const first = frame(absoluteStart), end = frame(absoluteEnd);
        const entriesByPresentation = meta.ebmlWalk.packets.filter(packet => packet.trackId === '1')
          .map(packet => {
            need(!packet.lacing && packet.duration === null, 'Unexpected stored video framing or block duration.');
            return BigInt(packet.pts);
          }).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
        need(meta.ebmlWalk.packets.length === packets.length + entriesByPresentation.length
          && entriesByPresentation.length > 0 && BigInt(entriesByPresentation.length) === end - first
          && entriesByPresentation.every((pts, index) => pts === nearest(((first + BigInt(index)) * 512n - origin) * 1000n, 15360n)),
        'The stored video frame membership or exact Matroska timestamp changed.');
        const videoEnd = entriesByPresentation.at(-1) + 33n, audioEnd = expected.ticks.at(-1) + 21n;
        const duration = await field(meta.nodes, 'Duration', 8);
        const durationTicks = Number(videoEnd > audioEnd ? videoEnd : audioEnd);
        need(duration.length === 8 && duration.readDoubleBE() === durationTicks,
          'The Matroska duration must match the maximum stored video or audio end.');
        video = { count: entriesByPresentation.length, durationTicks };
      }
      return freeze({ complete: true, audioTrackNumber, sha256: meta.contentSha256,
        codedPackets: packets.length, firstContextNs: String(expected.ticks[0] * MATROSKA_TICK_NS - AAC_DELAY_NS),
        firstPresentationNs: String(expected.ticks[1] * MATROSKA_TICK_NS - AAC_DELAY_NS),
        ...(video ? { video, lastPresentationEndNs: String(expected.ticks.at(-1) * MATROSKA_TICK_NS) } : {}) });
    } });
}

module.exports = { selectPacketRange, PACKET_EDGES: EDGES, PACKET_LIMIT: LIMIT,
  planAacPacketRange, buildAacPacketRangeCarrier, verifyAacPacketRangeFile };
