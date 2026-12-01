# Regular Windows 9.1 route and evidence reconciliation

The six Remux and seven specialized Encode cells in the Goal trace to the historical Windows 9.0.2 qualification snapshot. The regular Windows 9.1 factory selects its own policy catalogs. The matrix below keeps the older receipts, confirmed successor coverage, and remaining gaps visible against the original Goal. A missing successor remains open under that Goal. [Historical release reference](2026-11-21_Windows_Release_Engineering_Continuation.md#alpha-the-engine-change-is-not-a-string-replacement) · [Current Remux catalog](../../src/remux-catalog.cjs) · [Current Encode factory](../../src/operation-controls.cjs)

## Cold inspection through Add files

The Windows workbench inspected the same 150-second H.264 recording through Add files and Add folder. Three alternating pairs started with empty application caches and used the current bridge, coordinator, FFprobe and worker pool. Prepare took a median of 1.314 seconds for Add files and 1.289 seconds for Add folder. Two mixed-file pairs took 1.804–1.827 seconds with Add files and 1.804–1.805 seconds with Add folder. Picker registration was timed separately. Windows filesystem pages could already be warm.

Both intake paths produced identical ordered metadata, evidence and cache bytes. The eligible long file used the spare second worker. Reopening the two saved caches needed zero additional FFprobe calls. All 68 tool invocations closed, zero encoding jobs started and the lease was released. The previous 2.928-to-2.097-second comparison measured a different change. The current result establishes comparable intake behavior and retains that earlier worker optimization. Receipt SHA-256 is `44cbc32bdad27654c7b610faf346c31124a5209d5f76057fbadcb02a88d5a1a7`.

## Full Remux

| Historical source and target | Regular Windows 9.1 normal-service evidence | Open scope from the historical route |
| --- | --- | --- |
| MPEG-TS to MP4 | Moving single-program H.264 and AAC at six fixed seek targets, plus fresh video-only and deliberately offset A/V inputs at all six targets each. Every first displayed frame and exact PTS matched linear decode. The owned moving 20-minute 256×144 holdout matched all 36,000 frame hashes, exact PTS and nine seeks. [Short seek evidence](2026-11-21_Regular_Windows_9.1_and_TS_Seek.md#verify-video-only-and-offset-streams-on-regular-windows) · [Long seek evidence](2026-11-21_Regular_Windows_9.1_and_TS_Seek.md#verify-a-twenty-minute-transport-stream-on-regular-windows) | The retained 20-minute 1080p TS now also has fresh regular Windows proof with all 36,000 frames and nine exact seeks. Wider transport shapes remain open. The measured rate of 16.529 s/GB remains above 6 s/GB. |
| ISO BMFF to Matroska | Regular Windows v10 adds four measured video-only H.264 High BT.709 30/60 fps MP4/MOV saves, with all 360 independently decoded frames matching. The earlier one-stereo-AAC route keeps its original scope and passed a fresh control. [Current video-only evidence](2026-11-29_Regular_Windows_Additional_Input_Compatibility.md#verify-video-only-mp4-and-mov-to-matroska) | Additional audio layouts, wider clocks, missing color, non-square geometry and timed data remain open. An omitted original audio track does not select the video-only policy. |
| ISO BMFF to MP4 | Regular Windows v8 adds a disjoint route for a measured single 48 kHz stereo AAC-LC track with H.264 High at 30/60 fps. Both short and full tail cases saved with exact packet and PCM evidence. The mixed and twin two-AAC cases retain their separate `7f033563` proof. [One-AAC evidence](2026-11-29_Regular_Windows_Additional_Input_Compatibility.md#qualify-separately-owned-aac-tail-restoration-in-regular-windows) | Additional brands, cadence, codecs, track shapes and broader native movie layouts stay outside the measured Windows policy. |
| Matroska to Matroska | The v11 Windows default saved the measured H.264, AAC-LC, SubRip, ASS, TTF and two-chapter layout. Independent proof also matched a second published file with simultaneous cues on the two tracks before the negative-control harness failed. The earlier chapter-only `b0f690f2` and plain SubRip `133545fc` routes retain their own evidence. [Combined layout evidence](2026-11-21_Regular_Windows_Subtitles_and_Chapters_Laboratory.md#qualify-the-combined-matroska-layout) | Additional codec, track and chapter layouts, styled subtitle rendering and other input clocks remain open. |
| Matroska to MP4 | Regular Windows v9 saved video-only CFR, reordered video with one approved audio omission, and a variable-rate clip with two approved omissions. Independent decode matched every frame and exact presentation timestamp. The same batch saved the exact AAC copy and the separately approved 64 ms shift. [Current video and audio evidence](2026-11-29_Regular_Windows_Additional_Input_Compatibility.md#verify-video-only-mkv-to-mp4-in-the-regular-windows-service) | A different reordered VFR input exceeded the existing packet-duration threshold. Wider cadence and unsupported ancillary layouts still need their own route evidence. |
| ISO BMFF to MOV | Regular Windows policy v7 proved 30/60 fps and genuine variable cadence with exact full-unit 48 kHz AAC clocks, four default saves and two pre-Start refusals. [MOV evidence](2026-11-29_Regular_Windows_Additional_Input_Compatibility.md#qualify-regular-windows-iso-to-mov-fixed-and-variable-cadence) | Partial AAC tails, additional audio layouts, timed data and other out-of-envelope clock shapes remain open. |

Standalone MP3 to MP4 is an additional finite 9.1 path. Both `c54ffba8` and `ef8f6ade` confirm exact compressed audio and protected lifecycle for their scoped inputs. Keep the Apple compatibility wording. [Current MP3 service record](2026-11-21_Regular_Windows_MP3_Normal_Service.md)

## Specialized Encode

The historical matrix consists of three short SDR precision-AAC range cells (CPU and two NVIDIA runtime tuples), two 1080-to-720 Full AAC-copy cells (CPU and NVIDIA), and two short SDR precision-FLAC range cells (CPU and NVIDIA). Their old exact-pair receipts keep their identity. The current normal regular CPU paths are the bounded precision-AAC range with explicit discard `5a7990fb` and the proportional UHD Full and 1440p source families. The earlier regular receipt `197d924e` covers UHD Full to 720 and 1440p range to 720 with precision FLAC. The generated 125-second UHD source also passed normal service at 1440p (`8ec712d7`) and 1080p (`372799c3`) on the same current 9.1 build and production policy. Current physical NVIDIA specialized qualification and the other earlier operating cells are distinct requirements from CPU proof. [Historical execution index](2026-10-29_Claude_Continuation_and_Native_Runtime.md#slice-q2a-the-nvidia-cell-re-measured-on-driver-62114--november-12-cairo) · [Current Windows resize evidence](2026-11-21_Regular_Windows_CPU_Resize_Default_Service.md)

The Windows 9.1 v5 catalog qualifies two distinct Precision AAC envelopes on the measured RTX 5060 and driver 621.40. The 1080p30 short envelope preserves its 3-second limit and four default saves. The original longer B/C/D/D-keep source shapes passed four prospective and four default saves, including a 30-second prospective selection and fresh default proof of zero terminal discard. The other specialized NVIDIA families remain open. [Long NVIDIA AAC evidence](2026-11-22_Regular_Windows_Precision_AAC_Laboratory.md#qualify-long-nvidia-precision-aac-in-the-regular-service)

## Measure NVIDIA Full copy on regular Windows

The two retained original Q2b endpoints passed the current 9.1 service with an injected prospective catalog for the exact RTX 5060, driver 621.40 and p5/CQ25. The request encodes the complete 1080p30 video to 720p in Matroska and copies the original 48 kHz stereo AAC. The service and then the independent readback used the existing bounds of 1,067 µs video, 1,042 µs audio, 2,109 µs A/V sync, and 1,088 µs duration with zero sample difference.

| Source | Resized video frames | Identical ordered AAC packets | Identical decoded samples per channel |
| --- | ---: | ---: | ---: |
| A, 10-second MP4 | 300 | 470 | 480,000 |
| E, 31-second MOV | 930 | 1,455 | 1,488,000 |

The service sealed ordered packet payload, priming/padding and decoder-header evidence. Independent packet and decoder-header checks matched, with at most one third of a millisecond packet PTS movement. The complete decoded audio had identical f32le hashes in each source/output pair. Source and output hashes remained stable. A shortened Full-copy request was refused before Start.

- `1e91ae76-84fc-4243-bd82-087d7760f307`, report SHA-256 `4a6ba81e2093adf84197036ab4ac464916e9b10a378a8c1c4890ec7882013ee4`, remains failed overall. Its A save and exact PCM already completed. The independent packet pass stopped because the script assumed a streaming-only capture field on a buffered response. The service closed 69 tracked children and three read-only calls, and released the lease.
- `95dbab19-02d0-4c75-9eb9-6b67b7a16c74`, report SHA-256 `e69e61106f39f039a64611839a39c62745d60d903cb1d09487cd4642196a29a2`, completed A's saved-file packet and full-frame readback with zero replay Starts. It performed one new Start for E and completed its independent checks. The service closed 76 tracked children and four read-only calls, and released the lease.

This proves the prospective NVIDIA device cell on the current 9.1 pair. The standard Windows factory admission, fresh normal-factory checks, the CPU Full-copy cell, and the independent Precision FLAC requirement remain open.

## Qualify Full copy through the Windows factory

Regular Windows 9.1 now has separate Full-copy entries for CPU slow/CRF25 and the measured NVIDIA p5/CQ25 device on driver 621.40. Their common envelope is a 10–31 second H.264 High 1080p30 SDR MP4 or MOV with video at 1/15360, stereo AAC-LC at 48 kHz, and aligned zero-origin source clocks. Full encodes to 720p Matroska and carries the original AAC. Range and out-of-envelope inputs still refuse for this operation.

The first standard-factory holdout, F11, preserved 330 decoded video frames and 528,000 audio samples per channel. It remained unpublished because its source represented the AAC tail in the edit list. The stage carried the exact 384-sample discard without a shortened native block duration. Matroska stored 11.029 s from the full coded block. The original model expected about 11.021666 s, so it correctly failed the 1,088 µs duration check. The original failed receipt and stage remain, with no new Start on F11.

The Windows collector now calculates the stored AAC end from the actual native terminal block. A shorter block uses its explicit duration. A full block uses the observed 1,024-sample default and an independently reconciled terminal discard. It checks the native track clock, every stored AAC block clock, exact priming and sample counts, and agreement with the native Segment Duration and ffprobe. The presented end continues to come from decoded samples. The endpoint and interior tolerances, production packet and sample-count checks, independent PCM byte verification, and publication guards were retained. Read-only native checks on the saved A, E, and F11 files found 333, 0, and 666 µs residual differences against the appropriate stored-end calculation.

| Standard factory | Fresh source | 720p frames | Identical AAC packets | Identical PCM samples per channel | Terminal discard |
| --- | --- | ---: | ---: | ---: | ---: |
| NVIDIA | 12-second MP4 | 360 | 564 | 576,000 | 512 |
| NVIDIA | 29-second MOV | 870 | 1,361 | 1,392,000 | 640 |
| CPU | 13-second MP4 | 390 | 611 | 624,000 | 640 |
| CPU | 27-second MOV | 810 | 1,267 | 1,296,000 | 384 |

Each factory received only its runtime and state directory. Each holdout ran complete video and audio verification, independent byte comparison of the ordered AAC payloads and decoded PCM, and native timestamp readback. Video and audio packet PTS comparisons stayed within one third of a millisecond. Both standard-factory runs refused Full-copy range drafts before Start and closed every child and lease.

- Retained failed F11 `116ac5fd-6335-4317-a923-9c14cc667621`, SHA-256 `fb189965c274fc7278dfa4ae589405627b0f734f0ba5670ae354a2529cd337fa`.
- NVIDIA standard v6 `29cc6bd3-ae97-482a-addf-bb838952424f`, SHA-256 `903253c90dc90654931217af245e2486de1bebc0f9a799191f13ff6a97d6e097`. Two Starts and saves, 100 tracked calls plus six separate reads. The v7 delta adds the disjoint CPU entry and changes the catalog identifier. Independent comparison verified the same NVIDIA row and successful-selection behavior.
- CPU prospective `b3952a4c-068f-41d0-a826-f6d9201877fc`, SHA-256 `b66a676196830f8981de38ebecfef0219e8f84a14f1344863ba1bde2ccc21e16`. Both original A/E sources preserved all frames, packets and PCM. Their explicit short terminal blocks were verified from native bytes. Two Starts and saves, 92 tracked calls plus one separate read.
- CPU standard v7 `305b286c-1181-4928-ae20-8fc361bd524f`, SHA-256 `f22b434df3cd7446dfc6ecff102827c7416140d566e402bf4a57c3c04485c120`. Two Starts and saves, 100 tracked calls plus one separate read.

The broader Windows suite exposed a pre-existing ctime fixture issue. Toggling execute permission does not change ctime on this host. The same test failed on the untouched parent export at `fa7c7c6`. The fixture now toggles the Windows read-only attribute, asserts a real ctime-only update, restores permissions for cleanup, and keeps the original Linux mode change. The underlying source-change handling stays covered. The first failed combined run is retained with SHA-256 `783ff33b3408c2c29ba6ceca7981d1a4744ccedaa64dbc0ba68f128e489e0c2e`.

After repair, all 254 affected local checks passed at SHA-256 `394949d246d8d096e80c4bfe6aae9f2c8d5180c088d05377097655ea02e649fe`. Seven additional Linux source, package and resize-diagnostic checks passed at `b1500db229a0798496959dc8695dcbe9cbd5d54d55d1a9c508e32ec2bfc35736`. The exact current Linux source pins were refreshed while historical pins were retained.

Other full and range shapes, Precision FLAC, Windows TS throughput, controlled native Cancel and Linux qualification stay in their separate work.

## Qualify Windows Precision FLAC in the standard factory

Q2c now has regular Windows 9.1 proof on CPU and the measured RTX 5060 with driver 621.40. Both produce HEVC and FLAC in Matroska. The measured source is a zero-origin QuickTime file with progressive H.264 High, BT.709, stereo 48 kHz signed 16-bit PCM, and aligned reported and decoded extents. This family covers 720p and 1080p at 30 or 60 fps. It admits selections from 0.5 through 30 seconds, within the source, at Keep Source resolution or with 1080p reduced to 720p. CPU uses slow/CRF 25. NVIDIA uses p5/CQ 25. The active catalog is `encode-windows-9.1-v8:2026-11-29:precision-flac`.

The independent comparison read the exact source PCM ranges directly from the QuickTime sample tables. It then matched all selected bytes against the decoded outputs and checked the native FLAC block sizes, native presentation timestamps and Segment Duration. The existing thresholds remain 1,067 µs video timestamp, 1,042 µs audio timestamp, 2,109 µs A/V sync, 1,088 µs duration, and zero sample-count difference. The original six cases on each backend and the six fresh standard-factory outputs had zero sample differences. Native PTS error was at most 333⅓ µs across both groups. All six fresh native Segment Durations matched the latest decoded endpoint exactly.

| Fresh factory case | Selected interval | Output | Video frames | Exact PCM samples per channel |
| --- | --- | --- | ---: | ---: |
| CPU A | 2.013–2.590 s | 720p | 17 | 27,696 |
| CPU B | 3.001–3.501 s | Keep Source | 15 | 24,000 |
| CPU D | 90.213–120.000 s | Keep Source | 1,787 | 1,429,776 |
| NVIDIA A | 3.643–4.211 s | Keep Source | 17 | 27,264 |
| NVIDIA C | 1.421–31.421 s | Keep Source | 1,800 | 1,440,000 |
| NVIDIA D | 91.017–119.975 s | 720p | 1,737 | 1,389,984 |

The standard factory received only its runtime and state directory. The 499,999 µs CPU selection and the 30,000,001 µs NVIDIA selection refused before Start and left their destinations empty. Both runs matched the same 122 producer and 26 engine pins. All Starts, owned children and separate reads closed. The independent review verified all saved outputs, receipts and diagnostic closures. The native readback found neither FLAC CodecDelay nor DiscardPadding.

| Receipt | Scope | Starts / saves | Tracked children / separate reads | SHA-256 |
| --- | --- | ---: | ---: | --- |
| `abdcd9b0-1e47-4521-8c22-ce35cf0458cc` | CPU A/B/C/D passed. E failed before evidence-child admission. | 5 / 4 | 123 / 1 | `304f701d2d38d050c773fd85cafbea05e24dc8c7439cf1f4ca5dcdaee5037165` |
| `a3fcc152-0107-4e61-8c00-18014aafedff` | CPU E and D-keep recovery | 2 / 2 | 82 / 1 | `2a8dec294ef66e680ed0bd95dfa6cd286fda5edbf7566276e8518a16846d2866` |
| `aa90c87a-e6b4-461a-a69f-e3823d3a077f` | NVIDIA A/B/C | 3 / 3 | 96 / 8 | `db05dcbef75f483b16f41b658313b9936bbfc575544f0fb35059413064669cb1` |
| `28406906-2956-4d9a-9c69-b0299c51865b` | NVIDIA D cancelled after the observer flagged the ledger replacement. | 1 / 0 | 60 / 3 | `ff207b0407d854d0baaa954ea9eb7814c3c04cd44547c227d7d5ac06c90b933d` |
| `8ade06b5-8f0d-437a-ae64-3b52e661c05f` | NVIDIA D, E and D-keep recovery | 3 / 3 | 98 / 8 | `ea235fb09d76b1d99469dee24639841bbe66c922dd193d6953c715c428769c6d` |
| `9ff11d69-5384-4c7e-990b-7087bae69ab6` | Standard CPU default | 3 / 3 | 96 / 1 | `f18b77d5a37d02bea9c5e05fc42beebaab5511bfaabd2fc78c2529952fe394b4` |
| `903e8de0-ceb1-40b2-85d0-699a09c06735` | Standard NVIDIA default | 3 / 3 | 98 / 8 | `bc6189445e464cfc821019eb49ca85dbaece883ac95dca4a94d7b75095b7b892` |

Both original failures and their unpublished stages are retained. CPU E reached the bounded growth-scan refusal before its evidence child. The NVIDIA failure caught a legitimate atomic storage-ledger replacement. The test scanner now retries the complete scan for that exact owned ledger entry and retains stable-scan, file-type and link checks. Recovery reran only unfinished cases. The prospective evidence and fresh default evidence retain separate identities. The independent holdout source-reference manifest SHA-256 is `24812cb4a8129bb450d2091f083d1ea9da0663c66519a34b86fe29be2d411100`. All fresh work used the [approved project-owned F: scratch](../47_Milestone_Q_Plan_2026-11-12.md#18-owner-decision-on-f-drive-test-storage).

The first expanded Windows source run attempted Linux-only injected tests and exposed an older ctime fixture that toggled execute permission. The same seven failures recurred on the untouched `1694c5a` export. On Windows the ctime fixture now toggles the read-only attribute and asserts the metadata-only change. The Linux-only positive tests run in the hosted Ubuntu leg. Their Windows paths still refuse as expected. Original mixed run SHA-256 `359e42d5731ba0c77c491521f240bb731e06467a51574c573cd0309427ae6450`. Parent reproduction SHA-256 `51f43eb11f08115a8930fac9ab10cfc2bd86add058b4f6febdd4d10f7bad200c`.

The final affected Windows suite passed all 296 checks, SHA-256 `48b18e4081c869768a7c20bffa0c0782131cb7b10c8528662cbff6cc62567f4c`. Seven separate source, package and diagnostic checks passed, SHA-256 `a9af7751cc5d4461d3125998bd34abda4340d22da3bac49d5047d5e300f5da30`. Linux native qualification remains open.

### Prepare the next Precision FLAC length check

The owner requires resource-based scope beyond the old fixed range. The current v8 30-second refusal and the existing 125-second UHD and 39-second 1440p results cover different routes. A new prospective test can use the existing sealed 32-second 720p60 H.264 and PCM QuickTime fixture C. Its `1.000–32.000 s` Keep Source selection has 1,860 video frames and 1,488,000 PCM sample frames per channel. Direct native source read gives SHA-256 `e55f6fde3c35095873f82ddace349459305bdaed9884235e95dc49302a62d6f4` for the selected stereo PCM. Video rebases to 0 at the first frame and 30,983 ms at the last on the existing Matroska lattice, with 31 seconds as the exact end. A separately bounded proportional 60 fps policy and one prospective CPU job are still required to test the longer selection. No media tool or prototype ran for this reference read. [Owner decision](../47_Milestone_Q_Plan_2026-11-12.md#7-owner-decisions--november-13-2026-evening)

### Qualify the longer CPU Precision FLAC route

The regular Windows 9.1 v9 catalog adds a CPU-only Precision FLAC range longer than 30 seconds for the measured 720p60 QuickTime H.264 and stereo s16 PCM shape. Keep Source, Slow/CRF 25, HEVC and FLAC in Matroska, exact source clocks and complete original streams are part of the envelope. Selectors keep the existing short cell at exactly 30 seconds, and the new cell takes qualifying longer selections. Its practical bounds come from the measured source and the existing per-job resource and timer capacities.

The first prospective run `b5bfc2b6-f705-4796-8af5-3c91fde31b2d` closed the encoder, then refused its retained stage before decoded validation or save. Its audio telemetry had 11,625 contiguous rows of 128 samples per channel each. The first forecast allowed 8,960 rows. The 17,063,243-byte stage remains unpublished and unverified. The failed receipt SHA-256 is `d1f45e44b594a5aa4894bbd1c8342c54f4092d9571e3382f9e4ab3e304655be3`. All 58 owned children and one separate version read closed and the lease released.

The fresh prospective resource v2 run `ca07041e-6e08-4b06-96df-346bec027df3` passed on the same reference. Both source and output PCM matched the 5,952,000 independent native source bytes. The output held all 1,860 selected video frames and 1,488,000 audio sample frames per channel. Independent native readback counted 11,625 FLAC blocks, verified the 31-second Segment Duration, and found no CodecDelay. The packet check reported zero discard. The 68 owned children and one separate version read closed. There was one Start, one save and a released lease. The receipt SHA-256 is `d996a8d50eb3b6b586210776211f7a5c567481dd57f8e08f79cbbcac92621738`. Scope is the injected proportional row with the normal service and budget routing.

The stored FLAC count also showed that longer near-full ranges can exceed a collector forecast based on the input rate alone. Resource v3 forecasts selected output records at 512 per second for this exact 60 fps PCM-to-FLAC family. The formula funds telemetry, selected spools and the greater of whole-source and selected-output collector rows. The prior shared-family formulas, validation methods, timestamp bounds, and exact sample hashes carry forward. No caller can supply this budget.

A separately generated 181-second QuickTime holdout ran a **180-second `1.000–181.000 s` selection** through the factory with only `runtime` and `stateDir`. The independent source reference matched the output's 10,800 video frames in count and timing and all 8,640,000 selected PCM sample frames per channel byte for byte. Both decoded PCM results and the saved 34,560,000-byte PCM readback matched SHA-256 `221caa0a08b106949e8382bcb8d790dd0e9ab53d7688193b656c5d1a1d90c9a0`. Native readback verified all 78,300 blocks, including 67,500 FLAC blocks of 128 samples each, at the expected timestamps. Segment Duration was 180.000 seconds. The selected budget allowed 93,184 collector rows, with a 208,666,624-byte reservation. The old input-only formula would allow 66,336 rows.

The service saved one file. The test harness subsequently exceeded its separate 2 MiB video-audit read cap. Its first read-only recovery captured the output but rejected FFprobe's additional frame-side fields. Both original harness statuses remain failed. A separate one-child saved-output read completed with zero Starts. It retained the full 2,704,162-byte transcript and checked every PTS and duration against the independent source clock. Maximum measured error was 333⅓ µs for timestamps and durations. The published file and original receipts stayed at their sealed identities. All child, storage and diagnostic closures were checked.

| Evidence | Result | SHA-256 |
| --- | --- | --- |
| Holdout source preparation `9c42d5b3-a5c9-4c1a-b902-18ba953b8f12` | One generation and one probe, zero Starts | `e1abad0cf64b55bf9bb72efc9aea944f0b064eac05fd7e5c268ef90faded76ea` |
| Standard v9 `d06a9980-0290-4891-8909-d143d76ae979` | One service Start and save, original harness failed after save | `5e9d791b0d84c4eaa6e247349b5bc93a9b86c0612a7db3b7d2339b390c1b0c47` |
| Published MKV | 98,370,899 bytes, exact native and decoded readback | `9f2ba1b22c5d991e686e8f858ed86368bdd74310a7b9b1e24e121e11831d6dda` |
| First saved-video read `03ee1a7b-554d-4f8d-8b7b-bf460def724d` | Output captured, extra-field assertion failed, zero Starts | `63447364383b2eaa7feb6721f392b805d455e2062612c4f69d55a16985ce837a` |
| Final saved-video read `a3d29f48-fe42-498c-a36a-9fef9b9951e6` | One read, complete 10,800-frame transcript, zero Starts | `cdd02883bf3c7eb588a1762eb02223ac78db1316dc8d548d2fdc9a69b192a603` |

The first 351-test source run found three existing fixture failures. The exact parent `bce8299` reproduced both Windows ctime failures and the stale v1 catalog assertion. The four ctime checks now share the same verified metadata-only mode change, and the UHD factory test checks the versioned Windows catalog along with its exact pair and budget assertions. First run SHA-256 `c06002cf2e0be62ec31b37b97bfd24c7ca6f1c21fcac79babe6dfe03aefd0725`. Parent reproduction SHA-256 `1ff20b16b913a8e17310f4e1ba22f3d2cf1691ca99f68ae88aa24f8e037a2ea5`. The repaired affected suite passed all 351 checks, SHA-256 `de74bc186e75406c46673f07ae0ee5e6c1923372369af126fdd520d24d33f4f0`. Seven separate Linux package, source and diagnostic boundary cases passed, SHA-256 `52589fe860535e642861dfcbb1a9960b04f909c7685b5ecd7492a9b24d1b8d60`. Historical Linux source pins and prior family rows are retained.

Longer Full AAC copy, additional sizes and backends, Windows TS throughput and the remaining native qualification continue separately.

### Prepare a longer Full AAC-copy source

The next Q2n Full-copy prospectus has an owned 34-second 1080p30 MP4. Its video and audio clocks are 1/15360 and 1/48000. Independent native sample tables establish all 1,020 video presentation times and the two exact track ends. The source is 24,459,785 bytes, SHA-256 `232603b4d572f26db85df21300845295dbe15598012cbee912b851174f63aeec`.

The first source fixture check expected a 768-sample terminal coded duration. All 1,595 coded AAC packets are physically 1,024 samples each. The native edit presents the exact 34-second interval after a 1,024-sample leading skip and a 256-sample trailing discard. The pinned probe's only two Skip Samples declarations match those values. The pinned decoder returned exactly 1,632,000 stereo sample frames per channel, SHA-256 `b1eb146c4f6aaeaa98dfac6a40309ad01113dbb597e618f5ac2b2e125262ac66`. The full packet capture SHA-256 is `6a80f520996cd6bd469eb567ba0e47944a705925d3f442d149e9c6616cc4fdf6`.

The first preparation receipt `3d8b2eb0-30d9-42a5-8815-8fe475f559ea` stays failed, SHA-256 `66993663c86fd417efed5da401eafd5f8370e02afe44a8e13a59de851b268707`. The succeeding two-child readback `f66fdb00-25cc-456d-88c4-74eaeaf1710d` required zero Starts and inspected a copy of the original verified bytes. Its SHA-256 is `4643f20be1907e842d7394d065398c84afda7274ba8069287b989157d0f2dea0`. Both leases released.

The next job needs a branded Windows proportional Full-copy row disjoint from the existing through-31-second row. Use the current native AAC copy clock proof on the owned Matroska stage. Independently compare every ordered coded AAC packet and the complete decoded PCM. There has been no product Start for this source.

### Verify the 34-second Windows Full AAC-copy prospectus

The private Windows 9.1 CPU row applies to the measured 1080p30 `isom` MP4 to 720p HEVC Matroska request. It requires Full, slow CRF 25, one copied 48 kHz stereo AAC LC stream and exact source track extents above 31 and through 34 seconds. The existing fixed Windows CPU and NVIDIA rows still cover 10 through 31 seconds. The test uses a derived evidence budget and the existing full packet, decoded clocks and native AAC clock requirements. The regular Windows catalog remains v9. The Linux Full-copy policy retains its own identity and qualification state.

One Start in the normal service flow with a private test catalog produced an 8,768,816-byte file, SHA-256 `7b06b49c669c18e8eed247d535cf0e0e3243dadb470c591b634b8cc502a4fdfe`. The service compared all 1,020 video frames and ordered AAC packet seals. All 1,632,000 decoded samples per channel were present. The video and audio comparison errors peaked at 334 µs against the existing 1,067 and 1,042 µs bounds. The native observer found the coded-default terminal duration of 34,026 ticks at 1 ms per tick. The actual service saved successfully. The test receipt stays failed because the follow-up harness expected streamed capture metadata after using a buffered FFprobe query.

The independent readback used a new byte-identical copy of the saved output. All 1,595 coded AAC packet hashes, the decoder header and both padding declarations matched. Complete PCM matched the held source byte for byte, SHA-256 `b1eb146c4f6aaeaa98dfac6a40309ad01113dbb597e618f5ac2b2e125262ac66`. It checked all 1,020 output frame timestamps and their 33 ms stored durations. A separate native walk checked all 2,615 video and audio blocks. The last AAC block starts at tick 34,005, uses the coded default, and carries 5,333,333 ns of discard. The retained FFprobe duration, the physical Segment Duration and the production clock agreed. Original input, output, harness and earlier receipts remained unchanged.

| Receipt | SHA-256 | Closure |
| --- | --- | --- |
| `6e09e269-abc5-44b9-88f2-03e65966e6ff` · Product save and stopped audit | `f413d69184916b193fb09cf86a99ff68cd81840481e584dd49d90637f745d773` | One Start, 69 session children and one version child, lease released |
| `bacd7903-341a-409d-8f21-10ad21e5505e` · Independent saved-output comparison | `d99fb6eb9e2ccd68c4650fbe36cfb2ffe4d2fdae8a7aa8799c9fbec3127e086b` | Zero Starts, three closed children, lease released |

The two private harness SHA-256 values are `e5d7028abf49d0868933401af302d392e957172c370b10a4fb464da83143cfb5` and `ab40eb7a61b9807b67a04ce0a60ba60a329e0d008684aec76fb0007ba5a8dcf8`. Physical source and evidence producers were pinned before and after the product test. The affected direct checks passed 208 cases, including the exact boundary, malformed selection and Linux-policy regression checks. Seven portable Linux package/source checks passed on the Windows host. The next step is a reviewed regular-factory row and a fresh holdout within the narrow measured envelope. Wider Full AAC copy and other backends still need qualification.

### Qualify the longer Full AAC-copy route in the regular Windows factory

The Windows 9.1 v10 catalog retains all 11 v9 descriptors with identical serialized and normalized content. It adds one CPU row for the measured Full `isom` 1080p30 MP4 to 720p HEVC Matroska path with a single 48 kHz stereo AAC LC stream. Exact source extents above 31 and through 34 seconds use the proportional budget. The legacy CPU and NVIDIA paths retain their fixed budget through 31 seconds. The selector tests cover the same-brand handoff at 31 seconds, admission at 32 and 34, and refusal at 35. The copy-clock tolerances and exact sample-count requirement are unchanged.

The new 32-second source uses a mirrored video pattern and fresh stereo chirps. The five-child F: preparation held the 23,092,926-byte source, the complete 960-frame ledger, the 1,501-packet ledger, and 12,288,000 bytes of exact stereo PCM. The source SHA-256 is `f501ff9412b95b1e901f683125f50857072ed3ec0482ecae4b95278536785e43`. All 1,500 presented AAC units are complete after the first 1,024-sample skip. The final returned packet has zero terminal discard. The separately prepared 34-second prospectus retains its 256-sample terminal-discard evidence.

The default Windows factory refused the attempted packet-copy Time Range, then accepted one Full Start using the v10 row. The 8,357,278-byte saved file has SHA-256 `ffd15a90387c9f39d802d2d313c992b956561c7c47c481753972a11513839e5e`. Independent streamed readback matched all 1,501 coded AAC payloads, header and positional priming data. All 1,536,000 decoded sample frames per channel matched byte for byte, SHA-256 `4721684b556089066c7276861546123c6aa5d6983b62aac06c4bfaedb847f57a`. All 960 video timestamps matched the 1 ms output clock and the 33 ms frame durations. Maximum A/V comparison error was 334 µs. The independent 2,525-element Matroska walk verified the final coded AAC block at tick 32,000 and the native Segment Duration of 32,021 with no terminal discard. Its clock matched the service's exact native result.

| Receipt | SHA-256 | Closure |
| --- | --- | --- |
| `628731b8-f466-4e47-9a7b-26dbe414d8d3` · Held source and complete independent references | `89e97dcdec80374b15caef60a98f42377d9a6085c0fb2ed1c499c77581c0d8d5` | Zero Starts, five children closed |
| `347d063d-9616-4aba-8644-757537b417ed` · Fresh normal-factory holdout | `8fb05062eed55bb27bfdb75db4d10783ed6c638047aad3bba1c9b2b570b199d9` | One Start, 71 session children and one version child closed |

Both F: leases released. The exact normal-factory harness SHA-256 is `7f7fc115766c4c679e2fb568f273498b5287657c6f156f1f6d8224756fa79740`. All 122 before/after producer pins matched. The transitive producer change from the prospective proof is limited to factory controls. The local suite passed 209 affected direct checks and seven portable Linux package/source checks. Independent review verified all 170 current Linux source pins and 200 package source entries. Longer durations, other source shapes and the remaining Q/R/S gates keep their own evidence requirements.

### Use resource-derived admission for longer Windows Full AAC copy

The regular Windows 9.1 v11 CPU Full-copy row now derives its upper capacity from complete evidence storage, records, bytes and deadlines. Its previous 34-second admission ceiling has been removed. The source cell still requires exact `isom` 1080p30 MP4 video and stereo AAC clocks, matched source tracks and the existing SDR, CPU slow CRF 25 and 720p Matroska contract. The measured fixed Windows rows cover 10 through 31 seconds. The resource-derived row starts above 31 seconds. The code retains all twelve family descriptors and updates the policy identity for the wider source extent. Source tests verified 32, 34, 150, 1,200 and 2,009 synthetic seconds, and the 2,010-second evidence reservation refusal. Available storage and existing retained evidence can reduce the current usable limit.

The fresh 150-second owned F: source used a vertically mirrored picture pattern and a new stereo signal. The source is 102,325,865 bytes, SHA-256 `6f7def8208729406dc7dbbf0ea9e08b1e18b042324b08b20f010cefa91632247`. The five closed preparation children verified 4,500 source video timestamps, 7,033 coded AAC packets, 1,024 leading skip samples and 768 terminal discard samples. The final AAC packet holds a complete coded unit, with 256 presented samples after the terminal edit. The 57,600,000 decoded PCM bytes represent exactly 7,200,000 stereo sample frames.

The normal Windows factory prepared the resource-derived row. An attempted packet-copy Time Range was refused before Start. The Full request completed one Start and published the same protected output checked by all independent reads. All 4,500 video timestamps, 7,033 coded AAC payload digests and 7,200,000 decoded samples per channel matched. The decoded PCM SHA-256 was `d276b8e4c9884e98dc2919f67472c52b224052b5fb2c4dc95e0307a4e668b952`. The maximum observed timing error was 334 µs. The separate native walk checked all mapped blocks and read the terminal AAC block at tick 150,016, with 16,000,000 ns of discard. Native Segment Duration was 150,037 ticks, the coded-default form, matching the service clock and the retained stage probe.

| Evidence | SHA-256 | Closure |
| --- | --- | --- |
| `0b47a00b-be9d-49d4-96fb-958a0c80a2cb` · Owned source and complete references | `1344150348db4ef6663e5c5bd9eef884bbf03daf8c62744a2bec0a20fa294632` | Zero Starts, five children, lease released |
| `5dc212eb-c4dc-4630-a83e-4922356577a9` · Normal-factory v11 holdout | `7702de882b1c31e4d86ec6eb5f4756d9d7ef77153dd9cc1a913f651e0149edde` | One Start, 71 session children and one version child, lease released |
| Protected 38,452,002-byte output | `029b19c49e82f64293c91a19f9831b048447257b248c0442ef23bd83add88a2a` | Exact rehash after independent readback |

The aggregate product allocation reserved 98,566,144 evidence bytes with 58,400 collector records. The derived child deadline was 3,295,550 ms and the operation deadline was 6,597,200 ms. The measured qualification used its own 900-second outer and 360-second child bounds, finished in 194,727 ms and sampled 172,183,552 peak main RSS bytes. The 122 producer seals matched before and after the exact holdout. The private generator and application harness hashes are `19b49e2a8bd47ffcff6b09a7f2dc2a53bc77c20b930119a596eb6b21379ba9d4` and `04702f68cdebb8ac8fac4324cb1216acf3b5ef97179f6f40dbea5e135209cb80`. The 209 affected local checks and seven portable Linux source/package checks passed. Physical verification covers the measured CPU isom shape at 150 seconds. Other source shapes and hardware, further large-file evidence, shorter-than-10-second Full input, and the remaining Q/R/S gates stay open.

## SubRip Time Range

Regular Windows Encode catalog v3 now has a separate CPU HEVC Matroska Time Range path for one plain SubRip track. Two current normal saves had exact video timing and five preserved cues each. The stereo case also had exact PCM. The app reports original and output times for the clipped cues. Three Prepare refusals, the late-source refusal, live Cancel and an occupied-destination check passed with current main source. Wider subtitle handling and the seven historical specialized Encode cells above retain their separate evidence obligations. [Normal SubRip evidence](2026-11-21_Regular_Windows_Subtitles_and_Chapters_Laboratory.md#qualify-subrip-time-range-through-the-regular-windows-service)

## Evidence reuse boundaries

Retain the 1,340 historical TS results and every historical failure as recorded. Inputs are reusable after equivalent identity and permission checks, and the independent linear frame and PTS method stays reusable. Existing outcome rows become historical when the runtime, policy, admission rules or material dependencies change. The remaining 364 historical comparisons carry no automatic 9.1 credit. Prioritize exact fresh normal-service proof when an unverified row affects promised behavior. Fixture identities and per-row decisions still need an inspectable inventory where the older raw row list is outside this checkout. No historical comparison was replayed in this reconciliation. [Current TS acceptance boundary](2026-11-21_Regular_Windows_9.1_and_TS_Seek.md)

## Measure first-time Windows Encode inspection

November 30, 2026 Cairo. The regular Windows entry uses two file workers. One file still takes one worker and runs its start, middle and end frame probes in order. The unified Linux workbench configuration uses one worker. Remux uses its own metadata and preservation checks. [Accepted 0.6 inspection record](2026-09-09_Inspection_Reuse.md)

On the pinned Windows 9.1 pair, seven fresh service-cache contexts read and hashed the 53,071,360-byte FFprobe file after runtime verification. The median was 181.054 ms. A current filesystem identity read alone took 0.887 ms median. The operating-system cache was warm. This bounds an opportunity to reuse the already checked startup digest if its checked handle and the current ordinary pathname have the same exact identity. A changed or missing identity still requires the full hash. No runtime trust change was made.

The same first-time frame commands ran on two copied and SHA-256-verified 1080p files on F:. Each file ran three paired rounds with reversed order in the middle. The experimental arm ran the first two existing commands together and the final command after both closed. It rebuilt the regular inspection result in the original order. All frame observations, including preroll, timestamps, color and diagnostics, and the reconstructed result were equal in every round.

| Source | Frame window counts | Serial median | At most two children median |
| --- | --- | ---: | ---: |
| 150-second H.264 SDR | 60 / 60 / 60 | 2.254 s | 1.389 s |
| 6-minute Resolve HEVC | 60 / 32 / 64 | 1.446 s | 1.100 s |

These are frame-sampling component measurements with no app inspection cache or operating-system cache flush. They exclude metadata acquisition, gathering the folder, writing the persisted cache, and workbench Ready. The isolated metadata probes took 287 and 284 ms. This experiment did not test multi-file contention, an HDD, malformed input, live cancellation or Linux. Before integration, confirm that the existing per-file worker priority, two-child budget, bounds, deterministic evidence and close-on-cancel behavior all hold. Another cold preparation cost worth measuring on a populated app profile is the cache store's repeated directory scan. The scan protects disk entry and byte limits.

Readback `ffeead46-b340-484b-b847-94d70fa13687` has 123,922 bytes and SHA-256 `10cfc52176f7f3815a28451bfa8810a2a82ac84d966a5d315943b7c2a941b463`. Runner SHA-256 `4824c0cdc9ec747158b1aeb973cc2892f76263b5dd7406e924f73d34ffe27aa9`. Both owned source hashes matched before and after. All 38 inspector children closed, peak two, with zero accepted Starts and the media lease released.

### Check mixed-file inspection and borrowed-slot cancellation

November 30, 2026 Cairo. The production file-worker loop, with the per-file observer isolated from the rest of Prepare, inspected the same two owned sources in one mixed batch. Both inspection evidence hashes matched the earlier runs. Active FFprobe children peaked at two, each on a different file. The instrumented batch took 2,474 ms. Separately, two independent frame probes on one file both spawned and the harness sent cancellation. Both children closed before the promise settled. The end window stayed unstarted. A fresh serial inspection reproduced the original evidence. All 14 FFprobe children closed, zero product Starts and the lease released. This verifies the assigned runner behavior and physical process closure. Workbench Ready, cache mutation, shared-failure ordering and HDD timing still need product tests.

Readback `35fa9de3-5f05-42ae-aef1-ebe2a0aa7c45` has 91,909 bytes and SHA-256 `74cb7e9327d77d5a19368e9cb341bddd87e9950fe0ffe454e57ee6912f4e0870`. Runner SHA-256 `4a0c306da30114b6496ebba069990443c4add0a2eb80bd61ac8b5a27da3a63cc`.

## Measure a late packet-aligned AAC range

November 30, 2026 Cairo. A project-owned copy of the proved 150-second Windows H.264/AAC source exercised an off-grid range at 120.013–123.019 s. The inward rule selected 140 complete AAC-LC units at 48 kHz, with audio starting exactly 1/120 s after the requested start and ending 11 ms before the requested end. The video selection retained 90 presentation timestamps. The independent native source walk identified the exact AAC and video positions and read the selected AAC bytes from the original sample tables.

Copying only the 140 selected AAC units matched their coded bytes and decoder configuration and lost the first 1,024 decoded stereo sample frames. The retained failed output has the same remaining 142,336 frames as the full-source decode. A new carrier copied one immediately preceding unit for decoder context. The 140 selected units decoded to all 143,360 stereo sample frames, byte for byte. The prior decoded samples never appeared in the selected playback on the observed runtime.

The first A/V Matroska combined the carrier with a CPU HEVC Keep Source encode. It preserved the same coded audio, selected PCM and 90 video timestamps. An independent native walk then found that 47 audio blocks exceeded the 500 µs physical clock bound after subtracting the exact 21,333,333 ns CodecDelay. Maximum error was 666.667 µs. The integer-millisecond FFprobe view had passed the earlier scripted test. Keep the earlier stage and its original result with the separate native failure.

A carrier rebuilt with a 333 µs earlier seek phase corrected the physical clock rounding. A fresh Matroska used all 90 earlier HEVC coded pictures without re-encoding them, all 140 selected AAC units and the unchanged predecessor. The native reader checked every block payload and timestamp and measured maximum errors of 333.334 µs for AAC and 333.334 µs for video. CodecDelay remained 21,333,333 ns and the predecessor time was −13,333,333 ns. The first played AAC block began at 8,666,667 ns, the first video frame at 20 ms. The complete decoded PCM matched the selected source slice. FFprobe's integer-millisecond timestamps still show up to 666.667 µs error, so the native clock and decoded evidence carry the claim. Matroska defines negative-timestamp data as decoder context during playback. [Matroska format, section 11.2](https://www.rfc-editor.org/rfc/rfc9559.html#section-11.2)

| Retained test | Receipt SHA-256 | Owned children and scope |
| --- | --- | --- |
| First stopped harness `91f5d2ef-d935-42cd-a1b1-04ebf5fbf728` | `3eb08563ef68641779e48447c5b18c5e826f2e24b5bef3375e9e2f2729fbfc83` | Zero, stopped at the bounded PCM read request |
| Copy without context `583be92d-ffe1-401a-bbd7-ed2f5e31a30e` | `79bdbef56fb7d910c37a7266497dc0e7b2a8564d9411d144ef0c8ac6ca1672e6` | Three, original decoded-count test failed |
| Copy with context `76a703ca-a353-4680-85cf-b6879c60d6a5` | `76559455ef9c71d215e6281accac4a3543f5e7d01fcbe19bb6e6c71ffc64bbe3` | Four, complete selected PCM |
| First A/V stage `6923fa4a-7a4d-4346-b483-bdbe59de0ce7` | `434b47e782618a33f7f342c33f02eb9084b9473123bb0d0ed51e7304beb30756` | Three, first native clock comparison failed |
| Fractional carrier `29a39f77-3012-49b0-a31c-49fb076a6857` | `9637a80627e13656c99b710c0fbfc427afd08e1b6b30739ee7331faa5177b945` | Four, complete selected PCM and corrected carrier phase |
| Corrected native A/V stage `60052173-8b42-4561-ac00-2e7aece90f86` | `5d99dbdc245adecebdf9e86ba03d7c65bf9a30c54f32f7e8841a7bd780ab7d1b` | Three, exact payloads, physical clock and PCM |

The final stage SHA-256 is `89ace6ce85367fd9d7d621ab77a6ddaa154b6a13215f9a803495ec5ad0e5e78e`. Its PCM SHA-256 is `d6d9a1b38ebd60a27cb28ae70d1d71440b2a8205eba1f7935355823515c19af1`. All 17 media children closed, every lease released, and zero product Starts ran. Regular Prepare still refuses packet-aligned range copy. Wire the held carrier, exact native clock and per-edge disclosure into a reviewed prospective service path. Use fresh independent accepts and refusals at several cut phases, including source edges and missing decoder context. Preserve the Resolve Encode producer proof when any shared source changes.

## Build a deterministic AAC carrier

November 30, 2026 Cairo. The main-side packet module now derives each physical Matroska block timestamp from the exact requested range and AAC source clock. It builds the temporary track directly from the contiguous predecessor and selected coded bytes. The carrier keeps the measured decoder configuration, the 21,333,333 ns CodecDelay and a negative playback time for the predecessor. The same prepared clock ledger verifies the staged AAC track's complete native timestamps, ordered payloads, channel layout, playback controls and file SHA-256. The exact zero-edge case remains unsupported on this 1 ms clock when the first selected unit cannot start at a nonnegative timestamp within 500 µs.

The scratch harness read the ordinary self-contained MP4 sample tables and exact packet extents from held source copies. Native decoder configuration and the original packet hashes matched independently. The carrier replaced the separate FFmpeg audio-trimming command. One direct CPU video encode per fixture combined the original selected video with that carrier through the pinned Windows pair. The frame filter includes the checked source timestamps and common requested origin.

| Project-owned input and cut | Video frames | Selected AAC units | Exact decoded stereo frames |
| --- | ---: | ---: | ---: |
| 150 seconds · 120.013–123.019 s | 90 | 140 | 143,360 |
| 32 seconds · 12.011731–13.074016 s | 32 | 48 | 49,152 |

The first direct stage proved the carrier round-trip. The final carrier verifier adds a guard against disabling the track or changing its playback controls. The distinct 32-second source verifies those final module bytes and a new cut phase. Its first presented AAC block is 20,666,667 ns after the requested origin, with a separate predecessor at −1,333,333 ns. Every coded AAC block meets its exact planned tick. Every selected stereo frame matched the separately held full-source PCM slice byte for byte. The independent native audio and decoded video clocks each stayed within 397.667 µs of their exact source times. Each direct proof owned three children and zero app Starts. All children and leases closed. Source and candidate file hashes matched their held identities.

| Retained test | Receipt SHA-256 |
| --- | --- |
| Initial stopped harness `eb3eb861-8ba4-456e-8875-01c2de6085cc`, no media children | `b6e7506debff727e8610b744015791accab629c3222f33e2ab1a2482d79347f4` |
| First direct carrier `eae1a507-ddb9-4249-8dd3-6a98a45ed1aa`, 53,657 bytes | `5de06a45fe63069525d0617ba217ddf534462a432a4b06272976130b4c80e809` |
| Final-byte independent source and phase `95dba873-2e79-4202-b192-e7e590804848`, 52,367 bytes | `9e7508db0a8433b775653af6f60f4a520ebf54d3b233bc1a51349f33880e6d2e` |

The initial runner incorrectly assumed a raw MP4 binary descriptor offset and stopped. The corrected harness parses the existing native descriptor structure. The final source file SHA-256 is `65ef154651c7a48e0641eacec0f6fa957c63b7bfb066fbd9761280cf5854d845`. The final 839,088-byte stage SHA-256 is `e84e27eef118a17ed3e8db577f029808d17e9f6e2639213b8696fa3298181f96`. The selected decoded PCM SHA-256 is `f91a1f064d2fdf190988d492489b30854447d0c2c7c5a54b0f5e972cf72eaddd`. The nine focused tests cover exact selection, context and alignment refusals, decoder configuration, forged receipts and sealed mutations to track enablement, the physical clock and payload.

The builder accepts bytes from its main-side caller and does not grant execution. The two raw proofs used an independently verified source join in the harness. Next bind that join and the privately owned carrier to the regular service, compare complete presented PCM and all final output controls, and expose signed edge differences on the current plan. Recheck after edits, cancellation and source replacement. Keep compatible Full and Precision practices and explicit refusal on other source or clock shapes.

## Bind the AAC carrier to its current source and stage

November 30, 2026 Cairo. The source observer now opens the selected MP4 as an ordinary single-link file and verifies the complete SHA-256 under the same bounded handle used for native metadata. It joins the inspected streams to their own track IDs, local references, AVC and AAC decoder configuration, single media edits, sample counts, disjoint extents and exact clocks. It checks the measured AAC roll group and neutral movie, track and media playback controls. The complete ISO mode counts atoms independently of the sparse metadata read limit. A focused test seals a payload larger than that limit and independently refuses insufficient atom and file-byte budgets.

Prepare retains source identity, exact packet extents and the clock ledger. It reads packet payloads only after an owned job reservation and a fresh complete source hash comparison. The carrier is created exclusively and used once with the original job's fresh stage. Before invocation the carrier and selected file are rechecked. The native AAC verification reads the same sealed stage and checks complete timing and payloads. A separate stage token cannot substitute. This source and carrier component grants no Ready or publication authority on its own.

The independently audited scratch run on the 32-second source selected 29.482101–31.956223 s. It refused a forged plan, a changed request, a changed source copy and a nonneutral native sound-balance mutation. Concurrent carrier requests yielded one owner, and a second consume and foreign stage both refused. A direct Windows 9.1 A/V encode then matched 74 video timestamps, 115 presented AAC units and 117,760 decoded stereo sample frames. The independent native audit matched all 116 coded units including the hidden predecessor. The first presented audio block was 666,667 ns after the requested origin, the context was −20,333,333 ns, and audio and video timing errors stayed within 434.334 µs. The selected sample data matched the complete source PCM slice byte for byte. The storage receipt completed without violations. All four children closed, zero product Starts and the media lease released.

| Retained test | Receipt SHA-256 |
| --- | --- |
| First source attempt `9e792841-9a05-4d4c-97ae-3c379cc34480`, one closed metadata child | `c3022db2b0c29527fe7f2c2ff1f28ed78bb91e0b312b6a3e0f076277174505ed` |
| Early source and carrier join `c1f885b7-0983-4e7d-a5d3-f141a4d6bd4c`, four closed children | `3ae76a99223953c1d6e866e1a903844b785ac42d23db2077b514167bd4b3660f` |
| Final source, negative controls and A/V stage `6b060d1a-cecb-4ce5-8955-15a2038238d1`, 61,290 bytes | `283ded3b31917b376525756508bc9f40228d90badc9eadfa5baea859bacc40bb` |

The first attempt refused the measured singleton audio alternate-group value. The observer now checks group 1 for the sole audio track and group 0 for video. The source component SHA-256 is `f19a7c179c0bb4d3f58369985ac3c8c5158321e53d55a34eb52bd69cfcfa40a6`. The final runner SHA-256 is `149ce5f071f5d4f6305ebaf7172c5be91b450212b9b04d0414e25e6bdb63a296`. The 1,961,275-byte stage SHA-256 is `f47b7b5f3d8dfc6688841ff628b210db95f12275e943d27f2cb4c92e6e956396`. The PCM SHA-256 is `c5c56a76925f2be34b794f5935879f950b71c85d59fa86e36000fc9825f264af`.

After removing two unused fields from the private record, a distinct 29.487101–31.956223 s cut verified the final module bytes. The five-millisecond change crossed an AAC packet boundary. The test preserved 74 video timestamps and selected 114 AAC units with 116,736 exact decoded stereo frames, plus one hidden predecessor. It repeated all seven refusals and closed four children with zero Starts and a released lease. Receipt `cc8a2f86-d72b-4d14-93e0-4fba79a04d0a`, SHA-256 `06abd58ac541d0fa3751292d9f3a54c611173a6eaaaeaab3eefbee79e8386d4f`. The final source SHA-256 is `b3a106ee623dd082a64c34d6a0871b21780eee2eb154234dfe572a26203a7187`, stage SHA-256 `c635c8708ceb48ddf262cc9d17db6b3270823738d6b448c25dba11a619885a61`, and PCM SHA-256 `7bcbdf847db9d1121040e221c9362248e7af2c4d70176304bfd097763235fc65`. The edit was confined to the AAC source component outside the Resolve Encode producer set.

Next wire this source ownership into the scoped Windows Time Range family, carry the owned carrier and exact final audio checks into the existing protected output lifecycle, and verify complete decoded video, audio and disclosure in the regular service. The new reader entry point changes the shared source pin. Existing Resolve Remux calls use the earlier ISO metadata path without complete-content mode. Retain their prior physical evidence and fresh affected contract regression checks. The raw-byte Resolve Encode qualification required explicit maintenance and a new stock run. [Resolve reader maintenance](2026-11-29_Regular_Windows_Resolve_Export_Compatibility.md#requalify-resolve-encode-after-the-native-reader-extension)

## Test two ways to speed up first inspection

November 30, 2026 Cairo. Compared the regular Windows 9.1 service Prepare on source `087289a3039a19a8bb93fd881aa9d18577b475ae` with two in-memory variants. One overlaps the first two frame windows only on a single-file batch. The other asks FFprobe for four decoder threads on each of the existing serial frame commands, leaving the two file workers in place. The trials used a fresh service, empty inspection cache and isolated destinations on F: for each arm. The source bytes were verified before and after. Operating-system pages were warm from copies and hashing. Timing spans the instrumented service request through its terminal receipt. It includes the owned-runner receipt costs and excludes application startup, the CPU capability test and desktop rendering.

| Comparison | Stock Prepare median | Prototype Prepare median | Observed outcome |
| --- | ---: | ---: | --- |
| Borrow the idle process slot, 150 s 1080p H.264 | 3.176 s | 2.846 s | Reached Ready in all pairs. One prototype run was 0.347 s slower. |
| Borrow the idle process slot, 6 minute 1080p HEVC Resolve export | 3.112 s | 2.693 s | Same `ENCODE_PRESERVATION_SETTINGS` refusal. |
| Four decoder threads, 150 s 1080p H.264 | 2.929 s | 2.227 s | Reached Ready in all pairs, 24% less time by median. |
| Four decoder threads, 6 minute 1080p HEVC Resolve export | 3.188 s | 2.595 s | Same `ENCODE_PRESERVATION_SETTINGS` refusal. |
| Four decoder threads, both files in one folder | 3.417 s | 3.095 s | One paired run. The same two workers and row outcomes. |

The single-source comparisons each used three pairs with order reversed in the middle. Metadata and complete normalized frame evidence matched, including timestamps, preroll, color and field data. A warm reprepare in both arms reused the saved evidence with no new probe. Cancelling at the borrowed worker's second child spawn closed both children, and cancelling the thread variant at the first frame spawn closed its one child. The remaining windows stayed unstarted. Both cases revoked the preparation and wrote no cache record. The timings and decisions apply to inspection. The harness did not encode or compare output media.

A separate component comparison ran default, one, two and four decoder threads twice in reverse order on both 1080p sources. All sampled evidence matched. Four threads reduced median frame time from 1.622 s to 0.942 s for H.264 and from 1.166 s to 0.914 s for HEVC. The 125-second 4K H.264 MOV holdout kept all three windows (60, 45 and 90 frames) and identical inspection evidence, and the frame step took 5.122 s stock and 2.328 s with four threads in one paired check. The reordered VFR Matroska kept all 40 sampled frames and the same evidence. The deliberately truncated MP4 retained its two failed windows and remained ineligible for caching under both settings. In the 20-minute TS case both modes retained all three uncached `FRAME_DECODE_ERROR` refusals, with the same complete diagnostic text apart from per-process hexadecimal addresses. Four threads was slower in that TS check. Keep ordinary TS on its existing frame command for the next candidate. The separate qualified Remux path does not use this Encode sampling decision.

Cold-profile overhead also includes the fixed-NTFS PowerShell helper. The OS child lived about 0.63 s median across 12 fresh single-file trials. It already runs once per selected volume and device per process. The runtime SHA-256 observation above provides the second first-session opportunity. Two earlier harness attempts remain in the owned scratch. One compared the filesystem identity of an original with a new copy and stopped with zero children. The second looked one directory above the cache record and stopped after five closed children. The passing retry checked each owned file against its own identity and counted records in the actual namespace. Use the separate runtime digest measurement above. The first full-Prepare runner overwrote two auxiliary hash timers on a warm repeat.

| Readback | Closed children | Receipt bytes | Receipt SHA-256 |
| --- | ---: | ---: | --- |
| Borrowed process slot `8c3a6ed1-b254-4ae5-9e11-4c2308414ec0` | 82 | 335,476 | `fcfff8c5f283b30a104d3b8111b139b93b591cb9889bdecdf21ce4ec580c6470` |
| Decoder thread comparison `507db3d7-7be7-4ab0-974c-38fcba4fab54` | 50 | 146,004 | `4984d3268a1dad8497b4a925a2dff596730fe1d3901301868ff3dddadb5b2fbf` |
| Four-thread Prepare `b57b3aae-0ada-41b0-b325-702179a6a6f7` | 81 | 334,933 | `27b836515858678fd077b018b6efaffd3b7779c771e528817ab5f1e98959f43a` |
| Four holdouts `092aa76a-d437-47b2-8d21-d145fd4dea09` | 24 | 122,798 | `3e5742deb00c695456e1bc2b6b56182e57c51e73b96bf84e6130f024285cf447` |

All leases were released. Peak concurrency stayed at two with zero Starts. The final owned ledger and host media-process census were empty. The unchanged source passed 109 focused direct tests, with one retained native metadata fixture skipped. The next application candidate should test the four-thread request on the existing ordinary Windows SDR H.264/HEVC ISO and Matroska frame probes. Include lower-core and mixed-media throughput, native progress and Cancel, the current cache and Start recheck, and explicit affected policy maintenance. Keep the borrowed process-slot variant separate until the thread result is qualified. Do not persist the volume eligibility verdict across sessions or use a manifest digest alone as current runtime identity.

With the lab process tree limited to four logical CPUs on the same twelve-logical-CPU PC, one fresh pair per case kept the observed evidence and result. The H.264 file reached Ready in 3.783 s stock and 2.860 s with four decoder threads. The HEVC file reached its same preservation-settings verdict in 2.946 s and 2.841 s. The two-file folder resolved in 4.260 s and 3.757 s. This measures restricted CPU affinity on the same hardware. Representative lower-core hardware, native user-interface timing and truly cold disk pages remain separate checks.

The CPU-limited receipt `1c0c7c45-e5b3-4dbd-9e0a-1d1206b9b9d0` recorded 38 closed children, peak two, zero Starts, a released lease and an empty final media census. Its 182,896 bytes have SHA-256 `e87c4b871e77cd9fc7e904cd05d6de14d9db1ef814dade1cea9c20c19e3f3fe0`.

## Verify packet-aligned AAC Copy in the regular Windows service

November 30, 2026 Cairo. The regular Windows FFmpeg 9.1 factory v12 offers explicitly selected AAC Copy for Matroska Time Range on the measured H.264 1080p30 BT.709 MP4 source shape with one 48 kHz stereo AAC-LC track, CPU HEVC slow CRF 25, and Keep Source. Precision remains the default. The initial source bound is 150 seconds and 128 MiB, with a 0.5–30 second request. Full input bytes, native track/edit/sample tables and complete decoded input bind the plan. The main-owned carrier includes one hidden predecessor. Start rechecks the original media and carrier. The sealed output must preserve every native mapped AAC payload and clock, all exact selected decoded float32 PCM, the planned video cadence and the existing metadata and provenance checks. The duration must equal the longer stored A/V endpoint. Protected publication rechecks the source, carrier and exact stage. Planned and saved edge differences derive from the same signed source-content fractions.

| Source and request | Video frames | Raw AAC blocks | Presented stereo sample frames | Stored A/V ends and duration | Audio edges |
| --- | ---: | ---: | ---: | --- | --- |
| 150 s, 120.013–123.019 s | 90 | 141 | 143,360 | 3020 / 3016 / 3020 ms | Start about 8.333 ms later, end 11 ms earlier |
| 32 s, 12.011731–13.099 s | 32 | 51 | 51,200 | 1088 / 1108 / 1108 ms | Start 20.269 ms later, end about 0.333 ms earlier |

The stock factory refused an exact aligned-edge case when this Matroska phase could not present its first packet within the frozen bound. Prepared Cancel removed the edge preview and refused the old Start. The running test cancelled the same encoder after frame 1 at 0.086 s, retained its zero-byte incomplete stage and published nothing. The service accepted three Starts, saved two outputs, closed 33 children, persisted diagnostic close sequence 53 and released the shared media lease. Independent readback checked all 128 exact producer pins, the Windows pair, both full output hashes and evidence, every native AAC packet and video tick, original PCM slices, stage identities, and cancelled provenance and storage closure.

| Artifact | SHA-256 |
| --- | --- |
| Stock service receipt `8363dbfc-51d3-4a40-9fd0-2c402e11cea3`, 257,055 bytes | `ffb4030a6945326d6c8a1e0e4620ffd23120713ba9d7e010e60777a375a7eb9f` |
| Stock runner | `1e74d5e3482e99c33062ec468f04b2bab055d364c56c76c7f23a02ef83d95d3d` |
| Long saved file, 2,404,923 bytes | `ccfc66dc1dab25d376153acb79a04bfca198f110cb16f2077fb4fb6c55cd2918` |
| Short saved file, 906,572 bytes | `2377118c5c3be0ea19262646bdbf7a68ea2657f121f198698c876f2cfc3a08a9` |

The original two-output prospectus `f7d7e53e-b56f-499a-95e4-50bc1a749e27` remains on its observed intermediate bytes, receipt SHA-256 `d4d4e1856b0e07988724ff140ad0f64c6ae4b20d4aeaa7d35946864cfdbe4fe2`. The later `56858313-bf93-4e6f-a5ac-c5cfd8799d18` stayed failed after a successful long save because the runner reused a retired folder ID (SHA-256 `f03fdd9afa261b2e0ac355327ec59b7d2012253cd4f2a3797245087483a2764b`). The separate `97a392a1-8e40-4a17-9093-5a5cfb5bc949` stayed failed after a successful audio-dominant save and a closed live cancellation because the runner assumed that a job stopped before sealing would expose an output disposition (SHA-256 `c5a83cb65123e03091b56cac997310506310f3d08f9d2bd985a8ba2670f9c5f1`). The corrected stock run checked the cancellation and the actual absence of a final file. A transient FLAC diagnostic wording change was corrected before the final 409 focused tests, all passing. Eight selected Linux source, exact-plan and relocation tests also passed.

This verifies the named Windows service route and renderer disclosure behavior under direct tests. Native desktop acceptance for that display, other audio codecs and sample rates, alternate source layouts, and Linux-native behavior retain their own gates. [Fresh Resolve regression](2026-11-29_Regular_Windows_Resolve_Export_Compatibility.md#verify-resolve-encode-after-packet-aligned-aac-integration)

## Enable faster first inspection on Windows

The Windows 9.1 service uses four decoder threads on cold ordinary Encode for known SDR H.264/HEVC MP4, MOV and MKV up to UHD pixel count, with at least four available logical CPUs. The extension and demuxer must match. With eight or more logical CPUs, one eligible file with three windows can use the spare worker for start and middle. Both settle before the end probe, and evidence stays in timeline order. Mixed folders keep one probe per file worker. The original metadata command, windows, coverage, time and byte limits, fail-closed diagnostics and cache policy are retained.

| Active service comparison | Baseline | Optimized |
| --- | ---: | ---: |
| 150 s 1080p H.264, Prepare to Ready median | 2.928 s | 2.097 s |
| 6 minute 1080p HEVC, Prepare to the same pre-reseal verdict median | 2.903 s | 2.150 s |
| Both 1080p files, one mixed-folder pair | 3.256 s | 2.847 s |

Single-file results used three pairs. The baseline turned off only the CPU eligibility signal on the same 12-logical-CPU host. The app cache was cold and Windows pages could be warm. Timings include the owned runner and exclude app startup and rendering. All 18 metadata calls omitted the thread option. The 51 successful frame calls matched their baseline commands after removing only `-threads 4`. Ordered evidence and cache records matched. A separate frame-only comparison improved all nine pairs with the spare worker on top of four decoder threads. The 4K median for that step went from 2.101 s to 1.583 s.

The timing run remains failed overall. Its final assertion assumed call order matched spawn order. Both live children closed with cancellation and no end probe or cache record followed. The corrected follow-up reached the same result and a fresh service reached Ready. Warm reprepare reused the record with zero tool calls. All six benchmark file hashes matched by separate readback. The timing and recovery runs closed 87 and nine children, with two at peak and zero Starts. The separate component comparison closed 57 children. All leases released and the final Windows media census was empty.

| Readback | SHA-256 |
| --- | --- |
| Combined component `53cffe40-1719-4a05-9ea2-b2f893696cec` | `7852047dc360347fbaead5af0b259d6bccae909bf7a427322c2395576fdbca51` |
| Timing run `3ddcda08-f469-402d-8ebc-65ef3b0bccd7` | `dc61db22327c796325c9bb3384f0ce59e1eafb1f0955c3951e6e564fb7251991` |
| Passing Cancel and cache recovery `f3f12022-4ba6-4c6b-b1fa-68d3891aa410` | `d91e977520a4158fa81c8dfbd00bb89ba900a06085fcf52265c6405004b0ef0e` |
| Fresh stock Q04 `38ca0755-9858-401a-8e71-d84923e8a408` | `9e9c2b6715d7753aee64f70751b28c4d9c5f7828e1ab49049d27a76d90fca6fd` |

The Q04 regression saved twice and cancelled a third active encode, with 33 closed children. The 125 focused inspection, cache and source-seal tests passed, with one fixture skipped. Eight Linux source and relocation checks passed. The earlier Q04 CI [46440785147](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46440785147) failed both jobs on a test that still expected the v11 catalog identity. The scoped correction retained the selection and resource assertions and passed on both runners [46441451673](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46441451673). [Resolve regression](2026-11-29_Regular_Windows_Resolve_Export_Compatibility.md#verify-resolve-encode-after-faster-first-inspection)
