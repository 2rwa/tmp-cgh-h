# 議論・研究計画

本ディレクトリは tmp-cgh-h の設計議論、検証計画、合否基準を保存する。実験結果とは区別する。2026-12-13 JST 時点では計画のみで、新規実験の実行・実機書込は行っていない。

- [研究の背景と既存成果](2026-12-13-background.md)
- [CGH-10 理想螺旋格子CGH検証計画](2026-12-13-cgh10-test-plan.md)（v0.1本文＋v0.2〜v0.4.1優先適用）
- [着手前レビュー・改訂仕様 v0.2](2026-12-13-cgh10-review-v02.md)（ECC接線占有率、prefix保護、軸方向感度、基板、DSV）
- [計算量解放・E0ゲート改訂 v0.3](2026-12-13-cgh10-compute-budget-v03.md)（Q1/Q2、ECC波及、随伴、再同期、メモリ）
- [GPU探索アーキテクチャ・Q1〜Q4 v0.4](2026-12-13-cgh10-search-architecture-v04.md)（セグメント合成、探索手法、D07〜D09、E5'/E6'）
- [実装前補足仕様 v0.4.1](2026-12-13-cgh10-implementation-notes-v041.md)（候補schema、DSV分岐、SA/PT batch、ensemble分離・採用精度）
- [仮定と光学座標](assumptions.md)
- [データ・再現性・合否管理](2026-12-13-data-and-gates.md)
- [CGH-10 GPU前提の計算・探索計画 v0.3案](2026-12-13-cgh10-gpu-plan.md)（探索予算・開口スケーリング・候補差分評価）

元の研究リポジトリ: [2rwa/tmp-cgh](https://github.com/2rwa/tmp-cgh/tree/bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474)。既存実装・基準結果を変更しない。CGH-10 は仮の実験番号。議論によって変更する場合は理由と日付を残し、実行済み実験の判定基準を事後変更しない。
