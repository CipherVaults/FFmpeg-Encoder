'use strict';

// Reviewed finite source-owned routes, not generic codec-table permission.
// Exact reports are retained by run ID. Every new output still requires
// complete collection and independent validation.
// Verification method (record 47 Q2i/Q2o, sections 8-9): every route proves
// essence identity on compressed packets (packet-identity-v1), with compressed-
// domain admission, every NAL and slice header validated, and a bounded start
// and end decode. There is no fixed length or size ceiling. The interior is not
// decoded; complete-native-v1 remains only as internal code for a future route
// that changes packet bytes. Fresh evidence under this method: run c020cf60.
// Matroska->MP4 (record 47 Q2d) is video only: every audio stream must carry a
// current explicit omission, and its evidence is fresh run 838e1196 (VFR, CFR
// and B-frame sources under the 3fa87a3 complete-cadence validator).
// ISOBMFF->MOV (record 47 Q2e) admits only one H.264 video plus one 48 kHz
// stereo AAC-LC track, with no chapters: constant 30/60 fps (fresh run 7a7f87a2)
// or genuinely variable cadence up to 60 fps that stays variable on the output
// (record 47 Q2g, envelope v2, fresh run d252713e).
// MPEG-TS->MP4 (record 47 Q2j) admits one program, one progressive 8-bit 4:2:0
// BT.709 SDR H.264 video and zero or one 48 kHz mono/stereo AAC-LC ADTS track,
// with complete head framing, stable parameters/clocks and no extra streams.
// Source PTS/DTS and A/V offsets stay exact; Annex B/ADTS canonicalisation and
// bounded boundary decodes verify preservation without decoding the interior.
// Fresh run 1865c531 proves A/V, video-only, nonzero start, 20 minutes and the
// two-audio/cut-head refusals. All five earlier routes pass normal run 16477e14.
// Other MOV/TS shapes and HDR remain unqualified.
const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
const { WINDOWS_TWO_AAC } = require('./remux-windows-two-aac.cjs');
const { RESOLVE_TIMECODE_ENVELOPE, RESOLVE_TIMECODE_METHOD } = require('./remux-resolve-consent.cjs');
const { WINDOWS_TIMED_MATROSKA, WINDOWS_RICH_MATROSKA } = require('./remux-windows-chapters.cjs');
const { WINDOWS_ISO_MATROSKA, WINDOWS_ISO_MATROSKA_VIDEO, WINDOWS_ISO_MP4_AAC, WINDOWS_MKV_MP4_VIDEO } = require('./remux-operation.cjs');
const runtimeIdentity = '56006c748ed2ee641597cd57e0874c11a86e52e6f634879afc503adb943f99d6';
const REMUX_POLICIES = Object.freeze([
  { id: 'full-remux-mpegts-mp4-v1', inputFamily: 'mpegts', target: 'mp4', allowAncillary: false,
    sourceEnvelope: 'h264-adts-lc-48k-v1',
    evidenceIds: ['1865c531-2809-4170-870e-29f56dfc97a3:ts-mp4', '1865c531-2809-4170-870e-29f56dfc97a3:ts-video-mp4',
      '1865c531-2809-4170-870e-29f56dfc97a3:ts-offset-mp4', '1865c531-2809-4170-870e-29f56dfc97a3:ts-long-mp4',
      '1865c531-2809-4170-870e-29f56dfc97a3:ts-refused', '1865c531-2809-4170-870e-29f56dfc97a3:ts-refused-cut'] },
  { id: 'full-remux-isobmff-matroska-v1', inputFamily: 'isobmff', target: 'matroska', allowAncillary: false,
    evidenceIds: ['84349ace-ed8c-4a88-a852-9856df0adee4:E-mkv', 'a01184cc-cbf2-40ad-a475-559eb965109c:B-video-mkv',
      'd81cefc5-3b90-49b1-b2e7-5862d3052556:D-mkv', 'c020cf60-8664-483a-918c-e90d9b6dc35d:mp4-mkv'] },
  { id: 'full-remux-isobmff-mp4-v1', inputFamily: 'isobmff', target: 'mp4', allowAncillary: false,
    evidenceIds: ['1acb16cc-6616-434d-a1f8-8a465d436b44:E-mp4', 'b9ec1209-7d3b-4b2c-b4ff-e022fae611d4:A-mp4',
      'c020cf60-8664-483a-918c-e90d9b6dc35d:mp4-mp4', 'c020cf60-8664-483a-918c-e90d9b6dc35d:large-mp4', 'c020cf60-8664-483a-918c-e90d9b6dc35d:cancel-copy', 'c020cf60-8664-483a-918c-e90d9b6dc35d:cancel-verification'] },
  { id: 'full-remux-matroska-matroska-v1', inputFamily: 'matroska', target: 'matroska', allowAncillary: true,
    evidenceIds: ['7d838f1d-dc66-4e0e-8930-2298be77fc17:rich-mkv', '7d838f1d-dc66-4e0e-8930-2298be77fc17:timeline-mkv',
      'a01184cc-cbf2-40ad-a475-559eb965109c:lifecycle', 'c020cf60-8664-483a-918c-e90d9b6dc35d:mkv-mkv'] },
  { id: 'full-remux-matroska-mp4-v1', inputFamily: 'matroska', target: 'mp4', allowAncillary: false, audio: 'explicitly-omitted-only',
    evidenceIds: ['838e1196-80b3-43bf-8bbf-9de3bd4f965a:timeline-video-mp4', '838e1196-80b3-43bf-8bbf-9de3bd4f965a:cfr-video-mp4',
      '838e1196-80b3-43bf-8bbf-9de3bd4f965a:bframe-video-mp4', 'c020cf60-8664-483a-918c-e90d9b6dc35d:mkv-mp4', 'c020cf60-8664-483a-918c-e90d9b6dc35d:timeline-video-mp4',
      'c020cf60-8664-483a-918c-e90d9b6dc35d:cfr-video-mp4', 'c020cf60-8664-483a-918c-e90d9b6dc35d:bframe-video-mp4'] },
  { id: 'full-remux-isobmff-mov-v1', inputFamily: 'isobmff', target: 'mov', allowAncillary: false, sourceEnvelope: 'h264-aac-lc-48k-stereo-v2',
    evidenceIds: ['7a7f87a2-7eb9-4bc5-82d0-f119710e0fb3:mp4-a-mov', '7a7f87a2-7eb9-4bc5-82d0-f119710e0fb3:mov-b-mov',
      '7a7f87a2-7eb9-4bc5-82d0-f119710e0fb3:mp4-c-mov', 'd252713e-6629-4627-a176-1653355a3e23:vfr-mp4-mov',
      'd252713e-6629-4627-a176-1653355a3e23:vfr-mov-mov', 'd252713e-6629-4627-a176-1653355a3e23:cfr-mp4-mov',
      'c020cf60-8664-483a-918c-e90d9b6dc35d:mp4-mov', 'c020cf60-8664-483a-918c-e90d9b6dc35d:vfr-mp4-mov', 'c020cf60-8664-483a-918c-e90d9b6dc35d:vfr-mov-mov', 'c020cf60-8664-483a-918c-e90d9b6dc35d:cfr-mp4-mov'] },
].map(value => Object.freeze({ ...value, runtimeIdentity, allowRotation90: false, verificationMethod: 'packet-identity-v1', evidenceIds: Object.freeze(value.evidenceIds) })));
const REMUX_POLICY_ID = 'full-remux-v6:2026-11-14:packet-identity-transport';
// Fresh regular Windows qualification covers moving CFR H.264/AAC-LC and
// rejects a paired cut before the first IDR. The packet-identity collector
// and exact transport thresholds stay mandatory on every admitted file.
// Lab receipt SHA-256: 80d755b40cb8e0b8d2bd42fd3ba1af194793ce2463127d818edfe44dfa47a364
const REGULAR_WINDOWS_REMUX_POLICY_ID = 'full-remux-windows-9.1-aligned-av1-v1:2027-01-02';
const { OBS_MKV, OBS_METHOD } = require('./remux-obs-copy.cjs');
const { ENVELOPE: OBS_MP4, METHOD: OBS_MP4_METHOD } = require('./remux-obs-mp4.cjs');
// The protected prospective qualification preserved this source shape through
// the actual 9.1 service, complete packet clocks, native controls and PCM.
const OBS_MKV_PROOF = 'obs-mkv-prospective:sha256:9f3d394930b8714398ad86eecee9386c93cb788ddb027bee10b6f839b44c2eac';
const RESOLVE_SIXTY_PROOF = 'resolve-sixty-remux-prospective:sha256:66ba0b7dfe87b8bd5c6c25903ed56c16b48d3bdce900b3c17fd12bcd94b06a16';
const RESOLVE_QUICKTIME_24_PROOF = 'resolve-quicktime24-remux-readback:sha256:e16b08ed6755918bc50a592c94ce4b9c7ac4fd0b89caf4da6c7156547a9b9a4a';
const REGULAR_WINDOWS_REMUX_POLICIES = Object.freeze([Object.freeze({
  ...REMUX_POLICIES[0], id: 'full-remux-mpegts-mp4-windows-9.1-v1', runtimeIdentity: REGULAR_WINDOWS_PAIR,
  evidenceIds: Object.freeze(['6fe624a3-bb17-4e18-94b4-97ad2017515a:moving-h264-aac-ts-seek',
    '6fe624a3-bb17-4e18-94b4-97ad2017515a:mid-gop-refused']),
}), Object.freeze({
  // Regular Windows moving MP4 and QuickTime holdouts cover both source
  // rates, reordered and non-reordered picture clocks, and exact AAC trim.
  id: 'full-remux-iso-matroska-stereo-aac-windows-9.1-v1', inputFamily: 'isobmff', target: 'matroska',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: WINDOWS_ISO_MATROSKA, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['55ec34e4-9b22-4b30-821d-ca18009bd31b:mp4-cfr60-reorder',
    'ea6b3830-ecc6-47db-8477-e2408d13341e:mp4-cfr30-no-reorder',
    'dedaf6c7-e0cd-405d-b6d2-e091db156fe4:mov-cfr60-no-reorder',
    '8160474f-87c3-4af9-a4bf-b90b89c36613:mov-cfr30-reorder']),
}), Object.freeze({
  // Original video-only ISO track map. Omitting an original audio track
  // cannot select this sibling or replace its exact source-cadence proof.
  id: 'full-remux-iso-matroska-video-windows-9.1-v1', inputFamily: 'isobmff', target: 'matroska',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: WINDOWS_ISO_MATROSKA_VIDEO, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['eaf42325-d2d9-4c2e-ba98-7278c18c5170:mp4-cfr30',
    'eaf42325-d2d9-4c2e-ba98-7278c18c5170:mov-cfr60',
    'eaf42325-d2d9-4c2e-ba98-7278c18c5170:mov-cfr30-reordered',
    'eaf42325-d2d9-4c2e-ba98-7278c18c5170:mp4-cfr60-reordered']),
}), Object.freeze({
  // Windows regular 9.1 CFR and VFR probes cover both containers. The
  // native AAC preflight and collector require exact whole source units.
  ...REMUX_POLICIES[5], id: 'full-remux-isobmff-mov-windows-9.1-v1', runtimeIdentity: REGULAR_WINDOWS_PAIR,
  evidenceIds: Object.freeze(['97a7b393-ec54-4646-a7ee-2126c4847401:mov-cfr30',
    '5cb9ce1f-a64a-4484-acc2-7a3795052d41:mp4-cfr60',
    'b1dd8580-bc6b-4e45-87a3-90e48983d7b2:mp4-vfr',
    '21cd1c10-ba7d-4bf4-81bc-95c04bb9389e:mov-vfr']),
}), Object.freeze({
  // Regular Windows service lab SHA-256: 4981224cecee9cc093fa95b35554f28f13946d7f01a6c99c5b9c1f6b8cab460b
  id: 'full-remux-mp3-mp4-windows-9.1-v1', inputFamily: 'mp3', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: 'mpeg1-layer3-untagged-v1', verificationMethod: 'complete-native-v1',
  evidenceIds: Object.freeze(['883d570b-2d2f-43f6-a911-26873be841ef:three-exact-copies',
    '883d570b-2d2f-43f6-a911-26873be841ef:protected-lifecycle']),
}), Object.freeze({
  // The owned service proof covered exact copy, consented 64 ms shift and
  // refusal before Start. Every staged copy still needs a complete witness.
  id: 'full-remux-matroska-mp4-aac-clock-windows-9.1-v1', inputFamily: 'matroska', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  verificationMethod: 'aac-sample-clock-v1',
  evidenceIds: Object.freeze(['fe7617d6-0113-4ab2-9e04-874c3946f56c:exact-copy',
    'fe7617d6-0113-4ab2-9e04-874c3946f56c:explicit-audio-shift',
    'fe7617d6-0113-4ab2-9e04-874c3946f56c:refusals']),
}), Object.freeze({
  // Video-only MP4 is a separate route. Required audio omissions are
  // resolved for the current file before preparing the single video map.
  id: 'full-remux-matroska-mp4-video-windows-9.1-v1', inputFamily: 'matroska', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  audio: 'explicitly-omitted-only', sourceEnvelope: WINDOWS_MKV_MP4_VIDEO, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['6184150d-1068-4bb0-bc5a-bc96195e0f55:video-cfr',
    '6184150d-1068-4bb0-bc5a-bc96195e0f55:video-reordered-one-omission',
    '6184150d-1068-4bb0-bc5a-bc96195e0f55:video-vfr-two-omissions']),
}), Object.freeze({
  id: 'full-remux-isobmff-mp4-two-aac-windows-9.1-v1', inputFamily: 'isobmff', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: WINDOWS_TWO_AAC, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['2a7969b6-f64f-47f9-b302-bdf40e551082:exact-mixed',
    '2a7969b6-f64f-47f9-b302-bdf40e551082:exact-twins',
    'a4e71a9b-880d-4b87-b0d5-40c64805d8ad:service-holdouts-and-refusals']),
}), Object.freeze({
  // Separate finite source shapes. A single AAC track either copies intact
  // or restores its own exact short tail in a separately created stage.
  id: 'full-remux-isobmff-mp4-single-aac-windows-9.1-v1', inputFamily: 'isobmff', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: WINDOWS_ISO_MP4_AAC, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['454b7a9c-9348-4249-a2bb-a5c586b68179:short-tail',
    '4de1bdb5-b811-4007-b342-2ea1a24493a8:full-tail', '4049e815-43ec-4fc2-83ff-10491f1b3738:cancel-during-copy']),
}), Object.freeze({
  id: 'full-remux-isobmff-mp4-resolve-linked-timecode-windows-9.1-v1', inputFamily: 'isobmff', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: RESOLVE_TIMECODE_ENVELOPE, verificationMethod: RESOLVE_TIMECODE_METHOD,
  resolve60EvidenceId: RESOLVE_SIXTY_PROOF, resolve24EvidenceId: RESOLVE_QUICKTIME_24_PROOF,
  evidenceIds: Object.freeze(['2fa68e6b-17c2-4486-b0b8-050565dada7f:protected-full-resolve',
    '2fa68e6b-17c2-4486-b0b8-050565dada7f:current-choice-and-native-copy',
    'cf2f1ede-e1a5-4a29-be27-36b4f22b4ebd:native-volume-refusal-only',
    RESOLVE_SIXTY_PROOF, RESOLVE_QUICKTIME_24_PROOF]),
}), Object.freeze({
  id: 'full-remux-matroska-timed-windows-9.1-v1', inputFamily: 'matroska', target: 'matroska',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: true, allowRotation90: false,
  sourceEnvelope: WINDOWS_TIMED_MATROSKA, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['3b790e0d-1128-4a98-9074-d1821465bf06:two-flat-chapters',
    '61321707-6bee-4e41-95f8-b73c8fbf0e86:regular-flat-chapter-copy',
    '0c164517-9c68-4f72-aeeb-3ed4a003e574:complete-captions-and-refusals']),
}), Object.freeze({
  id: 'full-remux-matroska-combined-windows-9.1-v1', inputFamily: 'matroska', target: 'matroska',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: true, allowRotation90: false,
  sourceEnvelope: WINDOWS_RICH_MATROSKA, verificationMethod: 'packet-identity-v1',
  evidenceIds: Object.freeze(['f6de8b24-0a5e-4dbb-ae9d-145b75ce87a8:protected-combined-lab']),
}), Object.freeze({
  id: 'full-remux-matroska-obs-hevc-aac-windows-9.1-v1', inputFamily: 'matroska', target: 'matroska',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: OBS_MKV, verificationMethod: OBS_METHOD, evidenceIds: Object.freeze([OBS_MKV_PROOF]),
}), Object.freeze({
  // The two terminal-tail reports cover normal service Prepare, Start and
  // publication. The earlier component proofs retain the sub-frame cases.
  id: 'full-remux-matroska-obs-hevc-aac-mp4-windows-9.1-v2', inputFamily: 'matroska', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: OBS_MP4, verificationMethod: OBS_MP4_METHOD,
  obsLongEvidenceId: 'obs-mp4-paged-36m:sha256:d406132389c558a6ecc8832e08983a648b99f50358cd937b7e407b55ad598a76',
  evidenceIds: Object.freeze([
    'obs-mp4-terminal-tail-short-min:sha256:7a899e4bdf084556847d0e4cf655a49df70a61597896c240cc2c46f69b79e920',
    'obs-mp4-terminal-tail-short-max:sha256:8a17118dccbf1bb542610ac5fec3aa2f3e929cb6c9dba324bda3ff8323c2d9fc',
    'obs-mp4-component:sha256:c8f775ae9d48b963425d1b982600d222459d97355e3c770b07db44dfa0f970e3',
    'obs-mp4-component:sha256:8a599d025adfffea5baf2294830d9db49d981243b10b221176718f10c9d70082',
    'obs-mp4-paged-36m:sha256:d406132389c558a6ecc8832e08983a648b99f50358cd937b7e407b55ad598a76',
  ]),
}), Object.freeze({
  // Separate aligned AV1 observations. A complete coded and decoded check
  // still has to establish each individual copy before the final save.
  id: 'full-remux-matroska-av1-aac-mp4-windows-9.1-v1', inputFamily: 'matroska', target: 'mp4',
  runtimeIdentity: REGULAR_WINDOWS_PAIR, allowAncillary: false, allowRotation90: false,
  sourceEnvelope: 'av1-sdr-aac-aligned-windows-v1', verificationMethod: 'aac-sample-clock-v1',
  evidenceIds: Object.freeze(['av1-aac-aligned-copy:sha256:d48e6004ac357f4258359975bb48f9def7ec94d655e422b8db565d650ee442c8']),
})]);

module.exports = { REMUX_POLICIES, REMUX_POLICY_ID, REGULAR_WINDOWS_REMUX_POLICIES, REGULAR_WINDOWS_REMUX_POLICY_ID };
