# Windows 9.1 subtitle and chapter measurements

An owned Matroska Full copy preserved five plain SubRip cues, their exact
packet hashes and millisecond intervals, Arabic language, track title and
default and forced flags. Both files independently decoded to the authored
text and the same 75 video frames. The `[500,1500)` ms component clip
omitted two cues and rebased three cues to `[0,300)`, `[250,600)` and
`[750,1000)` ms. Independent file inspection verified the emitted text.
The styled cue and inexact millisecond boundary were refused. The actual
SubRip source received the specific unsupported mapping reason for MP4.

The subtitle files also exposed a production blocker. Current native
verification refuses their non-video CueTrack entries because the index
packet mapping is unproved. The first run stopped at this check and
retains its failed verdict. The bounded measurement copied the exact
retained source into a new owned directory and recorded payload and text
results separately from the unchanged native-index refusal. The clip
is a component test with its own video, without an Encode trim job.

A separate Matroska copy retained its chapter clocks, IDs, titles, and
coded and decoded video. Native readback confirmed `Opening` at 0–1 s
and `Closing` at 1.3–2.4 s. FFmpeg 9.1 writes chapter language `und`,
confirmed on both files and in the pinned writer source. The existing
native language guard refuses that declaration. The MP4 assessment still
requires an exact chapter carrier with the complete presentation interval.
The test-only measurement preserved both refusal reasons.

| Receipt | Result |
| --- | --- |
| `b5ea170f-5d64-4f76-b685-4aff8d3df2db` | Failed at native subtitle CueTrack |
| `cb909cb1-77bf-4799-9142-9524d5d2285a` | Exact caption and clip measurement retained. The subsequent source had chapter clocks without titles |
| `927a9e3e-d60a-4778-a778-d939647c073e` | Failed at manual chapter-metadata routing |
| `7842c6e4-46fa-410f-9c30-6997cbdd51dc` | Authored chapter titles retained. Native language guard refused |
| `3b790e0d-1128-4a98-9074-d1821465bf06` | Chapter marker, timing and video readback complete. Production language refusal retained |

The caption receipt SHA-256 is
`387e06c9282b79fc61814f8a7bb8dd33b230f4ee232d43deb2b7fb08c4489ede`.
The final chapter report SHA-256 is
`d7cb28ab1fedba92c86b754fe62c5a6c8eb6d44107c74ce391217f67b7ecf8ed`.
Independent readback rehashed the seven saved media files and reconciled the
20 closure records across these two measurements. The other three runs
also released their leases. The campaign recorded zero app Starts and zero
app publications. Normal-service admission stays open.

The focused source set passed 84 cases. An earlier broad run retained
413 passing cases and a nonsettling native inventory test worker. The
owned worker was stopped and its failed receipt was kept.

## Regular Windows service

The default regular Windows 9.1 factory selects
`full-remux-matroska-timed-windows-9.1-v1` for two measured Full
Matroska shapes. One has H.264 plus two flat, named chapter markers
with native IDs 1 and 2, whole-millisecond intervals and a single
explicit `und` display language. The other has H.264 plus one plain
Arabic SubRip track with default and forced selection. The second
shape preserves the track title, text and exact intervals, including
overlaps. The muxer can assign a new file-local subtitle TrackUID.
Native references and carried tags remain checked against the track on
their own side.

| Default holdout | Verified preservation | Before-Start refusals |
| --- | --- | --- |
| Flat chapters | 75 complete decoded video frames, exact chapter IDs, 240–1130 ms and 1460–2440 ms, titles and native display language | Alternate chapter language and unqualified MP4 chapter carrier |
| Plain SubRip | 75 complete decoded video frames, five exact text payloads and intervals, native cue coverage for all five ordered blocks, including time zero | Styled text, deliberately changed CueDuration and unqualified MP4 subtitle mapping |

Both copies used packet-identity verification and protected publication.
Independent readback rehashed 310 physical packet extents and reconciled
300 full decoded frame rows, both output seals and 26 retained artifacts.
Subtitle packets were joined to native block ordinal, offset, size and
clock and hashed from their actual extents. Every selected subtitle cue
bound both relative position and duration to its native block. The
independent decoder matched each video and the emitted subtitle text.
For the five refusals, the attempted Start launched no child and left
the destination empty. All 42 final owned children closed and both
leases were released. The launcher saw no remaining candidate process.

| Run | Evidence | Report SHA-256 |
| --- | --- | --- |
| `72b1bd4f-b135-4f87-86a2-947fb74495f8` | Failed prospective chapter run. Exact saved copy and language refusal preserved. MP4 exposed a generic diagnostic before the specific carrier refusal was wired. | `5789a0b5764d545fe45a42d0aceaaa355316a5af72536e73e1cb14dca228ad1a` |
| `61321707-6bee-4e41-95f8-b73c8fbf0e86` | Passed earlier default chapter-only checkpoint. | `a6976a0744d4236de47740e3dabd5a9c557f9a254a4a5d0089406e194edb50a5` |
| `d742a6c8-bad8-434a-98bf-74b4f03916bd` | Failed prospective subtitle run. The saved product output passed its verifier. The external oracle compared the regenerated file-local UID as a semantic selection value. The failed verdict remains. | `e3e5fd8e5938d5a720290fff7c043833ec6d43fe5587bd9f534b63f128e0e5d8` |
| `0c164517-9c68-4f72-aeeb-3ed4a003e574` | Passed prospective subtitle preservation with styled-text and MP4 refusals. | `f038affd5df86c1249609637d4e8bc2c518419a75728f8a0d387d1fc499abd17` |
| `b0f690f2-48e3-4092-948e-2facc799518e` | Passed final default chapters. One Start and 19 closed children. | `98257fdcd956ab1ebc432fb8b4f5ed1ac7a8a530b90cc78ce95e68206f539331` |
| `133545fc-1a09-4c27-90da-a975b5b15dfa` | Passed final default SubRip. One Start and 23 closed children. | `6e0b4c25edb6ccddf418edfe64ab516a705e11fef6c5f744057bcae92d61e4a2` |

Final focused test receipt `20261126T224412Z_q2m-windows-timed-matroska-final`
records 243 passes and exit 0. One historical 9.0.2 fixture skipped
because its audited-pair directory was unset. SHA-256
`00df46c0d53b93bc036e5e1d395734f3c14d27c6b05829014ed9172a52f42675`.
Three separate Windows-host Linux inventory checks passed. The frozen
historical Linux producer map remains intact.

The fresh default TS check `38649b0f-7da2-4f66-ad08-a96dc1b00573`
matched all 240 linear frames and the first presented frame and PTS at
all six fixed targets. It closed 19 children. Report SHA-256
`77037b853eec4d55a6863195a6b1d5fed9c3eddde2269391aa8a8f852ca0d2f4`.
Standalone MP3 check `2a464489-8527-4af5-92a7-6988a84a0159`
passed its default-service copy and protected lifecycle tests with 35
closed children. Report SHA-256
`54e4fd86fc72fd543780ca75a77520718ba00cc5f52db598738f546612dccae4`.
The 1,340 historical TS comparison rows retain their original scope.

This Q2m checkpoint covers two separate Full Windows remux shapes.
Subtitle clipping remains component evidence. Other subtitle and chapter
shapes, native Linux, visible UI acceptance and the Q2o speed targets
require separate evidence.

## Verify exact plain SubRip range carrier bytes

Ahmed approved clipping a cue that crosses either trim boundary and listing the changed lines in record 47. The current Encode Time Range builder still refuses selected subtitle tracks. The Full Matroska Remux result above does not exercise that feature. [Owner decision](../47_Milestone_Q_Plan_2026-11-12.md#10-owner-decisions--november-14-2026-afternoon) · [Encode guard](../../src/encode-operation.cjs)

The fixed Windows FFmpeg 9.1 pair read eight generated clipped cues through two inputs. A subtitle-only Matroska carrier preserved every packet's order, presentation timestamp, duration and payload SHA-256. Plain SRT returned six packets. It consumed a timestamp-shaped cue as a timestamp, deduplicated one exact repeat, normalized a CRLF and inserted an LF into a 4,100-byte line. Binary write and independent readback are therefore used for this carrier. The maintained writer accepts an original bounded clip and the corresponding source hash, and emits the exact original and rebased intervals of the changed cue ordinals. The disclosure carries times and ordinals only. The existing fixture report still holds its generated cue text.

A separate command-line control encoded synthetic A/V and mapped the carrier as a second input. On the successful run, native Matroska readback confirmed all eight payloads, exact timing and original subtitle language `ara`, title `Source captions`, and both default and forced flags. An initial PCM-layout warning stopped the first attempt. A second attempt preserved the cue bytes but selected input video metadata. Readback preserved the observed wrong language and missing title. The successful retry mapped metadata from the intended absolute input subtitle index. The A/V source's subtitle text was deliberately different from the carrier. This test establishes the CLI composition and exposes the metadata hazard. It does not bind a clip to the same source or establish the regular service's A/V, source ownership or publication proof.

| Controlled receipt | SHA-256 |
| --- | --- |
| Matroska versus SRT input carrier | `5333a6fd979d1f495890da156655a246e271faa3466c0e2e59128deaefd601f5` |
| PCM-layout warning failure | `3e3a63b4471ee6101c3fae1951ddd1ace7b0a215c9ecac0e03989bd71af248a9` |
| Wrong metadata selector failure | `aaba686d11fab082c835e690c46bf939f172dea7662e572d0a316e7be4cf759e` |
| Separately sealed retained output readback | `248b2c1d1b1719445abfc25dd61f633fe327de34e6d14fe79dac1192de907c95` |
| Corrected three-stream composition | `7cd340dbd41c1dafc00ff1d5386ae4c361eb437acd5ace6079a059a25b2e4784` |
| Fresh 9.1 probe of the maintained writer's exact output | `3c45e45b84ff16481cb72bb58b788187993445591e749d7d616b803662af7436` |

All controlled sessions closed their children and released their leases with zero app Starts. The maintained writer's fresh probe verified the complete eight-packet transcript with empty stderr. All 18 direct SubRip checks passed. The existing observational reader still takes a bounded 4 MiB Matroska snapshot. The same-source binding and qualified Windows and Linux service paths, full-length reader, disclosure wiring and explicit handling of an empty clip remain open.

The final affected local run passed 99 controlled tests across SubRip, Encode planning and Remux evidence. Six separate Linux source and package-plan checks passed with the updated current source pins. The preserved 97 historical Linux producer pins and media qualification records retain their original scope. The hosted integration matrix includes the 18 SubRip checks.

## Verify the staged cues against the same source

The maintained component now checks a genuine held clip against an independently observed Matroska stage. It compares the complete ordered cue transcript, exact rational starts and ends, original track metadata and output hash. It accepts file-local track renumbering from the mux and leaves selected-track mapping and held-file identity with the caller. A forged clip, stale source or stage hash, empty clip, changed timing or text, cue loss, changed language or disposition refuses verification.

The fresh controlled Windows 9.1 result used a single generated H.264 and SubRip source and the half-open range 0.480–1.920 seconds. It retained 36 video frames and five complete subtitle cues, including both identical equal-time cues. Original cue ordinals 2 and 6 were clipped, while 1 and 7 lay outside the range. Both the last video interval and subtitle list end at 1.440 seconds in the stage. The independent FFprobe transcript matched every cue payload SHA-256, PTS and duration. A separately produced stage with identical cues and changed language refused at `SUBRIP_OUTPUT_TRACK`. Four children closed, the media lease released and there were zero application Starts. Receipt SHA-256 `07326633d13c3bf3ae8a8aa2541f834f1dcc1ca01c4a09b00c1cf4bb807d8d82`.

Final-byte readback reverified the preserved positive and negative files without new media tools. All 60 focused SubRip and Encode builder tests and six separate Linux source and package-plan checks passed. Readback SHA-256 `750636eb2cfddfe49106381b1c626825825f8e20888239ea27a7f24c2c9ae7dc`. Normal Encode admission remains open. It requires the bounded source video timeline and current native subtitle track to be bound to Prepare, carrier custody at Start, stage verification before publication and visible changed-cue disclosure. The 4 MiB observation cap was exercised only on owned component fixtures. Longer inputs need held-file observation and their own non-regression proof.

An additional held native readback bound the fixture video track independently of format duration. Its 80 complete source and 36 complete stage block times are contiguous at 40 ms, with exact ends at 3.200 and 1.440 seconds. The Matroska video DefaultDuration and TimestampScale matched those intervals. No new media child ran. This establishes the discrete clock for the same two files. A production Prepare path must still prove its bound for the selected input. Private readback SHA-256 `487f05da602cb90d25c7de7637a4fe4bb7bbd651cac53e8444760ec9333f3de3`.

## Verify the held file and the canonical SubRip Encode command

The held-file observer streams a complete SHA-256 and reads the native Matroska structure through the same identity-checked handle. It measures the selected video track's complete native grid and clips the subtitle track against that common range. Its limits are 512 MiB per file, 32,768 block records, 65,536 elements and 16,384 retained metadata nodes. Per-cue and total text limits remain in force. New owned copies padded beyond 4 MiB preserved all 80 source and 36 stage block positions, five ordered cues, the exact carrier hash and both clipped cue intervals. The same-size wrong-language stage refused. The original fixtures were rehashed and preserved. Readback SHA-256 `5ac95d15b39268eddda02254a1a1d683f78802a0782553a1a479a5ec899853ac`.

The canonical builder binds the exact source path, original probe signature, native track and Time Range. It maps the cue payload from an exclusively created subtitle carrier while preserving the original subtitle metadata and dispositions. The command resolves that carrier only inside the live evidence reservation that owns its telemetry. Forged tokens, a different reservation, an invocation replay and a changed carrier refuse. The verifier requires the sealed stage to carry both the selected video interval and the complete ordered cue transcript. The stopped condition for an empty video selection is separate from an empty subtitle selection.

| Windows 9.1 controlled stage | Decoded and native result | Receipt SHA-256 |
| --- | --- | --- |
| `77784f84` at 0.480–1.920 seconds | 36 frames covering 0–1.440 seconds. All five cues including the equal-time pair matched. Original cue lines 2 and 6 were clipped. | `1711638b48b172ce267ae27224180d27de34b7e7e99f24058062d34f977058f0` |
| `8c90d6bf` at 0.481–1.919 seconds | 35 frames covering 0.039–1.439 seconds. All five cues matched the revised clip. | `7c028bf103c7ba11875baf41ba041d988eb01f534556f3dd151c92acf44ab204` |

Both controlled stages used the same owned 160×96 H.264 source at 25 fps with one plain SubRip track and encoded HEVC to Matroska. Complete decoded timing and telemetry passed at zero timing tolerance. All 12 children closed, both evidence stores closed and the media leases released. There were zero normal application Starts or destination publications. The 159 focused tests passed. The proof covers a sequential cue transcript. Subtitle seeking and broader coded and audio shapes require their own evidence. Normal Prepare and Start, visible cue disclosure and the final guarded publication path remain open.

## Exercise stereo audio and SubRip together

On pushed source `df748f7`, two further private stages combined 25 fps H.264, one 48 kHz stereo FLAC track and the original five selected SubRip cues. One derived from the earlier 160×96 source with its video bytes unchanged. The other was an independently authored 1280×720 input. Both retained 36 decoded frames, all 69,120 interleaved stereo sample frames and all five exact cue timestamps and payloads. The selected and output PCM each hashed to `cc91ae39218c12b5972ac3b3bf37f4abf42d03d1e5490efa53329db13deddaad`. Both timeline and telemetry validations passed with zero tolerance. All 24 children closed, both media leases released and no normal application Start or destination publication occurred.

| Held outcome | Receipt SHA-256 |
| --- | --- |
| `fa4e43fb` 160×96 with stereo FLAC | `218cece02c891a509c682f34b7e0b18b02e9ad31ef6efb75e73dbe6b892d3156` |
| `a6bb64f8` 720p with stereo FLAC | `2a663eae69fbf0bd78d1879699e8bb58fc65ee46bc5f40e0345b895f38bba56a` |

The first fixture command `db426e1b` was refused before launch because it permitted overwriting. `5bdfe65f` retained the early refusal for an unreported PCM channel layout. The two authored H.264 fixtures `244d90a1` and `d6e788fa` retained missing-transfer refusals. The successful new 720p fixture explicitly declared the synthetic source's known BT.709 color in its coded H.264 metadata. No original or failed receipt was edited.

The Windows and Ubuntu contract jobs passed on exact source `df748f7f8d2a0ecdbc7b8b4d4f4e85df90cbf774`. Five local source and package-input checks passed. The frozen HDR producer seal is preserved with 42 of 69 current producers differing. [Hosted checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46267039363)

## Qualify SubRip Time Range through the regular Windows service

The rebuilt Windows 9.1 default Encode catalog selects the measured CPU HEVC Time Range using the Slow preset at quality 25. The source is square-pixel 25 fps progressive H.264 High BT.709 limited-range Matroska at 160×96 with or without the measured audio or at 1280×720 with one 48 kHz s16 stereo FLAC track. The output keeps source dimensions in Matroska. Audio uses precision FLAC when present. The eligibility ceiling is 120 seconds and 512 MiB, with the existing native walker counts and evidence limits. Both normal-save fixtures were 3.2 seconds long. Exact native and decoded checks apply to every admitted job.

Prepare matches the original FFprobe stream order and codecs to the native Matroska tracks. Start uses a single carrier in the same reservation as the encode telemetry. Independent verification joins the staged SHA-256, native cue transcript and video grid to the decoded output and shows no applied cue changes on failure. On the current publication path, the carrier and stage are rechecked and the prepared source is read again before publication. The renderer exposes cue ordinals and original and rebased intervals in the current prepared row and after a confirmed save. Its simulated workbench check passed.

| Current Windows 9.1 service receipt | Observed result | Receipt SHA-256 |
| --- | --- | --- |
| `fc080621` video only, 0.481–1.919 s | 35 frames at 0.039–1.439 s and five exact cues. Clipped cue 2 ends at 0.219 s and cue 6 covers 1.219–1.438 s. Saved file SHA matches the stage. | `310d3ddb3f1c33751adf48b9c96edf0f5dd4253e0ebebb928ec7fd1d5f578b9b` |
| `4a820205` 720p stereo FLAC, 0.480–1.920 s | 36 frames at 0–1.440 s, five exact cues and all 69,120 stereo sample frames with matching PCM SHA-256. Clipped cue 2 ends at 0.220 s and cue 6 covers 1.220–1.440 s. Saved file SHA matches the stage. | `f993b7fff76f7408b64c9c29e750b091ea035b791c5c76afaf0400262436fb45` |
| `1c29eaad` three Prepare refusals | A range with no cues, a range with no video frame and a fractional-millisecond cue boundary each refused with its own reason. Zero accepted Starts. | `fc4f264cccf70cfce4845a2ea4ef91b2ddea19e0e82593437a4761dcd82cd8eb` |
| `0ee9bc13` changed source at publication | The proof appended one byte to a separately owned copy after the normal source assessment persisted. The service refused at the late source check, revoked re-encode permission and kept the checked stage with its original SHA. No destination or applied cue disclosure. | `20978bd57d7b68758343e275a914c002a47f4b6a5b69b05d09dfb67ca49ffb0f` |

All 40 children closed across those four runs, with three accepted Starts and two output publications. The two saves and retained late-change output were rehashed against the receipts, which bind 122 production modules. The first late-source receipt `b93311d1` remains failed because the harness incorrectly expected an empty output directory even though the checked stage was correctly retained. The initial integration attempt `c7b79387` also remains failed and unpublished.

Earlier service bytes passed active Cancel `87ea08f6` and an occupied destination `d96021ea`. An independent review reconciled the complete saved results and found the need for the final source recheck. Active Cancel attempt `2937de20` stayed failed and withheld its output after the D: 25 GiB floor was crossed. All six opened children closed and the lease released. The intended live child had yet to open.

The 343 affected local checks passed. Five separate current Linux source and package-plan checks passed, with the 97 historical producer pins preserved. Those checks establish current source identity and do not qualify a Linux runtime. Native desktop and Narrator presentation, subtitle seeking, additional video and audio shapes, styled subtitles and subtitle Resize remain open beyond this verified route.

### Complete Cancel and destination checks from F: scratch

Ahmed approved owned F: test storage when D: is short. The F: harness now creates the test state, media and receipts in fresh directories on that volume. It keeps the single checkout media lease and applies the existing 25 GiB floor plus forecast and margin to F:. At closure, D: had 23,793,840,128 bytes free and F: had more than 586 GB free. Current app source matched every main module in the earlier four receipts. The two new receipts bind the revised scratch harness as well as that same app source.

| Current Windows 9.1 service receipt | Observed result | Receipt SHA-256 |
| --- | --- | --- |
| `60f00146` live Cancel | The real encode child opened and settled after Cancel. Seven children closed in total. No destination or applied cue changes. | `b3f29c0da0f019d472361be9466ab6469e436c7eaef22bf2e838fd640502cc86` |
| `5ec0c10a` occupied destination | The existing file stayed byte-identical. Fifteen children closed. The retained stage rehashed to its original verification seal and the app did not show applied cue changes. | `c560b347bb81bf28f8223d4979b53a059ecdcae45a31c5f64bcd1922116b1097` |

Both F: receipts are in their unique owned campaign folders, under `receipts/report.json`. Both media leases released with zero live children. Across the six current main-code runs there were 62 closed children, five accepted Starts and two successful publications. The earlier attempts and results remain preserved separately. The retained tests exercise the regular service and simulated cue presentation. A separate desktop and Narrator run remains open.

## Qualify the combined Matroska layout

November 29, 2026 Cairo. The prior default refused the retained rich fixture at Prepare with `REMUX_CHAPTER_SOURCE_UNQUALIFIED`. The separate raw 9.1 copy diagnostic matched all complete timed streams, the chapter displays, attachment, and native cue positions. It recorded zero application Starts and did not change the old receipt.

Regular Windows Remux catalog v11 adds an exact original Matroska-to-Matroska layout with one H.264 video, one 48 kHz stereo AAC-LC track with 1,024 samples per frame, one plain SubRip track, one ASS track, one TTF attachment and two flat chapters on a millisecond grid. The existing chapter-only and single-SubRip policies remain available. This layout binds each subtitle track to its own native blocks and cue positions and joins the full native packets to independently hashed coded payloads. It checks complete video and audio evidence, exact packet and chapter timing, both chapter displays, AAC and ASS initialization, and the original attachment. Protected publication keeps the existing source and destination ownership checks.

| Windows 9.1 receipt | Observed result | Receipt SHA-256 |
| --- | --- | --- |
| `5055e243` stock refusal and raw copy diagnostic | No app Start. Eight closed children. The raw copy and independent evidence established feasibility on the retained input. | `0cfc46b17a195e85b249c02edd9059c4d4ae62813478c176ce79cccd5c57951f` |
| `f6de8b24` injected prospective policy | One protected save, 24 children closed. The default-catalog and final narrow AAC checks followed this run. | `40dea47d2d48225523ef567e84a6aabe92f64292f42b800251f6974a0ee4d36e` |
| `1628e1b5` regular default, retained fixture | One protected save, 24 children closed. All 240 frame hashes and exact PTS matched. The full PCM hash and all 619 packet rows matched, including 376 AAC, two SubRip and one ASS. Three cue joins per side, two chapter displays, the codec initialization bytes and the 69-byte opaque attachment matched. | `6156c77e49947e82558ab49d7208c92b9ce68be734b9231931dad25d877baa70` |
| `2046dd16` regular default, distinct subtitle and chapter holdout | Retained FAILED overall. One protected save passed the complete comparison before the harness stopped. The same H.264 and AAC anchor was paired with new text, different chapter displays, a different opaque attachment and simultaneous SubRip/ASS cues at 350 ms. The first negative received the correct duplicate-track refusal, which differed from the test script's expected code. All 26 children closed. | `afe22388eefcbfffc0db9ba4a77b7f5544e849e3e8f9bd7ce51083d89dab8367` |
| `021a03d0` Prepare-only native controls | Retained FAILED overall. Three divergent cues, including a duplicate track, wrong native block location and wrong duration, were each unsupported. Start refused for all three and each destination stayed empty. The deliberately modified AAC then failed at probe admission before the expected native guard, stopping the script. Zero Starts and four closed children. | `d69d457588a8111959020cffedc805408bde7939a639f9cad89d38b2cc5da874` |
| `1be68525` Prepare-only malformed AAC recovery | The current probe refused the deliberately modified AAC and Start was rejected, with an empty destination. Zero Starts and one closed child. A separate injected native test checks the route's own rejection of probe-matched 960-sample AAC initialization. | `bb64a97436f3790fb6e22557d2bbd1a4f50d2dd839911302fdeb91ada3d8b059` |

The retained fixture is 3,082,655 bytes with SHA-256 `2775272b2a8d4822c12165162a6b06f5e7949600b3be914e448e592daee5d308`. The distinct holdout is 3,082,699 bytes with SHA-256 `75ef7329cfe9ec6e0f70a638e1d7036a9a4e73ccbdab4505741f50d68bf26100`. All receipts and privately owned outputs remain on F: in their separate campaign folders. Both positive outputs, all 64 proof artifacts, both provenance journals and all 122 main-module pins per run were read back independently. Media leases released with zero live children. Attachment bytes are opaque and subtitle rendering remains outside this proof. Styled subtitle Encode and Range are separate. The current Linux source inventory and inert manifest track the reviewed bytes. Linux media, clean-target and packaging qualification remain open.

Fresh controls passed with the same application modules and the regular factory. The chapter-only job `f094503a` saved with its two exact chapter displays and closed 18 children. The plain SubRip job `4241d4c8` saved with all five cues and closed 22 children. Each had one Start and released its F: lease. Their receipt hashes are `cc4257af1d934e09e77f8504e9ad6910f2e0335a12a05c6f0f3ae9c61bd9fb47` and `39c82c4a632a620b360dcde950834b5fc52b31070300fa9d3b6138606a88434b`.

Five focused local checks passed, covering the new selection and AAC refusal, the current Linux source identities, the historical 97 producer pins, and the inert package plan. The supplemental Linux suite run on Windows produced 66 passes and 18 Linux-host setup failures. A pristine copy of the preceding integration commit produced the same 84 test outcomes on Windows. Ubuntu hosted source checks exercise the Linux-only assertions.

The first exact hosted run, [46286221924](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46286221924), remains failed. Both hosts caught the stale test hash for the intentionally changed regular catalog export. Windows also exposed its short-name temporary directory alias when the new fixture exercised the native path guard. The corrections are confined to tests. The catalogue comparison proved the same legacy policy and every prior regular route, with only the v11 identity and newly added route changing. The native fixture now creates its owned child under the canonical temporary directory. All 17 tests in the exact hosted Remux selection then passed locally.

## Qualify flat chapters in Windows Time Range

November 30, 2026 Cairo. The regular Windows 9.1 service uses `encode-windows-9.1-v13:2026-11-30:flat-chapter-range` for Keep Source H.265 CPU, slow, CRF 25 Matroska output in the measured video-only layout. Admission requires flat nonoverlapping chapters, one explicit `und` title each, a single progressive 30 fps H.264 High BT.709 track with 1 ms blocks and at most 1080p, and up to 32 chapter rows. The source cap is 120 seconds and 64 MiB with a 0.2 to 30 second selection. Other input shapes need their own qualification.

Prepare joins the raw FFprobe chapter UID lexemes to the held native file. The native check rejects linked segments, extended chapter controls, foreign tag targets and inconsistent track fields. Start maps only the chapter table from a temporary Matroska carrier created exclusively in the job's reservation. An empty intersection maps no chapters. The held source, exact native staged chapter rows and timestamps, full decoded timing, provenance and protected publication all remain required. The native stage end must equal the complete decoded video end. The renderer shows the counts for the current prepared operation and after a confirmed save.

| Requested Time Range | Expected and saved chapters | Verified video output |
| --- | --- | --- |
| 0.600001 to 1.999999 s | First scene, ID 9007199254740992, from 0 to 0.529999 s. Closing scene, ID 9007199254740993, from 0.859999 to 1.399998 s. | 41 frames, 1.400 s stored and decoded end |
| 1.600 to 2.420 s with explicit audio Copy on the video-only source | Closing scene retains ID 9007199254740993 from 0 to 0.820 s. | 25 frames, 0.833 s stored and decoded end |
| 1.170 to 1.410 s | No chapters. | 7 frames, 0.263 s stored and decoded end |

The owned 224×112 test input had 75 frames. The 0 to 0.267 s request would have saved a chapter through 0.267 s with a 0.266 s video end. Prepare refused it and the output directory stayed empty. Separate prepared cancellation revoked the stale Start and cleared the planned chapter disclosure. On the final stock run, three Starts led to three protected saves, all 25 media children closed, the lease released and the runner recorded zero live owned children. An independent readback matched all three outputs and 129 exact source-module hashes. The source and held copy retained their original hashes.

| Readback | SHA-256 |
| --- | --- |
| Native transport `f1d90d43-ab92-444a-9b8c-34aa35950745`, 11 closed children and no service Starts | `60fe68c3b6804eb4c6613ecefb501e7bfb3c8cd77aaafdc16fc679666a736c5e` |
| First service prospectus `1fde79f2-765a-4cd9-8abb-7aca40054f14`, before the reviewed extra guards | `77455450e444f99e11f25fa26a3f3f11d6bbb731e4784eb768ec4b65a9489970` |
| Reviewed service prospectus `d136b4ad-6abb-4f65-a716-45c0b50745f3` | `646db3b39f54fa87b5599b609195e6a419addeb6d0306123a727d4c7940567d5` |
| Intermediate stock `dde0b39d-9615-44e6-829b-38a5417642be`, before the legacy probe compatibility correction | `9b927206a3b5e33d2b64e2fa457f9125953c866b3881ed62fc752ecc50655669` |
| Standard factory `4af6578c-6e1a-4948-8fb4-68e84c782e13`, before the new module was normalized to repository line endings | `a8dec43ff27877cc8ca32a24d9ab48a39ca48ec1c8dd1c37efbd816e1f134755` |
| Final standard-factory stock `59f8995a-9199-4822-b1a7-0a2692ecc02f` | `347b84460ece0116adeec2c5d101a3f462b5e4ee4d60e27d033687128922c66c` |

The full service suite exposed a regression when an existing injected inspection left out the chapters array. Chapter admission now handles that shape before consulting the catalog. The updated service suite passed all 86 cases. The separate 341 focused chapter, ordinary, Resolve and workbench tests passed. All eight Linux source and package relocation checks passed with 180 current product pins and 195 application package rows. The tests cover service behavior and a simulated workbench. Visible Windows and clean Linux acceptance remain open.

## Verify flat chapters and stereo FLAC together

November 30, 2026 Cairo. The stock Windows 9.1 factory at `9b6cc61b4dfbce3c2c4a6249c11b5e8607a9a6af` refused the owned H.264 and FLAC Matroska range at Prepare with “Video duration is not known; do not guess its timeline.” The refused entry exposed no chapter count or Start authority. Separate source observation verified 75 H.264 frames on the zero-origin 30 fps 1 ms grid and both original flat chapters. The new audio held exactly 120,000 deterministic signed 16-bit stereo sample frames at 48 kHz. A complete separate decode matched the authored 480,000 raw PCM bytes. Source SHA-256 `ec8cb7fba3bc5b6f67f1d42f168c6ee6b17613fcf4716cc4bbbd54df812083d2`. The earlier video-only qualification keeps its own evidence.

The direct Windows 9.1 controls used the existing CPU HEVC slow CRF 25 video timebase and Precision FLAC sample-based filter. An unselected carrier supplied just the clipped chapter table. The commands used the same frame and audio selection origins as the changed-operation builder for these short cuts. All chapter IDs, native presentation ticks, complete selected PCM bytes and file SHA-256 matched their independent expectations.

| Start inclusive to end exclusive | Native chapter count | Decoded video frames | Exact stereo sample frames | Video end | Stored Matroska end |
| --- | --- | --- | --- | --- | --- |
| 0.600001–1.999999 s | 2 | 41 | 67,199 | 1,400 ms | 1,400 ms |
| 1.600–2.420 s | 1, original second ID | 25 | 39,360 | 833 ms | 833 ms |
| 1.170–1.410 s | 0 | 7 | 11,520 | 263 ms | 263 ms |
| 1.140–1.367 s | 0 | 6 | 10,896 | 226 ms | 227 ms |
| 1.140–1.366334 s | 0 | 6 | 10,865 | 226 ms | 227 ms |
| 1.140–1.366501 s | 0 | 6 | 10,873 | 226 ms | 227 ms |

Independent replays joined supported native FLAC track fields, STREAMINFO, every audio block SHA-256 and 111 decoded frame records across the held source and six outputs. They verified each block tick against nearest-millisecond rounding of the initial phase plus cumulative decoded samples at 48 kHz. Reblocking changes packet sizes. The source has 30 audio blocks and the first output has 17. The first cut selects absolute audio samples 28,801 through 95,999 with a one-sample phase relative to the command's origin, although the first stored tick is zero. The audio oracle rejected a changed timestamp, altered decoded sample count and missing final block for all seven files. [FLAC STREAMINFO and Matroska mapping](https://www.rfc-editor.org/rfc/rfc9639.html#section-10.2)

The terminal audio block carries an explicit native duration. For the 1.366334-second cut the exact logical audio end is 226.354167 ms after rebasing. The final packet starts at stored tick 219 and lasts 8 ticks, and Segment Duration is 227 ms. Rounding the logical audio end alone gives 226 ms. The next proof must independently verify each stored tick, exact selected PCM and the stored terminal duration. Keep video end and overall container end separate. Chapter overhang stays bound to the selected video, while Segment Duration must equal the later verified stored endpoint.

All 34 tool children closed across the seven runs. Each lease released and each runner reported zero live children. The regular factory accepted zero Starts. The direct component products and independent replays stay in owned scratch. The first harness remains failed on its incorrect expected refusal text. The first clock audit remains failed on its initial assumption that the final native audio block had no duration. Both retain their original results.

| F: owned receipt | SHA-256 |
| --- | --- |
| Fixture and stock Prepare refusal `220f86d1-fb8b-4554-806d-9aee871f3721`, retained failed | `0ddf407bcec6043b74f05e0c0f64357a404f6516db9f85f22ce9023b19b2f196` |
| Two, one and zero chapter transport `17120d5e-3209-4a8f-8661-173e55a2ee5d` | `af903798aa8d1e7048ef7c8b6ec94ef9c08c2f6db5d970e276c831d6f401e5ba` |
| Audio-dominant transport `83809fe9-8757-4657-be80-f0069f4a49d8` | `f43f39b9e6e1a8718241656114bcfb3b5e1c7862e641aded592d99e7b642c90b` |
| First clock audit `40cb1e80-6fce-4668-98bc-1c301f6ee552`, retained failed | `0d7e6f3919a17d5bb5089118b36102121b3a60520e1a0cd8acdc1b7750f5658a` |
| Complete source and four stage clock replay `9d598ec2-16d4-444e-9d9d-0f20e489773b` | `a94f92161e1d7e74bf0665134485b9ddfad2b80f506121e6534997b21c9c4498` |
| Fractional ends `3650f8dc-3401-47ab-8302-fc548a0d5e7b` | `3229b3ed8ce991abb66e6dc81f62a9dd67fee74a551c640c4bdcc0cb087ca786` |
| Fractional tail join `70f36e53-cdf1-4d1f-acc1-1a79fcf4f86d` | `5c728dc9e88bdbc4c9513ae0c482fe6ee97d67a9e50efb2384cdf7796df3178e` |

Next, add a disjoint Windows chapter-plus-FLAC qualification for the held track shape. Bind the observed audio clocks to the current Prepare token and native stage. Select and hash PCM by exact sample ordinal, and validate the collector and encoder-input telemetry against the same selection. Use the quantized block ticks and the independently rounded final block duration for stored presentation, without changing existing tolerances. Exercise both fractional endpoints, video- and audio-dominant outputs, non-contiguous input refusal, stale-plan cancellation and protected publication. The canonical late-seek command and resource-based source lengths need separate coverage.

## Qualify Windows Time Range with chapters and stereo FLAC

November 30, 2026 Cairo. The standard Windows 9.1 v14 factory accepts the held, progressive 30 fps H.264 limited-range BT.709 Matroska layout with flat chapters and one continuous 48 kHz signed 16-bit stereo FLAC track. Its changed path is CPU HEVC Keep Source, slow, CRF 25 with Precision FLAC. Source bounds are 120 seconds and 64 MiB. A request spans 0.2 to 30 seconds and stays within both tracks. The 120-second source test used a 224×112 picture. Format, tuning and broader source coverage remain evidence-specific.

Prepare checks the held file's native tracks, chapters and complete SHA-256 before asking pinned FFprobe for every decoded FLAC frame. It joins format, decoded count, block position, packet size and tick. Start selects exact sample ordinals and preserves the one-sample phase when required. The encoder uses complete input from the beginning for this route. Before protected publication, main joins exact native chapters, full decoded video, complete selected PCM, exact encoder-input telemetry, the verified stored A/V endpoint, and fresh source, carrier and stage identities.

The pinned muxer can omit a terminal duration when it rounds to zero. The 16-sample control then inherited the 2,624-sample default and stored 274 ms though video ended at 226 ms and precise audio at 219 ms. The current command chooses a different block size where needed and supplies no padding. A full or shorter implicit final block is accepted only when its decoded duration rounds to the same positive tick count as the declared default. The 12,289-sample holdout used 3,073-sample blocks with a 3,070-sample final block. Both round to 64 ms and the stored audio end matches 256 ms. An arithmetic sweep verified all 1,430,401 permitted sample counts from 9,600 to 1,440,000 leave at least 24 samples in the final block and at most 352 audio blocks. The existing audio and duration tolerances stay at zero for this family.

| Standard factory case | Exact clip | Decoded video frames | Stereo sample frames | Stored Matroska end |
| --- | --- | --- | --- | --- |
| Both original chapter IDs | 0.600001–1.999999 s | 41 | 67,199 | 1,400 ms |
| Original second chapter ID | 1.600–2.420 s | 25 | 39,360 | 833 ms |
| Between chapters | 1.170–1.410 s | 7 | 11,520 | 263 ms |
| Fractional audio end rounds down on the sample clock | 1.140–1.366334 s | 6 | 10,865 | 227 ms |
| Fractional audio end rounds up on the sample clock | 1.140–1.366501 s | 6 | 10,873 | 227 ms |
| Full terminal FLAC block | 1.140–1.396 s | 7 | 12,288 | 260 ms |
| Reblocked terminal FLAC | 1.140–1.396001 s | 7 | 12,289 | 260 ms |
| Late cut across two chapters, 120-second source | 89.999999–119.999999 s | 900 | 1,440,000 | 30,000 ms |

Prepared Cancel cleared the chapter summary and revoked a stale Start. A cut past the last video frame refused before Start. A separate 20 ms audio-shift control refused with `ENCODE_CHAPTER_FLAC_CLOCK` and acquired no Start or output. The video-only chapter regression retained its two positive cases and the isolated gap case. Resolve Encode passed again after source seal renewal.

| Final-scope evidence | Receipt SHA-256 |
| --- | --- |
| Stock `f44580cc-5226-4ffa-a59f-09646d6d3ec6`. First three rows passed and published. The fourth remained unverified. | `8ccda5182fc4c49786e283391dfcea7eead8187e0d4ca2916e5a4ce3124c485e` |
| Isolated fractional end down `0ac39ed9-aea6-44c0-9240-943635d12a94` | `e58d534a66cc5b0b6d831fb2bf09b002e95ef47d75ddf32af38af7ee1f316b9e` |
| Isolated fractional end up `ba632e41-ea7b-4ae0-a906-fc35d244f431` | `1badc85fa74dcb93af75f6c953590321262bdb6d2c4db275ea8ccf732eaf71de` |
| Isolated full terminal block `ed87d911-deb7-42e4-9c64-743b57380671` | `629d8b67134d4849d1e37c9ad3ff22c16b130f8312faf9e5a6c3f909d049bfe9` |
| Isolated reblocked tail and audio-shift refusal `3f426c79-f11d-4142-ae60-7544509b9991` | `55e0e48e5f14e78d6134d19f07090f5a8bad6d8c42c81c622575de05c111a465` |
| Stock 120-second source `94b4f545-d53d-4a74-9e0a-b819512fe908` | `c73683d3d1d31a48c64724b7fd7f6c8c86b4788d3d14535bb0e4346de473175c` |
| Video-only partial receipt `a73329a4-868b-4182-b4ac-772e6335b6a5` and isolated gap `cfb80561-ec42-4082-a5bb-a5645a341ea5` | `f16cd184fad6d06695739aa81aea1c700a438f52550aeb2a381f4a1bfe581b46` / `ff125a85ac6070f1aa834805d273661c6337832670e74d4ce82034df9e9c1910` |

The two stock partial receipts remain **failed overall**. Their owned test wrapper refused an unstable storage scan before admitting a later FFprobe. The corresponding stages remained unverified. Their earlier published outputs and the isolated replacements were separately rehashed against their sealed stages and current raw module pins. The failed prospective receipts `c5b3a5bd`, `813804db`, `46fb25fc` and `1040c9fe` survive with their original tool and runner outcomes. The independent component short-tail control `4e605436` has SHA-256 `14dfbd8e126fd4da87a70497af46cb34906c9d82478994535f1345b7ae82a0fc`. The final prospective tail and shifted-source check is `e2d2d46d`, SHA-256 `80314037b09fb7d2127fabda5018ef678f4adb220ca231ecbf38697b9cd9f98e`. The preceding late prospectus `92fa6b5a` has SHA-256 `80fb2cd288a07c9f2c5e20230794ee084c217429fcdfb07e9cd189f7ea16d642`.

All invoked children closed and all leases released. The 428 selected Windows-host source/service/workbench checks and eight Linux source and package relocation checks passed. The Linux active map retains 180 entries and the inert plan retains 195 application files. Windows visible and clean Linux native product acceptance remain open.
