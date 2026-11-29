# Additional input compatibility on regular Windows 9.1

The receipt binds application source `3fcf436db8676f82ce30681f312769ce4f49dae0` and the rebuilt Windows FFmpeg/FFprobe 9.1 pair `faea502a4addd1dde4b74f1a63ae454d3615c7c04fac7d9b20b85a77c74b5590`. Owner-original identities were read before and after testing. Direct controls used fresh project-owned scratch. The originals and private capture logs remain outside Git.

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
