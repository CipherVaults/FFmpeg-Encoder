# Historical Linux input custody

November 29, 2026 Cairo

All 23 files in the existing Linux historical input inventory are now in project custody and match the pinned sizes and SHA-256 values. Four upstream files were already held with the regular Windows build materials. The other 19 were retrieved from the recorded official FFmpeg and Debian repositories into an isolated F: folder. An independent reader verified ordinary single-link files, stable identities before and after each digest, all exact basenames, and no missing or duplicate input. [Historical input inventory](../../linux-blue/release-inputs-2026-11-19/source-delivery-inventory-093.json) · [FFmpeg release repository](https://ffmpeg.org/releases/) · [Debian package repository](https://deb.debian.org/debian/pool/main/)

| Archived inputs | Files | Bytes |
| --- | ---: | ---: |
| Previously held source archives | 4 | 12,106,637 |
| Newly retrieved sources, descriptors, patches, signatures and historical development packages | 19 | 14,272,311 |
| Total independently verified | 23 | 26,378,948 |

The retrieved FFmpeg 9.0.2 source and detached signature matched their pinned bytes. An isolated keyring with the exact pinned official key verified `FCF986EA15E6E293A5644F10B4322F04D67658D8`. The first verifier invocation treated an absolute Windows keyring argument as relative to its isolated home. The corrected relative filename verified the same bytes without changing any user keyring. The Debian files match the existing recorded digests. [FFmpeg release verification](https://ffmpeg.org/download.html#release-verification) · [Earlier signed-input record](../../linux-blue/runtime-recovery-2026-11-19/runtime-input-acquisition.json)

| Record | SHA-256 |
| --- | --- |
| Historical input inventory | 2df2261746acf34cd1da5b8ba4e99308d602c668c033c94172b6282850a41f64 |
| Intake `ff9f0cd9-b067-4cb6-b620-b92e4f58a179` | 8c78f4d65f1a8355f267f53819ab0cb585b939c80dbe6b2b3ab56860277597df |
| Initial verifier setup refusal | 6b755d13171477fac7817246b96ebab13d32b6049b8f82eb287dd74848b9917c |
| Verified detached FFmpeg signature | 0f13736f829120de635e12193363f757874c8640014905b1dbc12ee757b5ff5e |

The 19 historical generated build and configuration materials and three static archives belong to a separate inventory. Current native qualification requires the approved isolated Linux x64 host, signed clean-base toolchain and dependency closure, the matched current engine and Electron package, and native workflow evidence. Corresponding source and notices must match the final built candidate. No archive extraction, executable or package run, native host qualification or distribution followed from this recovery. [Historical source-delivery study](../../linux-blue/release-inputs-2026-11-19/source-delivery-studies-093.md) · [Regular package gate](2026-11-21_Regular_v0.7_Safe_Stop.md#remaining-lanes-and-authority)


## Verify the exact upstream Electron input

The official Electron 44.7.0 Linux x64 release archive and its published checksum match the recorded inputs. An independent reader checked exact single-link file identities, byte counts and SHA-256 before and after holding the file. All 71 Electron members named in the existing inert plan also matched. The member reader streamed 296,196,690 uncompressed bytes directly from the archive and wrote no extracted files. This includes the Electron executable, its separate Chromium `libffmpeg.so`, `LICENSE` and `LICENSES.chromium.html`. [Official release assets](https://github.com/electron/electron/releases/expanded_assets/v44.7.0) · [Pinned acquisition](../../linux-blue/runtime-recovery-2026-11-19/electron-acquisition.json)

| Retrieved file | Bytes | SHA-256 |
| --- | ---: | --- |
| `electron-v44.7.0-linux-x64.zip` | 122,998,223 | 3ae7d5bdad61c664486c6ab61361dd084d064c8c08af8d13a687096e18ce555a |
| `SHASUMS256.txt` | 6,740 | ae1159fdb6d008ca267c267edb6dd82ded692529c9a930386452511aaaddb7b1 |

The official unsigned annotated tag `794670e0659c5818dd56b6211be64e5f409ca91a` resolves to Electron commit `61f55c4ce540416b3e43f75f6c0f125d22e5e908`. The fixed DEPS names Chromium `152.0.7977.130`, Node `v24.21.0` and nan `675cefebca42410733da8a454c8d9391fcebfbc2`. The Chromium version resolves to `2c592105bbcd9490a9894df48d0fe59b2c512651`. Its raw DEPS also matched the recorded digest and pins the separate FFmpeg fork to `2b68d2babae73714846961fb0ee47e3b3d2e39a9`. The matching upstream README, FFmpeg patch series, listed patch and common GN source are retained. [Electron commit DEPS](https://raw.githubusercontent.com/electron/electron/61f55c4ce540416b3e43f75f6c0f125d22e5e908/DEPS) · [Chromium version reference](https://chromium.googlesource.com/chromium/src/+/152.0.7977.130) · [Chromium FFmpeg fork README](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/2b68d2babae73714846961fb0ee47e3b3d2e39a9/README.chromium)

The first common GN check expected declarations or imports. The file assigns values directly. An independent official Git contents read confirmed the same 4,609 bytes at the fixed commit and their recorded SHA-256. These reference files describe common inputs. Actual Linux release arguments, full transitive source and toolchain closure, named native executor and final package tests remain open. [Fixed common GN source](https://raw.githubusercontent.com/electron/electron/61f55c4ce540416b3e43f75f6c0f125d22e5e908/build/args/all.gn)

| Record | SHA-256 |
| --- | --- |
| ZIP and checksum intake `f340564c-4598-4561-aff5-b4e2ca2db67b` | 9e97307c1f727c8cf82bef15a57cfca1b5cba1e41b3c68538c33fda66a945c16 |
| Planned member streaming readback | 254eddbc93ea51392beb13b1953086a2925ddf5595ebf0e6a9a6138f8ced855d |
| Pinned source reference intake `c9e61b3d-7c40-438e-946b-e8f26c823fc1` | acb1ce6218d517847c9b95a0d73d47bdc846d9650f9f710626655e76a618e922 |
| Independent common GN blob readback | 0321d5403fc36ffd95652dc668ddf0aea2f9318db2b2573b34ea1028f687e67a |

## Verify the ASAR inputs and the Chromium FFmpeg source tree

The eight exact npm tarballs in the archived Electron acquisition lock now have local custody. All 1,431,176 bytes were obtained from their canonical npm registry URLs. Independent held and named readback matched each archive's size, SHA-256 and SHA-512 npm integrity. The tarballs remain raw and uninstalled. [Archive manifest](../../linux-blue/runtime-recovery-2026-11-19/electron-acquisition.json) · [Exact lock](../../linux-blue/runtime-recovery-2026-11-19/asar-package-lock.json)

The FFmpeg fork that Chromium pins for Electron's media library is held in a separate bare Git repository. It was fetched from the official origin at `2b68d2babae73714846961fb0ee47e3b3d2e39a9`, tree `c60e6b597c312801ce91d81110442d40fbf4d672`. The pinned Chromium DEPS was independently re-read. Strict Git object verification and two tree listings agreed on 11,015 blob paths, including the fork's build inputs and licenses. The pack and index were rehashed through held and named checks. The initial intake was retained after its provisional 10,000-path expectation refused the fetched object set. The successor confirmed the exact 11,015 paths in those same objects. There was no worktree extraction or media-library build. [Official source commit](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/2b68d2babae73714846961fb0ee47e3b3d2e39a9)

| Local record | SHA-256 |
| --- | --- |
| ASAR custody `bf5508a1-b15d-469a-ac46-d1c6a6766aba` | 21365c203f970d4e2498854ce714efb24201ce0e6e9d035e0854237a77375436 |
| FFmpeg bare source readback `9371e12f-bcc6-44c8-bc0c-29e3ff2b71f3` | b9120a62d7f934a7f9a2fbccd384c725a32dde074471205df1ea426bbec5bb51 |
| FFmpeg tree listing | 23cf8adcee8185847161395bacbbde7f158cadc698956089c6e8f9b0a5ab8491 |
| Initial intake with refused path count | 5be8df1271071554ecd73977fecb6ca2b5dec4a91daf165c4bae1c38a9b326c7 |

The fork provides one pinned upstream source tree. Electron's applied patch and release-configuration closure, full transitive inputs, and the standalone engine build still require separate verification. The Linux staging forecast alone is 29,842,074,992 bytes free on its actual output filesystem. The hosted regression runners cover source and fixture checks. Native qualification requires a named x64 executor with verified no-egress, enforced scratch and owned process-tree closure. The hosting route and target have yet to be admitted.

## Verify signed Node source and the Electron patch stack

The exact upstream `node-v24.21.0.tar.xz` from Electron's DEPS is held, at 57,357,488 bytes and SHA-256 `a6f54defb6fd7c84f41dba13d61e78e9b4e0961712cf61f29715c05f5ced94fc`. The pinned Node release key authenticated the detached checksum signature for full fingerprint `5BE8A3F6C8A5C01D106C0AD820B1A390B168D356`. A separate verifier checked the same Ed25519 signature. The original GPG import receipt retains its isolated IPC error. The later detached verification used the same rehashed public bytes in a fresh keyring without importing into any user keyring. [Official Node release files](https://nodejs.org/download/release/v24.21.0/)

The exact Electron revision `61f55c4ce540416b3e43f75f6c0f125d22e5e908` and tree `dbc6c90e0f23db09d7ce49d6bfd8d230a400a8e1` now have bare Git custody. Strict object checks and separate readback matched the pack, index, 3,336 tracked paths and all 67 ordered Node patch blobs. The base archive and patch bytes are ready for a patched tree readback. Chromium and transitive source custody, exact release toolchain configuration and the native Linux executor remain open. [Official Electron tree](https://github.com/electron/electron/tree/61f55c4ce540416b3e43f75f6c0f125d22e5e908)

| Local record | SHA-256 |
| --- | --- |
| Retained Node key import attempt | ee27109c1505959cbd8116851211ef6f46d289ea23aa44b1b1e9e78ef19505d6 |
| Signed Node source readback `62199a1d-b7f6-4a2d-bf3e-ac27ce6e97b0` | d8cdd9395bab25b8f3de6fb501774d52656d5801cfc20363a710f2f6d4772165 |
| Exact Electron source readback `dfab133f-eef6-4527-b53b-22f5f1cc942a` | bcf2b4e175117e4c8ed66c74dc48cdba8d33af6f766d21af746385a01bbabebb |

## Replay the ordered Node patches against the signed Git tree

The official Node annotated tag `f37d7da830134b5314a14ced553273786a2bb4cd` has a verified detached Git tag signature from the pinned release key. It binds commit `955266bfdd854cd280dffd47548673914484e4c0` and tree `4988d1b262c878669f7c32ddb3960752c97d3a10`. An independent signature and tree readback verified all 46,277 Git paths. The filtered Git pack holds the tree and tag. The first full fetch timed out with an empty pack, and the four remaining owned Git processes were identified and closed. [Official Node release](https://github.com/nodejs/node/releases/tag/v24.21.0)

The signed release archive has 33,283 file or symlink entries. Of these, 33,139 match the signed Git tree by mode and object ID, 141 occur only in the release archive, and three differ. The Git tree has another 13,135 paths. The archive therefore supports a separate release source scope. The first comparison stopped at a Windows metadata API discrepancy before reading the archive. The successor matched held and named identity, birth time and modification time across the two observations and used stable change times within each API. All earlier reports remain retained.

An isolated Git index replayed Electron's ordered 67 Node patches, covering 312 diff sections and 199 unique paths. Every first-touch preimage was independently verified against the signed tree. The release archive supplied 189 of the 192 needed old blobs and three exact official Git blobs supplied the rest. The first index applied the first patch's two changes and then stopped before its first recorded checkpoint when Git required an unrelated unchanged blob, `src/.clang-tidy`. The successor used a fresh index, allowed the tree to reference unchanged known base objects and checked every actual changed blob. Each step matched the declared full object IDs and file modes. The final manifest matched the independently derived tree `bb411b4ce4ef3845e0a3f5d784e05f50c5860812`, including the executable mode change for `tools/js2c.cc`. [Electron's pinned Node patch list](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/node/.patches)

| Local record | SHA-256 |
| --- | --- |
| Retained full Node Git fetch attempt | `df77512f41414cbfe7d2d9591be22b6db2ca8ea5e906cc2c509c9d9ffd27beea` |
| Owned fetch process closure | `93468f8ed8b948eb873074bd682c3abd71feefca3712a8802c0f919d547c0ead` |
| Signed filtered tree `5f9d0b3c-a464-426b-97e3-2e5ecbed881d` | `bf987109bf3cfdefe529d94c4e43edee0147c566f35a0d2e7753583666ce34cb` |
| Retained archive identity refusal | `abaaaea06a545ee6b4b01ec760e30758be89905a4dd4fbb0d70ed22c6b4b1b5c` |
| Archive-to-tree report `22a333c1-1bde-42b1-b315-0dff8fcc037d` | `fd2ed2bced914384ecf7f4f631fea5a549abd9aa52fb93445f2bdb83450c3690` |
| Full archive-to-tree delta | `588a586da83002a983e0d3d27bf1f91b9f2d716c9967b5caa03e8805d1067708` |
| Retained first index replay | `f827fd6c39c9bd46b42fd43d8603dfa8c0697a92f811eba234d768983382c06a` |
| Exact patch replay `03a87e71-8751-4fba-9173-ec08238a24da` | `11e1dfab3c49c0716272deda34a8b5f2ce9a734d06651bb770893e27d5167412` |

The Node commit archive completed after the earlier full Git fetch stalled. It is 129,794,005 bytes. A streaming comparison matched all 46,277 signed-tree paths and 46,275 exact blobs. Only the archived bodies for `tools/msvs/find_python.cmd` and `vcbuild.bat` differ. Both exact original bodies were retrieved at the fixed commit, verified against the signed Git object IDs and sealed separately. An independent full archive read attributed the two differences to the committed CRLF rules. Removing only those CRLF conversions in memory reproduced the SHA-256 of both retrieved originals. The signed Node release archive remains a separate verified input. [Official fixed-commit archive](https://codeload.github.com/nodejs/node/tar.gz/955266bfdd854cd280dffd47548673914484e4c0)

The final custody manifest maps all 46,284 patched Node paths to 46,083 exact commit-archive members, two independently pinned original blobs and 199 exact patch objects. It binds each final path, mode and Git blob ID to the bytes already held. The retained patch-object stores and their recorded alternate are part of this custody. No checkout was assembled or executed. The release toolchain, other Electron and Chromium transitive inputs, clean Linux build, named native executor and candidate package remain open.

| Local record | SHA-256 |
| --- | --- |
| Fixed-commit archive acquisition `f0b05141-576e-44ce-8206-da7423919779` | `417db96f2124f367ea3adc4fcdb389e2e327e5b900102af0a08172816fe3da17` |
| Fixed-commit archive | `268f2adf7ca8ce9c21a0d1a43a268ea701a029a4b7a835ee56d934d29b121b57` |
| Fixed-commit archive against the signed tree `03b775dc-3e78-43da-8d79-946782acbe24` | `1dbc11bd059bf77b2c5f0481fc8c906429f518b8528bda01ef342ccf6785d291` |
| Two exact signed-tree blobs `04099f92-ad36-4b82-8bf7-dc335e0e02ca` | `5814737b87fdfeff64c5bad1f9b2522ac0363f8221ebdae4175de1224f281334` |
| Patched Node custody `342fc6ea-8090-4b54-9b62-d9a2d92b10d2` | `7e4ff58321b4132d07a040eeac8e62d5eb77342024c50513131d611d587792ec` |
| Patched Node source manifest | `ca86b97feb3ea8a75c08e45503204242f5c9fc3db078591b9e3ef59ba50894fb` |

## Verify the release compiler profiles, sysroot and Nan source

The pinned Electron DEPS names Nan commit `675cefebca42410733da8a454c8d9391fcebfbc2`. A complete depth-one object fetch and independent upstream metadata read matched its 166-path tree `7a39d54a6243cb958f9ea82b9911c9f581c4b862`. The exact 11 ordered Electron patches cover 27 diff sections. Both index replay and an independent in-memory replay produced the 168-path tree `3c4e202478bf7b0bd55a3758cf27c00111d8dee0`. All 45 touched blob IDs and digests matched. Strict Git verification checked the source and replay trees with the recorded shallow boundary. The original tree and replay objects remain separate, linked by the recorded object alternate. [Fixed Nan source](https://github.com/nodejs/nan/tree/675cefebca42410733da8a454c8d9391fcebfbc2) · [Electron Nan patch order](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/nan/.patches)

The Electron Linux x64 release workflow selects its pinned compiler profile and the V8 builtins profile. Exact release-state file hashes verified before intake. The archive with the Electron Bullseye x64 override matched the SHA-addressed pin in `script/sysroots.json`. The Clang asset matched the x64 object size, SHA-256 and storage generation `1781627382446731` in the exact Chromium DEPS. A separate reader rehashed all 287,631,628 bytes against the four original pins. [Electron release workflow](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/.github/workflows/pipeline-segment-electron-build.yml) · [Electron sysroot manifest](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/script/sysroots.json) · [Pinned Chromium DEPS](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/DEPS)

| Retained input | Bytes | SHA-256 |
| --- | ---: | --- |
| Linux x64 compiler profile | 204,639,728 | `c99cfdd311f8fd74c15f7d3bec6c8adedb2018570f0a17f1ae451c91a07cd7e6` |
| V8 x64 builtins profile | 4,166,852 | `64cda202094c68610e9415f75698094a4927baf4d055e1b76b4dafb49441432a` |
| Electron Bullseye amd64 sysroot override | 19,731,156 | `f2e052b0cdab9b6f9bfe311c5269264d5f4e38a018bbc27ba2314b73ac8f7053` |
| Chromium Linux x64 Clang | 59,093,892 | `e22e06c05fe1657f48f988b15804b8226e691addb00abba5b984a5c99ac98c42` |

Two independent exact-context replays verified the two Chromium patches that change the build's PGO configuration. Rows 2 and 160 of Electron's pinned Chromium series took the unchanged upstream `BUILD.gn` to `f22b3ab7b22713fe1bcfabeaa1b77f47a78ea386`, at 9,906 bytes. The first patch resolves the Electron profile named by the state file. The second adjusts instrumented build runtime resolution. The received `pgo.gni` also matched the fixed Chromium source. This establishes the corresponding configuration bytes. Realized GN arguments, toolchain and restored-cache provenance, the remaining transitive sources and the named native Linux executor still need closure. No build or extraction ran. [Pinned Chromium PGO configuration](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/build/config/compiler/pgo/)

| Local record | SHA-256 |
| --- | --- |
| Nan base `8b040114-973a-4be8-b8b0-eb87f8f9cc7f` | `5e18d1d413b28b798fafceb12ac6b68dec90ab5f88c754bbfb843952ea6b405a` |
| Nan replay `f6ae4d79-b111-46fd-9be2-6b6c73d7a31a` | `e9357b768b6023a4282dbc28e8dee3c511dc8adf5cd393a114b5575815216110` |
| Both PGO inputs `b369c433-7bbe-4ee4-acaf-9fb778e37725` | `aca68df5301df2339c5ac3c831f6caa1d5d9e65de58da4e383a0b1725326bf0e` |
| Sysroot and Clang `5af1894d-fca7-4299-9dcb-f3772602cfd8` | `31d6e0e9033faff3e2ae9eac7657f3bf8cf6b6a88120d4b17a1165effd8c46c1` |
| PGO configuration replay `aed94af3-4c39-400b-af78-bba09876a22a` | `9143a6ac8aa2242d17543e7c67bb7cbb60da84b8ff84c04d6c9d46e3fec21456` |

## Anchor Chromium and the release build tools

The exact raw Chromium commit `2c592105bbcd9490a9894df48d0fe59b2c512651` was rehashed as a Git object and binds root tree `c91b573dac0b8675109dcedb2f84ce6e9019c9fb`. Independent Gitiles and mirror representations reproduced all 93 immediate entries and the exact 3,368-byte raw tree. The root `.gn`, `BUILD.gn` and `LICENSE` complete three retained blob bodies. This root structure anchors the remaining recursive source intake. [Official commit](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651) · [Official mirror tree](https://api.github.com/repos/chromium/chromium/git/trees/c91b573dac0b8675109dcedb2f84ce6e9019c9fb)

The exact GN and Ninja Linux amd64 CIPD archives resolve from the Chromium DEPS tags. The CIPD immutable instance IDs encode their ZIP SHA-256 values. Both official packages matched the exact sizes and independent local rehashes before any extraction. [Chromium DEPS](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/DEPS) · [CIPD format](https://chromium.googlesource.com/infra/luci/luci-go/+/1c44a7efacd12da44544b94a1e0394c4e299f2e0/cipd/api/cipd/v1/repo.proto)

| Retained CIPD archive | Bytes | SHA-256 |
| --- | ---: | --- |
| [GN](https://chrome-infra-packages.appspot.com/dl/gn/gn/linux-amd64/+/7iT3d95EdMdSpYrUmMzjso6j92ctDaMuUkyedp_Gx_kC) | 3,491,278 | `ee24f777de4474c752a58ad498cce3b28ea3f7672d0da32e524c9e769fc6c7f9` |
| [Ninja](https://chrome-infra-packages.appspot.com/dl/infra/3pp/tools/ninja/linux-amd64/+/Px8cwPaaG8_fZ_tsK8dBmx3YEruNDnmvqb-oo1U7UIIC) | 182,403 | `3f1f1cc0f69a1bcfdf67fb6c2bc7419b1dd812bb8d0e79afa9bfa8a3553b5082` |

Electron's build-tools source pin `5a3a3bf9ad0bea0bd7cf24121b9b636d6cb5c9ea` and its 103-path tree `1f47d73e7c3e4e5959e13213b628fbc94c7831c9` passed strict object verification. The first intake preserved the fetched objects after a manifest-name mismatch between the npm installer and Git source. The first readback compared access time and stopped after reading the receipt. The corrected readback used stable identity and content fields and sealed the original objects without a second source fetch. The installer package version and the realized depot_tools revision remain historical custody gaps. [Release install action](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/.github/actions/install-build-tools/action.yml) · [Pinned build-tools](https://github.com/electron/build-tools/tree/5a3a3bf9ad0bea0bd7cf24121b9b636d6cb5c9ea)

The actual Electron v44.7.0 Linux publication workflow restored a custom Siso binary from cache, retrieved the run artifact and set `SISO_PATH` in its x64 job. Retained source anchors include exact Chromium build commit `7bc9a0bfe050ef97e1712ff61c6f11952799e951`, both Go module files, declared Go 1.26.5 and the three exact Electron patches. The historical cache key was independently reproduced. The public artifact listing no longer exposes that Siso payload. The exact historic binary and its build provenance remain open. Ninja custody covers its Chromium pin, and the release selected Siso. Complete recursive inputs, trusted realized build settings and native Linux qualification remain open. [Historical upstream workflow run](https://github.com/electron/electron/actions/runs/37652152287) · [Siso source](https://chromium.googlesource.com/build/+/7bc9a0bfe050ef97e1712ff61c6f11952799e951/siso/)

| Local record | SHA-256 |
| --- | --- |
| Chromium root and CIPD archives `60c151fd-a474-4ee7-bce2-9dc76a99d0a4` | `f87c0eb03c1b18de50aae3c463e4cf2a136c2c6d0e0456fe325d71e1d93a83de` |
| Retained first build-tools intake `bbe54040-33cb-4642-a212-03f29178c30a` | `81f86f3a6b35b94625b8edccac05c595125a3b23cb4cd54e260bd9e6060ecd76` |
| Retained access-time readback refusal `03bac814-5497-42ae-80c0-e3db006c5136` | `99a6954fc389b8e03aec80f558e11b1911dfd76e8be8731925614bfcdc8c235f` |
| Exact build-tools readback `b7c46b21-9b44-4be9-97fe-f3f69cb16d5f` | `88f971ff41c1c2d454c5d8b9658bdbff36ccb27a40b776fb459059c2fd6731db` |
| Exact Siso source pins and historic runtime selection `63ce8314-8d65-40b7-8a87-a5afcb508d3c` | `0b51d2797e54773d277396f93c718d55767ae73f1a6fd5fe0616d4c317540695` |

### Reproduce the custom Siso source

The exact Chromium build repository is now held with its 2,131-path base tree. An independent in-memory comparison applied all ten diff sections in the three Electron patches. One `siso/hashfs/state.go` hunk from the first patch has an older declared blob ID. Its complete context occurs once, three lines later in the pinned base. The replay produced exact state blob `7d3c2e326d51a6ced99321acddbce9f263003234`.

A fresh isolated checkout then applied the actual upstream `git am --3way` sequence. Its final 2,134-path tree `3d763942d25bc23d3b6e67542900be3ea091c790` and Siso subtree `0fd20d0fba9af076dac47a2bc888be8f4442e558` matched the independent reconstruction. Strict object verification passed. The first checkout stopped before applying patches at Windows' long-path limit. Repository-local long-path support allowed the fresh successor to reproduce the exact source. Go and module inputs, clean native compilation and historical cache binary identity remain separate.

| Local record | SHA-256 |
| --- | --- |
| Complete Chromium build source `7132fe25-b6d7-4c59-8940-b05581f3794e` | `dcc480582bbd69ccaf17d82a5c8ccf70a73c9899b04f503bf7406713e3d81a96` |
| Retained Windows checkout refusal `0e750c60-25c1-4cbb-b0e3-e30502773092` | `e95619009981a42755af3325ebf85c85f8d43177ed54294dda630361dfe4dca4` |
| Actual Siso replay `0b0abbf3-6403-4542-88ad-03a26c17f710` | `197bf84519ec935a9fade1f3e94c5609fd534ee11d19ef182f77fb141e376f8a` |

## Stage the locked Siso Go inputs and Chromium build tree

The Go version declared by the exact patched Siso source is 1.26.5. Both the official Linux amd64 toolchain archive and its corresponding source archive match exact upstream sizes and SHA-256 values. They remain unopened as executable inputs. The locked Siso proxy holds 909 exact paths and 184,758,578 raw bytes. It includes 245 ZIPs, 332 module files and 332 version metadata files. All 577 Go `h1` entries match the selected source lock from the patched tree. ZIP verification streamed 747,083,954 uncompressed bytes without extracting members. Official path/version and a retained raw SHA-256 bind each version metadata file. A clean admitted Linux build still needs to exercise this staged proxy offline. [Go release hashes](https://go.dev/dl/#go1.26.5) · [Go module authentication](https://go.dev/ref/mod#authenticating) · [Go directory hash implementation](https://raw.githubusercontent.com/golang/mod/master/sumdb/dirhash/hash.go)

Chromium's fixed `build/` subtree `9f0de54ea904b8016003de9821025cbbb03304f1` has complete byte custody. The mirror catalog independently reconstructed 315 exact Git trees and 1,484 file entries, including 1,422 distinct Git blobs. The 1,924,073-byte official Gitiles archive matched every path, mode, byte count and Git blob ID. No member was extracted. Other Chromium subtrees, realized Electron build and native Linux qualification remain open. [Fixed Chromium build archive](https://chromium.googlesource.com/chromium/src/+archive/2c592105bbcd9490a9894df48d0fe59b2c512651/build.tar.gz)

| Local record | SHA-256 |
| --- | --- |
| Go 1.26.5 Linux amd64 archive, 66,879,095 bytes | `5c2c3b16caefa1d968a94c1daca04a7ca301a496d9b086e17ad77bb81393f053` |
| Go 1.26.5 source archive, 34,140,216 bytes | `495be4bc87176ac567392e5b4116abd98466d33d7b49d41e764ccc6976b2dc42` |
| Go toolchain receipt `fe4f6143-3b5e-4b15-998a-79c7913451f1` | `3e1c463aa070d4e8ec0d9f91a5a4217675c50dadf88d3d1ff7d452f180313b8a` |
| Go source receipt `f512c66a-39a9-404a-8c07-4d615dbdf47e` | `6bb8ab3dce2553596985ce5b5e08a3f1a1b3f2838243ef236bfd91c2ff4d54ec` |
| Locked proxy `go-proxy-eccfff816eb8` | `87ae54c5902f8cc1457f1cd2bb6d4e32701fd4502ab2ad1f202c37e8e242a849` |
| Chromium build subtree archive | `ab7dff21d2d59a04fa51e93cfffec225fa4b238865df3c0e415f61d946a29ecf` |
| Chromium build subtree `0a7fef43-e991-44ca-a3e3-6d9d0a8ec920` | `acb4c03d2b7f0a5e18e06cb44f150537d25b3d59ef74f60609c6c2f219d1605f` |

## Verify a hosted offline Siso build

GitHub's Ubuntu 24.04 runner checked source `57835c36eb92c79e9ad307bcccfdc8eff391e681`. The workflow verified the pinned Go 1.26.5 archive, the exact patched Siso tree, and 909 proxy files containing 577 Go checksums. The 184,758,578-byte proxy projection reproduced SHA-256 `58319b7e9e123b535b457bd9bb38aad497ba649837853d5c6c883558df7a9445`.

The job verified loopback-only IP networking and refusal of an external connection, then ran the Siso spawn-helper and local-execution tests. Two clean compile caches produced equal Linux x64 Siso tools, 62,115,255 bytes each, SHA-256 `50169ab8bfe34b7b0045497d1b2da73c6acf2146c67c5525e5761e5ac531cb49`. The process namespace closed. Both local builds stayed in temporary runner storage. Host pathname sockets outside the masked locations were outside the IP-isolation check. This establishes the repeatability of a supporting tool. The original Electron Siso cache binary, complete Electron inputs, named Linux executor and package qualification remain open. [Hosted Siso proof](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46221254042)

## Verify the signed Ubuntu Base archive

Authenticated Canonical's Noble checksum manifest using an isolated GnuPG verifier and the full published signing fingerprint `843938DF228D22F7B3742BC0D94AA3F0EFE21092`. The independently checked manifest and the local verifier agreed. The retained amd64 Ubuntu Base archive is 30,028,293 bytes, SHA-256 `e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86`. All four retained input files were rehashed from disk. The initial Windows signature invocation misread a drive-qualified keyring path and stopped before downloading the archive. That receipt is retained. The successor passed with the verifier's native path syntax. [Official Noble Base release](https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/) · [Canonical's signing keys](https://documentation.ubuntu.com/security/software-integrity/image-verification/)

| Local record | SHA-256 |
| --- | --- |
| Initial verifier path refusal `linux-noble-base-q6xvsbus` | `2f8de7a1de09fb5bea4bf518fac3a4c8849bdd9452a954851226cc2720780384` |
| Verified acquisition `linux-noble-base-b8as7cyt` | `74ecd8a2bdb4f5423a2d6bccf18985ca1a5f9a88b51c5f467dca20d49011b6ac` |
| Detached signature receipt | `70f9314219ddf107c9067bc1c066d23b846b8f25b6af5b09eb16e661f330a05e` |
| Successor acquisition script | `13365c75389adf19d72414ea89eb27f9b102a64e36af3d8695410bbde4403023` |

The next input check is to stream the package-status member on an admitted Linux runner and resolve the reachable build-tool graph against signed Noble metadata. The earlier live-host resolver is tied to its own repository and branch. Independent readback rehashed all 19 available staged historical FFmpeg and Debian inputs. The native Linux 9.0.2 toolchain and static codec recipe, paired offline builds, generated-media qualification and candidate package remain open.

## Read the authenticated package status on hosted Linux

The first upstream header uses PAX, which the original reader refused. Independent inspection found 3,416 consecutive header and ordinary-member pairs whose PAX records carry only numeric access, change or modification timestamps. The revised reader consumes those bounded timestamp records and checks that each immediately precedes its matching raw member. Its checks for raw paths, selected file type and identity, and full archive digest still apply. Regression fixtures reject semantic overrides, malformed framing and global headers.

GitHub Actions ran all 36 reader tests and repeated the detached signature check under Ubuntu 24.04 at commit `739e6d5ca6d174158cd52b8cf97dc6fb464a4888`, tree `1117dc432089c5843ae71380344d5a18c1cd74b7`. The native reader checked 6,832 headers and found the sole 86,835-byte package-status member with SHA-256 `5579ea756917a8f07dcc675f85ae1073db61977f1d91353e617f9acdab4a7340` and 91 installed package tuples. It streamed the member without extracting or booting the root filesystem. The next step is to bind the reachable toolchain graph to those exact base tuples and signed Noble package metadata. [Hosted Noble Base input proof](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46222861811)

## Lock the Ubuntu build toolchain inputs

The selected Canonical snapshot is `20261129T020000Z`. The three Noble, Noble updates and Noble security Release manifests independently verified under archive signing fingerprint `F6ECB3762474EDA9D21B7022871920D1991BC93C`. All six signed main and universe package indexes match their expected hashes and lengths, totaling 22,111,460 bytes. The first Windows intake expected a `Valid-Until` field that the signed manifests omit. The successor used the exact held manifests, checked their signed release dates against the snapshot, and added no APT expiry bypass. The two base indexes each contain two XZ streams. The first hosted job completed both simulations and then stopped at the original single-stream reader. The successor checks every stream, retains the cumulative output and dictionary caps, and decodes the same buffer that it hashes. [Canonical snapshot service](https://snapshot.ubuntu.com/) · [Retained first hosted attempt](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46224108044) · [XZ stream format](https://tukaani.org/xz/xz-file-format.txt)

At `f86543a22322ddd34cab4d7df493caae052a5210` and tree `c8e0147ac18efec158ef322a1b0a18786c0d713a`, the isolated hosted APT simulation used a local signed mirror and the authenticated 91-tuple base status. Both transaction reads matched. The lock records 23 explicit tool roots, 23 Essential seeds, 173 reachable tuples and 492 hard-dependency groups. The 104 simulated changes consist of 100 additions and four proposed changes to the build root's base packages, `perl-base`, `libc6`, `libc-bin` and `liblzma5`. Of the 69 unchanged graph tuples, seven are bound to the signed base image with their exact installed status and have no separate archive association in this snapshot. The 136 bounded-reader and resolver tests passed, as did both hosted product contract jobs. [Hosted lock](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46224546018) · [Parallel product checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46224545996)

All 104 changed package archives, totaling 122,798,260 bytes, were retrieved from the pinned snapshot. Independent readback matched the archive and source fields, 492 dependency groups and 493 provider edges. A separate read-only package audit rehashed all 104 archives and matched every embedded control package, version, architecture and source. It identified 26 packages with maintainer scripts and 49 with triggers. The first audit stopped because two Windows APIs reported different change-time values for the same file identity. The successor checked each API's stable change time separately and joined the held and named reads by volume, file ID, length, link count and modification time. No package script or trigger ran and the lock retains `ready: false`. Review the four proposed base replacements in the isolated build root and record the actual `awk` alternative. Provisioning, the offline builds, engine qualification and Linux package remain open. [Debian binary package format](https://manpages.debian.org/bookworm/dpkg-dev/deb.5.en.html)

| Retained record | SHA-256 |
| --- | --- |
| First Release intake refusal `linux-noble-snapshot-tcvlkn73` | `e3ed013a5baa204ce1332ba4ef376436df8045d1b036ad607dc55ec70ef1b535` |
| Three signed Release manifests `linux-noble-snapshot-vkhm622s` | `8d853d8530f1a6fed4d8b102de75d003543e6f55d0ae10731531876c5e922a1b` |
| Six exact indexes `linux-noble-package-indexes-nk14rg6a` | `d2360456e1513f767e8ed25566339cd9d7cc4d67427a0ab883a163f89da77568` |
| Hosted lock `linux-noble-toolchain-payloads-x3wnic1p/toolchain-lock.json` | `594c691b315f524d95890623d9b330be3338cc5ed8d593d218297d3f749e171b` |
| Exact package archive custody receipt | `27cea6ae15188eb03fa105c54373f5614f896df87ad2557751b3ac35b0177b64` |
| Embedded package control readback | `f9a7bf63a3e6a11192a518ed6bb8eaa4311f7ecb517d69135c1b815d93c1c53e` |

## Provision and verify the isolated Noble toolchain

The Ubuntu 24.04 hosted runner at source `e19fda2a01ac93a93d0addfadd15f9e82d32fde1`, tree `31fe978ff06985933eeda20090ade392963e9b44`, reverified the signed Noble Base archive and 3,416 ordinary entries before extraction. It acquired all 104 exact package archives and verified them again inside a disposable 3 GiB ext4 root. The root used separate mount, PID, network, IPC and UTS namespaces. After pivot and detach, it saw only its own filesystem, procfs, minimal device mount and private run mount. The host pathname socket was absent and the external TCP connection was refused. A restricted capability set and no-new-privileges were in force before package scripts ran. [Hosted toolchain smoke](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46226711027) · [Noble namespace controls](https://manpages.ubuntu.com/manpages/noble/man1/unshare.1.html)

APT used only the authenticated local mirror. Its simulation matched all 104 version and architecture changes. Provisioning finished with all 191 expected installed tuples and an empty `dpkg --audit`. `awk` resolved to `/usr/bin/gawk`. The C and C++ probes compiled, linked and ran as UID 65534 with zero effective, permitted, inheritable and ambient capabilities. Both ELF files were x86-64, with the expected libc or libstdc++ dependency and no RPATH or RUNPATH. The disposable process and mount namespaces closed and the loop device released. The parallel Windows and Ubuntu checks passed at the same source. [Parallel checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46226710986)

A second reader matched all 18 reported tool, compiler helper and library digests to members of the exact held packages or signed base. The first partial readbacks highlighted the need to include `pkgconf-bin`, the base image's `libstdc++6` and the compiler frontend package that owns `cc1`. The initial file comparison also included access time, which changes when a file is read. Those attempts remain separate from the completed digest join. The builder is ready for a reviewed configure and build recipe. FFmpeg and codec builds, qualified engine bytes, full source correspondence, Electron and clean-target package QA remain separate.

| Record | SHA-256 |
| --- | --- |
| Exact provisioning lock | `4e241b6bb334dff55096ada2db98f39742500ad0a84d61745d0bd04bb42ae829` |
| Installed tuple inventory | `7b2d6e6b17d083008dfa02048811aa05b03c6c8bc038c8c4fc663cc24d97f71d` |
| Independent archive member digest receipt | `a912f2defa41c669293f7c93d4bde0c2c335934a0e75cb59dc2e3396e726bfb6` |
| Hosted tool digest comparison | `2bdd18d5272c7db1a53059220740a78a6cb7da1cf774c6ef193bb32debd8e72d` |
| Unprivileged C probe | `e9da74de8fb80df37126eca7cf82d15857ecd848edd67699a96665ebb11f732e` |
| Unprivileged C++ probe | `befe5c04cca1aa08655d332616822d688b7a8bf0e5ac337fb3a153cf16c22f61` |

## Build the Linux engine twice in separate offline roots

The first hosted build at `458db149414c62a7990587f063849d7bce4b248c` launched independently on two Ubuntu runners. Both verified the 19 pinned source inputs, replayed the six Debian codec patches and the x265 archive version patch, and stopped at the same NUMA configure error. The Debian NUMA snapshot contains a generated `configure` but lacks the required `build-aux` files and `Makefile.in`. Neither job produced an FFmpeg pair. Both process and mount namespaces closed and both loop devices released. The comparator correctly skipped. The separate Linux toolchain smoke and the Windows and Ubuntu contract jobs passed on the same commit. [First engine run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46228385212) · [Toolchain](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46228385156) · [Platform contracts](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46228385163)

The retry adds the official NUMA v2.0.19 release distribution, 450,856 bytes with SHA-256 `f2672a0381cb59196e9c246bf8bcc43d5568bc457700a697f1a1df762b9af884`. It contains the complete upstream-generated build bootstrap. The held Debian inputs remain pinned. Comparing the two archives found 74 common files, including every file in the static library source list. Seventy-three are byte-identical and only the generated `configure` differs. The signed Noble package lock stays at 191 installed tuples. The retry also checks the FFprobe exit status and uses the normal installation prefix in FFmpeg's embedded configuration. Build outputs, reproducibility and product qualification remain open. [Upstream NUMA distribution](https://github.com/numactl/numactl/releases/tag/v2.0.19)

The second hosted attempt at `84b39ba2f4cddf152195efa4739ee182b19d7f0b` built the exact static NUMA and codec libraries in both roots. All three x265 depth configurations found the owned library and the linked 8/10/12-bit API probe ran. FFmpeg configure and `make -j4 ffmpeg ffprobe` succeeded on both runners. The first executable passed the x86-64, interpreter and non-executable stack checks, then the dynamic dependency check refused `libmvec.so.1`. Both roots closed before codec smoke or binary digest comparison. The independently held Ubuntu package includes this vector math library at `usr/lib/x86_64-linux-gnu/libmvec.so.1`, exactly 1,018,144 bytes with SHA-256 `0d658201b7db51447c7b860f3d9eddb04017439955f7b13d28541d609012c32d`. The retry binds that single library to the existing locked `libc6:amd64 2.39-0ubuntu8.12` package, checks its ELF soname and verifies the complete loader listing against the same narrow system-library paths. No compiler flags or package pins changed. [Second engine run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46228815738) · [Parallel contract checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46228815515)

### Verify the reproducible Linux FFmpeg 9.0.2 pair

At source `cad30a78461c6607130ecaa3ef2737a0658cbe31`, tree `c4a7639942b1d0aad6bcd90a34131106013657de`, two fresh Ubuntu runners independently provisioned the exact 191-tuple root, verified all 20 engine inputs and built in private filesystems with no network, UID 65534 and zero effective capabilities. Both runs closed their process and filesystem namespaces and released their loop devices. The independent comparison job verified both executable SHA-256 values and the digest of all three generated configuration records. [Paired engine run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46229704979) · [Windows and Linux contracts](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46229704981)

| Matching output | SHA-256 |
| --- | --- |
| `ffmpeg` | `0bda40fd4ce5f39321f5aa5a69a1aba42ce72a8fa246470777c3153d62d15dc0` |
| `ffprobe` | `97fba1d88bb8bbec6d3cc85aa2597075a676fb25413d24b3a9489c09452b9383` |
| Combined configuration digest record | `b2ecd562f085075afa9a724bdcf6e2bda9044435e9a1dd7b86f7a6be6d9b0aba` |

Both builds verified x86-64, the Noble loader, a non-executable stack, no RPATH or RUNPATH, and resolution only to the locked system paths. The loader listed `libc.so.6`, `libm.so.6`, `libmvec.so.1`, `libgcc_s.so.1` and `libstdc++.so.6`. Highest observed GLIBC requirement was 2.38. The four codecs and NUMA were statically linked. The 8/10/12-bit x265 APIs resolved. Both runs passed H.264, HEVC and AV1 at 8 and 10 bits with two generated frames per case, exact FFprobe format and frame counts, and strict decode. AV1 decode used the built dav1d library. This proves build repeatability and bounded codec behavior. The runners retained no downloadable binary artifacts. Independent private custody of the matching pair and generated build inputs, normal-service and clean-target qualification, and the final package remain open.

### Verify the exact upstream V8 base archive

Chromium's held DEPS pins `src/v8` to `fedd021b538607860f9c56e5c193ad8dcd4f2bb1`. The official raw commit hashes to that object and names tree `00db217eb135936ef281c222cb9d7eb0f2e2a8ab`. The independent mirror catalog reconstructed all 922 Git trees. The 31,510,509-byte official archive matched all 19,484 paths and Git blob IDs and all 154,133,856 content bytes, including 155 executables. The first verifier expected permission bits alone and refused `.bazelrc`. The held bytes use complete Git modes, including the regular-file type. The successor verified those exact full modes and all paths against the same sealed archive. No source files were extracted or executed. [Official V8 archive](https://chromium.googlesource.com/v8/v8/+archive/fedd021b538607860f9c56e5c193ad8dcd4f2bb1.tar.gz) · [Exact tree catalog](https://api.github.com/repos/v8/v8/git/trees/00db217eb135936ef281c222cb9d7eb0f2e2a8ab?recursive=1)

| Retained V8 record | SHA-256 |
| --- | --- |
| Archive | `bb7a2c1158f2d71b1891967ae33978568220e0a77389418319a1411c70f61930` |
| Initial refusal | `e50d09bb40ad33cb9feb179123df100ed0409d7663292cdd9e7158200c4add95` |
| Exact readback | `9a275f961414f34f6aa6360df2a1446bd244cac4beac394145d44388c582d31a` |

An independent reviewer replayed the 23 ordered Electron V8 patches in memory. All 120 hunks and 70 complete pre- and post-image checks matched. The final tree is `fdb8c58ec5ba0339836637e0e9342d24261501fa` with 19,500 paths. Preserving the verified final patch bodies as a separate custody overlay, other transitive inputs and the full Electron build remain open. [Exact Electron patch series](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/v8/.patches)

The durable V8 overlay now holds all 65 final touched bodies and maps every unchanged path back to the sealed base archive. The new custody set has 69 files totaling 8,714,810 bytes. A fresh separate reader rehashed all 19,484 base members, all 65 overlay bodies and all 23 patch bodies, and reconstructed every intermediate tree and the same final tree. It contains 19,500 paths and 154,206,883 source bytes, including 156 executable modes. Other Chromium and Electron inputs, realized build settings and application qualification remain open.

| V8 overlay record | SHA-256 |
| --- | --- |
| Final source manifest | `80fb94a1d334622b27dd06a7b07776d99bb95c5eb5ef54e6db95d2d583d9fb3d` |
| Ordered patch identities and evidence | `65928781c9e8ef4850499c3cd32e8e1e76b91d48e60140310cc31bec2a8e006b` |
| Sealed custody receipt | `acba46ed32a548532704f8d9342549633eed46e156eaa41c9be75d1180d1384d` |

### Bind the patched ICU data to the held Linux Electron archive

The held Chromium DEPS pins ICU `d578f2e8b7bd5938e21cfb6bf15c079e0aa5b738`, tree `1a597ddb83a0d67c5138b9ef1554a45d5d152ec7`. Reconstructing the 55,877,829-byte official Gitiles archive identified all 146 trees and 7,118 paths, totaling 229,197,947 content bytes, and matched the exact root object. The ordinary-file modes and binary preimage matched the pinned tree and patch. No source files were extracted or executed during intake. [Official ICU archive](https://chromium.googlesource.com/chromium/deps/icu/+archive/d578f2e8b7bd5938e21cfb6bf15c079e0aa5b738.tar.gz)

The only Electron ICU patch applied 101 exact text hunks and a Git binary delta. The binary reverse replay reproduced the original blob. The sealed overlay preserves five final bodies, and the complete manifest reconstructs the 7,118-path final tree `3c26cf5b5e41a32ec0260e4328e9c342fc1f0298`. Its 10,875,024-byte `icudtl.dat` is byte-identical to the member of the official held Electron 44.7.0 Linux x64 release ZIP, with SHA-256 `da53f0b69843aaa43315f0f210a67e4a874b0be338f3dae08ff57b8afe76ab0d`. This proves exact correspondence for that member. The remaining Chromium and Electron build closure and native Linux QA remain open. [Exact Electron ICU patch](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/icu/update_tzdata_to_2026d.patch)

| ICU custody record | SHA-256 |
| --- | --- |
| Original archive | `c9c16d9d3e016ca0dcfbe725784b3d3a2ef72f1f41818de0e6fbbd1936cc9c4c` |
| Base readback | `3cb95d8bba7874714661df74243b54e6770980fe62aa9fe1682c55b72bc4ed1d` |
| Patched source manifest | `56a7bf4c4ec268a06d444db77c6a2c4f1d7101037730b1f4b52e5a13fc5169e7` |
| Ordered patch evidence | `22e4316147d6912bc8be54f41f987d585f5d268e8e1d7157a89cb2a4197071dd` |
| Sealed overlay receipt | `3af25b22d59c13994b1f0ab1d711d2e1c54fc41d6fd3d90edf31ea66904dfa2e` |

Independent readback rehashed all base files, all five stored overlay bodies, the complete release ZIP and the exact patch. It reproduced the binary delta in both directions using a separate reader, then reconstructed all root and intermediate directory objects and compared the ZIP member again.

### Verify Vulkan loader and Linux build configuration source

Chromium's exact DEPS pins Vulkan Loader at `59a70594de4559fd3aed73fe8ac2d6c48ca002d4`, tree `be33fa781f99092596afc7897615202a41826cb0`, and Vulkan-Headers at `d314eae73fdc90847bb8304a86ee7c6a8ee023b6`, tree `818f84f6eeeb1d9ed24a3ba1cafd6c8f25b1e3e4`. Independent readback reconstructed all 40 and 13 trees and rehashed all 287 and 89 ordinary file bodies and modes from the held archives. Neither repository has a direct Electron patch series. [Loader archive](https://chromium.googlesource.com/external/github.com/KhronosGroup/Vulkan-Loader/+archive/59a70594de4559fd3aed73fe8ac2d6c48ca002d4.tar.gz) · [Headers archive](https://chromium.googlesource.com/external/github.com/KhronosGroup/Vulkan-Headers/+archive/d314eae73fdc90847bb8304a86ee7c6a8ee023b6.tar.gz)

The fixed loader target uses the pinned header target and produces `libvulkan.so.1`. Fixed Chromium Linux packaging consumes that target. The official held Electron x64 ZIP contains an x86-64 ELF with that exact SONAME, 2,483,336 bytes and SHA-256 `951c832a600fd72fc0eff1a42b8e251e81ea200a62499e74c86d4aeb3646aa34`. The expected library name, build dependency and source tree agree. Complete build configuration and binary reproduction remain open. [Fixed loader rule](https://chromium.googlesource.com/external/github.com/KhronosGroup/Vulkan-Loader/+/59a70594de4559fd3aed73fe8ac2d6c48ca002d4/BUILD.gn) · [Fixed Chromium Linux packaging rule](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/chrome/installer/linux/BUILD.gn)

The held Chromium `build_overrides/` subtree reconstructs Git tree `3ddd32e5890a86afac1d3ac9b7d684783607172e` from all 24 files. Its loader settings derive shared linkage from ANGLE, and the headers override sets the selected desktop surface macros. An earlier HEAD reported 8,158 transport bytes, and the independently verified GET contained 8,157. The file bodies, modes and tree are the identity check. The held ANGLE `gni/` subtree at `616f6f041eac83bc09e107dc9af7230e0c10cf52` reconstructs `58bb4a07a2e9b435db388460e27c4e958f421eaf`. Its sole `angle.gni` supplies the shared-loader expression. The held patch series leaves both subtrees unchanged. Electron's exact DEPS points generated GN arguments to Chromium, but the release job's realized `gclient_args.gni` remains unverified. [Chromium overrides](https://chromium.googlesource.com/chromium/src/+archive/2c592105bbcd9490a9894df48d0fe59b2c512651/build_overrides.tar.gz) · [ANGLE GN source](https://chromium.googlesource.com/angle/angle/+/616f6f041eac83bc09e107dc9af7230e0c10cf52/gni/angle.gni)

| Custody record | SHA-256 |
| --- | --- |
| Vulkan Loader source receipt | `deb1ab2a4276278ce6cfb5aef1cd13ead6363c6ee9205107411618763c636673` |
| Vulkan-Headers source receipt | `10f4fcc227220c153a9dcea0ae1d67f8a1a012bb6a7d42951e6dca6d564a1c2f` |
| Chromium overrides source receipt | `1e13c2e92fc9390aedb993899c4fae89d3d260a709325f407e6a41926e55fa07` |
| ANGLE GN source receipt | `537bb22bcf6b6b3c0d708fd1c5df1074b1168d7d15eac1f5200e96e955e28dfb` |

### Reconstruct the Electron FFmpeg overlay and Linux-generated settings

The exact Electron 44.7.0 FFmpeg patch series holds one patch. A private Git index applied it to the pinned Chromium FFmpeg tree. A separate byte-level replay matched the named hunk and reproduced the final `BUILD.gn` and root tree. Across 11,015 files, the only delta is the macOS install-name flag in `BUILD.gn`. The patched root is `6d382fda94e0eb014f6e68d7689696cd842e5e4d`, and the patched build file is Git blob `6e19f9e2776c6ab3946b2b94be13dbc60287eb54`. The held base repository and patch remain in custody. [Pinned Electron patch](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/ffmpeg/link_with_loader_path.patch)

The pinned common and release GN inputs select Chrome FFmpeg branding, proprietary codecs and a separate shared FFmpeg component. A fresh archive readback matched the released Linux x64 `libffmpeg.so` and both packaged license members against their held hashes. The library is an x86-64 ELF shared object, 2,801,752 bytes, SHA-256 `c4c805e46f957356f6b80be31999459e5f07e8b0c351221544ad43a16c980638`. The fork's license and README objects were checked against the exact source. The separate FFmpeg 9.0.2 app engine and the historical Electron build still have their own custody gates. [Pinned common GN settings](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/build/args/all.gn) · [Pinned release GN settings](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/build/args/release.gn)

A controlled reconstruction parsed the exact Chromium and Electron DEPS as data and reproduced the pinned depot_tools renderer for Linux x64. It resolved all 16 assignments in source order. Electron changes the overlapping `generate_location_tags` value to false. The sealed file has 516 bytes, no final newline, Git blob `2606245456ed0dffc00e482235bd46fa799f3827`, and SHA-256 `ef685a3a694ea1633fa3a4a8ed1e6885771612653981ff4f3683f986c05b4389`. An independent scalar parser read back every value, the encoding and the seal. The first envelope's incorrect version label is preserved with a superseding v44.7.0 receipt. The release cache file and its host depot_tools revision still need historical evidence. [Pinned Chromium DEPS](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/DEPS) · [Pinned renderer](https://chromium.googlesource.com/chromium/tools/depot_tools/+/38c391feba5fb96812f9028da12413ffc39df394/gclient.py)

| Custody record | SHA-256 |
| --- | --- |
| FFmpeg overlay receipt | `b31777b2f5223dc70335e88c8b42724bf0a588d336f1d55f8014ca03c2a8fee6` |
| Patched FFmpeg source manifest | `9f6a814150cd7b6bae873579e80db9b634d7c4186b4437575c02aaab7e502c6b` |
| Corrected controlled GN receipt | `a2a7abbeedc2caa99414c98e90fa594e3ec652f267f55df7aa103a6e7f5288aa` |

### Verify the pinned SwiftShader source and released Vulkan members

Chromium's DEPS pins SwiftShader commit `5b0479bd2d15058aaa9eb490e364f920ff824a8c`, root tree `854a99e477870834ca5fecc0a2c1ca7ed37b4cba`. The isolated bare fetch passed strict Git verification. The saved manifest reconstructed all 1,029 trees and matched 14,390 blob paths and nine Git submodule pointers. The pack and index were rehashed. Electron has no direct SwiftShader patch series. Independent source review followed Electron's Linux ZIP through its stripped library target to `swiftshader_libvulkan`. The reviewed Chromium GN path uses vendored dependencies. None of the nine recorded submodule pointers enter that static Linux x64 library graph. The realized release GN and link records remain open. [Pinned SwiftShader source](https://swiftshader.googlesource.com/SwiftShader/+/5b0479bd2d15058aaa9eb490e364f920ff824a8c) · [Electron release target](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/BUILD.gn)

The held Linux archive's `vk_swiftshader_icd.json` names the sibling `./libvk_swiftshader.so`. Both members match their sealed bytes. The shared object has 4,657,864 bytes and SHA-256 `f473264f0013f07345b5bb258dd12f10b461a291c578f32b7466c9000b662707`. The 107-byte ICD has SHA-256 `c9eef28b6b984fec220ef0abfecc40b502d46946706e47bfe97707027cb818bd`. This readback establishes the pinned source and exact release member identities. Binary reproduction and final Linux package qualification remain open.

| Custody record | SHA-256 |
| --- | --- |
| SwiftShader verification receipt | `2787738d3dd29c2360abb0f6de6dcb410663ff660dccb455d3f6481d6bf5c631` |
| SwiftShader complete tree manifest | `5e613230b2385716aadf4d6cb6fa2c586e114559658eaecbd454d1768fe5178b` |

### Verify the full ANGLE patch set and Chromium tree identities

Strict Git verification matched the complete pinned ANGLE tree `6d861736f5669858edb4917296278f1fdf34b647`. Its cached Git index replay and independent raw-byte replay agreed on all 27 ordered patches, 133 file sections and 252 hunks. Every hunk matched its declared line with zero offsets. Exactly 51 text files changed at their declared full blob IDs. The final tree is `cfc7b48abf63d6a60ffd22a952e8e386d8e3c75c`. The 4,070-path manifest has SHA-256 `3c8946d9e6791777acb9b14f3f376fcbfdac301cfce9a1bb080bc592fb10b3d5`. All 79 nested source pointers and the already verified `gni/` tree stayed byte-identical. Realized GN and nested source custody remain open. [Pinned ANGLE commit](https://chromium.googlesource.com/angle/angle/+/616f6f041eac83bc09e107dc9af7230e0c10cf52) · [Electron's ordered ANGLE patch series](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/angle/.patches)

The official Chromium tag supplied a blob-filtered shallow pack. Strict Git verification and independent raw-tree reconstruction matched 43,638 directory placements, 43,088 distinct tree objects, 497,035 blob paths and 270 nested source pointers. The original pack contains the pinned commit and those tree objects. Its initial file inventory binds 461,868 promised blob IDs. A subsequent readback probe using Git 2.40 unexpectedly added three of the pinned preimages as separate packs. The original pack hash and ref were reverified and all three additions were retained. Subsequent local readers deny Git transport explicitly.

Two independent readers derived the same 798 first-touch existing blob IDs from Electron's 272 Chromium patches and the pinned base tree. The plan covers 1,067 change sections and 2,192 text hunks, all anchored to full blob IDs. An initial bulk Git fetch and a bounded retry hit transport timeouts before writing a pack. Direct official file reads then hit HTTP 429. The reader stopped. Independent readback verified all 254 retained bodies against their pinned Git blob IDs, including eight complete objects written before the reader could log them. The direct database has 544 outstanding objects. The archive endpoint also returned HTTP 429. Resume after the source service allows further retrieval. Whole-tree body custody, the ordered Chromium replay and realized build remain separate work. [Pinned Chromium source](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651) · [Electron's ordered Chromium patch series](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/chromium/.patches)

| Custody record | SHA-256 |
| --- | --- |
| ANGLE patch receipt | `f45e27085190ab47f78545e6b932b6cecf190a4ac9daf9768312b06179f474b4` |
| Chromium filtered tree receipt | `07482b297b218ea3f9b6a5c3c402b2d09d3c0348229f9d48dc709ce7c4a1afb1` |
| Chromium first-touch plan | `e1789f5ea63a0908ef2e71fb5e0c58d63aa37ce066625aa6a5689a130627bc4a` |
| Chromium requested blob IDs | `8b3abf4e917ccc473f369ea08126894fbef212a29976176bd8e77f21a0ad463d` |
| Chromium partial direct readback | `32d5eccd03a4fc98cb12738071b4e9f2dd1cd777e6a85960bcf6e8986b438fb7` |

### Complete the pinned Chromium patch replay

The official Chromium GitHub mirror matched the pinned commit and root tree. A known blob matched bytes from the held official source. Thirty-four small authenticated read queries recovered the 544 missing objects, each rehashed as a Git blob before intake. The joined database re-read the 254 retained direct objects and all mirror objects offline. All 798 preimages now match, totaling 31,569,815 bytes. The earlier transport timeouts, HTTP 429 and partial intake remain preserved. [Pinned Chromium mirror](https://github.com/chromium/chromium/tree/2c592105bbcd9490a9894df48d0fe59b2c512651) · [GitHub Git blob fields](https://docs.github.com/en/graphql/reference/git#blob)

A private cached Git index and a separate raw-byte replay passed all 272 patches, 1,067 change sections and 2,192 text hunks. Every full preimage and postimage ID and recorded mode matched. Both replays had zero offsets. The one rename changes an intermediate addition; the final overlay modifies 798 existing paths and adds 65. The raw verifier's first attempt refused the rename's explicit `100644` mode. Its preserved successor verified that the declared mode equals the prior mode and completed an independent fresh readback. [Ordered Electron patch list](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/patches/chromium/.patches)

Both methods produced tree `b36abd85da457e58d1b3c98a5862d6e3446ffe6e` and the same 65,183,402-byte manifest for 497,370 leaf paths. The output object store binds the 863 changed files to verified bodies. The base tree anchors the remaining path identities. Unchanged promised source bodies, the 270 nested source trees and the realized Electron build still need separate custody and verification. Fresh app engine and package qualification remain open.

| Local custody record | SHA-256 |
| --- | --- |
| Complete preimage intake | `97a56ee5b70650e2fe8f3975e570bde55d4ad704609967356ffe1462dca84f1a` |
| Cached Git index replay | `f700db1fd70741cbacfb2dbef0064d65cb559931cdab9faee47321521327c5e7` |
| Independent raw-byte replay | `c83b066c4f6daa912f551ef55fd97af91fedc0a0c14e0a3fb5c351eb9a148de4` |
| Preserved first raw-verifier refusal | `af22753c4bc755f18ba61941a3841f2087a36972ea36cdc0167df2a21644ac48` |
| Complete patched Chromium manifest | `7bf9fc437996d15ba6bc233679184af9b660578be0ed1b9f5a18432ab02165bc` |

### Verify the pinned build tools, LLVM source and Clang build inputs

Strict Git verification and independent tree reconstruction matched all 1,054 GN, 833 depot_tools and 163 Ninja source leaves at their pinned trees. The held x86-64 GN and Ninja CIPD ZIPs and all embedded members were rehashed. Chromium's pinned GN revision is `641ace93dd9560e75e7add0d08f77b446fbb3b78`. The official publisher tagged that source on the retained CIPD instance. A separate cryptographic check used Google's published P-256 key to verify the envelope that binds the exact instance and ZIP digest to a passing level-0 VSA. The signed statement's scope is the named policy and artifact. The build recipe and source-to-binary evidence remain open. The held depot_tools tree binds the exact `gclient.py` renderer used by the controlled GN derivation. The historical Electron host's checkout remains open. [GN source](https://gn.googlesource.com/gn/+/641ace93dd9560e75e7add0d08f77b446fbb3b78) · [Google's VSA verification key](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/verify-control-plane-vm-integrity) · [Pinned depot_tools source](https://chromium.googlesource.com/chromium/tools/depot_tools/+/38c391feba5fb96812f9028da12413ffc39df394)

The Ninja ZIP README names upstream v1.12.1 and declares no local modifications. Its notice matches the tagged source byte for byte. The held CIPD provenance names the exact ZIP digest, LUCI's 3pp entry point and 933 CIPD materials. The matching historical recipe selects the official upstream tag, builds in CMake Release and runs `ninja_test`. Its README template matches the packaged README exactly for v1.12.1. The parsed provenance signature, unique producing recipe revision and exact build environment still require separate verification. [Upstream tag](https://github.com/ninja-build/ninja/tree/v1.12.1) · [Exact historical recipe tree](https://chromium.googlesource.com/infra/infra/+/35cfc74e0d3d039ac645d87742af129a30780fc3/3pp/ninja/ninja/)

The complete pinned LLVM Git tree `16231c353c1d79b94ad3836849ebf7c10a0eeb01` has 178,371 leaves, including the compiler, linker, runtime and source notice files. The held Clang Linux archive's `cr_build_revision` and exact Chromium recipe name the same revision printed by the archived BOLT build stages, `53d18800eda3b7407e53366f27ca78e922c6e0db`. Two archive readers matched all 1,132 file bodies and modes and recomputed all 119 Git trees in Chromium's `tools/clang`. The first comparison assumed the base and Electron-patched subtree were identical. The retained successor matched the single expected `scripts/update.py` change, which handles broken symlinks during timestamp restoration. The version and pinned compiler archive remain the same. [Pinned LLVM commit](https://github.com/llvm/llvm-project/commit/53d18800eda3b7407e53366f27ca78e922c6e0db) · [Exact Chromium Clang recipe](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/tools/clang/)

The public companion Clang build log confirms the LLVM checkout, bootstrap and instrumented compiler, profile generation, final compile and BOLT stages. Five build-log inputs now have exact held generations, stored sizes, official MD5 and CRC32C checks and independent SHA-256/MD5 readback, totaling 90,023,430 bytes. The build log uses unversioned input URLs. The held generations predate the recorded build, and the historical bytes downloaded by that builder remain unverified. [Generation-bound Chromium build log](https://storage.googleapis.com/chromium-browser-clang/Linux_x64/clang-llvmorg-23-init-19482-g53d18800-1-buildlog.txt?generation=1781627382459910)

The complete Chromium archive endpoint returned HTTP 429 on GET and produced zero bytes. The independent bounded reader passed a held Chromium subtree fixture and synthetic malformed-archive controls. Whole Chromium source-body closure, nested source and the realized Electron build remain open.

| Local custody record | SHA-256 |
| --- | --- |
| Build-tool source and exact package readback | `368220fc0bb777d6aad23172dc5b6e6c0290b35c2089df07b9263cb15748e773` |
| GN official metadata and VSA verification | `1df13cacf406412553becb1bd24dea6e29994bcf2c68be45a8c5644b95c9a1d5` |
| Ninja exact historical provenance readback | `a5de1ca6138482ad6f501fa2e2b05e9dc577b84f6e7a5d6611af73fda9942364` |
| LLVM and Chromium Clang tool-source readback | `d4c64de598a827ce31b265ead609272ebdc3a5dbade395416eee99b060c2ffec` |
| Official Clang log and recipe evidence | `ac70b01f3ad68d5ca3085bd5a8bea0a433a74321127adc5c9047830bb58aba72` |
| Five exact-generation Clang build inputs | `19d5f0b3d5dfe3b3e39323dba326fdafd638e30d42a053b18f81c2c29eef6409` |
| Retained full Chromium archive transport refusal | `d709f77f1d55bbe019e4f1219285a1135c24e3202df114b63b7a8a51236e6f59` |

### Seal the complete Chromium main source and direct library notices

A fresh official Git transfer holds the complete exact Chromium main repository at `2c592105bbcd9490a9894df48d0fe59b2c512651`, tree `c91b573dac0b8675109dcedb2f84ce6e9019c9fb`. The first full Git attempt hit an eight-minute transfer limit and stopped with an incomplete 1,296,869,437-byte pack. The original partial pack and closure receipt remain preserved. The successor kept the capacity guard and used a progress-based stall limit. It closed with a complete 1,427,252,397-byte pack. Its raw tree manifest matched the earlier filtered receipt byte for byte. With Git transport denied, strict connectivity and pack verification matched exactly one commit, 43,088 trees and 461,868 distinct file objects, totaling 3,677,411,953 blob bytes. [Exact source revision](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651)

The exact patched object store also resolved every source body directly against the full base. The same `b36abd85da457e58d1b3c98a5862d6e3446ffe6e` manifest has all 497,100 file paths and 461,932 distinct available blobs. The graph records 270 nested source pins. The remaining nested stores and the realized Electron release build still need verification. This supersedes the earlier main-repository missing-body checkpoint.

Electron's fixed Linux source graph directly names libyuv, BoringSSL, Highway and Skia. Exact Git and independent byte replays verified the two libyuv, two BoringSSL and three Skia patches, with zero offsets and unchanged tracked notices. Highway's complete 278-file tree matched the Chromium pin, with its tracked wrapper and source pointer unchanged across the Electron patch set. [Fixed Electron build rules](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/BUILD.gn) · [libyuv](https://chromium.googlesource.com/libyuv/libyuv/+/26e56be0f984af3dae4d0c0ab7a0bac8ac20e1b0) · [BoringSSL](https://boringssl.googlesource.com/boringssl/+/572a4c68475d284b34675f45ddbb9c158ef3c2ae) · [Highway](https://chromium.googlesource.com/external/github.com/google/highway/+/2607d3b5b0113992fe84d3848859eae13b3b52c1) · [Skia mirror](https://github.com/google/skia/tree/e8efd15f214a4d59b427f55f7769b6dbbb09bbcc)

Six named credits entries were reopened from the exact Electron Linux ZIP. Both BoringSSL entries, the libyuv license entry and the Skia entry are byte-identical to the corresponding held license bodies after decoding HTML entities. libyuv's separate `PATENTS` source file remains held. Chromium's pinned Highway wrapper identifies its own `LICENSE` for distribution. One Highway credits entry matches that wrapper byte for byte. The other matches after line-ending and surrounding-whitespace normalization. All distinct raw sections remain bound to the held credits member. Final package notice and delivery requirements remain open.

| Local custody record | SHA-256 |
| --- | --- |
| Preserved first incomplete full Git transfer | `830fef71246ecaa3aefeb59310328dcc6b7a69b9f4ee986d6298ffc80bbeff1a` |
| Complete Chromium base Git pack and object verification | `8187bc3864f3f14a049e4dbc04c76a9e2772fbdd5a407dcf1e6c047474dc6aac` |
| Complete patched body availability and Highway wrapper readback | `520d7958a2b489c50fafc23af5cb0f6c2fa6e103b73dab9c0172e6b7a7a08080` |
| libyuv patched tree | `5f062ab6cb28c6ecccd71687c9af4a4c1f91f658509e92f51a189384a4e9c12b` |
| BoringSSL patched tree | `ade826f00f58d6628c311a46c5a279d6aec7c39248c4a9aca9d4b6ca95d2a02c` |
| Highway pinned tree | `554a997f8a2f745be5cdc85ff7178725862d8d0c9bd17eb4b1a8c82166538a9c` |
| Skia patched tree | `514164ff948e39995497bfa6468bc6a09ee7392d152cb792c6153251bce024e4` |
| Shipped credits section identity and source comparison | `3a4fd392e48693bb95c3cdbb6c77bd9a119d14108c356656bc94b1c5453d3e4d` |

### Verify the LevelDB production source dependencies

The pinned Electron production target depends directly on Chromium's LevelDB target. Its fixed Chromium rules select the LevelDB source and the RE2, CRC32C and Snappy dependencies. All four official shallow stores matched the independently read commit and root tree. Strict Git verification and fresh offline readback covered 387 leaf paths, 6,111,567 source bytes, and every pack and named notice. All 184 literal source paths in the four Chromium build wrappers resolve to the held snapshots. The seven nested source pointers remain recorded. None is directly referenced by those literal wrapper source paths. [Fixed Electron build rules](https://github.com/electron/electron/blob/61f55c4ce540416b3e43f75f6c0f125d22e5e908/BUILD.gn#L588) · [Pinned Chromium DEPS](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/DEPS)

| Dependency | Exact source commit | Exact root tree |
| --- | --- | --- |
| LevelDB | `7ee830d02b623e8ffe0b95d59a74db1e58da04c5` | `3da4be7481faec7a2103432e0ed8f0aeaa00cc3a` |
| RE2 | `972a15cedd008d846f1a39b2e88ce48d7f166cbd` | `c32c4a66c2376aa0b32d6313346dd0e41dabe93d` |
| CRC32C | `2bbb3be42e20a0e6c0f7b39dc07dc863d9ffbc07` | `8de2c11aa592e981680c7474f9e858814020acae` |
| Snappy | `32ded457c0b1fe78ceb8397632c416568d6714a0` | `b7e02e09ad4a56bdaf5b4117f88f9214dae47700` |

The pinned DEPS and Chromium Git pointer agree on RE2. Its wrapper README names an older revision. The hold includes the README and a byte-identical match between the wrapper license and the exact source license. The sealed source receipt is `8219cbb1af6b0a1e47f539d663b27266ef4aa547da027e2c473eba3d9679d8ca`. These are source and fixed build-rule checks. The realized Electron build and final source delivery still need verification.

### Prepare the exact private Linux engine handoff

Both hosted Noble job logs independently identified the same five files. An offline checker reproduced the combined configuration SHA-256 from the three ordered ASCII filename-and-hash rows separated by line feeds. It accepts only the exact received file hashes and rechecks their identities against the held handles and ordinary named staging paths. The matching inert fixture passed. The changed configuration, missing pair member and hard-linked binary fixtures were refused. The first stricter fixture run was preserved after Windows returned different change times through named and held stat calls. The successor compares change time within each API and verifies the shared identity at the crossing. The checker performs byte verification. The actual engine handoff and clean-target loader evidence remain open. [Paired hosted jobs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46229704979)

| Private handoff file | SHA-256 |
| --- | --- |
| `ffmpeg` | `0bda40fd4ce5f39321f5aa5a69a1aba42ce72a8fa246470777c3153d62d15dc0` |
| `ffprobe` | `97fba1d88bb8bbec6d3cc85aa2597075a676fb25413d24b3a9489c09452b9383` |
| `config.h` | `0a26d4c4c1bcf77f08538e37949e802ffe799fc9daffd086ed3d883c149b63ac` |
| `config_components.h` | `7bcb9414b8567de14f87954d96bdda3f3bfe9f784105fddea369c8dbe37eeafb` |
| `ffbuild/config.mak` | `db4c32f7cf89ea37726e1be512a9c9d2bfdae6347b4c20e91adb959a2bb5ebc8` |

The checker fixture receipt is `0cef907c8944b076fc83427f689bc784724fac60277bfbb96d5f696365f1e067`. The combined hosted configuration record is `b2ecd562f085075afa9a724bdcf6e2bda9044435e9a1dd7b86f7a6be6d9b0aba`. Private intake still needs the named build and handoff route, the actual five files, and their build, source, and notice records. The successor builds link dav1d and SVT-AV1 statically. Both reported the same dynamic system library set including `libmvec.so.1`. The reviewed rebind must carry that loader and source/notice delta through current route policy, the regular Linux shell and service, and the package inventory.

### Check a Noble clean-target loader receipt

The standalone [Noble receipt checker](../../scripts/check-noble-engine-loader.cjs) checks a JSON receipt from a separately verified Ubuntu 24.04 x86-64 target. It matches the five recorded handoff file hashes and binds each executable's labeled capture to that role's hash. Capture each role from the same held file with `readelf -hW`, `-lW`, `-dW` and `-VW`, and with the verified system loader's `--list` in the clean environment. Retain the exit status, stdout and stderr for every call. The receipt points to the independently verified target provisioning record and includes the observed alias, canonical path, bytes and SHA-256 for every resolved file. The test fixture documents the exact structured fields. [GNU readelf options](https://sourceware.org/binutils/docs/binutils/readelf.html) · [Receipt fixture](../../tests/noble-engine-loader.test.cjs)

The checker distinguishes direct ELF requirements from the loader closure. It checks the x86-64 interpreter, non-executable stack, dynamic directives, complete ABI version records and the following fixed system-library closure: the loader, libc, libm, libmvec, libgcc_s and libstdc++. The observed maximum required GLIBC version must match 2.38. The held `libmvec.so.1` must match all 1,018,144 bytes and the signed package digest. Unknown, unresolved, duplicate or foreign paths and dirty tool results refuse. The returned status records consistency of the supplied receipt. The approved target setup and held-file capture supply its provenance.

The authorized checkout and hosted summary still contain the digests of the two executables and three generated configuration files. A trusted hands-on target check awaits those five private files, their custody records and capture on the verified target. The existing Linux engine and package bindings retain their own evidence.

The standalone checker passed its normal command entry and all 26 controlled receipt cases. The combined loader, TS seek and owned-run tests passed 73 checks.

The existing audit-only ASAR fixture passed on Windows at `8758aa67e07d6bcb025f43d0fea9736ec81267e8` with Node 24.14.0 and the installed ASAR 4.3.0. It verified the exact member set and whole archive identity, refused missing or mismatched member claims, and closed its isolated fixture directory. Receipt `b9768b9c9065d1118abbc58f2c1d5fd51b8a2fe7808f44bc71c937ed7387c56d` covers the inert audit fixture. Exact native package qualification remains due.

### Verify the Chromium Linux x64 Rust toolchain archive

The fixed Chromium Linux configuration enables Rust and reads `third_party/rust-toolchain/VERSION` during GN generation. The exact official archive generation `1783367871911099` matched the DEPS pin of 274,786,408 bytes and SHA-256 `1753392d6fe791a5ce743bfc70f45e151ee27bcccede516fb221b023f2c06a05`. Read-only archive inspection verified all 8,377 member entries, including both contained symbolic links. It confirmed the `rustc`, `cargo`, `rustdoc` and `bindgen` members, a bundled standard-library source marker and 17,042,200 bytes of named notices. The 141-byte VERSION identifies Chromium Rust `b998449636a48e2c4a362809085b600a0174e1f2-5` and `llvmorg-23-init-19482-g53d18800`. [Chromium input pin](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/DEPS)

The first reader stopped at its 4 MiB notice allocation cap. The successor used bounded streaming to hash the full notice from the same held archive. It extracted and executed no toolchain program. The verified archive supplies a GN input. The corresponding source-and-build closure and the realized Electron build remain open, including the Rust, bindgen and Crubit source recipe and exact stage inputs. Private readback SHA-256 `e15da5239690ed44bac2007c42351b4661792b27762f1c2325406dca231c46fd`.

The held recipe pins Rust `b998449636a48e2c4a362809085b600a0174e1f2`, bindgen `d874de8d646d9b8a3e7ba2db2bcd52f2fba8f1f5`, Crubit `de30c70a405bd60f09168cfa596150bad1eb9ce9` and LLVM `53d18800eda3b7407e53366f27ca78e922c6e0db`. Its expected `src/stage0` SHA-256 is `ee610c286b028bb69a7778b566a2a4352ef0d8ca5499700d7c9cfa70fa92b306`. The workspace submodules, fixed Cargo vendor inputs, stage downloads and historical builder checkout still need exact correspondence. [Official archive](https://storage.googleapis.com/chromium-browser-clang/Linux_x64/rust-toolchain-b998449636a48e2c4a362809085b600a0174e1f2-5-llvmorg-23-init-19482-g53d18800.tar.xz?generation=1783367871911099) · [Chromium Rust build recipe](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/tools/rust/build_rust.py)

### Verify the held standard-library vendor files and bootstrap input locks

The held Rust archive's standard-library `Cargo.lock` and `Cargo.toml` match the canonical blobs at the pinned upstream root tree `b4418e765cec651a30ba916a82c6dd20b3488cf7`. An offline archive pass matched all 30 vendored crate checksums to the registry rows and all 1,161 declared file SHA-256 values. No extra regular vendor paths appeared. The first parser stopped on Cargo's additional `$comment` field. The corrected pass checked the required package and file data and preserved the initial refusal. [Pinned standard-library source](https://github.com/rust-lang/rust/tree/b998449636a48e2c4a362809085b600a0174e1f2/library)

The four fixed upstream files `src/stage0`, root `Cargo.lock`, root `Cargo.toml` and `.gitmodules` added 235,113 raw source bytes. All matched their exact Git blob IDs, and `src/stage0` matched the independent Chromium SHA-256. The saved index records 564 bootstrap checksum declarations, 661 compiler lock entries spanning 536 registry and 125 workspace packages, and 12 exact gitlinks. The stage0 compiler is beta build `0417c25868d6dfbd1c291dfeae950504faa6f790` dated May 31, 2026. Its Linux x64 cargo, rust-std and rustc XZ hashes are recorded. The bootstrap packages, compiler source and registry payloads, and source submodules remain separate custody work. The isolated Electron build and private Linux app engine handoff remain open. Readback SHA-256 `6b591bc19e47716594b06bac42e5bcc58929b4efbff9e7919971fd1215e37b57`. [Pinned Rust commit](https://github.com/rust-lang/rust/commit/b998449636a48e2c4a362809085b600a0174e1f2)

### Verify the Rust bootstrap archives and three upstream source trees

The retained Linux x64 beta stage0 inputs are held from the official Rust distribution dated May 31, 2026. Independent readback matched all 122,002,568 bytes to the held Chromium `src/stage0` manifest. The original transfer kept complete Cargo and two interrupted prefixes. Its successor matched the original official ETags and all five exact HTTP 206 byte ranges. Fresh readback checked both preserved prefixes, all resumed byte ranges, the final archives and their manifests. The three compressed archives were verified without installing or executing their contents. The stage0 readback SHA-256 is `25f36c73af5010b3076f90d7f6b1be062b8f2cdb8d15321d8e4a3483c6e5fdd0`. [Pinned Rust stage0 manifest](https://github.com/rust-lang/rust/blob/b998449636a48e2c4a362809085b600a0174e1f2/src/stage0)

| Held input | Bytes | SHA-256 |
| --- | ---: | --- |
| Cargo beta | 11,147,312 | `53a486f2e75ac6a05497181ef7a2c2c58ace6e5be401f1be0c1e8c9d3c9d306a` |
| Rust standard library beta | 30,114,636 | `ebe326c6bcdd77399cc451dcb999dc61c0175ede55ec1153c9693bdbdabfb7db` |
| rustc beta | 80,740,620 | `660b1974618b830ea396379b8adc3ce77fc8632510bbd60caddffb0b0173d130` |

The official bindgen and Crubit archives matched every published blob path and mode and reproduced all tree IDs. GitHub's recursive Rust catalog omitted 26 entries. The initial strict catalog check remains failed. The additive successor independently hashed complete member bodies from the held Rust archive, joined the twelve gitlink pointers from the prior verified Rust lock index and reconstructed the exact Rust Git root. All 64,948 returned catalog entries matched the reconstructed tree. The separately attempted bare Git transfer was retired after using the verified archive path. Its incomplete pack was preserved and its managed processes closed.

| Source | Held blob paths | Trees including root | Exact root |
| --- | ---: | ---: | --- |
| [bindgen](https://github.com/rust-lang/rust-bindgen/commit/d874de8d646d9b8a3e7ba2db2bcd52f2fba8f1f5) | 1,361 | 40 | `df751cbe59d7058f05fe731b4c7b4951e4fbd54c` |
| [Crubit](https://github.com/google/crubit/commit/de30c70a405bd60f09168cfa596150bad1eb9ce9) | 2,278 | 440 | `abb9443aa454b119c27f211bbe171ab78fe383bb` |
| [Rust](https://github.com/rust-lang/rust/commit/b998449636a48e2c4a362809085b600a0174e1f2) | 60,361 | 4,602 | `b4418e765cec651a30ba916a82c6dd20b3488cf7` |

Readbacks rehashed both standalone `LICENSE` files and the Rust root copyright, license and license-metadata files. The Rust successor SHA-256 is `a328c9ec14f4006956b22dac11ccb4d6cadba2928742becacc58170f5dc90409`. The two companion source readback SHA-256 values are `94ccefdc9f6b3c257d0870189a19bdd3f31dd0a7b6347ed4de7d7719040ee100` and `7ba096df390b41519627df223b881b30cf387d7189f60333ec98a840380ae91f`. The retired transfer receipt is `db2842707df4b5adca45af9f7bf693dc3952cf2b055458de5a9ca9373419a802`. The twelve nested source bodies, compiler registry inputs, shipped notice mapping and realized historical Rust toolchain build remain open. The private app engine kit and clean Linux execution target remain separate gates.

### Verify Rust nested trees and locked registry inputs

The pinned Rust root's twelve direct gitlinks now have complete local Git stores tied to their declared upstream repositories. Strict object walks, raw commit hashes, fresh tree manifests and license file readbacks matched all twelve, including GCC `6f155cc3f5a2dff33afe6cc3ed6c2e0e605ae6a3` and LLVM `ec9ab9d68bf7a0e86b2ddf3c0e6e3c4620e02961`. The 349,367 path entries contain no further gitlinks. The two checks also inventoried 26 root notice files. GCC and LLVM have their own tree identities. The Rust LLVM gitlink and Chromium's separately pinned `53d18800` toolchain provenance both stay recorded.

| Exact input | Verified extent | Receipt SHA-256 |
| --- | ---: | --- |
| First ten nested Git trees | 22,158 path entries | `852c445b392272f8ee0659aabe6bfcb1bb6d297216d8bc0a131bfdb417b7718e` |
| GCC and LLVM nested Git trees | 327,209 path entries | `cd3aabc161413ee823bcd2cfa8b5946b63c84e689843861687d351774cb734e6` |
| Rust compiler workspace registry | 536 exact archives, 92,032,596 bytes | `5d8ac17d74f15636e2bd847980e7057c54f1b48e6756c7167897730eaf02edba` |
| Cargo workspace registry | 543 entries, with 192 reused and 351 new archives | `8f017a1d850e6f9cae4f8a6578390ff72c9a427ff571fe86a8f3ff96901dcd75` |
| Crubit workspace registry | 101 entries, with 91 reused and ten new archives | `c04a2dc3113971d123fc848f045dd6d300dde150c215a8a6398a8caf7017a555` |

Registry custody is 897 distinct SHA-256-verified public archives and 166,620,433 compressed bytes across the three locks. The original compiler, Cargo `fe63976b` and Crubit `de30c70a` lock bytes bind the package, version, registry and digest of every row. The Chromium recipe builds Cargo and uses `--locked` for Crubit. Bindgen's held source lock is a baseline. The historical Chromium Bindgen invocation omits `--locked`, so its realized registry resolution still needs to be established.

The isolated historical Rust build, shipped notice mapping, exact private five-file FFmpeg engine intake, and clean Noble x64 native execution remain open. The held records and archives are source custody. No local system tooling was installed or changed during these checks.

### Verify the offline Noble build input set

A private prestage now holds all 137 pinned offline inputs, 200,343,032 bytes in total. The 26,035-byte manifest matches the independently assembled manifest byte for byte. It covers 20 engine build inputs, 104 exact Ubuntu packages, four signed Base inputs, three InRelease files and six package indexes. The tracked provisioning lock and patch hashes matched the held plan. A first prestage preflight rejected the three signed Universe package paths before copying any inputs. The successor checked the exact package paths against the authenticated archive and rehashed every stored file. The first result was preserved.

| Readback | SHA-256 |
| --- | --- |
| Canonical manifest | `ae646a5ec77d9d5d818ec7821d57e210569e0a46eadd61a4839e470cb0b265a9` |
| Independent custody receipt | `bee521c6db4f86cac60c06b159753c380c8ac8abeacc030196a7239a02ec9301` |
| Provisioning lock | `4e241b6bb334dff55096ada2db98f39742500ad0a84d61745d0bd04bb42ae829` |
| Build patch | `3c064893a6575fcff9a3ad4d33bbcf62639c3ed77c6551e36657a228a8bda1fb` |

The receiving builder still needs to verify the signatures and package inputs, construct the offline mirror and generated plans, and retain the exact engine pair and three generated configuration files privately. Native loader and product checks need a separate clean Noble x64 target. [Two hosted matching build digests](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46229704979)

### Verify the complete offline Noble receiver stage

The private receiving stage now contains 163 verified payload paths and 222,537,205 logical bytes. These include 137 same-volume copies of the transport inputs, six package-index aliases, 14 engine source derivatives and six plans. A fresh check verified the Canonical Base signature, the three Noble InRelease signatures and the FFmpeg source signature against the documented keys. The final manifest matched the independent expected manifest byte for byte.

The generated provisioning plans describe the exact 191-package inventory and match the hosted inventory digest `7b2d6e6b17d083008dfa02048811aa05b03c6c8bc038c8c4fc663cc24d97f71d`. The 34-row engine source plan SHA-256 is `6b8475f37f87c22de4557faf13ecd14d187ab47157887661da8ce32f3b428418`. The receiver took zero package or engine processes. The named private builder still needs to run the isolated native provisioning and build, retain the exact five engine files, and hand them to a separate clean Noble target.

| Receiver evidence | SHA-256 |
| --- | --- |
| Expected and observed payload manifest | `53bbd3f2c0e3ce6da7d4b1561c77f68bac78684655e5ec42caab0f10df9f76dc` |
| Passing receipt | `813603c82608334f3b83717e3cc0efea3436cee1e97c0308d62a9696d395e012` |
| Reusable receiver script | `4343c24a18218c4eadd16556966a1550c358edcda6863527b9eea1dc7bb17d13` |
| Preserved first receipt | `d125199d4b49a490c9cb1e9fd9deb1559ef6859fc14b66ade48d0292595d060c` |

The first attempt authenticated all five signatures, then stopped while validating an unrelated signed DEP-11 path. The successor selected the exact required package-index entries from their signed SHA-256 sections in a fresh directory. Both attempts retained the original transport bundle intact.

### Recover the observed Linux x64 Bindgen build inputs

The official Chromium staging log matches the published Rust toolchain build. Its staging and production archives share the same 274,786,408-byte size, MD5 and CRC32C. A fresh read of the held production archive matched that MD5 and its retained SHA-256 `1753392d6fe791a5ce743bfc70f45e151ee27bcccede516fb221b023f2c06a05`. The complete 2,139,761-byte log matches the official generation's MD5 and CRC32C. [Official build log](https://storage.googleapis.com/chromium-browser-clang-staging/Linux_x64/rust-buildlog-b998449636a48e2c4a362809085b600a0174e1f2-5-llvmorg-23-init-19482-g53d18800.txt?generation=1783365585170598) · [Chromium build recipe](https://chromium.googlesource.com/chromium/src/+/2c592105bbcd9490a9894df48d0fe59b2c512651/tools/rust/build_bindgen.py#209)

The fixed log segment names all 42 registry packages by compiled version plus the two Bindgen 0.72.1 workspace packages. Cargo targeted `x86_64-unknown-linux-gnu` with `--no-default-features --features=logging,static --release --bin bindgen`. The observed rows all matched pinned source-lock Git blob `3f27811054c7b3cb9a9ce5066cf92b1609be5430`. Thirty-six official archives were added and six existing archives were independently rehashed, for 4,395,522 bytes of observed crates. The 48 other registry rows in that source lock remain outside this observed build set. The log establishes the observed versions and requested feature flags. The builder's final lock bytes and the realized feature and native link graph still require verification. [Pinned source lock](https://github.com/rust-lang/rust-bindgen/blob/d874de8d646d9b8a3e7ba2db2bcd52f2fba8f1f5/Cargo.lock)

The logged `version:2@6.0.chromium.1` ncursesw dependency was retained from immutable CIPD instance `wlV9jhhBlWqAt7hc0o2LrbLm962gy4gophzI66g9YFcC`. The ZIP passed all 35 CRC checks and contained the static library set. Its inventory has no standalone notice file. Match the source, patches and notice to the exact native input before claiming release source closure. [Official CIPD instance](https://chrome-infra-packages.appspot.com/p/infra/3pp/static_libs/ncursesw/linux-amd64/+/wlV9jhhBlWqAt7hc0o2LrbLm962gy4gophzI66g9YFcC)

| Held input or readback | SHA-256 |
| --- | --- |
| Complete official build log | `493afa628f11a9e270c5fb86bc0b7545dfaf848465cc7f7f5d19fe474358beb7` |
| Exact 3,664-byte Bindgen excerpt | `be1673db4b5263897e0d6c03317a47ad26dec481db8fee50579f7392ac3a09cf` |
| Staging and production archive readback | `37f095d115d9a704b149b2e1615f7dedf3d75bfa656678ca7319faf25bb2feb4` |
| Observed crate custody receipt | `d1d239524ce19505f1b72be1699ece4ab2820d291bff17e4f9c4c3895885f021` |
| Immutable 8,162,392-byte ncursesw ZIP | `c2557d8e1841956a80b7b85cd28d8badb2e6f7ada0cb8828a61cc8eba83d6057` |
| ncursesw custody receipt | `c3bd1748fd298fe33e026e24f6f02e1dc5ed3e10f13469484d28def48858a608` |

Two preflights stopped before acquiring crates. The first detected Windows' different pathname and handle ctime representations. The successor required stable ctime within each interface and exact shared file identity and bytes. The second included the separate ncursesw download before the Cargo command. The final scan bounded the registry transcript to the build invocation and finish lines. Both earlier receipts were preserved.

### Verify the GNU source and Chromium patches for ncursesw

The logged `6.0.chromium.1` package tag selects the descriptor in Chromium Infra `de9a459fbd7577a9148d574742341159c393d181`. The relevant subtree is `2feed1a9da26f1539d8fce58bbdc85ff36b3611a` and the ordered two-patch tree is `dc61ac0e719d6bfa261fa82d6a2321bcf9821aac`. The held inputs include the descriptor, install recipe, cross-build helper and symlink body, both patch blobs, and the Chromium Infra license. The immutable CIPD provenance identifies a recipe bundle with multiple revision tags. The package's unique producing checkout and signature trust for that provenance remain open. [Pinned Chromium Infra recipe](https://chromium.googlesource.com/infra/infra/+/de9a459fbd7577a9148d574742341159c393d181/3pp/ncursesw/)

The exact GNU ncurses 6.0 archive is 3,131,891 bytes, SHA-256 `f551c24b30ce8bfb6e96d9f59b42fbea30fa3a6123384172f9e7284bcf647260`. Its detached signature verifies against the published historical maintainer fingerprint `C52048C0C0748FEE227D47A2702353E0F7E48EDB`. The sealed archive supplies the 1,408-byte `COPYING` notice, SHA-256 `9ee75aa86227a4ec1153522aa454bf9edc9be2d2347426bd3814e16e594d68da`. The first signature check used a Windows path the bundled verifier could not resolve. The successor used the same held keyring, signature and archive and verified the fingerprint without changing signature policy. [GNU archive and signature](https://ftp.gnu.org/gnu/ncurses/) · [Published historical key](https://invisible-island.net/public/public.html)

Both patches passed content application to fresh copies of their exact source targets. The initial prescreen preserved the Windows executable-mode warnings. Both GNU tar members have mode 100755, and the Windows replay verified application content while retaining those warnings. The original signed source remained unchanged. The Windows-created copies had CRLF line endings. Independent byte reconstruction verified the canonical LF versions against both patch-header Git blob identities. The actual Noble build still needs the source archive's 100755 modes. These receipts establish held source, notices, recipe and patch content. A Linux rebuild and the produced static library comparison remain open.

| Receipt | SHA-256 |
| --- | --- |
| Source, recipe and notice custody | `0142e8ea6f919659509ad21f4256af0f6666033e437751cdae6224458b72aa00` |
| Exact signed archive readback | `ce0bc35d540675b7051b82e4222b3b20420f5bf1081d805eec6714e8225c71a7` |
| Fresh patch content replay | `81b8ad4f6826db8b9463d89879c7b545c67b55f89cb3424c682de3c9d638d924` |
| Canonical LF patch readback | `ae0225aca0f4ee147c129bd0e5c435f451b32571efce16b13e6461e0b6be8fe6` |

### Verify the observed Linux x64 Crubit build inputs

The held Chromium build log range `2030763–2139760` covers the observed Crubit invocation. The 108,998-byte range has SHA-256 `cf8303d9a001c05fa85cf1fd664c8b50f39bd4922161ef447568638f3fd996c5`. All 61 compile records match the pinned Cargo lock, including 41 downloaded registry versions and 20 workspace packages. The 76 compiler invocations record 149 external dependency arguments. The other 60 registry versions in the lock are outside this observed invocation.

All 41 held crate archives were rehashed against the lock. They total 3,198,905 bytes. The private inventory records 79 notice bodies from the archive package roots, with at least one in every crate. The 122,292-byte receipt SHA-256 is `d966868e6e3e9d7abff2f9b5a59c3630edc5ed96c6fc1fcb2fe710b4133affdd`. Complete source and notice delivery, the realized linker inputs and a byte-matched build remain open. The private Noble builder and clean Ubuntu x64 target are still required.

### Match the Noble FFmpeg source and component notices

The successful offline receiver holds five exact FFmpeg component notice bodies for dav1d, NUMA, SVT-AV1, x264 and x265. Their 37,894 bytes match both the current inert source rows and the earlier Debian notice rows. The 34-entry signed source and ordered patch inventory binds them to the current Noble build inputs. The paired hosted logs agree on all five output digests. Those digests identify the two executables and three generated records in the logs. The private executable and generated file handoff remains due.

The observed Noble pair links dav1d and SVT-AV1 statically. Its host loader, libc, libm and libmvec identify `libc6` version `2.39-0ubuntu8.12`. The other two observed loader dependencies map to staged `libgcc-s1` and `libstdc++6` version `14.2.0-4ubuntu2~24.04.1`. Keep these Noble observations distinct from the Debian 002 dynamic-library inventory. The 20,487-byte private receipt SHA-256 is `ea4bd6f292bc8de063458518a0d86ee389863225fbda06bd364acf6fb7a0a664`. The named private builder, fresh loader and system notice checks on the clean target, and representative package readback remain open.

### Recheck the Noble intake boundary

November 30, 2026 Cairo. An independent readback re-enumerated and rehashed all 163 receiver payload paths, totaling 222,537,205 bytes. Both payload manifests matched SHA-256 `53bbd3f2c0e3ce6da7d4b1561c77f68bac78684655e5ec42caab0f10df9f76dc`. The receiver receipt matched `813603c82608334f3b83717e3cc0efea3436cee1e97c0308d62a9696d395e012`. Native package and engine processes were outside this readback.

The public repository reports zero downloadable artifacts for the matched engine run and zero repository self-hosted runners. This Windows host has no installed WSL. The smallest next handoff is the private `ffmpeg`, `ffprobe`, `config.h`, `config_components.h` and `ffbuild/config.mak` set from the exact build, with its source, notices and build records. The independently admitted Ubuntu 24.04 x86-64 target must still capture the loader and application results. [Hosted digests](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46229704979)

### Verify the five upstream FFmpeg notices from the signed source archive

November 30, 2026 Cairo. The held Noble source archive rehashed to 12,040,788 bytes, SHA-256 `8c3850283eb25fa026482078a04051e0be17347b09ef81a0849bec15a96e002e`, and matched its retained successful signature receipt. The five expected FFmpeg 9.0.2 notice members match all independent size and digest pins. The loose bodies total 91,753 bytes. `LICENSE.md` is 4,346 bytes and its SHA-256 is `2e1d16c72fd74e12063776371da757322f8b77589386532f4fd8634bde7de1af`. The sealed five-member map has SHA-256 `98241bd12413091a156be23358ab7548b325478a474bed24aef6420faaa962fe`.

The 3,977-byte private readback receipt SHA-256 is `ed602edfb020bf9713b4350f8bee770e8ec64f8ee3023bcb82ae159ce095eb7d`. The exact native engine intake, live loader/system notice verification and clean-target package run remain due.
