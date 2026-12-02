# Regular Windows 9.1 Remux timing

## December 2 · Windows candidate review decision

Ahmed approved taking the Windows v0.7 candidate to review with the TS-to-MP4 speed miss visible. The handoff must show the measured 3.750 s fixed plus 14.964 s per decimal GB alongside the target of 3 s fixed plus 6 s/GB. On the 287.5 MB example the measured interval was 8.052 s, 3.327 s above the 4.725 s target, with stream copying excluded. All 24 first-frame seek comparisons matched in picture and timestamp. The recorded timing verdict remains `measured-target-miss`. Final candidate acceptance and release publication require separate owner decisions.

## December 1 Windows workbench timing and first-frame seeking

The Windows desktop also completed the visible source-check cancellation. It showed **Checking source · ts-av.ts** and an enabled **Cancel Remux** button. The test clicked that button after the application read 262,144 bytes from the source of the active job. Its own abort signal closed the held read. The verified 13,561,426-byte private stage was retained and no final output was published. The app exited with code 0 and released the media lease. The test temporarily held one successful source read to make the action reproducible. It gives no measurement of unassisted click latency. Receipt `249f29b0-a2b1-4685-ab78-07b48f5d24c2`, SHA-256 `d4e595f7024a8ff9ec237e3ad45c3b1a1c2c110c4e1a636db8efe53fe1cc42a5`.

Three earlier desktop attempts stopped before Start. The test harness first assumed the Electron entry module would be exposed by the bootstrap, then assumed the Windows shell launcher and Electron had the same process ID, then captured the service while it was still preparing. Each original failure was retained. The successful run verified the loaded product entry and launcher relationship and awaited the actual ready, running and cancelled service states.

The regular Windows 9.1 service completed nine TS-to-MP4 jobs in three balanced rounds on the integrated v15 Remux catalog. Each source was about one minute long. The timed interval starts at Prepare, ends when the service reports the saved file, and excludes time spent in the stream-copy process. The targets are 3 seconds fixed plus 6 seconds per decimal GB.

| Source size | Median measured interval | Target | Time over target |
| --- | ---: | ---: | ---: |
| 14,331,992 bytes | 3.964 s | 3.086 s | 0.878 s |
| 106,187,288 bytes | 4.641 s | 3.637 s | 1.004 s |
| 287,544,872 bytes | 8.052 s | 4.725 s | 3.327 s |

The fit between the smallest and largest medians was **3.750 seconds fixed plus 14.964 seconds/GB**. The previous matched fit was 4.381 seconds plus 14.964 seconds/GB. Fixed time improved in this run. Throughput still misses the target. The measured miss remains open for Ahmed's release decision. Prior tests of a read window and packet queue did not produce a dependable improvement.

Eight fixed seek targets per source returned the same first presented picture and timestamp as independent linear decoding. A separate readback found zero mismatches across all 24 expected/observed frame hashes and timestamps and all three 1,800-frame linear source/output sequences. All nine jobs saved. The run closed 132 media children, released the lease, and recorded zero live children and zero closure errors. Its overall status is `measured-target-miss`. Receipt `6c9b59cd-b84e-4158-b2f3-634a516be3f0` has SHA-256 `a249f1b3ec8b653a6d70496ff0095a9bfcfd13669cbb4f60793170d06aa93028`. The 1,340 historical comparison rows retain their original scope.

The default service completed two MPEG-TS → MP4 copies on the rebuilt
Windows 9.1 pair. The two generated sources have the same 60.032 s
duration, 1080p30 video, 1,800 H.264 pictures and 2,814 stereo AAC
packets. The encoder rate differs. Both source files and both verified
outputs were retained. The final report binds the current source and
runtime and uses only runtime and state directory as factory inputs.

| Coded source | Prepare to Ready | Copy child | Copy close to terminal | Full wall excluding copy | Speed envelope |
| --- | ---: | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 3.066 s | 0.077 s | 3.703 s | 7.169 s | 3.086 s |
| 110,020,420 bytes | 21.722 s | 0.189 s | 22.580 s | 44.710 s | 3.660 s |

The 3 s fixed plus 6 s per decimal GB envelope missed on both cases.
The two-point fit estimates 0.875 s fixed and 197.28 s/GB post-copy.
Including Prepare and other service work outside the copy child gives
1.545 s fixed and 392.34 s/GB. Removing the measured exclusive harness
intervals still gives 196.76 s/GB post-copy. The fitted intercepts are
provisional estimates from two sizes. The underlying disk cache was
warm from source sealing. The receipt reports logical read operations.
Physical file I/O and cold-cache throughput remain unmeasured.

The high source and output packet dumps emitted 465,767,710 and
464,936,936 bytes respectively. Their child lifetimes were 21.173 s and
20.622 s. The source retained its exact packet clocks and the published
output matched the sealed essence. The packet-dump traversal is the
first performance investigation. Measured lifetimes include backpressure
from the collector, so the timing alone cannot apportion the cost
between FFprobe and the JavaScript consumer.

- Run `7a11e48a-9bfd-4f5c-98c7-8d86f1473056`. Report SHA-256
  `89f50158402ba5a09f84d38bcc540d76f6d237aad46fbd1941f709df3d0fb5e1`.
  Status `measured-target-miss`, exit 2. Two successful Starts and
  protected outputs. All 21 children closed and the lease was released.
  The final external census was empty.
- Source revision `fc024edef22f7b02c095739c5afacdca2b098161` plus the
  timing-only harness recorded in the module pins. The controlled
  `20261126T225059Z_q2o-windows-timing-harness` receipt records
  115 passing tests and exit 0. SHA-256
  `eaeb6988703988a968103a553ad8cbed65fa37613079d678a97bfdf544f2b479`.

This measurement keeps the target open. Quick copy remains design-only.
Keep the successful packet proof and the speed verdict intact. Any
further run must recheck its actual storage reservation above the
25 GiB floor. Native Linux, full R and final S remain outstanding.

## Matched input optimization

The same two input files were read under their original SHA-256 and
filesystem identities. The repeat ran high first with new output and
state paths. It kept the 25 GiB scratch floor and checked the exact
product reservation before each Start. Its supplemental operational
margin was 32 MiB because the sources were already retained in place.

Source acquisition uses complete FFprobe metadata and packet SHA-256
with sequential raw FFmpeg data streams for the regular Windows pair
within the 20,000-record budget. The source integrity walk, packet
ordering, exact clocks, codec admission, and before-Ready guards still
apply. A narrowly typed disagreement can use the legacy collector after
the read closes cleanly on the same input. Larger record budgets use the
existing streaming collector. Neither path admits a new source shape.

For the MP4 output, a private native sample walk binds every packet to
its ordinal, exact file extent and key flag. Each extent is read under
the held stage identity and its raw hash must match independent FFprobe
metadata. Output packet checks, edit-list checks, complete coded header
validation, endpoint decodes and the file seal still apply. Both fresh
outputs reproduced the baseline's complete packet and timestamp
transcripts. Independent readback joined all 9,228 output samples to
their actual nonoverlapping MP4 extents and hashes.

| Coded source | Prepare to Ready | Copy child | Copy close to terminal | Full wall excluding copy | Speed envelope |
| --- | ---: | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 1.252 s | 0.076 s | 2.459 s | 4.119 s | 3.086 s |
| 110,020,420 bytes | 2.903 s | 0.189 s | 2.916 s | 6.215 s | 3.660 s |

The post-copy fit was 2.391 s fixed plus 4.776 s per decimal GB.
Both measured post-copy times were below the unchanged envelope. The
full run excluding the copy child fit 3.804 s fixed and 21.911 s/GB,
and both cases remained above the envelope. The source-origin storage
cache was warm and the case order differed from the baseline. These
measurements cover the stated sizes and Windows TS route. The
broader end-to-end and long-source timing targets remain open.

- Matched run `daeaab42-3eeb-4dcd-93c4-d05dec2277b8`. Report SHA-256
  `30838413eefd0e6a28a5dc88acf3b9c4106b9865aa421bf5f72bc83000dd9853`.
  The combined verdict remains `measured-target-miss`, exit 2. Two
  protected publications, 27 closed children, media lease released and
  final external census empty.
- Current normal TS seek run `5974ea64-4fea-4b0e-a972-aebd3368ddd2`.
  All 240 linear frames and all six exact first-frame hashes and PTS
  values matched. The before-Start cut-head refusal held. All 23
  children closed. Report SHA-256
  `859bcdc70b829f152a058a86aec18a0888ac2218901f354851ce02e99e927b1d`.
- Final test receipt `20261126T230432Z_q2o-windows-binary-transport-final`
  records all 204 checks passing, including a same-length wrong binary
  payload that recovered only after the child closed. SHA-256
  `13e924b9458c34ab5a83a7080b9974e486039cb30bc748accb046d3dbea0386e`.

## TS parser source checkpoint

Source `edb4beaf96d0bc1e701adf6e424ad9bb647e7a48` reduces repeated work in the native TS assessment. It passes each complete 188-byte chunk prefix to the existing integrity walk in one call, copies the partial tail and uses a bounded native search for the same Annex B start code. Every transport packet, native clock, refusal, NAL boundary, byte limit and packet hash comparison remains required.

382 transport and native inventory checks passed, as did four additional direct framing and timing checks. Three current Linux source and inert-plan checks passed with the historical pins preserved. The focused split-tail receipt `20261127T004735Z_q2o-transport-chunk-and-annexb-boundaries` is SHA-256 `8abac84cb5268b6c5f6cc3867f483be6a49579a0a2c5d206b68ced7f8bb72d0e`.

The existing measured combined-service verdict remains a miss. This change has no new normal-service timing, publication or seek receipt yet. Reuse only the exact sealed low and high inputs under the previously approved timing guard. Preserve the full timing envelope, exact packet joins and final first-frame/PTS comparisons.

## Held MP4 sample read-ahead

Source `4d5fd026d810d2ad923921e5a35273a63b54ff59` uses one bounded 1 MiB window to read already inspected native sample extents from the held staged MP4. Samples crossing windows use exact reads. An offset reversal switches the remaining samples to exact reads. The conservative physical read bound is twice the stage size. The exact sample ordinal, offset, size, key flag, independent FFprobe SHA-256, completeness, held/path stamps and full output seal still apply. The receipt continues to record logical payload bytes. Cancellation is checked on window hits and reads.

A read-only helper benchmark reopened the two saved MP4s on their recorded identities. Each pass independently matched all 4,614 packet hashes per file. Four samples per file followed one untimed exact-read warm-up. The old per-packet read and the current production helper measured:

| Input | Old helper | Current helper | Read calls |
|---|---:|---:|---:|
| 14.34 MB TS | 180.02–180.30 ms | 26.16–26.38 ms | 4,614 → 25 |
| 110.02 MB TS | 296.34–315.83 ms | 133.87–135.51 ms | 4,614 → 205 |

Receipt `artifacts/v0.7/q2o-regular-performance/saved-extent-io-26eb00ad-f4e7-4b98-95c1-fe54dcd4e994/production-helper-results.json` SHA-256 is `28a26136d95225a009352ff44b13c5b15940c3ce8fec524ab03f0ff0975d74a7`. These are warmed sample-reader timings on retained outputs. The last actual combined service result remains a miss of 3 s fixed plus 6 s per decimal GB. The pinned matched pair needs its normal-service timing and final-source linear first-frame/PTS comparison. The fixed 25 GiB floor and the separately recorded 800 MiB run allowance still apply.

The broader Windows controlled run recorded 703 passes and 23 failures, SHA-256 `e9e3a57f38a97f81c7a9b44664d9fbed0f92b86ab621fbe6b7c87635a1815c6d`. Both new read-ahead regressions passed. The same 23 failed case titles reproduced against the exact parent module bytes on the same Windows D: volume, SHA-256 `98caea081b9673a5ab55c2b29ec4e906fca37716ff3b60a25458ae17566126d1`. The failed cases include storage-admission-dependent scenarios and a MOV refusal-code expectation. Both failed receipts are retained. The three platform-neutral Linux source and inert-plan checks passed, SHA-256 `e511267aaa1620cf56d6edf93d1c34bd3363943d84597ff2c2a04841d0ab00fb`. Historical package source pins remain intact.

## Current Windows Prepare only

At `8cb12d0fd1d9057a49f8085caccddd798eb1556f`, the ordinary Windows service prepared the two exact matched TS inputs from their sealed paths in read-only mode. The fixed 25 GiB scratch floor and a separate 128 MiB Prepare-only allowance applied. Both inputs reached Ready under the active regular 9.1 policy. Each source recorded all 1,800 video and 2,814 audio packets. Complete content, packet transcript, decoder parameters, cadence, clock and admission fields matched the previous observed source results. Source seals matched before and after.

| Input | Previous Prepare | Current Prepare |
|---|---:|---:|
| 14.34 MB | 1.252 s | 1.071 s |
| 110.02 MB | 2.903 s | 2.545 s |

Each time is one warmed observation of normal Prepare. All 11 owned children closed, maximum one at a time. Both output folders were empty, there were zero Starts, and the lease released. Report `artifacts/v0.7/q2o-regular-performance/smoke/b85808d6-02a6-49bd-9c4a-e7f9afa4e460/report.json` is SHA-256 `58b72be1341d23feece3480277105e0a5a53c1a9e78bb6113d7f6e50e9f05961`.

The first Prepare-only launcher raced its own input and output folder registration. The service refused it with `[BUSY]` before any child or Start and the lease released. That retained report `095c30b5-ba49-41c7-bc73-da51b65746b8` has SHA-256 `2cdf54173f77243c8b28b930030516f809852338c7787fa85b2a549b11091a5d`. The fresh launcher registered folders sequentially.

The full-service result remains the earlier measured target miss. Exact current-source seek and full timing still require their respective 768 MiB and 800 MiB allowances above the fixed floor. The Prepare-only run adds current source-side evidence and leaves those verdicts open.

## F scratch normal seek and timing

Ahmed authorized use of F: for scratch on November 28. The two finite
Windows harnesses use an explicit flag and fresh project-owned run
directories on fixed NTFS. Project reports and the exclusive media
lease stay on D:. D: retained its 25 GiB minimum. F: had to pass
25 GiB plus 768 MiB for seek and 800 MiB for full timing before each
run, followed by its existing per-case output/evidence and monitored
growth reserves. The existing F: personal-media folder was outside the
run. Product source and the verified regular Windows FFmpeg 9.1 pair
were the same for both runs. The change was limited to the owned proof
harnesses.

The ordinary TS Remux service published one protected output from the
pinned generated lab fixture. A separate linear decode of all 240
frames agreed with the first presented frame's SHA-256 and exact PTS
at all six frozen targets. The cut-mid-GOP input was refused before
Start. The 23 observed children closed and the lease was released.
Run 6245a0a7-af01-4021-8b22-a7643f605a34 has report SHA-256
e387649762ca31f2200460b03439d8874af1adc4e99d103628903c588afdbbf6.
The earlier 1,340 TS rows remain historical evidence. This run
establishes the current normal-service result for the stated
project-generated fixtures.

The matched full run then read the original sealed D: pair and wrote
new staging, diagnostics and outputs to F:. Both cases published with
the qualified route's disclosed warnings. The previous run used D:
for both inputs and outputs, which limits comparison of latency across
the runs.

| Coded source | Prepare to Ready | Copy close to terminal | Full wall excluding copy | Speed envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 1.370 s | 2.827 s | 4.644 s | 3.086 s |
| 110,020,420 bytes | 2.867 s | 3.574 s | 7.073 s | 3.660 s |

Both full measurements exceed the envelope. The two-point fit for full
wall excluding copy was 4.280 s fixed and 25.385 s per decimal GB.
Each post-copy measurement fell below its envelope. The post-copy fit
was 2.715 s fixed and 7.807 s/GB, above the separate slope target of
6 s/GB. The run retained its measured-target-miss status and exit 2.
The 27 observed children closed, the lease was released and the final
Windows census found no integration app or media process. Run
1d3769fa-10de-43be-860f-29a14c184777 has report SHA-256
ccf76b14d3f0f2e46d73bba858f9a3b997a28156ffc7b9bb06d0c3d4233d6351.

The controlled Remux harness and transport suites passed all 104
checks. Log SHA-256
f9c86f3cf4ae94ed85981e6b858114ffb4aef5a14864e5d73fa7b936d3785e9c.
Full timing remains open at the recorded target. Quick Copy remains a
design. Native Linux and final package qualification retain their own
inputs, host and acceptance gates.

## Native PES payload feasibility

The two sealed timing inputs were scanned read-only. The first private
pilot reconstructed complete video PES and extracted AAC frames,
matching both streams' byte totals recorded by the existing FFmpeg
data-stream children. The follow-up independently ran the pinned
Windows 9.1 FFprobe packet-hash observation once per input. Three
native passes per input then matched every stream ordinal, packet size
and raw SHA-256 for all 1,800 H.264 and 2,814 AAC packets per input.
Both original source identities and hashes matched before and after.

| Input size | Native read and packet hash check |
| --- | ---: |
| 14,335,940 bytes | 32.7 to 37.1 ms |
| 110,020,420 bytes | 183.2 to 195.9 ms |

These are warmed checks on two admitted 188-byte TS files. The private
prototype does not perform the normal collector's full codec, timing,
admission or output checks. The measured opportunity is to replace
the two serialized source payload acquisitions while retaining the
independent FFprobe hashes, native integrity and all current
verification. The prior full F: run spent about 0.94 s on the two
high-input acquisitions. The candidate route still needs an
integrated implementation with typed fallback, negative controls,
exact transcript parity and full timing and seek receipts.

Two read-only FFprobe children exited 0. Zero Starts and zero owned
media bytes were recorded. The lease was released. Run
c4ea530a-0cf9-4ec2-97c3-193264e9265f report SHA-256 is
b18fa7a5c3230a26fe01ffa43e3b7a81e9c41a8bcdc2d740eeec338816e23bc5.
The previous target miss remains the current full-service verdict.

## Current Windows native PES acquisition

Regular Windows 9.1 preparation uses one bounded held-source TS read
for the existing finite packet budget, after the complete native
integrity walk and independent FFprobe packet-hash observation. Each
complete packet still has to match its independent stream ordinal,
size and SHA-256 before the existing codec, cadence and clock checks.
A typed byte-projection disagreement can reuse the complete FFprobe
metadata with fresh collectors after the source handle closes and
the held file and path are rechecked. Binary disagreement can still
use the legacy packet dump. A source change, cancellation, deadline
or other verification error stops the attempt. The receipt counts
reads from the native attempt even when it falls back.

The matched Windows service read the same sealed D: inputs and wrote
new state, evidence and outputs to F:. Both cases used the native PES
path without fallback and reproduced the complete stream records. Each
protected publication retained the existing visible route warnings.
One warmed measurement per size is available at each revision.

| Coded source | Prior to current Prepare | Prior to current post-copy | Prior to current full wall excluding copy | Envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 1.370 → 0.837 s | 2.827 → 2.253 s | 4.644 → 3.503 s | 3.086 s |
| 110,020,420 bytes | 2.867 → 2.223 s | 3.574 → 3.046 s | 7.073 → 5.830 s | 3.660 s |

The measured full-service target still misses. Its two-point fit was
3.154 s fixed plus 24.323 s per decimal GB. The post-copy fit was
2.134 s fixed plus 8.288 s/GB. Both post-copy observations were within
their point envelopes. The fitted post-copy rate still exceeds 6 s/GB.
The run retained exit 2 and its measured-target-miss status. It had
two Starts and 23 closed children, down from 27 on the prior F: run.
No causal drive or repeatability claim follows from these samples.

The current normal Windows TS seek also used native PES. It matched
all 240 linear frames and the first-frame SHA-256 and exact PTS at
each of the six frozen targets. The cut-mid-GOP input remained refused
before Start. One Start and all 21 children closed. Both runs released
their leases, had no closure failures and left an empty process census.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched full Windows timing | fc4c31a6-1e24-4bc5-92d2-97cd3b9d9b1f | 13f8496fee1756ff376139c3e15ff4cc689608f1c81f7387bf71cbca3beeed0f |
| Current normal TS seek | 7ccd108a-64b7-4beb-8d7b-7d48fb90cc3e | 0b3bf393ee27fde1a58bcc52eaa1c9252a0dbecc093a278b0e49397b2c51c007 |
| Transport and Remux harness checks | 108 passed, no failures | 768fad568499769a94f4ed048c38a0f02ac33a079922c22531d8b4a68ca8c89c |
| Linux source and inert plan checks on Windows | 3 passed, no failures | a65e1dda9c7bba4fdecb97f7f33dd1829a29c79c028cb0321ef8cdd85e69cef5 |

These receipts cover the current Windows finite route and exact inputs.
The earlier 1,340 TS rows remain retained. The unchanged target,
long-source timing, actual native Linux and final package qualification
remain open. Quick Copy remains design-only.

## Overlap closed evidence syncs

The regular Windows TS collector now starts syncing the already closed
private evidence streams before the complete H.264 header check.
Verification continues while that bounded batch drains. The collector
still syncs every stream and both terminal records on the success path.
It checks the opened file and named identity before and after syncing,
and awaits all started handles before recording either terminal result.
A Cancel while the last sync is held denies collector authority.
There is no change to media children, thresholds or publication rules.

The same sealed D: inputs, F: state and outputs, regular 9.1 binaries
and normal factory were used. Both jobs matched the prior complete
stream evidence and published valid protected outputs. The matched
measurements each have one warmed point.

| Coded source | Terminal sync wait, prior → current | Post-copy, prior → current | Full wall excluding copy, prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 354 → 83 ms | 2.253 → 2.314 s | 3.503 → 3.616 s | 3.086 s |
| 110,020,420 bytes | 474 → 47 ms | 3.046 → 2.737 s | 5.830 → 5.690 s | 3.660 s |

Six earlier stream syncs ran during verification. Their measured
wall times were 187 ms and 174 ms. All eight stream syncs and both
terminal output syncs still occurred in each case. The current
post-copy fit was 2.251 s fixed and 4.421 s per decimal GB. Both
sampled post-copy points and the fitted pair met the limits. The full
service fit of 3.306 s fixed and 21.675 s/GB still missed, and both
individual full-service points were over their envelopes. The low full
point was 113 ms slower than the preceding sample. The full run kept
its target-miss verdict and exit 2.

On the current code, exact normal-service TS seek again matched all
240 linear frame hashes and timestamps and all six first presented
frames and timestamps. The cut-mid-GOP source was refused before
Start. The two timed jobs closed all 23 children. The seek job closed
all 21. Both leases released and the final application/media census
was empty. The three retained output hashes were rechecked.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched timing | 0e046748-32a3-43dd-aeac-eb60585d6dc2 | 1f2033c3702c9972038cd92d93e244e3a694bd8e7b653b9702686d2afb396566 |
| Current normal seek | 3313c9cd-d112-4556-829f-35edc8f0d23c | 18ae270c4086e770afac6b6e2bf6cab4acf6088b716c045465b32d35f769f7bb |
| Transport and harness | 112 passed | d7f2eab61979acece8971cf4242dfc9d5634e1a40813e66fa8083b5e5f69c038 |
| Shared durability and guard mutants | 9 passed | 17f6ed91437b08c2dd7977ee5156ef728703d1b5fe005bbebae6cab26f2a201 |
| Linux source and inert plan on Windows | 3 passed | fd8215a4852ecf586f0e1a47eab8575a429b6f121a38c118ecae4224294215e2 |

R native short-window cancellation remains separate from the
controlled late-sync test. Native Linux, long-source timing and final
packages are open. The 1,340 retained historical TS rows are unchanged.

## Read-only metadata and PES overlap feasibility

After each exact input passed a fresh complete native integrity walk,
a private helper compared serial and overlapping execution of the
independent FFprobe packet-hash observation and held native PES read.
The two modes matched all 4,614 packet sizes and SHA-256 values per
input and reproduced each complete FFprobe row digest. The original
full source hashes and identities passed before and after. Each mode
had one warmed observation per input, with the order counterbalanced.

| Coded source | Serial | Overlapped |
| --- | ---: | ---: |
| 14,335,940 bytes | 289 ms | 240 ms |
| 110,020,420 bytes | 789 ms | 615 ms |

These times cover the two acquisition steps and exclude the common
integrity pass. The private parser does not provide normal service
codec, clock, fallback, provider or publication authority. Four
FFprobe children closed with exit 0, one at a time, with zero Starts
and an empty scratch output. The lease released. Run
96e8279c-833d-43a3-8ff2-d43226b02609 has report SHA-256
8e111e4a4f3a76cb3767f980028cef6e80e190bd9a5f747f35b16342347913ed.

A separate no-child check found the actual runtime observer's initial
CPU observation took 84–89 ms on an already verified OS-warm 9.1
pair, and subsequent observations or current checks took 5–6 ms.
These small measured effects leave the larger full-service timing gap
open. No product change follows from either helper result.

## Skip eligibility work on a Remux cache miss

Remux checks for a possible exact inspection cache record before
querying fixed NTFS eligibility. An absent record takes the fresh
inspection path after the same source identity is rebound. Possible
records still go through storage eligibility and full cache lookup.
A corrupt object cannot authorize reuse. Encode cache storage and the
separate same-folder eligibility path remain in place.

On the measured fresh profile, both inputs still used fresh inspection
and the exact Windows 9.1 native PES method. The cold storage-helper
child from the prior matched run was absent. That child previously ran
for 404 ms, or 419 ms including the executor window. The current
exercise again read the retained sealed D: pair and wrote both
protected outputs to F:. All packet, clock, endpoint and complete
stream records matched the prior results.

| Coded source | Prepare, prior → current | Post-copy, prior → current | Full wall excluding copy, prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.888 → 0.917 s | 2.314 → 1.960 s | 3.616 → 3.251 s | 3.086 s |
| 110,020,420 bytes | 2.236 → 1.748 s | 2.737 → 3.003 s | 5.690 → 5.223 s | 3.660 s |

The full-service intercept fit 2.956 s, inside the 3 s fixed
limit. The fitted rate remained above 6 s/GB at 20.603 s/GB.
Both raw full-service points remained above their envelopes by 0.165 s
and 1.563 s. The current post-copy fit was 1.804 s and 10.900 s/GB
despite both raw post-copy points meeting their individual envelopes.
The earlier 4.421 s/GB post-copy fit remains a valid observation of
that run. The current sample does not reproduce it. The code change
is in Prepare and gives no causal explanation for the post-copy change.
All timing samples are single warmed points. The latest full run kept
its target-miss verdict and exit 2.

Normal-service TS seek on the current code matched all 240 linear
frame records and all six first-frame and exact timestamp witnesses.
The cut-mid-GOP input was again refused before Start. The timing
run closed all 22 children and the seek run closed all 20. All three
verified outputs were independently rehashed. Both leases released.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched timing | 8c87c60c-6f1a-4cda-9227-0b09d3788d66 | 0d1f85db06f9dd1204a8c64c002517098e860c7b5da199c6a08b400e22e650f1 |
| Exact normal seek | 3fc57f6b-713b-441f-858f-86376be65e8a | e6a565e13794d67dae1583b325e6e8e21d14dc69be53f7f50eafa19166b184ed |
| Cache and EncoderService checks | 108 passed | 7830f5c10ac1c31ddb05475f96959fa17433f0602c150bc634dcb8a799aa9111 |
| Transport and Remux harness checks | 112 passed | d8d38e16ae09064db9fd10cb63557835d4c14b149753dbe8da5a9af28f629ead |
| Linux source and inert plan on Windows | 3 passed | 8f396e716973efc8bdae809accd2dd647e03ea788f29b2c4dfad9230e9b89aee |

The historical Full and HDR producer seals are retained. Both already
had raw source drift. The cache producer adds one mismatch, at 20/32
and 41/69 respectively. No historical qualification was renewed.

## Overlap native PES with independent packet metadata

Windows source `87a06d4343e1e36c15c5df8bc669f3ddf61a1875` retains the complete TS integrity walk before admitting the independent metadata child. The native held-file read and the child then overlap. The native reader waits for the exact stream and ordinal under the existing memory and packet bounds. FFprobe finishes independently. The verifier joins both operations and the held source closure before checking complete packet counts, codec headers, or selecting a fallback. A late FFprobe failure takes precedence over a typed projection mismatch. A recoverable metadata cap cannot hide a terminal native failure.

Fresh normal Windows 9.1 Prepare and Start used the same sealed D: TS pair and new F: destinations. Each source and output kept the same complete packet, clock, endpoint and stream evidence as the prior matched run. The independent packet-probe admission to source-header admission interval fell from 466 to 356 ms low and from 1,113 to 698 ms high. These intervals include the surrounding custody checks. Both cases used native PES and kept the same child limit.

| Exact source | Prepare prior → current | Post-copy prior → current | Full excluding copy prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.917 → 0.758 s | 1.960 → 2.016 s | 3.251 → 3.152 s | 3.086 s |
| 110,020,420 bytes | 1.748 → 1.343 s | 3.003 → 2.728 s | 5.223 → 4.544 s | 3.660 s |

The combined fit was 2.943 s fixed and 14.551 s/GB. The post-copy fit was 1.909 s fixed and 7.441 s/GB, with both sampled post-copy points under their envelopes. Both fitted rates remain above the 6 s/GB target. The full-service points missed by 0.066 and 0.884 s. These are single warmed measurements. The run retains its timing-miss verdict and exit 2. The output packet child and complete H.264 coded-header check account for 633 ms of the 712 ms high-to-low post-copy difference. The final interval after endpoint proof was 618–629 ms.

The current exact normal-service seek proof matched all 240 independent linear frame records and the first frame hash and exact timestamp at all six fixed targets. The separate cut-mid-GOP preparation was refused before Start. Two timing publications and the one seek publication passed their normal verification with 22 and 20 closed children respectively. Both leases released. The historical 1,340 TS rows are preserved and remain historical for this runtime.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched normal timing | bb00bf35-ad31-4904-8077-c342b199a3f4 | 4ce3b0d13d89cb4bf80216756842022b19f3e7042766e35b031b60d09a238f12 |
| Exact normal seek | f656e784-b1ac-45ed-b041-7417b9a198a4 | 78f88f391a2b3f3daa2eabc9aa25b38d6ab36f20134dbf5908c75fc177a0d9fe |
| TS transport | 73 passed | c6f412f08261dbe85820180213c3f027d85b2a5df2a66e4e31505dfdde640deb |
| Remux harness and budget | 52 passed | 6e2cd53b7a53a2fc45a6f3751185efdfbd7b93e751703d978812761d5d432732 |
| Linux source and inert-plan checks on Windows | 3 passed | cec5f9249857abb0496bd7e5c6b5a3aed2679f0a43212c15ac8cef9f3abcc792 |

The shared transport source hash and current Linux loader entry were rebound. Independent file checks matched all 169 active source rows and 199 inert source rows. The earlier Windows filter included one native Linux builder test by mistake. Its platform refusal is retained separately with SHA-256 `32cd7aadf86dc8f4ee7d9ae32d18f266b3888a9634a6fe885e0c8aa8f788210a`. Native Linux custody and qualification remain open.

## Read-only output validation scheduling

One sealed 107,213,605-byte MP4 from the verified matched Windows run was checked on F:. The experiment used the exact FFprobe packet and FFmpeg H.264 coded-header commands from the saved run, with the transient stage argument replaced by the verified retained output path. Input file identity and SHA-256 held before and after. The two checks ran once serially and once paired, with the same pinned Windows 9.1 runtime.

The serial pair took 900.115 ms and the paired sample 536.456 ms. Both FFprobe captures had 4,614 rows and 2,246,745 bytes with the same SHA-256. Both complete coded-header passes reported empty stdout and stderr, exit 0 and complete closure. All four children closed, with peak two live and zero remaining. The lease released. There were zero Starts and zero outputs in this read-only test.

This is one warm sample of the two commands on a retained file. Production work must retain the complete independent packet comparison, same-stage ownership, strict terminal failure handling and child settlement before the endpoint pair. The existing normal-service timing miss and target remain in force.

Receipt `cbs-overlap-d1f2de7f-513e-4a37-9292-4000c80a1ac6` SHA-256 is `173153ed22071b04ee2d52d18a26b333337a881843da7647e985417b38e92b3f`. The first setup used the evidence-collection flag as a publication receipt and stopped before launching any child. Preserve that setup miss `cbs-overlap-e0e6f889-4b95-4f89-8b4b-53315864f9c9`, SHA-256 `06b3405b3a784dc61a772b4e488d8d4cafda3542a6e3226fc0e7026a8e7db31e`.

## Pair the two normal-service output checks

Windows source `834eeb9dc46a437e493a7b0f0e6fbf604450da20` starts the independent output packet probe and the complete H.264 coded-header tool on the bound stage after native sample extents and independent raw stream headers are available. The existing two-child group owns both invocations. Both settle before endpoint decoding and the complete receipt. The full held-sample and canonical transcript comparison must pass before the output coded-header result applies to the source. A group stop keeps a genuine independent packet error and retains observed nonzero close diagnostics even when pipe drainage finishes later.

The exact matched Windows 9.1 run reused the same two owned TS sources and wrote new protected outputs on F:. Both retained identical complete stream, clock, endpoint and native-sample evidence. The packet and coded-header children overlapped by 62 ms for the low input and 416 ms for the high input. The retained packet captures match the prior exact command results. All children closed under the existing cap.

| Exact source | Prepare prior → current | Post-copy prior → current | Full excluding copy prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.758 → 0.827 s | 2.016 → 1.726 s | 3.152 → 2.932 s | 3.086 s |
| 110,020,420 bytes | 1.343 → 1.284 s | 2.728 → 2.302 s | 4.544 → 4.045 s | 3.660 s |

The low point finished 153.575 ms inside its envelope. The high point remained 384.692 ms above its envelope. The combined fit was 2.766 s fixed and 11.625444 s/GB. Both post-copy sample points were inside their envelopes, and the post-copy fit was 1.640 s fixed and 6.019785 s/GB. The raw post-copy difference exceeded its allowed spread by 1.893 ms. The wrapper-excluded 5.716706 s/GB fit is a diagnostic measurement. The single warmed pair retains the measured timing miss and exit 2.

The fresh normal-service seek proof matched all 240 linear source and output frame rows and the first frame hash and exact timestamp at all six targets. Cut-mid-GOP was refused before Start with `REMUX_TS_HEAD_NOT_KEYFRAME` and zero additional invocations. The timing and seek runs closed 22 and 20 children respectively. Three protected outputs independently rehashed and both leases released. The earlier 1,340 comparisons retain their historical scope.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched normal timing | 9a4c76e8-badd-4ed6-8843-44107a412913 | f8e6dfd826cbf6a47570825fbf9ba5ddf7f6411203730957bb92283a97801d38 |
| Exact normal seek | c5b0227e-51f2-40e7-90e6-46d7e2b32403 | bf2e5fb6d493761a46f04b9a3422863a48d9605e3f5198f6565ba4e54a2d3da7 |
| Affected runtime, collector, service and harness | 253 passed | b8bc0ca3078dd12732af13ccd865a41e13171d368d5a940e1fe04d1fa249d582 |
| Linux source and inert plan on Windows | 3 passed | b1adfdba5f367600d40dbed8027d539173e85c6bf8f96ee82cea85cafd76d39f |
| Raw producer and source-pin readback | 169 active, 199 inert | 65ed153fd3064476fcb617617911c18cfdcda07e0d1f953e3e4b0a5dbb133adc |

Historical Full and HDR raw seal drift remains 20/32 and 41/69. Both historical catalogs are inactive. The current Linux source checks are static on Windows. Native Linux and packaging remain open.

The broader service suite first ran with its owned test paths on D:. Its retained log recorded 213 passes and 23 failures across that mixed run, including live output-space refusals. An exact parent copy on F: gave 36 passes and one failure. The remaining case expected a generic MOV shape refusal for a chapter carrier already refused by the specific auxiliary-track guard. The corrected test asserts that specific refusal and adds a chapter-free video-only MOV to exercise the original shape guard. Both assert Start refusal. The full separate service suite on F: then passed 37/37. Product storage and MOV admission rules kept their existing thresholds and order.

| Service test evidence | SHA-256 |
| --- | --- |
| Initial mixed D: run | 9c4005c08174428692dc97a181095ea5c9d82e0a126905189f8af151a26b0823 |
| Exact parent on F: | 65d3576db02aad2b0eeffdc23e010c3e0d00da18857687f5fcfa14d48fece190 |
| Current F: run with corrected fixture | 7b0b83f9cccc27cab54b2933e9c59509e54e7acdf0f466c196c66ba632718d7d |


## Overlap raw output headers with native inventory

Windows source `e701fe6d918a2e43a07c8688ddd37ef88f1d8525` begins the independent FFprobe stream-header read while the native MP4 inventory scans the same stamped stage. The regular Windows runtime and its existing two-slot permit qualify this scheduling change. The collector checks the private prepared-source token and both held and named stage identity. Both observers settle before native cross-inventory and extent checks, followed by the unchanged raw-header interpretation, packet and coded-header checks, and endpoint decoding. A late native inventory refusal can have one raw-header child already settled. The refusal exits before packet or endpoint work.

The exact rebuilt Windows 9.1 normal service read the same two owned inputs and retained two new protected MP4s on F:. Both verified and were independently rehashed. The 13,564,603-byte low output SHA-256 is `e44e7e2f86fe14fa46152f949eea1968190295a5128aaa11c685398227fdd5d6`. The 107,213,605-byte high output SHA-256 is `306e24a1a9b1ccf58174bdca0eae6ba29a6c5f1532f40799c909eea9f20d753a`. The factory received only runtime and state directory. The comparison uses the preceding paired-output run and one current warm sample per point.

| Exact source | Prepare prior → current | Pre-copy prior → current | Post-copy prior → current | Full excluding copy prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.827 → 0.751 s | 0.380 → 0.401 s | 1.726 → 1.914 s | 2.932 → 3.065 s | 3.086 s |
| 110,020,420 bytes | 1.284 → 1.320 s | 0.458 → 0.527 s | 2.302 → 2.346 s | 4.045 → 4.193 s | 3.660 s |

The low point was 21.180 ms inside its envelope. The high point was 533.240 ms over. The two full-service points took 132.395 and 148.548 ms longer than the preceding measurements. The current full fit was 2.895753 s fixed and 11.794254 s/GB. The raw post-copy fit was 1.849276 s fixed and 4.514839 s/GB, with both raw post-copy points inside the envelope. Both raw post-copy samples took longer than before, by 188 ms low and 44 ms high. The change in the fitted rate reflects the smaller gap between those two points. The wrapper-excluded post-copy rate was 4.640251 s/GB. The normal run retains exit 2 and its measured-target-miss verdict. At the measured input spread of 95,684,480 bytes, the full-service high-to-low gap has to shrink by 554.420 ms to meet 6 s/GB. The raw header child started earlier, and the interval from initial output validation proof to the first packet or coded-header child changed by −49 ms low and +22 ms high. The native inventory has no separate phase clock in this run, so these samples cannot isolate the impact of header scheduling.

The fresh normal-service seek matched all 240 independent linear source and output frame rows and the exact first presented frame hash and presentation timestamp at each of six fixed targets. Cut-mid-GOP refused at Prepare with `REMUX_TS_HEAD_NOT_KEYFRAME`, zero additional child invocations and zero Starts. Timing and seek closed 22 and 20 children respectively, with all protected outputs retained and both leases released. The 1,340 earlier comparisons keep their historical scope.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched normal timing | 9055a31a-0d7d-4793-859f-901bc7dfdf82 | fb26df91233a70cc119bc3c1697c89c7b70ca9b74f0b672a80bbae0917972c9f |
| Exact normal seek | 7c8f69b4-f26b-4cb8-90d7-a62949e1315e | 874531540af42e010bef222e2ec1d0749626b7dce3471f71d91cada0331030df |
| Final transport, inventory and evidence suite | 502 passed | 226eb837acfd60db49e11113175bc533b1a7e1bc65a8cb7c916736d872b87fe4 |
| Linux source and inert plan on Windows | 3 passed | 439176740e08b07c07fe4da8cffbcfc56ff17665360ebf97fc6c3d9e7b43c1d9 |
| Source-pin readback | 169 active and 199 inert | 73e244bef1e69c65a4ca67904d7084a3f3c353ca4738d7a93895c0a06793476a |

The retained intermediate fixture log is `d8446b13747cc8e0e576629b9de0e76110429f1977e57c360d54019ad7faacb4` with 84 passes and one failure. Its movie-rate mutation reaches a later edit-list check. The final test uses an unclassified, correctly framed atom to trigger the intended inventory refusal and tests that only the raw-header child could run and settle before that refusal. It also checks wrong held identity before any raw-header child and cancellation closure. The affected Linux pins describe source-only Windows checks. Native Linux custody and packaging are still open.

### Read-only native sample-prefix comparison

On the two sealed paired-output MP4s, an in-memory reader joined adjacent AVC NAL length and header reads. The experiment matched each file's recorded identity and SHA-256 before and after. Four alternating inventory calls per file produced identical full inventory and ordered extent digests, read the same 81,617 bytes each time and retained 1,800 AVC and 2,814 AAC extents. The read count fell from 7,535 to 3,874 on both files. Two serial calls took 209.574–221.364 ms high and 229.188–231.770 ms low. Two joined calls took 126.344–203.165 ms high and 114.479–117.156 ms low. All eight held file handles closed. There were zero media children, Starts or outputs. The lease released.

The isolated implementation has no product effect and covers valid saved files only. The two files have equal packet counts and equal inventory read savings, so it supports testing fixed overhead. A product change needs exact malformed-length and logical-budget handling for its scoped AVC samples. For the large full-service rate gap, the next focus is the held packet digest and redundant canonical AVCC materialization, followed by independent review of the complete TS integrity walk. Preserve all packet, NAL, clock, and ownership checks.

Receipt `native-prefix-a30628db-e442-4a70-a94a-b1a4895cae1b` SHA-256 is `2fe1cf20e61dfec2ef98e464bf0001b930c0ce2aa6bb3325ab4af9f127ef5904`.


## Reuse the independently verified held AVC digest

Windows source `194b2a5f1020b01062d5b1866f4921cc919f344b` verifies the exact held MP4 sample SHA-256 against independent FFprobe metadata before interpreting AVC. The bound four-byte AVC packet is already in canonical framing. The regular held-output lane keeps its owned buffer and locally computed whole-packet digest while checking complete NAL framing, in-band SPS/PPS, first IDR, ordered NAL types and lengths, and each NAL digest. It retains the independent coded-header check and later endpoint verification. Annex B and short-length AVCC continue to materialize canonical packets. The held reader's ownership copy remains.

The current normal service retained two new protected outputs from the same matched Windows TS inputs, on F:. The regular Windows 9.1 binary pair, qualification policy, runtime path and factory inputs match the previous run. Both outputs independently rehashed with their held and named identity. The 13,564,603-byte low output SHA-256 is `49f059b54d79c1b0292bc1fde58e9b51306aadd5e04140fcd6552ed17548de65`. The 107,213,605-byte high output SHA-256 is `d754dea673a508b6da40eb85873aa702bc2d81bf80bd19f6216769d503b6c70d`.

| Exact source | Prepare prior → current | Pre-copy prior → current | Post-copy prior → current | Full excluding copy prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.751 → 0.752 s | 0.401 → 0.404 s | 1.914 → 1.790 s | 3.065 → 2.946 s | 3.086 s |
| 110,020,420 bytes | 1.320 → 1.303 s | 0.527 → 0.505 s | 2.346 → 2.265 s | 4.193 → 4.074 s | 3.660 s |

The low point was 139.531 ms inside its envelope. The high point missed by 413.675 ms. Full-service times improved by 118.351 and 119.565 ms compared with the previous samples. The raw post-copy points passed and the fit was 1.718833 s fixed and 4.964232 s/GB. The full fit was 2.777585 s fixed and 11.781562 s/GB. The full rate improved by 0.012693 s/GB, equivalent to 1.215 ms at the exact size spread. The remaining full-service spread deficit is 553.206 ms. The packet child ran 280 → 261 ms low and 591 → 529 ms high. These intervals include file reads and backpressure from the consumer. The coded-header and final closure times also moved, so this one matching pair does not isolate the cost of canonical AVC. The timing report retains exit 2 and its measured-target-miss verdict.

The exact normal-service TS seek passed all 240 independent linear frame rows and the first frame hash and exact presentation timestamp at each of six fixed targets. Cut-mid-GOP was refused before additional child admission or Start with `REMUX_TS_HEAD_NOT_KEYFRAME`. Timing and seek closed 22 and 20 children respectively, with all outputs retained, zero live children and both leases released. The 1,340 historical comparisons retain their recorded scope.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched normal timing | f3f70581-4197-4633-aef1-7783a5a7d9b7 | 9ea8e7a060b17a2882be760b34a266f676003c1a3f874c0ec7833f4ba7b5c189 |
| Exact normal seek | c44297fb-9cad-40bc-9eef-93b7049af343 | 41018b67fce2f18aaabfadb0a606aa5521a79cede32b1cad8294ef519adff6bf |
| Transport, packet and Remux evidence | 188 passed | 1b6a779cc423e646f37deddf043d30972d3ecd99cf1c85f8fa32c3d7ae744a5e |
| Linux qualification source-only test | 1 passed | 86f94b6924fd01b7229f9abc8064f89b0dd840e32d1daec904b55963a6a17fa1 |
| Linux inert proposal checks | 2 passed | 514a21b5df2c8b31c6f717bdab5ea5c5b535924b6e61c3f1fbb675f3f209ec76 |
| Source-pin readback | 169 active and 199 inert | 73e244bef1e69c65a4ca67904d7084a3f3c353ca4738d7a93895c0a06793476a |

The changed-path tests exercise four-byte AVCC equivalence, short-width conversion, malformed lengths, forbidden and excessive NALs, altered SPS and a non-IDR head, and a deliberately incorrect independent digest for a video packet. No current native Linux evidence follows from the Windows static checks. Native Linux custody and final packages remain open.


## Read the TS integrity walk by packet offset

Windows source `3a5433eafbcb232ad4592af03d68ac8aea469cc7` walks every native TS packet and reads its fixed fields directly from the bounded input buffer. PSI, PES starts and active random-access capture still use their exact payload extent. Capture retains owned bytes across reused windows. Adaptation, continuity, program map, full random-access PES, timestamp, transport wrapper and refusal order are unchanged. Prepare finishes the complete integrity walk before the independent packet probe.

The earlier isolated comparison reused the two sealed TS inputs. The ordinary high input walk took 145.587–222.334 ms and the offset variant 111.390–116.582 ms. The low input took 27.361–39.600 ms ordinary and 20.621–21.238 ms by offset. Within each file, all four reads produced the same complete packet count, 600 PCR observations, 591 random-access observations and a 188-byte framing result. There were 572 reads for 585,215 high packets and 75 reads for 76,255 low packets. Held identities and whole SHA-256 matched before and after. This is a small warm alternating comparison of the isolated walk and reads. It supports the allocation change and gives no general service saving. There were zero media children, Starts, or outputs.

| Exact source | Prepare prior → current | Pre-copy prior → current | Post-copy prior → current | Full excluding copy prior → current | Envelope |
| --- | ---: | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 0.752 → 0.684 s | 0.404 → 0.443 s | 1.790 → 1.855 s | 2.946 → 2.982 s | 3.086 s |
| 110,020,420 bytes | 1.303 → 1.333 s | 0.505 → 0.484 s | 2.265 → 2.139 s | 4.074 → 3.956 s | 3.660 s |

The low full-service point stays 104.162 ms inside its limit. The high point improved by 117.903 ms and remains 295.772 ms over. The full fit is 2.835917 s fixed and 10.179721 s/GB, with a 399.934 ms full-service spread deficit. The raw post-copy points passed, with a fit of 1.812450 s fixed and 2.968088 s/GB. In this normal service sample, high Prepare increased by 29.396 ms and low Prepare decreased by 68.425 ms. Other phases also moved, so the overall high-case gain does not measure the offset change in isolation. The full timing receipt retains exit 2 and its measured-target-miss verdict.

Both new timing outputs used isolated F: scratch and verified with all stream, packet, clock, endpoint and held-sample evidence. The 13,564,603-byte low output SHA-256 is `40ace06ccdff808c318349879119d2abeb92175990b8c0ec11f71cb62695a74a`. The 107,213,605-byte high output SHA-256 is `2c35b715da1ba2a0eec18a065e87bad6e6ec8214ca6345927f27badb680620bb`. Fresh normal seek matched all 240 independent linear rows and all six target first-frame hashes and exact timestamps. The cut refused with `REMUX_TS_HEAD_NOT_KEYFRAME` before an additional child, Start, or output. Across timing and seek, all 22 and 20 children closed respectively, and both leases released. Both Windows 9.1 runs preserve the recorded scope of the 1,340 earlier comparisons.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Isolated native integrity comparison | integrity-offsets-336e1e29-9787-4120-9228-9d24bef62398 | f57441130ee7cf205c641ca229276b4321c6e5edf590edc83bbcd8dd8e5d04e8 |
| Matched normal timing | 9104c57b-5a5c-4005-8231-5bf85db773f5 | 4ad3f6590ef7d54b1868b4c75c88ec54f829390b552c50f2790b356b279f47a2 |
| Exact normal seek | 3f2cb68b-f165-4375-b9b4-c2522fc73bf9 | 87b24dbac3fcd401828f56ea9973484799c56db5b71894f5d00876cd13ace71c |
| Generated and direct transport checks | 87 passed | 7e8f8df7bc022105704a575ef6b942571dc32b490ff6f841ab60e372747f1945 |
| Complete seek-source fences | 6 passed | 04d2a7fb89efd2d74322a44a410c81baec2f1de164877c26d2510602ad145253 |
| TS descriptor inventory | 1 passed | 1584141a16441f9d5d567c901d34a235a4e35064888f0a621f480a2a8c2e9a9c |
| Linux source and inert plan on Windows | 3 passed | 6f3467860acf72bb956e0176b641d0bcc8382475d05e64791882dbc717f48a69 |
| Source-pin readback | 169 active and 199 inert | 73e244bef1e69c65a4ca67904d7084a3f3c353ca4738d7a93895c0a06793476a |

The additional tests protect reused unaligned chunks, nonzero packet offsets, adaptation bounds, and the declared PES extent. A random-access PES may use neither an IDR past its declared length nor an IDR in the neighboring TS packet. The separate independent PES proof `c4ea530a-0cf9-4ec2-97c3-193264e9265f` (SHA-256 `b18fa7a5c3230a26fe01ffa43e3b7a81e9c41a8bcdc2d740eeec338816e23bc5`) matches 1,800 whole AVC PES payloads to the independently probed packet size and hash on each exact input. The next Prepare check may reuse an await-owned contiguous view inside that native caller, with complete independent packet verification and the existing spill and fallback behavior. Native Linux custody and final packaging remain open.


## Verify contiguous native PES without copying

Windows source `a01ca46dfa7c85d2159469661815413e290edaa2` consumes a full packet directly from an already held native PES buffer when the independently probed packet size fits. The sink compares the complete raw digest with FFprobe before using those bytes and awaits the entire verified consumer before the native reader can reuse its buffer. Split packets still assemble an owned copy. The binary demux fallback, exact row count, ordered access units, header proofs, deadlines and refusals remain.

The two-input isolated comparison ran the exact native reader and sink from the two source versions. Two owned FFprobe children emitted complete packet metadata whose SHA-256 matched the earlier independent capture. The experiment processed the same 4,614 independently hashed packets in each input and matched every per-stream byte count and ordered digest. Both children closed, both inputs rehashed, no Start or media output occurred, and the lease released.

| Exact input | Owned packet copies, two rounds | Native held views, two rounds |
| --- | ---: | ---: |
| 14,335,940 bytes | 43.886–45.565 ms | 33.991–36.314 ms |
| 110,020,420 bytes | 172.757–178.137 ms | 130.321–132.707 ms |

This is a small alternating comparison with preloaded independent rows and an exact packet transcript callback. It supports the local copy reduction. Live FFprobe waiting and full canonical evidence validation have separate costs.

| Exact source | Prior full service | Current first full service | Current repeated full service | Unchanged envelope |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 2.982 s | 3.216 s | 3.216 s | 3.086 s |
| 110,020,420 bytes | 3.956 s | 4.409 s | 4.049 s | 3.660 s |

Full service excludes the FFmpeg copy child and includes Prepare and all validation and storage work. Both current normal reports retain the measured-target-miss verdict and exit 2. The large points miss by 748.547 and 388.468 ms, and the smaller points miss by 130.108 and 130.304 ms. The full fits are 3.037451 s fixed plus 12.463310 s/GB and 3.091625 s fixed plus 8.698070 s/GB. Both raw post-copy fits pass their separate points and rate, at 3.333874 and 5.392724 s/GB. The repeated warm full rate still exceeds its allowed spread by 258.163 ms. The first normal run's high-case Prepare lost 97 ms before source packet admission where the native sink has yet to start, and the overlapping child interval also took longer. The two current same-source runs vary by 360.079 ms on the large point. Keep both measurements. The isolated sink result gives no end-to-end speed pass.

Four new timing outputs on F: verified and stayed protected. Their independent output seal pairs were `2293bebc4f95739735f6add30df5e281908e018a2e467126e4be0592fcfefb4e` / `a6d9a28bf2588beaa696e955bbee14e2312576a2b39ecda680dec0fd06bb5963` first, and `05b678990ceddc8dc89d474d44968ad4a9097673c2d3ef5362edfcb8c8173517` / `aaa88bdd281b26572c92dd2aa4c96cb2b02a4065ffe5b986579b5e9c9ecc98ab` repeated, in low / high order. The two normal service timing runs each closed all 22 children and released the lease. The fresh separate normal-service seek matched all 240 independent linear rows and the first frame SHA-256 and exact presentation timestamp at all six fixed targets. The cut refused before any additional child, Start or output with `REMUX_TS_HEAD_NOT_KEYFRAME`. The seek run closed all 20 children and released the lease. The 1,340 historical comparisons keep their original scope.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| First normal timing | 3935eac5-774d-471a-b6fc-ae4cc93320f4 | ac51c681c28c2430cd6fd25589d0d46dcf6492da5957488becdde94d33e8b599 |
| Repeated same-source normal timing | c209641e-0c2a-4829-819b-693b06b8a07c | 53ae36952e3b6346e73f3490748972839c115c586d1c762780b15daaa9851a7c |
| Isolated native reader and sink | 419cced6-54f3-42f9-bcb8-9f5e0f89f2a4 | db153d62b486df0306e48aa0b0abaa4a1e772da73751bd5f738819a64c6ee6a |
| Exact normal-service seek | 46325eb9-688c-402e-b4e7-9c0419649fa7 | 0b66226cdac469843ce06c79daef211b6f5ca5d1c8457bb01b09993aa3182276 |
| Affected transport suite | 88 passed | 6584a45dd3acb2524bf8fa576cd063a7924d413f2ca965e6bac77211a989235a |
| Linux source and inert proposal on Windows | 3 passed | af3c27f011e5869b629115098f87808597db2cbb48d1beb10a4dfd4242a41453 |
| Source-pin readback | 169 active and 199 inert | 73e244bef1e69c65a4ca67904d7084a3f3c353ca4738d7a93895c0a06793476a |

The new generated fixture combines a split packet, a fully contained packet in the same follow-up chunk, and additional fully contained packets. Each synthetic native chunk is overwritten after the verified sink returns. The complete ordered source packet and endpoint evidence matches the independent baseline. Static Linux input or source pin work establishes no native package or release claim.


## Hash native Annex B without rebuilding the packet

Windows source `d47ca2528fd1271f0653f5bbc6b124e9b2ac77f1` uses the same complete checked NAL sequence for native non-key AVC. It hashes the four-byte big-endian lengths and NAL bodies in order and charges the same full canonical length before checking headers. The same per-NAL parsing and digest checks run while the native buffer remains held. Key packets keep the canonical buffer, late bounds and owned endpoint clips. Binary fallback, audio and output paths keep their prior checks.

The direct equivalence fixture includes mixed Annex B prefixes, trailing zeros, AUD, SPS, PPS, SEI, filler and coded pictures. Both paths produce identical canonical lengths, packet hashes, ordered NAL records and header results. Over-budget input refuses before unsupported NAL syntax. The direct packet entry refuses an incomplete pending AVCC packet. Existing native versus fallback tests retain complete ordered evidence and matching endpoint clips.

| Exact source | Prior same-source repeat | Current full without copy | Envelope | Current post-copy |
| --- | ---: | ---: | ---: | ---: |
| 14,335,940 bytes | 3.216 s | 3.080 s | 3.086 s | 1.916 s |
| 110,020,420 bytes | 4.049 s | 3.928 s | 3.660 s | 2.228 s |

The low full-service point was 6.039 ms inside its envelope. The high point was 268.369 ms over. The fit is 2.952848 s fixed plus 8.867836 s/GB, leaving 274.407 ms at the exact 95,684,480-byte spread. The fixed estimate passed and the rate missed. Both points were faster than the preceding repeat, while the rate rose from 8.698070 s/GB because the low point improved more. The separate raw post-copy fit was 1.869255 s fixed and 3.260717 s/GB. The timing run retains its measured-target-miss verdict and exit 2. One current full pair cannot isolate the change's contribution.

Both exact F: timing outputs rehashed against the complete essence and edit-list seals. The low 13,564,603-byte file SHA-256 is `db0b3e0dcebe538e1f11dfd6e7ad4d3bfc6c178aaaf87de1ad667929b354ebaf`. The high 107,213,605-byte file SHA-256 is `395604a8c19134d35dcbe26d3042d80f051cb2d35d8fa72faa033b900202075b`. Streams, exact clocks, native sample counts, both endpoint clips and underlying artifact hashes matched the earlier proof. All 22 invocations closed and the lease released.

The separate normal seek rechecked 240 independent linear source and output rows and all six first-frame hashes and exact timestamps. The cut refused with `REMUX_TS_HEAD_NOT_KEYFRAME` before another child, Start or output. All 20 invocations closed. Earlier comparison rows retain their own scope.

The matched sample-reader windows already cover all 107,213,605 high and 13,564,603 low output bytes. Reusing a seal from those bytes would remove a duplicate size-dependent read but would move the complete observation before endpoint proof. Keep the current late full-byte seal and unchanged path/handle checks. A subsequent change may overlap independent stamped native metadata work after the endpoint boundary, with seal-first failure precedence.

| Evidence | Run or result | SHA-256 |
| --- | --- | --- |
| Matched normal timing | 2ff2693e-782f-476e-ac91-a7e17aeabff7 | 63c8d2b64e8485e2d4b492eb1b6bfd52a15afafc73cea76a0605b6869aa34329 |

## Measure independent packet hashing and the combined output check

On November 29 Cairo, both sealed synthetic timing outputs were read under `e80f3cf30972a80c7e106df6281018c922224ba0`. The reader replay bound the exact previous FFprobe captures to independent native MP4 sample extents. All 20 warm and timed arms reproduced the same 4,614 per-file packet records and bounded clip hashes. A single speculative one-MiB window reduced the high median from 325.843 to 299.733 ms and the low median from 171.828 to 160.106 ms. The change in the size-dependent spread was 14.388 ms. Both arms read the same bytes and made the same calls. The small gain does not justify changing the production reader. The failure and cancellation controls joined the pending read before release.

A separate actual run closed 28 sequential pinned FFprobe children with zero Starts. The diagnostic arm suppressing FFprobe's packet hash was used to isolate its cost. The complete remaining JSON matched in every case. Suppressing the TS duration-end estimate and skipping repeated MP4 stream discovery both preserved the exact captured JSON on this pair and yielded little difference.

| Independent packet read | Hashed high / low | Diagnostic without hash high / low | Difference attributable to the diagnostic |
| --- | ---: | ---: | ---: |
| TS source | 508.852 / 184.362 ms | 193.963 / 129.665 ms | 260.192 ms across sizes |
| MP4 output | 482.700 / 164.638 ms | 161.068 / 108.290 ms | 265.284 ms across sizes |

The next run streamed independent pinned-FFmpeg packet bytes into a bounded Node SHA-256 sink on two pipes. The four case pairs reproduced every saved hashed FFprobe packet value in both rounds, with ten children closed. The raw projection medians were 283.506/96.830 ms for TS and 254.178/103.325 ms for MP4. The serial TS estimate would add 42.133 ms to the low case for an estimated high–low improvement of 73.516 ms before the native join. This rules out a direct serial substitution as the next product change.

The paired-output feasibility run added the two raw data pipes to the existing coded-header command. The same FFmpeg process separately emitted a bounded `framecrc` packet report. The other child collected all FFprobe packet fields. Every raw packet SHA-256 matched the hashed baseline. The frame report independently matched each stream's packet count, ordinal, size and key flag. A separate saved-report audit matched exact DTS, PTS, duration and interleave over both files. The first setup using `stats_mux_pre` completed six children but produced no expected stream-copy report. The later `framecrc` method closed all sixteen children with the two-child maximum.

| Sealed MP4 | Median current tool pair | Median combined tool pair |
| --- | ---: | ---: |
| High | 538.527 ms | 394.481 ms |
| Low | 183.781 ms | 136.298 ms |

This reduced tool-pair closure spread by 96.563 ms. The timing excludes terminal frame-report comparison, the fresh held-native join, endpoint decoders and the late whole-file seal. The production path, thresholds and full ordinary timing receipts stay in force. A source integration would need bounded native-sample joins, report ownership and failure ordering, and an exact normal-service timing and seek retest. The last measured full-service rate remains 8.868 s/GB against 6 s/GB.

| Local report | SHA-256 |
| --- | --- |
| Read-ahead replay `e48ece2b-1838-4350-ab7a-6999ed1bd7e6` | 35baf1a18b8e115720c383e4fdefe6c8dd7d3069733574d15cb1fc87f58eeccf |
| Actual FFprobe cost `9309613d-8574-4b69-ad88-1ad1ea837150` | 8a9cf01c4661fbfd90b7eaa1b3138d56ce2fd59ab6598423f885c8ba86b5a890 |
| Retained wrong-capture setup `d0fff416-8783-4141-8c07-1879aa02b7cc` | 0a420668a885cf16442a8968d7becdfe5b7803434b21c758514c44b2ab26e6a6 |
| Independent two-pipe projection `cba8db6c-f996-4872-afab-2bc03f33a3ab` | 42abf7a7dd25e3fc955c4c3e1735f378960d9990d6de46dc760f367d035af882 |
| Retained missing stream-copy statistics `b9847f3c-98b4-43d9-9a9d-034ed86d4f69` | 7c8f24b9fccaab1f28428536ce80cf5cb5ceac4ecf7c88eeb6e6fb431a95b7ea |
| Combined output and framed packet observations `a8ac5bad-53f5-404e-9208-a22d07546357` | 8b13be9a00c9f30627451ccb25c107ab89c9cd949bd869aa575afe0fa6d5cb8d |
| Exact normal-service seek | 819c3bd0-85cd-4d13-9530-1e2ab65119d9 | 878e07c7fc6b2e67770b2143327c2bd4ef6e65950d5b136b513624541a92f4fe |
| Transport suite | 89 passed | 18dd02ecddfda99ec4cdd017aa117ac4f1ea05aa6b5d2c27b9302cac832e6c2b |
| Shared packet and evidence suite | 102 passed | 671ce7af5ee837c30223ca3734dad9ae405df226d20609ff471784cbf8b0702c |
| Linux source and inert proposal on Windows | 3 passed | a9fbaae7b5f9c4daa5dd18db3dd09e16f5926f46e18657a2877714c393a1ae20 |
| Source-pin readback | 169 active and 199 inert | 73e244bef1e69c65a4ca67904d7084a3f3c353ca4738d7a93895c0a06793476a |


## Compare the late seal and native edit reads

The two individually sealed F: outputs from the current matched run were read four times apiece. Each observation performed a complete stable file SHA-256 with 1 MiB reads and the exact native edit-list validator. The high file took 103 complete read calls and the low file 13. Each sparse native edit observation read 10,628 metadata bytes. All observed identity, file digest, edit rows and track digests matched the earlier results. Parameters joined the exact archived independent metadata and source intervals. The test launched no media tools, admitted no Start and left the owned outputs unchanged.

| Exact retained output | Serial durations | Concurrent durations |
| --- | ---: | ---: |
| 13,564,603 bytes | 15.339–16.312 ms | 12.627–12.651 ms |
| 107,213,605 bytes | 79.525–83.254 ms | 73.240–75.447 ms |

Overlapping the complete reads supports only a small scheduling gain on these warm samples. The separate full-byte late seal remains a material product check. The product retains the existing serial reads for this measured saving. Compare larger source and output packet critical paths against the unchanged 6 s/GB target.

Direct report `seal-edit-timing-c5eefc70-bafd-4c34-8f4b-3e268c28ffd7` SHA-256 `cd4d27342ce2fa15513069ff6797b4b53064ad5e822b2c4104d02f0c028e76b0`.

## Compare the combined path with live held proof

Two read-only comparisons added the live held-native packet read, exact independent row comparison and report handling to the earlier tool-only test. Both used the same sealed outputs from `2ff2693e-782f-476e-ac91-a7e17aeabff7` and the same pinned Windows 9.1 pair. All 4,614 packet records per file, clip hashes, rational timestamps, packet order and byte counts matched. The first run synchronized the owned capture on disk within the measurement. The control retained and verified the same captures after the measurement. Both baselines ran the existing hashed FFprobe and coded-header FFmpeg commands.

| Timed scope | Current high / low medians | Combined high / low medians |
| --- | ---: | ---: |
| With synchronized capture | 2,185.795 / 877.257 ms | 3,625.752 / 1,133.436 ms |
| In memory, ordered packet joins | 718.086 / 301.924 ms | 713.954 / 397.284 ms |
| In memory, deferred digest joins | 718.086 / 301.924 ms | 741.000 / 413.077 ms |

The synchronized capture comparison increased the high-to-low spread by 1,183.777 ms. In the in-memory control, the ordered combined path improved the high point by 4.132 ms and slowed the low point by 95.360 ms. The deferred variant slowed both points. Across the two runs, all 40 children closed with a peak of two per run. The independent audit rehashed 32 artifacts and checked all closures.

A third read-only run kept the current tools and overlapped writing one stdout chunk with parsing and its awaited held-native comparison. Both operations joined before the next chunk was admitted. The final capture sync was measured separately. All 16 children closed, and the complete captures and proof rows matched. High and low medians moved from 533.351 and 257.844 ms to 497.300 and 240.174 ms. The change in spread was 18.381 ms. One current high observation beat both overlap observations.

These results keep the existing production path in place. Both alternatives lack a dependable size-dependent gain. The three comparisons ran with zero Starts and preserved the two sealed outputs. They leave endpoint decodes, production scheduling and the late seal outside the timed scope. The last full-service measurement remains 8.868 s/GB against 6 s/GB, with 274.407 ms still needed at the measured spread.

| Local report | SHA-256 |
| --- | --- |
| Synchronized capture `8b156913-4c55-47f7-8ab3-d9b0d4417eb6` | `326407a826abb49b6b09c823d95a04b56d69a65a1420904910fadefe2e17c603` |
| In-memory control `679e244f-503e-4e67-93e9-7c75cd928d2c` | `75e3c869ebde75362b3d3ae242e9a96491f6b472631bcded9c6bd08aa0000ac7` |
| One-chunk capture overlap `f4e344d1-b0c1-4c77-b9c3-20731ae792cc` | `ac8ea9f0e6b4b0e4a2b65e68e99d0fa45ae8c94d12cbb3ecd22de9a7456c1753` |

## Compare concurrent source proof and independent output drain

The Windows 9.1 Prepare comparison used the same two sealed synthetic sources and complete current transport integrity and native PES checks. The alternate ran hashless FFprobe metadata and a separate FFmpeg two-pipe stream copy concurrently. Node reproduced the actual SHA-256 of each projected packet. The split used verified reference packet lengths and joined the fresh metadata and the new digest before feeding the current native reader. All 4,614 packet records per source, ordered clocks, stream records and both AVC clip hashes matched. The independent audit joined the eight arms to the archived normal-service source records and rehashed all four fresh metadata captures.

| Timed Prepare scope | High median | Low median |
| --- | ---: | ---: |
| Current hashed probe and native PES | 653.647 ms | 363.281 ms |
| Concurrent metadata and separate raw hashes | 915.780 ms | 509.599 ms |

The split increased the size-dependent spread by 115.816 ms. A complete run closed 22 children with at most two live. Its first setup retained one untimed closed reference child after presenting an unnormalized probe to the budget check. The corrected run used the current normalized probe and source-size representation. Both leases released. The diagnostic used an already-verified packet map and never exercised fresh map discovery or a product Start.

A separate output experiment kept both pinned commands and the exact held MP4 sample comparison. The alternate drained FFprobe stdout into the existing capped capture buffer while a single consumer completed the held proof. It joined that consumer before returning and retained the full exact captures. Peak waiting capture was 1,231,441 bytes. Both modes produced the same native payload bytes and all packet and clip proof. All 16 children closed, with at most two live. Header replay was scoped to the previously captured exact bytes. Native inventory, endpoint decoding, the late seal, held-handle close and capture persistence were outside the timing.

| Timed output scope | High median | Low median |
| --- | ---: | ---: |
| Current awaited output callback | 505.975 ms | 265.475 ms |
| Independent bounded drain | 486.263 ms | 248.934 ms |

The output experiment reduced the spread by 3.172 ms. The current product paths remain in place. The last complete matched result still measures 8.868 s/GB against 6 s/GB, with 274.407 ms remaining at the current input spread. Both experiments were read-only with zero Starts.

| Local report | SHA-256 |
| --- | --- |
| Retained setup refusal `live-source-split-1795920203800-152006` | `697afd059e6c88354aa22f5b67df7f7cbf975f2b2bb40721fa23d02cc0273372` |
| Live Prepare comparison `live-source-split-1795920240241-873327` | `60a7831c07e08a60989c2283465ffb44e71403891ac2d6da320f035c9605a03d` |
| Stock output drain `live-stock-output-drain-1795920431206-190789` | `bd8046b3e6f815c7dadae7375ba50d9fb20e9d3be4f183aed330d192565abc50` |

## Measure three wider matched source sizes

The regular Windows 9.1 service generated three project-owned 60.032-second 1080p30 sources on the owned scratch volume. They used the same fixed picture and detail recipe, H.264 High Level 4.1, GOP, 48 kHz stereo AAC and BT.709 limited-range settings. Target video rate varied. All nine recorded jobs carried 1,800 video and 2,814 AAC units, zero H.264 filler and the same exact tuple. The byte spread was 273,216,452. Selected packet bytes accounted for 97.87% of it.

Each of three passes opened fresh diagnostic and inspection state and used normal singleton Prepare and Start. The order balanced each size's position across the three passes. Predecessor effects and warmed sources remain part of this experiment. All nine protected outputs passed the same current packet, exact timing, codec, held-native and publication guards. Their repeated per-tier proof transcripts match. The campaign had 102 closed children, two maximum live, 219,963,392 bytes of sampled main peak RSS and 1,637,185,792 owned bytes under its 3 GiB monitored ceiling. All three diagnostic owners closed and the media lease released.

| Source bytes | Prepare median | Post-copy median | Full median excluding copy | Unchanged per-file envelope |
| ---: | ---: | ---: | ---: | ---: |
| 14,330,112 | 0.903 s | 2.641 s | 4.075 s | 3.086 s |
| 106,182,776 | 1.379 s | 2.703 s | 4.870 s | 3.637 s |
| 287,546,564 | 2.522 s | 5.180 s | 8.591 s | 4.725 s |

The endpoint medians fit 3.838 seconds fixed and 16.529 s/GB. All three paired rates missed at 13.384, 9.087 and 16.529 s/GB. The three-tier regression fit is 3.521 seconds fixed and 17.087 s/GB. The full median spread is 4.516 seconds against 1.639 seconds allowed. The measured target-miss exit 2 is retained. The source hashed FFprobe child grows from 286 ms to 1,400 ms by median. The post-copy hashed probe grows from 528 to 1,463 ms, and the coded-header child from 122 to 1,044 ms. Their overlapping lifetimes prevent adding those medians as a critical path. The wider source recipe and shared host variability limit direct comparison with the earlier D:-to-F: pair.

A separate test-only full decode read one sealed source and its round-zero output per tier. All 13,842 source/output frame and PCM row pairs match byte sizes, SHA-256, absolute start and exact relative PTS, DTS and duration. Each audio side contains 2,881,536 samples per channel at original decoded float32 precision. All six children closed separately with zero Starts and an empty tracked census. Full independent decoding was outside the timing campaign.

The timing harness now accepts a dedicated wide owned-fixture mode while retaining the legacy and retained-file invocations. The first focused harness check exposed a broadened F: admission. The final guard admits fresh F: generation only for this explicit profile, keeps the legacy refusal, and passed all 45 ownership and fixture checks. The timed run identifies the earlier harness bytes below. The subsequent admission correction and History renderer change do not enter the measured service path.

| Local record | SHA-256 |
| --- | --- |
| Wide timing `6cba4e28-d6f7-4b79-b16c-ba57acea4703` | `44f03ead22313d0a6d2c63aaa606a1f37fcd9974d404fea0f1deb0eef7e5ff27` |
| Test-only full decode `wide-decode-1795921736750-230012` | `4b0685f9d983bf14a80f6df4627746383f2a72d753ef3f3555b307dbcec82dc0` |
| Timing script during measurement | `e78c07ee3ea5de866f4403b609f524318581a46a37783d4f6faf3d1536870e2f` |
| Ownership helper during measurement | `dce1b061d6b577282b2e61ef44e5ba320039ee39ee5a694435eed618d1cdf180` |

## Test overlapping stock FFprobe intervals

Three bounded read-only FFprobe 9.1 children read the same sealed 287,546,564-byte wide source. The whole-file projection returned 4,614 ordered packet records. The `%35` head returned 2,577 identical prefix records. The `28%` tail returned only two records. They match zero-based whole-file rows 2,041 and 2,042 and were already in the head. The pair therefore missed 2,037 records, including 794 video and 1,243 AAC, although both children exited 0 with empty stderr.

The covering whole-file child took 1,299.762 ms. The incomplete pair took 898.730 ms including its capture handling, so the difference earns no speed credit. The tested interval split cannot replace the existing complete probe. The wider whole-service fit remains 16.529 s/GB against 6 s/GB. No product change followed from this pilot.

Independent readback matched the complete source and runtime hashes, all three capture and packet-array seals, and the three child closures. The media lease released and there were zero Starts and publications. Receipt `artifacts/v0.7/q2o-regular-performance/stock-interval-pilot-1795925637982/report.json`, SHA-256 `71c3b3b4372e1f0b79c17a0bf73a4eef893648f436f98cd9a61b30abf55d4cda`. The test source and runtime bytes are unchanged.

## Compare the stock byte-offset tail against the full packet transcript

A single read-only stock FFprobe child used byte offset 125,720,676 on the same sealed 287,546,564-byte owned TS fixture and pinned Windows 9.1 pair. This offset aligns with a TS packet boundary and precedes a PAT, PMT and keyframe. The child closed with exit zero, no warnings and a 779.344 ms wall time. Source and runtime identity were unchanged, and the lease released. The retained initial receipt `48b78631b4431f04d952fd88a067765b9b033bed244baff39a33f16ba2f7fafd` records the comparison miss because it expected the keyframe at whole-file row 1,998 to be the first tail row.

An independent saved-output audit found that all 2,621 tail rows exactly match the complete whole-file suffix from zero-based row 1,993. The first five are AAC packets already present in the whole transcript. Searching every possible head-suffix and tail-prefix length found exactly one 584-row overlap, containing 226 AVC and 358 AAC packets. Keeping the saved head and appending the tail after that overlap reproduces all 4,614 ordered packet records and the whole transcript SHA-256 `a265ffaf5d930119b351cd18efe944d77ab30f204ca0943ab7946d4875772d96`. Keep the original diagnostic receipt and the independent audit. This result covers the one exact fixture and fixed byte offset. It supplies no concurrent timing or normal-service result. Retain full-file verification and the measured 16.529 s/GB result until a dynamic method with a complete fallback passes wider timing and correctness checks.

## Measure the application's held output packet reads separately

The three published round-zero outputs from the wider timing campaign were reopened read-only. Three rotated passes replayed each exact saved packet and stream-header capture through the current held-sample reader. This used no media child, no Start and no publication. Every pass reproduced all 4,614 ordered records, both endpoint clip hashes and the saved native sample map for its tier. All handles closed, the source report and output seals held, and the lease released. Receipt `wide-held-replay-1795929988807/report.json` has SHA-256 `910582c35eb6f3cb0013a4bd1ebe98e93256f19d7fb612951f3b8d80e47f0ee3`. The saved byte-overlap audit has SHA-256 `12de9144633107c90dbaf8fedb7c37829d173ad8616952075db1d870626d6428`.

| Output tier | Complete replay median | Sample retrieval median | Raw packet hashing median | Bytes requested by held reader | Selected packet bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low | 228 ms | 23 ms | 16 ms | 13,646,057 | 13,496,156 |
| Middle | 451 ms | 102 ms | 63 ms | 110,688,856 | 103,393,346 |
| High | 688 ms | 193 ms | 150 ms | 335,334,205 | 280,899,203 |

The first wide-output replay took 2,233 ms, including 930 ms in sample retrieval. The two later passes took 688 and 619 ms under a different cache and process-warmth state. These are exact saved-output reads without the live concurrent FFprobe, coded-header child or full-service storage lifecycle. In the nine live timing jobs, assigning zero time to the entire paired coded-header and packet phase would still leave all three high runs above their 4.725 s envelope. The best isolated source byte-tail projection also falls short of the observed deficit. Keep the full proof path and the measured 16.529 s/GB result. Treat read-ahead or a split source probe as potential component improvements only.

## Compare identical input bytes on D: and F:

The wider run kept its source and output on F:. To isolate source placement, two rotated passes used the same sealed D: fixtures and exact F: copies, 14,335,940 and 110,020,420 bytes. The current normal Windows 9.1 service used fresh state on F: for each case and kept all destinations and evidence on F:. The source identity read warmed each case before timing. All eight jobs matched the sealed source and the recorded complete packet, codec and clock proofs, and all eight protected outputs verified. The test closed 88 children, at most two concurrently, all eight diagnostic owners and the lease. Peak RSS was 224,583,680 bytes. No application code changed.

| Source → output | Pass | Prepare low / high | Full low / high, excluding copy | Fixed | Rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| D: → F: | 1 | 0.862 / 1.150 s | 3.179 / 3.814 s | 3.084 s | 6.630 s/GB |
| F: → F: | 1 | 0.847 / 1.162 s | 3.080 / 3.840 s | 2.966 s | 7.944 s/GB |
| D: → F: | 2 | 1.040 / 1.439 s | 3.793 / 4.942 s | 3.620 s | 12.009 s/GB |
| F: → F: | 2 | 1.021 / 1.137 s | 3.577 / 4.163 s | 3.490 s | 6.121 s/GB |

Every fit missed the 6 s/GB full-service target and the placement ranking reversed between passes. The second F: high case was 779 ms faster than the matching D: case, mainly in Prepare and pre-copy work. In the first pass the same F: high case was 26 ms slower. Keep both separate receipts and the wider 16.529 s/GB measurement. This experiment provides no stable source-placement speed improvement and keeps the full verification route in place. Retained report `351376db-6ba5-4eb3-ae8c-c6499e1e65fc` has SHA-256 `7b599af54d8fde76e5f50ca9cad2b21ee57f771d249f2ef66bbd0e9e2a0a10b3`.

Independent readback rehashed all four source files, the eight protected outputs and all 32 endpoint clips. It verified the source/output rows against the complete baseline, all 88 child closure and timing joins, each diagnostic owner and the required volume reserves, and recomputed all fitted results from the raw timings.

## Measure raw packet projection during the same held TS read

On the sealed 287,546,564-byte high fixture, four integrity-only passes alternated with four passes feeding each held buffer to the same integrity parser and a provisional raw packet collector. All integrity checks passed. The collector matched all 1,800 AVC and 2,814 AAC sizes and SHA-256 values in per-stream order to the separately saved complete FFprobe capture. This proof covers the single fixture and raw packet records. Global order, timestamps, side data, canonical AVC evidence and endpoint decoding remain the responsibility of the existing full proof.

Integrity alone took 183.131 ms by median. The shared-read raw variant took 446.993 ms and the saved-record join took another 2.985 ms by median. The shared read avoids one logical traversal, but it adds about 264 ms before FFprobe could start under the existing integrity-first guard. Current live timings show that the existing second native read already overlaps that child. The raw projection therefore supplies no full-service speed credit and no product change. Eight held reads completed with zero media children, Starts or publications, the source seal held and the lease released. Receipt `combined-held-raw-1795932702552/report.json` has SHA-256 `45488cc994f2780d4155a667056fffc5e704d23a54d5919eb1682b78205b45c6`.

## Measure repeated runtime path observation outside media jobs

A read-only local comparison used the current verified Windows 9.1 pair. Four passes per arm each checked both executables 12 times against their held and named stamps. The variant combined the ordinary leaf observation and final canonical path check while still walking every ancestor. All stamps matched, both full pair verifications agreed, and all handles closed. The existing checks took 29.510 ms per 12 pairs by median, and the variant took 23.671 ms. The isolated difference is about 0.487 ms per pair. It gives no measurable full-service throughput gain large enough to justify changing the shared runtime proof. No production code changed. Report SHA-256 `8136474aab1a3eed5447f42b7d9313e616110c182d283b89797a1c79275c6c45`.

## Bound the combined timing opportunity from closed jobs

Two readers classified the saved proof invocations by exact argument role and bound the three high observations to their own admission and proof-complete times. The two output children overlap, so the elapsed span from first output-proof admission to last output proof is counted once. Assigning zero time to that entire span still leaves all three high runs at 5.806, 7.528 and 5.079 seconds against their 4.725-second envelope. Taking the entire hashed source packet window to zero as well leaves one high run at 5.540 seconds. These are optimistic subtractions from retained measurements. The full verification route remains in use.

The original exact wide fit remains 16.529 s/GB, with 2.877 seconds excess high-to-low spread at the frozen 6 s/GB criterion. A simple change confined to either proof stage has insufficient observed headroom. The test-only source split still has exact proof for one fixed fixture and only an optimistic timing estimate. Keep the measured miss and the separate seek result. The independent arithmetic is sealed as SHA-256 `ed6fd78475b72defb25f17138d7daf563a0cb6388187919f69be802b57b866ee` and covers the saved run `6cba4e28-d6f7-4b79-b16c-ba57acea4703`.

## Measure reuse of MP4 read windows across sample boundaries

The test-only variant copied spanning samples from the same demand-loaded, aligned windows already used for neighboring samples. It retained an owned output buffer for every sample and fell back to exact positional reads when input positions reversed. Both arms passed synthetic ownership, reversal, short-read, cancellation, and EOF controls.

The isolated replay compared the current and crossing-window readers across the three sealed wide outputs. All 30 arms, including six warmups, reproduced the full 4,614-packet proof and both endpoint clips. No new app job, publication or media child ran. All observed seals held and the lease released. The first preflight stopped before reading output when one written source hash was incomplete. That receipt, SHA-256 `89ff535f79fda71082252c32c42ad049ca43f2c66d3b56af7376064d9b8ba598`, is preserved.

| Saved fixture | Current median | Crossing-window median | Current → crossing read calls |
| --- | ---: | ---: | ---: |
| High | 565.777 ms | 555.546 ms | 534 → 268 |
| Middle | 302.421 ms | 302.448 ms | 197 → 99 |
| Low | 162.696 ms | 175.492 ms | 25 → 13 |

The high case requested 54,371,559 fewer bytes. The isolated median high-to-low spread fell by 23.027 ms, partly because the low replay slowed. That change is small against the retained 2.877 s full-service deficit. Continue using the current production reader. The wider full-service result remains 16.529 s/GB against the 6 s/GB target. The completed replay receipt is `e1d2d7c5407c314663cb25aa81ee09128d63a274ee600c85e9323687ce003752`.

## Check the proposed packet projection and bound its timing opportunity

An independent audit rehashed 16 saved inputs and joined all 18,456 framed rows on exact order, sizes, clocks and key flags. Archived independent raw SHA records also agreed. The projection does not establish absolute native byte positions or preserve observation of original packet validity and functional side data. In-memory controls exercised wrong output positions, corrupt and discard flags, unknown side data, Skip Samples and MPEGTS Stream ID. The position comparison and original packet observation remain part of the complete proof.

The audit recalculated all nine wider timing points and counted the overlapping output checks once. With both the source and output proof windows assigned zero time, four runs still exceed their individual envelopes. For any savings confined to those windows and a fitted slope of at most 6 s/GB, the fixed term in the saved cohort is at least 3.084658 s against 3 s. This bound comes from the lowest possible low-tier median at the observed input size. A uniform reduction reaches the target slope at 78.052703% of both windows. It would still need fixed-cost improvement elsewhere. These are conditional calculations on the saved jobs. The audit ran zero media tools, Starts or publications. The observed result remains 16.529 s/GB. Private audit SHA-256 `5bc0fe586d5096e91a59306af2f51b34a63274c89c6801fa65c9028c5f471497`.

## Compare one sealed-stage probe with the two current probes

A read-only Windows 9.1 diagnostic reopened the three sealed round-zero MP4 outputs from the wide campaign. The two stock calls read ordinary validation metadata and raw AVC and AAC stream headers separately. The alternate combined the same format, stream, chapter, program and group fields with both raw extradata and SHA-256. The retained probes used strict MOV input format, the existing file and pipe protocol list and the header warning level.

All nine comparisons, three per tier, matched the normalized probe and both raw header records. The decoded hex dumps matched the ordinary probe's SHA-256 for the 49-byte AVC and two-byte AAC configuration on each output. All input and working copies rehashed unchanged. All 27 FFprobe children closed with clean diagnostics. Zero Starts or new publications. The shared lease released. The first report SHA-256 is `d7fae00502b232c3f74f05a2ecb9ca09f07e20ab26bea1b8b5083d5201ecd025`.

| Output tier | Two child lifetimes, median sum | Combined child median | Median paired difference |
| --- | ---: | ---: | ---: |
| Low | 87 ms | 42 ms | 41 ms |
| Middle | 135 ms | 77 ms | 58 ms |
| High | 196 ms | 97 ms | 99 ms |

A separate read-only replay kept the exact nine stdout files with their digests and lengths. All three captured triples independently reproduced the normalized and raw header comparisons. All nine children closed, with zero Starts and released lease. Its report SHA-256 is `03ef228b6795b59e51c75808e9fe17ff5b4a2fdee1b658a6933d025184db4072`.

The stock raw-header probe can overlap native inventory in live service. These isolated child lifetimes do not establish the actual elapsed improvement. The next product experiment must bind the combined capture to the same held stage, keep complete diagnostics and exact native codec and packet checks, and compare publication, refusals and complete service timing. The measured 16.529 s/GB remains above 6 s/GB.

## Compare the combined probe in the live service

The prospective Windows 9.1 implementation put one complete staged metadata and raw header capture through the owned runner. It bound the capture to the actual sealed file with a held read handle and allowed one use. The collector retained the complete stdout and checked the raw codec configuration hashes after native inventory. Packet, coded header, decoded endpoint, output seal and publication checks still ran. Seven focused controls covered a replayed token, stage changes, dirty diagnostics, native refusal priority, evidence storage failure, cancellation and physical child accounting. All 228 affected tests passed on the final prototype with log SHA-256 `2ab26857379b71b02b34a825b8dcdebbb6d12e273dc75740031594a0208684c3`.

The first normal video-only harness `35894b4f` remains failed. It treated streamed stdout as the old buffered probe and stopped after one accepted Start and seven closed children. Its temporary output remained unverified. The corrected short harness completed video-only `2e95a5a7` and offset A/V `c50593a1`, with twelve exact seek joins and both mid-GOP refusals. Independent receipt readback verified one combined call and both raw configuration hashes per applicable track. Those short proofs exercised the prototype before the final failure-order correction. The following live comparison exercised the final prototype. The initial nine-job wide prototype report, SHA-256 `d89ce35ee490a79aad914e699f596df19db1de1ff162f713a61829e5ee6e9879`, completed all jobs and remained `measured-target-miss` at 4.243 seconds fixed and 14.842 s/GB.

The matched comparison reused those three exact owned 60-second 1080p sources, 14,331,992, 106,187,288 and 287,544,872 bytes, on F:. The stock snapshot was verified against commit `ba12b889`. Each arm ran three size-balanced passes with fresh service state. The sequence used stock first, combined first, then stock first. Both implementations retained complete source and output packet digests, exact stream clocks, native sample map and protected publication checks. All 18 jobs published with identical complete proof transcripts within each input tier. The stock arm used 99 tool children and the combined arm 90. All 189 closed, with peak concurrency two, six closed diagnostic owners and released shared lease.

| Full service excluding the copy child | Stock | Combined |
| --- | ---: | ---: |
| Low source median | 4.596 s | 4.805 s |
| Middle source median | 5.655 s | 5.676 s |
| High source median | 8.684 s | 8.636 s |
| Endpoint fit fixed term | 4.381 s | 4.604 s |
| Endpoint fit rate | 14.964 s/GB | 14.024 s/GB |
| Three-tier regression fixed term | 4.243 s | 4.421 s |
| Three-tier regression rate | 15.207 s/GB | 14.346 s/GB |

The combined path was slower on all three paired low-size jobs, by 66 to 232 ms. Full wall time improved in four of nine pairs. The combined path reduced the fitted slope while raising the fixed term. The same host, repeated source cache, arm order and growing scratch inventory limit extrapolation. Both arms exceeded the unchanged 3-second fixed and 6 s/GB requirements. The earlier 16.529 s/GB observation remains as a separate wide run.

Keep the stock two-call service path. The tested eight-file prototype is saved as a reversible patch with SHA-256 `b655b7890fda12f38d1f8464c36f00ca294670a60d850d3dc21c83bf9c9e5b9a`. The reverse operation restored the clean stock tree, and a fresh apply check verifies the saved patch. Preserve both original wide reports, all failed receipts and the matched report `6b99ff63-d5f8-48e4-b36c-1a61448e64a7`, SHA-256 `1a0c69cb1d58b09b7e3fb497b5a110b9f7f602eba15d7d32236b1319fd8ce6dd`. Retain the performance gate and pursue improvements against complete current service timing.

## Batch validated Remux storage accounting

November 29, 2026 Cairo. The closed fresh-profile crossover used a median of 30 retained entries. Its stock low-to-high spread was 4.088 s against 1.639 s at the frozen target. The source FFprobe packet window accounted for about 0.874 s of the spread and the already-overlapped output packet and coded-header window for about 1.963 s. Changing storage bookkeeping alone cannot close the fresh-profile throughput deficit.

A separate populated-profile comparison found that the previous store visited sibling folders serially during complete accounting. Genuine Remux allowances and reservations now batch at most eight observations across sibling directories and files at admission, growth checks and finalization. The ordinary path and initial namespace reconciliation remain serial. The new traversal retains exact byte and free-space checks, before-and-after directory identity, the entry and depth limits, the same three retries, durable records and lease ownership. It completes all descendant levels before rechecking a parent. Every issued operation settles after an observation failure before the next phase or lease release.

The exact final storage module `559710d2ac546e0783b9019a6c4bd4807047a33cce28986008862e33aa210511` and the parent module were measured separately against equal F: synthetic populations. Both produced exactly the same entry and byte totals, active job reserve and final ledger classifications. Observe uses the median of five calls. Admission and finalization are one observation per arm. Each profile includes pre-existing ordinary file entries, with 3,900 total entries at the largest level during measurement.

| Retained folders | Observe parent → batched | Admit parent → batched | Finalize parent → batched |
| --- | ---: | ---: | ---: |
| 0 | 5.207 → 4.156 ms | 0.118 → 0.118 s | 0.099 → 0.092 s |
| 1,000 | 635.700 → 188.973 ms | 2.246 → 0.518 s | 2.260 → 0.657 s |
| 3,800 | 2,473.001 → 685.836 ms | 8.088 → 2.256 s | 8.219 → 2.170 s |

Storage comparison `db376257`, receipt SHA-256 `bfa2894c835d9b46bc641b5843681f277f4881ce42541502425f8762ad09f7da`, zero media children, Starts or publications. Preserve the earlier prototype receipt `ceed5a65`, SHA-256 `e06ea6dbcb3c4796b6d8f49c37aa3ca22020750f94e7965a97f560926ebee535`. Independent source review caught a flaw in the initial reverse-order recheck. The final form prevents mixed-depth batches. The controlled fixture adds a file while a descendant is being rechecked and requires a complete retry with the exact extra bytes. The second holds a sibling directory iterator over an injected failure and checks lease release after closure. All 78 local affected checks passed, log SHA-256 `2b11d9cc07743d4ebbe2389e70b808dc290b226dd38b408f109fa1a01ebd26c8`. The four exact hosted storage selections passed locally after adding bounded test cleanup. Three separate Linux source and inert package identity checks passed, with the historical pins preserved.

The final bytes then saved both sealed 1080p30 TS tiers through normal Windows 9.1 on a test profile with 1,000 retained folders. All 1,800 AVC and 2,814 AAC packet rows per file, exact clocks, native sample maps and both decoded endpoint witnesses matched the earlier normal proof. Both output hashes and both final storage receipts were checked. All 22 children closed, maximum two live, and the diagnostic owner and F: lease released. Report `7ec54401`, SHA-256 `009397c746753c3b80871d471ab34dd46f1c3e55ba98a5417c17c314bc590ed3`. The configured floor applied to F:, with D: free space sampled separately. The measured full times excluding the copy child were 15.274 and 17.112 s on this populated instrumented profile. There is no same-profile stock service arm. The 6 s/GB and 3-second fixed targets remain open. Keep the earlier 14.964 s/GB stock measurement and its exact applicability.

## Measure the stock FFprobe packet-hash option

November 29, 2026 Cairo. Reran the exact stock full-packet FFprobe commands on four sealed project-owned copies on F:. Each cell ran three paired orders. The only difference within a pair was the `-show_data_hash sha256` option. Every pair matched all 4,614 ordered packet rows after removing only `data_hash` from its full capture. The two saved output transcripts matched the archived hash-on captures byte for byte. Each arm observed all 1,800 video and 2,814 audio packets with the expected complete payload sizes. The extra hash field added 466,014 stdout bytes in every pair.

| Owned fixture | Hash on, median child time | Hash off, median child time | Median paired difference |
| --- | ---: | ---: | ---: |
| Low TS source | 180.770 ms | 118.502 ms | 48.676 ms |
| Low MP4 output | 156.077 ms | 92.719 ms | 65.678 ms |
| High TS source | 1,157.620 ms | 343.324 ms | 814.296 ms |
| High MP4 output | 1,112.022 ms | 305.931 ms | 795.382 ms |

The difference includes hashing, extra JSON formatting and pipe drainage. The isolated high-to-low contrast across both components is 1.495 s versus 2.449 s excess observed in the full stock run. A separate optimistic projection retains the measured coded-header overlap. After crediting the lab differences it still leaves 1.129 s above the allowed spread. Keep complete packet SHA-256, coded-header validation, exact clocks and endpoint decodes in the normal service. The retained full-service result is 14.964 s/GB and 4.381 s fixed against targets of 6 s/GB and 3 s. The component timings apply only to the four sealed inputs and the current stock FFprobe.

Receipt `a4b795c0-ff65-4632-9c0e-037e5b641f93`, SHA-256 `660f169ee7f90ed21a8ed5c4e9ce179e23029c710dc1bfea9392c17a7e91be1b`. All 24 exact FFprobe children closed with peak concurrency one. There were zero app Starts or outputs published. All module seals matched and the lease released. The durable capture-list SHA-256 is `833010945751c20c30e677acfa85fc94900324107da1cae5fbf4e18174c040a5`.

The first exact hosted run, [46288874534](https://github.com/CipherVaults/FFmpeg-Encoder/actions/runs/46288874534), passed Ubuntu. The Windows runner passed the descendant and iterator checks but showed that one test's precise source replacement expected LF in a CRLF checkout. The replacement fixture now normalizes line endings before compiling the deliberately altered test module. Keep the failed run. The production module, runtime data and both live proofs have the same recorded bytes.

## Measure the timing harness storage scan

November 29, 2026 Cairo. The timing harness has its own storage walk before tool admission and during monitoring. This walk is separate from the application's reservation and storage code. A private F: comparison used fresh equal synthetic trees, three rotated serial and bounded-eight pairs at each size, and eleven exact byte observations per arm. All 198 timed scans agreed on bytes and filesystem call counts. Twenty-five injected comparisons kept refusal, retry and complete closure behavior, including a failing observation with a sibling still in flight.

| Entries in each owned tree | Median paired saving across eleven scans |
| --- | ---: |
| 30 | 54.353 ms |
| 100 | 159.567 ms |
| 300 | 381.100 ms |

The scan-only improvement at 30 entries is small relative to the fixed overhead miss. The measured benefit grows with the number of retained entries. This lab leaves the full-service result at 14.964 s/GB and 4.381 s fixed. The 6 s/GB and 3 s targets still need a complete normal-service result. No product code or full-service timing receipt changed.

Receipt `a8f5af79-4e25-4f5d-aea2-5ea7e883ee46`, SHA-256 `b903a5750265d9b451d13d9761ff9c9b827a8c2a59540ac92aa272d113c9eb3a`. The 78,440-byte receipt shows zero media children, zero Starts, zero publications and zero open handles. Harness SHA-256 `e502baceba688110a71da9f2f40499c9a55708b74c61eb0b81564af87163a61a`.

## Verify coded-header checking and packet hashes in one FFmpeg read

November 29, 2026 Cairo. The test reused two byte-identical copies of protected stock MP4 outputs. For each size it used the exact coded-header command once and added a separate stream-copy framehash output on a second run. The framehash outputs joined the pinned complete FFprobe ledgers in global order. Both sizes matched all 4,614 rows by stream mapping, size, SHA-256, DTS, PTS and duration. Both streams kept their exact time bases of 1/90,000 for video and 1/48,000 for audio. The retained FFprobe ledgers provide the full original packet positions, flags and side data.

| Held MP4 tier | Exact stock coded-header child | Combined child | Added time |
| --- | ---: | ---: | ---: |
| Low | 79.940 ms | 105.308 ms | 25.368 ms |
| High | 821.813 ms | 1,039.195 ms | 217.381 ms |

Each tier used one pair. When the two output children overlap, comparing their longer measured lifetimes projects only 22.059 ms of high-to-low improvement. An optimistic replay of the six stock endpoint jobs projects 13.998 s/GB and 4.330 s fixed before the new join costs. These estimates keep both targets open. A normal-service prototype therefore needs a separate complete FFprobe metadata ledger, actual demuxed SHA-256 from the combined child, and a held native byte comparison. Complete raw payload and canonical identity, clocks, coded headers, source validation, cancellation and publication still need to pass on that prototype. Attribute speed from matched whole-service timings. The retained full-service result is still 14.964 s/GB and 4.381 s fixed.

Receipt `63d0611c-78c9-49c2-9726-481bde4e9193`, 58,322 bytes, SHA-256 `d675d7e073eba721e68194be088a5307a67bf26de9ad1dda6c8cf8dea8922a31`. The four FFmpeg children all closed, zero Starts were accepted, and the lease released. Runner SHA-256 `783ef8d946fe83ae664470a19465c102137c5408bbcdd038362c0197cbbe5b11`.

## Compare independent TS source packet hash acquisition

November 30, 2026 Cairo. The two exact wide TS carriers reused the existing raw transport and native PES integrity proof. One stock hashed FFprobe capture per size reproduced the entire earlier archived capture. Each paired arm ran the original packet metadata probe and a second FFmpeg stream-copy SHA-256 observer concurrently. The metadata probe retained original positions, flags, side data and clocks.

All 1,800 AVC and 2,814 AAC packet payloads, sizes and exact clocks matched per track on both sources. The independent observer interleaved both tracks differently in global order, starting at ordinal two. That disqualifies the exact ordered packet join. The private receipt stays failed. The paired child intervals were 190.214 ms low and 1,283.998 ms high versus 332.254 ms and 1,165.731 ms for the stock observer. The paired route was slower on the high tier. The full-service 6 s/GB and 3 s targets remain open.

Receipt `1c0dfd7b-4a58-46c3-9c95-da7fbbb8b852`, SHA-256 `d6efd1621abf9913c02dd6f1a13b763518246c5360620f62b11da131afbeb4ff`. All six children closed, zero Starts ran and the lease released. Harness SHA-256 `cbb4f1d7f65069ba4a208e3a90de679063bf865d169dfce2e97ea0472ba8cebc`.

## Attribute the stock TS service intervals

November 30, 2026 Cairo. A separate read-only audit verified the exact matched receipt `6b99ff63-d5f8-48e4-b36c-1a61448e64a7`, its 99 stock children and all 105 stock diagnostic-event digests. There were three stock jobs at each source size, 14,331,992, 106,187,288 and 287,544,872 bytes. The audit rejoined child admission, native service event and terminal clocks. It counts overlapping children once and excludes the Ready wait and copy child. Each row reconciled to the retained wall-clock value within 3 ms.

| Stock interval | Low median | Middle median | High median |
| --- | ---: | ---: | ---: |
| Source packet admission to source coded-header admission | 532 ms | 873 ms | 1,473 ms |
| Mux close to output packet or coded-header admission | 774 ms | 880 ms | 1,140 ms |
| Output proof pair first admission to last proof completion | 551 ms | 763 ms | 2,538 ms |
| Last independent endpoint proof to terminal | 729 ms | 796 ms | 881 ms |

The output packet child completed later than the parallel coded-header child in all nine jobs. The post-mux interval includes the stage metadata probe and the raw-header and native inventory barrier. The latter was 395, 387 and 390 ms across the three tiers. The saved trace does not isolate the native inventory duration. Terminal gaps include durable event writes and cleanup. Even assigning zero cost to the whole post-mux interval would project 13.624 s/GB and 3.627 s fixed. Assigning zero cost to the entire terminal interval would project 13.862 s/GB and 3.817 s fixed. Keep the actual stock result of 14.964 s/GB and 4.381 s fixed as the measured baseline. No source, tolerance, media or service timing run changed.

## Profile the current Windows TS packet callback

November 30, 2026 Cairo. Four regular Windows service jobs used byte-identical copies of the held low and high TS tiers, with reversed order for the second pair. All four matched the earlier complete packet, clock and protected output checks. The benchmark recorded Node child exit, stdout end and close separately. The instrumented proof retains the 3-second and 6 s/GB targets for a later uninstrumented matched run.

| TS tier | Source packet callback time | Stage packet callback time |
| --- | ---: | ---: |
| 14,331,992 bytes | 0.558 and 0.559 s | 0.607 and 0.793 s |
| 287,544,872 bytes | 1.184 and 1.391 s | 1.936 and 2.691 s |

Each stage emitted approximately 2.25 MB of packet JSON. The larger input spent substantially more time in the callback even when the packet JSON size hardly changed. A separate high-tier Node profile sampled about 238 ms in SHA-256 of the held native packet bytes, about 226 ms in ordered per-NAL digests and about 199 ms copying samples from the read window. The profile includes idle time, allocation and other Node activity. It does not measure FFprobe's CPU or operating-system I/O wait separately. The two SHA-256 operations identify distinct byte ranges and remain required.

The first profiler `896bb907-10a8-45a3-b0d1-233e6a3e6ef6` stopped on concurrent folder registration with no Start or media child. Its failed receipt SHA-256 is `c6413dd81d2579536535d2c010cc359078132328260cbe3a57067bdf8fa88a30`. The corrected profile registered each folder after the previous operation returned. The four-job test `e4738062-4f24-4001-baa8-f642cc3e03e7` closed 44 children. The one-job CPU sample `05517c12-ebc7-4b76-8ca1-58de7fa39d2c` closed 11. Both released their leases. Report SHA-256 values `a854362998dbfe33b35b43960569dd61671af6bc2107a1487e2f879f8b0938d3` and `11bdaa3311517bb1b1d64b92d4d5b9777c42272a24bf9eccfc7cab8a0350ab01`. CPU profile SHA-256 `1adecf1f1b552b304db60fce348ae282c8bbae11519d1d596ddb1cd60643ba03`.

A local variant allocated a fresh aligned window and used read-only sample views to avoid each per-packet buffer copy. The independent review found only sequential consumers, no retained views and owned endpoint clips. The focused tests passed short reads, spanning and out-of-order samples, cache refresh and cancellation. Four regular service jobs again matched the complete packet, clock and protected output proofs.

The midpoint stage callback improved from 0.700 to 0.533 s on the low tier and moved from 2.314 to 2.329 s on the high tier. The midpoint whole service excluding copy increased from 7.690 to 8.052 s low and from 14.042 to 14.212 s high. Both instrumented arms used the same source copies and ordered pairs at different times. Peak process RSS was about 158 MiB in both. No dependable whole-service gain followed. The stock reader was restored and the reversible patch retained, SHA-256 `2b2d5d94b4ddc41b9d80114dd2be37d17ee409e443a32b2963cbcab81cbedae2`. The four-job receipt `a61dc965-8dbc-4eb3-820c-97ae3b0b4462` SHA-256 is `4a46d83652bea4d47d0ab7cdd269e78f961afd65e9ce83a95478bbb273eee97d`. All 44 children closed and the lease released. The 6 s/GB and 3-second criteria remain open against the earlier 14.964 s/GB and 4.381-second stock fit.

### Compare a bounded in-process metadata queue

November 30, 2026 Cairo. The test kept up to 32 active and 32 pending metadata rows while retaining sequential native sample comparison. Four additional standard-factory TS jobs matched the complete evidence and closed all 44 children. The high-tier stage callbacks took 3.691 and 5.315 s. Whole service excluding copy took 16.911 and 18.784 s on those two jobs. The comparison gave no speed evidence for this queue. It includes wrapper and host-load variation across runs.

Independent review found that a packet mismatch in the last batch could be recorded after the invocation's successful metadata status. A capture or sibling failure could also mask a concurrently observed sample failure. The prototype was restored to the stock sequential code once the held sessions closed. Comparison receipt `f9624379-4095-407e-9926-7757d5425014` SHA-256 `796ac94d408eeb0fca3294d3c5efab425e37998230da832dbc3f831f00009d33`. Retained patch SHA-256 `9691429f487a75ccdab7fa5c0e116eef78d4277c7ffbce0270e635ff2b7fc234`.

The next TS experiment should isolate native read and hash work from the Node main event loop, using owned inputs and exact joins. Establish the worker's cancellation and failure order before testing with the normal service. The 6 s/GB and 3-second targets remain open.
