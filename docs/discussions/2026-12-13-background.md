# 理想螺旋格子上のDVD-R CGH — 研究背景と既存成果

2026-12-13 JST / 計画段階 / 元repo固定参照: 2rwa/tmp-cgh @ bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474

## 初見の読者へ
CGH（Computer Generated Hologram）は、光の干渉・回折を利用して目的の光波面を生成する構造を計算で設計する技術である。DVD-Rの螺旋トラック上に形成されるマークとスペースを微細な光学変調構造として利用する。接線方向はデータに応じた記録マーク列、放射方向は隣接トラックの位置と相互干渉で決まる。ホストから任意のチャネルビットを指定することはできず、データフレーム、スクランブル、EDC、RS-PC、EFMPlus、Sync、NRZIという制約を通る。

本研究の問いは「理想的な位置が既知のDVD-R上で、市販ドライブ向けの合法ホストデータを用いて、どの程度の二次元光波面を制御できるか」である。まず物理位置不確定性を仮定により除外し、光学・符号制約・探索予算を分離する。位置既知は実媒体の精度を証明したという意味ではない。記録マークの複素反射係数、グルーブ、偏光、ドライブ変調差は残る。

## 経緯
- 周期Q（ここではスクランブル後に目標とする記録バイト/周期パターン）とEFMPlusの接線方向光学応答の探索。1 byte 256種から2 byte 65536種へ。
- MT2〜MT4、JULIETT、BLACK-01等で記録境界、異方性、反射・回折を検討。スキャナの干渉縞、飽和、幾何登録が問題。
- CGH-01〜07で位相のみ、二値、RLL、EFMPlus、ECC、2D直線トラック、螺旋へと制約を追加。
- CGH-08 CAL-01/02で実媒体校正を試行。CAL-02は焼付済みだが登録・反射率校正未成立。
- CGH-09で角度・深度4画面とECC派生バイト自由度を評価。
- RAD-01は放射方向格子、Fresnelゾーンプレート、非対称パターン、二次元格子を物理評価する設計。試料の焼付は会話上報告済みだが本計画では実測合格と扱わない。

## 既存の定量結果（条件付き・数値モデル）
| 実験 | 結果 | 今回への含意 |
|---|---|---|
| CGH-01B | 位相のみ2面、8192要素、200反復で3seedの既定収束ゲート合格 | 理想光学の比較基準 |
| CGH-02 | 1→2byteの平均正規化誤差 .342→.0816（特定プローブ条件） | 2byte複素gamutの広がり |
| CGH-02E | 未知文脈の固定Q誤差1.41、RMS/minimax .93、文脈既知oracle .072 | 固定LUTを万能視しない |
| CGH-02 boundary | 独立セル連結予測と連続符号語列の不一致41〜51% | 前後文脈を引き継ぐ |
| CGH-03〜05 | 位相損失 .021〜.024、二値 .110〜.119、RLL .145〜.155、制限EFMPlus .27〜.39 | 制約階段の比較を継続。異なる条件の損失を混同しない |
| CGH-07D | 8×256Tで曲率近似の場誤差≤.003、登録やtie差の影響あり | 絶対座標・状態管理が重要 |
| CGH-09A | 24/40/58mmで4画面損失 .0912539/.0904454/.0946571、負の相関マージン残存 | 合法波形の4画面分離は未達 |
| CGH-09B | 実波形開始の理想二値損失 .0396334/.0401583/.0402116、全12 dense margin 正 | 理想二値は有力な緩和比較子。大域下界ではない |
| CGH-09C/D/E | guided/expanded/random parityの大幅・一貫改善なし | 予算・提案分布を区別 |
| CGH-09F | 派生バイトのGF(2)ランク 216/216,144/144,200/200 bit、27/18/25 bytes、独立再構築70/70 | 局所パッチのPI/PO/EDCは間接制御可能 |
| CGH-09G | 09Cのrestricted .08914731/.08542007/.08905182→enumerated .08843719/.08249100/.08557200 | フレーム候補列挙が改善、ただし1seed、58mmのみ全4 dense margin正 |

09Bは16384 binary flip、09Aは145 exact評価。09Gは289 full replay、145 exact評価、18 gradientに加えて約6.2〜6.5万 surrogate frame encode。予算は壁時計時間で同等ではない。有限探索から不可能性や大域最適を主張しない。09Fの完全ランクは選択されたパッチ・派生記録バイト射影についてであり、光学自由度やチャネル波形独立性の証明ではない。

## 再利用する資産（固定コミットへの参照）
| 資産 | 用途 |
|---|---|
| [README](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/README.md), [guide](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/guide/README.md), [既存結果解説](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/guide/09-current-results.md) | 背景と用語（guideの一部は09以前） |
| [spiral.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/spiral.mjs), [MT4 geometry](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/rad01/mt4-geometry.mjs) | 局所アルキメデス螺旋と全面配置モデル |
| [efmplus-frame-core.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/efmplus-frame-core.mjs), [efmplus-project.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/efmplus-project.mjs) | 状態付き連続符号器・beam比較子 |
| [dvd-recording.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/dvd-recording.mjs), [spiral-payload.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/spiral-payload.mjs) | データ/ECC/アドレス/連続再生 |
| [spiral-rs.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/spiral-rs.mjs), [rs-roi.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/rs-roi.mjs), [spiral-opt.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/spiral-opt.mjs) | 有限セルRS、ROI、最適化参照 |
| [cgh09-rank.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/cgh09-rank.mjs), [cgh09-enumerate.mjs](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/src/cgh09-enumerate.mjs) | ECC逆算、候補列挙 |
| [cgh02-256q.csv](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/results/cgh02-256q.csv), [metadata](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/results/cgh02-256q.meta.json) | 256種、20.8KB、650nm、30/45deg、L=1500T、rm=+1/rs=-1、状態1、DSV0 |
| [cgh02-65536q.csv](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/results/cgh02-65536q.csv), [fixed-first](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/results/cgh02-fixed-first.json) | 65536種、5.41MB、固定第1バイト関連307KB。全件再計算は未実施 |
| [09F](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-13-cgh09-rank.md), [09G](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-13-cgh09-enumerate.md) | 最新ECC・探索結果 |
| [09A](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-12-cgh09.md), [09B](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-13-cgh09-binary.md) | 4画面比較子 |
| [07D](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-12-cgh07-dense.md), [CAL-01](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-12-cgh08-cal01.md), [CAL-02](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/docs/experiments/2026-12-12-cgh08-cal02.md), [RAD-01](https://github.com/2rwa/tmp-cgh/blob/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474/rad01/SPEC.md) | 感度・物理校正・放射方向試験 |

650nm基準LUTは532nmや別角度、実媒体複素反射率にはそのまま転用しない。CAL-02 600dpi採用境界0/18、2400dpiも幾何登録未確定。スキャナRGBは複素反射率ではない。元repoのarchiveには保存済み成果物・manifestがあるが全ZIPの監査は未実施。新repoに実装をコピーする際は出典コミットとライセンスを確認（MT4由来のGPL-3.0-only部分も確認）。

関連規格: DVD-R物理仕様 ECMA-359、DVDデータ/変調仕様 ECMA-267との適用範囲を実装前に条文照合する。
