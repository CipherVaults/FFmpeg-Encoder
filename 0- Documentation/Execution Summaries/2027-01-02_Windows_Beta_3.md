# Windows 0.7 Beta 3 · January 2, 2027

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

## Next checkpoint

Keep the user's exclusions, cut and quality choices through edits and additions. Compare the two Windows shells against the same batch behavior. Finish the desktop design, test the real jobs and qualify the exact offline artifacts. Keep all original performance misses and evidence. Owner acceptance and public release remain separate.
