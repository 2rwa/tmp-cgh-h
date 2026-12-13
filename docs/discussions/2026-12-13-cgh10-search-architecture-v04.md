# CGH-10 GPU探索アーキテクチャ・Q1〜Q4 補完仕様 v0.4

2026-12-13 JST / 計画・未実施。ユーザー提示の計算量解放原案（参照HEAD b7f0ec5）を現行v0.3（76a86cf）と統合する。v0.2/v0.3のECC265B上限、prefix制約、再同期定義、ASM padding、基板/軸方向感度、CPU exact判定を維持。原案の31B/496T上限、再同期長2432Tとする解釈、1.8GBをASM総メモリとする見積り、有限探索から理論限界を断定する解釈は採用しない。

## 1. 計算アーキテクチャと実効予算
目的はGPU使用自体ではなく、逐次処理を小さく保ち、候補/seed/光学摂動の並列性を利用して探索不足を切り分けること。
5mm角のN≈253378378セル、全面N=88900690944。直接伝搬の仮定スループット1e10/1e11 pairs/sでの1回分の理論所要時間（転送、積分次数、符号器、随伴、候補、集約、初期化、CPU exact等を除外）:
| 開口/ROI | pairs | 1e10/s | 1e11/s |
|---|---:|---:|---:|
| 5mm/16点 | 4.054e9 | .405s | .0405s |
| 5mm/32点 | 8.108e9 | .811s | .0811s |
| 5mm/1000点 | 2.534e11 | 25.34s | 2.534s |
| 5mm/65536点 | 1.661e13 | 1660.6s | 166.1s |
| full/1000点 | 8.890e13 | 8890s | 889s |
1 pairの定義は有限セルkernel1評価（quadrature order、sin/cos、距離、再利用の有無を記録）。実測していない速度は目標/仮定であり約束ではない。GPUが遅くてもE0計測は成立する。疎点群: direct/streamed RS優先。密ROI: 条件に応じASM/NUFFT/WRP/tiling。キャリア復調は帯域分離とサンプリング誤差を確認してから使用。v0.3のpadded memoryと独立reference gateを適用。高NA/基板/格子複製/方位依存を捨てて単純包絡としない。

候補列挙の単位はframeごとの91記録byte位置と255個の非零XOR差分（全位置なら23205候補/frame）。256値は現在値も含む。観測対象slot、合法host直接変数、ECC逆算可能な派生targetを区別。派生targetの各値を合法hostへ実現可能とは仮定しない。同一host差分の重複は除外、zero editを除外、rank/固定条件で不能な候補は別集計。全frame全位置を毎回列挙できるという前提を置かず、E0でメモリ/候補生成/再生速度を測定してstream/batch/top-kを決定。候補waveを密配列で100万件保存しない。疎差分・区間・state・host edit provenanceを持たせる。GPU近似勾配の候補内積O(L_diff)とCPU上位候補exact光学評価を分離（v0.3）。同じ基準waveのバッチから複数候補を採用するときは逐次再評価または合成moveとしてexact評価。

## 2. 符号器セグメント合成（E0-08追加）
区間SをT_S(p)=(p',wave_S)とする。pは完全な符号器入口状態（st, integer DSV, NRZI level, frame indexおよび実装上必要な内部文脈）。合成は T_B∘T_A(p) の出力状態をBへ渡し、波形をA,Bの順で連結。結合則は成立するが、累積DSVは単なる8状態に縮約できず、状態関数の表現サイズ/構築費が増える。DSVの有限ビン化は候補スコア専用の近似でありexactなprefix scanではない。既存frame-coreの比較/Sync/tieに従う。固定host、全入力状態をキャッシュする方式、観測範囲に限定した整数DSV lookup、区分的遷移、DSV bin近似を比較。区分関数が簡潔に表現できるかは未証明で、入力依存の分岐数を測る。独立した候補/seed/区間入力状態のバッチ化を優先。区間内部を任意に切らず、完結frame境界で接続し、ECCは先に生成。絶対frame indexとSync categoryを保持。
E0-08: segment length 1/2/4/8/26/52/416 frames、DSV exact/sampled bins (1,2,4,8,16,32,64等の整数幅候補)、初期state/level/DSV/phase/tieで掃引。計測: table/build/cache bytes、hit rate、composition time、transfer、wave Hamming、出力state/DSV/NRZI誤差、候補ランキングrecall、fallback率、CPU逐次基準に対するend-to-end速度。exactモードは独立逐次と全波形・state一致100%。近似モードは事前に定めた順位/recall gateを満たすこと、CPU exactで採用確定、失敗時は通常逐次/キャッシュ方式へ戻す。DSVビンを近似した出力stateを採用hostの正本にしない。E0-04の未再同期ケースと境界跨ぎを必ず含める。

## 3. 最適化手法の梯子
各手法は同一開始host/対応binary、同一目標/開口/伝搬/重み、同exact予算と同wall timeを別比較、seed≥3、各seedのbest-so-farとcurrent traceを保存。
| ID | 方法 | 変数・提案 |
|---|---|---|
| O0 | 初期化 | GS/IFTA、binary、RLL、legal embedding。制約ごとに目的/損失を記録 |
| O1 | greedy対照 | random/Hamming/gradient、既存09G再現 |
| O2 | 大近傍 | frame-byte列挙、Q連続ブロック、ECC逆算、PO配分、EDC不変、prefix保存、短/長再同期混合 |
| O3 | simulated annealing | CPU exact ΔJでMetropolis受理、温度と冷却を事前固定 |
| O4 | parallel tempering | seed/温度ごとの独立合法host、CPU exact energyによる交換判定 |
| O5 | population | ECC block境界のhost交叉/変異、複数seed、全子個体の連続再生 |
| O6 | robust | O1〜O5の有力法で摂動ensembleの平均/分位点/最悪値を比較 |
O3/O4はv0.3の「厳密改善のみ採用」を探索状態と成果物の区別で拡張。greedyでは厳密改善のみ。anneal/temperingの一時探索状態はCPU exact評価した合法hostに限り、上りmoveも事前規則で受理。最良保存host/公称採用成果物は指定exact目的の改善時のみ更新。GPU近似で上り受理/温度交換を確定しない。交換確率・乱数seed/温度/energyを記録。代理候補で提案分布が非対称なら詳細釣合いを要求するMCMCはHastings補正が必要、最適化ヒューリスティクスとして使う場合は平衡分布を主張しない。交叉はhost blockの組み換えで、ECC合法性は再生成、EFMPlus状態は親から流用せず連続再生。全seed/温度の予算合計と最大並列数を報告。holdoutを採用・温度調整・停止判定に使用しない。

## 4. Q1〜Q4 の実験
### Q1 / D06
D06a prefix、D06b単一スポット、D06c 4画面主比較、D06d 16点群を維持。既存2048セルの同条件再現→100/250/500µm角へ段階化。500µm角は253万セルであり最初の必須ベンチではない。145 exact基準に10/100/1000倍（1450/14500/145000）を候補予算とし、E0後に実行上限固定。理想binary・EFMPlus緩和・legal hostで同exact/同wall比較。探索改善/頭打ちは有限予算での実効性能、理論限界ではない。各段のtarget・dense gridを事前固定し、評価密度の変更は別比較、訓練点数だけ増やして目標を変えない。
### Q2 / D07
v0.3固定目標/比例目標をD07の統括IDに対応づけ、E1〜E5の100/250/500µm/1mm/5mm段階で測定。開口の形状、角度/NA、z、目標モード数、power normalizationを記録。曲線が単調と仮定しない。追加実験として同面積でアスペクト比/方位を変える（C02の接線占有率効果との分離）。
### Q3 / D08
09Fは限定パッチの派生記録byte射影の完全ランクであり、任意開口/光学自由度の完全ランクではない。v0.2 conditional rankとガードを適用。D08a 直接payloadのみ、D08b 直接＋間接変数（09G方式）、D08c 直接固定＋間接target、D08d prefix保護・EDC不変を含む大近傍。同一host/target/光学予算、同exact/同wall、同候補/編集byte数の補助対照。indirect source数、conditional rank、実現target比、host edit support、全recording/ECC波及、L_diff/L_sync、光学loss/効率/最小margin、候補採択率を保存。間接変数の追加で探索空間が増えること自体と光学改善を分離。局所線形光学応答の特異値などは有限編集の応答行列から評価可能だが、非線形なlegal hostのグローバル自由度とは呼ばない。09F/09Gと同条件から開始し、固定・比例目標にも拡張。改善しない場合はrank不足/波形状態変化/勾配誤順位/探索不足を切り分ける。
### Q4 / D09
固定hostの非ロバスト設計を対照とし、v0.2/Fのr/t/zジッタ、傾き、warp、登録誤差、tie first/second、必要時複素反射率をensemble化。複素反射率・基板パラメータは物理計測前の仮定。D09a nominalのみ、D09b 平均損失、D09c 平均＋tail risk (例CVaR)/worst-case、D09d tie-aware。分布・相関長・ensemble seed・重みを事前固定し、訓練摂動と独立holdout摂動を分離。first/secondはモデル感度で実ドライブ確率とはしない。各hostのnominal loss/効率と摂動下の平均・p95・最悪・各画面marginを比較しPareto曲線を保存。GPUで摂動をbatch化してもCPU exact採用目的は全指定ensembleで評価。計算費用はensemble size×forward/replayに応じて記録。E0の予算内で段階化。

## 5. 疎5mm・リング/全面への移行
E5'は16〜32点群でのdirect/streaming sparse ROI経路として具体化（E5と同一疎目標で比較し、256²密像の代替成功とはみなさない）。dense独立評価、漏洩、効率、CPU exact再生、メモリgateを満たす。E6'はリング/全面への外挿検証。5mmの結果だけから全面を保証しない。全周で局所軸回転、異なるECC占有率、境界state、格子位相、照射/光学モード結合が変化する。小リング/長尺弧を中間検証とし、外挿モデルの残差と適用域を示す。全面一括最適化は目標にしない。焼付用host生成が必要になった段階で別指示。領域分割は各tileの複素場を同一位相原点で合算して全体目的を計算し、共有ECC変数と連続符号器境界状態を交換。独立タイルの局所loss最小化を全体最適としない。全域順伝搬/随伴は逐次タイル処理で可能だが、全体目的に必要な寄与は省略できない。tile境界の収束とfull replayを確認。物理校正は別フェーズ。

## 6. 優先順と記録
A01〜A05/C01/既存09再現 → E0-01〜08 → D06a/C04 → O0/O1/O2・D06b/c → O3/O4/O5比較（有効性があれば）→ D08 → D07/E1〜E5' → D09（小規模で並行可能）→ E6'は必要時。F/Gはv0.2を維持。記録: hardware、pair/s、actual kernel、segment/bin状態、候補数（attempted/unique/feasible/scored/exact/accepted）、current/best trace、温度・交換、population lineage、ensemble定義/seed/nominal/holdout、E0判断、外挿残差。実行前の閾値と計算予算はmanifestで固定。v0.4は仕様のみ、実装・回帰・計測・焼付は未実施。WebGPU/WGSL実装時は既定のworkspace開発手順を参照。
