# DaVinci Resolve export compatibility on regular Windows 9.1

## Reproduce the source refusals

Ahmed authorized inspection of the Resolve exports he identified. Three of five sampled media files were confirmed as Resolve exports. They contained 1920×1080 progressive H.265 Main 8-bit video, AAC-LC 48 kHz stereo and a third `tmcd` track referenced by the video. The observed export families were MP4 at 30 and 60 fps and QuickTime MOV at 24 fps. All three advertised limited-range BT.709. A normal extension identified the container. It did not describe its third track. [QuickTime track references](https://developer.apple.com/documentation/quicktime-file-format/track_reference_type_atom)

The verified regular Windows 9.1 pair read the originals and all changes and outputs were confined to project-owned scratch. Normal Encode preparation on all three byte-for-byte copies refused the data track. Normal Remux Prepare for Matroska, MP4 and MOV reported the unsupported track and video relationship. For this probe, a single known CPU capability was supplied to avoid a hardware check. All real source inspection used the reviewed regular runtime. Zero normal application Starts ran in the original-copy preparation session.

## Compare the controlled MP4 copy alternatives

An independent complete packet scan for the 30 fps sample covered 10,924 video and 17,069 audio packets. The A/V-only copy retained ordered packet bytes, PTS, DTS, duration, flags, AAC side data and codec configuration. It intentionally omitted the timecode track, its editing relationship and the starting-timecode text. This is useful if the source is kept separately and timecode is dispensable for the output.

Direct copy with the original `tmcd` track mapped failed. Reconstructing a new timecode track retained the sampled start label, linked reference, timecode packet bytes and presentation span, plus the complete A/V transcript. The replacement's time base, codec configuration and default disposition differ. It is not an exact timecode preservation result. The A/V-only copy also remained unqualified in the current product Remux lanes. ISO-BMFF to Matroska and MOV lacked applicable policies. The active MP4 route required two AAC tracks. A separate HEVC Remux policy needs proof of the actual source envelope and preserved track relationships. [FFmpeg MOV and MP4 options](https://ffmpeg.org/ffmpeg-formats.html)

## Diagnose and verify the color handoff

The A/V-only copy reached Ready for normal Full Encode and then stopped in FFmpeg's strict filter negotiation. Its native `hvc1` sample entry had one `nclx` record with BT.709 matrix, transfer and primaries and limited range. Complete decode returned all 10,924 frames in yuv420p, with limited range and unspecified matrix, transfer and primaries. Tracing the initial HEVC SPS also showed absent video signal declaration. Without matching frame labels, the strict format negotiation refused `unknown` into `bt709`.

A controlled H.264 CPU Encode with the verified source labels set per frame produced all 10,924 output frames with limited-range BT.709. A separate strict readback verified identical decoded AAC audio over 17,478,656 samples per channel. A diagnostic audio hash attempt originally raised a stream metadata warning after the encode and video check. Its failed verdict remains recorded. The readback discarded track tags only in the raw PCM test sink. The filter sets metadata and does not convert pixels. [FFmpeg filter source](https://ffmpeg.org/doxygen/trunk/vf__setparams_8c.html)

A second practical workbench control wrote the verified labels into the HEVC metadata of an A/V-only scratch copy. Normal Full Encode on that copy then prepared, ran and saved one H.264 CPU Matroska output with the regular 9.1 pair. The starting timecode was intentionally omitted from the scratch input. No Encode or Remux app support was enabled for the original Resolve samples by these tests.

Independent readback of that normal saved output decoded all 10,924 frames and matched the complete source playback audio SHA-256. The input preparation retained every ordered AAC packet and all 10,924 coded picture units with exact video PTS, DTS and durations. The HEVC decoder configuration changed and 365 repeated in-band sets were removed from the MP4 packets. This distinguishes the prepared input from the separate exact A/V-only compressed copy. The first whole decoded frame-hash check hit its time limit and the first all-unit comparison refused the changed non-picture layout. Both receipts remain failed. The successor checked every coded picture unit and recorded those non-picture changes.

## Evidence and next integration boundary

| Private receipt | SHA-256 |
| --- | --- |
| Root sample metadata | `7b91985b7216103f60c111341b59a19448e370a4e1486c3ca4879efc5b899530` |
| Native Windows service preparation on three original-byte copies | `eb591063d06787098c498da1d7df54ab38992116c2703bfb2003726207bd0917` |
| Three controlled MP4 copy alternatives | `ed41dc853943ad55a35d00fca115f8b4c4e190f061d0d190fcadf1c243294eea` |
| Retained A/V-only normal Encode failure | `33b1bd7e99261c771a5baccde26980196251dbfce892a11fd511d69dd889bb52` |
| Complete color diagnosis | `7ddf77f96d88a1d0dd8f3a29bff0d7ffdb0a25427a4ffe3c5ab8a1012760a71b` |
| Retained corrected Encode with initial diagnostic audio assertion failure | `2b3328a448648ffd032ad7b6f8129d4f9c5592f22a8dc2ecd401e5e956321d27` |
| Strict corrected output PCM readback | `21464c80e0713f485daf0821fc6e30459226c88e60863b328c02e79dbc34fb88` |
| Normal Encode of the color-labeled A/V-only scratch copy | `dee732f31695a85459febf1cb538c8ef9e7cd5203b0dd02da3743ed4a2617559` |
| Full decoded-frame hash timeout | `39438e0df67c651b23110b121886053decefe9d3ada703fdda1c609c34e473fa` |
| Strict packet and normal output readback | `f7da1b2f5faaef95cf95191c5954f635904a568b8315d695b1e047d1612faab8` |
| Retained all-unit comparison refusal | `128c074355e156dcbcb80d1a8606d432569b509f67e0f5e9dfdb87c2be8d8755` |
| Complete coded picture and timeline confirmation | `e330aba713902721ff59e2bf2eba490c7cfa767148ab4c12649313ddf7719877` |

Reuse the existing explicit per-file timecode decision and revocation mechanism for a separately qualified HEVC input class. Bind valid native color evidence to the same held source. Test any contradictory frame signaling as a refusal before allowing label repair. A Remux preservation policy must show ordered A/V and timed-packet data, original native timing and disposition, the unchanged reference and correct decoder setup. Keep the prior AV1-specific history and retained failures under their old identities.

## Verify integrated Resolve-style Encode with an explicit timecode choice

November 30, 2026 Cairo. An owned 1080p30 HEVC MP4 reproduced the source mismatch. Its two owned versions differ by exactly three bytes within the one native color record, changing matrix, transfer and primaries from unspecified to BT.709. The native HEVC decoder configuration remained identical. All 240 full decoded source frames reported limited range and unlabelled color. The original-rate linked `tmcd` track and 376 AAC packets are present.

The complete normal Windows 9.1 service was exercised with one private policy for this source class. Prepare asked for the named timecode and editing-link omission, then enabled Full Keep Source H264 CPU / slower / CRF24 to Matroska with copied AAC after the test choice. Cancel invalidated the first preparation, and the old decision and Start were refused on review. A fresh choice authorized one Start. The actual invocation read the original held HEVC bytes and used the fixed label-only filter after native and complete decoded source checks. It used the app's normal ownership, publication and diagnostic closure.

The protected output contains 240 limited-range BT.709 video frames, 376 matching AAC packet payloads and 384,000 decoded samples per channel. Source and output raw PCM each have SHA-256 `0f4d1c931ff325ef5016c2b767823468081b1c157772fd735c42475de251e5fb`. All observed video and audio timestamps and durations stayed within one output tick, with a maximum observed difference of 334 µs. There is no timed track or residual editing relationship in the explicitly chosen output. The 5,002,516-byte output SHA-256 is `4aed46baa88dc83dbb1168c0519ecd5398fbb45ac3a1b95bba159161ce203263`.

| Receipt | SHA-256 | Closure |
| --- | --- | --- |
| `a1ab386d-55c3-48b9-9379-b2bb3c165ae6` · Reproduced source and full decoded witness | `cb3dd43e83abcd5ef93596c99adfc8c503aea33fbbab3ecef1831a5aa77f31f0` | Three children, zero Starts, lease released |
| `39a51e1a-b887-45d9-9f10-1d6b10c754a9` · Normal-service prospective run | `875d0496802201dfad57939cdf4c8167386ce2ed7bded91d2373f1ab220ea90f` | 68 session children and one version check, one Start, lease released |

The shared consumer tests cover conflicting late color, wrong track or external native data reference, incomplete frames, changed coded AAC and unequal decoded sample counts. The prospective test establishes the measured Encode shape. Regular-factory support for a full Resolve export and additional output codecs, frame rates and Remux timecode preservation remain separate checks.

## Verify an original Resolve export in the regular Windows factory

November 30, 2026 Cairo. The separately sealed regular Windows 9.1 policy qualified a fresh project-owned copy of the original 1080p30 Resolve HEVC export. The source declares 1,088 coded rows and a 1,080-row visible image with limited-range BT.709 in its native color atom. The admission now recognizes both measured coded heights. Complete source verification requires the exact 30 fps timeline and a stable source before applying the declared labels. The AAC proof compares decoder configuration, every ordered payload, skip and discard metadata, and all decoded frame counts and clocks.

The regular factory initially required the named timecode decision. An earlier draft's choice expired. A fresh explicit choice accepted the loss of the linked timed track and prepared H264 CPU / slower / CRF24, Full Keep Source, Matroska with copied AAC. One Start encoded the original held HEVC bytes. The saved file contains video and audio with the applied BT.709 labels. Its timed track and editing link were omitted according to the per-file choice.

Independent readback verified all 10,924 video presentation timestamps and durations and all 17,069 AAC payloads and their decoder configuration. The maximum video or audio timestamp or duration difference was 334 µs. Full decoded PCM matched byte for byte over 17,478,656 sample frames per channel, 139,829,248 bytes on each side. The native timed-track decision, protected output hash, full diagnostic records and same-source checks all closed. The app recorded both the timed-track omission and the color-label application.

The 310,397-byte private receipt `251e5240-9dcf-4131-8661-1ebf7cd1676b` has SHA-256 `1701343fc5a58673493b0ac8a5a37e16358978d88cf3eb652605bb245f4df84e`. The runner SHA-256 is `9db42be0f2e9051e4714685fd2d0ed67bba317dcf83a90c4275143e6f28ddccc`. All 70 owned children and one version check closed, all 123 runtime producer seals held, and the media lease released. The complete run took 229,248 ms. The original and earlier separate receipts remain held. Current tests passed the active Resolve evidence and preservation workflow checks. The historical AV1 activation tests still report their frozen source mismatch. The clean entry already differed from 20 of those 32 historical pins. The new policy uses a separate 38-file producer set.

The next Resolve Remux shape is a separately qualified exact A/V copy with a fresh timed-track and link choice. It requires an independent native HEVC and AAC join, original output seek and clock checks, and a named timecode decision in Remux. Exact timed-track preservation still requires proof of its native representation and its reference. Different input rates, container types and Encode presets retain their own qualification scope.

## Verify the native timecode omission for Resolve Remux

November 30, 2026 Cairo. The new main-process component verifies the single native video-to-timecode link before issuing an identity-bound observation. The linked source must agree with the inspected relationship, have exactly three native tracks, and use one self-contained sample reference on each. The selected video must link once to native timecode ID 3, whose sample table describes one four-byte sample with the measured 30 fps configuration. An independent reviewer verified the corrected file identity and relationship refusals. Sixty local Resolve checks and 545 separate Remux native, contract and operation checks passed.

The A/V-only check confirms that the held output has both original decoder configurations, the exact native limited-range BT.709 declaration, and no timecode track, native reference or reported starting-timecode tag. The reader compares the native HEVC configuration and AAC decoder-specific bytes against the inspected hashes. Complete payloads, seeks and presentation clocks remain the responsibility of the normal Remux verifier. [Native observation](../../src/remux-resolve-timecode.cjs)

A bounded F: readback made verified owned copies of the held 69,728,278-byte export and its earlier 69,917,938-byte A/V-only control. Two metadata probes on the exact regular Windows 9.1 pair completed. The new native observations passed with zero Starts, no remaining children and a released lease. Both previous files and receipts were rechecked without edits. The 66,233-byte readback receipt `d07df7ff-215b-4948-bc38-ff197869b678` has SHA-256 `84b75e558b14593206fcfbacdb5a60636e1b8557e65adda167abbd4bd234b4f8`. The runner hash is `8156779c0355f30f3ebab85bd4f0a7847c55085a1a640c17a9032fc520ffd0c0`. The observer in that readback has SHA-256 `da2eb79e7050912be83d956c91ec3fb135f93d0c0660710693e87bee9c3e2b07`. The repository line-ending normalization yields `a9f32add7823a1fc36f8c7756c67c4476a1a1bde2f83a3a34074d5c052e60643`. A fresh native read of the held pair with the normalized observer passed with zero children. That receipt has SHA-256 `3aa7abd1a0de83d741a9041fde9e931a45bfd0fb60882a8f752e684c7b30946e`. The initial readback stopped before opening a session or launching a child because two characters were missing from the runner's expected prior receipt hash. That attempt is retained.

The prior A/V-only copy kept the exact demuxed video and audio clocks. A native check found different movie time bases on its two files, including a fractional difference of about 5 µs in the audio edit span. A fresh fixed Windows 9.1 copy used the source's 15,360 Hz movie scale with exact stream mapping and explicit timecode removal. The source and saved file now match both native edit entries and both media clocks exactly. The video edit duration is 5,593,088 movie ticks and begins at video media tick 2,560. The AAC edit is 5,593,170 movie ticks at media tick zero, with all 17,478,656 audio media ticks at 48 kHz.

The copy's first receipt remains failed. The FFmpeg copy and native edit comparisons had completed, but the session's small metadata capture limit refused the combined packet probe. The copy was retained. A separate read-only audit of those saved bytes split the metadata probe and bounded packet stream. It matched all 10,924 HEVC packets and 17,069 AAC packets with exact ordered payload digests, PTS, DTS, durations, flags and side data. It also rechecked both native configurations, the color record and timecode absence. Two children closed in each session. Both leases released with zero app Starts. An independent readback rejoined every A/V packet and reread the native edits from both saved pairs. The audit used the same saved bytes throughout.

The 48,670-byte failed receipt `73322741-9bec-47c7-89d8-55d50475fcd1` has SHA-256 `479ee81729ba8edafab8d8d69486c184ae364b551ef9b1f57d448cd748843b8f`. Saved-copy audit `f517ebf2-0aa3-4b0e-aae4-d3ec5cc15f9f` is 53,760 bytes, SHA-256 `6ce12cbec10f123c03339a1dbaa5a29eb07b7490cba04b69a9f5106d4b70e433`. The source comparison and readbacks used retained project-owned bytes.

The normal Remux decision and verifier still need integration. Carry the exact movie scale alongside the held-file layout check. Verify the original and saved edits, independent seek frames, and complete output again through the regular service before activating a default route.
