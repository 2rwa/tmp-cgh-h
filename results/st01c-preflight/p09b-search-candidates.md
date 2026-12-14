# P09-B: exploration algorithm candidates (review before implementation)

## Comparison boundary

The task is to improve the jointly generated left/right target spots, not merely to lower a loss or maximize the number of edited turns. P09-A changes the objective with the search held fixed. P09-B must do the converse: freeze the objective and change the search. Use G8, the identical legal P4 library (56 turns × 4 replacements), scene and normalization from P09-A. Preserve a zero-edit option. Keep P09-A running; this note does not deploy or supersede it.

Baseline: best-improvement one-row descent, including deletion/replacement. The following four candidates were reviewed independently before proposing production code:

| Candidate | Search change | Principal risk |
|---|---|---|
| A. Two-row block descent | Compare two edits at once and rerank with the exact objective | Top-single screening can exclude a pair that is useful only together |
| B. Bounded diverse beam | Keep alternative partial states, including some that temporarily score worse | Width and row order matter; diversity can crowd out good states |
| C. Perturb-and-descent restarts | Make a small seeded jump, then spend a fixed budget descending; keep the global incumbent | Seed dependence and repeated visits can consume the budget |
| D. Continuous relaxation + legal rounding | Use a mixed per-row field to generate proposals, round and polish with the discrete objective | The best mixed field can be impossible for any legal physical row; local relaxation is not a discrete bound |

## Exact scoring shortcut for the P09-A focus objective

For a fixed additive field library, each of the ten intensity summaries (six target cores, two background sums, two wrong-eye-only sums) is a weighted quadratic form. For pixel weights w and fields f indexed by baseline 0 and option IDs, precompute G[a,b] = Re(sum_i w[i] × conj(f[a,i]) × f[b,i]). The score for selected IDs uses G[0,0], all G[a,a] + 2G[a,0], and every 2G[a,b]. Apply the P09-A log/worst-target objective after these sums; do not approximate the nonlinear loss with summed per-row losses. This identity does not cover the old pixel-wise squared intensity loss, which contains quartic terms; retain dense scoring for that control. The Gram model is exact only when the option fields really add.

Independent Float64 synthetic check: 8 rows × 2 options plus no edit, 80 complex pixels, all 6,561 states, LCG seed 1589836 (1664525/1013904223 mod 2^32). Maximum direct-vs-Gram difference in any summary: 3.56e-14; focus loss difference: 1.00e-15. Loss was 0.3500 at baseline, -0.001436 for best at most two moves, and -0.302389 for the exhaustive optimum. These are synthetic model numbers. At production dimensions the packed ten 225×225 triangular Float64 matrices occupy 2,034,000 bytes; one exhaustive pair sweep across 56 rows × 4 alternatives scores 24,640 pairs. Precomputation and validation time count; the matrix size is not an end-to-end performance result.

## Production review gates (not yet run)

- Use the same unique exact-state budget and record anytime curves at common checkpoints; a converged method may finish early. Count screen/gradient evaluations, precompute, GPU/CPU/wall times, peak memory and independent legal full replays separately. Deduplicate by canonical host edits, not by edit ordering.
- One choice per row; reject incompatible byte writes. Disjoint host edits do not prove ECC or EFMPlus additivity. Rebuild ECC, replay the continuous encoder and independently reconstruct both complete 96 × 96 eye images before accepting the model ranking. Use held-out pupil offsets only after comparing at the same locked geometry.
- Report all six absolute core gains and target-peak/background-peak ratios on the common G0 scale, plus lowest gain, background, wrong-eye-only energy (not calibrated crosstalk), and both losses. A lower loss alone is no pass. Save the independent G8/control/candidate eye maps, per-pixel ROI/target metadata, edit traces, seeds and hashes; no full ISO archive for this comparison.
- No physical burn or stereo claim from these synthetic checks.

## Independent synthetic validations

### A — two-row moves and screening
Use six identical core samples I = |1 + i·j|² and one background sample per eye I = |1 + i·b|², with each background sample also in the wrong-eye-only mask. Each row selects off or its (j,b) increment. The exact focus score is 0.35(1+b²) − 1.5 log(1+j²/1.01). At baseline the second-order local proxy in the (j,b) perturbation is 0.35b² − 1.5j²/1.01.

- A=(0.4,5), B=(0.6,−5), C=(0,0.1), D=(0,0.2). All four singles worsen 0.3500. The best two singles are C and D, whose combined loss 0.3815 also worsens it. Actual pair AB is −0.682277; a proxy which combines the field changes before squaring finds it as its first choice.
- Replace D with (10,15). The same proxy ranks BD, CD and AD ahead of AB, and its top three miss the improvement; BD exact loss is 28.26894. The log saturates relative to the proxy. Prefer exact ten-sum Gram ranking under the focus objective to a top-single or linearized cutoff. For two replacements, the present three-field Metal proposal cannot express both add/remove pairs without a fourth term or a prepared row-delta field.

### B — ordinary and diversity-aware beam
Scalar coherent intensity fixture: E=4+sum(chosen d_i), L=(E²−36)², six binary rows; exhaustive oracle over 64 masks. Fix row order; width 2 starts with the empty mask, expands off/on, caches the off score. Ordinary keeps the two lowest (loss,mask); diverse keeps the best and one maximizing XOR Hamming distance from best, ties by (loss,mask). Both use 12 unique exact scores including baseline; best-single descent also uses 12 on these fixtures.

- d=[−5,−9,8,−13,−12,10]: diverse reaches loss 0 at mask 13 (three edits); ordinary and single both stop at 121.
- d=[8,−9,7,10,12,1]: ordinary reaches loss 0 at mask 42; diverse and single both stop at 121.
- Across all 720 row permutations, ordinary-only/diverse-only/both/neither reach the optimum 38/44/34/604 on the first fixture and 156/0/0/564 on the second. Reserve a small diversity fraction rather than replacing an entire elite frontier. Batch expansion and retain full fields only for survivors plus current batch.

### C — seeded perturbation at a plateau
The companion script reproduces the test. Six rows × five choices including off, ten complex samples, P09 focus objective, exhaustive 15,625-state oracle per fixture. Two field strengths × six fixture seeds; each method has a 250-score-call cap, with 32 search seeds. Revisited states count in this test (the production protocol must separately count unique states). Greedy terminates when stationary rather than spending its residual budget.

- Across the five cases where greedy missed the optimum (160 trials), local 2–4-row perturb/re-descent improved 71 times and reached the oracle 24 times. Full random restart improved 59 times and reached it 5 times.
- Weak fixture seed 3: greedy 0.21682, perturb median 0.18712, oracle 0.18542. In strong seed 1 the perturb strategy never reached −1.06532; random restart did once. In strong seed 5, full restart had a better median. Use as a plateau fallback, not as a replacement for exact pair search.

### D — simplex relaxation
For a fixed additive field E and relaxed option weight x, differentiate each weighted intensity as 2Re(sum_i w[i] conj(E[i]) δ[i]). For target j multiply by −(1/6 + 0.5α_j)/(C_j+0.01C_j,G8), with α a simplex weight on tied worst targets; add background/wrong terms with their fixed weights. Ties remain nonsmooth; use acceptance/backtracking, don't infer monotonic improvement from an averaged subgradient.

- Two binary rows x,y, fixed equal target cores, each eye has two background samples [1, (1+2x−3y)²], first sample is also wrong-eye-only. Projected gradient from (0,0) can settle at (0,1/3), giving loss 0.225. Per-row argmax returns (0,0), loss 0.350. Both one-row moves worsen loss (1.350 and 0.725). Exact discrete optimum (1,1) is 0.225. A shortlist of only fractional rows drops x and misses it. Use gradient proposals only, with a discrete repair that includes strongly coupled rows. Count forward, adjoint, line-search and exact-discrete calls separately.

## Decision for review

First compare A with exact Gram ranking against current one-row descent, then test C as a plateau escape under the remaining shared budget. Keep B as the candidate for genuinely three-or-more-way coordination; do not assume width 2 predicts practical performance. Defer D as a primary optimizer, but keep gradient-assisted candidate generation on the shortlist. These are recommendations from synthetic checks, not G8 experimental rankings.
