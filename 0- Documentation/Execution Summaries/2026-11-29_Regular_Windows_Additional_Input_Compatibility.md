# Additional input compatibility on regular Windows 9.1

The receipt binds application source `3fcf436db8676f82ce30681f312769ce4f49dae0` and the rebuilt Windows FFmpeg/FFprobe 9.1 pair `faea502a4addd1dde4b74f1a63ae454d3615c7c04fac7d9b20b85a77c74b5590`. Owner-original identities were read before and after testing. Direct controls used fresh project-owned scratch. The originals and private capture logs remain outside Git.

## December 1 · Encode with unspecified color and nonsquare pixels

A 4.08-second derivative from one supplied MP4 retained its unspecified color, 852 × 480 geometry, 640:639 pixel aspect ratio, all 100 frame timestamps, 188 AAC packets and 191,488 decoded stereo sample frames in a Windows H.264 CPU encode at CRF 24. The control copied the original physical container brands. It first verified that the input had no user metadata under the three structural brand names, then omitted those synthetic keys from the metadata copy. A previous run duplicated the brand tags and remains failed.

The independent component receipt is `f36eeee561c9c4bbd9eae7963e2ac7faa1f60b7de2a3549c5197012f4d4a9001`. Nine tool invocations closed. This run made zero application Starts. Normal application selection, protected saving and the full-length inputs remain to be qualified.

### Isolated Windows service pilot

A private service build then accepted the explicit per-file H.264 CPU MP4 choice for the same short derivative. The job validated the media, published its protected output, and restored the completed result from Activity. The run took 3.645 seconds and reduced 333,791 input bytes to 307,495 output bytes (7.9%). Independent saved-file inspection confirmed the native sample times, unspecified color, nonsquare pixels and 188 unchanged AAC packets.

The outer test runner failed after the successful save while reading an optional cleanup warning. Its original receipt remains failed at `1cedea4c3b92e30536aac49a044bf936071489b384c1a204e771ddbd4cd4f814`. A separate read-only inspection of the journal and saved output confirmed all 14 tool calls closed, the stage was removed and Activity restored the measured sizes. Supplement SHA-256 is `4251ce643294957f0da6e33ef1f9e6e1e502bafb6e97decde5b6440d04987ec7`. Stock app support and full-length qualification remain open.

## Reproduce the normal Prepare refusals

Three owner-supplied MP4 files carried 8-bit H.264 at 25 fps with one AAC-LC 48 kHz stereo track. The stream headers and all 803 decoded frames from successful inspection windows lacked transfer, matrix, primaries and range labels. Both CPU Encode profiles refused at color admission. MP4 Remux lacked a single-AAC route on the current pair, and the MKV and MOV targets lacked applicable current policies. The 852×480 sample has an exact 640:639 sample aspect ratio and 16:9 display aspect ratio.

A separate MP4 carried AV1 with coherent limited-range BT.709, one AAC-LC stereo track, and a QuickTime timecode track linked to the video. The H.265 CPU Slow CRF 25 lane reached the per-file omission choice. The historical policy has no active match on the current runtime and source. All Remux targets refused the linked timecode. The controlled all-track MP4 copy refused at header write because the timecode track appeared as unregistered codec data. The refusal and empty scratch stage are retained. The earlier HEVC Resolve export had a separate native BT.709 witness and an explicit A/V-only scratch workaround. [Resolve evidence](2026-11-29_Regular_Windows_Resolve_Export_Compatibility.md)

## Test the public fixture matrix

All six downloaded fixtures were pinned by byte count and SHA-256. The five discovered by Prepare shared the absent-transfer Encode refusal despite 411 successfully sampled decoded frames. Probe results and actual Prepare outcomes determined the table.

| Fixture | Actual Remux boundary |
| --- | --- |
| H.264 multitrack MKV | MKV rejected the attached picture. MP4 and MOV rejected the Opus and SubRip tracks. [Sample source](https://99helpers.com/file-types/mkv) |
| ProRes Proxy MOV | Linked timecode blocked every target. MP4 also refused ProRes and 24-bit PCM. [Sample source](https://99helpers.com/file-types/mov) |
| AV1 and AAC MP4 | MKV lacked a current policy, MP4 required its qualified two-AAC shape, and MOV rejected AV1. [Sample source](https://freetoolsforweb.com/sample-files/videos/mp4) |
| VP9 and Opus WebM | The current Matroska policy covers a different track layout. MP4 and MOV refused these codecs. [Publisher manifest](https://loremfile.dev/webm/index.json) |
| Video-only H.264 MP4 with variable-frame-rate intent | MP4 required its qualified two-AAC shape. MKV and MOV lacked applicable policies. Full cadence measurement remains open. [Pinned fixture notes](https://raw.githubusercontent.com/abrignoni/frame-counts-galore/e984c7e214dd6a3ee9eca186b476c901ed4f6cdf/test_videos/README.md) |
| MPEG-2 and AC-3 VOB | Normal discovery excluded the extension. A bounded standalone probe identified both streams. [Sample source](https://formatplease.com/blog/vob-vs-mpg-vs-mp4) |

The official optional DVB PQ asset returned an HTML notice. Its failed acquisition receipt remains distinct from the six acquired media files. The input diagnostic sessions closed 16 owner-source and 13 public-fixture probe children. Both completed without application Starts.

## Verify one source without assuming a color standard

In a bounded direct lossless H.264 MP4 Encode from the original, all 100 presentation frames matched the source's decoded SHA-256, timestamps and durations. All 191 AAC packet payloads, PTS, DTS and durations matched their source prefix. Geometry and all four unspecified color fields matched. The test used both a 100-frame limit and a 4.08-second audio/video bound. The earlier frame-limit-only trial read ahead and retained audio beyond the sample. Both trials remain recorded. The bounded positive is a command-line control. Full original duration and application admission are open.

The earlier short MP4 stream copy preserved all 188 AAC packet payloads and every measured audio/video packet clock. Its video packet byte check failed because FFmpeg converted Annex B framing to length-prefixed AVC. An independent exact-position comparison found the same ordered NAL payloads in all 100 video packets, with a precisely bounded first-packet framing and terminal-zero change. The source's native AVC configuration box was empty. The output represented both copies of the same SPS/PPS in AVC configuration arrays. This is distinct from whole-file packet identity. The cut left an existing B-frame presentation gap, which the successor lossless Encode reflected in the preceding frame duration.

A separate whole-file synthetic MP4 to Matroska lossless control preserved the anamorphic geometry. The readback reported limited range on the Matroska output while the MP4 input reported unspecified range. Its initial readback stopped at a raw sink metadata diagnostic. The successor isolated that diagnostic and retained the independent range-field mismatch. Both observations need reconciliation before an Encode policy can preserve unspecified signaling in the ordinary Matroska output.

## Locate the next one-AAC Remux gate

The constructor-only Windows 9.1 pilot took a known BT.709 H.264 plus one AAC-LC MP4 through real Prepare and Start to a withheld Matroska stage. All 16 children closed, and the media lease was released. The service correctly withheld publication when the raw PCM validation sink emitted a `DURATION` tag diagnostic. The failed service result stays failed.

An independent isolated readback of the same stage retained the tag only in the diagnostic sink. It emitted a clean witness and reproduced the previous sink's decoded hash and byte count. Source and staged output matched exactly over 480,000 decoded stereo sample frames and 3,840,000 PCM bytes. The readback gives a narrowly scoped change to test. In a fresh prospective service run, bind the sink option to the verified runtime and role, require complete clean diagnostics and the full independent A/V proof, then test the negative boundaries. The active Remux catalog has no new route.

## Verify the scoped PCM command correction

The wrapper-only control retained the Matroska-generated `DURATION` tag in the staged AAC verification process. The real Windows 9.1 service saved one owned synthetic file with complete packet-identity proof. The tracked collector then repeated the test without the wrapper. Exactly one child, the staged Matroska AAC raw PCM verifier, received the added option. All 16 children closed, there was one accepted Start and one verified scratch save, and the media lease was released.

The input and output PCM each contain 480,000 stereo sample frames and 3,840,000 bytes with SHA-256 `2dcab0c98766d07608cc77c0f3e3eca6c9d8723364b6d02516feac2ed3893af2`. Strict diagnostics, audio format checks and trim validation remain in force. The fixture is square-pixel, explicitly limited BT.709 and H.264 with one AAC-LC track. Broader holdouts, pre-Start negatives and a reviewed runtime-specific catalog entry precede default app admission. The recorded producer hashes in the current Linux source closure and inert package list follow the tracked bytes. Historical policy pins and failure receipts keep their original identities.

Four focused Remux and runtime suites passed 124 checks. Packet, audio-trim, service and transport suites passed 201 checks. The added scoped-argument check passed with four neighboring controls. Eight platform-neutral Linux source closure, inert plan and relocation checks passed on Windows. Linux-native factory and package checks require the hosted Linux runner.

## Retained receipt digests

| Receipt | SHA-256 |
| --- | --- |
| Owner Prepare diagnosis | `9090e4cbcd80bc8f30b432345bd69921939fa0c645f72a0ff222cb723dd6faa0` |
| Public asset custody | `9c9c584d93bf4a2024fcd42bb5b3e2f73f0d3ebc18356cb361a40cb4268dca2e` |
| Public Prepare matrix | `bd06ffd24addb2985a1c19d0c3e3d4cd57ea77e3e973e154ca88f5f07cf03d1e` |
| Initial short direct controls | `d8b3fb40bac28250837e533066b609ea9b1b7f444682eb95dbca636af1f332cd` |
| Direct Encode with unbounded audio tail | `cd8cb369b445aa6d22facb31bc16cacf460dfd14e04a9bf35e217086831339fef` |
| Aligned direct lossless control | `1efde9379ac3554457f3fc207621daf67f462f4d72818c0a64290b48f5c32d64` |
| Withheld one-AAC service stage | `9df2419c0455de7b19323319dd376bfb1f79a0baf290ddccab5848fccd6b12a0` |
| Independent PCM and first synthetic readback | `b32f7830626ddab0cf9a68acfe393e31dc92213b2f9e3fe88b924122768f99a1` |
| Synthetic geometry and range readback | `6aa4cdc8114181be814fe011a251487d945c68e9c3f3ba070fd4b126a891e30d` |
| Wrap-only prospective service publication | `7c4f0fa5b86880b77ee1aaa4f47badf899ba7f8361fc4cc3e682f5653a103fc2` |
| Tracked collector prospective service publication | `b3c169cfd20263b34c0e05225e3099e282384e5a8f2646dcbc7beb72f3203b10` |

## Qualify the regular Windows one-AAC MP4 and MOV route

The new regular Windows catalog entry accepts square-pixel, limited BT.709 H.264 High with one 48 kHz stereo AAC-LC track, at 30 or 60 fps. The probed ISO major brand is `isom` or `qt  `. Source admission still requires exact current identity, native playback and track controls, and the complete ordered stream map. The final collector must prove constant cadence at the inspected source rate. Matroska's millisecond clock can round adjacent frame intervals. The existing per-packet and native interval checks retain their original bounds.

The former QuickTime B and E campaigns correctly withheld the stage when FFmpeg warned that the source PCM sink discarded `vendor_id`. Both failures stay recorded. A wrapper-only experiment confirmed the narrow correction. The tracked command retains `vendor_id` only in the QuickTime AAC source PCM verifier, and retains `DURATION` only in the MKV AAC stage verifier. The stream copy command and exact diagnostics and PCM checks keep their existing behavior.

The default Windows 9.1 factory then saved the following owned test cases. Readback rehashed each output, matched the complete native and packet evidence seal, and verified the PCM hash and sample count against its held input.

| Source | Pictures | Exact decoded stereo sample frames | Saved result |
| --- | --- | ---: | --- |
| B · QuickTime MOV 720p30 | Reordered | 384,000 | Saved with disclosed descriptive encoder tag difference |
| C · MP4 720p60 | Reordered | 1,536,000 | Saved with disclosed descriptive encoder tag difference |
| N · MP4 720p30 | No B-pictures | 230,400 | Clean product save. Harness failed afterward on absent optional warnings array |
| Q · QuickTime MOV 720p60 | No B-pictures | 230,400 | Clean save |

The N harness verdict remains failed. An independent audit rehashed all four source/output pairs, all 121 frozen modules and the 88 evidence artifacts from the four default jobs and three refusals. For N it joined the full saved file hash `d0be31675bcd93c70caa25d588ba71c124ed721092668244fbace0298bca4d78`, the owned journal and disposition, all 144 video and 226 audio packet records, and both PCM windows. Its shorter predecessor was refused before Start on a native edit. A new 4.8-second common video/AAC endpoint yielded the positive case. The separate E 1080p30 QuickTime prospective run also matched 1,488,000 sample frames on the exact source-rate guard.

The normal factory refused a two-AAC source, a variable-rate source and an incomplete native media edit before Start. Each attempted invalid selection returned `INVALID_SELECTION` without additional tool invocation. The 64 children in the four default jobs and three children in the refusal cases closed, and all leases released. The 196 Remux checks and eight Linux source closure, history and inert package checks passed locally. The regular Windows policy advances to `full-remux-windows-9.1-v6:2026-11-29:iso-matroska`. Current Linux byte pins were reconciled against the shared source. Previously qualified Windows paths, the historical policy and frozen evidence remain recorded.

Variable cadence, video-only or multitrack ISO-to-MKV, unlabelled or non-square sources and timed data are separate open coverage. Single-AAC ISO-to-MP4, ISO-to-MOV and the other remaining Q cells still need their own qualification.

Hosted readback on the route commit passed Ubuntu. Windows refused the hosted fixture's abbreviated Temp path under the unchanged production ancestor check. The fixture now resolves its existing Temp base before creating files. All three scoped local checks passed with the corrected fixture. [Retained first hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46257630555)

| Held receipt | Run | SHA-256 |
| --- | --- | --- |
| B | `405ba794` | `db572cda66525435a1445dd1cbd17fdffc40f97ec82a20f361187cbff58c13c3` |
| C | `46cfbc05` | `630d18ce4505c54b5fb994ae4c959afad75d2dcd60da2aa94c3126c5c6288272` |
| N | `0645de39` | `8adae6ff3568acd93a90850c8bedd4e0aec9e1dda4e14ff7781d7d265a2f5dea` |
| Q | `03819529` | `fadb01be3c2a86a8e22efc8d0d7ac1edab767be973c392c95412125979a85e85` |
| T | `72302071` | `d03b52b8b0dd4eb3f3479b24998cc80376db3dc7f727dcf3d079592d4b27b06a` |
| W | `ca1bebd7` | `99dd5cb48e7a320f3efd401af6aad59edaf85c0732841f803541be3d9f0346fd` |
| G | `480624b1` | `ff814d5aac6c5dfbd2825d8e96b8e8a4cfa8aecb19bdb4f2b87c029c8940aeb8` |
| Original QuickTime B failure | `6ca0b26a` | `c98a7ecdc205acf9eacd410930f9fc56ba05c79fb63df6366f57b876a9be1890` |
| Original QuickTime E failure | `9f3cccf3` | `c05750f0ce6aee53b90880c7365e278bb8330f3c2ed8e6b767df69c09cc87021` |
| Original 5-second native-edit failure | `afc95c4d` | `b8706cdd07d514dc58bf26236d58584a651f5bac1cdd1e1701578b0e9a6c2bf7` |

## Measure the next single-AAC MP4-to-MP4 boundary

The completed Ubuntu and Windows hosted jobs on `cb9e2e09e0e2481c498c8580aa5ea9c3f860ba6c` both passed the three scoped tests, including the canonical temporary-path correction. [Exact hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46257903021)

Two isolated regular 9.1 service prospects measured a possible single-AAC MP4-to-MP4 successor independently of the existing two-AAC route. C saved with 1,536,000 matching stereo sample frames, complete packet proof, 16 closed children and released lease. A was withheld after its last AAC packet length changed. The retained transcript matches the last packet's PTS, DTS, size and side-data fingerprint, but its duration changed from 768 to 1,024 samples at 48 kHz. The 256-sample difference exceeds the existing check. A had one Start, no saved file, six closed children and released lease.

Keep both outcomes specific to their source timing. The next current policy must select once from the complete original track shape and preserve the existing two-AAC route. Compare exact native edits and tail clocks before choosing a single-AAC route. Keep A as a tail control and qualify an exact partial-tail reconstruction or refuse that shape before Start. Neither pilot changes the default MP4 output policy.

| Held receipt | Run | SHA-256 |
| --- | --- | --- |
| A, withheld after last AAC packet duration mismatch | `f8dfb76b` | `d59b10dbb08350f770610253b4d23c6b6ccc6d9299242a04909e36db1f00bc44` |
| C, zero-tail prospective service copy | `957783ca` | `b515f6bc5a8a1766caaba58bcf84b58db8186e28ba2c3c8f6e1208807d64ee17` |

## Restore the short AAC terminal timing in a controlled copy

The pinned regular 9.1 runtime wrote the same bytes in three stream-copy command controls, using an exact 48 kHz movie clock, an explicit full extent, or an explicit final bitstream-filter duration. All carried 300 video and 470 AAC packet payloads, PTS and DTS unchanged, and decoded to the same 480,000 stereo sample frames. All three wrote a 1,024-sample terminal entry where the original writes 768. The 10-second edit stayed intact. The baseline native sample table normalized the final duration, and the media header grew by 256 ticks. [FFmpeg timestamp filter syntax](https://ffmpeg.org/ffmpeg-bitstream-filters.html#setts)

A controlled native restoration wrote a new disposable file. Its flat MP4 layout had one unchanged media-data box before the final movie box. The restoration changed only the AAC timing run table, the AAC media duration and enclosing size declarations. The complete native playback reader accepted the restored file. All 300 video and 470 AAC packet payload hashes, side-data descriptors, timestamps and durations matched. The final AAC duration was 768 and the decoded PCM matched on all 480,000 stereo sample frames. The source and unmodified baseline identities stayed fixed. Original command results and two setup failures remain retained. This is a laboratory write with zero application Starts. A production stage restoration would need its own design review, ownership and interruption tests, independent native validation and ordinary publication qualification.

| Held receipt | Run | SHA-256 |
| --- | --- | --- |
| Three FFmpeg command controls | `6c529766` | `b054d43e2c1f1b65cd1c520f5b5abaaf483d1e130c02ec9e430858646b0b3dc8` |
| First native-layout setup refusal | `5742e78c` | `23402198372f9c3cfc8a9b157fccc29205a5989477327e81881b96c2299a7b3e` |
| Baseline native playback refusal | `377c2c39` | `fae345b5b557109b6662adb521184b74a54602f2883c686964ca7027d2443b96` |
| Exact controlled restoration | `451e67bc` | `3cf7c37219666c51161d864d4da703b1b98aece003e6248871fb7a16df919762` |

## Qualify regular Windows ISO-to-MOV fixed and variable cadence

The regular Windows 9.1 catalog v7 adds the reviewed H.264 and one stereo AAC-LC source envelope for MOV. The measured 30/60 fps constant and genuine variable inputs keep complete video cadence. The native admission requires a flat, 48 kHz AAC timing table with 1,024 ticks in every timing run and one exact priming edit. Before saving, the verified AAC configuration must also describe 1,024-sample access units, and both PCM sample counts must agree with their respective native edits. The verified packet, timestamp, MOV representation and publication checks still apply.

First attempts B, C, V and M withheld their stages when the strict PCM sink reported a dropped QuickTime vendor tag. The controlled wrapper corrected that raw verifier command. The production collector retains the tag in a regular Windows 9.1 QuickTime-source or MOV-stage AAC PCM sink only when the corresponding operation applies. Its strict diagnostics continue to reject other warnings or incomplete capture. Each of the earlier failed receipts remains failed.

The exact default service then saved four owned files with matching source and staged PCM, complete native edit and MOV track proofs, and a checked saved-file hash. Each published file disclosed the known descriptive encoder tag difference. An independent readback joined both pinned binaries, 121 module seals, each source and output, 88 evidence artifacts, the native track headers and edit lists, and all final journal identities. All measured packet PTS, DTS and duration errors were zero.

| Input | Verified frame cadence | Complete video units | Matching decoded stereo sample frames |
| --- | --- | ---: | ---: |
| B · MOV 720p30 | Fixed | 240 | 384,000 |
| C · MP4 720p60 | Fixed | 1,920 | 1,536,000 |
| V · MP4 | Variable | 320 | 384,000 |
| M · MOV | Variable | 320 | 384,000 |

The A short-tail source and a distinct two-AAC input refused before Start. Each refused selection produced no file and no extra invocation. All 66 children across positives and refusals closed and all leases released. The earlier unguarded A MOV stage with a changed last duration remains withheld. Current Linux source and package hashes were verified. The historical Remux catalog and frozen HDR evidence remain separate. The targeted local suite passed 195 checks, with five additional native timing, source closure and package checks. Timed data, partial AAC tails and wider audio shapes remain outside these MOV results.

| Final held receipt | Run | SHA-256 |
| --- | --- | --- |
| B | `c30d8193` | `ed8f0563589a7c166e9d5c4263e7769177c0520df7e03b7c8519dfe9c3925e34` |
| C | `ad380733` | `d7cac77c7f55703828d805e68dd814bd38023d5b5d3b2089308f87502715a94a` |
| V | `11879dad` | `77b20b4cf8af631bbf5bd4ec4fcb5a7614b26a7cf5271e5d5ffa68d025769a01` |
| M | `15780a89` | `8d6fcdbf09ae64e5db200918f9add6916b12058615c1eec521d05fa25a369f9e` |
| A | `c0ef7c3a` | `2d5187741f83ef002be8b1127b829ebfcbc88d8aec74c3f77a8aa122e93b8797` |
| Two-AAC Prepare refusal | `be5a2df4` | `885284b8b8decffa64e1e10f1e4757f6bc195384096397e66cfe5d84b986e991` |

## Verify the restored short AAC tail through the prospective service

Both hosted platform jobs passed on the exact regular MOV commit `d224e01bb9dc996bfbc7ad433bdcfe9277c6a44d`, including the scoped ISO Remux checks. [Hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46260440969)

A prospective single-AAC service used a test wrapper on one project-owned MP4. After the copy child closed, the wrapper preserved the original owned baseline and restored the native AAC timing inside the held stage. The ordinary service then collected and validated the corrected stage and performed protected publication. Independent readback matched all 7,289,550 movie-data bytes between baseline and saved output. Only the AAC timing and media-duration atoms, plus enclosing lengths, changed. Validation matched all 300 video and 470 AAC packets, every measured PTS, DTS and duration, and 480,000 decoded stereo sample frames across four matching PCM windows. The independent audit joined the saved file, provenance checksums, diagnostics chain and all 22 evidence artifacts.

A separate control restored the same stage and then added one tick to its AAC media-header duration. The ordinary service withheld it with `REMUX_MEDIA_DURATION_UNEXPECTED`. Both wrappers closed all 16 children and released the lease. The earlier test that hooked the wrong invocation role remains failed with no saved output. These show the validation boundary for one owned source shape. The default application has no MP4 stage restoration.

| Held receipt | Run | SHA-256 |
| --- | --- | --- |
| First integration hook failure | `b188f7c0` | `561dd2c4fa44440cc7ecf69274ddc63fad1f67637e35746cf9e01242b18b9111` |
| Prospective restored-stage save | `8b3f7d9e` | `1fc09277aab866a08c8ce91d6f43f2008e63e034be7aa3f524cc5caf7b84d429` |
| One-tick native-duration refusal | `f4c7825b` | `e5cb080f4e458f73c556023c9205c5861685b6ebaa263cb2e56dba4e197c74d2` |

## Qualify separately owned AAC tail restoration in regular Windows

The regular Windows 9.1 catalog v8 chooses between the two original stream shapes before any omission mapping. The new shape is ordinary `isom` MP4 with one 30 or 60 fps H.264 High video and one 48 kHz stereo AAC-LC track. The held native source supplies the complete AAC count, one 1,024-sample priming edit, and the exact visible interval. When the muxer expands a measured short terminal unit, the service checks native chunk and sample extents before copying the unchanged media prefix to a second exclusively created stage. It restores only the original AAC timing run, media duration and enclosing box sizes. The original muxer stage stays read-only. Full-tail inputs need only the first stage.

Restoration accounts for both stages and reports actual write progress under the existing deadline. It binds the separately sealed file and its expected copy hash to independent packet, native edit and PCM validation. The saved file must pass the existing no-overwrite publication lifecycle. Exact PTS, DTS and duration constraints apply on both branches. A direct stage check reproduced the previously verified short-tail bytes and retained the earlier baseline hash. The separate Linux source list and inert package inventory include the shared files and preserve historical qualification evidence.

| Final default-service check | Observed outcome | Receipt SHA-256 |
| --- | --- | --- |
| `326e72b8` short-tail 1080p30 | Saved. All 300 video and 470 AAC packets kept exact clocks. The final AAC unit remained 768 samples and all 480,000 decoded stereo sample frames matched. | `8b86d9c5c106cc8f0cd3f12f9d113f0117ad4ac73a893e9bb859398c53e9fd61` |
| `d18aa7c5` full-tail 720p60 | Saved. All 1,920 video and 1,501 AAC packets kept exact clocks. The final unit remained 1,024 samples and all 1,536,000 decoded stereo sample frames matched. | `24cbaa5825129249864c0d89120742a1b6da753f83a573c322d47e2e931965fe` |
| `f427eba6` Cancel after the first 1 MiB write | Cancelled with both stage files retained and no saved destination. The three actual children closed. | `5d8a218832c3f4419119620b90cdc8c989397f1fd5ad48d691c2c90b11e3fecc` |

The initial Cancel harness `9cd2b197` remains failed because the service did not return the expected retained-stage status. Both produced files were preserved. The corrected status and active cancellation passed separately in `4049e815` and on the default catalog above. All 35 final children closed and all three runs released the media lease. The affected Windows-side source checks passed 222 tests. Thirteen further source, relocation and package-input checks passed locally. The Ubuntu workflow checks the Linux-only shell and package contracts. The default results cover the measured one-AAC inputs. The remaining Q rows, Windows TS timings, native source-check Cancel, private Linux runtime and final packages keep their current gates.

## Verify video-only MKV to MP4 in the regular Windows service

The v9 catalog adds a separate packet-identity route for one eligible H.264 video stream and up to two explicitly omitted audio streams. The existing BT.709, pixel format, source geometry, metadata, track disposition, native inventory and timing requirements apply. The builder emits the sole video map only when every original audio track has a current omission grant. The existing held AAC clock selects its own copy route. An AAC verification refusal never substitutes omission.

The Windows 9.1 default service used a new owned 25 fps CFR clip, the held current one-AAC control, and a pinned earlier variable-rate source as fresh input. The latter required current generated-source authorization. Prepare refused an incomplete omission set. The omission and shift edits worked in both orders across different files. When an omission superseded a 64 ms shift on one file, restoring its audio required a fresh shift decision. The earlier shift ID remained stale. Exact AAC copy kept its choice-free default.

| Default-service fixture | Result |
| --- | --- |
| CFR with no input audio | Saved 50 video frames. Independent linear decode matched every frame hash and PTS from 0 to 1,960 ms. |
| Reordered video with one AAC track | The unsupported AAC clock refused first. One current omission saved the 40 identical video frames from 0 to 1,560 ms. |
| Earlier variable-rate video with two AAC tracks | Partial omission refused. Both current choices saved 41 identical video frames from 0 to 2,000 ms. The average-rate summary difference remained a descriptive warning. |
| Two AAC copy controls | Both saved under the existing AAC-clock policy. One preserved original timing. The other disclosed the explicitly approved 64 ms earlier placement. |

Prospective receipt `6184150d` bound the policy shape and passed all five jobs. Receipt SHA-256 `082635ea7fca704632a78dbdc5422beb3ece3e9e2a36aba6d66b038b35f7cdee`. Default receipt `b356d958` then recorded one batch Start, five successful saves and 70 closed children. Receipt SHA-256 `f958b2284b47a5d03f64cf2c3035b86be4b7eb100f2e7cbe794b7597958ba219`. Each run had a separate owned F: directory and released the common media lease. Readback rehashed all five default outputs and matched all 122 current modules. The saved proof harness SHA-256 is `6eff9e63ddc8965b9076a9ce3c1f04111cf359be47c07e9a35e12ab5e7db70ba`.

The first receipt `ea6bded1` stopped before launching a media child because the proof script transcribed one fixture digest incorrectly. Both the fixed digest and the held fixture matched the earlier receipt. The distinct synthetic reordered variable-rate case in `74c7460d` produced a stage but exceeded the unchanged 2 ms packet duration threshold on the second packet. Its job remained failed and unpublished, and the stage was retained. The four separately saved outputs in that batch keep their own outcomes. That source shape needs further clock investigation.

Saved packet readback matched PTS, sizes, key flags and side-data hashes for all 43 records. Eight MP4-reported packet durations increased from 40 to 80 ms. The greatest reported packet end changed from 2,000 to 2,040 ms while both container summaries reported 2,000 ms. The failure preceded compressed-payload and decoded-frame verification. The next check needs the native Matroska block duration and MP4 sample and edit tables, joined to a complete decoded presentation readback.

The final affected run passed 180 Remux service, route, packet, omitted-cue and catalogue checks. Four further Linux source and package-plan checks passed. The current Linux package source inventory reflects the shared file changes while retaining the frozen historical media evidence. The older Remux catalog and all other regular Windows routes matched their previous exported policy records.

### Reconcile the retained reordered variable-rate refusal

The original held Matroska contains 43 video blocks with a declared 40 ms default and no per-block override. The retained MP4 has a 2,000 ms unity movie edit. Its decode table records seven 80 ms entries at different packet positions from the differences reported by FFprobe. A separate four-child readback matched all 43 coded hashes, decoded frames and presentation timestamps. Only 35 independently reported durations matched. The held stage remains unpublished. [Matroska timing specification](https://www.rfc-editor.org/rfc/rfc9559.html#section-5.1.3.5.3)

A fresh ten-child control run compared the retained MP4 again and made three test-only copies of the same owned input. A 1,000 Hz media timescale preserved all known decode timestamps and left the same eight duration differences. Signed composition offsets, with and without a movie edit, left the duration differences and changed the known decode timestamps. Disabling advanced edit processing or generic field filling in FFprobe also left the retained result unchanged. The run made no service Starts or publications and released the lease. [MOV muxer controls](https://ffmpeg.org/ffmpeg-formats.html)

The held FFmpeg 9.1 source explains both observations. Matroska supplies the declared duration for these blocks. MP4 video with variable decode steps and composition offsets reports the interval to the next presentation timestamp except at the last presented packet. Both files share the same visible movie span. The seven 80 ms presentation gaps would still be at least 76 ms with both frame starts within 2 ms of the original. That does not satisfy the independent 40 ms duration requirement. Keep the current refusal and the existing 2 ms check. A different output representation needs its own proof of every interval and endpoint.

| Readback | SHA-256 |
| --- | --- |
| Held native sample and edit tables | `924942ac3cb5aabceaedccfb6a9048ee095e7cdc0759f2e88e33e6008e99d3e0` |
| Linear decode and coded packet recheck `7607a00b` | `c365353827b85e4e31f8ec14c0828af7031821d56884b7ec6fbd43fbcbe61900` |
| Muxer and probe options `f02059e6` | `6d0c35e99995d6991284258a5124711957c3b946509b148be8e5421a523c3307` |

## Verify video-only MP4 and MOV to Matroska

Regular Windows v10 separates an original-one-video ISO input from the existing video-plus-stereo-AAC route. The new route covers H.264 High `avc1`, square pixels, progressive 8-bit yuv420p and declared limited-range BT.709. It requires a measured MP4 or QuickTime brand, one original mapped video track, no omissions or chapters and exact constant source cadence of 30 or 60 fps. A current grant to omit audio cannot make an original multitrack file eligible for this route. Source native controls and edit lists, packet identity, native seek entries and all timing checks remain required.

| Default Windows 9.1 source | Video-only output readback |
| --- | --- |
| MP4 30 fps, no B-frames | All 60 decoded frames matched. |
| MOV 60 fps, no B-frames | All 120 decoded frames matched. |
| MOV 30 fps, with B-frames | All 60 decoded frames matched. |
| MP4 60 fps, with B-frames | All 120 decoded frames matched. |

The maximum presentation clock difference was exactly 1/3,000 second for every file, with one video track in each saved MKV. The held 60 fps MOV with one AAC stereo track also saved under the earlier sibling. The unlabelled MOV and the 25 fps MP4 were refused before Start. Attempts to select each refused file returned `INVALID_SELECTION`. Source and output hashes were rechecked, and the 122 recorded production module hashes match the default run.

| F: owned run | Outcome and receipt SHA-256 |
| --- | --- |
| `d38eced4` | First proof harness stopped after 13 children and zero Starts on an absent normalized reorder field. Retained failed. `fdb0d0f35ef1ecb03651f4ad82d99bc30252357713117279bcfc49bd0c75a6db` |
| `eaf42325` | Prospective catalog. Read reorder data from the original tool probe and replayed input preparation from verified held copies. Five saves, 30 children closed, one batch Start. `ccfe5c859cabc1a0cd0d01190e0f313516d40f06f75622b902898acdbae54f99` |
| `3c54c72d` | Default catalog. Fresh fixture generation, five saves, 36 children closed, one batch Start. `8004da83ded5312c30295e17986f124a427a9a67eb8807ce993bc3682db89221` |

All three media leases released. The two successful receipts bind proof harness SHA-256 `dffa5a4febc4ff0f6bf7b31470bb52ec5d37fe0697e24eb20718955bb1085146`. Existing Windows routes and the older Remux catalog match their earlier exported policy records.

The final focused Remux run passed 181 checks. Five separate catalogue, Linux source closure, relocation and inert package-plan checks passed.

## December 1 · Ordinary OBS Matroska recordings

Folder discovery and media eligibility produced different counts. The selected Windows folder held 93 top-level MKV files and additional subfolders. The earlier Needs attention filter displayed one row out of 91 discovered at that time. A Matroska-to-Matroska route selector sent video-plus-audio layouts without chapters to its subtitle checker, which incorrectly implied that the user needed an Arabic subtitle. The new refusal identifies the actual video-and-audio layout. Existing subtitle and chapter checks retain their criteria.

Two distinct project-owned copies, 190.378 and 607.834 seconds long, contained 1080p HEVC Main video with BT.709 and 48 kHz AAC-LC audio. Source sizes, SHA-256 and file stamps were checked when copying. The pinned Windows 9.1 engine wrote and probed one all-stream MKV and one MP4 for each recording. These four isolated copies establish muxer feasibility. Full packet/content, audio placement and normal-service qualification are still required for product support.

A subsequent complete component comparison on both recordings found that MKV retained the ordered packets, their clocks and the decoded audio. The direct MP4 copies kept every packet payload, but each presented 16 fewer audio samples. Their final video packet durations also differed. Keep ordinary OBS MP4 outside qualified support while checking exact end handling.

## December 1 · Scoped Windows service candidate for OBS MKV

The working candidate admitted the observed 1080p60 HEVC Main, limited-range BT.709 and stereo 48 kHz AAC-LC Matroska layout. On the 190.378-second recording it verified 11,421 video packets, 8,924 audio packets and 9,136,064 decoded stereo sample frames. A distinct 607.834-second recording passed the default candidate service with 36,468 video packets, 28,492 audio packets and 29,173,696 decoded stereo sample frames. Both protected saves checked the complete ordered packet payloads and clocks, native codec configuration and full decoded audio. The source and the staged output were rechecked before publication. The muxer’s descriptive encoder tag was reported. The prospective receipt SHA-256 is `9f3d394930b8714398ad86eecee9386c93cb788ddb027bee10b6f839b44c2eac`.

On the same two recordings, an isolated AAC clock correction recovered all 16 missing samples in the MP4 controls. Reordered video still changed packet durations by 16 or 33 ms. The MP4 route refused both inputs before Start. These results cover the scoped Windows candidate. The fully assembled regular workbench and its packages have separate tests.

The diagnostic correction reached the integration branch at `9a91ee5`. Ubuntu rejected the outdated hash for its Windows-only source dependency. The narrow manifest correction at `ff7c977` passed both hosted source jobs. [Hosted Windows and Ubuntu checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46549208467)

A clean application of the OBS patch to the integration checkpoint changes exact source bytes shared with the existing Windows Resolve Full Encode route. Its active policy count falls from one to zero. Hold this port until the affected route has reviewed qualification on the assembled source. The separate Resolve Remux evidence keeps its recorded scope.

## Two OBS recordings retained their presentation timing when copied to MP4

On December 1, the isolated Windows FFmpeg 9.1 test copied two different HEVC/AAC recordings from Matroska to MP4. The earlier copy could change the reported duration of individual video frames. The revised MP4 clock keeps the original presentation time of every frame and reproduces the source frame duration while representing decode order in the destination container. An explicit end edit preserves the original endpoint. The test compared the coded packets, decoded video presentation times, all decoded audio samples and the terminal seek results.

| Recording | Video packets | Audio packets | Decoded PCM sample frames | Result |
| --- | ---: | ---: | ---: | --- |
| First recording | 11,421 | 8,924 | 9,136,064 | Passed the isolated stream copy and independent checks |
| Second recording | 36,468 | 28,492 | 29,173,696 | Passed the isolated stream copy and independent checks |

Each run closed its six tool processes and released its lease. Neither used an application Start. These two cases can now go through the regular application's preparation, stream-copy, verification and protected save with their measured source shapes. Broader MKV to MP4 support and a user-facing Ready state still require separate evidence. The earlier failed direct-copy results remain in the record.

The two report digests are `c8f775ae9d48b963425d1b982600d222459d97355e3c770b07db44dfa0f970e3` and `8a599d025adfffea5baf2294830d9db49d981243b10b221176718f10c9d70082`.
