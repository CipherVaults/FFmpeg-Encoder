'use strict';

// PROPOSAL: root fills exact final raw32-path pins and amendment only after
// final affected checks. Nulls deliberately keep this route suspended.
const { verifySourceCatalogSeals } = require('./source-catalog-seals.cjs');
const { ENCODE_PRESERVATION_PRODUCER_PATHS } = require('./encode-preservation-producers.cjs');
const PRODUCERS = Object.freeze({
  "main.js": "a4e86ed97db88cc9c6f31a0ec4bbe1a606f3b977c794e410e801243133bcc515",
  "package.json": "b5678dc133c1e5fb8da250bfe828c9da55f50d89dac3728af1f0870693e69a82",
  "preload.js": "c7794718f3f33acee3f1e84c27e6d55c9e64062bc2e85c396387c39dc7a6a763",
  "resources/candidate-binary-manifest.json": "79ed7d063dc57480e065c86795dd14af11c179d9a377ef0fa0e47beab8339e3a",
  "src/candidate-runtime.cjs": "9566a7691feab7cb65f5c739a723f99c48833064aea2edfe8cf410cc5dc0d712",
  "src/diagnostics.cjs": "89f7506b549b31ecb0ad4d323619a95ecb28e5c6af0d619e97866932dbc4cf71",
  "src/encode-operation.cjs": "d78f98d00abb55c507c6996d0a0c064af757efdc4ee27929a80739c2a6ea5355",
  "src/encode-preservation-producers.cjs": "0fd773d1bb0c0fab1af9d28861d80107e5e34809d7f3057467882d83f6f0de76",
  "src/encode-preservation-workspace.cjs": "30031b818ca362ea71c79a4cab6b6038e3b29ecaa5bc8efef00ce5fa5017bda9",
  "src/encode-preservation.cjs": "7de7fde7f20544f6b8480ca14b275865694163d3ed5608891c91c2be7aaabab4",
  "src/encoder-service.cjs": "502204afeaf5d3d1f8a52dafa4449db1a04466d9167753d5a796c25838e7c594",
  "src/inspection-cache.cjs": "a8df2a0b65a4c4117e1efb903710ff159335424d4f3645adb53b99b278e55de1",
  "src/inspection.cjs": "4c28fbb010bef08ea17a0a61dce4877c8d0bf1d6fa6acfa570576608e5f1983a",
  "src/ipc.cjs": "7afd3fa18fb32ff61e108d41cde874c06baf5e30e2e8742c86692f4669c45009",
  "src/local-protocol.cjs": "4bfd2c041224594d3f67e766e73bb692fc4345bc449193fdecc6b40dca1fc08b",
  "src/media-evidence.cjs": "102de80ca6e3e4509448e015d2012bed7025502584e2f934ae2dbe2dfad19502",
  "src/media.cjs": "4aaf7227e43b8ba10134fa1e34d15be7362eb5195d001eb1cfc629b66c677e66",
  "src/operation-contract.cjs": "dc01350dc18d1cbcdfd68f0b2c83cd43f7879d7eb8bc3b497d57a73d1eb1d0ba",
  "src/operation-controls.cjs": "bd0977641d5fe62b182a70e58d9f89a69f4af4564daeea0c616dcb066238f59f",
  "src/operation-draft.cjs": "9c4a25e65021be52bff887830a5cbdf5db07c03720be69b0352020437707251a",
  "src/operation-names.cjs": "185a019d034db77c0e6c4f06ffc7a4d32817296cf394f1fe6b8ede383977e56c",
  "src/operation-runtime.cjs": "004b626e311a8bfbde8eec437eeccbb939929124637dd9d950bfb4f0569a9c52",
  "src/output-access.cjs": "52e5ab6793ce5ea493fcc922d49dad3d25202cff50aaaca953a919bb5b1d8d0c",
  "src/outputs.cjs": "308ba5c1dca459bfa4c6615e970e7c3d61b85bc82eb9e162735d900f73d31a02",
  "src/process-runner.cjs": "9c9a6d0c1b541d8d6f044e8665dad7846f98b16a0975aaa0e19533a49ba2828f",
  "src/provenance.cjs": "7ab92ac9171359daa525cc1579d3fd6baaac4008e389af757216d73e2e78f3e4",
  "src/source-catalog-seals.cjs": "87bfdd9f0f72a3d3c124a3f1befc8fe07a26daa727c18ba1c2fd77573c9404e7",
  "src/source-identity.cjs": "fe6f73342936aa70ed6bbda98348da6fb892d05ddb566ee6d1664ba3f38e42bd",
  "src/storage-eligibility.cjs": "a03a88ed0820beb807719d0e92ddbd761932efa8a11e9891cc6893902f930196",
  "ui/index.html": "a7a46ad1d79a1849b5276ca3157f497232e917157b571357276c7683dfbf6515",
  "ui/renderer.js": "aced0feda9d495fb96c1eb1893172c7bfef1604741b77ac3a277ce50d1f3c159",
  "ui/styles.css": "de2385747a5e3909dc80e638674e031215c9e5f8db5523bd9a4b8a12b9ac2dd5"
});
const REPORT = '5f66a152788f7db1ae27801d0b7a49dbf2779d9156d3258c9ea9c7aab0d1e0a2';
const RUNTIME = '56006c748ed2ee641597cd57e0874c11a86e52e6f634879afc503adb943f99d6';
const MAINTENANCE_EVIDENCE = '47196cf04b9d6c4cdf7fc1c897042d2ae171f716a39927bf75e0721845b2b836';
const MAINTENANCE_REVIEW = '0013eab1bc9974363a914a9354c2e442cb3b40325e36b53becea1bc014858c72';
function loadEncodePreservationPolicies() {
  return Object.freeze(typeof MAINTENANCE_EVIDENCE === 'string' && /^[a-f0-9]{64}$/.test(MAINTENANCE_EVIDENCE)
    && JSON.stringify(Object.keys(PRODUCERS).sort()) === JSON.stringify(ENCODE_PRESERVATION_PRODUCER_PATHS)
    && verifySourceCatalogSeals(PRODUCERS) ? [Object.freeze({
      id:'full-encode-linked-tmcd-v1',sourceClass:'mov-av1-main8-1080p60-bt709-aac48-stereo-linked-tmcd-v1',runtimeIdentity:RUNTIME,
      evidenceIds:Object.freeze(['full-encode-tmcd:sha256:'+REPORT,
        'full-encode-qualification-maintenance:sha256:'+MAINTENANCE_EVIDENCE,
        'full-encode-maintenance-independent-review:sha256:'+MAINTENANCE_REVIEW]),
    })] : []);
}
const ENCODE_PRESERVATION_POLICIES = loadEncodePreservationPolicies();
const ENCODE_PRESERVATION_POLICY_ID = 'full-encode-tmcd-preservation-v1:sha256:'+REPORT+':maintenance:'+(MAINTENANCE_EVIDENCE || 'unqualified');
// The historical AV1 pins above remain separate from this regular Windows
// HEVC policy. Reject source drift before offering the timed-track choice.
const RESOLVE_PRODUCERS = Object.freeze({
  "main.js": "c7c38c3c472f1f0db1904092838bd6f0a721618d31abb1bc2cd0f8f8363dceac",
  "package.json": "b5678dc133c1e5fb8da250bfe828c9da55f50d89dac3728af1f0870693e69a82",
  "preload.js": "a72fef5987b7f9d21bc0828d9cb0c47ac90ce5341edb304d54d22df5a3ed8cac",
  "src/candidate-runtime.cjs": "92b8b5169302bfe0225ea5d5ca4802cec62c239b367605ce6f400f19eb0b50a9",
  "src/container-clock.cjs": "0d573c1aa622a8838adba224026cc1119120963924e5abdbc62595cb2f9d95e7",
  "src/diagnostics.cjs": "614c6554b038384d83f82953ec86a2d789f56c6d313b5c1fab05c2d14c37bc6e",
  "src/encode-operation.cjs": "e85e1bfcadc891182e9a8145df847b46acb4790737cb1b92c2c59a7ad375d07c",
  "src/encode-preservation-producers.cjs": "0fd773d1bb0c0fab1af9d28861d80107e5e34809d7f3057467882d83f6f0de76",
  "src/encode-preservation-workspace.cjs": "9559d7748d80e005169f451bddd5536a5102945cc43e99db9f7dc3e3b4ccf22a",
  "src/encode-preservation.cjs": "d084a290ce4e1605fa1628731d756599e3a8736ec6f776e99b0a1d7b7992324f",
  "src/encode-resolve-color.cjs": "1ec205dcb9d9c8647cde4c00854e5e985be2296b6d764b2a3967e0e82071b274",
  "src/encoder-service.cjs": "888243214c70f9e158d1757e413ecc92a623fae2ff301789c82d36ccc3eeb268",
  "src/inspection-cache.cjs": "b95d74134e14e08343ddfbe901e3e13bb8ebeb6d02189da9454d51a9490bb17f",
  "src/inspection.cjs": "c21b94fb7a27b0617c67c00c39f64283d1dd1e9d0fc857e6c0a3768bf3d97ca6",
  "src/ipc.cjs": "acac7afb9630c0aa2982d1d6fb784def2fcc246bd546a6fba9cb9ef22d76296e",
  "src/local-protocol.cjs": "b9d03e5b3be1687a39da520bf6421de26cc64478ef40f2e6db791e4a66a759cf",
  "src/media-evidence.cjs": "102de80ca6e3e4509448e015d2012bed7025502584e2f934ae2dbe2dfad19502",
  "src/media.cjs": "d11d4030e2148dca3d2ac50a146b853ac7e7078acf80fd494fb15d51612c44e6",
  "src/operation-contract.cjs": "e87c0bd40a27e9bc4309cfff489a3270899edc6505face10a9c4461272bb343d",
  "src/operation-chapter-probe.cjs": "482f5397039afe3956cbcb903c8a827208465f719012e37a58a70b19a53a1fc2",
  "src/operation-chapter-range.cjs": "c23063a5965a3a8db6caeed864836a62c0edb7858cbd6627913bb4433401d9ed",
  "src/operation-chapters.cjs": "b2c5ac0491cca29ea129966812b388bf2c2fa0046e97065bf2e1e2f66e277696",
  "src/operation-aac-range-source.cjs": "02b035bfe047ec99026b8658582d8700ab346e04706f1e6cecb7c6ef05f45f26",
  "src/operation-packet-range.cjs": "4c32b522832308c35a58ecbe9ae5b888544f28795a8ec9b20d6efde02ba53763",
  "src/operation-family.cjs": "15dddaf33a30a4f24b6200682a57c8fae1a48792dc5216e636ecf12d2e1a9c3a",
  "src/operation-controls.cjs": "a549ebd4d48b4cbc4621bd640858df2a3de3ae7de6b19e0645e9cfa0bf2f6208",
  "src/operation-draft.cjs": "9c4a25e65021be52bff887830a5cbdf5db07c03720be69b0352020437707251a",
  "src/operation-evidence.cjs": "9916a4d88a39f28390b21cdab8854e9e4d96c003065c186d848439cc97515c7b",
  "src/operation-names.cjs": "185a019d034db77c0e6c4f06ffc7a4d32817296cf394f1fe6b8ede383977e56c",
  "src/operation-runtime.cjs": "c36afde86f4a1ff4c685d2e951e1498e783081a547c41b019d49b4af1333008c",
  "src/output-access.cjs": "52e5ab6793ce5ea493fcc922d49dad3d25202cff50aaaca953a919bb5b1d8d0c",
  "src/outputs.cjs": "ca628313e864121f6da4b46c23cf8f541d6f971cb98410d736c8229ef356838b",
  "src/process-runner.cjs": "8c2395eb2e2d7d32d8c11e756e3762d3ce04c926185b4b66d6b89df2f587af1f",
  "src/provenance.cjs": "3fcce843cbc995086adda7b45444c23acedce9d54813c01b92123d97cfcff894",
  "src/regular-windows-runtime.cjs": "6a4ff865f95b55b4afeeccc85781c1c213121f94c3bffdb23deff5a811d4fe76",
  "src/remux-ebml-reader.cjs": "3d75bb67e8e7f12942ce007e175e71553632351d1545c3250bbc34f2453b9f6e",
  "src/remux-native-inventory.cjs": "b98c0bbd232c6581cfaff9fd6579a2094baf7d0b48842a1a27910b32e45c5fa2",
  "src/remux-native-reader.cjs": "cc8fcbc03c2cb862d2cf4da765a27fcaeba276ba041ad19b35fdbbaf91ec4767",
  "src/source-catalog-seals.cjs": "aa68184c5290a1481b0b27ba2207a29bcd407b42788fc72cc930f8662dfe7eda",
  "src/source-identity.cjs": "fe6f73342936aa70ed6bbda98348da6fb892d05ddb566ee6d1664ba3f38e42bd",
  "src/storage-eligibility.cjs": "a03a88ed0820beb807719d0e92ddbd761932efa8a11e9891cc6893902f930196",
  "ui/index.html": "62cbd8c1a1eb7f98114d0c42ec402e584d513070c4dfc30da729d78eca2b59a1",
  "ui/renderer.js": "bc9bcfa8306b0e4876d62b8fa5eed0de0fc305c34d8ce7136919bbd3ff6ffaed",
  "ui/styles.css": "28f3bee9d75772035c06ad0b717174b7ed38ff31318a57993ed03f4745302f5a",
  "src/batch-result-history.cjs": "b4ad8a9f5393b985ccd6bb9048ab576e7de1d5a63abc8eafaf685a9c29e2f944",
  "src/capabilities.cjs": "7fa55d1dbdcf25352bf1fc686b31ce4a407feba78f596a61c900b41cdf984ca4",
  "src/workbench-intake.cjs": "f34756d8aa3496c10bae667f0ff590e50b4fa6bc57a38744f452439bd5a076fd",
  "src/workspace-coordinator.cjs": "e8224e1e95fd58699ea373d7b948b089e5df9c7bb61aa57c53f8335b70ca3ddf",
  "src/workspace-storage-monitor.cjs": "103f42d77be3ec6fcbeba325f7a8fcf64792c5a7c9bc97981b8cb9f7dde9437c",
  "src/workspace-tool-pool.cjs": "88d721479c8bbf7caa78c9a4694a7d68917f16cb1bbf296028b7d46e25e0b716",
  "src/workspace-capacity.cjs": "2096a0f9485695dc82a10212c40de01b8a1282269416ab30638183a8796b8eb1",
  "src/language-settings.cjs": "8f3d70a82364685677ab815ba55a3e951c8ad285ae36b0df12539b4534210905",
  "ui/locale.js": "2546b5a735dfd70eb43058fca15070fdadd728279783d4509839a2b3e95c93a5",
  "ui/locale-catalog.js": "e44bfc5dad0f629c8dfef6338bb017540ddb801e568fc8691980519a15f34373"
});
const RESOLVE_PROOF = '875d0496802201dfad57939cdf4c8167386ce2ed7bded91d2373f1ab220ea90f';
// The shared service's pre-queue Remux change was independently reviewed and
// the short Resolve Encode was requalified on the exact new service bytes.
const RESOLVE_ENCODE_MAINTENANCE = '310ed43e931e463686b440433725091701279df295e894b865e3b3b4105cff87';
const RESOLVE_ISO_READER_MAINTENANCE = 'd8db8b4b222ac855503eebcfaa11fcea72ab4df9c6a6c2fa90ff7e0a4a3dcf5e';
const RESOLVE_Q04_MAINTENANCE = 'cf29497f2f469dd9e97945fb80456cb2c574106b2903367cc6dcc8830c308511';
const RESOLVE_INSPECTION_MAINTENANCE = '1651a035886d84bbaf4bd280e4f0dc35b21b4482f7642a2d66f90e40dc1ee94d';
const RESOLVE_Q06_MAINTENANCE = '8d3a550d37c20f63ab74cfda87e97f25c1c09caff9b842401ab1b0d7a314a8e6';
const RESOLVE_Q06_FLAC_MAINTENANCE = '980d90e903a6172815a1e6595f2d538c3b8c8ab4179b2b4400ea5186b4a24bab';
const RESOLVE_REMUX_SIXTY_MAINTENANCE = '88b975ef6ae8a59bfb5ad6ff74a58eb9764f498f2fcd3ff95959d5da3e2c2c6d';
const RESOLVE_ASSEMBLED_MAINTENANCE = 'd2c7449e97b0810c88e0b2d414053a85b74df278715dc456fe27f5341371f687';
// Source-only review of the ARIA panel roles and labels. Earlier media evidence is unchanged.
const RESOLVE_ACCESSIBLE_PANEL_MAINTENANCE = '2b3e2bfca863ca73f6ef682f74d0deca006a91f4d52832b104b841d997196e25';
const RESOLVE_ENCODE_PRESERVATION_POLICY_ID = 'regular-windows-9.1-resolve-color-v2:workbench-sha256:'
  + RESOLVE_ASSEMBLED_MAINTENANCE;

// Only an independently verified packaged artifact can justify filling this reviewed source slot.
const RESOLVE_PACKAGED_APPROVAL = Object.freeze({
  "schema": 1,
  "sourcePinsSha256": "5fc935e93b9f70afedf3e3cc0b6a4e55175e4140eb39ab3f12e0dedca3fe0804",
  "packagedManifestSha256": "eb67dd10b8008b6c78558c69643877aa673e3bc1e2be3d1a7222375c8c3befd3",
  "packagedReaderSha256": "2da1498885beab85cf07e99252fdeeb10ee1ca2a5b2f267f1e1306f8f307efd5",
  "projectionSha256": "11dc37283b211a673bce3226dc3d8a661651e5bcfc3a18cac20ead5b1ce07ae2",
  "policyIdentity": "regular-windows-9.1-resolve-color-v2:workbench-sha256:d2c7449e97b0810c88e0b2d414053a85b74df278715dc456fe27f5341371f687",
  "electronVersion": "44.7.0",
  "runtimeIdentity": "faea502a4addd1dde4b74f1a63ae454d3615c7c04fac7d9b20b85a77c74b5590",
  "packagedEvidenceSha256": "1305b79630949df84d68c78a5ecaf35359aa80148b11dece8e31f124574af62c"
});

function loadResolveEncodePolicies() {
  const electronMain = process.type === 'browser' && Boolean(process.versions.electron);
  let app;
  if (electronMain) {
    try { app = require('electron').app; } catch { return Object.freeze([]); }
    if (typeof app?.isPackaged !== 'boolean') return Object.freeze([]);
  }
  const packaged = app?.isPackaged === true;
  const { REGULAR_WINDOWS_PAIR } = require('./regular-windows-runtime.cjs');
  if (packaged) {
    if (process.platform !== 'win32' || process.arch !== 'x64' || !RESOLVE_PACKAGED_APPROVAL) return Object.freeze([]);
    try {
      const { readPackagedResolve } = require('./packaged-resolve-projection.cjs');
      if (!readPackagedResolve({
        sourcePins: RESOLVE_PRODUCERS, approval: RESOLVE_PACKAGED_APPROVAL, resourcesPath: process.resourcesPath,
        electronVersion: process.versions.electron, runtimeIdentity: REGULAR_WINDOWS_PAIR,
        policyIdentity: RESOLVE_ENCODE_PRESERVATION_POLICY_ID,
      }, app)) return Object.freeze([]);
    } catch { return Object.freeze([]); }
  } else if (!verifySourceCatalogSeals(RESOLVE_PRODUCERS)) return Object.freeze([]);
  const { RESOLVE_SOURCE_CLASS } = require('./encode-resolve-color.cjs');
  return Object.freeze([Object.freeze({
    id: 'regular-windows-resolve-hvc1-linked-timecode-v1',
    sourceClass: RESOLVE_SOURCE_CLASS,
    runtimeIdentity: REGULAR_WINDOWS_PAIR,
    evidenceIds: Object.freeze(['resolve-owned-full:sha256:' + RESOLVE_PROOF, 'resolve-encode-maintenance:sha256:' + RESOLVE_ENCODE_MAINTENANCE,
      'resolve-iso-reader-maintenance:sha256:' + RESOLVE_ISO_READER_MAINTENANCE,
      'resolve-q04-maintenance:sha256:' + RESOLVE_Q04_MAINTENANCE,
      'resolve-inspection-maintenance:sha256:' + RESOLVE_INSPECTION_MAINTENANCE,
      'resolve-q06-maintenance:sha256:' + RESOLVE_Q06_MAINTENANCE,
      'resolve-q06-flac-maintenance:sha256:' + RESOLVE_Q06_FLAC_MAINTENANCE,
      'resolve-remux-sixty-maintenance:sha256:' + RESOLVE_REMUX_SIXTY_MAINTENANCE,
      'resolve-assembled-workbench:sha256:' + RESOLVE_ASSEMBLED_MAINTENANCE,
      'resolve-accessible-panel-source-review:sha256:' + RESOLVE_ACCESSIBLE_PANEL_MAINTENANCE,
      ...(packaged ? ['resolve-packaged:sha256:' + RESOLVE_PACKAGED_APPROVAL.packagedEvidenceSha256] : [])]),
  })]);
}

module.exports = { ENCODE_PRESERVATION_POLICIES, ENCODE_PRESERVATION_POLICY_ID, loadEncodePreservationPolicies,
  RESOLVE_ENCODE_PRESERVATION_POLICY_ID, loadResolveEncodePolicies };
