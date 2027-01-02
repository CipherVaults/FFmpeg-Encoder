'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { appFiles } = require('../scripts/build-portable.cjs');
const { validatePlan } = require('../scripts/build-linux-inert-package.cjs');
const plan = require('../resources/linux-inert-package-plan.json');
const root = path.resolve(__dirname, '..');
const catalogues = new Map([
  ['src/operation-catalog.cjs', 'fc1465cb145c974df0aab859cd467e2b1527ffc555b42828839db127d188b032'],
  ['src/remux-catalog.cjs', '7a56d8a6b7dce0641b12c4093dc91fa6410baa688e63965b0010138bdb36ed53'],
]);

for (const source of catalogues.keys()) {
  test(source + ' is copied application source, without private evidence path comments', () => {
    assert.ok(appFiles(root).includes(source), 'Windows source inventory must actually include this catalogue');
    const rows = plan.files.filter(row => row.root === 'source' && row.source === source);
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal(row.target, 'electron/resources/app/' + source);
    const bytes = fs.readFileSync(path.join(root, source));
    assert.equal(row.bytes, bytes.length);
    assert.equal(row.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(/(?:^|[\s'"])artifacts[/\\]/m.test(bytes.toString('utf8')), false,
      'Copied catalogue source must not name a private evidence location');
  });
}

test('pathless catalogue comments do not change policy, evidence IDs, device bindings or freezing', () => {
  for (const [source, expected] of catalogues) {
    const value = require(path.join(root, source));
    let priorCatalogue = value;
    if (source === 'src/remux-catalog.cjs') {
      const { OBS_MKV, OBS_METHOD } = require('../src/remux-obs-copy.cjs');
      const { ENVELOPE: obsMp4Envelope, METHOD: obsMp4Method } = require('../src/remux-obs-mp4.cjs');
      const av1 = value.REGULAR_WINDOWS_REMUX_POLICIES.filter(row => row.sourceEnvelope === 'av1-sdr-aac-aligned-windows-v1');
      assert.equal(av1.length, 1);
      assert.equal(av1[0].verificationMethod, 'aac-sample-clock-v1');
      assert.deepEqual(av1[0].evidenceIds, ['av1-aac-aligned-copy:sha256:d48e6004ac357f4258359975bb48f9def7ec94d655e422b8db565d650ee442c8']);
      assert.equal(value.REGULAR_WINDOWS_REMUX_POLICY_ID, 'full-remux-windows-9.1-aligned-av1-v1:2027-01-02');
      const rows = value.REGULAR_WINDOWS_REMUX_POLICIES.filter(row => row !== av1[0]);
      const beforeAv1 = { ...value, REGULAR_WINDOWS_REMUX_POLICIES:rows,
        REGULAR_WINDOWS_REMUX_POLICY_ID:'full-remux-windows-9.1-obs-mp4-terminal-tail-v2:2026-12-02' };
      assert.equal(createHash('sha256').update(JSON.stringify(beforeAv1)).digest('hex'),
        '7ee0fbc75779e77ac76b9f727e5e08286a4862e32e0412a7ceff3a8bd165de6a');
      const obs = rows.filter(row => row.sourceEnvelope === OBS_MKV);
      assert.equal(obs.length, 1);
      assert.equal(obs[0].verificationMethod, OBS_METHOD);
      assert.equal(obs[0].target, 'matroska');
      const obsMp4Rows = rows.filter(row => row.sourceEnvelope === obsMp4Envelope);
      assert.equal(obsMp4Rows.length, 1);
      assert.equal(obsMp4Rows[0].verificationMethod, obsMp4Method);
      assert.equal(obsMp4Rows[0].inputFamily, 'matroska');
      assert.equal(obsMp4Rows[0].target, 'mp4');
      const previousObsEvidence = [
        'obs-mp4-component:sha256:c8f775ae9d48b963425d1b982600d222459d97355e3c770b07db44dfa0f970e3',
        'obs-mp4-component:sha256:8a599d025adfffea5baf2294830d9db49d981243b10b221176718f10c9d70082',
      ];
      const terminalTailObsEvidence = [
        'obs-mp4-terminal-tail-short-min:sha256:7a899e4bdf084556847d0e4cf655a49df70a61597896c240cc2c46f69b79e920',
        'obs-mp4-terminal-tail-short-max:sha256:8a17118dccbf1bb542610ac5fec3aa2f3e929cb6c9dba324bda3ff8323c2d9fc',
        ...previousObsEvidence,
      ];
      const obsLongEvidence = 'obs-mp4-paged-36m:sha256:d406132389c558a6ecc8832e08983a648b99f50358cd937b7e407b55ad598a76';
      assert.equal(obsMp4Rows[0].obsLongEvidenceId, obsLongEvidence);
      assert.deepEqual(obsMp4Rows[0].evidenceIds, [...terminalTailObsEvidence, obsLongEvidence]);
      assert.equal(obsMp4Rows[0].id, 'full-remux-matroska-obs-hevc-aac-mp4-windows-9.1-v2');
      assert.equal(beforeAv1.REGULAR_WINDOWS_REMUX_POLICY_ID, 'full-remux-windows-9.1-obs-mp4-terminal-tail-v2:2026-12-02');
      const { obsLongEvidenceId, ...shortObsRow } = obsMp4Rows[0];
      assert.equal(obsLongEvidenceId, obsLongEvidence);
      const previousTerminalTailCatalogue = { ...beforeAv1,
        REGULAR_WINDOWS_REMUX_POLICIES: rows.map(row => row === obsMp4Rows[0]
          ? { ...shortObsRow, evidenceIds: terminalTailObsEvidence } : row),
      };
      assert.equal(createHash('sha256').update(JSON.stringify(previousTerminalTailCatalogue)).digest('hex'),
        '8548205da8153e8f63b7d16378ab433430440939456904814064fb0fd73638c3');
      const previousObsRow = { ...shortObsRow, id: 'full-remux-matroska-obs-hevc-aac-mp4-windows-9.1-prospect-v1',
        evidenceIds: previousObsEvidence };
      const previousWindowsCatalogue = { ...value,
        REGULAR_WINDOWS_REMUX_POLICIES: rows.map(row => row === obsMp4Rows[0] ? previousObsRow : row),
        REGULAR_WINDOWS_REMUX_POLICY_ID: 'full-remux-windows-9.1-obs-mp4-prospect:2026-12-02',
      };
      assert.equal(createHash('sha256').update(JSON.stringify(previousWindowsCatalogue)).digest('hex'),
        '694a4b952d0cf9c5aa296e72e079e23037367a70e740f5366345a41bb16f1a0a');
      const quicktime = rows.filter(row => Object.hasOwn(row, 'resolve24EvidenceId'));
      assert.equal(quicktime.length, 1);
      assert.equal(quicktime[0].inputFamily, 'isobmff');
      assert.equal(quicktime[0].target, 'mp4');
      assert.ok(quicktime[0].evidenceIds.includes(quicktime[0].resolve24EvidenceId));
      assert.notEqual(quicktime[0].resolve24EvidenceId, quicktime[0].resolve60EvidenceId);
      const predecessorRows = rows.filter(row => row !== obs[0] && row !== obsMp4Rows[0]).map(row => {
        if (row !== quicktime[0]) return row;
        const { resolve24EvidenceId, ...predecessor } = row;
        return { ...predecessor, evidenceIds: row.evidenceIds.filter(id => id !== resolve24EvidenceId) };
      });
      priorCatalogue = { ...value,
        REGULAR_WINDOWS_REMUX_POLICIES: predecessorRows,
        REGULAR_WINDOWS_REMUX_POLICY_ID: 'full-remux-windows-9.1-v13:2026-11-30:resolve-linked-timecode-60fps',
      };
    }
    assert.equal(createHash('sha256').update(JSON.stringify(priorCatalogue)).digest('hex'), expected);
    for (const rows of Object.values(value).filter(Array.isArray)) {
      assert.ok(Object.isFrozen(rows));
      assert.ok(rows.every(row => Object.isFrozen(row) && Object.isFrozen(row.evidenceIds)));
    }
  }
  const { REMUX_POLICIES, REMUX_POLICY_ID } = require('../src/remux-catalog.cjs');
  const legacy = { REMUX_POLICIES, REMUX_POLICY_ID };
  assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),
    '3aaa18c80349b3b9c98cfac165eb63d782c8a6b264e94ff3f71169e976394fac');
});

test('catalogue source inventory remains an inert Linux plan; the historical calibration CLI is not app source', () => {
  assert.ok(validatePlan(plan) > 0);
  const calibration = 'scripts/v07-sdr-flac-range-calibration.cjs';
  assert.equal(appFiles(root).includes(calibration), false);
  assert.equal(plan.files.filter(row => row.root === 'source' && row.source === calibration).length, 0);
});
