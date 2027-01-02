'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { compileFunction } = require('node:vm');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { atom } = require('./helpers/native-inventory-collector.cjs');
const { readFileStamp } = require('../src/source-identity.cjs');
const { verifyResolveContainerColor, requireResolveContainerColor,
  collectResolveEncodeMedia, compareResolveEncodeMedia, requireResolveEncodeEvidence } = require('../src/encode-resolve-color.cjs');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'resolve-evidence-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

const catalogPath = path.resolve(__dirname, '../src/encode-preservation-catalog.cjs');
const { loadResolveEncodePolicies, RESOLVE_ENCODE_PRESERVATION_POLICY_ID } = require(catalogPath);
const { verifySourceCatalogSeals } = require('../src/source-catalog-seals.cjs');

async function readCatalog() {
  const catalog = await fs.readFile(catalogPath, 'utf8');
  const declaration = /const RESOLVE_PRODUCERS = Object\.freeze\((\{[\s\S]*?\n\})\);/.exec(catalog);
  assert(declaration, 'The reviewed loose producer manifest is present.');
  return { catalog, declaration: declaration[0], pins: JSON.parse(declaration[1]) };
}

test('only the reviewed regular Windows Beta 3 Resolve row matches this loose checkout', async () => {
  const { pins } = await readCatalog();
  const previous = require('./fixtures/resolve-v2-producers.json');
  assert.equal(Object.keys(previous).length, 54);
  assert.equal(verifySourceCatalogSeals(previous), false);
  assert.equal(Object.keys(pins).length, 110);
  for (const name of [...Object.keys(previous), 'ui/desktop.js', 'ui/desktop.css', 'src/remux-native-isobmff.cjs'])
    assert(Object.hasOwn(pins, name), name);
  assert.equal(verifySourceCatalogSeals(pins), true);
  const rows = loadResolveEncodePolicies();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'regular-windows-resolve-hvc1-linked-timecode-v1');
  assert.equal(rows[0].sourceClass, require('../src/encode-resolve-color.cjs').RESOLVE_SOURCE_CLASS);
  assert.equal(rows[0].runtimeIdentity, require('../src/regular-windows-runtime.cjs').REGULAR_WINDOWS_PAIR);
  assert.equal(rows[0].evidenceIds.at(-1), 'resolve-beta3-review:sha256:d9ae8d75536bf5f166e2160c17add4a745ab9c5c6f57f1ed5533c41609777311');
  assert.equal(RESOLVE_ENCODE_PRESERVATION_POLICY_ID, 'regular-windows-9.1-resolve-color-v3:beta3-sha256:'
    + rows[0].evidenceIds.at(-1).split(':').at(-1));
});

test('the Windows Resolve Encode loader accepts a complete loose fixture and refuses producer drift', async t => {
  const { EncodePreservationOperations } = require('../src/encode-preservation.cjs');
  const { REGULAR_WINDOWS_PAIR } = require('../src/regular-windows-runtime.cjs');
  const { catalog, declaration, pins } = await readCatalog();
  const root = await fixture(t);
  const fixturePins = {};
  for (const name of Object.keys(pins)) {
    const file = path.join(root, name);
    const bytes = Buffer.from('Isolated Resolve loader fixture ' + name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes, { flag: 'wx' });
    fixturePins[name] = createHash('sha256').update(bytes).digest('hex');
  }
  assert.equal(verifySourceCatalogSeals(fixturePins, root), true);
  const source = catalog.replace(declaration, 'const RESOLVE_PRODUCERS = Object.freeze(' + JSON.stringify(fixturePins) + ');');
  const load = compileFunction(source, ['require', 'module', 'exports'], { filename: catalogPath });
  const catalogRequire = createRequire(catalogPath);
  const loaded = { exports: {} };
  load(name => name === './source-catalog-seals.cjs'
    ? { verifySourceCatalogSeals: entries => verifySourceCatalogSeals(entries, root) }
    : catalogRequire(name), loaded, loaded.exports);
  const policies = loaded.exports.loadResolveEncodePolicies();
  assert.equal(policies.length, 1);
  assert.equal(policies[0].runtimeIdentity, REGULAR_WINDOWS_PAIR);
  assert.equal(policies[0].evidenceIds.length, 11);
  assert.equal(policies[0].evidenceIds.at(-2), 'resolve-accessible-panel-source-review:sha256:2b3e2bfca863ca73f6ef682f74d0deca006a91f4d52832b104b841d997196e25');
  assert.doesNotThrow(() => new EncodePreservationOperations({
    runtimeIdentity: REGULAR_WINDOWS_PAIR, policyIdentity: RESOLVE_ENCODE_PRESERVATION_POLICY_ID, policies,
  }));
  assert.throws(() => new EncodePreservationOperations({
    runtimeIdentity: '1'.repeat(64), policyIdentity: RESOLVE_ENCODE_PRESERVATION_POLICY_ID, policies,
  }), /unbound Full preservation policy/);
  for (const name of ['ui/index.html', 'src/encoder-service.cjs']) {
    const file = path.join(root, name);
    const original = await fs.readFile(file);
    await fs.writeFile(file, 'Changed source after sealing');
    assert.deepEqual(loaded.exports.loadResolveEncodePolicies(), []);
    await fs.writeFile(file, original);
  }
  assert.deepEqual(loaded.exports.loadResolveEncodePolicies(), policies);
});

function nativeSample({ matrix = 1, reference = 1 } = {}) {
  const box = (name, ...parts) => atom(name, Buffer.concat(parts));
  const word = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(value); return bytes; };
  const track = (id, ...children) => box('trak', box('tkhd', Buffer.alloc(12), word(id), Buffer.alloc(8)), ...children);
  const entries = box('stsd', word(0), word(1), box('hvc1', Buffer.alloc(78), atom('hvcC', Buffer.from([1])),
    atom('colr', Buffer.from([110, 99, 108, 120, 0, 1, 0, 1, 0, matrix, 0]))));
  const minf = box('minf', box('dinf', box('dref', word(0), word(1), box('url ', word(reference)))), box('stbl', entries));
  const media = box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide')), minf);
  return Buffer.concat([box('ftyp', Buffer.from('isom'), word(0)), box('moov', track(1, media), track(2), track(3))]);
}

test('Resolve Prepare admits both measured coded heights and rejects an inconsistent source clock', () => {
  const { source } = require('./fixtures/encode-preservation-source.cjs');
  const { describeEncodePreservationSource, SOURCE_CLASS } = require('../src/encode-preservation.cjs');
  const { RESOLVE_SOURCE_CLASS, MAX_RESOLVE_FRAMES } = require('../src/encode-resolve-color.cjs');
  const probe = source();
  assert.equal(describeEncodePreservationSource(probe).sourceClass, SOURCE_CLASS);
  const [video, audio] = probe.streams;
  probe.format.tags = { major_brand: 'isom' };
  Object.assign(video, { codec_name: 'hevc', codec_tag_string: 'hvc1', r_frame_rate: '30/1',
    avg_frame_rate: '30/1', chroma_location: 'left', nb_frames: '180' });
  Object.assign(audio, { time_base: '1/48000', start_pts: 0 });
  for (const codedHeight of [1080, 1088]) {
    video.coded_height = codedHeight;
    assert.equal(describeEncodePreservationSource(probe).sourceClass, RESOLVE_SOURCE_CLASS);
  }
  video.duration_ts++;
  assert.equal(describeEncodePreservationSource(probe), null);
  video.nb_frames = String(MAX_RESOLVE_FRAMES + 1);
  video.duration_ts = Number(video.nb_frames) * 512;
  assert.equal(describeEncodePreservationSource(probe), null);
});

test('Resolve color repair requires the unique limited native declaration and original video track', async t => {
  const root = await fixture(t);
  async function observe(name, input, id = '0x1') {
    const file = path.join(root, name);
    await fs.writeFile(file, input, { flag: 'wx' });
    const identity = await readFileStamp(file);
    return { identity, witness: await verifyResolveContainerColor({ file, identity, video: { id } }) };
  }
  const { identity, witness } = await observe('valid.mp4', nativeSample());
  assert.doesNotThrow(() => requireResolveContainerColor(witness, identity, '0x1'));
  assert.throws(() => requireResolveContainerColor({ ...witness }, identity, '0x1'), { code: 'ENCODE_RESOLVE_EVIDENCE' });
  assert.throws(() => requireResolveContainerColor(witness, { ...identity, size: '1' }, '0x1'), { code: 'ENCODE_RESOLVE_EVIDENCE' });
  await assert.rejects(observe('different-track.mp4', nativeSample(), '0x4'), /selected video identifier/);
  await assert.rejects(observe('different-color.mp4', nativeSample({ matrix: 9 })), /limited-range BT.709/);
  await assert.rejects(observe('external.mp4', nativeSample({ reference: 0 })), /self-contained data reference/);
});

function observations(source, { contradictory = false, packet = 'a', header = 'c', loseSample = false } = {}) {
  const videoStep = source ? 512 : 33, audioStep = source ? 1024 : 21;
  const video = [0, 1].map(index => [
    'frame', 'media_type=video', 'stream_index=0', 'pts=' + videoStep * index, 'duration=' + videoStep,
    'width=1920', 'height=1080', 'pix_fmt=yuv420p', 'interlaced_frame=0', 'sample_aspect_ratio=1:1',
    'chroma_location=left', 'color_range=tv',
    'color_primaries=' + (index === 1 && contradictory ? 'bt2020' : source ? 'unknown' : 'bt709'),
    'color_transfer=' + (source ? 'unknown' : 'bt709'), 'color_space=' + (source ? 'unknown' : 'bt709'),
  ].join('|') + '\n');
  const audio = [0, 1].flatMap(index => [
    'packet|stream_index=1|pts=' + audioStep * index + '|duration=' + audioStep + '|data_hash=SHA256:' + packet.repeat(64) + '\n',
    'frame|media_type=audio|stream_index=1|pts=' + audioStep * index
      + '|nb_samples=' + (loseSample && index === 1 ? 1023 : 1024) + '|sample_fmt=fltp\n',
  ]);
  audio.push('stream|index=1|extradata_hash=SHA256:' + header.repeat(64) + '\n');
  return async (_file, argv, options) => {
    const lines = argv.includes('-show_packets') ? audio : video;
    for (const line of lines) await options.onStdoutChunk(Buffer.from(line));
    return { exitCode: 0, stdout: '', stderr: '',
      stdoutCapture: { streamed: true, truncated: false, totalBytes: Buffer.byteLength(lines.join('')) } };
  };
}

test('Resolve verification requires all declared pictures, copied AAC packets and decoded samples', async t => {
  const root = await fixture(t);
  async function collect(name, source, overrides, frameCount = 2) {
    const file = path.join(root, name);
    await fs.writeFile(file, 'owned', { flag: 'wx' });
    return collectResolveEncodeMedia({ file, identity: await readFileStamp(file), video: { index: 0, time_base: source ? '1/15360' : '1/1000' },
      audio: { index: 1, time_base: source ? '1/48000' : '1/1000' }, frameCount, source, ffprobe: 'inert',
      run: observations(source, overrides) });
  }
  const source = await collect('source.mp4', true);
  const output = await collect('output.mkv', false);
  const plan = {}, outputProbe = { streams: [{ index: 0, codec_type: 'video' }], format: { format_name: 'matroska,webm' } };
  const verified = compareResolveEncodeMedia(source, output, { plan, outputProbe });
  assert.deepEqual(requireResolveEncodeEvidence(verified, plan, outputProbe), { frames: 2, packets: 2, samples: 2048 });
  assert.throws(() => requireResolveEncodeEvidence({ ...verified }, plan, outputProbe), { code: 'ENCODE_RESOLVE_EVIDENCE' });
  await assert.rejects(collect('contradictory.mp4', true, { contradictory: true }), /conflicting color/);
  await assert.rejects(collect('incomplete.mp4', true, {}, 3), /declared frame count/);
  const wrongPacket = await collect('wrong-packet.mkv', false, { packet: 'b' });
  assert.throws(() => compareResolveEncodeMedia(source, wrongPacket, { plan: {}, outputProbe: {} }), /AAC packets/);
  const wrongHeader = await collect('wrong-header.mkv', false, { header: 'd' });
  assert.throws(() => compareResolveEncodeMedia(source, wrongHeader, { plan, outputProbe }), /AAC decoder configuration/);
  const wrongSamples = await collect('wrong-samples.mkv', false, { loseSample: true });
  assert.throws(() => compareResolveEncodeMedia(source, wrongSamples, { plan: {}, outputProbe: {} }), /AAC decoded sample counts/);
});
