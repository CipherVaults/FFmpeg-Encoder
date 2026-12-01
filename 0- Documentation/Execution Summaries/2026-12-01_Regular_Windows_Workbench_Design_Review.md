# Windows workbench design review · December 1, 2026

## Offline portable workbench with two simultaneous jobs

The unsigned Windows portable built from `7d455e6` ran offline in a fresh Windows Sandbox. The owner’s defining workflow passed. In Arabic and Classic, the tester used the real Windows file and folder pickers and selected a slow 1080p CPU HEVC Encode. While its FFmpeg process was running, the tester switched to Remux, selected a different recording and destination, saved a stream-copy MKV and opened that exact output in the guest’s media player. The Encode continued and finished. The operator requested the 640 × 480 minimum. At Windows 125% scaling the renderer reported 642 × 482 CSS pixels and the page had no overflow at its root. Earlier host checks cover the direct 640 × 480 layout.

| What the portable did | Evidence |
| --- | --- |
| Saved both selected files | Two accepted Starts, one protected publication per operation. Eight independent read-only media commands checked the outputs. The Encode was HEVC, 1920 × 1080, with decoded first and last frame evidence. The Remux retained all 1,920 H.264 packets, 1,501 AAC packets and 1,536,000 decoded PCM sample frames. |
| Opened the right saved output while Encode was still running | The actual Encode and copy process spans overlap. The guest shell launched the associated media player with the protected MKV path. A separate Windows process snapshot found that player and the active HEVC encoder together. |
| Restored understandable results after a normal restart | Saved Activity showed two distinct completed batches. Both detail views contained the selected name, elapsed time and file sizes. The 4 min 5 s Encode grew from 102.33 MB to 120.71 MB. The Remux took 5 s and saved 27.07 KB. Choosing another batch reopened the native file picker. |
| Kept appearance and language usable during processing | Settings rendered in each of the eight supported languages. Graphite, Light and Classic were each exercised, with English Light and About also checked at a wide size. This was a representative desktop pass. The complete language-by-theme matrix remains covered by renderer tests. |

The portable ZIP SHA-256 was `a8ac16771490ff13701be78f5ff36673a8ea0b062989337394b57c11747cbd78`. The final independent journal, process and media receipt SHA-256 was `db0a85c4e75b33f78b7bfc4c4bbae6f20ecfab503ab0cde93eccf4ca1458d502`. The guest was closed after readback and its measurement lease released. The first native picker helper attempts occurred before Start. The first exporter retained a failed receipt because it treated empty diagnostic stderr files as invalid. A second exporter accepted zero bytes only for those logs and verified the same saved outputs without rerunning either job.

This verifies the scoped two-operation journey on that portable. The subsequent accessibility-only panel names at `4d6726f`, final packaged Resolve policy, final-source portable, complete installer lifecycle and current Narrator speech retain their own verification. Windows candidate acceptance and public application release remain with Ahmed.

[Public roadmap revision 16](https://ffmpeg-encoder-roadmap-blue.ahmedessam5500.chatgpt.site/) went live at 06:28 Cairo on December 1. Seven [version feature cards](https://app.notion.com/p/60570a27dd79480f9e567e0dd8db6d8e?v=3f2bd7ade63b81fa9cbf000cdc3ec91d) now explain the two-job result, language and theme coverage, and remaining work. All 37 cards and their lifecycle labels were retained. The [Human Roadmap](https://app.notion.com/p/3d6bd7ade63b817e9a55d61cf203bb9e) retained all 21 historical rows and updated Q, R and S. The two OBS stream-copy tests passed at component level. Their ordinary app admission is still open.

## December 1 follow-up on accessibility, package extraction and the public roadmap

Source checkpoint `4d6726f` names the Activity tab panel and gives Settings and Help named regions. The three markup changes retain keyboard focus and command behavior. The integrated Windows workbench and packaged-projection suite passed all 172 selected tests. Hosted Windows and Ubuntu shared checks passed. The existing development Resolve route retains its reviewed source binding. Packaged Resolve approval and Narrator checks remain open. [Hosted checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46573365361)

The unsigned local installer and portable ZIP built from `7d455e6` independently matched across all 101 application payload files. The installer also has two separate NSIS helper entries. An offline Windows Sandbox extracted the portable ZIP and verified all 101 files. This checkpoint covers package contents and extraction. Independent installation, offline app launch, real Encode and Remux on both artifacts, and recovery and rollback still require their own checks.

The public roadmap reached version 15 on December 1 at 06:08 Cairo. The version board still contains 37 features with the same lifecycle labels. Two cards now record the package comparison and offline extraction, and the isolated service save of one short MP4 with unspecified color, nonsquare pixels and unchanged AAC. The test runner failed after saving while reading an optional cleanup warning. A separate inspection confirmed the protected output and sizes restored in Activity. Normal stock selection and the three full-length inputs remain open. Only the roadmap was published. [Version Feature Board](https://app.notion.com/p/60570a27dd79480f9e567e0dd8db6d8e?v=3f2bd7ade63b81fa9cbf000cdc3ec91d) · [Public roadmap](https://ffmpeg-encoder-roadmap-blue.ahmedessam5500.chatgpt.site/) · [Short MP4 pilot](2026-11-29_Regular_Windows_Additional_Input_Compatibility.md#isolated-windows-service-pilot)

## Windows source integration and qualification

The file-first workbench is on the regular integration branch at `1e379eb`. The separate installer builder is at `c92d48c`. Both remain under candidate qualification. The complete local Windows test run recorded 4,790 passes, 60 failures and 39 skips in 1,045.9 seconds. Its original TAP SHA-256 is `2061f52fe021f10e61b21f8216934b862d258bbfc3756d5e682696f079491d44`. Many cases rely on Linux paths or a native Linux host. Five depend on earlier experimental source seals and two require absent historical resources. The failures remain in the original record.

The first hosted Windows run passed. Ubuntu found that its staging fixture omitted the two new locale assets. The corrected fixture checks that both survive relocation. Both platforms then passed the selected shared checks at `cf8d7bb`, including 23 workbench contract tests. [Hosted Windows and Ubuntu results](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46569737455)

Separate focused work covered the current package inventory, fixed refusal messages, collector and audit fixtures, and the privacy guard. The packaged Resolve reader still requires independent evidence from actual artifacts before enabling that route. The tested source build, an installed candidate and an owner-accepted release have separate requirements.

## Compact Windows workbench and shutdown follow-up

### Localized workbench, restored results and mixed file selection

The Windows source tests exercised eight languages across Graphite, Light and Classic at a simulated 640 × 480. The cases cover live Encode and Remux readings, Advanced range controls, History and the explicit suggestion to try Matroska when an MP4 copy is unavailable. The five-file localization update passed 197 selected integrated checks. Static layout coverage complements the actual Arabic Classic window check below.

An accepted recording's original size appeared in the live result but was missing when its saved Activity record was reopened. The terminal service now attaches the same prepared file fingerprint size to the corresponding persisted result. Changing the source later leaves the recorded measurement intact. Older records without a measurement continue to display it as unavailable.

Explicitly choosing a video and an unsupported file used to display only the video. The workbench now shows both. The unsupported item is counted and explains its status. It receives no output filename or permission to start. The same refusal survives a settings change and a new Prepare. Five focused service regressions passed together in the reviewed candidate. The regular Windows service subsequently saved a Resolve Full Encode after a fresh linked-timecode choice. Activity showed 9,103,982 source bytes and 5,002,516 verified output bytes after reopening, a saving of 4,101,466 bytes (45.05%). All 82 tool calls closed. Stock receipt SHA-256 is `3fc8c41e0568d381b07e960284535302dbafa805a17bf7e05c7d8e234e8aead8`. This proves the result for the measured source checkout. The packaged application still needs its own run.

At the 640 × 480 minimum, the Arabic Classic workbench prepared a 32-second file and displayed its name, selection, and matching 1280 × 720 source and output dimensions. Navigation stayed at the top and the status bar stayed at the bottom while the file workspace scrolled. The Arabic Select all ready action and file guidance were visible. The prepared-window screenshot has SHA-256 `0d29f22437fec03a9bcc5a8c22e58829cafb9b59e007a317c4da8001cf97fc67`. The application closed with an empty error list and released the media lease. Narrator and the complete two-operation desktop journey still need their own checks.

A fifth service case closed the application with both FFmpeg writers active. Both jobs cancelled and all 75 children closed. The application published zero outputs and retained one private incomplete file. On restart, neither job replayed and neither recovered permission to publish. Receipt SHA-256 is `69a569c61aba695a345dba1f7733d1a5c64a07f9f66566aa9acc237b9d84b401`. The four completed overlap and independent-cancellation cases below retain their original counts.

The integrated Windows Archive capability and packaging checks passed 82/82, including the Linux proposal and the historical argument fixture. Two earlier attempts exposed differences in the Windows capability test setup. Their original reports are retained. This run covered package construction rules. The exact installer, portable ZIP and installed media operations still need qualification.

The [Version Features board](https://app.notion.com/p/60570a27dd79480f9e567e0dd8db6d8e?v=3f2bd7ade63b81fa9cbf000cdc3ec91d) and [public roadmap](https://ffmpeg-encoder-roadmap-blue.ahmedessam5500.chatgpt.site/) described the same 37 features at that checkpoint. Public roadmap version 12 recorded the measured overlapping service jobs, the 24 fps Resolve result, and the remaining desktop, media and packaging checks. The Human Roadmap retains earlier milestones. Dated previous updates are in [Update History](https://app.notion.com/p/427bd7ade63b81bfbe2dda3ca2146c2c).

## Independent Encode and Remux on Windows

Four mixed-operation cases ran through the regular Windows main process, preload and media services. All eight Starts were accepted, six outputs were saved and verified, and the two requested cancellations stopped their own jobs. In the Encode-first case, a 32-second Remux reached its saved result in 6.607 seconds while the 224.660-second Encode continued. Both start orders produced overlapping FFmpeg writers.

| Start order or cancellation | Primary writers active together | Encode result | Remux result |
| --- | ---: | --- | --- |
| Encode first | 192.687 ms | Saved | Saved |
| Remux first | 282.543 ms | Saved | Saved |
| Cancel Encode | 40.369 ms | Cancelled | Saved |
| Cancel Remux | 2.669 ms | Saved | Cancelled |

The two source snapshots contained the same 143 application files. Both clean restarts recovered their respective batch results. The Encode-first test wrapper originally failed while reading the saved streams. That attempt is retained. A separate readback used zero new Starts and verified both outputs, including 1,920 video packets, 1,501 AAC packets and 1,536,000 stereo sample frames in the Remux. Across both runs and the saved-output audit, all 236 media children closed and the media lease was released. The combined receipt is `e629190da41c4ce66cdf5b0990c11e91b9e1bf39a1c2d9d48df7717bf505c03b`.

These checks used the application bridge. Opening the saved Remux from the actual desktop while Encode is active, closing the app with both jobs active, and exercising the exact Windows packages remain separate checks. Mixed-job timing measures this workflow only. The standalone TS performance target retains its own interval.

## Windows desktop checkpoint on December 1

The regular Windows application restored Arabic, right-to-left layout and the Classic theme after a restart. At the 640 × 480 minimum, the native folder dialogs selected separate input and output folders. The first Prepare failed because the shared coordinator called an ordinary-profile check whose catalog import was missing. The original failure screenshot and state are retained. A service regression now covers preparation before and after capability discovery.

After the fix and a full restart, Prepare listed the same 32-second 1280 × 720 test clip as Ready under All files. The list showed Select all ready. The interface reported matching source and output dimensions. File details, Advanced encoding and the floating resolution help card opened. Escape dismissed each and the focus ring returned to the opener for the two detail/help checks. The advanced panel displayed the actual CPU codec, preset and CRF options. The native accessibility tree exposed a document-level focus report even when the ring was visible. Narrator acceptance remains open.

At minimum size, preparation also displaced the top navigation and left unused space below the status bar. Some file guidance still appeared in English. These findings remain open for the next layout check. The desktop evidence here covers preparation and controls. Simultaneous output, final packaging and acceptance need their own checks.

| Retained observation | SHA-256 |
| --- | --- |
| Initial Arabic Classic restart screenshot | `f79a6a3b026adfc457f06b95adc020c3faf33d54d9226fb9d9c7e65cba7f4863` |
| First failed Prepare state | `0f7678c2a4824e3a7d1434ac2bd282d10bed4a6a79f8c2cdabcdb940ec1112c5` |
| Ready-state screenshot after restart | `1505355e26669ba407e57b465866f21e9df8a5de261ed21aa766027a19266a15` |

## Ahmed’s decision

After trying the walkthrough on December 1, Ahmed approved the file-first design for the regular Windows application. Carry the advanced controls, full live monitor, measured batch results, separate Encode and Remux, app-wide Settings and About into the product. Verify all eight shipping languages, including Arabic right-to-left, and exercise cancellation, simultaneous operations and recovery in the actual app. The review establishes design approval. Product qualification, owner acceptance and publication are later decisions.

### Earlier review invitation

Ahmed confirmed the direction of the completed-batch design after reviewing the compact Arabic Classic example with the two-file size comparison. The overall workbench selection is the next decision.

Compare the same six synthetic recordings in two layouts. File-first gives filenames, selection and output settings the most space. Queue-first keeps both operations in view and gives each filename less room. File-first is the recommended direction. Ahmed can select it, choose queue-first for a further prototype, or request amendments. Application integration follows explicit design approval.

## Open the local review

Open the Windows Desktop shortcut **FFmpeg Encoder Workbench Review**. The integration checkout holds the review under `artifacts/v0.7/workbench-design-review-20261201-final/`. Its single entry is `Review.html`. Open `Workbench.figcraft` in FigCraft to edit the workbench. Original vector icons and SVG exports are in `Workflow icons/`. Matched PNGs are in `previews/`.

- Choose **Try walkthrough**, then **Advanced encoding…**. Apply Archive Quality, try p6 / CQ 27, remove the Archive options and restore the tested default. The ordinary HEVC p5 / CQ 25 and Archive p7 / CQ 29 are separate choices. The panel illustrates the exact HEVC NVIDIA video options at each step.
- Select 1440p for the 3840 × 2160 example recording. Start Encode, switch to Remux and explicitly review the 64 ms audio shift for another file. Start Remux, check the result, open its saved output, then return to Encode. The cancellation branch shows what happened to each operation independently.
- Compare English and Arabic, Graphite, Light and Classic, and 1120 × 760 and 640 × 480. Inspect empty folders, collisions, filtered selections, floating help, and completed or cancelled Activity records.
- Open the earlier two-file result in Activity. The synthetic example took 27:36. Its two verified outputs total 4.63 GB from 10.2 GB of comparable originals, saving 5.57 GB (54.6%). A skipped recording is shown separately. The Remux example grew by 1 MB, from 112 MB to 113 MB. Choose files for another batch, then reopen the previous result in Activity.
- Open **App menu** from an idle workbench or while a job is active. In **App Settings**, try changing the language or theme and saving a resolution setting for future batches. In **About**, open the build details and the project and third-party credits. Help contains workflow and keyboard guidance.

## Materials and scope

### Activity, Settings and About

Ahmed requires live job telemetry throughout the redesign. The accepted v0.6 application at `7b41c0f` and its acceptance record at `be92b122` distinguish media time processed, FFmpeg speed, FPS, output bytes written, ETA and wall-clock batch elapsed. The relevant files are `src/process-runner.cjs`, `src/encoder-service.cjs` and `ui/renderer.js`. In the regular Windows app today, the progress producer and renderer still distinguish encoding or copying from verification, saving and cancellation.

Give each live operation its own filename, stage, speed, elapsed time and clearly labeled estimated final size. Keep bytes written visible as a separate measurement. Identify an unavailable estimate explicitly. Show ETA when the available progress supports it. A completed entry uses confirmed output size, actual duration and measured size change. A cancelled job without a confirmed output contributes zero saved files. An engineering disk-space reserve cannot stand in for a user's expected output size.

Ahmed’s v0.6 reference shows the active file, file position in the batch, the actual selected codec and encoder, recipe, preset and quality, progress, and six readings together when Encode starts. Keep Encoded, Speed, FPS, Output size, Time remaining and Batch elapsed legible in the active Encode workspace. Show the estimated final size separately and distinguish bytes written during a job from its confirmed output.

At settlement, show wall-clock batch duration, original size → verified output size, the amount saved and the percentage, with the file names and individual results below. Use human-readable GB, MB or KB as appropriate. Calculate the percent from the original bytes of confirmed comparable files before display rounding. Label growth or unchanged size plainly, identify trims separately, and show skipped or unsuccessful outcomes separately. Keep a direct route to choose files for the next batch and retain the completed result in Activity.

Put file intake and selection beside the file list, batch settings beside the output they describe, and a named Cancel beside its own job. Keep advanced encoder values readily accessible. Ahmed clarified that Settings and About are application-wide destinations, available even with an empty library. Settings covers language, theme and saved defaults for future batches. About covers FFmpeg Encoder itself, its build, media engines, credits and third-party notices. Put keyboard and control guidance under Help. Returning from any of these screens should preserve the original workspace and job state.

ArtCraft FigCraft owns the editable layers, type, theme swatches and native interactions. Its design-system page includes three component sets, nine masters and nine linked examples. ArtCraft VectorCraft owns the Encode, Remux and Activity icons. The Classic theme uses raised gray controls, inset white lists, navy selection and the encoder’s amber Gauge. [PCT Retro theme source](https://github.com/CipherVaults/Portable-Calculator-Tool-AGY/blob/5c857324b691bb21f169432141cf32b27278bcee/web/styles/tokens.css)

The design uses representative settings transitions and simulated jobs. Queue-first is the alternative layout for comparison. The full clickable task is in file-first. Actual simultaneous processes, media preservation, app accessibility, the six other shipping languages and installer or portable behavior require product qualification.

## Resume after review

The integration source at design time was `e1455fcbac565af2fd5820fa491d1b8f8d4cfde8` on `codex/v0.7-windows-integration`. Preserve existing application changes. After approval, implement the selected workbench and prove independent Encode and Remux through the regular service. Complete the bounded OBS and Resolve 24 fps cases, the supplied media cases, visible Cancel during source checking, and the measured TS speed and first-frame seek checks. Carry matching prior evidence. Windows portable and installer qualification come first. Linux retains its separate custody and clean-target gates. Ahmed decides on candidate acceptance and public publication separately.
