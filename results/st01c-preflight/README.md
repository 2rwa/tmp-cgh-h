# ST-01C preflight
- conversation-review.json: ECC support, MT4 geometry and constructed mirror-state experiments calculated during the v0.4 review conversation. No physical measurement.
- P02 script `node src/stereo/st01c-p02-resync.mjs <output-directory> [1000] [4096]` runs 4 local chronological legal-host baseline fixtures (zero, random, random, alternating), deterministic seeds and exact full ECC rebuild against sparse delta. Measures exact full-frame waveform changes, state match, mirrored state, observed next opening disturbance. Local synthetic entrance two ECC blocks before target, not whole-disc prefix. Suffix cap 4096 frames after last changed record frame. Full JSONL and summary remain in runner output; censoring explicit.
- Next step: P03 steering and P04 adjoint after assessing P02. No claim of Metal implementation or legal stereo image yet.

Reproduce the conversation summary: `node src/stereo/st01c-review-diagnostics.mjs /tmp/review.json`. The geometry count is a numerical root/interval computation in the existing MT4 model, not a physical measurement. Compare parsed values with conversation-review.json.

## P02/P03 pilots
P02 16 trials in JS connector execution environment, cap 1500, 9 complete at +1 frame, 7 censored and mirrored with entire next passage inverted. See p02-pilot16.json. Full 1000-trial M1 run 49120148705 was queued at pilot time.
P03 7/7 unresolved cases restored exact state before next opening with one legal edit in a separate wholly unilluminated ECC block, verified full ECC rebuild and next-passage NRZI. See p03-control-pilot.json and reproduce using `node src/stereo/st01c-p03-control.mjs OUTPUT.json`. This does not establish same-block PO control or general success rates; state-only screening uses the same oracle, not a separately written encoder. Timings not M1 hardware measurements.

## P04 pilot
16 legal direct-host edits with exact separate dark-ECC state control where needed. Results: p04-pilot16.json and p04-pilot16-stereo.png (target / baseline / best rows, L/R columns, shared sqrt-intensity scale). Model and protocol: p04-protocol.md. Local two-frame mask, not full-aperture reconstruction. Node reproduction: `node src/stereo/st01c-p04-cli.mjs OUTPUT 16 192`. Full candidate metrics retained. Timing is JS connector environment, not M1.

## P05 Native encoder
Shared C++17/MSL bit-exact full-frame implementation in src/metal. CPU hosted regression passed 70,528 fixtures, see p05-native-cpu.json. M1 hardware validation pending. No browser.

## M1 results
P02 1000 legal edits: 518 full state matches in 0–1 frames after last changed recording frame, 482 censored at 4096, all mirrored and next opening changed. Mean ECC rebuild/delta check 16.501ms, replay47.538ms, total64.040ms. Local synthetic prefix; not full disc. See p02-m1-1000.json. P05 Apple M1 full 70528 cases bit-exact, CPU204.302ms, GPU14.9157/12.0053ms (wall17.0071/12.3379ms). See p05-native-m1.json. P03 state steering should be regular operation, not exceptional. Raw P02 trials retained on runner and Actions artifact; not copied in this commit.

## P06 Native Metal optical regression/cache comparison
All four configurations passed on M1, run 49123637206. 4×65536 Q at K=12 reproduced old joint loss .2663541559963011 exactly at Float64 reference; encode 53.076ms, field 112.207ms, joint 13.260ms GPU. Cache/direct score arrays exactly equal for matched 4096 proposals in all four configs. Repeated scoring is 101–181x faster with cache, excluding creation. Cache construction break-even approximately 11.48 batches (K12, 65536 candidates/row) or 0.96–1.01 batches (K32/64/256, 4096/row) in this fixture. Legal-host candidate reuse and full retinal objective require separate benchmark. Candidate field cache should be local/versioned and selected by expected reuse rather than permanently zero or full-position LUT. See p06-native-m1.json and p06-protocol.md.

## P07-A full-disc baseline (M1)
Run 49124103002 succeeded. All 59,745,088 frames / 143,618 ECC blocks, 252,569,697 illuminated cells, 126,284,995 ones. 82.176s encode, 89.344s including mmap initialization. Full host image resident according to mincore; footprint reported separately. Raw host and wave retained on mmini; see p07-baseline-m1.json including hashes. Not ISO9660 or a burned disc.

## P07-B full aperture baseline
Run 49124655777 passed convergence; fine tile 40×40 direct L2 0.0109185%, retina coarse/fine L2 0.0414573%, ROI fraction L4.5853%/R3.5942%. Random legal raw image not optimized. See p07-aperture-m1.json and p07-baseline-stereo.png. Storage lifecycle: docs/discussions/2026-12-14-st01c-storage-policy.md.

## P07-C legal joint edit
Run 49130625707 succeeded: loss 16.078480496882936 → 16.04705826902363, two host bytes, 41713 illuminated changes, full wave delta bit-exact; independent retina relative L2 1.2445095480459619e-8. Working ISO deleted; verified generation checkpoints/wave/pupil and accepted patch retained. See p07-neighborhood-m1.json.

## P08-A/B
Run 49133885447 succeeded, 1M distinct legal triplets, loss 16.04705826902368 -> 15.9381983136517; 4 byte patch, 58432 illuminated changes bit-exact, dense retinal L2 1.21113e-8, 6611.47ms GPU scoring; ISO deleted. See p08-library-m1.json. Six target native planner regression run 49134341824 passed 1344 custom option slots plus legacy 224; see p08-target-plan-oracle.json.

## P08-C five-target cycle
Run 49134653083 succeeded, G3–G7 all independently verified. 5M additional legal triplets, G7 loss 15.226952189169705 (initial 16.078480496882936). Accepted patches and per-generation SHA256 retained in p08-cycle-m1.json. Working ISO removed. Three optical edits per generation now limits improvement; next test variable-cardinality disjoint row optimization on one fixed library.

## P08-D G8
Run 49141591073 passed: 11424 evaluated moves, 50 accepted operations, 38 selected rows, 54 host bytes, 641998 changed aperture cells bit-exact, loss 15.226952189169705 -> 14.92047142576658. GPU 36.19ms, score wall 90.33ms. G0–G8 fixed-scale diagnostics show ROI fractions L4.5853% ->4.9011%, R3.5942% ->3.8194%; background reduction dominates. Next compare a focus-sensitive objective against the original on identical legal candidates, with independent full replay. See p08-coordinate-m1.json and p08-image-diagnostics.json.
