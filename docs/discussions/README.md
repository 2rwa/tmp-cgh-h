# 議論・研究計画

本ディレクトリは tmp-cgh-h の設計議論、検証計画、合否基準を保存する。実験結果とは区別する。2026-12-13 JST: 主計画v1.0に移行。ST-00/ST-01A連続面参照の初期数値実験を実施。実機書込は未実施。

- **主計画:** [DVD-R Stereo CGH v1.0](2026-12-13-stereo-cgh-v1.md)
- **ST-01C 現行実装仕様:** [Native Metal / ISO正本・二次元近傍探索 v0.4](2026-12-13-st01c-native-metal-iso-v04.md)（2026-12-13、Muse/Geminiレビュー統合）
- **初期結果:** [ST-00 / ST-01A](../../results/st01a/README.md)

以下は背景・問題発生時の技術参照（必須実験ではない）。

- [研究の背景と既存成果](2026-12-13-background.md)
- [CGH-10 理想螺旋格子CGH検証計画](2026-12-13-cgh10-test-plan.md)（v0.1本文＋v0.2〜v0.4.1優先適用）
- [着手前レビュー・改訂仕様 v0.2](2026-12-13-cgh10-review-v02.md)（ECC接線占有率、prefix保護、軸方向感度、基板、DSV）
- [計算量解放・E0ゲート改訂 v0.3](2026-12-13-cgh10-compute-budget-v03.md)（Q1/Q2、ECC波及、随伴、再同期、メモリ）
- [GPU探索アーキテクチャ・Q1〜Q4 v0.4](2026-12-13-cgh10-search-architecture-v04.md)（セグメント合成、探索手法、D07〜D09、E5'/E6'）
- [実装前補足仕様 v0.4.1](2026-12-13-cgh10-implementation-notes-v041.md)（候補schema、DSV分岐、SA/PT batch、ensemble分離・採用精度）
- [仮定と光学座標](assumptions.md)
- [データ・再現性・合否管理](2026-12-13-data-and-gates.md)

元の研究リポジトリ: [2rwa/tmp-cgh](https://github.com/2rwa/tmp-cgh/tree/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474)。既存実装・基準結果を変更しない。CGH-10 は仮の実験番号。議論によって変更する場合は理由と日付を残し、実行済み実験の判定基準を事後変更しない。
