FFmpeg Encoder 0.7.0-beta.2 — Windows x64 portable preview

Getting started
Extract the entire ZIP into a new writable folder and open FFmpeg Encoder.exe.
Keep the executable and its resources together. Settings and batch history
live in the data folder beside the executable. This preview leaves the
installed 0.7 Candidate and its saved settings alone.

Encode
Add files or choose a folder. Include subfolders is optional. Choose your
output folder and profile, then inspect the files. Review the selection and
the output names before starting. Existing files are preserved.

With a compatible NVIDIA GPU, select AV1 and Archive Quality in Encode
settings. Detail (CQ 30) is the starting point. Try Balanced (32) for a
smaller archive, or Smaller (36) when space matters more than fine detail.
Compare a short sample from your own footage. These are starting points,
and the results depend on the scene. Preset and CQ stay editable. Advanced
encoding shows the exact video options. To remove the extra Archive options
and keep those two values, choose Standard. Tested Default resets the profile.

While encoding, the monitor shows the current file, source, output settings
and measurements. The final size is an estimate until the file is saved.
Use Set up a new batch to return to the folders, files and settings.

Other tools
Remux checks files automatically when you choose a source and destination.
Activity shows running operations and saved batches. Use App menu to change
interface size, theme, language or defaults, or to see Help and About.
Allow jobs and cancellations to finish before removing a drive.

Bundled engines and notices
Electron 44.7.0 and FFmpeg/ffprobe 9.1 are included. No global Node, FFmpeg or
Internet access is required to run the packaged app. Hardware acceleration
requires a compatible GPU and driver, with route-specific capability checks.

  LICENSE and LICENSES.chromium.html — Electron and Chromium notices
  resources/binary-manifest.json — exact Windows engine pair and source pin
  resources/third-party/ — FFmpeg, codec libraries and toolchain notices
  app.asar assets/app-icon — artwork attribution and license

The manifest identifies the matching FFmpeg corresponding-source ZIP, supplied
separately with the authorized candidate handoff. This package is unsigned.
Qualification and release acceptance are recorded separately.