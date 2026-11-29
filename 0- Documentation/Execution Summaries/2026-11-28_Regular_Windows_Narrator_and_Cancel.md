# November 28, 2026 Cairo — Windows Narrator and active preservation cancellation

Windows 26H2 build 26300.9974 ran the ordinary Electron app with the verified Windows FFmpeg 9.1 pair. Each test used a fresh local profile and a sealed project-owned input. Microsoft Narrator’s Speech Recap showed the strings it spoke. The app’s separately saved live-region text, diagnostic events, output seals and exit records establish the processing sequence. The Narrator observations below describe the observed sessions and scopes.

## Remux preparation announcements

At `77b3ef4c9e48b5e996acdcdc7e85cf9e9c9885d2`, keyboard Prepare on the exact timed-subtitle Matroska input spoke its file name and the Ready instructions. Narrator also spoke the identical Remux support notice at least six times during that one preparation. The baseline report `1556662e-aae9-488d-afc4-39795a6c91bb` has SHA-256 `ebd21ce8b3b9db11f417e99033682672e2270c1a8d5c64f40ebd326635b6b471`.

Source `2893db1c0de7bc4f2ef7c4a10afdb950d783a1b2` updates both Remux `status` regions only when their text changes. A fresh exact-match Prepare spoke the inspection, named file and Ready instruction without repeating the unchanged support text in the observed transcript. The live roles, target linkage and Start gating are preserved. Both runs had zero Starts and empty output directories. Both Electron processes exited 0 and released their leases. The revised report `e70e7314-0079-467b-a0d5-82dcdba81cf5` is SHA-256 `c6267f8ecf31d59c5a6fc4c688884a4ede943030cc62a2c3dd077283758b604f`.

160 workbench and main lifecycle tests passed, receipt SHA-256 `c6c9d5ec7d83b5145da9a943f38c0371bf61c7066ca18c34b448764f4ae40cc6`. Three platform-neutral Linux source and inert-plan checks passed, receipt SHA-256 `a48ae522e07321dea7a0b97c103c15d08091b774276d95bbde7b9ec202ac9458`. Independent review verified the current 169 active and 199 inert source pins.

## Ordinary CPU precision resize and native Cancel

The existing 193,402,172-byte sealed 1440p source was read in place. The native file inspector prepared H.265 CPU slow/CRF 25, 720p, Precision FLAC, Matroska, and an exact range from 106 seconds through source end. The fixed floor plus the one-file 384 MiB allowance was checked before launch and again before Start.

The first attempt reached Checking preservation. The desktop input helper ran into its call limit and failed to return an actionable Cancel in time. Seven collector roles closed. Output validation passed, source assessment reported unchanged, and one 8,587,591-byte output was saved, SHA-256 `2ebb522e5e60668c1d6848e1960a549c1be721d8afbd968f5cc348a446dc1554`. The wrapper recovered and closed the app with exit 0. The first run has ordinary product progress and publication evidence. Its Speech Recap was unavailable. Report `7501c5e0-18ae-4fea-84d4-f8dce06d4c8c` is SHA-256 `fdf8baa43ed4e2fb436afdba037ca4cab4cad134606dc49243a8fb39fa0763b3`.

The separately admitted retry used the native Current Jobs Cancel batch button at `20:15:07.603Z`. Main recorded the request at `20:15:07.615Z` while the owned `source-video-frames` FFprobe child was active. The child settled by `20:15:07.643Z` with SIGTERM. The terminal status was `[CANCELLED]` after cleanup. The exact 8,587,591-byte unverified stage remains retained, SHA-256 `5f837290c6bee0406211b718bdddf777d1e673aec62cc039c865dbd23569cdbb`. No output was published. The source seal held, the app exited 0 by normal close, and both leases released. Independent review matched all 18 diagnostic digests, both snapshots, the collector and the retained stage identity. Report `6252d770-bde0-4db8-ad08-355274a5ad20` is SHA-256 `95e87cedf250234f2316e14c7fb2b27af41ddb80e44806c266eb356b6e8f238a`.

Narrator spoke Encoding, Validating output, Checking encoder input, Checking preservation, the wait for cancellation and the final cancelled count. The generic Encode batch is running phrase occurred twice around the initial workspace focus. No percent-only announcements were observed in that recap. The retry verifies cancellation of active preservation evidence. Separate native cancellation at the short metadata validation, source check and publication boundaries remains open.

## Narrated native MP3 Remux

One existing sealed 15,360-byte stereo MP3 was prepared for MP4 with the normal complete-native verification. The app validated all 40 compressed frames and 46,080 decoded 48 kHz stereo sample frames. Source assessment was unchanged and one protected 16,244-byte MP4 was saved, SHA-256 `b8c2aaab07b44493a862f9492dc9b1644e0247603c99934ca96a91c6b74ff2a4`. The Apple-player warning remained visible. Narrator spoke Remuxing with the file name, both actual validation stages separated by Checking preservation, Publishing output and the final success count. The app exited 0, both leases closed and the census had no remaining media process. Independent review matched all 17 diagnostic digests, three snapshot seals and the output. Report `0c1ae72f-15c2-436a-a137-1bb409752028` is SHA-256 `7d400c9a837edb483c5e840f5e6c915059355093beae9dbf7dc3f9a46acfa4df`.

The first MP3 harness attempt `e7b22e0b-b4a3-4b11-ab81-52f00eb67ddd` remains failed before launch because its receipt hash was mistyped. It released its lease and submitted zero Starts. The separate fresh attempt used the correct pin.

## Publication race after Start

At `8cb12d0fd1d9057a49f8085caccddd798eb1556f`, the ordinary Windows app prepared and started the one sealed standalone MP3 through its qualified MP4 Remux route. A second writer exclusively created the expected destination during the actual preservation scan. The 61-byte competing file’s SHA-256 `a2189c78b41c45b5e326467df43e0bf61b5fbe89c73f89ecf5590372531a131f` and all seven filesystem identity fields held through closure.

All four collector children exited 0. Output validation passed and the source assessment was unchanged. Publication logged `OUTPUT_COLLISION`. Current Jobs showed one skipped and zero succeeded, with Completed stage retained and no output-access action. The exact separate 16,244-byte stage matched the collector seal, SHA-256 `fb39b0e02da88e2db39ee8c6b0000e3d6dbb8fda4bf695b9ec0dc248c00d75c8`. The source seal held. Electron exited 0 and both leases released. Independent review verified all 17 event digests, all three snapshots and the source, destination and retained stage. No media process remained.

Report `artifacts/v0.7/r-windows-native/195f302e-1e76-4dc1-900b-fff7595a0355/report.json` is SHA-256 `cf9e5ca31e362256579c42e9b05b6a99d131c1780c180d432a86e063cf9415f0`. This is an observed no-overwrite publication race. Cancellation during the publication call remains a separate lifecycle check.

## Renderer loss during preservation

Source `66d68c8fd2124b4ea9b73b28dfc4ea89c76ec0e5` ran one ordinary native MP3 to MP4 job in a fresh isolated profile. During the live preservation scan, the harness used Electron’s renderer termination API once. Before Start and again before the trigger, it verified the exact executable, isolated user and session paths, app URL, and the sole WebContents using that renderer PID. The launcher wrapper and Electron browser process had distinct identities.

The actual `RENDERER_GONE` event reported `crashed` with Electron renderer exit code 2. The owned MP3 output-packet FFprobe scan was active at the trigger and settled with `[CANCELLED]`. The one active job settled cancelled, with an unverified 16,244-byte stage retained under its owned temporary path. Its SHA-256 is `c96dadc4ac755d4aa09a13b38882e9c0740a18cc4150e771de6cfaf16b53bbc1`. The original MP3 seal held and no final destination was published. Main saved the first session as failed, drained the job and closed the application process with exit 0.

The same profile restarted idle with zero items and no active plan. Native History showed the earlier renderer loss, cancellation and failed session. Recovery recorded one absent destination, and the second launch submitted zero workflow Starts. The retained stage survived the restart and the second session ended completed. Both app exits, the source and stage hashes and lease closure were verified. The report `artifacts/v0.7/r-windows-native/1d13328b-5029-49fd-ae98-a6c9c86ad686/report.json` has SHA-256 `6db451bd9320fcb8c43fae141761ddaf2670ae7a8039437bf366781d2fbfcc9c`.

The separate first fault attempt used the sealed CPU range case. Its launcher compared the wrapper PID with the actual browser PID and refused the fault. The Encode completed normally with one 8,587,591-byte saved file. The failed fault-attempt report `97de935e-2ef1-429c-aa8f-7236e085e6dc` has SHA-256 `624448587363fddefac1dfb214773d0c9bb23b89fdf7c1e4a0c808d750fbf15f`. The successful MP3 retry used its separately bounded 128 MiB allowance above the fixed 25 GiB floor.

## Return point

The matched Windows TS service timing and exact current-source seek proof still need their recorded scratch allowances. The last measured full-service timing missed 3 s fixed plus 6 s per decimal GB. Windows packaging follows the applicable native and final regression gates. Linux engine and package inputs still require verified custody and a named native host. Candidate readiness, Ahmed’s acceptance and public publication remain separate.

## Cancel during a native MP3 preservation check

Three isolated Windows 9.1 MP3-to-MP4 native runs reused the same sealed
15,360-byte project source. The first observer read the wrong
accessibility field. The second suppressed a late click under its 165
ms timing guard. Both runs had one successful Start and one verified
output, and neither reached a cancellation request. Preserve them as
missed first-validation trials.

The third native click was requested 209 ms after the first
output-validation update. The app had entered evidence collection by
then. Main recorded the cancellation and the same file and batch
entered Cancelling while Checking preservation. The source-packet
FFprobe closed with exit 0. The collector returned CANCELLED before
starting the next child. It retained a sealed unverified 16,244-byte
stage with SHA-256
adee92ee9913b5d1bace108b8609292e9d0aadde1b0844bacb5ed53f481e2782
and left the destination absent. First output-validation, source
assessment and the short publication cancellation remain open.

An independent audit verified all 50 diagnostic digests and three
terminal snapshots, the unchanged source, the two earlier verified
outputs and the cancelled stage. The three isolated app processes
exited 0, the leases released and the external census found no
remaining owned process.

| Run | Outcome | Report SHA-256 |
| --- | --- | --- |
| fe7823a7-e2b2-4261-a6fb-d78e3e80b833 | First guard withheld Cancel | 5d91714ee02f6c6687d61b65be9e2d792b6679cb3442304f1de0af120f9b6ff8 |
| a1ee4cb3-ed77-4977-a5f3-b6442ac60410 | Second guard withheld Cancel | 6a310727c3834bde3114639b87cc6e02b151c3cff45bb28ee1d0df272f13c43f |
| d596d1d6-128c-4e55-9e7f-971ea7e19640 | Native Cancel during preservation | 105a5b871a143c964219d126b485cd11d7e52a8edea28529e469572f2e97becc |

## Cancel during the first native TS output validation

One isolated Windows workbench at 881cd07537ba26b94e3acf47401163a02354a33c
prepared the sealed 110,020,420-byte H.264 and AAC TS to MP4 on the
regular Windows 9.1 pair. The source stayed on D:. The app profile,
temporary state and output used a fresh directory on the approved F:
scratch volume. Both storage guards passed before the single Start.

The native automation observed the Cancel control during Remuxing and
waited for the first actual Validating output update for the same file
and batch. The copy child closed with exit 0. The first validation
update was 21:45:06.610 UTC. The native click began at .621 and
returned at .726. Main recorded the cancellation at .730 and the
same batch entered Cancelling during output-validation at .732.
No preservation update, collector receipt, source assessment or
publication followed. The owned runner returned CANCELLED and SIGTERM
at .799. The active path was the initial staged metadata FFprobe.
Its PID was not separately sampled.

The app retained a sealed unverified 107,213,605-byte stage with
SHA-256
1d07f8e23533adcb6c7d2415d2f8374b5710d5a0b0b8a3a42ff0fd1b185d9397.
The destination stayed absent. The terminal result was one cancelled,
zero successful and zero failed. The original TS seal and identity
matched. The app and harness exited 0 and the lease released.
Source-assessment and publication cancellation remain distinct.

| Run | Outcome | Report SHA-256 |
| --- | --- | --- |
| 0ae230c7-1f83-4146-a799-6ddfedb97aa2 | Actual first-validation Cancel | 00c4f781a536a9e811224364e7c4714b0fbb80f2d829c0d2d090dd140cda2887 |
| 30fb1898-b9d1-494a-9dec-6743678dbd85 | Earlier setup miss, zero app launches and Starts | b5f27ef060ceb86a4114e191174c16e75bd1c887c2665229b015dc00d598623c |

The setup miss preserved the wrong saved-report path and a secondary
cleanup error. The fresh launcher used the verified report identity and
handled failure before setup completed.

The next two native windows need a different measurement approach.
Saved journal and file identities bound high TS source assessment to
about 4 ms and the remaining pre-link publication interval to about
27 ms. The actual native click took about 105 ms to return and main
received it within 122 ms of the first validation update. Bigger files
do not lengthen the fixed sparse source read or the exclusive NTFS
link in proportion to file size. An earlier measured FLAC publication
window was at most about 104 ms and an AAC upper bound varied from
85 ms to 135 ms across comparable cases. Keep both native rows open.
An existing passed controlled cancellation case is a separate result.


## Measure the real pre-link storage walk

The exact Windows evidence-storage module ran on an isolated F: profile with one genuine Remux storage reservation derived from the owned short TS fixture. The reservation was 575,905,792 bytes. The population contained new, ordinary single-link files with inert contents. Every one of the twenty observations completed on its first attempt, met the real disk and entry bounds and preserved the sole active reservation. The test made no changes to the product. It launched no app, media tool, or job.

| Inert files | Entries observed | Production storage walk, five samples |
| --- | ---: | ---: |
| 0 | 5 | 4.222–5.514 ms |
| 1,000 | 1,005 | 72.898–84.432 ms |
| 2,000 | 2,005 | 128.690–168.090 ms |
| 3,000 | 3,005 | 186.681–221.581 ms |

The largest population remained below the production 4,096-entry cap and retained 82,254 logical bytes during sampling. The final complete accounting closed the reservation without violations. Both leases released. The source seal matched before and after.

This supports testing a populated profile for the existing pre-link storage phase. The earlier real click took about 105 ms, with main receipt within 122 ms of the first validation update. A timed pre-link attempt still needs a current native input target and an actual same-job cancellation before the link. The isolated storage times establish neither a native Cancel nor a source-assessment Cancel. Keep both R rows open and preserve the earlier output-validation Cancel.

| Feasibility receipt | Outcome | SHA-256 |
| --- | --- | --- |
| 52d3c863-ceec-4d32-b7e6-2445bc6739c8 | Real populated storage walk measured, both leases released | c129ea5c8ee0a859526ae2111a59715a841c369f341ed01e02955df1a10e4f5a |
| 3200638f-d121-4b98-ba5c-9fd619cd5f6d | Setup refused extra workflow request fields before scratch creation, lease released | b79f01278930506774c133afbb740cb692c871783f3b0299e9e35c516b4edb2c |

The successful setup passes the Remux assessment's exact seven selection fields. It preserves the failed initial setup and did not weaken request validation.


## Measure a directory-shaped pre-link window

The same production Remux evidence store and real F: volume were measured with a new, isolated retained directory inventory. Its normal bounded walk visits the directory entries serially. The test used one genuine 575,905,792-byte reservation. The namespace was stable during every observation. The product used its existing limits, with 3,805 of 4,096 entries used at the largest measured shape.

| Empty retained directories | Five production storage walks |
| ---: | ---: |
| 0 | 4.760–5.142 ms |
| 1,000 | 530.314–559.378 ms |
| 2,500 | 1,279.522–1,288.489 ms |
| 3,800 | 1,936.312–1,990.889 ms |

The store finalized without violations and both leases closed. The owned short source rehashed. There were zero GUI launches, media tool calls and Starts. This gives the native pre-link test a longer ordinary storage phase. Fresh native observation and one click still have to fit before the link, and the receipt must prove the same job retained a validated stage without a destination. Source-assessment Cancel has a separate window.

Direct report `r-native-storage-directory-feasibility-7cba9af1-fbb2-45d6-81d0-a7a8289d15b9` SHA-256 `acf63ba14af3ac2bdd9ed4f15fe85e79de5d538c44f3e3b21e31023f679c0158`.


## Rehearse fresh native observation before Start

A single actual Windows workbench launched at `299ca09019dd5c0129a48d06b365697389988754` with a fresh F: profile, one SHA-bound short TS and the same 3,800-directory population. Sky targeted the one returned workbench window. The cold native capture took 2.155 s and the next action cell began at 11.183 s. That action refused because its accessibility-only capture lacked input geometry. A fresh warm capture including the screenshot took 0.343 s, with the next cell beginning at 9.783 s. The screenshot also showed an unrelated foreground dialog. It was left untouched.

The complete fresh observation and follow-up cadence exceeds the measured 1.936 s pre-link minimum even before a successful native click. No Remux Start or Cancel was issued. The owned app exited 0 via the harness close, the source and populated profile were retained, the destination stayed empty, the process census was empty, and neither lease remained. The measured native pre-link case remains open, as does the distinct shorter source-assessment case.

| Rehearsal `03748535-ed88-46e0-ad35-919fc7a0046a` | SHA-256 |
| --- | --- |
| Native host and cleanup report | 12610f25bf2ab3738c59a6a82afe40175d2c2152e6c6be4575e47da05c4c3b4e |
| Fresh observation timing | d6401d14f3e14845b4e0f2341ff69f856ccd9ad4474e6c8284f8eb6f88e40a81 |

## Enter an exact time range with the keyboard

On November 29 Cairo, the loose Windows workbench at `5c5fa308d8570c54d50c4415137f28e5dc9abb9c` used the sealed 1,319,723-byte project-generated MOV, SHA-256 `e815826a4cad6579a38ed77d47af786c5eafdf88296eb66352108ba2e2f63257`. The keyboard reached the per-file inspector, opened the range controls, and applied a start with seven decimal places. The inline polite status gave the six-decimal rule. The main snapshot, draft and plan were identical to the preceding Full/Copy refusal. Start remained disabled.

The keyboard correction and Apply retained the included start at 2.198719 s, excluded end at 2.999527 s, and explicit file-level Precision AAC. The sliders represented 2.199 s and 3 s. The initial H.264 CPU slower/CRF 24 request produced the expected qualification refusal. The CPU H.265 slow/CRF 25 reprepare carried both exact microsecond values and file-scoped options through to Ready. The ready file remained unselected with Start disabled. The profile was changed by keyboard and the subsequent Prepare button was clicked.

Narrator Speech Recap showed both boundary labels, the exact values, the two rounded slider values, and the spoken inspection and selection instructions. The inline precision error is proven by the renderer snapshot. Its spoken delivery remains unverified. The screenshots are retained locally. All 15 diagnostic envelopes verified, with one initial Prepare, two reprepares, a completed session and zero encode Starts. The app and Narrator closed, both original and copied sources rehashed, the output folder was empty and the process and lease census was clear. This is loose-app accessibility and preflight evidence. The final packaged display and accessibility checks remain separate.

| Local record | SHA-256 |
| --- | --- |
| Native report `6a3943a2-b0fa-49aa-906c-bc52bb18038b` | 7d77682f2fa5617f2af209d8d4a34bfc4684a27fa6ac6f3ca1c02e8f73d3a64c |
| Seven-decimal refusal snapshot | 0d489307b1186fafa38d63800f38128e801adb91ace78d20747059a6cfc8fa89 |
| Exact HEVC Ready snapshot | 83637aea25df56ea83305de05a2498828fd3a832d1a60bf88c1eace020080d8c |
| Range Speech Recap | d96e842d7b14add4a55fcd16b5d8f6eb9455f608e4506dd1abda51e1a7d902f5 |
| HEVC preparation Speech Recap | 351821396763248057ca0ba44b42dc947fc5c73add820bfd895ff780c1fc0ce7 |
| Earlier refused owner-PID assertion `558438c7-e0e1-4da7-85e9-1550b35e736d` | 3810887687cdc15f351de8aef24d313213eb58c97053b1819e04cfeba4e47e65 |

The earlier host closed before UI input after expecting the visible Electron process and its Playwright launcher to share a PID. The successor verified the actual parent relationship, exact executable and isolated profile before workbench input.

## Cover source-check and pre-link Cancel in the service

Two deterministic tests drive the real main service with the existing inert MOV packet-proof fixture. In the first, the exact source file's real handle completes one read during `source-check`. The test pauses return of those bytes, cancels the same batch, then releases the read and observes the handle close. No completed source assessment is reported. In the second, the real folder verification runs in `publication`. Cancel is accepted before its caller advances to the exclusive link.

Both jobs end with `CANCELLED`, zero selected-destination link calls, an absent destination and no output-access capability. The retained validated stage has one link and hashes to the collector's exact SHA-256. The source bytes remain unchanged. The first attempt exposed the real output-volume reserve in the older and new controlled tests. The successor provides synthetic capacity exclusively for the inert fixture's canonical output folder and restores the method after completion. The production floor and actual storage tests are unchanged. The full controlled Remux service suite passed locally with 39 tests. The regular Windows and Ubuntu hosted matrix now also runs the five controlled cancellation boundaries.

The native visible rows remain open. The controlled tests hold the result of a real test-file read or folder check. They exercise main ownership and retention, while the physical Cancel timing remains a separate observation.

## Cancel before publication in the Windows workbench

Ahmed operated the ordinary Windows workbench at `44c448e973aa7b82b2d9d71f130ad290529f4b6e`, tree `0e2e100867d4da3cf95b30e6c68a7ed386a1b9ec`, using the verified 9.1 pair. The fresh F: profile used the sealed short TS and the previously measured 3,800 inert retained directories. One accepted Remux Start reached successful output validation and unchanged source assessment. Ahmed reported clicking **Cancel batch** immediately when he saw **Publishing output**. Main recorded the request 1,121 ms after that label was observed, and visible **Cancelling** followed at 1,124 ms. The physical click timestamp was not captured.

The same job settled with one cancelled result and zero successes. No publication or collision was recorded. Its 1,843,913-byte temporary stage stayed validated with one filesystem link and SHA-256 `8eb1191de56cd5432ff46b56a7cd14b8d98195e300baab9b5e983bb1ccf1ea29`, equal to the completed collector's record. The chosen MP4 destination was absent. Independent readback verified 18 event digests, five snapshot seals, the source and stage identities, storage accounting at 3,816 entries, and both released leases. Ahmed closed the app normally after the job settled. Electron exited 0 and the scoped process census was empty.

This closes the loose Windows app's native pre-link Cancel row. Source-check Cancel remains open and requires its own evidence. The package check must repeat the applicable lifecycle on its exact installer and portable artifacts. Receipt `artifacts/v0.7/r-windows-native/operator-prelink-1795927509122/report.json`, SHA-256 `eaea9d3b7970b9c0ea05adf9edb46081bbe3fa6981aca7b90232baa1172e683a`.

## Verify Narrator speech for the explicit 64 ms audio choice

At `cad30a78461c6607130ecaa3ef2737a0658cbe31`, the actual Windows workbench prepared the same sealed `earlier-holdout.mkv` as MP4. Narrator spoke the **Use audio 64 ms earlier** button and the preceding disclosure that the option moves audio 64 ms earlier and that every sample is verified before saving. Speech Recap retained both phrases. After the action was applied to the fixture, Narrator announced **Remove audio shift choice** on returned focus. The second snapshot shows the same file identity, the incremented draft revision and the resulting Ready state. Start stayed disabled because no file was selected.

The run performed one Prepare and one reprepare, with zero Starts and zero publications. The original and copied inputs rehashed, the output folder was empty, Electron exited normally with code zero, Narrator returned to its previous off state and the media lease released. The final scoped census was empty. This closes the loose-app speech check for this control. Native source-check Cancel and the packaged accessibility matrix remain open. [Narrator Speech Recap](https://support.microsoft.com/en-us/accessibility/windows/narrator/complete-guide-to-narrator)

| Saved record under `spoken-audio-1795930834355` | SHA-256 |
| --- | --- |
| App and closure report | `8343aa72bd53157ae2b8e9951bcd31105f087f0a84acaa6672c5c7332eb27e2a` |
| Disclosure Speech Recap | `51d52b0d3e2438668fa16ebab0c01ac7513d7368725e5c58e34bb49fa9ff409c` |
| Returned-focus Speech Recap | `c71f7689ffda3363afd02e428ed32ee9c1382ddce4624da96e2ba2e67c3769f2` |

## Bound the natural source-check interval and prepare controlled desktop proof

The saved eight-job storage-crossover run had 13 digest-verified diagnostic events per job. Time from the recorded output validation to recorded source assessment ranged from 34 to 84 ms. That interval includes stage validation marking and the source read, so it bounds the actual source-check window from above. It does not measure when a desktop click could reach main. The audit read existing evidence only, with zero media children. Receipt SHA-256 `bb602a04fab238fac4e871b6999de02eb9689d503dbd39768b4171ae3ee8d0f1`.

A disposable desktop harness is prepared to hold the result of just one real source read for the selected fixture and same job. A local preflight used the production identity reader and verified that the AbortSignal releases the read, cancels assessment, closes the exact handle and restores both hooks. The desktop check will require a real Cancel button action and correlated main receipt. This preflight is controlled source-read evidence and does not close the desktop or packaged check.
