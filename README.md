<p align="center"><img src="https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/assets/logo-gauge-2026-11-14/gauge-win-midtone-128.png" width="76" alt="FFmpeg Encoder"></p>

# FFmpeg Encoder

**Make videos smaller or change their container on your Windows PC.** Choose files, check what will happen to each one, and start the batch. The app runs FFmpeg locally. Your footage stays on your computer.

## Windows x64 · 0.7 Beta 2

**[Download the installer](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/FFmpeg-Encoder-0.7.0-beta.2-Setup-win32-x64.exe)** · **[Download the portable ZIP](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/FFmpeg-Encoder-0.7.0-beta.2-win32-x64.zip)** · [Full patch notes](https://github.com/CipherVaults/FFmpeg-Encoder/releases/tag/v0.7.0-beta.2) · [SHA-256 checksums](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/SHA256SUMS.txt)

Beta 2 is the current recommended Windows release. It includes FFmpeg and FFprobe 9.1. The builds are unsigned, so Windows may show an unknown publisher warning. Check the download against the published checksum before running it. Final 0.7 is still in development.

![The Windows Beta 2 Encode monitor shows the current recording, source and output dimensions, AV1 settings, progress, speed, FPS, sizes and time](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/encode-monitor.png)

### Which download should I use?

| If you want to… | What to do |
| --- | --- |
| Install once and use the Start menu | Run **[Windows Setup](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/FFmpeg-Encoder-0.7.0-beta.2-Setup-win32-x64.exe)** for your account. Open **FFmpeg Encoder 0.7 Beta 2** from Start. |
| Replace an installed 0.7 Candidate | Finish any jobs, close the app and back up its `data` folder. Uninstall **FFmpeg Encoder 0.7 Candidate** through Windows Installed apps, then run Setup. The new app uses the same 0.7 data folder. Version 0.6 has a separate profile. |
| Keep a separate portable copy | Extract the **[whole ZIP](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/FFmpeg-Encoder-0.7.0-beta.2-win32-x64.zip)** into a new writable folder. Open **FFmpeg Encoder.exe** there. Keep the files together. Its settings and history live in the adjacent `data` folder. |

### Choose your workflow

| | |
| --- | --- |
| **Encode** | Choose H.264, H.265 (HEVC) or AV1. Keep the original resolution or set a 2160p, 1440p, 1080p or 720p limit. Review the files before starting. |
| **Remux** | Copy compatible streams into MKV, MP4 or MOV without re-encoding. Choose the destination and target container to start inspection. The app explains which files need a decision and which it cannot copy safely. |
| **Activity** | Follow running jobs and reopen saved results. See the file names, settings, time taken and size change, then set up the next batch. |

For a first encode, add a short SDR clip and choose a separate output folder. Pick a CPU profile and **Keep source**, then choose **Inspect files**. Review the output name, check the files you want, and choose **Start selected files**. Play the result before starting a large batch.

**Select all eligible** includes compatible earlier outputs. It leaves blocked files and existing destinations protected. Re-encoding can reduce quality. To change only the container, try Remux first.

### Quality controls where you use them

On a compatible NVIDIA Ada or Blackwell GPU, choose **AV1 · NVIDIA → Archive Quality** in **Encode settings**. Try **Detail 30**, **Balanced 32** or **Smaller 36** on a short sample. Lower CQ generally retains more detail and takes more space. You can still edit the preset and CQ directly, or open **Advanced** to inspect the exact options.

![Compact Encode settings with output resolution, Archive Quality, three editable AV1 starting points and Advanced](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/encode-archive.png)

### See what changed

The running view separates current file size from the final estimate. Once the app verifies and saves the output, the result shows actual sizes and elapsed time. Choose **Set up a new batch** to return to your folders and settings.

![A completed three-file AV1 test batch with file-by-file results and a button to start another batch](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/batch-result.png)

*This example uses three short test recordings. Compression and speed depend on your footage, hardware and settings.*

<details>
<summary><b>Appearance and languages · Light and Classic screenshots</b></summary>

Use **App menu → App Settings** to choose Graphite, Light or Classic, adjust the interface size, and set defaults for future jobs. The interface supports English, Arabic, Spanish, French, German, Brazilian Portuguese, Simplified Chinese and Japanese.

![App Settings in Light with theme, language, interface size and defaults for future batches](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/light-settings.png)

![The live monitor in Classic with a right-to-left Arabic interface](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/classic-arabic.png)

</details>

<details>
<summary><b>How to check your installed version</b></summary>

Open **App menu → About** for the app and engine versions, technical details, credits and notices.

![About on the installed Windows build showing 0.7.0-beta.2 and both 9.1 engines](https://raw.githubusercontent.com/CipherVaults/FFmpeg-Encoder/v0.7.0-beta.2/docs/readme/beta-2/about.png)

</details>

## Compatibility and source

- **Windows x64, SDR video.** Support depends on the actual tracks and timing. Hardware profiles require a compatible device and driver. AMD and Intel options remain experimental. See [known limits and verification](https://github.com/CipherVaults/FFmpeg-Encoder/releases/tag/v0.7.0-beta.2) before a large batch.
- **App source.** Use the [Beta 2 tag](https://github.com/CipherVaults/FFmpeg-Encoder/tree/v0.7.0-beta.2) and [changelog](https://github.com/CipherVaults/FFmpeg-Encoder/blob/v0.7.0-beta.2/CHANGELOG.md) to match this download. Development branches can differ from the release. [Previous Windows releases](https://github.com/CipherVaults/FFmpeg-Encoder/releases) · [Earlier Linux development notes](https://github.com/CipherVaults/FFmpeg-Encoder/blob/e4c4e3ba6cee884fcfabd8721647a22713a3f076/README.md).
- **Engine source.** The [Windows engine manifest](https://github.com/CipherVaults/FFmpeg-Encoder/blob/v0.7.0-beta.2/resources/regular-windows-engine-manifest.json) lists the FFmpeg 9.1 build as GPL-3.0-or-later. [Download the matching source and build materials](https://github.com/CipherVaults/FFmpeg-Encoder/releases/download/v0.7.0-beta.2/windows-regular-ffmpeg-9.1-source-faea502a4add-complete.zip). The Windows downloads include third-party notices in `resources/third-party`. The engine license is separate from the app.
- **Feedback.** Include the app version, Windows version, chosen profile, the input and output formats and the exact message. Remove private names and paths from logs and screenshots. [Project portfolio](https://ahmed-selected-work.ahmedessam5500.chatgpt.site/)
