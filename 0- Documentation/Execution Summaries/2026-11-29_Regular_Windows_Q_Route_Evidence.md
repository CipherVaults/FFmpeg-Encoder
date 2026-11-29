# Regular Windows 9.1 route and evidence reconciliation

The six Remux and seven specialized Encode cells in the Goal trace to the historical Windows 9.0.2 qualification snapshot. The regular Windows 9.1 factory selects its own policy catalogs. The matrix below keeps the older receipts, confirmed successor coverage, and remaining gaps visible against the original Goal. A missing successor remains open under that Goal. [Historical release reference](2026-11-21_Windows_Release_Engineering_Continuation.md#alpha-the-engine-change-is-not-a-string-replacement) · [Current Remux catalog](../../src/remux-catalog.cjs) · [Current Encode factory](../../src/operation-controls.cjs)

## Full Remux

| Historical source and target | Regular Windows 9.1 normal-service evidence | Open scope from the historical route |
| --- | --- | --- |
| MPEG-TS to MP4 | Moving single-program H.264 and AAC at six fixed seek targets with exact first displayed frame and PTS, receipts `e4e470f0` and `e46bfb30`. Wide normal publications in `6cba4e28` and `351376db` retained their timing-miss verdicts. | Different intentional offsets, video-only transport inputs and the historical long input require a supported exact fixture and fresh evidence. The measured rate of 16.529 s/GB remains above 6 s/GB. |
| ISO BMFF to Matroska | The current regular policy has no applicable route. | Requalify the old bounded video and audio pair through the regular factory. |
| ISO BMFF to MP4 | Two exact AAC tracks in normal service `7f033563` on mixed and twin holdouts. | The historic single-AAC path needs a disjoint regular policy and exact proof. |
| Matroska to Matroska | H.264 with two flat chapters `b0f690f2` and H.264 with one plain SubRip track `133545fc`. | The old rich case with audio, ASS and font attachment retains its earlier scope. |
| Matroska to MP4 | A measured exact AAC sample clock and an explicit 64 ms earlier option in `66eaf0ec`. Ahmed requires a per-file decision before audio is shifted. | Generic video-only and audio-omission coverage still needs its own evidence. |
| ISO BMFF to MOV | The current regular policy has no applicable route. | Requalify the finite CFR and VFR cells with the current runtime, including refusal where clocks cannot be carried. |

Standalone MP3 to MP4 is an additional finite 9.1 path. Both `c54ffba8` and `ef8f6ade` confirm exact compressed audio and protected lifecycle for their scoped inputs. Keep the Apple compatibility wording. [Current MP3 service record](2026-11-21_Regular_Windows_MP3_Normal_Service.md)

## Specialized Encode

The historical matrix consists of three short SDR precision-AAC range cells (CPU and two NVIDIA runtime tuples), two 1080-to-720 Full AAC-copy cells (CPU and NVIDIA), and two short SDR precision-FLAC range cells (CPU and NVIDIA). Their old exact-pair receipts keep their identity. The current normal regular CPU paths are the bounded precision-AAC range with explicit discard `5a7990fb` and the proportional UHD Full and 1440p source families. The earlier regular receipt `197d924e` covers UHD Full to 720 and 1440p range to 720 with precision FLAC. The generated 125-second UHD source also passed normal service at 1440p (`8ec712d7`) and 1080p (`372799c3`) on the same current 9.1 build and production policy. Current physical NVIDIA specialized qualification and the other earlier operating cells are distinct requirements from CPU proof. [Historical execution index](2026-10-29_Claude_Continuation_and_Native_Runtime.md#slice-q2a-the-nvidia-cell-re-measured-on-driver-62114--november-12-cairo) · [Current Windows resize evidence](2026-11-21_Regular_Windows_CPU_Resize_Default_Service.md)

## Evidence reuse boundaries

Retain the 1,340 historical TS results and every historical failure as recorded. Inputs are reusable after equivalent identity and permission checks, and the independent linear frame and PTS method stays reusable. Existing outcome rows become historical when the runtime, policy, admission rules or material dependencies change. The remaining 364 historical comparisons carry no automatic 9.1 credit. Prioritize exact fresh normal-service proof when an unverified row affects promised behavior. Fixture identities and per-row decisions still need an inspectable inventory where the older raw row list is outside this checkout. No historical comparison was replayed in this reconciliation. [Current TS acceptance boundary](2026-11-21_Regular_Windows_9.1_and_TS_Seek.md)
