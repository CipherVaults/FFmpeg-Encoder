# Regular Windows 9.1 route and evidence reconciliation

The six Remux and seven specialized Encode cells in the Goal trace to the historical Windows 9.0.2 qualification snapshot. The regular Windows 9.1 factory selects its own policy catalogs. The matrix below keeps the older receipts, confirmed successor coverage, and remaining gaps visible against the original Goal. A missing successor remains open under that Goal. [Historical release reference](2026-11-21_Windows_Release_Engineering_Continuation.md#alpha-the-engine-change-is-not-a-string-replacement) · [Current Remux catalog](../../src/remux-catalog.cjs) · [Current Encode factory](../../src/operation-controls.cjs)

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

## SubRip Time Range

Regular Windows Encode catalog v3 now has a separate CPU HEVC Matroska Time Range path for one plain SubRip track. Two current normal saves had exact video timing and five preserved cues each. The stereo case also had exact PCM. The app reports original and output times for the clipped cues. Three Prepare refusals, the late-source refusal, live Cancel and an occupied-destination check passed with current main source. Wider subtitle handling and the seven historical specialized Encode cells above retain their separate evidence obligations. [Normal SubRip evidence](2026-11-21_Regular_Windows_Subtitles_and_Chapters_Laboratory.md#qualify-subrip-time-range-through-the-regular-windows-service)

## Evidence reuse boundaries

Retain the 1,340 historical TS results and every historical failure as recorded. Inputs are reusable after equivalent identity and permission checks, and the independent linear frame and PTS method stays reusable. Existing outcome rows become historical when the runtime, policy, admission rules or material dependencies change. The remaining 364 historical comparisons carry no automatic 9.1 credit. Prioritize exact fresh normal-service proof when an unverified row affects promised behavior. Fixture identities and per-row decisions still need an inspectable inventory where the older raw row list is outside this checkout. No historical comparison was replayed in this reconciliation. [Current TS acceptance boundary](2026-11-21_Regular_Windows_9.1_and_TS_Seek.md)
