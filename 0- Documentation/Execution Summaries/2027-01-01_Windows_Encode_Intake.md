# Windows Encode preview · automatic selection

January 1, 2027 · Cairo

The Windows preview selected **461 of 461** eligible recordings in one background pass. That includes all 53 previously set aside because their names resembled an earlier output. The released [Windows Beta 2](2027-01-01_Windows_Beta_2_Release.md) remains installed and available. These changes are on the integration branch and have no new installer, release tag or owner acceptance.

## What the user sees

Choose **Add folder**, turn on **Include subfolders** for the entire library, and choose an empty output folder. With both folders in place, Encode checks the files automatically and selects each eligible file as it becomes ready. **Previous outputs** separates confirmed results from possible matches based only on names. The warning explains the risk of another lossy encode. Users can remove files, clear the selection or choose **Select all eligible**.

**Apply NVIDIA Ada/Blackwell preset** is on the main Encode panel on supported hardware. The tested H.265 option applied p7 CQ 29. Switching to AV1 and applying the preset set p7 CQ 30. Quality and advanced settings stay editable. Settings changes on the same draft show **Applying settings** while the app checks file stamps, compatibility and destinations. The app keeps the original inspection fingerprint. It still checks identity, provenance and the exact selected groups at Start. A changed source, an invalid marker or a destination conflict remains protected.

## Whole-folder Windows test

The first portable at [85dc0c9](https://github.com/CipherVaults/FFmpeg-Encoder/commit/85dc0c91a2c4016251a8b387486c5e634c37f24f) selected 408 of the same 461 files. The [updated preview](https://github.com/CipherVaults/FFmpeg-Encoder/commit/84cf532736754c1db479ff6ec988d1712b9e31dc) was opened in its own profile with only the 408 saved inspection records copied in. A real Windows folder picker selected the entire library including subfolders, with a separate empty output folder. Seven files in protected working directories remained excluded.

| Check | Observation |
| --- | --- |
| Automatic selection | Before any selection control was touched the app displayed **461 selected · 461 found** and **Ready (461)**. The previous outputs filter showed 244 confirmed plus 53 filename-only matches. The other 164 stayed selected while hidden. |
| Exact match | The same 461 distinct source paths had one decision each. All 53 formerly ambiguous paths were ready with new cache entries. The other 408 matched their existing records with unchanged content and file IDs. |
| First pass | One preparation began and finished in 399.863 s. The earlier cold run took 311.852 s and left 53 unresolved. The new run spent 321.451 s on the first 125 decisions and 78.412 s on the remaining 336. The cause of the slow interval is open. These runs do not establish a first-pass speed improvement. |
| Same draft | Switching H.265 to AV1 took 1.021 s in the service. Applying the AV1 preset took 1.171 s, choosing Balanced 32 took 1.023 s and restoring Detail 30 took 0.956 s. The first two changes previously took 9.351 s and 10.686 s. No new file inspection events appeared. Cache contents, IDs and modification times stayed unchanged through all four edits. |
| User control | Removing one filename-only match left 460 selected and 52 filename-only. Changing quality preserved that exclusion. Clear disabled Start. Select all eligible restored 461 while the filter was still active. Restoring p7 CQ 30 kept the selection. |
| Safety | No recording was started or written. Names, sizes, file IDs, creation times and modification times matched before and after. The output directory stayed empty. The preview exited cleanly and released the media lock. |

The separate automated Windows app test used three disposable clips and supplied the folder choices to the file dialogs. An original, a marked output and an unmarked file with a historical suffix were selected automatically. The AV1 button switched from CPU to NVIDIA and the app saved all three outputs without a renderer error. The folder check above establishes selection only.

## Build and checks

- Windows source [84cf532](https://github.com/CipherVaults/FFmpeg-Encoder/commit/84cf532736754c1db479ff6ec988d1712b9e31dc), portable ZIP SHA-256 `eaade0f9e6e72954d148f58f9547b52deaedda48d15338d5fbee0beb6357a42b`. The internal version still reads 0.7.0-beta.2. All 101 extracted files matched the build report. The 573 focused local checks passed.
- The [first hosted run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53194207436) passed on Windows and failed on Ubuntu. The Linux services had discarded progress when updating a draft. Two source checks also expected the earlier Windows inputs. [ca90213](https://github.com/CipherVaults/FFmpeg-Encoder/commit/ca90213ecde84f519c3d5dfbe5d50bca1d74e53c) forwards the shared progress and queue state, preserves historical checks and verifies the exact new inputs. All 154 inputs to the Windows app still matched the tested build.
- The local follow-up passed 18 checks with one Linux-only skip. [Windows and Ubuntu source checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53194959227) passed, including the Linux-only case on Ubuntu. Linux package qualification remains open.

## Continuation

Keep the wider Goal paused. The next useful investigation for Encode is the delay during the initial pass. Use the saved timing evidence first. Keep private paths, logs and personal media local. No need to repeat this library test on unchanged code to prove selection. The [final Windows checklist](2027-01-01_Windows_Beta_2_Release.md#what-remains-before-final-07) still covers long files, independent workspaces, accessibility, another PC, the TS Remux timing miss and release decisions.
