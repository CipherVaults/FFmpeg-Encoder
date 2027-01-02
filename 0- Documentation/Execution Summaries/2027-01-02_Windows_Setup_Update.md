# Windows Beta 3 · direct updates from earlier installations [S]

January 2, 2027 · Cairo

**Use the replacement Update installer for private Windows testing.** Dismiss the earlier Setup warning, finish active work, close FFmpeg Encoder and open `FFmpeg-Encoder-0.7.0-beta.3-Update-win32-x64.exe`. Check the displayed installed version, choose **Update**, then open **FFmpeg Encoder 0.7 Beta 3** from Start. Leave the original 0.7 installation and its data directory in place. There is no automatic background download.

## What changed

The [first private Setup](2027-01-02_Windows_Beta_3.md#private-handoff-s) deliberately refused an existing 0.7 registration. Earlier checks established removal and reinstall. That refusal was a usability defect for anyone upgrading directly from the [published Beta 2](https://github.com/CipherVaults/FFmpeg-Encoder/releases/tag/v0.7.0-beta.2). Closing the app alone could never resolve that message.

[Installer source 0394af6](https://github.com/CipherVaults/FFmpeg-Encoder/commit/0394af6192c892e0d7bcd233919020f2a3a1b332) identifies the original 0.7 Candidate and Beta 2 from the installed version, registration, complete manifest and known uninstaller. Setup verifies the installed and incoming files separately. Only changed program files move through a same-volume transaction. The executable comes back last. Setup replaces the Start menu entry and updates the single existing registration. It never executes an older uninstall string. The entire installed profile remains in place.

A busy app gets **Retry** and **Cancel**. A repeat on this Beta 3 verifies the app and exits without replacing it. A failed replacement restores the previous files where possible. For an interruption, keep the application, data and sibling `.update` directories together and rerun this same installer. If the installation is unfamiliar, modified or redirected, retain the files and investigate the specific message. Never clear the folder to force an update.

## Exact package

| Item | Identity |
| --- | --- |
| Replacement Setup, Windows x64 | 142,279,117 bytes · `6bad0f92f46a5efd13e688adcd1ac6cfeb2d4e4561b774c6d55fa88e3b633244` |
| App source | [9cf9b26](https://github.com/CipherVaults/FFmpeg-Encoder/commit/9cf9b2644e6f270eee1ff43c5bda6b7a3bae7653) · unchanged |
| App inventory, 101 files | 496,381,373 bytes · `cbeb13c250f2cd7e27a7e946dd9fd1b86002776b3d5d8f9f30586ac50c48b4e4` |
| Unchanged portable ZIP | `c34b954fcbbebc37edd93649afa847fbffa605f87915e913537ed454e1b805f9` |
| Corrected Setup's installed uninstaller | `ac3c46ba0f24a637dc6977216109a15b3194fdc55df3fa5263b4c660b4c77845` |
| First private Setup's uninstaller | `bdbb4525d094990322f272ab3b444198222f6b67fc2c50bf0070ed835ffad84b` |
| Private update bundle checksum list | `25fe6d90695e67324df073ccc6b814f21f1e10a433d1d133d66dda02d04908d9` |

The new handoff contains the updater, instructions, rollback installer, screen evidence, exact sources and notices. The original handoff and its checksums remain historical evidence. Use its portable ZIP as before. The first Setup executable is superseded. Both Windows packages are unsigned. The project has no new tag or public release. The host was checked read-only against the 101 original Beta 2 files without opening the owner's profile. All install and removal tests used disposable guests.

## Evidence

- The reusable [offline upgrade test](../../scripts/windows-setup/Test-Upgrade.ps1) installed the released Beta 2, applied this exact Setup with no removal step, checked all files and the profile marker, then reopened Setup successfully. The receipt SHA-256 is `59f07d473fa56235378b9de364e748e74208e86c24ecc59defb725222ba9cbb1`.
- A second offline guest ran the interactive lifecycle under a standard account. Retry left the live Beta 2 running. After the app closed, Cancel kept the existing registration, shortcut, profile and all 101 files intact. The ordinary update prompt appeared at 1.54 s and Completed at 17.42 s from Setup launch in that guest. Timings include automated button observation.
- All **43 test profile files** matched by path and SHA-256 immediately after the update. Beta 3 opened from the new Start shortcut, reported FFmpeg and FFprobe 9.1, completed CPU H.264 startup checks and closed normally. The prior preferences and a real closed session record still matched. No new encode was needed for this installer-only change.
- An unrecognized extra file, a modified file, a simulated later registration and an unrelated shortcut each stopped Setup and survived. Recovery succeeded on a constructed interrupted directory with the executable absent and replacement files partly in place. This exercise covers that interruption point. A physical power failure was not tested.
- The original 0.7 Candidate upgraded directly. A separate 0.6 install retained its registration, shortcut, 80 files and profile marker. Removal preserved the 0.7 data. A fresh install into the retained profile and subsequent removal preserved a user file, and Setup refused the occupied location.
- The complete interactive receipt SHA-256 is `e3d7f25c2d7bae6daf132e79aefc53d269daa2fe1b4dab93387103bbd9777666`. Two earlier attempts stay failed. One clicked Close while it was disabled. The other tried to read the filename of a process that had already exited. The corrected observers wait for a stable Completed page and check process lifetime.
- All eight focused installer checks passed locally, including Windows transaction tests with injected failures. The selected local source run passed 701 shared checks plus four focused checks. [GitHub Actions run 53287375307](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/53287375307) passed on Windows and Ubuntu. Only the Windows job compiles and exercises the transaction fixture.

## Future release gate

Follow the [Windows Setup procedure](../../scripts/windows-setup/README.md). Retain the last shipped installer, inventory and uninstaller hash. Every supported predecessor must upgrade directly to the exact next Setup in a clean guest. Repeat Setup, check profile preservation and launch from Start. Provide a separate verified migration before extending the family beyond regular 0.7. Run the package test again after signing or any rebuild. GitHub source checks alone cannot qualify the distributed installer.

The [remaining Windows decisions](2027-01-02_Windows_Beta_3.md#decision-before-final-windows-07) still apply. Beta 2 remains public. Owner acceptance, publication and the later Linux work remain separate.
