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
