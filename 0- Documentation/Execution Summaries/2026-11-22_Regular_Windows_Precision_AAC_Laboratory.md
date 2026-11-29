# Measure Windows precision AAC range clocks

The rebuilt Windows FFmpeg 9.1 pair produced explicit terminal AAC
discard padding for both measured layouts in Matroska. The decoded
span matched the exact selected PCM sample count in all four cases.
This is laboratory evidence from the canonical H.265 CPU slow CRF 25
range builder. No application Start, publication or production
qualification occurred.

The inputs were generated three-second, zero-origin H.264/PCM MOVs.
Video was 1280×720, progressive limited BT.709 at 30 fps. The two PCM source layouts were
48 kHz mono and 44.1 kHz stereo. The AAC outputs used their layout
defaults of 128 and 320 kb/s, respectively. The checks used off-grid middle and
source-end cuts and independent complete frame and audio decodes.
Each channel passed the bounded zero-lag signal comparison. That
comparison tests alignment after lossy AAC encoding.

| Source audio | Range (µs) | Selected and decoded samples | Signalled terminal discard (samples) | Video frames | Native duration (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 44,100 Hz stereo | 1113371–2073917 | 42,360 | 648 | 29 | 986 |
| 44,100 Hz stereo | 2177311–3000000 | 36,280 | 584 | 24 | 846 |
| 48,000 Hz mono | 1113371–2073917 | 46,107 | 997 | 29 | 986 |
| 48,000 Hz mono | 2177311–3000000 | 39,489 | 447 | 24 | 844 |

The one priming unit remains 1,024 samples. Native CodecDelay was
23,219,955 ns at 44.1 kHz and 21,333,333 ns at 48 kHz. The independent
native read and FFprobe terminal side data matched the derived
discard. Complete decoded audio already excluded the priming and
terminal discard. The decoder did not need another subtraction.
The 44.1 kHz near-end cut begins at PCM sample 96,020. Its common
quantized audio origin is tick 96,019. Keeping those values
separate preserves the half-open range.

| Run | Report SHA-256 | Outcome |
| --- | --- | --- |
| `946a1a2e-f684-446c-801a-3593910c5683` | `63b2ca46cb938218be5a4deda3a76f6db38d3eeb30ebd5c79c5389c922485046` | Retained fixture argument failure. One child closed. |
| `290c6a12-d760-4be7-b290-fbb9c9d2da5e` | `ada0c8d909aaaacf13f8592a9e58a57db3849f311ed19a4e6cc7e9c86ec6766d` | Retained mismatch with the earlier unstated-tail assumption. Ten children closed. |
| `a2e5ef19-647f-4a2c-90ff-508a5eb09041` | `f4f2ec774ee089fec70e119d791dd1c5a52e4bcf24b986c3fa872080cfde8295` | Readback of saved source and first output. Eight children closed and no encode. |
| `c38c5ef3-0e2f-428d-ad66-0bd7c61faf3f` | `769b9bf6367d9b4be017d3f780b9d6f87d3d4b938f07d6afbc29bf10b8be2d8d` | Four cases checked. Three new direct encodes and one recovered output. 28 children closed. |

The final receipt imported the first source and output by full
identity from the retained attempt and kept those originals in
place. It generated one separate mono input and wrote three new
outputs under the owned test namespace. All 28 children closed
serially and the lease was released. The engine was the rebuilt
ordered pair
`faea502a4addd1dde4b74f1a63ae454d3615c7c04fac7d9b20b85a77c74b5590`.

Independent saved-output inspection confirmed both source hashes, all
four output hashes, the physical AAC block payloads and video frame
timestamps, exact discard arithmetic and all 28 child closures.
The controlled run passed 120 checks. Its receipt SHA-256 is
`79f4386b54a3ee8c12696e7e68d9c8e3810e6512d668431bf50c4d5c9844dbdb`.

Continue with a separately bound Windows production representation
that verifies native discard, exact sample count, packet order and
complete decoded timeline before publication. The prior Linux
unstated-tail model remains historical evidence for its exact
runtime. A new Windows family needs fresh default-service
holdouts and refusals. This proof covers the two PCM input layouts,
not existing AAC input, longer files or GPU encoding.

## Windows default service

The regular Windows factory now qualifies the explicit-discard AAC
clock on the rebuilt pair. The source gate is the measured three-second
1280×720 30 fps progressive BT.709 H.264 High QuickTime source with one
zero-origin PCM track, up to 8 MiB. The measured CPU H.265 slow CRF 25
plan keeps the source resolution and uses the layout-default bitrate.
The verifier requires a range of at least half a second within that
source. It checks the native clock, AAC track, every ordered coded and
decoded unit, explicit priming and terminal discard, complete decoded
PCM byte count and the independently observed video and audio clocks.
Pre-encoder telemetry independently binds the selected inputs.

| Fresh output AAC layout | Exact selected and decoded samples | Terminal discard (samples) | Video frames |
| --- | ---: | ---: | ---: |
| 44,100 Hz stereo | 40,929 | 31 | 27 |
| 48,000 Hz mono | 38,439 | 473 | 24 |
| 48,000 Hz mono | 32,768 | 0 | 21 |

The zero-tail holdout used an exact 32,768-sample interval and verified
zero declared discard samples. The fixed one-millisecond Matroska
clock cannot express a positive terminal span for the paired
one-extra-sample input. Prepare refused that range with the specific
clock reason. A custom 160 kb/s request also refused before Start.
Both rejected Start attempts spawned zero children.

| Run | Report SHA-256 | Outcome |
| --- | --- | --- |
| `005a3a13-12a4-4ec3-8526-6b6ab41ff549` | `553f9dc4a6db553be6f6635f278eed2176a49adb427a0e533c3163e248b22396` | Retained first service attempt. The PCM sink had no final byte-count accessor. |
| `6822d578-d758-4f1b-91a1-e5f7bcf8973c` | `ccaa8d79fe35dc83b8b0112c7d8fb5dd031a43807098f35f681a51e5418feddf` | Prospective service published two holdouts. 33 children closed. |
| `2a2ac4db-d4a2-4c78-bdba-16920f89112c` | `e29d9d4439b3829b277c4236dc556c5db36283daeb41fe963cd011afb82591da` | Initial default service published three. 48 children closed. |
| `028cc1a3-d496-4cd7-b3a0-a88a412ffb06` | `e2495e50afcce2d23bcec979c6dbf8d3176b8449bc85d24eb869beb238ae99d9` | Default service published three, with the specific range-clock refusal. 48 children closed. |
| `5a7990fb-2693-4bf8-b92a-db895cb77b1d` | `3acfbc878b4b232e0686fd19a398b8ca230adc03ce1a4ecd66d2df2e1f722e40` | Final-byte default service published three, with the AAC-specific receipt scope. 48 children closed and the lease was released. |

The exact-byte controlled regression run `q2f-windows-discard-close`
passed all 405 checks with exit code zero. Receipt SHA-256
`eb4b37b4c7f682252d76e0f78676dbf44b8b29f2f9862e1b756ab5a2b9423be2`. Three independent Windows-host checks passed for
Linux source and package inventory integrity. Native Linux execution
remains pending. The November 27 re-entry matched the current service
and test files to both saved receipts.

The exact Windows Encode policy is
`encode-windows-9.1-v2:2026-11-22:cpu-resize-and-explicit-aac-discard`.
The two Windows precision-FLAC resize families keep their prior
source and evidence budgets. The existing Linux implicit-tail AAC
policy retains its own exact runtime records. The current Linux
source/package inventory includes the shared module, with 165 current
source pins and 97 preserved historical producer pins.

## Check physical NVIDIA precision AAC on regular Windows 9.1

November 29, 2026 Cairo. The RTX 5060 and driver 621.40 were observed before and after two bounded NVENC encodes on the verified Windows 9.1 pair. The exact main runtime observer supplied the adapter UUID, driver and `FFmpeg9.1` pair identity. Use the current device tuple. The earlier 621.01 and 621.14 cells remain historical. The repository's two pinned synthetic H.264/AAC inputs were copied to fresh F: scratch and rehashed before and after. They used the original Q2a 48 kHz stereo AAC-LC source, HEVC NVIDIA p5/CQ 25, Matroska and layout-default 320 kb/s Precision AAC.

| Retained source and selected range | Retained pictures | Selected and decoded samples per channel | Coded and decoded audio frames | Native terminal discard |
| --- | ---: | ---: | ---: | ---: |
| E, 31 s 1080p30 MOV, 1.013–2.787 s, resized to 720p | 53 | 85,152 each | 85 / 84 | 864 samples, 18 ms |
| A, 10 s 1080p30 MP4, 0–0.500 s, source resolution | 15 | 24,000 each | 25 / 24 | 576 samples, 12 ms |

Both raw encoders closed and retained sealed output. The legacy collector stopped both cases at `OPERATION_EVIDENCE_AAC_ALIGNMENT` because its earlier runtime policy expected zero terminal discard. The laboratory remains FAILED. The independent PCM decodes matched sample counts and the frozen channel checks, including all 20 measured lag winners at zero. Fresh read-only FFprobe output and the existing native clock reader corroborated each packet, decoded frame, terminal decoded length and retained discard on the same held bytes. The stages carry 1,024 priming samples and a native 21,333,333 ns codec delay on a 1 ms clock. The last native block durations were 3 ms and 9 ms respectively. Complete source evidence covers all 930 and 300 source frames and all 1,488,000 and 480,000 decoded source audio samples with no gaps.

The pre-catalog campaign `1d343096` kept 26 closed media children and five separately counted device checks, plus the main runtime observations. Its report SHA-256 is `13be16cd282879709714c7d6ac97bb261188341511f0235ea4e0d74f7374ce73`. The held-stage read-only successor `b0440cff` had four closed FFprobe children and report SHA-256 `6e2919c7ec772bd9d54d5cbfe364fda36095ee964e72afe56c99a5bc9507c617`. Both leases released and neither run accepted an application Start or published an output. An independent audit rehashed both sources, both stages, all four PCM captures, and the current 122 module pins. The stages and both receipts remain in their own F: test directories.

The 9.1 source needs its own measured AAC-from-AAC contract. Keep the legacy zero-discard clock and the existing CPU PCM source tuples. The family selector still expects a 9.0.2 label for NVIDIA, while the live observer reports 9.1 for this exact pair. Bind any prospective family to the exact current device and runtime, require complete AAC source continuity and exact selected versus decoded counts, and join the explicit native timing to the current validation. Complete prospective and normal-service checks are still required before any default eligibility. The other historical source shapes and specialized NVIDIA cells retain separate qualification requirements.

## Qualify short NVIDIA Precision AAC in the regular service

November 29, 2026 Cairo. Current Windows Encode catalog v4 adds a distinct NVIDIA source family and explicit native discard clock for the verified Windows 9.1 pair. The cell binds driver 621.40 and a SHA-256 commitment to the observed adapter. Main derives the commitment from a fresh observation at selection and separately rechecks the paired runtime and live device at Start, on owned child boundaries and before publication. The raw adapter identifier stays out of the catalog, selection results and shared records. The reported profile was measured by the regular capability provider on the same hardware.

The cell covers HEVC NVIDIA p5/CQ 25 and the measured 1080p30 SDR H.264 High MP4 and MOV shape. It requires one original 48 kHz AAC-LC stereo stream with the measured audio and video ticks, exact matching 10–31 second source extents, and a 0.5–3 second range to source resolution or 720p Matroska using layout-default Precision AAC at 320 kb/s. Main checks the complete frame and audio timeline, exact adjacent source audio samples, selected count, priming, packet and frame clocks, and physical terminal discard including the native last-block duration when discard is present. The separate CPU PCM clock and the legacy implicit-tail clock retain their earlier criteria. There is no change to the established Encode defaults or recipes.

| Service case | Requested range | Matched video frames | Selected and decoded samples per channel | Terminal discard |
| --- | --- | ---: | ---: | ---: |
| E, prospective 1080p → 720p | 1.013–2.787 s | 53 | 85,152 | 864 samples |
| A, prospective Keep Source | 0–0.500 s | 15 | 24,000 | 576 samples |
| E, first default holdout 1080p → 720p | 1.113721–2.643531 s | 46 | 73,431 | 297 samples |
| A, first default holdout Keep Source | 0.225–0.890 s | 20 | 31,920 | 848 samples |
| E, final default 3-second boundary 1080p → 720p | 10–13 s | 90 | 144,000 | 384 samples |
| A, final default zero-tail boundary Keep Source | 0.500–1.524 s | 31 | 49,152 | 0 samples |

Each run first refused a 3.001-second draft and rejected its Start with an empty destination. The two valid jobs then published through the regular service and matched independent PCM signal, counts and video decode. The final default held bytes matched all 122 module pins. The actual ordinary service factory received only runtime and state folder for both default campaigns. The earlier injected run supplied the full endpoint and interior evidence used by the final catalog, together with separate native discard corroboration. Each controlled run closed 84 tracked runtime children and six separately logged read-only calls. The diagnostics completed and all shared leases released. The first pre-catalog legacy refusal remains FAILED.

| Windows 9.1 service receipt | Factory | Receipt SHA-256 |
| --- | --- | --- |
| `f09bcc65` | Prospective cell | `790abfed7736b00a87d06a41733beea5c8f57f3677950fa91b8d5ed70a692a85` |
| `e3204718` | First default holdouts | `22e78dcdb8d3ab6b7f7d8a53a71d2655ed2d8d2ef2e68eafff5b1339735b4de5` |
| `87b831d1` | Final default bounds | `38375cf0c5dde9a8e3883691413cdbd66fa4e8f9309d0889765f5fc9530e4088` |

All 283 final affected local tests passed. The new controls reject wrong live adapter or driver, a mismatched clock, a one-sample source gap or overlap, and a wrong physical terminal-block duration. Three Linux current-source and inert package checks also passed with the 97 historical pins preserved. The local log SHA-256 is `b3fcab81e493e7fc3ee03d6e47a32abc4cb58b9a0efd29cb141d19503893aa2d`.

Current production support is the short 1080p30 9.1 cell. B, C, D and D-keep have independent native source custody and exact selection arithmetic. Their original ranges are 7.987, 30, 29.987 and 29.987 seconds. Each exceeds the 3-second selected-audio and 4-second stored-duration limits of the short cell. Those longer shapes, the other specialized cells, and a different driver or GPU still need their own evidence before default admission.

## Measure the original longer Q2a windows on Windows 9.1

The isolated pre-catalog laboratory `c36e2e55` measured the four remaining original Q2a cases on the same verified NVIDIA pair and device. Three private trial module copies admitted at most 30 seconds of selected AAC and at most 31,000 stored Matroska ticks while preserving the same source clock checks, exact output sample count, native block validation and endpoint tolerances. The production short-family limits remain unchanged.

| Laboratory shape | Selected interval | Pictures | Exact selected and decoded samples per channel | Terminal discard | Physical Matroska duration |
| --- | --- | ---: | ---: | ---: | ---: |
| B, 8 s 720p30 QuickTime Keep Source | 0–7.987 s | 240 | 383,376 | 624 samples | 8,008 ms |
| C, 32 s 720p60 MP4 Keep Source | 2–32 s | 1,800 | 1,440,000 | 768 samples | 30,021 ms |
| D, 120 s 1080p60 QuickTime to 720p | 90.013–120 s | 1,799 | 1,439,376 | 368 samples | 30,008 ms |
| D-keep, same 120 s source at source resolution | 90.013–120 s | 1,799 | 1,439,376 | 368 samples | 30,008 ms |

All four had complete source and output timing, matching independent signal measurements, native AAC clock and output validation. Independent readback rehashed 28 owned files, including the four source/stage pairs, eight PCM files and 12 collection spools. All 58 tracked media calls and nine device query calls closed. The lease released with zero application Starts or publications. Report SHA-256 `4f3525af8a2b497a281d8852b9bea8242df8bf4d7485f204a4a333d687b693b4`. These are pre-catalog results. The next check is a distinct original-shape family through prospective and normal service.

## Qualify long NVIDIA Precision AAC in the regular service

The current 9.1 Windows service now has a separate longer NVIDIA policy for the measured RTX 5060 on driver 621.40. It requires progressive H.264 High, BT.709 limited SDR, complete zero-based video and stereo AAC-LC source clocks, and one of the measured shapes: 8-second 720p30 QuickTime MOV, 32-second 720p60 ISO MP4, or 120-second 1080p60 QuickTime MOV. The 0.5–30 second selection keeps source geometry or reduces the measured 1080p60 input to 720p. Precision AAC uses the existing layout default at 320 kb/s. The established short catalog keeps its three-second interval, and PCM admission stays separate.

The prospective catalog used the current normal application service and original B, C, D and D-keep selections. All four successful saves verified 240, 1,800, 1,799 and 1,799 kept frames and 383,376, 1,440,000, 1,439,376 and 1,439,376 selected and decoded samples per channel. Current factory holdouts used only `runtime` and `stateDir`. Every range differed from its matching prospective run.

| Default holdout | Range in seconds | Video frames | Decoded audio samples per channel | Terminal discard samples | Native duration in ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 720p30 MOV, Keep Source | 0–7.939800 | 239 | 381,111 | 841 | 7,966 |
| 720p60 MP4, Keep Source | 2.133333–32 | 1,792 | 1,433,600 | 0 | 29,887 |
| 1080p60 MOV, save 720p | 90.015000–119.936000 | 1,796 | 1,436,208 | 464 | 29,942 |
| 1080p60 MOV, Keep Source | 90.028000–119.999000 | 1,798 | 1,438,608 | 112 | 29,992 |

Each receipt ties the complete source video and audio decode to its retained interval, independently compares every kept presentation timestamp, and checks the native AAC priming, terminal block and discard with exact sample counts. Both D controls retained evidence for all 7,200 source frames and 5,760,000 source samples per channel. In each service run the extra 1 µs beyond EOF and 1 µs above the 30-second range limit were refused before Start and left the destination empty. Source hashes matched before and after, with all artifacts allocated in approved project test scratch.

- Prospective `aa7a1f8e-abda-44c7-8867-3eac30d9febd`, report SHA-256 `65620213740e49f760265fa0f0298d0ee7e812883e8f9992caedba951c292770`.
- Default `5013a6d6-823a-441e-afcf-4b6e9eb5c261`, report SHA-256 `de675fff496e2c99051b26c902bfbd973678ec079a97d846f6dbeb6c7bf5915a`.
- Each run accepted four Starts, published four outputs, closed 118 tracked children and ten read-only calls, and released the media lease. Checked the exact provider pins and diagnostic closure against retained files.
- Final 210 affected checks passed, log SHA-256 `7b4209bb686c7dde7f657a8712a8f87a951b066b8b87bee334088a845dfbab75`. Three separate current source, relocated app and inert Linux plan checks passed, log SHA-256 `60adb7f75888c8a92dcbc1ec9ced04cadd8faecb186b5351231460e707fca3ca`. The older 97 Linux pins remain historical.

The catalog applies to these source and driver shapes. Wider source coverage, the distinct NVIDIA Full-copy and precision-FLAC families, Linux product qualification, and final packaging are pending.

The first hosted validation passed Windows but exposed a Linux resize-refusal precedence regression. The repair applies source-matched refusal priority only to the two NVIDIA AAC families, restoring the previous order for Linux. Nine local refusal and NVIDIA clock/selection cases and three separate current Linux source checks passed afterward. The change is limited to the refusal chosen when no family applies. The source scopes, successful selection, clocks, commands, runtime, media and validation are identical for the measured NVIDIA jobs, which remain recorded against their original producers. [Retained first hosted run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46293342097)
