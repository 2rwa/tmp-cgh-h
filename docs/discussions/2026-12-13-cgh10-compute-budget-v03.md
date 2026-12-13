# CGH-10 計算量解放・探索予算・E0ゲート改訂 v0.3
2026-12-13 JST / 計画のみ。v0.1/v0.2を継承し、矛盾箇所は本書を優先する。ユーザー提示の5点を検討して反映。元repo固定 bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474。現行tmp-cgh-hには今回レビュー対象のQ1/Q2・E0詳細の独立原稿が存在しなかったため、本書で定義を再構成した。レビューの全数値をそのまま実測値としては採用しない。

## 1. 研究目的 Q1/Q2 と実験番号
Q1: CGH-09における理想二値と合法波形の性能差が、有限探索予算・探索器の不十分さでどこまで説明できるか。計算量の解放はこの差の分析の手段。有限予算の収束や差の残存だけで符号制約による本質的限界を証明しない。極小領域での完全列挙/厳密下界が可能な場合だけ別途証明する。
Q2: 開口の拡張によって実効光学自由度/性能がどう変わるか。固定目標系列（同じ絶対目標座標、画面数、ROI、要求効率・解像条件）と比例目標系列（開口に対して目標自由度を段階的に増やす。固定単位面積当たりの要求モード数を候補とし、NA・距離・space-bandwidth productに合わせ物理的に可能な密度とスケールを事前定義）を区別。両系列のROIサンプル数と物理的な独立モード数は同じではない。観測点数だけ増やして自由度増大と呼ばない。Q2の具体的な比例規則は提案値で、実験前に固定する。
v0.2 D06は同一frame後半編集/prefix検証として既に割当済み。番号衝突を避け、D06a=既存prefix検証、D06b=Q1単一スポット（sanity）、D06c=Q1 CGH-09相当4画面、D06d=補助16点群。主判定はD06c、単一スポットの成功から4画面の結論を出さない。E0は計算実験の最優先ゲート、既存A/Cの最小参照・入力再現はE0の前提として実施可能。E1–E5はv0.1サイズ段階、E5'=メモリ制約下の5mm代替経路（分割/疎ROI等、E5と同一目標を検証して区別）。

## 2. ECC差分コストの訂正
既存dvd-recording.mjs: EDCをスクランブル前に生成、192×172 data、16 PO rows、208行のPI、PO rowは各sectorへ分散。非零host 1-byte XORの構造的上限（実測最大とは別）:
| 部分 | bytes上限 |
|---|---:|
| direct payload | 1 |
| EDC | 4 |
| data rows PI (最大2行) | 20 |
| PO (最大5列×16行) | 80 |
| PO rows PI | 160 |
| 合計 | 265 |
EDC位置は最終data rowの168..171列。直接byteが同じ行の場合や差分相殺/零byteにより小さくなる。265×16=4240Tは影響記録byteの名目符号語長合計であり、連続範囲・実際のNRZI差分数・符号器再計算量ではない。31B/496Tは全ECCの上限として撤回。265/31≈8.55は記録byte数上限の比であり再符号化時間や光学コストの倍率ではない。
5mm弧はsector長5.1584mmに近いが境界で複数sectorに跨り得る。照射内ECC差分数を一律「数十」に固定しない。開口交差、Sync、全frame再生、文脈依存を計測。
EDC不変ムーブ: 同一sector内でCRC/EDC差分を零にするGF(2) nullspaceを探索。直接変更列のPOとPO行PIは残り、EDC由来224Bが常に差分集合から消えるわけではない（PI-of-POは直接列由来でも変化、差分重複/相殺あり）。k個の直接byte、c列、r行のEDC不変ムーブ上限は k+10r+16c+160 (c>0、c≤172,r≤192; 160はPO行PIの構造上限)。複数byte補償が増やす列/行と縮減を実測し、通常1/2byte、同列/同行、EDC不変、prefix保護、state再一致の提案を比較する。EDC不変≠state不変。既存 recordingDelta と full buildRecording の差分照合を利用。

## 3. 波形再同期と候補評価のコスト分離
CGH-07Cの2432 illuminated Tは複数の採用編集に対する downstreamChanges の累積（同一セル重複あり）。単一編集最大波及長/連続極性反転長/再同期長ではない。出典: [CGH-07C](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-12-cgh07-opt.md), [spiral-opt.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/spiral-opt.mjs)。
各候補の N_record_changed（全block/開口交差）、記録差分supportの最初/最後frame、N_frames_replayed、L_diff（光学重み非零で実際に異なるチャネルセル数）、L_span（ストリーム位置の範囲）、L_sync（最後の入力差分frame後、完全状態が初めて一致するframe境界までのT数）、最初の差分frameからの総再生長、NRZI不一致frame/チャネルの割合と連続長を別記する。L_sync=0は最後の差分frame直後に一致した場合。全状態一致かつ以後入力/規則が同一なら停止可能。現在のframe stateは st,d,l,index（同じ絶対境界）、tailは内部/出力診断。実装変更に伴う隠れ状態も含める。極性のみ一致、DSV近似一致は停止条件ではない。観測範囲内未同期は右打切り、観測maxを安全上限と呼ばない。入力差分が後続ECCにあればそこも再生。
F=Hw, g=∇_w J(w)（実数waveに対しadjoint）、全開口勾配は現在採用waveごとに一度計算し再利用。Nセル×M ROI点の直接随伴コスト（または検証済み高速伝搬）と、候補1件の疎内積 O(L_diff) を分離。候補差分のECC/符号器生成コスト、データ転送、勾配再計算、候補の二次/非線形誤差は別に計上。
- 1次近似 ΔJ≈gᵀΔw は有限フリップに対しexactではない。再同期長だけで順位の良否は決まらない。大差分でも勾配が有効なこと、小差分でも曲率で逆転することがある。
- 複素場二乗誤差 J=||Hw−t||² なら ΔJ=gᵀΔw+||HΔw||²（重み付きなら同じ重み）。amplitude/intensity lossでは新場から目的関数再計算。疎direct field updateのペア数 L_diff×M は上位候補のexact/補助評価側に計上し、全候補内積側には加算しない。勾配作成費用を無視した1000倍のend-to-end高速化は主張しない。
- 近傍を短距離state一致/長距離/未一致/EDC不変/ペア編集に層別。surrogateとexact ΔJの順位相関、top-k recall、改善候補棄却率、符号一致率、実際の時間をE0で測る。短距離近傍優先は仮説。長距離候補も一定割合採用候補に残す。
- GPUは候補生成/勾配/近似スコア・提案順位のみ。採用はCPU倍精度参照または独立照合済みCPU exact評価で、ホストpayloadから完全EDC/ECCと状態付き連続EFMPlusを再生し、全対象光学目的関数を再評価、厳密改善のみ採用。exactとは指定数値モデル/サンプルに対する評価であり実光学の厳密解ではない。CPUで高速差分を使用する場合も独立full replayに照合し、最終hostは独立full replay。未同期/境界外/近似失敗は窓を拡張するか全再生、GPU近似値だけで採用しない。採用後勾配を更新。バッチ内の複数候補同時採用は禁止（再評価する場合のみ可）。

## 4. ASMメモリと代替経路
5mm角、complex64 8B/point、ceil(L/dx)、各軸2倍以上を次の2冪に丸めた例（GB=10^9 B）:
| λ | dx=λ/2 | n | 未padding1枚 | padded n | padded1枚 |
|---|---:|---:|---:|---:|---:|
| 650nm | .325µm | 15385 | 1.894GB | 32768 | 8.590GB |
| 532nm | .266µm | 18797 | 2.827GB | 65536 | 34.360GB |
0.33µm近似なら15152²で1.837GB。650nmの2倍padding例で3/4枚は25.77/34.36GB、532nmでは103.08/137.44GB。実際のFFT scratch/allocator/transfer peakは測定。2倍paddingは初期候補であり常に必要十分ではない。伝搬距離、帯域、開口、ROI、halo/折返し、wraparound、aliasingによりpad/タイル収束を測る。mixed-radix FFTなら次の2冪は必須ではない。
- 異方性包絡格子 .74µm×.325µmは局所r/tベースバンド（必要に応じキャリアを分離）だけの候補。5mm角ではceil(5000/.74)×15385=6757×15385、未padding約.832GB、2倍・次2冪なら16384×32768=4.295GB/枚。格子複製、有限トラック幅、斜めキャリア、高NA、局所軸回転、ギャップを捨てない。global Cartesianの一軸を単純にpに置換しない。exact小パッチとの比較を要求。
- NUFFT: 螺旋非一様座標から遠方場ROI/指定空間周波数へのtype1/type3などを選択。256×256 ROIでも計算/内部griddingメモリはゼロではない。有限セルform factor、方向依存、近接場RS/ASMの代替にできる条件を明記。一般近接場へそのまま適用しない。
- タイル法: haloとコヒーレント合算、各タイルの局所基準位相、必要な出力ROIの重複を検証。独立タイルを貼り合わせない。疎ROIの直接積分/WRP/近似を比較。メモリ不足時はE5'へ、精度gateを落として成功扱いしない。
- 5mmパッチの螺旋complex64単一配列2.027GBとASM直交格子の配列を混同しない。全面bitpack/streamingもFFT全域一括を意味しない。

## 5. E0 最優先実測ゲート
実装前に利用可能ハードウェアを棚卸し。M4/M1 Mac mini (Metal/WebGPU, unified memory) を候補とするが機種ごとの搭載RAM・OS・GPU・ドライバ・最大buffer/binding size・実効割当上限・同時利用状況は未確認。CUDAは実機が利用可能な場合だけ選択肢。公称TFLOPSを実効速度とみなさない。WebGPU/WGSL開発前に chatgpt-workspace/docs/WebGPU-dev.md を取得。回帰実行前に docs/build-test-fix.md を取得。
| ID | 必須測定 | gate |
|---|---|---|
| E0-01 | CPU/GPU実機型番、物理RAM/VRAM、usable budget、API制限、温度、電力条件、driver/backend | 実在機と実測上限を確定、OOM安全予算を事前設定 |
| E0-02 | 09A/B/F/G再現、CPU参照wave/hash/損失、幾何/随伴照合 | 既存固定条件の再現、独立exact replay一致 |
| E0-03 | CPU EDC/ECC full/差分、1/2byte編集とEDC不変、sampled rank、frame encodeとreplay速度 | 差分=full build、状態一致、RLL/Sync監査 |
| E0-04 | 1/2byte編集の再同期分布（同/異frame, 同/異sector, ECC境界、r24/40/58mm、初期state/DSV/tie、seed≥3） | median/p95/max観測値、未同期率、観測距離、極性不一致率、支持範囲、full replay照合を取得 |
| E0-05 | CPU/GPU direct forward/adjoint pairs/s、疎内積、転送・コンパイル別時間、FFT forward/inverse、pad/halo、NUFFT（利用可能時） | CPU参照複素場L2≤1%、near-zero絶対基準は事前固定、adjoint内積と勾配照合 |
| E0-06 | 同一候補集合で全exact、gradient、短再同期優先、混合提案の精度/速度 | top-k recall/符号一致率/順位相関を取得、CPU採用判定の一致、性能閾値は事前登録 |
| E0-07 | メモリpeak（alloc/scratch/host転送含む）と実測スループットからE1〜E5/E5'予算を推定 | 安全な実測メモリ範囲で選択、未計測外挿に明示ラベル |

E0-04は位置/編集種別ごと最低1000試行を暫定目標、実行予算で別途事前固定。同一hostの複数編集を独立媒体標本と扱わない。少なくとも変更block以降を観測し、延長窓を用意。未同期を除外したpercentileは条件付きであり全分布のpercentileと混同しない（右打切りの分布・観測期間も報告）。GPU窓は性能用の仮設定（p95等＋余裕）、正しさの固定上限ではない。窓内の完全state一致と後続入力一致がなければ延長/全再生。実測が完了するまで具体的な窓長・VRAM要求・処理時間を断定しない。
E0合格は「数値一致・測定値と安全な経路を確立」であり、GPUの目標速度達成や5mm実行可能を意味しない。CPUのみでも比較可、測定不足はinconclusive。各測定のrepeat/warmup/device/clock/seed/budget/precisionをmanifestへ。

## 6. Q1/Q2 の比較設計
Q1 D06b/c/dは v0.2 A ideal binary、B EFMPlus/DSV/Sync（ECC緩和）、C合法host 3系列を同一幾何・目標・伝搬・正規化で実行。CGH-09A/G開始hostと理想二値対応波形を再現。CGH-09の4画面を主対象に、半径24/40/58mm、seed≥3、train/holdout/dense独立。budget ladder（既存145 exact評価→10倍→100倍等、E0後確定）、同exact評価数・同wall-time・計算資源別の曲線、同初期host、提案数/再生frames/adjoint回数を報告。自由度・候補サイズの違いも記録。単一スポットはsanity、16点群は追加の難易度。全画面相関、最小相関、margin、ROI power/漏洩、損失、収束、seed分散。探索改善の証拠と符号制約の証拠を区別。停止理由（改善停滞/予算/メモリ/数値不一致）を記録。
Q2: 固定目標と比例目標の両方で、N_cells, N_record/host rank, optical mode数、達成効率、像誤差、時間、peak memory、単位面積当たり性能を報告。比例目標で要求自由度を増やしても空間帯域の上限を超えないよう事前評価し、超える場合は別の不可能性対照。サイズ段階ごとの比較条件と目標のハッシュを固定。E5'はE5と同じ目標/精度を用い、資源上限と計算方式の違いを記録。

## 7. 次の実施順序
Aの最小幾何・C01/09再現 → E0-01〜07（CPU正本、GPU候補性能、再同期分布、メモリ）→ D06a/counterexample・C04 conditional rank → D06b/c Q1 → Q2/E1以降 → F/G。A/Cの解析は並行可能だが巨大パッチやGPU採用の判断はE0後。既存v0.2の基板/DSV/軸方向/ガード制約を保持。新規実験・回帰・GPU実装・焼付はこのコミットでは行わない。

## 出典
- [dvd-recording.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/dvd-recording.mjs)
- [cgh09-parity.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/cgh09-parity.mjs)
- [efmplus-frame.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/efmplus-frame.mjs)
- [CGH-09B](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-13-cgh09-binary.md), [CGH-09G](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-13-cgh09-enumerate.md)
