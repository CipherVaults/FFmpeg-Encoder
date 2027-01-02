'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { captureOrdinary } = require('../scripts/capture-ordinary-argv.cjs');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// The four pre-Beta 3 digests below match the published Beta 2 source at
// f4ac98f. Keep them independent of the reviewed current-source checks.
const PROTECTED = {
  'src/media.cjs': ['H.264 and AV1 Archive Quality', 'd11d4030e2148dca3d2ac50a146b853ac7e7078acf80fd494fb15d51612c44e6'],
  'src/encode-operation.cjs': ['a4b0702', 'e85e1bfcadc891182e9a8145df847b46acb4790737cb1b92c2c59a7ad375d07c'],
  'src/operation-family.cjs': ['a4b0702', '15dddaf33a30a4f24b6200682a57c8fae1a48792dc5216e636ecf12d2e1a9c3a'],
  'src/operation-contract.cjs': ['Q1b', 'e87c0bd40a27e9bc4309cfff489a3270899edc6505face10a9c4461272bb343d'],
};
// The independent golden below is unchanged. First pin every byte of the
// reviewed candidate, then reverse only the eight reviewed edits in memory
// and require the original four digests as a separate check. The tuples give
// the first line in Beta 3, the replacement count and the exact old text.
const REVIEWED = {
  'src/media.cjs': {
    sha256: 'd3b06f7e83515c8f1b566563781670d710f2ca50646427bae120fa61e7bf7418',
    // An extra motion track must now block automatic selection.
    reverse: [
      [321, 3, '      // The approved product encodes the primary video, not every alternate',
        '      // camera angle. Preparation exposes this selection in the batch preview.', '      continue;'],
      [430, 1, '    // mappedStreams already rejects unsupported types and omits alternate video.'],
    ],
  },
  'src/encode-operation.cjs': {
    sha256: '7fd37a67ecdaa58fd3bf14ed2ba6480b7dca6bc3d772c7250d64a1351bf86725',
    // Storage reservation checks moved to their own module.
    reverse: [[21, 1, "const { assertOwnedEvidenceReservation } = require('./operation-storage.cjs');"]],
  },
  'src/operation-family.cjs': {
    sha256: '15a08cd89afeadbae87cbb30b66655f135376289353bbe9382bade91d36aa1c5',
    // The Windows edit path is separate from existing qualification.
    reverse: [[941, 71, 'module.exports = { OperationFamilySelector, WINDOWS_FLAC_RANGE, WINDOWS_LONG_FULL_COPY, WINDOWS_LONG_FULL_COPY_RESOURCE_POLICY,']],
  },
  'src/operation-contract.cjs': {
    sha256: '372a386dae5ab822a97b6a53d8565c3f7a6f5a8e7c7c52066fad62c146059a74',
    // Shared resolution bounds and limits on both coded and display dimensions.
    reverse: [
      [12, 1, "const RESOLUTIONS = ['source', '2160', '1440', '1080', '720'];"],
      [15, 0, 'const BOXES = { 2160: [3840, 2160], 1440: [2560, 1440], 1080: [1920, 1080], 720: [1280, 720] };'],
      [235, 6, '  const factor = compare(factorW, factorH) < 0 ? factorW : factorH;'],
      [248, 1],
    ],
  },
};
for (const [file, [since, expected]] of Object.entries(PROTECTED)) test(file + ' has only the reviewed changes since ' + since, () => {
  const current = fs.readFileSync(path.resolve(__dirname, '..', file));
  const record = REVIEWED[file];
  assert.equal(sha256(current), record.sha256, 'Reviewed source bytes changed');
  const lines = current.toString('utf8').split('\n');
  for (const [at, count, ...original] of [...record.reverse].reverse()) lines.splice(at - 1, count, ...original);
  assert.equal(sha256(lines.join('\n')), expected, 'Unreviewed change outside the listed edits');
});

const COPIED_STREAMS = {
  plain: [],
  metadata: ['a'],
  attachment: ['t'],
  subtitle: ['s'],
  chapters: [],
  combined: ['a', 't', 's'],
};

const ARCHIVE_ADDITIONS = [
  { codec: 'h264', profileId: 'h264-nvidia', label: 'H.264 Archive Quality', quality: 28, tune: 'hq',
    profiles: ['high', 'high10'],
    evidenceNote: 'Ada/Blackwell NVENC quality recipe with HQ and full-resolution multipass. Availability follows this device’s encode/decode check. CQ 28 is an editable starting value.' },
  { codec: 'av1', profileId: 'av1-nvidia', label: 'AV1 Archive Quality', quality: 30, tune: 'uhq',
    evidenceNote: 'Ada/Blackwell NVENC quality recipe with UHQ and full-resolution multipass. Availability follows this device’s encode/decode check. CQ 30 is an editable starting value.' },
];

// Do not pass captured structures to Node's deep-equality assertion printer.
// An unexpected option should report one case and token, regardless of size.
function same(label, actual, expected) {
  if (!isDeepStrictEqual(actual, expected)) assert.fail(label + ' differs');
}

function argvMatches(label, actual, expected) {
  assert(Array.isArray(actual), label + ' is missing its argument array');
  if (isDeepStrictEqual(actual, expected)) return;
  const first = expected.findIndex((word, index) => actual[index] !== word);
  const index = first < 0 ? expected.length : first;
  const display = word => word === undefined ? '<end>' : typeof word === 'string' ? JSON.stringify(word.slice(0, 96)) : '<non-string>';
  assert.fail(label + ' argument ' + index + ' differs. Expected ' + display(expected[index])
    + ', got ' + display(actual[index]) + ' (lengths ' + expected.length + '/' + actual.length + ').');
}

function replaceExpectedSpan(args, oldWords, newWords) {
  const at = args.findIndex((_, index) => oldWords.every((word, offset) => args[index + offset] === word));
  assert(at >= 0, 'The sealed historical command is missing its expected option span');
  return [...args.slice(0, at), ...newWords, ...args.slice(at + oldWords.length)];
}

function streamScopedCopy(args, streams) {
  // 3d9b216 assigns one codec per mapped output stream. This fixture maps
  // at most one audio, one attachment and one subtitle, in source order.
  const encoder = args[args.indexOf('-c:v:0') + 1];
  return replaceExpectedSpan(args, ['-map_chapters', '0', '-c', 'copy', '-c:v:0', encoder],
    ['-map_chapters', '0', '-c:v:0', encoder, ...streams.flatMap(type => ['-c:' + type + ':0', 'copy'])]);
}

function archiveExpectations(hevcCommands) {
  const commands = [], recipes = [];
  for (const addition of ARCHIVE_ADDITIONS) {
    const { codec, profileId, label, quality, tune, profiles, evidenceNote } = addition;
    const id = 'archive-quality-' + codec + '-v1';
    const checks = [];
    for (const [place, bitDepth] of [8, 10].entries()) {
      const [encode, inspect, decode] = hevcCommands.slice(place * 3, place * 3 + 3);
      const output = encode.args.at(-1);
      const updatedOutput = output.replace('archive-quality-hevc-v1', id);
      const renamed = args => args.map(arg => arg === output ? updatedOutput : arg);
      const command = replaceExpectedSpan(encode.args, ['-c:v:0', 'hevc_nvenc'], ['-c:v:0', codec + '_nvenc']);
      const tuned = replaceExpectedSpan(command,
        ['-cq:v:0', '29', '-b:v:0', '0', '-tune:v:0', 'uhq', '-multipass:v:0', 'fullres',
          '-bf:v:0', '4', '-b_ref_mode:v:0', 'each', '-profile:v:0', place ? 'main10' : 'main'],
        ['-cq:v:0', String(quality), '-b:v:0', '0', '-tune:v:0', tune, '-multipass:v:0', 'fullres',
          ...(profiles ? ['-profile:v:0', profiles[place]] : [])]);
      // The new recipes check all 96 frames and their decode without the
      // HEVC-only four-B-frame structural test.
      const inspected = replaceExpectedSpan(inspect.args, ['-show_frames', '-show_entries', 'frame=pict_type'], []);
      commands.push({ ...encode, args: renamed(tuned) }, { ...inspect, args: renamed(inspected) }, { ...decode, args: renamed(decode.args) });
      checks.push({ bitDepth, available: true, reason: null, codec, pixelFormat: place ? 'yuv420p10le' : 'yuv420p', frames: 96 });
    }
    recipes.push({ id, profileId, label, preset: 'p7', quality, evidenceNote,
      available: true, supportedBitDepths: [8, 10], reason: null, checks });
  }
  return { commands, recipes };
}

test('ordinary capture matches the sealed golden plus the reviewed stream-copy and Archive changes', async () => {
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures/ordinary-argv-golden.json'));
  assert.equal(sha256(bytes), 'af1e5a82fe1bd691438979861f7568d60a7bc71a438526191eb8ba7b79330747');
  const { cases: expectedCases, descriptions: expectedRecipes, capabilities: expectedCaps, ...expected } = JSON.parse(bytes);
  const { cases, descriptions, capabilities, ...captured } = await captureOrdinary({ regularWindows: true });
  same('capture version, profiles, HEVC Archive and preferences', captured, expected);

  assert.equal(descriptions.length, expectedRecipes.length);
  for (const [index, recipe] of expectedRecipes.entries()) same('recipe description ' + index, descriptions[index], recipe);
  assert.equal(cases.length, expectedCases.length);
  for (const [index, row] of expectedCases.entries()) {
    const { args: oldArgs, operationArgs: oldPlanArgs, ...golden } = row;
    const { args, operationArgs, ...actual } = cases[index];
    const label = 'case ' + index + ' ' + JSON.stringify([golden.settings, golden.pixelFormat, golden.variant]);
    for (const key of Object.keys(golden)) same(label + ' ' + key, actual[key], golden[key]);
    same(label + ' field set', Object.keys(cases[index]).sort(), Object.keys(row).sort());
    if (oldArgs) {
      const streams = COPIED_STREAMS[golden.variant];
      argvMatches(label + ' argv', args, streamScopedCopy(oldArgs, streams));
      argvMatches(label + ' plan argv', operationArgs, streamScopedCopy(oldPlanArgs, streams));
    }
  }

  same('capability capture fields', Object.keys(capabilities).sort(), Object.keys(expectedCaps).sort());
  // FFmpeg 9.1 needs explicit metadata retention on the verified Windows pair.
  const metadata = [
    'iTunPGAP', 'comment-iTunPGAP-eng', 'iTunSMPB', 'comment-iTunSMPB-eng', 'gapless_playback',
    'iTunNORM', 'comment-iTunNORM-eng', 'encoded_by', 'encoding_tool', 'vendor_id',
    'BPS', 'DURATION', 'NUMBER_OF_BYTES', 'NUMBER_OF_FRAMES',
    '_STATISTICS_TAGS', '_STATISTICS_WRITING_APP', '_STATISTICS_WRITING_DATE_UTC',
    'major_brand', 'minor_version', 'compatible_brands',
  ].flatMap(key => ['-keep_metadata', key]);
  const ordinary = expectedCaps.commands.map(row => {
    if (!row.args.includes('-c:v:0')) return row;
    const args = replaceExpectedSpan(streamScopedCopy(row.args, []), ['-map_chapters', '0'],
      ['-map_chapters', '0', ...metadata]);
    return { ...row, args };
  });
  const added = archiveExpectations(ordinary.slice(-6));
  const commands = [...ordinary, ...added.commands];
  assert.equal(capabilities.commands.length, commands.length);
  for (const [index, row] of commands.entries()) {
    const { args: expectedArgs, ...expectedCommand } = row;
    const { args, ...actualCommand } = capabilities.commands[index];
    same('capability command ' + index + ' fields', actualCommand, expectedCommand);
    argvMatches('capability command ' + index, args, expectedArgs);
  }
  const { recipes: expectedArchive, ...otherCaps } = expectedCaps.result;
  const { recipes, ...actualCaps } = capabilities.result;
  same('capability profiles and runtime versions', actualCaps, otherCaps);
  const allArchive = [...expectedArchive, ...added.recipes];
  assert.equal(recipes.length, allArchive.length);
  for (const [index, recipe] of allArchive.entries()) same('capability recipe ' + recipe.id, recipes[index], recipe);
});
