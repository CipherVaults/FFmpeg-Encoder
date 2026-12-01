FFmpeg Encoder 0.7.0-alpha.1 — regular Windows x64 development candidate

Portable ZIP
Extract the whole ZIP to a new writable folder and run FFmpeg Encoder.exe.
Keep its executable and resources together. It creates a data folder alongside
the executable. A new extraction has its own settings and batch history.

Per-user setup
Setup installs and creates one Start menu entry for FFmpeg Encoder 0.7
Candidate. It uses the current Windows user's Programs folder and does not
change an existing accepted installation. Close the application before removing
or reinstalling it. Use Windows Settings > Apps > Installed apps to remove
FFmpeg Encoder 0.7 Candidate. Removal leaves the data folder in place.
For a reinstall, remove the candidate first and run the chosen setup again.

Getting started
Choose files or a folder in Encode or Remux. Folder selection includes nested
folders only when Include subfolders is selected. Choose the output folder,
prepare and check the actual per-file results before starting. Activity shows
running operations and saved batches. Settings are available from App menu.
The app checks which codecs and routes are available with this computer and
the chosen input. Original files and existing completed outputs are preserved.
Wait for active work and cancellation to finish before closing the app or
removing an input or output drive.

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