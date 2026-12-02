# Windows owner walkthrough feedback · December 2, 2026

Ahmed tried the Windows executable and reported two failures in ordinary use. During Encode the file chooser stayed visible after it stopped accepting input. In Remux, recordings that the app had already encoded could not be selected for MKV to MP4. Treat these as product acceptance issues. Test what the operator sees in the Windows workbench.

| User task | Expected result in the regular Windows app |
| --- | --- |
| Start a long Encode | Give the current filename, actual recipe, progress, speed, FPS, bytes written, expected size, ETA and elapsed time the active workspace. Hide the inactive source list and setup controls for this operation. The separate Remux workspace stays usable. |
| Return after a batch | Show confirmed results, elapsed time and measured size change. Set up a new batch returns directly to input, destination, file selection and encoder settings. Keep the chosen folders and settings, clear the completed selection and keep its result in Activity. |
| Reuse encoding settings | Restore the selected codec, backend, preset, quality, recipe and explicit resolution after a batch and after a normal restart. Make inherited app defaults distinguishable from an explicit choice. |
| Apply Archive Quality | Put the recipe next to normal encoding settings on compatible NVIDIA H.264, HEVC and AV1 profiles. Explain in plain language what spending more encoding time can do for detail and file size, with results varying by recording. Show when a manual change modifies the active recipe. |
| Select a library again | One deliberate Select all eligible action in Encode or Remux includes compatible prior outputs. Keep Start separate. Make hidden selections, existing destinations, collisions and incompatible tracks visible with actionable reasons. Preserve originals. Stream shifts and omissions still require the consequential choice on the file concerned. |
| Remux already encoded recordings | Use the complete OBS folder as input in the Windows app, a separate project-owned output location and MP4 as target. Record found, shown, selected, excluded and unsupported. Follow a real generated HEVC MKV from its row through Start to the saved MP4 and verify the output against that encoded source. Verify behavior for an original and an encoded recording independently. |

The approval was for the walkthrough design. The executable Ahmed tested was a development build. His hands-on feedback reopens these interactions for qualification on the real product. A direct service call can verify saved media, but cannot establish which files appear, which controls are usable, or the reason a person sees before Start.

## Automatic file checking and longer MP4 recordings

Ahmed asked to remove the extra Prepare Remux batch action and the fixed 30-minute rejection. In the regular Windows workbench, selecting sources, an output folder and a container checks the files automatically. Start remains a deliberate action. Changing the target during an inspection cancels the superseded check. Retry appears after an interrupted check. Tabs, language changes and opening file details do not start a copy. An explicit audio shift or track omission still belongs to the file concerned.

The former 30-minute and 4 GiB thresholds choose the small in-memory verifier for the supported OBS HEVC and stereo AAC source family. Longer or larger matching recordings use disk-backed packet indexes. The verifier still checks packet data, timing, decoded audio and seeks. Structural tests exercised version-1 movie durations, chunk offsets beyond 4 GiB and a movie metadata box beyond the earlier memory threshold. Those structural tests and the earlier 36-minute service output do not establish that the new executable has saved a 12-hour recording.

Working-source verification covered the eight supported languages in three themes, changing the target mid-check, switching to a running Encode and returning to file selection without an implicit Start. The first combined test exposed 24 translated messages still expecting the old preparation instructions. The next run exposed a test using the checkout drive for its capacity check and one preference-drain timeout under concurrent test load. The corrected targeted run passed all 199 renderer, coordinator and paged-verifier checks sequentially. Full ordinary-service indexing, a direct walkthrough of the rebuilt portable and final package qualification follow.

The final integrated Windows source passed 234 focused checks. Native Matroska cue verification now reads packet records through a bounded disk index. An independent source run exercised 2.61 million records. A separate 20-test Linux source-projection suite passed with 204 pinned files. All 230 source entries in the package plan match the working files. The plan still blocks Linux distribution. The rebuilt Windows portable needs an ordinary visible Start and saved-file readback on the held 36-minute recording.

## Accessibility and media observations

In the English Graphite portable from source 2f6fb2d, Windows Narrator Speech recap displayed “Activity tab item, 3 of 3, selected”, “Activity, tab panel”, “Saved activity region. Refresh history, button”, and “No completed batches have been saved yet.” Windows Narrator was restored to its original off state and the tested app closed normally.

Two original OBS recordings passed MKV to MP4 in the prospective regular Windows service, each with one accepted Start, 13 closed media processes, and a confirmed MP4 save. The first preserved 11,421 video and 8,924 AAC packets. The second had 36,468 video and 28,492 AAC packets. These recordings did not have generated-output markers. Ahmed’s encoded library requires the separate desktop workflow above.

## Whole-library check through the Windows interface

The operator selected the top-level OBS folder through the packaged app's Add folder dialog. Windows and the app both counted 94 top-level MKVs. An independent project scratch folder was chosen as destination, and MP4 was visibly selected before Prepare. This test did not select a child folder. The previous portable showed 92 generated outputs, two unsupported, zero ready and a disabled Select all ready button. Explicitly authorizing the first generated recording still left it Unsupported with the message “The app could not verify this file’s audio timing for MP4. To try a stream copy, choose Matroska (.mkv) and prepare again.”

The revised Windows workbench opened the same whole folder and destination through its native pickers. After Prepare it showed 94 total, two ready, 92 generated and zero needing attention before bulk authorization. One click on Select all eligible started inspection of the previous outputs. The first long generated recording received the more specific message “Complete OBS MP4 verification is limited to 4 GiB and 30 minutes per source.” Its displayed duration was 12:04:58. This is a material limit on ordinary recorded files. Final selection counts, one verified generated MP4 and the long-file path are separate evidence.

### Completed folder check and protected save

The revised workbench reached 49 Ready files out of 94, compared with zero Ready in the earlier portable. The 49 comprised two originals and 47 previously encoded files. One Select all eligible action checked the 92 generated sources. The initial folder Prepare took 64.012 s. The subsequent bulk action took 19 min 20.838 s. Of the 45 withheld files, 28 exceeded the current 4 GiB or 30-minute verification limit, and 17 had an ending outside the current video-led MP4 timing rule.

The operator cleared the bulk selection, reviewed one previously encoded MKV and started only that file. The recorded single-file batch took 19.023 s, including validation and protected publication. The remaining 48 Ready files were left unprocessed. Independent native readback matched all 11,421 HEVC packets and 8,924 AAC packets, including packet boundaries and presentation timing, and matched the sealed source and output hashes to the successful job. The readback also checked the complete video timing witness and correlated the app’s decoded-audio and three seek checks. The source and saved output stayed intact.

Bulk preparation speed, support beyond the size and duration thresholds, and support for those recording endings remain in qualification. The desktop save verifies the one reviewed generated source.

## Integration checkpoint

At source 47d1922 the extracted Windows portable completed a ten-second H.265 NVIDIA Encode. The running view showed the current file, progress, speed and FPS, with the picker out of the active workspace. The result reported 15.68 MB input and 20.92 MB output, a 5.23 MB increase. Set up a new batch returned directly to both chosen folders and the p7 / CQ 29 Archive recipe. After selecting 720p and restarting the same portable, the setup displayed both saved folders, 720p and the same recipe. A separate Remux draft reached Ready in this package and was discarded on close before Start. It provided no execution or concurrent preference-save evidence.

### Recordings whose declared ending follows the last frame

All 17 short refusals had one measurable timing pattern. The declared Matroska duration equals the integer-millisecond duration of the coded AAC packets, while the presented audio excludes its encoder delay. That leaves 19.333334–29.333334 ms of empty movie time after the last video frame. The updated route records this exact end in the MP4 edit list and verifies both tracks, every packet, the complete decoded timing, presented audio and selected seek positions.

The normal Windows service saved protected MP4s for the two sampled ends of that range. The 1.536-second case retained 91 video packets, 72 AAC packets and 71,616 stereo sample frames. The 23.829-second case retained 1,428 video packets, 1,117 AAC packets and 1,141,696 stereo sample frames. The remaining 15 matched the source timing rule and have no individual saved-output result. The catalogue records the two immutable service reports. Its predecessor remains identifiable, and old prepared selections must be inspected again.

The 28 other whole-folder refusals all exceed 30 minutes. None of the 94 inputs exceeded 4 GiB. A separate prospective 36-minute run completed the copy and media checks, then stopped at a final guard that still applied the old duration limit. Its retained stages are not published outputs. The served long-recording path, 12-hour recordings and real files above 4 GiB remain separate checks.

### Packaged follow-up and longer recording

A fresh ZIP extraction from dc93789 initially listed the two endpoint examples as generated. The operator chose MP4, clicked Select all eligible once, saw both checked and Ready, and clicked Start selected files. Both MP4s saved in 8.663 seconds. The files grew by 21.86 KB in total. The results disclosed the default flags MP4 assigns to the sole video and audio tracks. Both original hashes matched after completion. All 36 journal records verified, the app closed normally and its media lease was released. This focused follow-up used copies of two recordings from the original whole-folder check.

The corrected 36-minute candidate separately saved a 200,689,002-byte MP4 from a 198,801,949-byte generated MKV. Independent readback verified all 129,832 video packets and display times, 101,432 AAC packets, 103,864,256 presented stereo sample frames and three seeks. The accepted job took 186.816 seconds. That success belongs to the prospective service build. The dc93789 preview still applies its 30-minute limit. The original unsuccessful attempt is retained.

The revised setup hides the file picker during active Encode and returns the operator to folders and settings after the batch. Set up a new batch clears the completed selection. The primary Archive Quality action is available for supported NVIDIA profiles and explains the speed and compression tradeoff. New explicit resolution choices can be saved or returned to app defaults. The normal close workflow waits for pending preference writes. Select all eligible includes generated sources for the prepared operation and still requires an explicit Start.

The previous whole-folder bulk check was cancelled after 17 minutes 27 seconds, with no Remux Start. The revised reader checks the same Matroska headers with a bounded 64 KiB read-ahead buffer. On one retained 28.86 MB recording, native reads fell from 61,785 to 330 and this part of inspection took 2.32 seconds before and 0.15 seconds after. The full file hash and packet records matched. This one-file measurement covers native header inspection only.

On the integration checkout, 314 selected workbench, product service, preferences, lifecycle, packaged projection, and native media tests passed. The Linux source verifier checked 194 pins. The regular Resolve Full Encode route requires fresh proof on the changed workbench and media sources. Both exact Windows packages and product acceptance remain open. The earlier packaged projection is preserved at stock checkpoint 5b85cae.
