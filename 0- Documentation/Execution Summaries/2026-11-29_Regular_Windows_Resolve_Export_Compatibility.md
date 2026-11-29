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
