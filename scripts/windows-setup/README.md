# Windows Setup upgrades

The regular Windows x64 app keeps its profile in the installation folder. Updating an installation means replacing known program files while leaving the entire `data` directory in place. The Start menu label changes with each version. The directory and uninstall key stay stable.

## Before building a later version

1. Keep the original installer, its release SHA-256, the canonical LF `payload.sha256.tsv`, and the observed registration and uninstaller hash from an ordinary installation. For a version that actually ships, copy its inventory to `<version>.tsv` in this directory and append its identity to [previous.json](previous.json). Omit the `files` count. Use the `after` record produced by the check below. Review the version, product, payload, icon flag and uninstaller digest against the release receipt. Never take these values from an arbitrary PC during the update.
2. Preserve each older supported entry. The version order, release family, path grammar, inventory digest, manifest uniqueness and comparison with the new app are checked at build time. The original Candidate and published Beta 2 are independent test cases. Bump the installer, application, file version and tests together. Add a regression assertion for the new predecessor. Widening the release family needs a reviewed migration and new tests.
3. If installers for the same application were issued with different uninstallers, explicitly account for **each** observed variant before shipping a successor. Keep the same app inventory and approve only those exact uninstallers. Never infer that two uninstallers are equivalent from the display version. The original private Beta 3 and the corrected installer have different uninstallers.
4. Run `node --test tests/windows-installer.test.cjs tests/windows-setup-update.test.cjs`. On Windows this compiles the transaction with a separate test entry point and an in-memory registration. The release executable has only `check` and `apply` and can never select a test path.
5. Build using [the Windows builder](../build-windows-installer.cjs) with the verified portable report, corresponding source and pinned NSIS ZIP. It uses the Windows x64 .NET Framework 4.x compiler. The app has no new runtime dependencies. Keep the compiler, helper and generated catalog hashes in the receipt. A compiled package still needs the following check.

## Required test on the final Setup bytes

Repeat for the **last published Windows release** and each other supported predecessor, in a fresh offline Windows Sandbox. Use a standard account. Map only a read-only input folder at `C:\UpgradeInputs` and an empty report directory at `C:\UpgradeReports`. Put [Test-Upgrade.ps1](Test-Upgrade.ps1), the builder's `releases.tsv`, the previous installer as `from.exe` and the new installer as `to.exe` in the input folder.

Run the following **in the guest**, using the recorded catalog and package digests from independent build and release records. For a signed build, use the final signed file.

```powershell
& 'C:\UpgradeInputs\Test-Upgrade.ps1' -CatalogSha256 $catalogHash -FromSha256 $publishedSetupHash -ToSha256 $candidateSetupHash
```

Require a fresh `direct-upgrade.json` with `passed`, the exact input hashes, expected `before` and `after` versions and matching `repeated` identity. The test installs the previous release, verifies its files and registration, creates a unique profile record, runs the new Setup directly, verifies the full result and opens Setup again. It never calls an uninstaller. A refusal followed by manual removal fails this test.

Also check the interactive Update and Cancel controls, Retry with the old app open, the new Start menu entry, real saved preferences and history, an interruption, removal, and a clean installation. Preserve any failed runs. A source test, a fresh install, or a manual remove-and-reinstall cannot establish this upgrade path.

## Handling a stop

- **Busy** — finish active work, close FFmpeg Encoder and retry. Setup never closes a running job.
- **Unexpected file, version, link or folder** — keep the existing installation intact and identify the conflict. Never run an uninstall command read from the registry.
- **Interrupted** — keep the program, `data` and sibling `.update` directories together. Run the same Setup again. Recovery checks the recorded release pair and each file it moves. Preserve conflicting files for review if this stops.
- **Older or unrelated app** — the original 0.6 installation and portable copies have independent profiles. A regular 0.7 update must leave them alone. To return to a previous version, back up the profile, remove the current 0.7 build normally and install the verified earlier package. Check data compatibility before recommending a downgrade.
