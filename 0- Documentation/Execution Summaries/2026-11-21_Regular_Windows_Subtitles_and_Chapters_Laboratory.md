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
