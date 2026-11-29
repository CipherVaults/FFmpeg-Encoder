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
