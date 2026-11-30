# Regular v0.7 GitHub-hosted Windows and Linux checks

November 29, 2026 Cairo. Ahmed asked to run Windows and Linux checks in parallel off his PC. The existing Shared Core Contracts workflow ran on the approved integration branch with pinned Node 24.22.1 and read-only repository access.

## Baseline and correction

The November 29 manual run checked commit `377ee6fb0c1edc08e32f63237488f7b79225ef42` and tree `0919cab4994c9e31a7d1163f12a2930b9f9d5d8c`. Both hosted jobs started at 02:22:20 Cairo. Windows passed 532 tests. Ubuntu passed 777, failed 6 and skipped 4. Two chapter cases showed a generic message ahead of the established Linux-specific explanation. Three malformed chapter-data cases added that generic message after an existing stream refusal, which also failed their parent test. All cases still blocked Remux before copying. [Retained baseline](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46206054142)

The shared workspace now uses the chapter-carrier message as a fallback when there is no more specific assessment or service refusal. The fallback no longer suggests a different container. Chapter-carrier restrictions still prevent Start, and the current Linux source pins were updated for the reviewed bytes. The older qualification evidence remains historical.

## Push-triggered confirmation

The workflow now runs on pushes to `codex/v0.7-windows-integration`. The integration checks cover the IPC and protocol, preferences and diagnostics, exact range and packet boundaries, TS seek evidence, in-memory AVC checks, generic chapter refusal before Start, real Linux shell behavior with a stub, injected Linux runtime, and Windows storage admission. Both runners started at 02:27:24 Cairo on `f104ae96b0f5dd75da8d5c5302fc847a73e631f8` and tree `77137bb3d6da2d67773dba9791b9787938e5f266`. Each checked 247 source files for syntax. [Successful push run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46206459275)

| Runner | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Windows Server 2022 | 664 | 0 | 0 |
| Ubuntu 24.04 | 941 | 0 | 4 |

Ubuntu skipped three Windows-only adapter checks and the opt-in historical FFmpeg 9.0.2 probe. The in-memory AVC, shared chapter-refusal and Linux shell steps use explicit test-name filters. The full media-dependent suites and historical launcher roster assertion were outside this run. The local full synthetic Remux service trial hit the output-volume reserve. Its remaining cases need sufficient scratch or a test-only capacity fixture. The production storage floor still applies.

The hosted test results establish regression coverage for these selected contracts. Exact normal-service media, the 6 s/GB target, visible desktop and accessibility QA, and Windows and Linux package qualification have their own receipts and gates.

## Verify the November 29 matrix and offline build

Both hosted jobs started at 05:38:09 Cairo on exact commit `57835c36eb92c79e9ad307bcccfdc8eff391e681` and tree `5c20498acdd0908ccaf83d9a35ab68f08effd12f`. The added service tests cover owned-stage cancellation and failure export. Windows passed 672 reported cases, with zero failures or skips. Ubuntu passed 949, with zero failures and four existing skips. These totals sum the contract steps in that run. [Exact Windows and Ubuntu matrix](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46221254012)

A path-triggered Ubuntu job independently verified and exercised the pinned Siso module closure offline. Both test packages passed. Two equal binaries were produced in ephemeral scratch. [Hosted Siso run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46221254042) · [Siso custody](2026-11-29_Regular_Linux_Historical_Input_Custody.md#verify-a-hosted-offline-siso-build)

A separate Ubuntu run verified the exact signed Noble Base archive and passed all 36 bounded-reader cases. It read one pinned package-status member and found 91 installed tuples. This run establishes the metadata starting point for the Linux toolchain graph. [Hosted Noble Base run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46222861811) · [Exact inventory evidence](2026-11-29_Regular_Linux_Historical_Input_Custody.md#read-the-authenticated-package-status-on-hosted-linux)

The next Ubuntu runner passed 136 reader and resolver checks and twice simulated the same toolchain transaction using the fixed signed snapshot. The exact graph and the first incomplete XZ attempt have their own receipts. Windows and Ubuntu both passed the parallel product contract checks at the corrected code revision. [Hosted toolchain run](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46224546018) · [Exact product matrix](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46224545996) · [Lock and package inputs](2026-11-29_Regular_Linux_Historical_Input_Custody.md#lock-the-ubuntu-build-toolchain-inputs)

The dedicated Ubuntu job provisioned the exact signed build root and ran C and C++ probes under a separate unprivileged identity. Its namespace and loop device closed. Both normal hosted platform checks passed on the same revision. [Hosted build-root smoke](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46226711027) · [Regular Windows and Ubuntu checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46226710986) · [Exact build-root evidence](2026-11-29_Regular_Linux_Historical_Input_Custody.md#provision-and-verify-the-isolated-noble-toolchain)

## Add dependency-free Linux package preflight to the matrix

The Linux integration job now selects six existing cases for the inert package scaffold. They check plans and notices, path and release-claim refusal, relocated source integrity, package-relative executable naming, exact recorded engine pins and absent input owners. The five portable cases passed locally on Windows. The sixth is Linux x64 specific and refuses Windows at its platform guard. Independent review matched all 186 planned application files to their recorded hashes and Git index bytes, and confirmed that the workflow excludes the two ASAR-dependent cases. The added step uses the pinned Node runner and disposable source copies. It runs before any native package manufacture, app launch or media test.

The service manifest and the inert builder still require the earlier package pair. The two newer hosted outputs matched one another. Their private custody and a reviewed runtime rebind remain prerequisites for using them in the regular Linux service and package. The older launcher assertion retains the historical 276-row topology. The selected relocation case exercises the current 169 active source pins. [Selected package tests](../../tests/linux-inert-package.test.cjs) · [Linux engine recovery](2026-11-29_Regular_Linux_Historical_Input_Custody.md#verify-the-reproducible-linux-ffmpeg-902-pair)

Both hosted platforms passed on `3d3803bc032e15f29e8b1322acc6126d13d4865b`, tree `f42ee4c6ba494787f93ec0b8cf4b6bb0b873bc14`. The new Ubuntu step completed all six selected cases with six passes. Windows skipped the Ubuntu-only step and completed its own selected contracts. [Exact matrix and job logs](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46235103349)

## Check service diagnostics and Windows package inputs

Seven controlled service cases passed locally on Windows with Node 24.14.0. They cover capability and inspection failure, observed tool versions, fixed warning text, and private state-directory redaction across state, history and export. The integration matrix runs these cases on Windows and Ubuntu. The fixtures use inert text and injected results. A failed test can report a generated fixture path.

Six Windows packaging input cases also passed locally. The Windows matrix checks recorded runtime and notice identity, observable refusal of missing or changed inputs, version selection, source and artwork hashes, and ASAR lookup rules with stubs. In a separate read-only preflight, all 123 selected working source files matched their Git blobs under Git path attributes at `f261744f70ac443fdaf9c0cb87702611a3a66872`. The verified manifest binds regular FFmpeg 9.1, its two binaries and 24 notice entries. The portable build selection pins Electron 44.7.0. The private preflight report has SHA-256 `323055ecadf4eb52eb6f397b84321cd6bf0e564884477466dbc49ec84ae0ead6`. [Diagnostics cases](../../tests/diagnostics-service.test.cjs) · [Runtime manifest](../../resources/regular-windows-engine-manifest.json)

The portable smoke runner still expects the previous `0.6.0` artifact and older application interface. Use the current acceptance matrix and exact final inputs for S. Installer, portable and native acceptance remain open. This change only runs existing controlled checks and does not build or launch an artifact.

Both hosted platforms passed on `362a6bda306106005465b96eb47523f217c27e96`, tree `6bd0c626f3139fb05f8e99799f414f8903f1b9df`. The diagnostics step passed on both. The package input step passed on Windows and was skipped by its Ubuntu condition. [Exact hosted results](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46244456981)

## Verify the Windows Precision FLAC source batch on both runners

Windows Server 2022 and Ubuntu 24.04 both passed Shared core on exact integration tip `dbcca0a8ba48056fbc29d636ed45f5b9c221411e`. The matrix ran the regular Windows family and owned scratch checks and the two portable ctime fixtures. The Ubuntu leg ran the existing native Linux shell, injected runtime and inert package-source checks. Qualification for the physical Windows CPU and NVIDIA media cases comes from their own exact service receipts. The Linux private engine and clean-target verification remain open. [Exact hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46302476429)

## Verify the longer Full AAC-copy source batch

At `47880f1aa971f9512478d529332b311129849d19`, Ubuntu passed. Hosted Windows reached the four ctime evidence fixtures and observed the original ctime after the first permission change in the 1440p case. The Windows job remains failed. The affected check stopped inside its test setup before testing the collector response. [Original hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46311426201)

The fixture now waits between up to three actual permission transitions when the filesystem reports the same ctime. Before testing the collector it requires changed ctime, identical bytes, and unchanged file identity, link count, birth time and mtime. Ten consecutive Windows passes across all four fixtures confirmed both the pre-collection refusal and the in-collection warning. The change is confined to the test helper.

Both Windows Server 2022 and Ubuntu 24.04 passed the rerun at `e958a4afd403456b7dfcdc8bfa67a0365dcb5695`, including the four ctime checks. [Exact fixed hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46311988758)

Both hosted jobs also passed on the resource-derived Windows v11 tip `b76e1f77e897fd210e784aa94bbc3ddd7ca0e6f6`. The physical 150-second Encode proof has its own receipt. [Exact v11 hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46314712995)

## Verify updated Windows package source inputs

November 30, 2026 Cairo. At the clean integration checkpoint `61bfbc004ec848e1e039bc7c108cdb9e9b239db6`, all 124 selected tracked sources matched their Git blobs and the 24 loose FFmpeg notice bodies matched the runtime manifest. The 2,698,217-byte source set has canonical manifest SHA-256 `cc7ebe289b4f1353de3d1f1cef2f501296d05cb67d6e86615dd80e900d07ae01`. The private 5,598-byte preflight receipt SHA-256 is `e800e1df37f25ad8e7c597ff8976f76cac927d8a9deee15fd31e3fdc9be95893`. It records Electron 44.7.0 and the local packager metadata. Final-source regression and Q/R verification precede package manufacture.

## Run the Resolve preservation contracts on both runners

At `66e91c14eb3da1141a891f67350b9d93a4527adb`, hosted Windows passed and hosted Ubuntu failed the newly selected preservation tests. An inert Windows drive path could not form a host-absolute file identity on Ubuntu, which stopped the fixture before the consent and stale-selection checks. [Retained hosted result](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46318661117)

The test now resolves inert paths on its host for the original input, changed input and output. The 57 Resolve color, preservation and service cases passed on local Windows. The product source and the Windows factory qualification remain at the same runtime bytes.

## Verify the v12 Resolve route on both hosted runners

The first hosted run of the physical factory checkpoint `e9910dcdb6be523eee5d798a80c64249cd9ae6e3` failed in Windows when the raw checkout did not activate the 38-file Resolve Encode seal. The Ubuntu run independently failed an exported-policy snapshot that still expected the v11 Remux entries. A controlled Windows Git export took the same 38 paths from the index. With automatic line-ending conversion, it matched zero pins. Without conversion, it matched all 38 and loaded the policy. A separate export comparison verified object equality and order for the existing eleven Windows rows and six legacy rows. [Retained hosted failures](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46422915825)

The corrected workflow preserves Git bytes during checkout. The catalogue check binds the independently compared v12 export. Eight local checks and the full hosted source jobs passed on Windows Server 2022 and Ubuntu 24.04 at `7ea1a9ee7ca3d61a1a30ebe6d588fc21bba5c13e`. The changes affect checkout and test expectations. Native Linux media and package proof remain separate. [Passing hosted checks](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46423532954)

## Test the matched Linux engine in a fresh hosted runtime

November 30, 2026 Cairo. GitHub Actions builds the two FFmpeg 9.0.2 pairs in independent Ubuntu 24.04 x64 jobs. Build B verifies its two executables and three generated configuration files against the recorded SHA-256 digests, then copies exactly those five files into a fresh signed Ubuntu Base filesystem. The second filesystem has a different UUID. Its pinned runtime packages are installed offline. The unprivileged test checks and captures both ELF and loader dependency closures. It encodes a generated 12-frame H.264 clip, counts and inspects it with FFprobe, and decodes it with strict error handling. Both jobs retain build files and captures on their ephemeral runners. The workflow records the checked digests and bounded status lines in its logs.

The first hosted run on `e81aa14bae7fbd797df1852804c273c6272cd182` stopped before compilation because Ubuntu returned HTTP 403 to the default Python request for its archive keyring. The identified project client returned the same expected 3,607 bytes with SHA-256 `80a36b0a6de2f69f49d2df75ef473ccde121e9e190b9ea01d20a4f63778d5c31`. The next attempt verified the base but received gateway errors on different objects from the dated snapshot. A bounded retry kept the pre-existing acquisition deadline and verified several more signed inputs. Snapshot package payloads then repeatedly returned service unavailable, and one snapshot index timed out before its response headers. These runs retain their original failures. [Original keyring failure](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46475021069) · [Snapshot gateway failures](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46475551815) · [Snapshot timeout and service errors](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46476634655)

The revised intake keeps the dated snapshot as the source of signed package indexes and locked identities. The official Canonical Archive supplies versioned package bodies, with dated snapshot fallback for a missing live-pool file. A read-only HTTP check through the revised fetch verified every one of the 104 bodies against the original sizes and SHA-256 digests, totaling 122,798,260 bytes. No signature, dependency version, original digest or release scope changed.

The successful run checked commit `4be077a561314ce7e205762ce24b9ffb821f0925`, tree `60e5cf857722a669dab144d24cec1f4c1d9f6c11`. Both build roots passed their six codec smokes. The two binaries and three configurations matched one another and the previous paired results. The fresh runtime reported both loader closures, completed the 12-frame test and released its namespace and loop device. Its installed-package list SHA-256 is `0997d46fddc12ee6a92b6b8c2661514cae2a833ddcb43b6ca385fa35288251c6` and its checked loader receipt SHA-256 is `2c9a49b5bce924b2d6ef256abf63898b2eb445f4e3c560d6c3a217192a52c789`. The run returned zero uploaded artifacts. [Matched builds and native runtime](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46477927744) · [Fresh runtime job](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46477927744/job/142057035473)

The Windows and Ubuntu source contracts and the dedicated Linux toolchain and base checks passed on the same commit. The logs establish a hosted Linux engine result. The durable private engine kit and a normal regular Linux app run are still due. Ahmed requested a pause after these tests. Q and R remain partial, with the regular Linux candidate and final packaging ahead. [Windows and Ubuntu source contracts](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46477927491) · [Native toolchain smoke](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46477927753)
