# Windows 9.1 default CPU resize

The normal factory selects two precision-FLAC resize families for the exact
rebuilt Windows FFmpeg 9.1 pair. The measured encoder settings are H.265 CPU,
slow, CRF 25. The source is progressive 30 fps H.264 High 8-bit BT.709
QuickTime with one 48 kHz stereo PCM16 track, at the measured native clocks.
The catalog supports UHD Full to 1440p, 1080p or 720p, and a 1440p range
to 720p. It derives the evidence budget from the prepared file and range.
The underlying timing, storage, telemetry and publication checks retain their
existing criteria. The shared Remux/HDR budget remains fixed.

## Fresh normal-service proof

The factory received only the verified runtime and state directory. The test
separately exercised its CPU-only capability provider. The two generated
holdouts used fresh inputs, normal Prepare, Start and publication, and the
production policy `encode-windows-9.1-v1:2026-11-21:cpu-precision-flac-resize`.
It supplied no qualification or evidence budget override.

| Job | Complete output | Exact selected PCM sample frames |
| --- | --- | --- |
| 125-second UHD Full to 720p | 3,750 frames, 20,713,896 bytes | 6,000,000 |
| 145-second 1440p to 720p, 106 seconds to source end | 1,170 frames, 8,587,591 bytes | 1,872,000 |

Independent readback reconciled both sources, both outputs, all six spools,
publication records and storage finals. Maximum video PTS and audio clock
errors were 334 µs in both cases, with exact PCM and zero sample difference.
The unsupported UHD four-second trim was refused before Start. Its output
directory was empty and the refused Start attempt launched zero tools.

Receipt `197d924e-cea4-41dc-a283-c16e5dd731cf`, SHA-256
`189dba24e7eba0e130acf5c56b932e6892135986b2cf862a4923db1dfec2e5bf`.
Two Starts and all 39 children closed. The lease was released, the external
process census was empty and all 116 producer hashes stayed exact.

## Regressions and limits

Fresh default TS run `e46bfb30-cd70-47ef-83ed-c702d8c28400` passed the six
precise seeks and the paired cut refusal. Fresh default standalone MP3 run
`ef8f6ade-b59b-4230-b1f7-47017559952d` passed three verified copies and the
bounded negative, cancellation and provenance checks. Both used the same
unoverridden factory. Their leases and media processes closed.

The final controlled Windows set passed 115 checks. A separate exact-parent
comparison on Windows reproduced the same six Linux path-fixture failures
before and after the change. All other 14 Linux proposal tests on Windows
passed. The current static source inventories checked 162 product pins and
192 inert package rows, with the historical 97 pins retained. The prior
combined receipt retains its stale branch-anchor failure. The updated anchor
and historical tuple check passed.

These results cover the named CPU operations. Physical GPU, broader route
qualification, native Linux and package acceptance remain open. Remux
throughput still needs its separate 3-second and 6-second-per-GB measurement.

## Verify both Full UHD reductions in the regular service

Both single-job runs used a sealed copy of the same project-generated 125-second 3840×2160/30 SDR source. They ran sequentially at source `d43b33253add35706ba7e268c09efcf7ff1ef8c7`, tree `32c8ca3ef5a2037b21a0a186762c3cbc65ff6846`, using the exact regular Windows FFmpeg 9.1 pair. The service used the ordinary factory, H.265 CPU slow CRF 25, and the existing proportional policy with precision FLAC. A separately exercised two-frame CPU provider avoided probing other encoders or hardware. The original 720p run stayed in its own receipt.

| Target | Saved output | Encoder time | Full harness time | Output SHA-256 |
| --- | ---: | ---: | ---: | --- |
| 2560×1440 | 115,046,372 bytes | 434.652 s | 655.910 s | `3d2b18b98574028cf4734c56e8b1c5b3364c15638086d796110ccd1bea44d242` |
| 1920×1080 | 51,849,307 bytes | 168.625 s | 268.213 s | `dbd8939dc5d2008e60e870fe3e49a7502623459ed7e223dbdf81a34319bbe267` |

Each published file had 3,750 decoded video frames and 6,000,000 48 kHz stereo sample frames. The complete s16le PCM SHA-256 matched before and after. Frame and audio clocks remained within the frozen limits, with a maximum absolute observed timestamp error of 334 µs. The actual encode argv matched the prepared 131 tokens except for the two owned telemetry paths and the owned output stage. Independent review matched all 19 admission and close records, telemetry and evidence spools per run. Each had one Start, one publication, a clean diagnostics close, at most one live child and a released media lease. Both final storage ledgers were empty. The timing above belongs to this Encode campaign.

| Private receipt | SHA-256 |
| --- | --- |
| Initial setup refusal before Start, eight closed children | `685c76c23329c061908ec58a898e95e21e0da27a415177b064c4cfe2920c1ab1` |
| 1440p regular service and package-independent readback | `9aaae62cc005a1c5ff93b93241d304cf0c3c0b5dba847b68be02769592ce17c3` |
| 1080p regular service and package-independent readback | `9f242ee2ef0ebdfa56f24a9578d83a930c051c937ecb88e81d986c88a135d5a0` |

The first harness imported the policy constant from the wrong module and refused before Start. A separate corrected run confirmed the intended production policy. The source and output receipts support the two measured whole-file CPU cases. Native UI, other source families and exact packaged qualification retain their separate gates.
