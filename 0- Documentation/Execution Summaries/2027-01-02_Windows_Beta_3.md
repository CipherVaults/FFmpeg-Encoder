> **January 2, 2027 · [Replacement Setup for existing installations](2027-01-02_Windows_Setup_Update.md).** The new private Update file replaces the installer instructions below for direct upgrades. Keep the existing 0.7 installation in place. The original package hashes and removal workflow below describe the first handoff. The portable ZIP and application are unchanged.

# Windows 0.7 Beta 3 · January 2, 2027

> **Private Windows x64 Beta 3 is ready for review.** [The tested pair and rollback steps](#private-handoff-s) belong to [9cf9b26](https://github.com/CipherVaults/FFmpeg-Encoder/commit/9cf9b2644e6f270eee1ff43c5bda6b7a3bae7653). [Final Windows 0.7 remains open](#decision-before-final-windows-07). Earlier checkpoints below retain their own scope and failures. The latest selection decision checks eligible originals and leaves previous outputs, including likely filename matches, unchecked by default.

Ahmed authorized a private Windows x64 stability build. Linux follows separately. The [released Beta 2](2027-01-01_Windows_Beta_2_Release.md) is still the fallback. Source checkpoints on the Windows integration branch do not publish an installer or a release.

## 1 · What survives a save

The starting revision was `73a5c69`. All 101 installed application files matched the Beta 2 ZIP. The [later Encode preview](2027-01-02_Windows_Encode_Latency.md) matched its own 101-file archive. Both displayed Beta 2. Their executable and application archive differed. The engines and notices matched. A disposable profile changed from AV1 Archive CQ 30 to 32 in the preview and reopened with the original settings and preference digest in the installed build after restoring its backup. This is profile recovery. Installer recovery remains a packaging check.

| Case | Reproduction | Correction and evidence |
| --- | --- | --- |
| Final name disappears | On a disposable NTFS folder, removing the saved hard link before or after the first observation let cleanup remove the last working name. Replacement had the same effect. | Recheck destination and working identities immediately before removal. Hold a read handle through removal, then confirm the saved name. Hard links and verified copies both retained the working file on loss, replacement and simulated access denial. A concurrent removal inside unlink recovered the bytes to a new exclusive file for review. |
| False success | A valid JSON probe with a reported error or clipped diagnostics passed the previous final check. An unconfirmed name could still be counted as saved. | Refuse incomplete probe evidence. Check final identity even when no Open action is requested. Tests with each service retain work and withhold success and Open on uncertain publication. Late cancellation after a genuine save preserves it. |
| Restart | Reopening a controlled batch lost the distinctions between a warning, uncertainty and retained work. | Versioned result rows keep bounded notice categories, an audio shift when known and the review disposition. A restarted journal retained the 64 ms warning and excluded unresolved work from verified bytes. Older records lack warning details. A record cannot grant permission to open a file. |
| Extra camera | The preview selected an ordinary clip and a two-angle clip. The old command mapped only the primary video. | The updated Windows development app selected only the ordinary clip. The two-angle source, cover image and unsupported timecode relationship stayed protected. Four generated BT.709 files were inspected without starting an encode. The first fixture set lacked transfer labels and was inconclusive for this test. |

The safety checks included 89 output tests, an overlapping 266-test publication and service run, 45 history and diagnostics tests, five probe, mapping and display checks, 279 neighboring tests and two targeted restart and Remux checks. These are separate runs on the working changes. They do not establish package readiness.

The file APIs cannot prevent later outside changes. A recovery write can also fail if the volume fills or the directory changes. The app treats these cases as uncertain and never grants automatic retry. Discovery of an alternate camera protects the entire input for now. No automatic track loss or new claim of media support follows.

## Queue and recovery review

Two chapter edits could compete for a single observer. A controlled pair returned one busy error and one chapter decision. Serializing only the observer steps now gives both the same chapter decision. Ordinary inspection still has two workers. A cancelled request cannot borrow the next turn.

Each real job now reserves room for both its intent and output record before starting its media work. Recovery visits up to 128 pending intents at a time and carries the last reviewed ID through the diagnostic journal. The cursor only orders read-only checks. Unknown or damaged records stay on disk. Both lanes share admission accounting.

After 461 synthetic pairs of saved records, the next three pairs previously reopened 1,848, 1,852 and 1,856 records. A bounded review of file identities with reuse of validated, unchanged records brought those counts to 4, 5 and 5. Median record time fell from 1,467 to 145 ms on this machine. These figures measure record keeping alone. Each new completion still rereads its intent. A same-length record with changed contents lost recognition in the controlled test.

One focused run passed 235 checks. The overlapping 161-check follow-up includes the edited-record regression, final service, source inventory and privacy checks. The Windows and Ubuntu source jobs on the preceding safety checkpoint both [passed](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53224777402). The current Linux packaging inventory tracks reviewed code changes separately from the frozen historical observations. Linux delivery remains separate.

## File focus window decision

Keep Electron. Both test windows used the same generated records, the same two-callback display timing method, the same event order and the extracted Windows media workspace. At 1280 × 748 with Windows scaling at 125%, three alternating pairs of 461-file trials followed one warm-up. Each shell completed 489 actions without a state mismatch.

| Measure | Electron | WinUI 3 |
| --- | ---: | ---: |
| 95th percentile by run, ms | 16.4, 16.1, 16.2 | 68.22, 67.58, 67.61 |
| Worst measured update, ms | 16.90 | 79.86 |
| Median time to show stopping, ms | 15.7 | 59.74 |
| Median upper bound to first usable list and Start, ms | 479 | 592 |
| Median peak private memory across processes, MiB | 195.18 | 115.41 |
| Window files alone, MiB | 367.7 | 234.8 |

The timing estimates the next opportunity to see an update. It includes differences between framework render schedules. Both met the proposed budgets. WinUI used less memory. It did not improve the primary interaction measure or demonstrate a unique fix. It required another deployment, a bridge and a separate future Linux view. The first native publication layout failed to start without the corresponding resource map. Both comparison builds were disposable. No new app dependency follows.

Separate replays covered one entry, a compact Arabic list of 50, a list of 2,000 and 461 with precomputed pictures. Keyboard and mouse switching worked in both visible windows. Late replies, interruption and restart in the timed replay were simulated. System high contrast, full speech and a clean native installation were not proved by the comparison. Product qualification remains separate.

Each shell also ran the same CPU encode and a video-only copy with the actual Windows workspace. Both decodes agreed across all 90 encoded frames. The decoded audio matched the original. The 96 copied frames matched their source. A separate generated AAC input was refused for movie edit timing and is retained for review. After extraction, the Ubuntu relocation test still expected 204 files. Its correction added a one-byte drift test for the new source. Both [hosted jobs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53226998942) passed.

## Device and preference safeguards

The active preference remains readable by Beta 2. Each NVIDIA profile can keep its own Standard and Archive values in a small additional record. A newer or unreadable record remains intact. Loading a preference never grants support. An Archive trial must see one matching model, UUID and driver before and after the test. The same private identity is checked again before starting the job. A driver change, missing device, unrecognized family or multiple NVIDIA boards cannot silently switch to another adapter. The renderer gets a display name and driver only. Family checks use [NVIDIA’s compute capability table](https://developer.nvidia.com/cuda/gpus) plus the actual per-codec and bit-depth checks.

Two new failing preference cases turned green. A 62-check focused pass included simulated hardware changes. A wider run passed 158 checks with three fixture cleanup failures because the fixture knew only the original preferences file. The first relocated test edit also had a syntax error. Five focused follow-ups passed after naming the exact extra fixture file and correcting the test. Actual saved choices in the redesigned window are still to be checked.

## Reversible settings and Expert

The [two hosted source checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53228720571) passed at 30fb675. The Windows desktop now switches the selected NVIDIA encoder between its two sets of settings. Automatic switching from CPU was removed. AV1 shortcuts change only quality. Expert previews the production encoder options and discards its draft on Cancel, close or Escape. A late response cannot replace a newer choice.

In the real development app with a separate copy of the test profile, switching off returned to Standard. Escape kept Archive at p7 / CQ 30 and original size. Applying p6 / CQ 32 and the 1080p ceiling survived an ordinary restart. The next switch recovered Standard p4 / CQ 36 and retained 1080p. Returning restored Archive. The updated modal and keyboard flow passed a second time after changes to wrapping, the slider and the device information. No installed program or owner profile changed.

Three initial renderer cases failed. The coordinated test also exposed its old expectation of 29 after a manual edit to 28. It now checks both edited values and the 720p exception. A 243-check interface, packaging and language pass was followed by 12 scoped checks after recent edits. The coordinated test simulates the competing operation. A Windows job overlap and an installer test remain separate. Two new fixed desktop assets bring the shared source count to 208. The current topology check also reconstructs the earlier 192-file boundary.

## Add files and change destinations

At 6bc676f the Ubuntu source job found that its disposable staging fixture lacked the two new desktop assets. The platform-specific staging check refused to run on Windows as expected. The [corrected staging fixture](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53230518629) passed in Ubuntu along with the separate hosted Windows checks.

Before the intake fix, Add lost the earlier choices and changing the destination could admit a file that had appeared in the folder since selection. Two failing checks reproduced these problems. A new intake now binds the picker to a particular plan or an unprepared input selection. It keeps the explicit file set and carries ordinary choices only for unchanged, main-issued file identities. Replacing a source cannot inherit the old cut or silently run it as a full video. A changed input folder requires confirmation in a prepared batch. Selected file grants remain limited to a single drive. The original plans, loss and audio grants, and prepared commands do not transfer.

In the real development window, a controlled picker fed two explicit disposable sources, then one more file from a sibling directory. A 0.5–2.5 second cut, a 720p exception and a manual exclusion all survived the addition and later destination change. A fourth file was never added. The first picker test raced its own path replacement and timed out with the destination shown as the input. A single ordered sequence removed that ambiguity. The two tested cuts kept the edits but remained unavailable, first for a silent video and then for the 640 × 360 audio version. Their full files were eligible. This is draft evidence only.

The targeted checks included 40 intake and related cases, 23 after the last picker changes and six source inventory and language checks. These counts overlap. The 204-case window and coordination pass preceded the last changes.

## Resolution and cuts in the regular Windows service

The old service saved 4K to 1440p and 1080p with H.265 CPU slow CRF 25 and Precision FLAC. The same inputs were refused for both Archive modes before encoding. The added SDR path retains the chosen encoder, current device and driver checks, pinned 9.1 tools, stage, telemetry, full source and output decoding, native audio timing, publication checks and unchanged tolerances. No alternate algorithm or encoder is substituted.

| Controlled example | Observed on this Windows system |
| --- | --- |
| 3840 × 2160, 30 fps, stereo PCM | AV1 p7 CQ 30 and H.265 p7 CQ 29 Archive saved both 2560 × 1440 and 1920 × 1080. Each retained all 60 frames and 96,000 stereo sample frames, with exact decoded PCM. |
| 7680 × 4320 | A genuine 3840 × 2160 AV1 reduction. The 3840 × 1600 cinema example became 1920 × 800 at a 1080p ceiling. |
| 1920 × 1080 | AV1 reduced to 1280 × 720, 854 × 480, 640 × 360 and 256 × 144. H.264 p7 CQ 28 saved 1280 × 720. Portrait 720p, 360p and 144p reductions also saved. |
| 90° display matrix | A 720 × 1280 AV1 output and a CPU output each had 96 frames and 153,600 decoded stereo sample frames. A separate 90 × 160 luma comparison of the full sequence against automatic rotation gave a mean absolute difference below 0.53 levels, versus over 83 for the reversed direction. |
| Smaller silent and AAC sources | Both 640 × 360 inputs kept their size with a 720p ceiling and a 0.5–2.5 s cut, yielding 60 frames each. The AAC result had 96,000 decoded sample frames. |
| Other audio checks | A complete AV1 resize kept each AAC payload in order. A 1.4 s AV1 CQ 32 cut yielded 42 frames and 67,200 decoded stereo sample frames. At 60 fps, H.264 with Precision AAC gave 324 frames and 259,200 sample frames. AV1 with a fractional cut and lossless audio gave 293 frames and 234,864 sample frames. |

The application did block faulty or incomplete attempts. Two early trims interpreted an absent rotation as a new zero value. The fix applies explicit orientation only to real resizes. The first AV1 AAC cut hit a clock limited to HEVC. Its replacement has a separate binding for the edited picture and checked audio. The initial rotated case hit a transposed dimension guard, then failed collection until every original decoded frame's full display matrix was compared. Those failed jobs stay failed. At 240p the 426 × 240 landscape output preserved 640:639 SAR, but portrait failed exact SAR. **240p stays unavailable.** There is no relaxation for non-square output, odd or conflicting geometry, or an unverified transform.

This extension is finite. It covers progressive H.264 High 8-bit limited-range BT.709 MOV/MP4 at regular 30/60 fps with an exact zero-based clock, up to 120 s and 512 MiB, with no sound or one matched 48 kHz stereo AAC or 16-bit PCM track. The reviewed edits use the checked device and driver or specific CPU profiles. Cuts on this path span 0.5–30 s. The ordinary whole-file route and separate longer and chapter paths keep their own rules. No hardware-family-wide or general-purpose media qualification is inferred.

The first targeted run had 846 passes, one obsolete test expecting a moving track to disappear, and one old-runtime skip for the separate FFmpeg 9.0.2 subtitle fixture. The revised test checks both refusal with the second picture and exact mapping without it. The affected run passed 207 checks. The six source inventory and translation checks passed separately. These results overlap and precede final package checks.

In the real window after the correction, the 640 × 360 AAC clip retained its cut and stayed eligible and selected through Add and Change destination. The manually excluded second clip stayed unchecked, and the new file entered checked. The source and output folders here were private disposable test folders.

## Design B in the Windows Encode workspace

The desktop now keeps the source list, current file, audio, exact trim and batch settings in one view. A small window switches between files, settings and folders. The actions and the number selected stay outside the scroll area. The reversible NVIDIA control and three AV1 choices share the same settings as Expert. The preset help opens deliberately. Escape restores the opener. The source and destination labels use the actual chosen folders.

Selecting a filename highlights it without adding it to the batch. Arrow keys change focus. Space toggles that row. Search and status filters leave membership alone. A changed cut blocks Start until Apply or Discard. The two time handles share the File options draft and accept typed seconds through six decimal places. The service describes a single audio track when measured and marks an offered limit as already fitting only from resolved display geometry. The window never supplies geometry or media authority. The 240p portrait failure remains excluded.

Local application evidence on generated clips included a trim from 0.5 through just before 2.5 seconds, a 720p exception, a separate manual exclusion, an addition and a changed destination. The same exception and cut reopened and the exclusion held. A two-video source showed the loss reason and stayed out. The mixed sizes marked 2160p as already fitting and left 1440p available for a real change. Actual keyboard checks exercised focus, selection, invalid times, Escape, help return and a 0.1 second handle step. The first draft put the list below the window. A second issue let a help card interrupt a click. Both were reproduced and corrected.

The six English sizes included 1280 × 800 and 640 × 480. The eight language checks included Arabic right-to-left, three themes across the set, long labels and large type. The last 700 × 530 extra-large check kept the default settings view within the panel. A long file list still scrolls. This is development-window evidence with controlled file picker answers. Real folder dialogs, installed accessibility, active output, recovery and distribution each need their own checks. The source and live scene trials remain separate.

## Active jobs and saved results

The regular Windows window uses the running plan for the filename, settings, measured geometry, requested sound and range. It keeps queued files separate from selections and skips editor updates while a job owns the view. Elapsed time and Cancel stay in the bottom bar. Unavailable estimates remain blank or show that the calculation is in progress. Source checks, validation and saving clear stale speed and ETA. Each attempted file has a measured wall time excluding queue wait. Older events remain readable without an invented time.

A real AV1 NVIDIA Archive batch at p7 CQ 30 in the development window saved three generated clips and refused a fourth with two video tracks. The repeated check showed 23.10 MB in, 21.60 MB out, 1.50 MB saved and 6.5% smaller in seven displayed seconds. The progress captures show a changing rate, the next two names and a separate saving state. New batch initially left the previous output name in the setup area. Correcting the reset and cutting repeated result text let all four rows fit at the design size. Small windows retain a scrollable list and fixed actions.

A fresh process reopened a disposable copy of the resulting profile. All three output names, original sizes, published sizes and file times agreed with the journal and the actual files. AV1, Archive, p7 and CQ 30 returned. This did not exercise shell dispatch from a packaged app. Local source checks passed in overlapping runs of 307 service, result and workbench cases, 229 UI, locale and result cases, and six source inventory checks. The updated Ubuntu source inventory does not confer package qualification.

## Remux in the Windows workbench

The second workspace checks earlier conversions in the background. Start still has to present the two exact groups of confirmed and possible previous outputs. File identity, origin and target are checked again. Neither a folder choice nor Select all grants an omission or a timing change. The smaller window keeps the target and audio choices legible. Results distinguish warnings from failures and do not present the input's old encoder settings as the current job.

In the development app a four-file folder initially selected one file. Approving the displayed 64 ms change added the second. Undo restored one. With the change explicitly chosen again, the app saved both MP4s. Independent packet and decode checks matched all 40 pictures per file and 76,800 and 74,657 stereo sample frames respectively. A restart showed both saved names and the earlier audio warning. An incompatible SubRip track and an AV1 file without measured MP4 timing remained blocked.

A separately held 36-minute HEVC recording saved in about 127 seconds including checks. Independent readback matched 129,832 video and 101,432 audio packet payloads, with unchanged video presentation times. The MP4 default track warning remained visible. During Remux preparation the idle Encode resolution saved while edits were unavailable. Once running, an individual 720p edit left the remembered 1080p choice intact after restart. The monitor can now report the decoded frames checked without presenting an overall time estimate.

The paired runs cancelled Encode while a short copy succeeded, then cancelled a long copy during timing verification while CPU Encode succeeded. Both stopped jobs reported zero saves. The unpublished stages remain separate from the successful outputs. Cancelling Remux preparation left the prepared Encode draft ready, with neither output created. All were isolated development processes.

The 372-check run had one failure. The existing one-second close preference test timed out under concurrent load. Its unchanged isolated rerun passed in 223 ms. The original failure remains recorded. Six source inventory and language checks passed. A frozen run and the packaged close and restart checks are still required.

## Composition follow-up

The hosted check at c0763fa caught an additional Windows entry-point assertion outside the local six-check selection. The one-line opt-in belongs only to the Windows Remux service. A review of the exact difference confirmed that removing it restores the preceding content exactly. The new test pins the current bytes, the prior Encode-only bytes and the original base bytes separately. No verification policy, runtime or app code changed. All 20 tests in that file passed locally.

## Long MP4 verification

The held packet check previously issued almost a million small reads on a controlled pair with 129,832 video and 101,432 audio packets. Visiting audio and video in physical order lets them use the same bounded pages. Each track still has its own ordered clock and complete index digest. Cross-track overlap now fails explicitly. Page storage is per job and stays within the old 1 MiB scratch allowance per handle. Prefetch stops at one file length and the sparse fallback reads exact ranges.

The isolated comparison fell from 981,856 reads in 21.35 seconds to 3,021 in 0.60 seconds with identical video and audio digests. This smaller measurement excludes decoding. The complete 36-minute job in the development window showed 1:41 after the change, previously 2:07. The saved file had the same size and the same default-track warning. Independent verification of the new output matched all coded packets, video presentation times and audio spacing. The full decode step remains. These paired observations do not establish a general speed guarantee or a transport-stream result.

All 34 focused checks and seven source-inventory checks passed. New failures exercised in tests include changed bytes after a page edge, incorrect key declarations, overlap and cancellation during a cached read. Shared source checks on the prior workspace correction passed on Ubuntu and Windows.

## Aligned AV1 copies and truthful batch results

Three prior AV1 Archive encodes reproduced a refusal to copy to MP4. A direct copy preserved picture samples but lost the original left chroma alignment. The first app trial could not establish the AV1 configuration in the two different containers. The second still rejected the color change. No output from either attempt was accepted.

Windows now has a separate policy for aligned 8-bit SDR AV1 plus stereo 48 kHz AAC. It is limited to 1–30 seconds and 64 MiB with a single video and audio track, matching endpoints, specific BT.709 headers and 30 fps up to UHD or 60 fps up to 1080p. Each source must pass the native clock and header checks. The MP4 carries the original alignment in the AV1 header. Verification independently derives the exact permitted header bits from the original, checks all coded pictures, their timestamps and the audio packets, compares decoded frames and samples, and rechecks the verified file before saving. No audio shift or track removal is inferred. Other AV1 files can remain unavailable.

The third development-window pass automatically selected and saved all three previous conversions. Separate readback matched 564 decoded pictures and 566,400 stereo sample frames. Only four repeated sequence headers changed, one bit each. The mixed folder then selected the aligned H.264 and AV1 copies. The 64 ms change remained optional, Undo withdrew it, and the unsupported subtitle stayed out of all three saves.

A completed loop with failed jobs previously showed “Batch complete.” Results, History and spoken status now distinguish failures. The initial 440-check run had five failures. These covered the old source inventory, a test mistaking an unrelated valid AV1 flag for a color change, two old spoken labels and a fixture missing the running transition. The corrected checks preserve that valid flag. All 228 affected follow-up checks and ten overlapping inventory and header checks passed. The prior long-file change passed both hosted source jobs. Packaged tests remain separate.

## Recovery in the app and after restart

In a series of isolated development windows on Windows, replacing an input after inspection stopped its encode. A destination created by another process after inspection remained byte-for-byte intact. The harness held the return from a successful hard link while Cancel was clicked in Saving. The finished file stayed in place with the same hash and the cancelled batch counted one save. This is evidence about the result of that race, not a measurement of how easy it is to click. An injected out-of-space response retained a verified copy. Substitution of the just-created name retained both the other file and the working copy and marked the save unconfirmed. An exited encoder left no confirmed file.

A first crash attempt refused to terminate a different launcher PID. The job finished normally and the window was closed. The corrected check bound the exact main process, its parent and its disposable profile. Abrupt exit at 14% and 68.6% left no final output. In the latter case the partial file held 5 MiB and the owned encoder was gone by the first check 105 ms later. Timing is specific to this PC. No installed profile was touched.

Results and Activity now explain the next action in all eight languages. They distinguish a retained verified copy, unverified work and an uncertain final name. The private journal keeps a bounded working folder name and action category where available. An interrupted batch may name its first selected source. It does not assume which file finished or grant access on restart.

The initial results checks passed 317 cases. Reviewing real windows exposed a filename wrapping one character at a time beside long advice. The first follow-up compact screen displayed the name correctly but the short label occupied less than the expected 100 pixels. The layout now gives the name the full row at that width. All five reopened profiles passed at three window sizes, including the successful Archive batch and four recovery states. A further 207 renderer, locale and journal cases and 48 overlapping final source and display checks passed. Both hosted checks at 95789f7 passed. These are development-window results.

## Transport stream seeking and timing [Q]

On 45848a9 the regular Windows service prepared and saved nine MP4 copies of the three retained 60-second TS samples. Three rounds rotated which file went first. Each measurement starts at preparation and ends at the terminal result. Only the stream copy child is excluded. The target uses decimal GB. These results include the service, media and disk work on this PC. They do not predict a different PC or drive.

| Input bytes | Median seconds | 3 seconds + 6 seconds per GB | Result |
| ---: | ---: | ---: | --- |
| 14,331,992 | 2.522 | 3.086 | Met |
| 106,187,288 | 4.274 | 3.637 | Missed |
| 287,544,872 | 5.358 | 4.725 | Missed |

Independent linear decoding compared every picture and presentation time in one output per source with its input (5,400 frames). All 24 input seeks on the saved MP4s reached the expected first decoded picture **and** timestamp. Targets were 0, 0.05, 1.95, 2, 2.05, 29.95, 30 and 59.96 seconds. The earlier misses remain recorded. Ahmed permits candidate review with the misses visible. No performance waiver or wider media claim follows. Private receipts `ts-regular1/timing.json` and `ts-regular1/seek1/first-frame.json` cover the service and the independent decoder. The retained historical matrix is separate.

## Cuts with sound and a timecode decision [Q, R]

The Windows desktop saved a cut of the retained H.264 and stereo FLAC test file with two chapters. The selected boundaries were 0.600001–1.999999 seconds. The actual job used CPU H.265, slow, CRF 25, Keep source and Precision FLAC. Independent decoding compared all 41 frame times to the source, every one of the 67,199 stereo samples to the exact source slice, and both original chapter IDs and titles. The chapters are now 0–0.529999 and 0.859999–1.399998 seconds. Original and output hashes were stable. See the private `special1` command record and `linear.json`.

The first attempt to set the cut with Precision AAC showed a generic refusal and lost the timeline slider. Precision FLAC made the same cut eligible. In the refused state, the focused file now points to the applicable audio option when the settings otherwise match this chapter route. No range or audio change is automatic. The retained controlled 1080p30 HEVC export with linked editing timecode was left out because the historical source catalog no longer matches. Its unavailable state now explains which track would be lost. The typed refusals were checked in actual development windows (`special3` through `special5`). A named choice must be backed by a fresh current policy and, for the packaged app, separate packaged proof. An earlier receipt is insufficient.

## Large folder decisions before improving journal throughput

With H.265 NVIDIA Archive p7 CQ 29 and subfolders selected, all 461 distinct sources were checked in all three runs. This includes 244 confirmed earlier outputs and 53 identified by filename. The controlled Windows app used an isolated profile and folder picker responses. Personal sources were read only. Zero Starts, encodes or output files. In the hot profile, unchecking one file and returning to Standard p5 CQ 25 kept 460 checked and launched no additional probes.

| Seed records | Seconds to the selection | Actual FFprobe launches | New inputs |
| ---: | ---: | ---: | ---: |
| 0 | 255.709 | 1,814 | 461 |
| 408 | 52.220 | 212 | 53 |
| 461 | 29.680 | 0 | 0 |

The first cold test script counted 468 MKVs including seven in reserved staging folders. Its first readback also expected three sample windows for the 15 short files at or below ten seconds. Both assertions failed and are retained. The corrected independent comparison used the existing source paths, per-file sample policy and previous cache records. All 461 cache records matched byte for byte, all 461 identities and decisions reconciled and no staging file was imported. In a fresh profile, checking diagnostic storage took 112,065 event metadata calls even with every video cached. Journal times overlap between workers and cannot be added to elapsed time. Private evidence `obs-cold1`, `obs-408-1` and `obs-hot1` includes the original timings and independent comparisons. The 416 focused UI, service, timecode, chapter and command cases passed.

## Large folder writes [R]

Windows can now overlap informational writes for successful inspections with subsequent work in large Encode batches. Two media workers remain. At most 16 inspection records are pending, including those already in the journal. Up to eight adjacent successes for one batch and plan share a retention check. Each file still has its own sequence, exclusive durable record and readback. A warning, session close or read separates groups. The journal still counts foreign files and reserves terminal capacity. Gaps after an interruption mark history incomplete. The service drains writes before Ready or Cancel settles.

| Controlled desktop with 461 files | Before | First trial | Grouping active |
| --- | ---: | ---: | ---: |
| 408 reused, 53 freshly inspected | 52.220 s | 45.601 s | 36.260 s |
| 461 reused | 29.680 s | 27.394 s | 16.035 s |

All four new runs kept 461 unique ready and selected files, every previous cache record byte for byte and zero Starts. The 408-hit profile made 212 probe calls, the hot profile made zero including after the Archive switch changed. The first trial excluded ordinary records with bounded optional fields and still performed 112,065 event metadata checks. Keeping those bounds and flags intact while admitting by explicit ready status reduced the hot count to 22,766. This single comparison varies with disk load. No change to sample coverage, source fingerprints, Start or publication.

Two early tests exposed parallel wakeups exceeding the pending limit. Both ordinary completion and cancellation now exercise the strict bound. The next focused run passed 195 of 196 checks. A test failed whichever write linked fourth, which could be the final sequence and leave no interior gap. Targeting a specific middle record instead verified that recovery can detect a gap before the terminal record, and all 45 journal tests passed. Receipts `inspect-groups-a` through `inspect-groups-f`, `obs-408-2`, `obs-408-3`, `obs-hot2` and `obs-hot3` are retained locally.

## Source list and first paint

The previous [hosted checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53248719737) passed on both systems for d55b4a4. The desktop now waits for each file's first inspection result before building its editor on new large lists. Existing editors keep identity and arrive in directory order even when a later file finishes first. The list shows filenames, the active title includes a separate folder and the accessible name retains the relative path. Full-video time can show an estimate when the exact video timeline is missing. Only a verified video bound can set either slider.

In a read-only Windows desktop repeat with the same 461 warm entries, the longest recorded UI task fell from 465 ms to 75 ms. All 461 distinct sources were enabled in 14.554 s, with byte-matching cache records, no media probes, Starts or outputs. A deliberate exclusion survived a switch back to Standard. This is one observation, with the accessibility tree off. The subsequent filename wrapping, action icon and cut label were checked separately on a disposable four-source folder in six window sizes from 640 × 480 through 1536 × 849. Private receipts are obs-hot3, obs-hot4 and source-window1/2. The first layout stranded the extension at the opposite edge. The second keeps it with the wrapped name. No personal filenames, recordings or screenshots are in the source checkpoint.

## A batch alternative for edits that cannot run

Both [source checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53249557905) passed for f108bbf. A refused cut or resize now has more specific guidance, including the measured AV1 choices. On the regular Windows path an optional comparison checks the same edits against the H.265 control on the same processor. It works from main's inspection facts, checks the other ready files, drops its private selections and exposes only counts, affected IDs and the suggested video settings. It creates no job, file permission or promise about a destination. No suggestion is offered if another ready edit would be lost. A changed draft invalidates the dialog. Accepting explicitly stores that profile choice and rechecks the actual batch. A file may still be excluded for other reasons.

On a disposable two-file Windows folder, the normal desktop applied an AV1 Archive p7 CQ 30 edit from 0.500001 to 2.500001 s. CQ 31 kept the proposed cut and left that file out. Escape kept CQ 31 and restored focus. Choosing the offered H.265 NVIDIA p5 CQ 25 then made both rows ready with exactly the original interval. No outputs were requested. The first pass exposed generic guidance. The second showed the tested CQ options. See private compare1/2. The first mixed test run passed 329 of 330 checks. Its new fallback assertion ran without the translation layer, so the fixture returned its raw technical message. Enabling the normal language layer passed the same assertion. The affected suite then passed 218 checks, plus seven overlapping inventory, locale and privacy checks.

## Recognizing a scene without slowing down a batch

Private trial `eyes2` used the [desktop at aff2403](https://github.com/CipherVaults/FFmpeg-Encoder/commit/aff2403a66240c0b62fb40af8ac7a687dec9a8e2) with a separate low-priority reader, a temporary in-memory picture and competing CPU and disk work. Four warm-ups, three cancellation runs and 36 saves covered real 1080p60 and 2160p30 synthetic motion, CPU H.264 and RTX 5060 AV1. All workers closed. Each of the four source/profile groups had one set of compressed video and audio hashes. All 1,930 sampled keyboard events reached a render callback within 100 ms and the three stop indicators appeared within 4 ms. These are instrumented timings, separate from speech or physical keyboard checks.

| Median of three matched saves | 1080p CPU | 1080p NVIDIA | 4K CPU | 4K NVIDIA |
| --- | ---: | ---: | ---: | ---: |
| No picture, frames/s | 179.955 | 136.648 | 40.091 | 35.495 |
| Focused thumbnail, frames/s | 180.316 | 137.221 | 40.650 | 35.361 |
| Current scene, frames/s | 171.062 | 136.700 | 39.688 | 35.448 |
| Current scene updates shown / dropped | 6 / 2 | 9 / 0 | 4 / 13 | 13 / 0 |

Omit both pictures. Live cost 4.94% on HD CPU against 2% and lost the current position on UHD CPU. The still used 236–478 ms after focus without adding an inspection probe. Median time to Ready varied −4.9% to +16.5% even before that reader started. The 2% intake goal remains uncertain and correct orientation and rapid file changes are unproved. No image, decoder or placeholder ships. The earlier incomplete-color control and pre-launch driver error remain recorded.

## Resolve control before qualification

A private proposed-policy trial at the same source used an eight-second HVC1/AAC test file with linked timecode. It required explicit per-file permission, revoked the first choice and refused stale requests. With new permission it saved with a warning. Independent MP4 parsing confirmed the track link and limited BT.709 color. All 240 frames and 376 AAC packets matched timing within one Matroska tick (worst 0.334 ms rounded up). All 384,000 samples per channel decoded identically. Mean absolute decoded video error was 0.333 code values. This generated control in `resolve-dry1` does not activate the installed policy or qualify other camera or editor formats.

## Separate storage from the Remux planner

The current app import scan found a 34-file cycle. The composition root now binds one planner to a private permit registry. The filesystem, carrier and long-recording modules can validate reservations or read storage limits without importing the planner. The two resulting groups have 13 members each. The separate two-file HDR cycle remains untouched. This is a dependency change, with no speed claim or policy renewal.

The production store rejects permits from a second planner even for the identical forecast. A genuine Remux reservation is valid for its own work but cannot authorize an Encode subtitle, AAC or chapter carrier. The admission, free-space, counter, lease and save logic stayed in the filesystem module. All 250 affected checks passed, including the mutation controls, cancellations, long OBS preparation and disk failures. Seven source inventory, locale and privacy checks passed separately. Local records are `modules-start`, `modules-storage`, `capacity1` and `capacity-inventory`.

## Match the visible job to the file actually running

The [previous checkpoint passed both hosted platforms](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53253195032). Two transition checks then reproduced the monitor showing file 1 saving while the live announcement correctly identified file 2. A separate three-save Windows AV1 run found a 1.6 s clip at 25.33% with zero pictures. The first encoded frame took it back to 2.08% with an estimated 47 seconds remaining.

The desktop batch model now resolves the running file by ID and queue position, ignores another file's late progress, waits for video before using the audio clock and waits through the first frame and first media second before estimating the time left. This applies to Encode. Remux keeps its own clock. Job cards and the monitor share the same readings. The result and History views use a single full-file comparison. They exclude trims, unknown scope, unsafe sums and unconfirmed sizes.

The real desktop trace replayed without a window. The first 38 events contained three premature estimates. In the corrected trace of 39 updates, all three premature estimates stayed hidden, eight later estimates stayed available and all three saves showed validation separately. Both batches reported 23.1 MB to 21.6 MB, 1.5 MB saved, three successes and one blocked two-video-track input. The editor never covered the live monitor. Local evidence includes the failing `monitor-stale-control` and `startup-eta-control`, then `monitor-desktop1`, `monitor-desktop2` and 238 passing affected tests in `monitor-all`.

## Give Settings and About a Windows layout and a safe return

The [monitor checkpoint passed both hosted platforms](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53253841600). The Windows build now identifies itself as 0.7.0-beta.3. It remains a private test candidate. The version change grants no preservation policy or package acceptance.

Settings groups appearance, language, batch defaults, files and folders, and privacy. Back returns to the working tab. A pending change stays visible across sections, including a visit to About. Discard restores the stored values. Forget explains that it resets both sets of folders and selections. It defaults to Cancel and clears both views only after the coordinator confirms. About displays the observed engines, versions, credits, notices and local data folder. A packaged build also attempts to show its own archive hash on demand. A folder label is descriptive only.

The isolated Windows walk saved 1080p and MP4, changed languages and themes, restarted with Classic and Arabic and checked both saved values. The first screenshots exposed low contrast in the Classic title and a reordered version in Arabic. The corrected walk covered 58 states with no horizontal overflow in the measured controls. The narrow layout scrolls vertically where needed. The text check sampled 1,555 instances with opaque backgrounds, excluding disabled controls and complex backgrounds. It is separate from Narrator and physical input tests.

Local checks include 377 affected cases, then 212 overlapping renderer and locale cases after visual corrections, and seven separate source inventory checks. The initial test parser required an explicit SVG closing tag. Local evidence includes `settings-focus1`, `settings-focus2`, `settings-dev3`, `settings-final-render`, `settings-final` and `options1` through `options3`.

## Settle each file before continuing the queue

The [Settings revision passed the shared checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53255844399). Two new two-file tests on that revision found unsafe continuation. A late collision bypassed a failed disk-guard close. A destination that disappeared after publication also allowed the next file to run. Both conditions now stop the queue. A normal collision with a confirmed close still leaves the next file usable. The service has one queue and private steps for each file, from admission to final identity and recovery. Only the service may write. The retained evidence and source checks still precede publication.

In the Windows app a controlled replacement after a real encode produced zero successes, a clear unconfirmed save, retained checked bytes and recovery with no output button for the stranger. Local controls are `collision-drain-control`, `uncertain-drain-control` and `owner-uncertain1`. The source comparison is `job-equivalence1`.

The mixed Windows test run `file-owner1` stays failed. The same 30 Linux guards also rejected Windows at the prior source. The Ubuntu job now checks ordinary service composition in addition to the existing Linux Remux and unified service tests. Two timing cases missed their deadlines during concurrent disk work and one injected observation required stopping its isolated test process. Both affected suites passed all 27 cases on temporary SSD storage with unchanged deadlines. The held observation now releases on test timeout. A stale assertion now follows the Windows composition from main into its own module. The storage and composition checks passed 32 cases, including overlap. The four selected hosted regressions and seven inventory checks passed locally. See `job-owner-run-control`, `owner-deadlines-ssd1`, `file-owner-fix2`, `job-owner-hosted-new` and `job-owner-final`.

## Share bounded packet readers without sharing approval

[Both platforms passed the queue changes](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53257800833). The native AAC check and transport stream verifier now import their readers directly. The collector still owns the private receipts. The validation decisions, packet byte and timing limits, and conditions for saving are unchanged. Five extracted groups compare exactly after line-ending normalization. The Remux dependency group fell from 13 modules to 12.

The first affected run passed 874 of 877 checks. Three tests looked for guard expressions in the old file. They now require one mutation site across the collector and reader and inject a modified reader only into the collector being tested. All 64 packet checks passed, including the three original failures. Seven separate inventory tests passed. These are source checks. The new collector still needs the final Windows media checks. Local records are `reader-split-check`, `reader-affected1`, `reader-packet2` and `readers-final`.

## Recognize a batch before opening it

[Windows and Ubuntu passed the reader checkpoint](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53258315429). Saved activity now lists the first selected filename, the number of additional selections, saved and excluded files, review count, elapsed time and full-file size comparison. The newest 50 batches use the existing in-memory journal. No media probes, stored paths or new access grants are needed. The detail view still rereads the chosen result. Missing or contradictory chunks remove the comparison and explain when details are unavailable. Cuts, unknown outcomes, failed saves and unsafe sums cannot inflate savings.

An isolated Windows restart compared three batches. The Encode batch showed 23.1 MB to 21.6 MB, three saves and one blocked file. Remux reported a size increase and the 64 ms audio change. The unconfirmed save kept its recovery instructions and offered no Open action. Keyboard focus returned to the batch after viewing it. The repeat covered 18 states across eight languages, three themes and compact widths, with no horizontal clipping in the sampled controls. Decimal commas now apply to measurements in Spanish, French, German and Brazilian Portuguese. Engine arguments, filenames and timecodes remain unchanged.

The initial list controls failed as expected. The first affected run then passed 262 checks. Fourteen of 413 in a wider run still expected decimal points for comma locales. The updated exact language checks and their related workbench and history tests passed 218 cases. Seven inventory checks passed separately. Local receipts include `history-list-control`, `results-panel1`, `history-final2`, `history-locales3`, `history-pins`, `recover-view1` and both `history-layout` walks.

## Resolve export and saved warnings

[The preceding Activity checks passed on both hosted systems](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53259262518). Windows now checks for a matching preservation policy before it asks someone to remove a timecode track. An unsupported AV1 input previously offered an impossible choice. A missing match leaves the file out. The historical AV1 and HDR policies remain suspended.

The reviewed local path covers only an SDR HEVC Main 8-bit HVC1 1080p30 export with the required container color declaration, linked timecode and stereo AAC at 48 kHz. It requires Full, Keep source, H.264 CPU slower at CRF 24 and copied audio to Matroska. An explicit per-file decision omits the timed track and its editing link. The original stays intact. The existing format, metadata, duration, identity and verification limits remain in force.

The controlled study refused admission before approval, invalidated the previous decision and Start on revocation, and verified that a fresh decision yielded the displayed arguments. The Windows app also exercised both directions, saved the output, closed and reopened its isolated profile. Independent media checks verified the link and color declaration, 240 decoded pictures, all 376 AAC packets and 384,000 identical decoded samples per channel. The largest timestamp difference was one third of a millisecond. The earlier saved record lost the precise timecode warning. Results and saved activity now report both the omitted track and BT.709 labels. A startup hardware check no longer claims an Encode is running.

Local proof `resolve-maintenance.json` (SHA-256 `90d70678393b16150c023e0a55d7ea5d6602acb1f7aa265a606ae552b594f20f`) covers the reviewed transition from 54 producers to 110, including both desktop files. The follow-up `resolve-ui-maintenance.json` (SHA-256 `3b63bdf975281b007e8aae1ee212af297b48ed626cba78db482037bbef7d0bc4`) binds the three interface edits after the live restart. The final decision walk checked approve, undo and reapprove with no Start. Exact-byte checks correctly suspended the earlier row after those edits. Separate packaged verification is still required.

The first mixed run passed 240 of 242 tests. Two historical AV1 fixtures expected live activation on newer source. They now use isolated fixture manifests and independently verify suspension of the actual application. The first interface check exposed a DOM fixture incompatibility. The corrected interface, history and language run passed 220 tests. The policy and service run passed 79. The first inventory check still expected an older desktop allowlist. All seven passed after checking both previous and new identities. The Windows package reader is outside the inert Linux file list.

## Windows packaged Resolve binding

[The shared source checks passed at bf64436](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53261122753). A clean private staging build verified all 163 ASAR members, the actual packager transformation of the manifest, the regular 9.1 pair, Electron 44.7.0 and the independent projection reader. A read inside the real app confirmed zero prior packaged rows. The reader accepted the exact proposed member set and refused a missing record, a changed reader and the raw manifest in place of the packaged one.

The controlled prospective service used the exact extracted modules and packaged engine with a test-supplied policy. It denied a revoked decision, matched the shown command and preserved all 240 video frames by timing, all 376 AAC packets and decoded audio. The original and both warnings survived. Local report `resolve-packaged-proof.json` SHA-256 `a37b473c463746f033a4987e7fa726ee3fafd5893db009c7f63ba15bc95b2372` binds these checks. The only app edit here is the independently measured package record. The production reader still verifies the exact source set, sanitized manifest, reader and runtime before offering the narrow file choice. The 25 affected checks and seven inventory checks passed. The rebuilt package still needs a normal end-to-end save and restart.

## Frozen Windows suite and independent checks

At [03552f6](https://github.com/CipherVaults/FFmpeg-Encoder/commit/03552f6e4b2894af0bbf0996311ccc2cab85c7f1) the [shared Windows and Ubuntu checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53261569841) passed. The broader frozen Windows run of 237 files reported **4,739 passed, 87 failed, one cancelled by timeout and 30 skipped**. Keep that raw result. Three additional Linux service files ran on Ubuntu. A historical characterization needs a private tag absent from this clone.

| Finding on the frozen run | Follow-up |
| --- | --- |
| 38 native job failures including nested test groups | The synthetic Alpha 1 reference was 882 bytes. The corresponding Beta 3 reference was 881. Unchanged raw frames and timeline, different metadata and template. Make the separate reference with the same release as the job and explicitly require rejection for the older one. No physical adapter claim. |
| 17 long Remux checks, six parser mutations, one vendor mutation | Verify the seven source additions between the 141 and 148 module inventories. Keep a closed module list and hash file contents. Remove guards in memory in their actual locations. All 187 checks across these four affected files including the native jobs passed. |
| Four protected source files | The four historical SHA-256s match Beta 2. Check every byte of the reviewed changes and reverse only the eight identified changes in memory to recheck the original four digests. The independent ordinary command golden remains unchanged. |
| One storage timeout | The storage overrun at an uncertain save passed in isolation and again with the affected file. Eleven checks across storage and the protected baseline passed. No timeout or storage limit changed. |
| 17 Linux failures on Windows | One assertion sliced from a retired Windows comment. The four Linux routes match 49db339 byte for byte. Check those routes directly with a separate existing Windows construction check. Both targeted tests passed. Exercise POSIX paths and custody on Ubuntu. Linux package construction still needs its own Linux environment and locked ASAR tooling. |
| Three suspended HDR assertions and one historical review fixture | HDR producer gates remain closed. The blind benchmark server requires private retained assets absent from this integration checkout. Keep both outside candidate claims and preserve all earlier evidence. |
| 30 skips | 26 Linux launcher, source descriptor and output custody checks, one historical 9.0.2 subtitle check and three optional retained MP3 or dual-AAC fixture checks. |

These corrections affect checks, CI and the dedicated long recording test harness only. The package stays bound to its exact build commit. No release or owner approval follows.

## Retry startup and keep the current file in view

[Windows and Ubuntu passed the expanded shared checks at ce26ad8](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53263984042). On the first private ZIP, cancelling hardware discovery could leave the encoder stuck at startup. A focused Windows retry now goes from Cancel to Check again to Add folder, with the keyboard in the right place. It clears a matching startup interruption only. Failed attempts remain in the journal. No batch is started.

The short layout keeps the list beside the cut bar, opens exact values for an edit and protects a pending cut. Long names keep the generated suffix and extension visible. The switch has a forced-colors outline. Two Windows screen checks covered 33 states each at 125% and 150%, including the three themes and eight languages. The 150% retest addressed the earlier 79 pixel overflow. The 125% run includes the final suffix adjustment. Check scaled interaction again on the finished ZIP.

When both video duration fields are missing, an approximate container duration cannot justify a normal trim. The app explains this on affected files. Exact on-demand chapter and subtitle paths remain separate. No guessed end time or changed media rule is involved.

The first ZIP took 55.165 s in a controlled 408-hit folder run and 24.105 s in the all-hit run. A separate display-suppression experiment took 35.702 s. Hiding the list did not solve the problem. The journal now allows ready rows to share a storage check across worker callbacks. There is a 120 ms upper collection window, eight records per group and a limit of 16 outstanding reports. Warnings, plan changes and intervening journal operations retain their own order. Flush and close wake the group. Each file still gets its own receipt. With this change the Windows development app took 17.712 s with all 461 records unchanged, all 461 selected, zero probes and zero Starts. These are single observations on different builds. Measure the finished package separately.

The affected tests passed 428 checks, then 215 overlapping interface and locale checks after the layout refinements. The initial interface fixtures with duplicate test IDs or a missing fake dialog method are retained. The corrected tests exercise the actual close control. Twenty policy checks and seven inventory checks passed.

A fresh prospective Resolve check compared all 110 producers. Eight changed. It independently verified the output, warnings and decision revocation with 74 closed tool calls. The regular Windows interface then did the same through restart. The loose review `resolve-retry-maintenance.json` has SHA-256 `d2f9eea1b71cff8b86c144387cb74d86d91072fa3ba351c89591c342c05bc519`. This staging source explicitly withdraws the first package approval until the replacement archive earns its own.

## Recheck the replacement package

[Both hosted systems passed at 61aa25a](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53267962292). The application archive contained 163 exact members. Its unapproved Windows reader returned zero Resolve rows. In that same executable it accepted the proposed projection and refused missing authorization, the raw source manifest and a changed reader identity. The test-only service with the exact extracted files and the packaged runtime verified approval, revocation and a fresh choice. All 74 tool calls closed. Independent decoding again verified the 240 frames and identical 384,000 audio samples per channel. The saved record retained both notices.

`resolve-packaged-retry-proof.json` has SHA-256 `50428656367528650c556c83fe678d70984fa93e9b95d722fdfa2594b4ecdaef`. Only the production catalog decision changes inside the archive. Its projection binds the same 110 reviewed inputs, transformed package manifest, reader, engine pair and Electron 44.7.0. The production projection test is identical to the first approved test apart from this evidence digest. All 12 affected policy checks and seven inventory checks passed. The final rebuild still needs a real application save and verification of the installer and ZIP.

## Earlier Windows package [S]

**Comparison only.** The selection change below supersedes this build. The tests and checksums in this section identify that earlier package.

[07d1746](https://github.com/CipherVaults/FFmpeg-Encoder/commit/07d1746741cf480d9cf81890519a7182090dee00) is the clean source of the private Windows payload. [Windows and Ubuntu](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53268232633) passed the shared checks. The private build report has SHA-256 `b2c38639648e7b210829001d61de7ae13e0ac1782c93c01433d8c8cd6da8ca6e`. All 101 extracted program files and all 163 application archive entries were checked. The application source archive contains 1,614 Git objects checked individually, including 162 matching verbatim members. The packaged application manifest has a separately verified transformation. Engine sources, build inputs, the installer tool and notices accompany the private delivery.

| Windows x64 artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| Private Setup | 140,721,418 | `7cdc5d41be70064ec51c0f657c8b7914cd1c2ae588e19bbcb8d562416ec64904` |
| Private ZIP | 191,771,917 | `1e2c558fd22e8faf4c7d615d2d4228289cff2df458e907d4dbe767bf8c0837b2` |

In a fresh Windows Sandbox with networking off, a restricted search path and an ordinary token, 23 checks covered portable launch at a Unicode path, installed startup through the registered shortcut, engine discovery, refusal to install over Beta 2 or a duplicate, profile retention, rollback and reinstall. Unknown files survived removal. A transient host read conflict affected the observer. The original run completed and its private `sandbox4/reports/lifecycle.json` has SHA-256 `f44c824656de9d55ce7fbaa5422e82e5f88668aeabdc6c8dd5a0ce74312a80bc`. The user's Beta 2 installation stayed in place.

## Recheck TS after extracting the shared packet reader [Q]

The regular Windows service used the application files verified against the frozen archive and the exact packaged engines. Nine outputs in three rotated rounds were measured with the same timing definition as the earlier run. Independent linear decoding matched all 5,400 frame and timestamp pairs across the three selected copies. Each of the 24 fixed seeks returned the same first picture and presentation timestamp. See the private `ts-zip2/timing.json` and `ts-zip2/exact/first-frame.json`.

| Input bytes | Median seconds | Target seconds | Difference |
| ---: | ---: | ---: | ---: |
| 14,331,992 | 2.948 | 3.086 | 0.138 under |
| 106,187,288 | 4.189 | 3.637 | 0.552 over |
| 287,544,872 | 6.917 | 4.725 | 2.192 over |

On the largest sample the median time after copying alone was 4.632 s. The 3 s + 6 s per decimal GB target still applies. Ahmed allows candidate review with the two misses visible. Final performance acceptance remains open.

## Initial Encode selection [R]

On January 2 Ahmed chose to leave previous outputs unchecked, including likely filename matches. Earlier all-selected measurements describe the earlier build. Eligible originals still start checked even when their names appear in history. A genuine output and a likely match remain available. **Select all eligible** includes both in the current batch. **Settings → Files and folders** can include them in new batches. The switch starts off. Changing it preserves current choices and never starts a job. Remux keeps its independent selection.

The preference uses a separate versioned file. Beta 2 can still read the original preferences. Safe readback, malformed records, failed writes, new and retained batches, manual changes, filtering, additions, destination changes, collisions, scoped permission lists and idle Encode saves during Remux have tests. The two focused suites passed 418 workflow checks and 99 policy and inventory checks. Earlier red tests are retained. The first draft disabled the switch during independent Remux activity. The revised test also reads the correct workspace.

Three real Windows launches on a disposable four-file set showed 1, 3 and 1 initially selected as the switch changed off, on and off. One file with two video tracks stayed blocked. The eight translated checkboxes, notes and save confirmations were exercised with Space. The initial layout needed scrolling in every language at 1280 × 800. After placing the paths side by side, all 16 before and after views fit. The small 781 × 551 page scrolls vertically. The Arabic check verifies reading order and path alignment.

The old Resolve policy initially admitted zero rows. Review compared all 110 pinned sources. Ten changed in the preference, selection and display path. The isolated study enforced refusal, revocation and a fresh per-file timecode decision. All 74 tools closed and the actual arguments matched the shown template. Only folder alignment styling changed between the study and the final UI check. The normal application then saved the controlled export and retained both warnings after restart. Independent checks on both outputs verified 240 timed pictures, 376 copied AAC packets and identical decoded audio across 384,000 samples per channel. The maximum timing difference was one third of a millisecond. Local source review `resolve-selection-maintenance.json` has SHA-256 `961058aeab7cb41cd646c6633a37d8bcfad59387a69f43d11d7b4d6b4f846d50`. The previous archive approval is retired. The same file class, required decision, runtime and media checks apply.

## Windows archive after the selection change [S]

[Both hosted systems passed at 3509d0f](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53274336818). The staging ZIP contained 101 program files with 163 verified entries inside the application archive. The packaged reader returned no live Resolve permission before review. The real executable accepted the exact proposed set and rejected a missing approval, a changed reader and an untransformed manifest. The reader has a separate hash outside the 110 sources. The first independent audit script looked for it inside that list and stopped. The correction checks the reader against the studied bytes, actual archive, source and committed object.

On the extracted code with the packaged 9.1 engines, the test-only decision verified refusal, revocation, a fresh decision, exact arguments, controlled save and both warnings. All 74 calls closed. A separate reader verified all 240 video timestamps, 376 AAC packets and 384,000 identical samples per channel. The local proof `resolve-packaged-selection-proof.json` has SHA-256 `750650d747b09f32ec77ce4eb2de0f736d5d0c73e6c389a550582339fa67f44b`. Only the reviewed approval in the catalog changes inside the application archive. The same production test as the previous verified package uses the new evidence digest. All 72 affected archive, installer, catalog and inventory checks passed. The private deliverables require a fresh build and checks on those files.

## Earlier private Windows build [S]

[ab22c70](https://github.com/CipherVaults/FFmpeg-Encoder/commit/ab22c70b9eae5bc88caffb9c9b36b8cb989cf50a) was the clean source for the private comparison build. The installer check below led to another layout correction. Both [Windows and Ubuntu source jobs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53274661810) passed. These unsigned packages are for private review. Beta 2 remains the public download.

| File or record | SHA-256 |
| --- | --- |
| Setup · 140,742,497 bytes | `0ea49293c66ddd60ef38fc2707dae344371959e6426495b0431554f57daf4392` |
| Portable ZIP · 191,775,019 bytes | `74914e64a72fafca4b82c5623be298f42c12454b329cb52205dd5684576ccfa3` |
| Application archive in both packages | `8c47d2d469f2fb775a353511268226ddcc0e886c30a8d9d23ae6f5ae2d3587c7` |
| Portable build report | `231f0da73808bea3dc64a6422fa9f6dd965cfdbadbe1cc239212184ebc057a9d` |
| Application source ZIP | `0ce78ce653b16222c4f141320d86ebe6ac94261bce2098fe342a4559115cd465` |
| Corresponding Windows FFmpeg 9.1 source and build inputs | `7d267bcbdfad4f23e765bd005c7b25e783c54c9064e5764cf5288c5830e85e4d` |

The comparison build check covered 101 program files and 163 application archive entries. The application source ZIP contains 1,614 files checked against Git objects. All 162 verbatim application entries matched the source. The packaged manifest has its own transformation check. That private folder also includes the installer tool, 27 notice and license files including the binary manifest, and the original Beta 2 installer and portable ZIP.

## Returning to a large folder [R]

All 461 eligible files reached Ready in the extracted ZIP. Seven additional MKVs in reserved work areas remained excluded. The 164 originals started checked. The remaining 244 confirmed outputs and 53 possible filename matches stayed visible and unchecked. Select all eligible included all 461. A manual exclusion survived switching from Archive p7 CQ 29 to Standard p5 CQ 25. Clear brought the count to zero. Select all restored all 461. No personal media job was started. The source folder was read only.

| Desktop check | First selection | Time | Media probes |
| --- | ---: | ---: | --- |
| Native Windows folder dialogs, 408 entries cached | 164 | 87.623 s | No counter in this run |
| Instrumented package after saving the opt-in and restarting, 408 cached | 461 | 55.599 s | 212 calls for 53 files |
| Instrumented package with all 461 cached, default preference | 164 | 23.916 s | 0 |

The native timing is from inspection start to finish. The first result was recorded after 0.968 s. The preset change took 1.482 s. The journal showed exactly one preparation, 461 individual decisions and one settings recalculation. The previous package took 50.608 s in the native dialog check. We could not attribute the difference to a single cause. Keep both results. Controlled desktop timings from the output click to Ready were 59.822 s and 24.045 s on the preceding package under the corresponding cache conditions.

Both instrumented runs checked every visible checkbox against its classified source. Each new file got one metadata call and three frame samples. No extra probes followed filtering, selection or a preset change. All 461 cache records matched the reference byte for byte in each run. The earlier empty-cache result of 305.581 s with 1,814 calls is comparison evidence for 07d1746. No new cold run was needed for the preference change. Local evidence includes `obs-visible-zip3`, `obs-zip3-on` and `obs-zip3-warm`.

On a disposable mixed folder three launches started with 1, 3 and 1 files checked as the preference changed. Select all kept the two-video-track file blocked. The separate additions and destination test kept the manual exclusion. Language checks covered 17 states for the new setting and 58 for Settings and About. Only the vertical workspace scrolled in About, diagnostics and compact views. See `zip3-choice`, `zip3-intake`, `zip3-languages` and `zip3-settings`.

## Packaged CPU checks [Q]

In `zip3-resolve`, a real timecode-linked source remained blocked until an explicit per-file decision. Revocation blocked it again. A fresh decision saved H.264 and both the timecode and color warnings survived restart. A separate read checked 240 frames and 376 AAC packet times to within a third of a millisecond. All 384,000 audio samples per channel matched. In `zip3-chapters`, a 0.600001–1.999999 s cut retained both distinct chapter IDs above the safe JavaScript integer range and 67,199 stereo sample frames with precise FLAC. Trimmed media stayed out of the full-file savings total.

## Reading results in a short window [R]

The offline Windows check on the earlier build uncovered a layout error. A 1,216 × 603 work area forced a two-line table even with enough room for one line. Each column heading could stick separately and cover another heading. One H.265 result needed an extra scroll to read the numbers. The file did save, Explorer selected it and New batch restored the folders and settings.

The results now use the available width. The headings stay together when scrolling, and a single row has no inner height limit. A completely successful batch states its count once. A mixed batch keeps each outcome visible. The file-size column says “Difference” in each language, separate from the verb on the folder button. The menu stays on one line and right-to-left values line up with their headings.

One CPU result and a mixed NVIDIA AV1 batch each covered 31 combinations of size, theme and language. The 22 scrolled tables kept the same six headings in place. The smallest multi-file windows scroll the workspace. The single-file check used the final wording. The mixed check preceded that wording. The private package must check the combined result. The focused interface tests passed 226 of 226.

## Scope of the presentation correction [Q]

The pre-existing Resolve check refused the three edited interface files. We compared all 110 protected inputs with the preceding build. Only the stylesheet, one table heading and one row of translations changed. No service, runtime, track choice, output rule or tolerance changed. Private review `d9ae8d75536bf5f166e2160c17add4a745ab9c5c6f57f1ed5533c41609777311` covers the revised source only.

A separate trial and then the ordinary development app each verified the linked timecode decision, withdrawal and fresh consent. Each saved result retained its warning. Independent checks covered 240 frames, 376 AAC packets and 384,000 identical decoded samples per channel in each case. The first independent command stopped on a duplicate test lock before decoding. The corrected check used the same output. No media job was repeated for that issue.

The source and packaging checks recorded 104 passes and two Linux-only builders that refused Windows. The regular hosted Ubuntu check covers the current plan and refusal of missing inputs. The synthetic Linux archive builder still needs the Linux dependency environment. The inert inventory remains disabled for distribution. Package acceptance for the revised Resolve path stays closed until separate archive and media checks.

## Private Windows package review [Q]

[2518e90](https://github.com/CipherVaults/FFmpeg-Encoder/commit/2518e90704d6e51bc2d95f40738b34b362710f19) passed both [hosted jobs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53278305357), including the Ubuntu package plan and missing-input refusal case. The separate Linux synthetic archive fixture remains open.

The clean review package started with zero approved Resolve policies. Its reader accepted only the exact projection in the controlled test, rejecting a missing approval, an altered reader and the wrong manifest. All 163 application files matched. A separate study on the extracted modules verified the explicit choice again. The independent reader checked 240 frames and 376 AAC packet timestamps, all within a third of a millisecond, and all 384,000 decoded samples per channel matched.

The scoped package proof is `87b96a1a27691e4b50cb211e10620486c80573fec049a68680edee44a077414f`. The only application change from the reviewed archive is the approval record. All 98 affected source and packaging checks passed after that change. Final ZIP and Setup verification follows on a new build.

## Windows Beta 3 package · running the app [Q, R]

[9cf9b26](https://github.com/CipherVaults/FFmpeg-Encoder/commit/9cf9b2644e6f270eee1ff43c5bda6b7a3bae7653) is the application revision. Both [shared Windows and Ubuntu jobs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53278590929) passed. The candidate has the reviewed Resolve approval. All 163 application entries matched the expected bytes. A separate extraction of the private ZIP supplied the executable for these Windows checks.

| User action | Result in the candidate |
| --- | --- |
| Choose Archive Quality and start an Encode | On the RTX 5060, AV1 p7 CQ 32, H.265 p7 CQ 29 and H.264 p7 CQ 28 each saved three files. Actual arguments, the displayed recipe and the saved record agreed. Three sizes included 640 × 360, 1920 × 1080 and 3840 × 2160. Each group retained 564 frames, 557 AAC packets and 566,400 decoded audio samples per channel. All audio payloads and samples matched. Timing differences were at most a third of a millisecond. |
| Reuse the AV1 outputs | All three confirmed earlier outputs started unchecked. One selection included all three for H.265. An earlier assertion expected the wording for a mixed set of earlier outputs and stopped before Start. The corrected check verified the actual categories and the count. The two-video input stayed out of the mixed batches. |
| Follow a job and return | The running view replaced the picker. The filename, settings, elapsed time, speed, FPS, encoded duration, size, estimate and time remaining appeared. Results counted only saved outputs for savings. New batch retained encoder choices. Results worked in 31 language, theme and window combinations, including 22 with vertical travel to the last row. |
| Allow a timecode change | The packaged Resolve case was withheld until a file-specific decision. Removing and restoring it required a fresh decision. The saved result retained both warnings through restart. Independent checks covered 240 frames, 376 AAC packets and 384,000 audio samples per channel. |
| Copy short MKVs to MP4 | Two H.264 files and one previously encoded AV1 file kept all 176 decoded pictures, their timestamps and all 305,057 decoded audio samples per channel. Audio payloads matched. The delayed file required explicit approval for 64 ms earlier playback. Undo withdrew that choice. The other two retained alignment within a third of a millisecond. The AV1 sequence header changed by one bit for chroma placement. Pictures matched and both readers reported left placement. The incompatible SubRip input remained unchecked. |
| Copy the 36-minute recording while editing Encode | The job saved in 1 min 49 s with a default-track warning. Every video and AAC packet matched (129,832 and 101,432 respectively). No video timestamp moved. Audio retained its starting offset and 1,024-sample steps. During Remux inspection a preference could save while an existing Encode draft explained why it had to wait. A 720p file override applied after copying began. On restart the saved Encode limit was still 1080p and the new selection preference persisted. |
| Change Windows display scale | At 125% and 150%, 33 captured steps per scale covered all eight languages, Arabic right-to-left, Terminal, Classic, Light, large text, keyboard and simulated contrast and reduced motion. At each scale, 27 measured layouts had no flagged control clipping. Short windows scroll the source list and keep actions separate. |

The retained local comparisons are `final4-gpu.json`, `zip4-balanced`, `zip4-h265`, `zip4-h265-confirmed`, `zip4-h264`, `zip4-resolve`, `zip4-copy`, `zip4-long`, `zip4-scale125` and `zip4-scale150`. The earlier full run and the selective follow-ups retain their own revisions. No broader GPU, language accuracy or release acceptance follows.

## Install, use and roll back offline [S]

The final pair ran in a new Windows Sandbox. Available RAM before launch was 15.90 GiB, with 10 GiB allocated to the guest. Networking, clipboard and virtual GPU were off. The bootstrap launched the checks with a non-administrator token. Windows folders were the only entries on PATH. Both formats passed the 101-file checks and used their own FFmpeg 9.1 and FFprobe 9.1 processes. The portable folder included spaces and Arabic text and left no installed copy.

The guest first started Beta 2 with disposable preferences. Setup refused to install over it. Uninstall kept its data. Beta 3 installed, refused a duplicate, ran from Start and kept both the old preferences and an earlier closed-session record. Removing Beta 3 and reinstalling Beta 2 preserved those records. Uninstall later left an unknown file alone and Setup refused the occupied folder. The live host installation was outside this test.

In reinstalled Beta 3, the Windows pickers led from one three-second clip to one checked source. The compact view showed 320 × 180 in and out, H.265 CPU slow, CRF 25 and copied audio. The result fit without scrolling and reported 152.96 KB to 93.96 KB, 59 KB saved (38.6%). The file row showed under a second while the batch clock displayed 00:00. Explorer selected the saved MKV. New batch retained settings and folders with no files selected. All 90 frames decoded, relative timestamp error peaked at one third of a millisecond and all 142 AAC packets and 144,000 decoded samples per channel matched.

The final clean guest recorded 25 checks in `sandbox6`. Report SHA-256 `f13a7833caba914064f66075bf38502c5804203bd0df61c5afef9d31e7eaef3a`. The saved output and independent reader result are retained. The guest closed. The previous guest's missing portable probe observation remains a missed observation on the earlier build.

## Voice, settings and the final folder check [R]

The packaged Language page lists eight options. English and Arabic Narrator checks used a separate profile. Space selected the previous-output checkbox in English and cleared it in Arabic. The saved state, visual checkmark and keyboard focus agreed. Narrator read the Arabic label and explanation. Some roles and states were in English and pronunciation of mixed Latin text varied. A keyboard user could turn on the NVIDIA AV1 recipe at p7 CQ 30, open its help and use Escape to return to the same help icon. Two files remained selected. No media operation started. Narrator was turned off again. This is a sample of spoken output, separate from the eight visual layouts.

The exact final ZIP also inspected the entire large test folder with all 461 records present and accessibility support on. It displayed all 461 eligible files and initially checked 164 originals. It left 244 confirmed outputs and 53 possible matches unchecked. One action selected all 461. A manual exclusion survived a switch back to Standard, Clear reached zero and selecting all again restored 461. Every cache record still matched byte for byte, with zero probes, Starts or outputs. Seven reserved files stayed out.

This run took **53.388 s**, compared with 23.916 s on the preceding fully cached ZIP. The differing wall times matter. The unchanged source identity check samples up to 256 KiB at each of three positions, even on a hit. In this run, 428 of 461 calls to identify the file took over 100 ms including queue time, versus 51 before. The journal also inspected 64,428 event entries versus 23,515. The waits overlap, so their totals cannot be added or attributed to one physical cause. The changed controls took 3.089 s to apply with no new probes. No file verification was weakened. Local records are `zip4-speech` and `obs-zip4-checked`.

## Private handoff [S]

**Windows x64 Beta 3 is ready for private review.** Use the pair built from [9cf9b26](https://github.com/CipherVaults/FFmpeg-Encoder/commit/9cf9b2644e6f270eee1ff43c5bda6b7a3bae7653). Beta 2 remains installed on the host and is still the [public Windows download](https://github.com/CipherVaults/FFmpeg-Encoder/releases/tag/v0.7.0-beta.2). The later documentation checkpoint adds no application code. The tested packages are unsigned. There is no Beta 3 release, tag or final 0.7 acceptance.

| Supplied file or retained record | SHA-256 |
| --- | --- |
| Setup · 140,802,808 bytes | `fd5790caba21ec777a5c69c17c79433ba61f97aaa01391380daefd57b35d9060` |
| Portable ZIP · 191,775,203 bytes | `c34b954fcbbebc37edd93649afa847fbffa605f87915e913537ed454e1b805f9` |
| Application archive in both formats | `ee80932f513544fb6fd05e4b7a0207f0064fd5978c56bb61dbb55b99f845cb28` |
| Portable build report | `dee7797aaeb06feadfabe2e7760d89cbac05b568ab6c2ae23f4e9ee44b146ebd` |
| Application source ZIP | `cd22e88c36d69ae1827b03fc90b676b38638fa70b8f0c137578e548bacd02687` |
| FFmpeg 9.1 corresponding source and build inputs | `7d267bcbdfad4f23e765bd005c7b25e783c54c9064e5764cf5288c5830e85e4d` |
| Private handoff checksum list | `bef22d47520da1f639fbc01ba0100741e80d693afdd856e4d91f835a1fc95862` |

The private bundle includes the two packages, a ready-to-run portable folder, both original Beta 2 rollback packages, source, NSIS 3.13, 27 notice and manifest files, a one-page reference and a guide. The application source ZIP matches 1,614 Git objects. The application archive has 162 matching verbatim files plus the transformed package manifest. In the first handoff check the verifier counted directory entries as files. The corrected check requires the four exact empty directory entries and 101 files. Every program file matched the installer list, ZIP and portable folder. A second read of all 180 supplied files reproduced the private manifest. Both private verification receipts have SHA-256 `d6495e007d7f8f25eb339e7106dcc84072570db63297e04dad3429ac4f7e9685`.

The offline review compares 26 packaged Windows captures with ten FigCraft studies across 16 steps. The language picker offers English, Arabic, Spanish, French, German, Brazilian Portuguese, Simplified Chinese and Japanese. The guide, gallery and code map passed 61 offline layout checks and 29 local link checks. The map covers all 148 original application files and nine additions. The comparison records 52 revised originals and 96 unchanged. The retained temporary scratch files returned to project storage after verification.

To try the portable app, close the installed copy, keep the extracted folder together and start the executable from that folder. It uses separate local data. To switch the installed version, close it, back up its data and uninstall the present 0.7 build first. Keep unknown files if Setup refuses the folder. For rollback, close the portable app and reopen Beta 2, or preserve the installed data and uninstall Beta 3 before using the retained Beta 2 installer. Check the version, preferences and history after returning.

## Decision before final Windows 0.7

| Scope | Evidence to use | Remaining decision or check |
| --- | --- | --- |
| [Q] Media | Actual portable GPU saves, linked-timecode consent, short copies and 36-minute MP4. Retain the separately measured first-frame and timestamp checks on the unchanged TS route. | Two of three inspection and verification times exceeded 3 s plus 6 s per decimal GB. The largest took 6.917 s against 4.725 s. Address a measured bottleneck or obtain Ahmed’s explicit decision on the miss before making a speed promise. Keep the exact resize, track and trim limits. A completed job over 4 GiB or 12 hours needs its own evidence before claiming support. |
| [R] Desktop | One inspection, originals selected by default, one action for all eligible files, three themes, eight language layouts, keyboard, sample speech, running view and return to setup. | Ask Ahmed to review the integrated workflow and readability. Disclose variable large-folder times, mixed pronunciation, the sub-second batch clock and any unsupported combinations. Recheck a specific regression if found. |
| [S] Delivery | Final private pair, separate installed CPU save, offline ordinary account and rollback. The full suite belongs to `03552f6`. Its 118 non-passes retain their original outcomes. Later evidence covers 63 by focused checks, four by byte comparisons and 42 on Ubuntu. | Nine remain outside the verified scope. They concern three suspended HDR cases, one private blind benchmark, one Linux archive fixture and four old or optional input fixtures. Decide signing before final hashes. Verify the final version, package identity, affected jobs, stop and recovery, clean install and rollback against the release bytes. |

**Windows first, Linux follows.** Linux still needs the pinned native inputs, matching source and notices, loaded-library checks, a separate build and clean Ubuntu 24.04 x64 package test. Hosted source checks cover only their named tests. No Windows package result transfers to Linux.

**Later work.** Leave extra languages and themes, a deeper guide, recipe libraries, richer history analysis, additional device and format families, thumbnails and scene playback for 0.8 consideration. Keep HDR expansion deferred. Do not include 240p until the exact portrait aspect-ratio issue is resolved. Fix any data-loss, wrong-job or inaccessible core action before release. Owner acceptance and permission to publish are separate decisions.
