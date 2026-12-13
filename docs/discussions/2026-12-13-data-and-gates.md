# CGH-10 データ・再現性・合否管理 v0.1

2026-12-13 JST / 提案値。実験未実行。[検証計画](2026-12-13-cgh10-test-plan.md)

## データ棚卸し
存在確認済み: EFMPlus tables/frame encoder、スクランブル/EDC/ECC、局所螺旋、MT4 geometry、Q LUT 256/65536、過去summary、Actions archive、09F rank/09G optimizer、CAL-02実機パイロット/RAD-01仕様。既存結果を無条件に正しいとは扱わない。全CSV/ZIPの監査未実施。未確定: 統一全面アドレス、実物絶対登録、物理複素反射率/グルーブ/偏光、実ドライブ変調波形、パッチrank曲線、2D周波数応答、GPU throughput、532nmのCGH多重化。

## 実験記録スキーマ（提案）
JSON manifest: schema_version, experiment_id, status (planned/running/pass/fail/inconclusive), created_jst, code_commit, upstream_commit, input_hashes, rng_seed, geometry_model/version/params, r0/p/T/theta0/handedness/index convention, aperture/illumination/mask, LBA/PSN/block/frames, encoder version and complete boundary states, tie rule, media assumptions, wavelength/incident direction/polarization, finite-cell and propagation model, sampling/padding/halo, ROI/target definitions and hashes, objective weights and normalization, training/holdout/dense split, budget/time/device/compiler, preregistered gates, metrics, files and hashes, deviations, limitations, parent experiment/run id.

個別成果物: host payload fragments（block indexと背景生成規則）、ECC/recording byte差分、チャネル波形（bitpacked可能）、正規モデル再生hash、ECC rank/基底・source mapping、候補/accepted edit trace、training/holdout/dense metrics、再生像・complex field、計算profile、感度データ。理想二値波形には non-burnable と明記。全面幾何は生成式とパラメータで保存し、配列を必須にしない。独立replayによって成果物が再生成できることを確認。GitHubには小さな集計・manifest・コード・参照値、巨大配列・ISO・画像はローカルHDD/Dropboxへ。保存先、bytes、SHA256、取得方法をmanifestへ。成果物が期限切れになるActions artifactだけを正本にしない。

## 合否基準（暫定。各実験前に数値と定義を固定）
| 項目 | 基準 |
|---|---|
| 整数アドレス | 境界/乱数/逆写像で完全一致（非一意の境界は候補を返す） |
| 座標 | CPU参照残差≤0.1nm、GPU局所座標≤1nm |
| 光学 | 独立有限セルRSとの相対複素場L2誤差≤1%（near-zero基準時の絶対許容値を別定義）、padding/halo収束 |
| 随伴 | 複素内積一致・有限差分で照合、許容値は精度別に事前設定 |
| EDC/ECC | 正規再構築・syndrome・独立照合全件合格 |
| EFMPlus/NRZI | 連続再生一致100%、RLL/Sync例外監査、実ドライブ一致とは別 |
| rank | rankと対象・source集合・固定条件を記録。必ずしもfull rankを合格要件にしない。到達可能差分を独立rebuildで確認 |
| 単一スポット/焦点 | 位置誤差・FWHM・ROI power・背景/0次との比を定義し個別gate（相関だけを要求しない） |
| 画像 | 独立dense相関≥.85を暫定目標、PSNR/ROI比も記録 |
| 多重化 | 全画面margin>0に加え最小相関・効率・漏洩閾値を事前設定。09の低相関を見落とさない |
| optimizer | 同一条件の既存法以上、複数seedでばらつき。改善の有無と計算コストを分離 |
| 再現性 | seed≥3、独立holdout/dense、コード/入力/出力hash、実行条件と判定の再現 |
| 物理 | 位置登録・コヒーレンス・反射モデルの独立確認、暗補正・飽和除外・反復・不確実性 |

相関の定義、複素場の位相原点、PSNRのpeakとスケール、incident powerとreflected norm、ROI面積・サンプル重み、クロストークの分母を固定。既存CGH-01の合格閾値はその条件にのみ適用される。スポット/画像/多重化ごとに数値閾値を追加するまでは本番gate未確定。成功した単一条件だけを抽出しない。matched replay/exact evaluations と matched wall time は別実験。

## 実装ディレクトリ案（まだ作成しない）
src/cgh10/{geometry,optics,ecc,projection,optimizer}, scripts/cgh10, tests/cgh10, results/cgh10/{geometry,optical-reference,ecc-rank,optimization,benchmarks,sensitivity}, docs/experiments。既存repoのコードを使用する際はpinとライセンスを記録。回帰テスト実行前は chatgpt-workspace/docs/build-test-fix.md を読む。既存基準値は自動更新しない。

## 変更・停止ルール
議論はdocs/discussionsに日付付きで追記。実行前の基準・条件をcommitで固定し、事後変更は新実験ID。メモリ/時間予算超過・物理条件未確定・再現不能は fail/inconclusive を区別して記録。実機焼付・新規GPU実装・回帰実行はこの計画保存の範囲外。今回の提案（CGH-10名、パッチ寸法、閾値）は実測確定値ではない。

## v0.2 追加ログ・ゲート（優先適用）
[review v0.2](2026-12-13-cgh10-review-v02.md), [assumptions](assumptions.md)。各blockの占有率/窓/位相offset、source選択と直接slot順、target/prefix/conditional rank、保護prefix差分、完全入口state照合、同一frame内prefix差分、各DSV比較イベント分類と分母/同点数/同点率/経路差/first-second波形差/Sync調整、計装ON/OFF一致、3系列別の同exact評価と同wall timeを保存。光学manifestにAir-ref/Slab-ref、入射/出射基準面、n(λ), d, qベクトル、piston/tilt/warp/相関ジッタ、固定/再登録ROIを追加。prefix保護要求時は独立ECC差分と連続encoder wave/state完全一致。rank低下や同点率に普遍的閾値を仮定しない。基板モデルは解析極限と独立伝搬を照合。各閾値・計算予算は実験前に固定。

## v0.3 追加ログ・ゲート（優先適用）
[計算量解放・E0ゲート v0.3](2026-12-13-cgh10-compute-budget-v03.md)。N_record_changed（全block/開口）、support frames、L_diff/L_span/L_sync、再生frame数、未同期/右打切り、NRZI極性不一致、EDC不変、GPU窓延長、候補別勾配/CPU exact差、top-k recall、CPU採用判定、独立full replay、装置/RAM/VRAM/usable memory/API limits、FFT pad/scratch/peak、forward/adjoint/transfer/encoder throughput、Q1 budget ladder と Q2 固定/比例目標を保存。E0実測と数値照合が巨大化・GPU経路選択の優先gate。GPU近似スコアのみで採用不可。D06a prefix、D06b単一スポット、D06c 4画面主比較、D06d 16点補助。有限探索結果から符号制約の理論限界を断定しない。

## v0.4 追加ログ・ゲート
[GPU探索アーキテクチャ v0.4](2026-12-13-cgh10-search-architecture-v04.md)。E0-08のsegment長、DSV bin、table/cache/transfer/build時間、exact state/wave一致、近似recall/fallback、O0〜O6別予算、候補attempted/unique/feasible/scored/exact/accepted、anneal current/best/温度/乱数/交換、population lineage、D08 conditional rankと光学性能、D09 ensemble定義/seed/nominal/holdout/Pareto、D07固定/比例目標、E6'外挿残差を保存。GPUは近似提案のみ。annealの一時状態はCPU exact評価した合法hostで事前受理規則に従い、best成果は改善時のみ更新。E0-08 exact modeは逐次参照完全一致、近似modeは事前recall gateとCPU fallback必須。

## v0.4.1 実装補足
[実装前補足仕様](2026-12-13-cgh10-implementation-notes-v041.md)。candidate edit_kind/base_version/host_edits/target/recording_diff_support/wave_diff_support/replay_status/gradient_version、DSV bin/branch/tie、P×K chain/batch/受理/交換、C_encoder/E_physical/cache keys/replay・forward counts、E0-09精度・判定余裕・fallbackを追加。1%場誤差gateは採用保証ではない。CPU exact採用を既定とし、証明済み誤差境界による同一決定保証がない場合はCPU参照へfallback。最良保存hostの独立再評価必須。数値条件は実行前に固定。
