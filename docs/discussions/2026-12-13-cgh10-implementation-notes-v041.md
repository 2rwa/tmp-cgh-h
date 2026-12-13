# CGH-10 実装前補足仕様 v0.4.1
2026-12-13 JST / 計画のみ。v0.4（a4b16f61cdff06fd6368eaa95195ba274f577d9c）の着手前レビュー4点を反映。既存v0.1〜v0.4を維持し、矛盾する細部は本書を優先。研究計画の骨格は確定、実装・性能測定・回帰・焼付は未実施。下記のデータ型と試験パラメータは実装前の提案であり実測値ではない。

## 1. O2 候補編集演算子と差分の契約
direct_host: ホスト1byte等の直接変更。indirect_ecc_target: 指定記録byte/bitへのGF(2)逆算と固定領域制約を満たすhost編集。compound_host: EDC不変、Q列、2byte対等。全て最終変数はhost編集。合法host系列の91×255は記録slot列挙の上限であり、固定headerや不能な派生targetは除外する。265Bは単一host byteの記録差分構造上限で、間接編集全体の上限ではない。
候補schema（論理型、実メモリlayoutはE0で決定）:
- candidate_id, edit_kind (direct_host | indirect_ecc_target | compound_host), base_version/hash, encoder/tie, target_id, seed, proposal_id
- host_edits: sorted unique (absolute host byte index or block+offset, XOR delta); 同一位置はXOR合成、零差分を除外
- recording_targets: block+slot/bit, desired delta, protected slots/prefix constraints, source pool/rank/solver provenance, feasible flag
- recording_diff_support: 全編集blockの実際の非零XOR差分 (block, slot, delta)、開口交差/全体数、first/last affected frame
- affected_frames / replay_status: exact | approximate | unresolved | infeasible、入口/出口完全state、再同期と打切り/延長、差分の完全性フラグ
- wave_diff_support: (global channel index or local aperture index, signed delta) または符号付き区間/圧縮表現。光学重み非零の全差分を表し、recording_diff_supportと混同しない。近似の場合は未評価範囲・使用したDSV近似を明記。
- surrogate_score, score_model_version, gradient_version, exact_loss (nullable), acceptance_status, cost counters.
合法系列の候補はrecordingDelta(host_edits)で全ECC差分を生成し、独立buildRecordingとの差を照合。間接targetを解いた後はtarget/固定領域の制約を再検証。target slotだけの勾配内積を合法move全体のスコアと称さない。近似波形/部分supportは代理スコアとして区別し、採用にはCPU連続exact replay必須。基準hostが変わればcandidate/gradientを再評価、異なる基準version間の差分適用を禁止。疎表現、区間、再計算可能なprovenanceを使い、全候補の密波形を保存しない。
E0-03/06追加: direct/indirect/compound別の生成・solve・ECC・replay・score時間、support分布、feasible率、重複率、top-k recallを記録。既知単一byte、派生target、prefix保護、複数block、zero/cancel編集でCPU full rebuild/wave比較。近似スコアとCPU exact ΔJの比較は演算子ごとに報告。

## 2. E0-08 DSVビン設計
DSV=0は独立状態とし、負値/正値を跨ぐビンを禁止する実装候補を標準とする。対照として従来の一様ビンも測定可能（近似専用）。0近傍を細かく遠方を粗くする非一様ビンを比較。ただし分岐点は0に限定されない。
比較する2経路のDSVが d+a, d+b と表せる局所区間では |d+a|²−|d+b|²=(a−b)(2d+a+b)。a≠bの境界 d=−(a+b)/2、a=bなら全dで同点。整数DSVでは境界の両隣と実際のtie点を明示し、first/second規則を保持。a,bが入口dや過去の分岐に依存する場合は区分ごとに計算し、実装がこの単純形式に収まると仮定しない。frame-endやSync選択は実コードの比較条件で別検証。
候補方式: B0 exact integer lookup/逐次、B1 sign-preserving uniform、B2 0近傍細分化、B3 分岐境界に適応する区分/lookup（表サイズ上限あり）。B1/B2で符号保存しても選択一致は保証されない。初期state/level/frame phase/tieを独立軸とし、境界近傍を過剰サンプリングした試験と実際のDSV分布から抽出した試験を分離。ビン内の異なる分岐、同点、状態遷移、wave Hamming、rank recall、table size/build time、fallback率を計測。out-of-range/未知分岐は延長またはCPU逐次へ。近似状態でexact再同期を宣言しない。ビンの最適幅やrecall低下は実測で判定し、レビューの急落予測を確定事実としない。

## 3. O3/O4 並列チェーンとMultiple-Try型提案
SA/PTにO2と同じGPU候補生成を利用。P独立chain/温度、chain毎K候補のバッチを生成し、代理スコアから1または少数を選びCPU exact評価する（逐次基準K=1も残す）。暫定P=1/2/4/8/16、K=1/16/64/256、実際の安全な組合せはE0後に固定。chain間で現在host/state/gradient/version/RNGを共有しない。GPUは複数chainのバッチをまとめられるが、各chain内のcurrent更新はCPU exact受理後に行い、次batchは最新versionから生成。選択はtop-kからの確率選択/温度依存選択/ランダム混合を比較、低スコア候補にも探索機会を残す。GPU順位付けで提案分布が変わるため、通常のMetropolis受理だけで平衡分布の正当性を主張しない。最適化ヒューリスティクスとしてのmultiple-try型と、厳密なMultiple-Try Metropolis（逆候補集合、提案確率/重み、詳細釣合い補正）を別実験。PTの標準交換は各chainのCPU exact energyに基づく。局所提案が非可逆ならPT全体の厳密サンプリングは主張しない。
全chainのexact評価合計/候補合計/勾配更新/CPUコア/GPU占有/転送・待ち時間/メモリ/交換試行・受理率を計測。同wall-time・同exact予算の他、同ハードウェア資源上限、同開始host/seedセット、温度/冷却スケジュールを固定。currentとbestを分離、成果物bestはCPU exact objectiveで改善した場合のみ更新。E0-06追加のbatch scheduler比較: P×K、CPU並列度、GPU利用率、throughput、候補品質、chain間公平性。SA/PTが必ずO2に勝つとは仮定しない。

## 4. D09 符号化状態と物理アンサンブルの分離
E_physical摂動とC_encoder設定を区別する。同一host、PSN、入口状態、符号器version、tie設定では波形は物理摂動に依存しない。CPU exact replayは各distinct encoder設定につき1回、物理摂動群で共有する。first/secondの2設定だけなら最大2回（独立replayや検証の追加費用は別）。mixed tie/異なる初期state/ドライブ仮説が増えればC_encoderは2を超える。cache keyはhost hash, encoder version, PSN, absolute frame range, initial complete state, policy。光学cacheはwave hash, geometry/model/perturbation/ROI/precisionで別管理。波形の再利用は符号器仮定が同一の範囲のみ。物理摂動によって記録マーク形状や位置が変わる場合も、それが光学モデル側の変数であることを明示。nominalとholdoutを独立。
並列光学kernelを利用してE_physical×C_encoderの伝搬をbatch化。CPU exact符号化は維持し、光学側はCPU float64参照と照合したGPU/CPU並列実装を提案スコア・上位候補評価に使用可能。固定モデルの数値解としての「exact」と近似float評価を区別。相対複素場L2≤1%はE0の基本精度gateであり、目的関数改善の符号や採用判定を保証しない。near-zero field、相関、ROI効率、mean/p95/CVaR/max、差分損失の誤差を個別に検証。
採用ポリシー: 既存CPU exact判定をデフォルトとする。GPU/並列kernelの値で決定できる経路は、各候補の全ensemble目的値に対する保守的誤差境界が証明/確立され、CPU側が判定できる場合だけ追加検討。例えば |Jhat_old−J_old|≤ε_old, |Jhat_new−J_new|≤ε_new なら Jhat_new+ε_new < Jhat_old−ε_old−δ (δは改善閾値) の場合に限り改善保証。経験的1%照合や観測最大誤差を厳密boundとは扱わない。bound不明/区間重複/閾値近傍/SAの受理乱数閾値やPT交換閾値と誤差区間が交差する場合はCPU float64全指定ensembleへfallback。SA/PTではCPUが事前の乱数とacceptance thresholdを確定し、区間から同一決定が保証できる場合のみ高速判定を許容。最良保存host/最終比較は独立CPU参照で再評価、既定gateを満たす。GPU値だけで合法性/採否を宣言しない。実証済み誤差boundがなければ並列kernelは代理評価としてのみ使用。CPU参照の内部並列化は独立照合・再現性を満たせば可。
E0-09（追加）: E_physical=1/4/16/64等とC_encoder=1/2を独立掃引。replay数、wave cache hit、forward数、batch/transfer/reduction/CPU fallback、peak memory、複素場/各loss/順位/採否一致、判定余裕分布、near-zero/微小改善の反例を保存。候補の符号器再生費と物理アンサンブル評価費を分離。D09でロバスト目的を採用する場合も、指定ensemble全体の目的値を使用し、候補ごとに都合の良い摂動だけを採用しない。CPU exact経路が予算超過ならensemble/開口/候補数を事前登録した別実験として縮小し、ゲートを事後緩和しない。

## 5. 実装への移行
A01〜A05/C01の基準→E0-01〜09（E0-09はD09着手までに必須、初期Q1の実行とは分離可）→D06以降。既存計画の実行前manifestに上記設定を追加。ハードウェア・試行数・bin/P/K/E・誤差閾値の最終確定はE0の測定条件として事前登録。WebGPU/WGSL実装前にworkspace docs/WebGPU-dev.md、回帰指示時にdocs/build-test-fix.mdを取得。今回の変更は文書だけであり、実装/実測/回帰/物理試験は行わない。
