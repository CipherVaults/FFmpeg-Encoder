'use strict';

// AV1 §§5.3, 5.5 and 6.4.2 and the AV1 ISO media binding §2.3.
// https://aomediacodec.github.io/av1-spec/
// https://aomediacodec.github.io/av1-isobmff/
// This is a verifier. FFmpeg owns the actual stream copy. Accept one
// operating point in a Main 8-bit 4:2:0 sequence with explicit SDR color.
const { createHash } = require('node:crypto');
const { ToolError } = require('./process-runner.cjs');

const FILTER = 'av1_metadata=chroma_sample_position=vertical';
function need(ok) {
  if (!ok) throw new ToolError('REMUX_MKV_AAC_CLOCK_UNQUALIFIED',
    'The AV1 header cannot carry the original color alignment on this MP4 path.');
}

function expectedHeader(config, format) {
  need(Buffer.isBuffer(config) && config.length >= 12 && config.length <= 133
    && config[0] === 0x81 && config[1] < 32 && config[2] === 12 && config[3] === 0
    && config[4] === 0x0a && config[5] === config.length - 6);
  let pos = 48;
  const take = n => {
    need(pos + n <= config.length * 8);
    let value = 0;
    while (n--) {
      value = (value << 1) | ((config[pos >> 3] >> (7 - pos % 8)) & 1);
      ++pos;
    }
    return value;
  };
  // Main, moving picture, no decoder timing model, no display delay,
  // only operating point zero. The AV1 record must mirror the sequence.
  need(take(24) === 0);
  const level = take(5);
  need(level === config[1] && (level <= 7 || take(1) === 0));
  const w = take(4) + 1, h = take(4) + 1;
  need(take(w) + 1 === format.width && take(h) + 1 === format.height);
  if (take(1)) take(7); // frame ID lengths
  take(7); // block size, intra filters, inter prediction flags
  const orderHint = take(1);
  if (orderHint) take(2);
  const screenTools = take(1) || take(1);
  if (screenTools && !take(1)) take(1);
  if (orderHint) take(3);
  take(3); // super-resolution, CDEF and restoration
  need(take(3) === 1 && take(24) === 0x010101 && take(1) === 0); // 8-bit BT.709 limited
  const position = pos;
  need(take(2) === 0); // Unspecified in the coded sequence, left in Matroska.
  take(2); // separate UV delta Q and film grain
  need(take(1) === 1 && config.length * 8 - pos < 8 && take(config.length * 8 - pos) === 0);

  const target = Buffer.from(config);
  target[2] |= 1;
  const bit = position + 1;
  target[bit >> 3] |= 1 << (7 - bit % 8);
  return target;
}

async function bindPictures(meta, format, header, packets) {
  const target = expectedHeader(header, format);
  const originalPrefix = header.subarray(4);
  const expectedPrefix = target.subarray(4);
  const pictures = [];
  for (const packet of packets) {
    const size = packet.end - packet.body;
    // NVENC repeats the exact sequence at each key picture. No other OBU
    // is exempt from the source-to-output byte comparison.
    const head = await meta.read(packet.body, Math.min(size, originalPrefix.length));
    const sequence = ((head[0] >> 3) & 15) === 1;
    need(sequence === packet.key && (!sequence || (size > originalPrefix.length && head.equals(originalPrefix))));
    const skip = sequence ? originalPrefix.length : 0;
    const data = await meta.digestPacket(packet.body + skip, size - skip, sequence ? expectedPrefix : undefined);
    pictures.push(Object.freeze({size, data, key:packet.key}));
  }
  return Object.freeze({ ...format, pictures:Object.freeze(pictures),
    outputConfig:createHash('sha256').update(target).digest('hex') });
}

module.exports = { FILTER, expectedHeader, bindPictures };
