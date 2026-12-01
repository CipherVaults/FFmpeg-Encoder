# DaVinci Resolve export compatibility on regular Windows 9.1

## December 1 stock Windows check for the 24 fps export

### Combined Windows service and OBS Matroska

The regular Windows workspace coordinator and stock v15 catalog saved two owned recordings on December 1. For the 24 fps Resolve MOV, the app required a fresh per-file choice to omit linked timecode. It rejected the stale choice after Cancel and revoked the accepted choice after completion. The MP4 preserved 33,122 decoded video frames, 64,692 AAC packets and 66,244,608 stereo sample frames. All nine first-frame seeks and 1,381 indexed access points passed.

The OBS MKV-to-MKV copy preserved 11,421 video packets, 8,924 AAC packets, both packet timelines, and 9,136,064 stereo PCM frames. The earlier independent second recording remains evidence for the scoped OBS route. Ordinary OBS MKV-to-MP4 still changes reported packet durations.

The test admitted two Starts, saved two outputs, closed all 29 children and released the media lease after 613.243 seconds. Report SHA-256 `f095efcf14eaf677110579ed4e8d48c39299e70da6f979f80e77f3e8773fb185`. The 133-file source inventory has SHA-256 `24e1bf08e3b4e2c376be518bb87fac917a20b1898380f094cd26c4db3819e147`. These results cover the regular service before the subsequent Activity-size and mixed-picker corrections. Final packaged behavior has its own acceptance check.

The Windows 9.1 service copied the held 24 fps QuickTime export to MP4 after explicit per-file consent to omit its linked timecode track. Independent verification matched 33,122 decoded video frames, 64,692 ordered AAC packets, 66,244,608 stereo sample frames, 1,381 coded access points and the first presented frame and timestamp at all nine seek targets. The service saved the output, closed all 23 child invocations and released its media lease. The complete run took 653.036 seconds, including full decodes of both files.

The stock receipt is `7ea18114f40996feb7e946f4df45604d4d2d074547f7fd88aa8c8f7433cb36c5`. Independent saved-output verification is `c54123fb9f8fe4c49c8eb22da2d3705e10ed6fe73081d36a08c9716fad52df60`. The first stock attempt exhausted Windows commit capacity during linear decoding and remains failed. Earlier 30 and 60 fps receipts retain their own scope.

The measured service used the isolated v14 Resolve policy. The later v15 composition adds the OBS Matroska route and has a different plan fingerprint. Review found the same 24 fps Resolve rule and verification requirements. Final integrated-app qualification remains open, including the separately suspended Resolve Full Encode route.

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

## Verify all native samples, linear frames and seeks

November 30, 2026 Cairo. The new Resolve native sample observer uses the existing ISO reader and coded access-point checks. It binds sample tables to their own tracks, rejects overlapping extents and alternate indexes, applies the exact native edits to decode and presentation clocks, and rechecks both held identities. It preserves each file's own offsets. The regular Remux workflow still needs to connect that evidence to its packet collector and explicit choice. One independent audit joined every held payload to the native position and observed checksums. It matched all 10,924 HEVC packets, 365 indexed HEVC access points, 17,069 AAC packets, and the single omitted timecode sample on the source. Audit `38aff9b3-733a-4a3b-80a3-58c80fd8e388` has SHA-256 `284e5625e84d28790abf5b69aae345bbde61d01081f25c92474ff7d8bb49cc96`. It ran with zero media children. The reviewed observer SHA-256 is `037c7353df1e51b44812270cc67c54e5882dd60294b0aa68b615af1b5b351691`. The 61 local Resolve and preservation checks passed. [Sample observer](../../src/remux-resolve-samples.cjs)

The two declared movie durations differ in the held pair. Both use the same 15,360 Hz scale. The original declares the video endpoint, 5,593,088 ticks. The copy declares the longest retained edit, the AAC endpoint at 5,593,170 ticks. The individual edits, packet clocks, decoded sample counts and first-frame seek results all match. The checker requires the copy to declare the longest retained edit and records both declarations for the route's later acceptance evidence.

The independent source and saved-copy linear decodes matched every one of the 10,924 frame hashes, presentation ticks and durations. Twelve fixed output seeks and three source controls matched the first frame and exact PTS against the retained source linear oracle. The targets included the start, adjacent ticks around indexed frames at 1, 182 and 363 seconds, and the last frame. Both complete PCM streams matched at 17,478,656 stereo sample frames per channel and 139,829,248 bytes. The audio was hashed as it was decoded.

The passing readback `e83eaf7b-85d4-4808-afb6-41435fccf7a4` is 83,116 bytes with SHA-256 `c084a7a1d2427eb94387ce2e75de168a2e0e8e98433cfcb1eb84d1a325fd5859`. All 17 children closed, peak one, with no live children or lease and zero app Starts. Independent audit rehashed the two saved video ledgers and matched every seek receipt to the expected time and frame. It verified both recorded PCM hashes and byte counts.

The initial session `1716468b-a3e4-42e8-a580-cdbd61bd5995` stopped after one closed decode because the harness looked for a streamed-capture field on buffered output. Session `55e1c9b9-2076-4b8f-aa13-426e03c239c9` saved both matching linear ledgers. The next invocation was refused before spawning because the unused native sample observer changed during the run. The successor verified the same runtime and the other 124 producer hashes, rehashed both ledgers and the media, and continued with the unfinished seeks and PCM checks. Both earlier sessions remain failed with their observed work and released leases.

The owned saved-copy claim is complete for this one shape. The next service change needs to bind the one timed-track decision, exact native movie and track mapping, complete packet proof and independent first-frame checks to the same prospective regular workflow. Test missing and stale consent and a full normal-service holdout before catalog activation.

## Verify the Resolve choice through the regular Windows service

November 30, 2026 Cairo. The regular Windows 9.1 Remux service now accepts a separate prospective policy for the measured 1080p30 HEVC and AAC MP4. The per-file choice names the timed track, the editing link, and the matching starting-timecode label. An unconsented file stays blocked. The current exact choice prepares the A/V-only command with both movie and video scales at 15,360 Hz. Changing the target, cancelling the plan, or clearing the selected set removes the prior authority. The original probe and relationship stay bound to the plan. [Choice and command](../../src/remux-contract.cjs) · [Workspace](../../src/remux-workspace.cjs)

The hardened prospective run `2fa68e6b-17c2-4486-b0b8-050565dada7f` saved the full held Resolve export after one accepted Start. It compared native playback controls, configurations and exact track edits, all 10,924 video packets and decoded frames, all 17,069 AAC packets, 365 HEVC seek points, nine fresh output seek results against the independent source linear decode, and 17,478,656 decoded audio sample frames per channel. The retained AAC endpoint still sets the copy's movie summary to 5,593,170 ticks. All 24 owned children closed with zero live children and a released lease. The saved bytes matched the verified stage hash, the diagnostic receipt persisted, and source copies remained unchanged. The private 230,335-byte receipt has SHA-256 `8259be808f945c5c4e0d9f73d272c28c7958ebe09a5094453af116f148c35a83`. Its runner SHA-256 is `d48afb654b7e47cb73d0d90ffd79a46360f4bcce19c0d6a27ca38a11ff5bcb46`. [Dedicated verifier](../../src/remux-resolve-evidence.cjs)

The earlier prospective save `91cd23aa-f5c0-42fe-9e68-97e0295a6c73` matched the same media, with 23 children and one Start. Its private receipt SHA-256 is `ea37a35bf2318770c50457ed803d9cd0469d72301134e836e4621d0d0b935633`. Review identified missing native playback and packet side-data guards in that earlier collector. The hardened route now compares the common inventory and playback records on both sides, omitting only the exact approved native link from the comparison, and requires the packet codec and observed side data to match the native admission.

The real muted-track control changed only the audio track's native header volume in a new owned input. Prepare refused it after consent and Start refused the blocked row. Three children closed with zero Starts and an empty destination. The outer harness subsequently tried an expired input folder registration. Receipt `cf2f1ede-e1a5-4a29-be27-36b4f22b4ebd` remains failed, SHA-256 `67204b255c00e37abec8ffc12a5f321343e1afbe5ff599cb9d8d35fb300592f0`. The final run read that exact guard evidence and registered fresh folders for its remaining work. It also refused an expired and duplicate decision ID, rejected the cancelled plan, and confirmed that clearing consent blocked the row again.

The default Remux catalog still has its original rows. Before enabling Resolve for regular Windows, reconcile the pre-queue grant check through the byte-pinned service and run a separate standard-factory holdout. The existing prospective service checks the exact current Resolve grant before muxing and again before publication. The current Linux source closure now verifies 175 pins and the inert package plan lists 192 application sources among 293 entries. Those source checks do not qualify a Linux engine or package. The 38 active Windows Encode producer hashes still match. All 550 local Remux contract, operation, Resolve and native checks passed. The broader Linux suites run from Windows had 20 failures. Each was reproduced on the exact parent snapshot. That snapshot also lacked the installed ASAR dependency for one separate test. The relocated current application validated all 175 source pins. Independent readback joined all native retained sample bytes, checked all nine seek timestamps, rehashed the saved file to its stage seal, and verified the durable publication and session closure.

## Qualify Resolve Remux in the regular Windows factory

November 30, 2026 Cairo. The regular Windows 9.1 factory selects the measured 1080p30 HEVC/AAC MP4 route in v12. Its other eleven Windows entries and six legacy entries retain their prior definitions and order. The per-file choice names the timecode track, the editing link and the matching label. The service checks that grant before queueing, before copying and before publication. Missing consent, a different target, stale or duplicate choice, cancellation and clearing the selection all remain covered. The holdout also checked a missing or mismatched private grant against the Ready plan. Neither attempted Start changed the plan or added a child.

The stock Remux holdout used a fresh owned copy of the held original export. One accepted Start saved the complete A/V copy. The native playback controls and track edits matched, including both 15,360 Hz movie and video scales. The verifier matched 10,924 video packets and frames, 17,069 AAC packets, 365 indexed HEVC points, nine first-frame and timestamp seeks, and 17,478,656 decoded audio sample frames per channel. The complete output rehash matched the protected stage. All 24 children closed, all 127 recorded producer hashes held, the diagnostic persisted, and the F: lease released. The wall time was 443,355 ms for this dedicated complete-decode route. TS throughput uses its separate full-service measurement.

The pre-queue change invalidated the active Resolve Encode service pin. A fresh prospective run verified the revised producer before changing the active hash. A separate stock Encode retest then retained all 240 pictures at the measured clocks, 376 copied AAC packets and 384,000 decoded audio sample frames per channel. The source and saved PCM matched byte for byte. The first stock retest stopped before Start because its runner still referenced the removed injected policy variable. That report remains failed. The corrected stock run read the actual factory policy and closed its 68 children and one version check.

| Retained report | SHA-256 |
| --- | --- |
| Stock Resolve Remux `02e7158a-8ddb-4e84-92b1-55842d63bc5c`, 230,578 bytes | `faa62996e6f846d2ded0bb3d77f8829756415a46122fb9586a0136ee6e6d7527` |
| Prospective Encode seal maintenance `d7cbcfcb-6dfa-45c6-b523-9250a3230171`, 310,537 bytes | `310ed43e931e463686b440433725091701279df295e894b865e3b3b4105cff87` |
| Failed stock Encode runner `8d6167d5-f4eb-4d5b-b602-56e97a2059e6`, 248,623 bytes, 54 closed children plus one version check, zero Starts | `95b1fc2b5e79df69293f4561cd95d8f06a60867b368e1efd40b9fbf28766be07` |
| Corrected stock Encode `f7b6760c-4ebe-47b7-b592-fe6bd6290fe6`, 310,306 bytes | `c51773a613a2c7fe0a6ddc76cb9fb38d440d069183c22fc38fbf096ff408b6b1` |

The stock Remux runner SHA-256 is `5ab7b70a25271f31b46cf5c8ea9be17ccee36de02628caa50066ed7ff8b20a35`. The corrected Encode runner SHA-256 is `ba49a559101087794223afb47869a757bed6c2871fe6195d52af3406a704ad13`. All 174 focused local checks passed. Readback verified 175 Linux source pins and all 192 application entries in the inert package plan. Clean Linux runtime qualification remains open. The additional Resolve frame rates, MOV sources, and exact timecode preservation each require their own evidence.

## Requalify Resolve Encode after the native reader extension

November 30, 2026 Cairo. AAC source preparation adds bounded full-content read support to the flat ISO reader. Existing calls retain their earlier branches, with exact raw reader SHA-256 now `cc8fcbc03c2cb862d2cf4da765a27fcaeba276ba041ad19b35fdbbaf91ec4767`. The old Resolve seal returned zero until prospective qualification succeeded. The current registry retains all prior evidence IDs and adds the matching reader proof. The policy revision uses a bounded identity. The first stock attempt stopped before any child because the proposed combined identity exceeded its 256-character limit. The corrected standard factory run reverified the exact final producer set.

Both fresh Resolve runs saved 240 video frames and all 376 AAC packets with the measured BT.709 and timed-track choice. All 384,000 decoded samples per channel matched byte for byte. Each accepted one Start and closed 68 session children and one version child. The first refused stock attempt recorded zero Starts and zero children. All leases released. Local affected checks passed 200 cases. Readback verified 175 Linux source pins and all 193 application entries in the 294-row inert package plan. Linux native execution and packages retain their own gates.

| Retained test | Receipt SHA-256 |
| --- | --- |
| Prospective reader proof `f754c1ab-3410-4157-990c-4bffe1871317`, 310,940 bytes | `d8db8b4b222ac855503eebcfaa11fcea72ab4df9c6a6c2fa90ff7e0a4a3dcf5e` |
| Refused policy-length attempt `9f1c1a9c-3b1c-4c57-8ec6-6c2e51446d60`, 49,030 bytes | `8cd570004806972f4b16e5027dcd36e40814efdee6116bfec8f382f9dd2e0588` |
| Verified corrected stock factory `9c10b97d-ad23-4eed-b456-b338ba74e5e8`, 310,653 bytes | `786a70ce918b6efca714b1006ea83e2b52fd43509387b84fe4e18627a4eac7b5` |

The prospective runner SHA-256 is `7963c6e5b09d8819626241a59a5209563354aeae44c516e59291034a6f3df400`. The stock runner SHA-256 is `9af5356c1d3a63471b477e36bac8b8cb207b9bc7c13dcda7494650c3c5e22da3`. The source comparison leaves the Resolve Remux route's ISO metadata calls in their original non-complete mode. The current Remux contract and native boundary tests passed. The earlier full-length media receipt retains its original exact scope.

## Verify Resolve Encode after packet-aligned AAC integration

November 30, 2026 Cairo. Reviewed the new Windows packet-range capability against the separate Full Resolve path. The current pinned Windows 9.1 runtime retained its complete audio, current linked-timecode decision, and exact color and native playback checks. Ran a fresh prospective proof before refreshing active producer pins and adding the newly used family, packet and range source modules to the seal. Then ran the unoverridden Windows factory. Each run accepted one Start, closed 68 owned media/helpers and one separate version child, and released the lease. Both kept all 240 video frames, 376 AAC packets and 384,000 stereo sample frames. The complete decoded audio hashes matched. Observed video and packet clock differences stayed within 333.334 µs.

| Receipt | Bytes | SHA-256 |
| --- | ---: | --- |
| Prospective `aa8c3f38-4545-4d37-a36a-80ab0aeeb2ec` | 310,875 | `cf29497f2f469dd9e97945fb80456cb2c574106b2903367cc6dcc8830c308511` |
| Stock `62dff4b1-d33a-4b89-a886-61b0ef2f687c` | 310,750 | `408dc85fbff683ba5823a36899219579b1c8676a7ff490ab0c497dd142682b6a` |

The prior proof IDs remain in the stock catalog. The current Linux source gate covers 177 files, and the inert manifest still has 193 application rows. The portable source/plan and relocation checks passed. Clean native Linux, package production and the earlier full-length Resolve receipt keep their independent scope.

## Verify Resolve Encode after faster first inspection

The shared inspection and service changes passed prospective run `f0986444-9d84-45e2-a691-0564c5ed55f6`, SHA-256 `1651a035886d84bbaf4bd280e4f0dc35b21b4482f7642a2d66f90e40dc1ee94d`. After renewing the raw pins, stock run `9a097978-636b-4b69-bc1c-0bdb15b85778` passed, SHA-256 `9b6088e44ab351a84d9c3a3882ebf0a612f9117416e9144c609f12dac914bfb3`. Each accepted one Start after the current timecode choice, closed 68 owned media/helpers plus one version child and released its lease. Both verified all 240 video frames, 376 AAC packets and 384,000 decoded stereo sample frames. Prior proof IDs remain in the 41-file Resolve map. The current Linux product and inert source maps reflect the shared producer bytes. [Inspection evidence](2026-11-29_Regular_Windows_Q_Route_Evidence.md#enable-faster-first-inspection-on-windows)

## Verify Resolve Encode after chapter range integration

November 30, 2026 Cairo. Chapter range integration changed the shared qualification, service, builder, collector and renderer. The final controlled Resolve test `4b9db100-0190-45d2-8eb4-1ab3398efd4e` passed before refreshing the 44 producer pins. Its receipt SHA-256 is `8d3a550d37c20f63ab74cfda87e97f25c1c09caff9b842401ab1b0d7a314a8e6`. It retains the narrower eight-second Windows source. The successful prospective receipts `17ff8da1-56bb-41ef-ba45-df0550b70f92` and `e1648790-52ef-4210-85c7-cfe212973c59` and the stock run `648cdda1-e367-4787-ac7e-38d4dffb3621` remain evidence for intermediate source bytes.

Fresh stock `9a08c21b-4152-40a0-a9ba-844ac5bb6c96` accepted the explicit linked-timecode choice on the renewed seal. It saved 240 video frames, 376 identical AAC packets and 384,000 identical PCM samples per channel. Maximum video and packet timing difference remained 333⅓ µs. All 68 owned children and the separately counted version check closed, no child remained and the lease released. Receipt SHA-256 `9efaabb94efa357d23b1342688bc1f9e6dfc3423c4b6f862123c80b21f73a492`.

## Verify Resolve Encode after chapter and FLAC integration

November 30, 2026 Cairo. The prospective eight-second Resolve Encode check `6b0a5fab-a41c-4e46-aaf8-42c1d79ba470` verified the shared sources before renewal of 44 producer pins. Receipt SHA-256 `980d90e903a6172815a1e6595f2d538c3b8c8ab4179b2b4400ea5186b4a24bab`.

Stock `0e3cd631-5895-4ffe-a853-2688477d770b` saved after the explicit linked-timecode choice with the renewed seal. It matched 240 video frames, 376 identical AAC packets and 384,000 exact decoded sample frames per channel. Maximum video and packet timing difference was 333⅓ µs. All 68 owned children and the separate version check closed. The lease released. Stock receipt SHA-256 `db0f794c08161ea09810a084012af814f9ce8b39ea2e051d57ef86d2623cd284`.

## Qualify the held 60 fps Resolve export for Windows Remux

November 30, 2026 Cairo. The owned 180.9-second export reported a matching 60/1 rate and used 256 ticks per video frame at 15,360 Hz. The earlier Windows Remux route required 512 ticks. The revised native observer checks the declared rate, the single local timecode sample and its starting label. The held sample represents 216,000 non-drop frames at 60 fps, or 01:00:00:00. A target other than MP4 and an unqualified rate are refused. The file must meet the existing narrow HEVC, BT.709, AAC and flat MP4 structure checks. Encode admission for HEVC Resolve exports still requires 30 fps.

The offline copy kept every coded HEVC and AAC packet and both player edits. It removed the single timed track, editing link and starting label. The original movie header ends at tick 2,778,624. The copy ends at the longer audio edit's tick 2,778,727. The retained video edit covers exactly 2,778,624 ticks. The product prospective run joined 10,854 ordered decoded video frames, 8,480 AAC packets, and 8,683,520 decoded samples per channel. It compared the first presented frame and exact timestamp at nine fixed seek targets against independent linear decode. The held native video index exposes 181 access points. The published file matched the protected stage hash.

Before Start, the service required the explicit per-file timecode choice. Prepared Cancel revoked its old Start. Clearing the exact set brought back the choice, and old, duplicate, missing and wrong-action grants could not start a job. A run through the prior factory offered no 60 fps route. The prospective case accepted one Start, closed 25 children and released the lease. An independent readback reproduced the ordered packet digests, derived all nine seek targets from native access points and verified media closure and the saved file. It also found that the diagnostic still cited the first 30 fps evidence ID. The revised policy now selects the qualifying ID from the verified native rate and uses that same ID in selection and output validation. The prospective receipt preserves the original attribution.

| Retained test | Receipt SHA-256 |
| --- | --- |
| Stopped buffered capture `cfb89e73-ec2c-43f5-81c3-537ef63aa6ca` | `8e589786b0d68420c62ab245b06fdf6ebc24197f001acacedb7f59f4ae8ae520` |
| Stopped streamed reader `56816ff6-d388-4ad6-86cb-06a7da79a295` | `5414cd8989378b85f469f2dedecab436124395305764030010e704d222fba997` |
| Completed coded and native comparison `a6e7ef80-7d4a-4e00-8d32-42f1b69d1e6c` | `6385818f71c8c2695beeddf538481e6272b90bf2126d4f9d0c0ef99cc7c89500` |
| Completed product prospective checks `15a1cea4-66e5-460e-8533-006191436f9d` | `66ba0b7dfe87b8bd5c6c25903ed56c16b48d3bdce900b3c17fd12bcd94b06a16` |
| Resolve Encode producer maintenance `180c9446-037a-4d84-b420-135ec2d99ad4` | `88b975ef6ae8a59bfb5ad6ff74a58eb9764f498f2fcd3ff95959d5da3e2c2c6d` |
| Renewed stock Resolve Encode `73524416-6729-4965-ae0c-17655bc280cc` | `8a9fc0c865175ed9611c443fb4515bace8e3527210f1c9e37946471101bea820` |
| Standard 60 fps Remux factory `1f7b1f2b-b317-465f-b0d9-9ccc1e86c53f` | `3afb16b77f83a2e093604959043abf97b5734a07d73760bb1b0954a496cfab64` |
| Standard 30 fps Remux factory `96321cfe-d186-4639-b62a-972bbe387014` | `cf7c6b0cb9b58e5c788ab1eeeebf390e5c41ee248f5b9107ed7fe89955853b4d` |

The stopped streamed reader retained the complete hashed source transcript. Its metadata reader stopped before copy. The corrected offline test used that exact transcript, then verified the saved copy independently. The Encode maintenance runs used the same 240-frame 30 fps source and each verified 376 AAC packets and 384,000 presented samples per channel. Their shared Encode producer map covers 44 files with eight evidence IDs. The standard 60 fps Windows Remux factory kept the same video, audio and seek results and persisted the 60 fps qualification ID. The protected output SHA-256 was `55b2cc9c6c4aaf9a2e22c45ffdea6f9f5a06e2f55439a6f1e6271aa620516635`. It accepted one Start, closed 24 children and released the lease. The fresh 30 fps factory regression retained 10,924 decoded frames, 17,069 AAC packets and 17,478,656 decoded samples per channel. All nine first-frame seeks passed, the saved hash matched its protected stage and the validation event retained the original 30 fps evidence ID. It accepted one Start and closed all 24 children. Both stock Remux runs held the same 129 module pins through closure and left the Windows media census empty. The 231 affected source checks and eight Linux source-plan checks passed. The Linux gate verifies 180 source pins and 195 application entries in the inert package plan. Clean Linux qualification remains open.

### Inspect the remaining 24 fps QuickTime layout

November 30, 2026 Cairo. A bounded native read matched the cached probe's source identity. The held 24 fps QuickTime MOV uses a 12,288 Hz movie and video clock and has 33,122 video samples at 512 ticks per frame. The single timecode sample starts at 01:00:00:00. It has a native BT.709 `nclc` record without a range byte and a version-2 QuickTime AAC description with a nested configuration. The older sound-entry guard refuses its legacy base channel field even though the version-2 fields describe 48 kHz stereo AAC. A separate qualification needs to verify the effective AAC fields, establish limited range independently and bind the remux command, native edit assertions and exact first-frame seeks to 12,288 Hz. The bounded read launched no media tools.

The first hosted source-contract run failed on both platforms because the catalog privacy test still expected the v12 Windows Remux policy digest. Restoring the v12 identity and removing the 60 fps evidence binding reproduced the old digest exactly. The test now expects the reviewed v13 digest. Its legacy-policy, source privacy and freezing checks still run. [First hosted run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46466597692)

## Verify the 24 fps QuickTime and MP4 component pair

November 30, 2026 Cairo. The held 183,062,724-byte QuickTime source matched its prior source SHA-256. Using the reviewed Windows 9.1 pair, the offline copy retained both playback edits and every ordered coded A/V packet. Native video stayed at 12,288 Hz. The original movie header ended at video tick 16,958,464. The saved MP4 header ended at the longer retained audio edit's tick 16,958,620. The trial removed the linked timecode track and label.

An independent native sample walk matched every offset, size, decode tick, presentation tick and key flag to the retained demuxed packets. Both files have 33,122 video samples, 64,692 AAC packets and 1,381 coded access points. The readback verified every HEVC packet's file bytes and found matching VPS, SPS and PPS in all 1,381 sets repeated inside the streams. The pinned FFmpeg trace and the native sequence parameter set both showed that HEVC omits the range flag. The standard infers limited range in that case. The source uses BT.709 `nclc` without a range field. The output uses BT.709 `nclx` with explicit limited range. Both raw PCM decodes matched all 66,244,608 samples per channel, or 529,956,864 bytes of stereo s32le. [ITU-T H.265 range semantics](https://www.itu.int/rec/dologin_pub.asp?id=T-REC-H.265-201304-S%21%21PDF-E&lang=e&type=items)

| Retained component record | Receipt SHA-256 |
| --- | --- |
| Stopped source transcript reader `62db3c5d-44e5-4cb2-8aa0-5dda9bf635ae` | `d539caff7993a9c0cfbc4f9306b4ce1d57a54fbbefe90eb4bed3ee824b016019` |
| Exact coded packets and native clock copy `36ba3a95-cbdd-4c56-b746-e16d500d8dda` | `0c548631086cb7adbdb9fcd51dde032c8716fcba62bc51df7eed1e37e5bf8321` |
| Native extent, HEVC color and complete PCM proof `00d0d61e-f618-44d1-9fa0-01a87395f04c` | `0770fc4adaf0a8156058ceaeb6ff98d73dfdd87bb8248af8aeeab75e27e111f1` |

The first reader exceeded the helper's 32 MiB single-read cap after both source probes closed. The 48,003,886-byte transcript and its original failed report were retained. The corrected harness verified the same source and exact transcript before copying. A separate native-proof preflight refused inputs held in another scratch session before opening a lease. The successor made exclusive hash-checked copies. Eight owned children closed across the three receipt-bearing sessions, every lease released, and zero app Starts ran.

The next implementation needs an exact QuickTime AAC v2 source entry, timed-display metadata bound to the omitted track, and a private 12,288 Hz cadence and output policy. Keep the 30 and 60 fps checks intact. Verify the complete decoded video and independent first-frame seeks in the normal service before enabling 24 fps.
