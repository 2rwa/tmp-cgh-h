# ST-01C preflight
- conversation-review.json: ECC support, MT4 geometry and constructed mirror-state experiments calculated during the v0.4 review conversation. No physical measurement.
- P02 script `node src/stereo/st01c-p02-resync.mjs <output-directory> [1000] [4096]` runs 4 local chronological legal-host baseline fixtures (zero, random, random, alternating), deterministic seeds and exact full ECC rebuild against sparse delta. Measures exact full-frame waveform changes, state match, mirrored state, observed next opening disturbance. Local synthetic entrance two ECC blocks before target, not whole-disc prefix. Suffix cap 4096 frames after last changed record frame. Full JSONL and summary remain in runner output; censoring explicit.
- Next step: P03 steering and P04 adjoint after assessing P02. No claim of Metal implementation or legal stereo image yet.

Reproduce the conversation summary: `node src/stereo/st01c-review-diagnostics.mjs /tmp/review.json`. The geometry count is a numerical root/interval computation in the existing MT4 model, not a physical measurement. Compare parsed values with conversation-review.json.
