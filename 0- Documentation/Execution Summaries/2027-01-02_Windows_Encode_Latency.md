# Windows Encode · faster inspection for large folders

January 2, 2027 · Cairo · tests on January 1–2

The Windows preview [3114488](https://github.com/CipherVaults/FFmpeg-Encoder/commit/3114488ab3b2703f481fbcdc35efbe5ca541ad03) automatically selected **461 of 461** videos in **1 min 47 s** using the Windows folder dialogs. The [earlier preview](2027-01-01_Windows_Encode_Intake.md) took **6 min 40 s** with the same 408 saved inspections. All 461 decisions and all 461 saved inspection records matched. The installed and published [Windows Beta 2](2027-01-01_Windows_Beta_2_Release.md) remains unchanged.

## Where the wait came from

The earlier run performed one inspection. The 105 results from position 21 through 125 were all cache hits, yet they took 312.943 s. Across the entire run, 56 gaps over three seconds between logged results accounted for 303.394 s. Every one ended on a cache hit. In the new run, the same interval took 9.772 s. No gap exceeded 1.867 s.

A cache hit saves the media probe. The app still checks the source identity and sample fingerprint, reads the cached record, checks eligibility and writes diagnostics. The old interface also exposed hundreds of disabled rows at once and repeatedly rewrote unchanged controls. That work became especially expensive when Windows requested the accessibility tree. In the controlled accessibility comparison, file list mutation notifications fell from 6,752,492 to 31,464. Sampled delays on the main thread fell from 176.422 s to 13.812 s. These figures describe overlapping work. They cannot account for every second in the original run.

## What changed

- The list fills as decisions arrive. Progress tracks the completed count against the folder total. At Ready the full list is available. File editors keep their drafts and attach to the dialog when needed. Unchanged rows and a closed selection review no longer need repeated rebuilding during inspection.
- For 100 or more files, new Encode progress reaches the window up to four times per second. While waiting on the same files, a slower update keeps the status live. Completion bypasses the limit.
- Independent filesystem metadata reads for diagnostic storage and cache retention run in groups of up to 16. Every entry is still checked. A failed group settles before a later operation proceeds.
- The two media workers, fingerprint coverage, metadata and decoded-frame checks, source and destination protections, retention limits and checks at Start stay in place. No system accessibility setting changed.

## Actual Windows measurements

Both packages used the same folder with subfolders, separate empty destinations, isolated profiles and H.265 NVIDIA p7 CQ 29. The old package was [84cf532](https://github.com/CipherVaults/FFmpeg-Encoder/commit/84cf532736754c1db479ff6ec988d1712b9e31dc). Each 408-record profile started with copies of the same records.

| Test | Earlier preview | Updated preview | Time saved |
| --- | ---: | ---: | ---: |
| Windows folder dialogs, 408 cached | 399.863 s | 107.336 s | 73% |
| Controlled app, 408 cached | 69.427 s | 49.320 s | 29% |
| Controlled app with accessibility active, 408 cached | 243.858 s | 63.432 s | 74% |
| Controlled app, 461 cached | — | 26.965 s | Zero media probes |

The first row uses the app’s preparation start and finish events after the two folder choices. The controlled runs supplied folder choices to the packaged app, timed the output-folder click through the first observation of an enabled, visible Start button and counted real probes. The harness polled every 260 ms. Rows are individual observations. Disk caching, instrumentation and machine load vary. Compare within a row. No timing here is a guarantee for another PC.

## Correctness and limits

- Every updated run recorded one completed preparation and 461 unique file decisions. The same paths, statuses, summaries and inspection cache contents matched the earlier complete run. With 408 cached, the controlled builds still launched 212 probes. In the updated runs each of the 53 missing records had one metadata probe and three decoded-frame windows. The 461-record control launched zero.
- The real Windows dialogs led to 461 automatically selected and ready, including 244 confirmed previous outputs and the same 53 filename-only matches. The Previous outputs filter kept the 164 hidden selections. Details showed the correct origin and media data for both an original and a possible previous output. Switching to Standard and back to NVIDIA Ada/Blackwell took 1.055 s and 1.316 s. Both edits reused the inspection. No additional file inspection event or cache change occurred.
- No encode was started. Destinations stayed empty. The before and after inventories of all 468 source files and 46 directories matched by name, size, file ID and timestamps. Seven files inside protected working directories remained excluded. The byte comparison above applies to inspection records. Source video contents were never hashed in full for this check.
- The first focused run passed 637 of 638. The preference-drain test exceeded its one-second deadline under concurrent load. It passed alone in 80 ms and the unchanged suite passed **638/638** at test concurrency three. The deadline stayed intact. The [Windows and Ubuntu source checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53205181389) also passed. Linux package qualification and a full Narrator review remain separate.
- The local portable still carries version 0.7.0-beta.2. Its ZIP SHA-256 is `3373223bf13a0cf8c591b7514fc3ad7b6d8ce28043003f817abafecf466c8848`. All 101 extracted files matched the build report. Keep private profiles, host logs and cancelled experiments local.

The focused check is complete. Keep the wider Goal paused. The remaining fully cached time includes file identity checks and durable diagnostics. Any further speed work should measure those costs separately and preserve the same evidence and safety checks. The [final Windows checklist](2027-01-01_Windows_Beta_2_Release.md#what-remains-before-final-07) still applies.
