'use strict';

// Historical AV1 policy. Its exact inputs differ from the regular Windows
// runtime and remain suspended. Resolve below has a separate review.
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
// Beta 3 adds the desktop controls and the readers and services used by this
// path. The earlier manifest is retained as a negative fixture in tests.
const RESOLVE_PRODUCERS = Object.freeze({
  "main.js": "82ea40db44b75ef82377c4ca8019e5222cef32b54e7bb7b1e7138f510b968305",
  "package.json": "551d1abefba9c49b826dbe06bfa9ff854e98d7f81cbe8011a2b8fe8be5aa6975",
  "preload.js": "254c70e51868d79eb9cdeaabb4ecc08e7f6ac4d6596ebd53ba7291a849426d70",
  "src/app-settings.cjs": "f1ac0fe1992b774023f41e788e55ed9318a97f881474fc1cee63b89c3d93842a",
  "src/appearance.cjs": "347256ccd22461af7daf801185fd6b39aca187044e2de3de2038d36821e37958",
  "src/backend-adapters.cjs": "7fbd1b2df2a0261e9d9b0457d224c4c3c77bfd2a4e16b497f8fb339d542847aa",
  "src/batch-result-history.cjs": "a1e201a6dbdc14d974b05a6a101f7eeeb3c2307f325f6509efdb4971c9cb1dd6",
  "src/candidate-runtime.cjs": "92b8b5169302bfe0225ea5d5ca4802cec62c239b367605ce6f400f19eb0b50a9",
  "src/capabilities.cjs": "7fa55d1dbdcf25352bf1fc686b31ce4a407feba78f596a61c900b41cdf984ca4",
  "src/container-clock.cjs": "6c85d82a507d83cb379ca85cd07454f6614c5277807f73cf1326e45681ad51e9",
  "src/diagnostics.cjs": "95dcc138e4420d9b6443da7a62682eed66f7ef630485a3bad45925b16932c8e0",
  "src/encode-operation.cjs": "7fd37a67ecdaa58fd3bf14ed2ba6480b7dca6bc3d772c7250d64a1351bf86725",
  "src/encode-preservation-producers.cjs": "0fd773d1bb0c0fab1af9d28861d80107e5e34809d7f3057467882d83f6f0de76",
  "src/encode-preservation-workspace.cjs": "9559d7748d80e005169f451bddd5536a5102945cc43e99db9f7dc3e3b4ccf22a",
  "src/encode-preservation.cjs": "5d0652bd50ea94eb31bcc8cf069d568d1a0aa2f2f619890f4872f23eb19fea23",
  "src/encode-resolve-color.cjs": "1ec205dcb9d9c8647cde4c00854e5e985be2296b6d764b2a3967e0e82071b274",
  "src/encoder-catalog.cjs": "1fd039577d83fbb35c8424d098fa06056822f538ae65e6b855c3021aab314cf2",
  "src/encoder-service.cjs": "3d584ed9fcc2d54f21250449faa0eebcc26009c43776759a3b623562359d1563",
  "src/evidence-store.cjs": "608d059900a34688318da6d10b2a9ac833cbcc9df911e91e942fe079755db33e",
  "src/hdr-catalog.cjs": "8efa4fc80256fbe73c5e7a4aaeebd91ad754339385441f1518112227cabab03f",
  "src/hdr-evidence.cjs": "ceb2bfd7ae65b5ec0534dbcb25a6caf017d806e48d8215c202db10f5cfaf316d",
  "src/hdr-operation.cjs": "0a269db9ea829f2478334b6ec8dfff1ae8477a71d23a00313bba7709c49dead7",
  "src/hdr-workspace.cjs": "20ae02c4dc3aa816a76ee7c5fb10b0f8d8fcf1c4cd010b0311065a60d3b358c7",
  "src/hevc-content.cjs": "5e3b70c3b5f8250ebb3b037e1ac6287b5d55ca768a99e9c964e79fef5382a931",
  "src/inspection-cache.cjs": "6109f239811a95f50021172811bb1721fd5e2edb4946058c4cffd5c7f1c736ad",
  "src/inspection.cjs": "c21b94fb7a27b0617c67c00c39f64283d1dd1e9d0fc857e6c0a3768bf3d97ca6",
  "src/ipc.cjs": "819d83b379258d222ce66ba6f159c333d11f885d10a1b31d00abf0c129e90f20",
  "src/language-settings.cjs": "8f3d70a82364685677ab815ba55a3e951c8ad285ae36b0df12539b4534210905",
  "src/local-protocol.cjs": "70d33ea1e8debf15f4949c2f7366c74c0e810485c9646c186b76b4a0499b09f5",
  "src/media-evidence.cjs": "102de80ca6e3e4509448e015d2012bed7025502584e2f934ae2dbe2dfad19502",
  "src/media.cjs": "d3b06f7e83515c8f1b566563781670d710f2ca50646427bae120fa61e7bf7418",
  "src/mov-representation.cjs": "0155dc48d2b81e2c2b72d0e291c25dee372df2f37d7dbc592062724013b14348",
  "src/native-file-controls.cjs": "ca331c917bd06a1f0d1318daaed92e105685f83a128a1f0af9327d72f83e89ae",
  "src/native-file-workspace.cjs": "433fcd2610c2530fef086b5151bbb01b70bb214ded14af5b2209e40db056d387",
  "src/native-initialization-evidence.cjs": "032d30b043934cfbb6e5063f799128ddabd6aef2aa7a6a3ec1c851153823caa7",
  "src/nvidia-archive.cjs": "6a92379c87f059d14a94aedfc7eae1901b80cd3d18736e0f6517de74ce77f75d",
  "src/operation-aac-discard-clock.cjs": "d56fd7205da5aac21520f84226cf21efeb22803d013d937c0230880d2f631fa5",
  "src/operation-aac-range-source.cjs": "223cb133733b1366b507892aac7b844fb8c8e8212a4ddcb57c9f8f62a74b7828",
  "src/operation-catalog.cjs": "6f955334bfa4a3e567d4037b0ad1ce0fcb84a6a08e85a4b40bc45a6b594198ab",
  "src/operation-chapter-probe.cjs": "482f5397039afe3956cbcb903c8a827208465f719012e37a58a70b19a53a1fc2",
  "src/operation-chapter-range.cjs": "c44c71c716c82a4fa7ab2dfb70d5c34c96d4dd6a870587516af8a37604c5d0b9",
  "src/operation-chapters.cjs": "b2c5ac0491cca29ea129966812b388bf2c2fa0046e97065bf2e1e2f66e277696",
  "src/operation-contract.cjs": "372a386dae5ab822a97b6a53d8565c3f7a6f5a8e7c7c52066fad62c146059a74",
  "src/operation-controls.cjs": "a80f2d63682f333f65132e308c42943357f05bc21cb83775a2292b1203b7c2df",
  "src/operation-draft.cjs": "cf58d4771a62a7aeffcb07b04816341d63683c03f916573f31f0d41f31398bc5",
  "src/operation-evidence.cjs": "dbd5c7fdaf2ac77f45caa712042800df3e3d13fb1b4c598f1ec76591a371a842",
  "src/operation-family.cjs": "15a08cd89afeadbae87cbb30b66655f135376289353bbe9382bade91d36aa1c5",
  "src/operation-names.cjs": "185a019d034db77c0e6c4f06ffc7a4d32817296cf394f1fe6b8ede383977e56c",
  "src/operation-packet-range.cjs": "4c32b522832308c35a58ecbe9ae5b888544f28795a8ec9b20d6efde02ba53763",
  "src/operation-resource-budget.cjs": "c51380a23ca77ff139d86dcf77457ee18c2c23618b28a2d47851ace9174aee82",
  "src/operation-runtime.cjs": "c36afde86f4a1ff4c685d2e951e1498e783081a547c41b019d49b4af1333008c",
  "src/operation-storage.cjs": "68177447295b4e0e7a960204c792ba86ab71c4c0b08cd71688a62feecccf264e",
  "src/operation-subrip.cjs": "c7039e4e3e8a4f89b6eb7e575107e8e4ae3ac4053b4f8db1d1398bbe19def4e7",
  "src/operation-telemetry.cjs": "40d74011b1e9cc0433c17a6af53c7e9e5f7a7f4a54e4f18f597631bfde9fac02",
  "src/output-access.cjs": "52e5ab6793ce5ea493fcc922d49dad3d25202cff50aaaca953a919bb5b1d8d0c",
  "src/outputs.cjs": "650bdb1a5d499dd57c9dff37faec969fa7eeaa6d6f8a3c265890735753f31088",
  "src/preferences.cjs": "5ee768b6a3074a4bcf1f5cf167198081dbd19b799699c9f57fab3ed7faed1347",
  "src/process-runner.cjs": "8c2395eb2e2d7d32d8c11e756e3762d3ce04c926185b4b66d6b89df2f587af1f",
  "src/provenance.cjs": "c440826aff06aba6783dde56129c1cd5c127abc6a2bfa5b1b297712658e7bbde",
  "src/regular-windows-runtime.cjs": "6a4ff865f95b55b4afeeccc85781c1c213121f94c3bffdb23deff5a811d4fe76",
  "src/remux-catalog.cjs": "5f0dfebb5ba316dcc2af295a013832cb887e1171941d8eb91841469a179bc5ff",
  "src/remux-contract.cjs": "03fa1f701b827865175175ebd09d698682d90283c221a693c3b93b96a56c2b68",
  "src/remux-ebml-reader.cjs": "98651f055d54437c76f396c189eb774b86c804d811f64e434ed161bfecc0a3f6",
  "src/remux-evidence.cjs": "4d133e3175846e2f74180d700b798d029f06c5f59d192ad00a312668d20df27c",
  "src/remux-mkv-aac-clock.cjs": "99f62b40de7e00eef5f1f86194563671da555c5687735a04741ed33ee3d21e70",
  "src/remux-mkv-aac-evidence.cjs": "4a0aa3c7eec8798cbec6326c09dc739539fb31f10e6cdac54a1cab981f1e0498",
  "src/remux-mp3-copy.cjs": "e5059fabe6623eb979faa741b8328344af86522388414577c14bab06701ef5a2",
  "src/remux-mp3-source.cjs": "072986180f2b5f443bcd4b74aacb90fe4569381d3a3703b8238868e319721971",
  "src/remux-native-cues.cjs": "708bbd616054280cf34478fe74d1444dae781adf089019e5ced30b3c3bfaddcc",
  "src/remux-native-indexes.cjs": "e14658f20cbb818eff9a7d2773ce3078e24db39caf0ed77ca0b0b6a5839ebbf8",
  "src/remux-native-inventory.cjs": "b98c0bbd232c6581cfaff9fd6579a2094baf7d0b48842a1a27910b32e45c5fa2",
  "src/remux-native-isobmff.cjs": "996d68381b22431b265af4f96138be5ca9fcd01b10e4fc13f9c3150629d1aced",
  "src/remux-native-matroska.cjs": "e6b2b011ca6b840cd1540f3491cace78f506e92a4c81dd2956e15d29a82e6a14",
  "src/remux-native-reader.cjs": "184d1b9ea7c8b5819025e2a124348d9efccfbbbf55ec060bbb7fa1f05f8caa65",
  "src/remux-native-samples.cjs": "ef79e3591a8b63e9d91400e709b7718f758222999eac408f16e6e86f37212fb2",
  "src/remux-native-sync.cjs": "9d24c8191d1ea6d35dee7f7727643def30c0a0b3def2b1c81dfdd00174da05c7",
  "src/remux-obs-copy.cjs": "f0b3c2b05681a0d105305284c6a8d4a9e632fd830743e3a50a9419ec65e997cb",
  "src/remux-obs-long-preparation.cjs": "3a70caeadb155b360c248828fdb7e37cf9efb9d2a3548a85d92e0e8c175e90be",
  "src/remux-obs-mp4.cjs": "7e58073bc3fa39fca6057ce26a9df027a3942c608b177ebfa8a3ed54d8da5fd6",
  "src/remux-obs-paged-tail.cjs": "33bae0b4163b747c85cbf8863b373cfffbaf86d3d8bdf5645f437aa8e5a267be",
  "src/remux-operation.cjs": "7ac9b3b6f04021c76bbd298213f83426b3e993a152cfcb4a04fec99f9092a728",
  "src/remux-readers.cjs": "7b552dd09267a4e2c90dbffe3ce798e6277189357b09936163e1cb0eda0fe2a3",
  "src/remux-transport.cjs": "135e7fb9e46fa2825fa61105fa628c495545d374afd72f2b328167fc7bcf0c78",
  "src/remux-validation.cjs": "ead2f5c811963516626c5584855fa594d873ec8f0e29c5d7476649839183f24f",
  "src/remux-windows-aac-tail.cjs": "8d3214b3f8439e4a4cb1f3e8e79eac68e3455b0e0216a71054dbb2dff0166489",
  "src/remux-workspace.cjs": "f34048e3ba700f068b094715eec59ba345efc1019febd482e1b81fdbfcf67e2f",
  "src/resolution-limits.cjs": "cde9d017391dae6099ec8a7c1e8da260074de9a447d7e1d2d51d789ffec93d53",
  "src/source-catalog-seals.cjs": "ad8615574d13b8c7174492291311338a6545569c7df0b167f1867ef7bef434bd",
  "src/source-identity.cjs": "fe6f73342936aa70ed6bbda98348da6fb892d05ddb566ee6d1664ba3f38e42bd",
  "src/storage-eligibility.cjs": "a03a88ed0820beb807719d0e92ddbd761932efa8a11e9891cc6893902f930196",
  "src/vendor-capabilities.cjs": "ccfdbd2e35825a77919f25af06553f0bd7b744a1f219860854630600cdb5ac62",
  "src/vendor-encode.cjs": "71a10e6d08c293ed681bb5e1f7bbc176361204bd8d98cce14ddc18577827f71f",
  "src/vendor-execution.cjs": "4f9d08432499e3840e7b6c867f5b965c4466d58e8644a84d9655fcb323342f78",
  "src/vendor-preferences.cjs": "17ee8b330ab397121cd46bd20b8daab42d63587f88d51fb43261d422b5d9993b",
  "src/vendor-profiles.cjs": "cc194f022665aa729410060804de2021175f0e87bd394fc18e4b3c47716cf65d",
  "src/windows-adapters.cjs": "8700b6de13ecf46e49d1b8bd7ac347b04232c86efd9b8a1eee2827d0d3265eb4",
  "src/windows-transforms.cjs": "71b796394c93c9345242017ee5312e35b0b52c3cc78a408e99a61a77022a9710",
  "src/windows-workspace.cjs": "482d911615b53e724c1963b7d94ed71261adbfe851c6d29c2132168738ab2afc",
  "src/workbench-intake.cjs": "f9fbe3eb034662dfeb40878a04e5a3d19c8eb8d386f994a0a2441e08718f1282",
  "src/workspace-capacity.cjs": "2096a0f9485695dc82a10212c40de01b8a1282269416ab30638183a8796b8eb1",
  "src/workspace-coordinator.cjs": "8b22bfbb51281599fa01243ab6a3ad8c4ddb3495a83b1d75ed439fd6bae457d8",
  "src/workspace-storage-monitor.cjs": "103f42d77be3ec6fcbeba325f7a8fcf64792c5a7c9bc97981b8cb9f7dde9437c",
  "src/workspace-tool-pool.cjs": "88d721479c8bbf7caa78c9a4694a7d68917f16cb1bbf296028b7d46e25e0b716",
  "ui/desktop.css": "989cccda5b78205a0e37b1d1cf965e4d4df24690623507685a56f69d7e79240f",
  "ui/desktop.js": "acc4abe4e2d2a47595791036c2e66b86904b0ca759174a92d514999f21abb428",
  "ui/index.html": "e3293cf3cc3540dedff9a9a387c094962b18f4762700136491abb777b71a5e77",
  "ui/locale-catalog.js": "1bb6955e93c364cf94953d1827a5290431a5dbdad1c91bbcf4328d8be17c37ce",
  "ui/locale.js": "c07b00e265aacd00c715bf0444e935d8b097f0d2df382ae795a41379dd3ec84d",
  "ui/renderer.js": "b39dd623ba963fb518fa6ac648c2e3f7caa54a888ff39d74159c4217ec718e7d",
  "ui/styles.css": "94298e24e471a00affd0218fb0b09c28fc19ebb483b243e45c5702a1f312db04"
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
const RESOLVE_BETA3_MAINTENANCE = '3b63bdf975281b007e8aae1ee212af297b48ed626cba78db482037bbef7d0bc4';
const RESOLVE_ENCODE_PRESERVATION_POLICY_ID = 'regular-windows-9.1-resolve-color-v3:beta3-sha256:'
  + RESOLVE_BETA3_MAINTENANCE;

// Independent Windows package projection and media proof. The reader
// verifies this scoped set on every packaged load, including its own bytes.
const RESOLVE_PACKAGED_APPROVAL = Object.freeze({
  "schema": 1,
  "runtimeIdentity": "faea502a4addd1dde4b74f1a63ae454d3615c7c04fac7d9b20b85a77c74b5590",
  "electronVersion": "44.7.0",
  "policyIdentity": "regular-windows-9.1-resolve-color-v3:beta3-sha256:3b63bdf975281b007e8aae1ee212af297b48ed626cba78db482037bbef7d0bc4",
  "sourcePinsSha256": "a289efa12a936c0d429b58351e0e19f7de348482b58c46a3dc5b54a066c7283d",
  "packagedManifestSha256": "483e9f3cbcdb4bef9cb1acecddb5ebf326daa036d6b1a1662222a488475a66f4",
  "packagedReaderSha256": "089e0370505c78e2234aab6cd049404422cc5857543096f4f6d06ba78454918b",
  "projectionSha256": "28ef375fb89ee2abdb61aa2f034069355b67ef65c79fe895a8c95b0323aaee30",
  "packagedEvidenceSha256": "a37b473c463746f033a4987e7fa726ee3fafd5893db009c7f63ba15bc95b2372"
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
      'resolve-beta3-review:sha256:' + RESOLVE_BETA3_MAINTENANCE,
      ...(packaged ? ['resolve-packaged:sha256:' + RESOLVE_PACKAGED_APPROVAL.packagedEvidenceSha256] : [])]),
  })]);
}

module.exports = { ENCODE_PRESERVATION_POLICIES, ENCODE_PRESERVATION_POLICY_ID, loadEncodePreservationPolicies,
  RESOLVE_ENCODE_PRESERVATION_POLICY_ID, loadResolveEncodePolicies };
