FFmpeg Encoder 0.7.0-beta.3 — Private Windows x64 candidate

Getting started
Extract the entire ZIP into a fresh writable folder and open FFmpeg Encoder.exe.
Keep the executable and its resources together. Settings and batch history
live in the data folder beside the executable. An isolated portable folder
leaves the installed 0.7 Beta 2 and its saved settings alone. Close one build
before opening another. Use the portable copy first if you are trying Beta 3.

Encode
Choose a folder or add files. Choose a destination. One background check
selects eligible videos, including earlier conversions. To exclude a file,
clear its checkbox. Select a name to see the source, set the range or adjust
audio. Filters do not clear selections. Review before Start. Existing output
names are protected. Keep source is the default. Size limits only reduce
larger video on supported combinations.

On a supported NVIDIA device use Ada / Blackwell beside the encoder. AV1
offers Detail 30, Balanced 32 and Smaller 36. H.265 starts at CQ 29 and
H.264 at CQ 28 in this mode. Fine detail can cost time. Actual file size
varies by scene. Switch off to restore Standard. Each mode remembers the
preset and quality separately. Expert shows the exact video options.

Activity shows current work and saved results. During a batch, estimated
numbers are provisional. Only confirmed saves count. Size comparisons exclude
trims and files without both measurements. New batch returns to setup.
If a save is uncertain, inspect the destination before trying again and keep
all working copies. Let cancellation finish before removing a drive.

Remux
Choose a target container and folders to copy supported streams without
re-encoding. A timing shift or removed track requires your explicit choice.
Use separate destinations for simultaneous jobs. Open Settings to change
the theme, language, interface size or defaults. The app menu has Help
and About. Review any diagnostic export locally before sharing it.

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