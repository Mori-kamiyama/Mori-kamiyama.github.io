---
draft: true
title: 縦書きの本を読む順番ごと爆速でテキスト化する日本語OCR「Orono Tiny」を公開します！
ogTitle: "Orono Tinyを公開します！\n縦書きの紙面を読む順番ごと手元CPUで"
description: スキャンした縦書きの本をOCRにかけたら隣の段が割り込んで文章がぐちゃぐちゃになった経験、ありませんか？手元のMac CPUでもブラウザでも動く合計約47MB・MITの日本語OCR「Orono Tiny」を公開します！設計・高速化・全27モデル＆Stockmark-OCR比較・弱点・今後のLarge計画まで全部書きます！
date: 2026-12-11
featured: false
---

![Orono — Japanese OCR model](/blog-images/orono-tiny-release/orono-logo-horizontal.svg)

## 初めに

こんにちは、森川結太です。

皆さんは、スキャンした縦書きの本や自治体の広報紙をOCRにかけて、一段落だけコピーしようとしたことはあるでしょうか？

一文字ずつ見ればそこそこ合っているのに、貼り付けてみると**隣の段の文章がど真ん中に割り込んでぐちゃぐちゃになる。**

* **「文字は合ってるのに、文章として1ミリも読めない」**
* **「かといって巨大VLMのAPIに1,000ページ投げたら普通に財布が死ぬ」**
* **「手元のMacでサクッとローカル実行したいだけなのに、GPUサーバー前提ばかり」**

……いや、これじゃあ実用は厳しいって。ガチで自分で作ったほうが早いって。

というわけで、日本語の縦書き・横書き混在の紙面から**「本文・行の4点座標・読む順番」**をまとめて取り出す軽量OCR、**Orono Tiny** を作って公開しました！推論ライブラリ・CLI・ブラウザ実装（[GitHub: Mori-kamiyama/orono-ocr](https://github.com/Mori-kamiyama/orono-ocr)）もモデル重み（[Hugging Face: Mori-kamiyama/orono-tiny](https://huggingface.co/Mori-kamiyama/orono-tiny)）も、ぜんぶ **MIT License** です！

この記事では、**Orono Tinyの特長・3段アーキテクチャ・CPU/GPUを殴って速くした工夫・全27モデル＆Stockmark-OCR比較（得意な活字から苦手な手書き・表まで正直に全部）・ブラウザデモ・学習データの透明性・今後の `Orono Large` 計画**まで、作った本人目線で一気に紹介していきます！

---

## Orono Tinyの特長

まず「これを使うと何がうれしいの？」をざっくりまとめます。

* **本文・4点回転座標・読み順を全部JSONで返す**：テキストやMarkdownはもちろん、検索可能PDFの生成や「怪しい行だけ元画像を見返す」検品UIまでそのまま組めます。
* **合計約47MBで手元のMac CPUだけで完結**：部分INT8量子化したONNXモデル群により、GPUなしで **Mac M2 CPUで 1.83 頁/秒** が出ます。
* **学習済み読み順 `orono-order` と重みゼロ `NDL XY-cut` を切り替え可能**：複雑な段組や見出し混在に強い `orono-order`（25.7 MB）と、さらに超軽量な幾何規則 `NDL XY-cut`（0 MB）を用途で選べます。
* **大量バッチ用のGPU超高速モード（`turbo/`）も同梱**：PyTorch / CUDA の `turbo/` を使うと、L40S（batch 16）で **17.9 頁/秒（`orono-order`・1,000頁あたり約$0.030）／ 30.6 頁/秒（`NDL XY-cut`・約$0.018）** まで伸びます。
* **Python・Node CLI・ブラウザ内WASM（サーバー送信なし）**：画像をサーバーへ一切送らず、手元のブラウザだけでそのまま動かせる `@orono-ocr/web` とライブデモも用意しています。
* **縦書き・横書き混在にそのまま対応**：横行を無理やり90度回して縦へ押し込むのではなく、正立したまま専用モデルで処理します。

---

## 1. アーキテクチャ：あえて巨大VLMにせず「3段」に割った理由

最近なら「1ページまるごと巨大VLMに突っ込んで全文生成すればよくない？」と思われがちです。僕も最初はそれで試しました。

でも実際にやってみると、1ページに何百〜何千文字もある日本語の書籍を自己回帰で生成するのは**とにかく遅いし、たまに同じフレーズを無限ループして暴走するし、どの文字が紙面のどこにあるかも取れない**んですよね。

そこで Orono Tiny では、役割を **「行検出（`orono-det`）→ 文字認識（`orono-rec`）→ 読み順（`orono-order`）」** の3つの小さな専用モジュールにスパッと分けました。

![Orono Tiny の3段階分離パイプライン構成図。検出器 orono-det（9.1MB）→ 認識器 orono-rec 縦/横（各5.9MB）→ 読み順 orono-order（25.7MB）/ NDL XY-cut（0MB）。検出器のレイアウト特徴マップを読み順段へ再利用する。](/blog-images/orono-tiny-release/fig-03-pipeline-architecture.svg)

### ① 行検出（`orono-det` / 約 2.3M・9.1 MB）

縦横混在やちょっと傾いたスキャン紙面から、各行の4点回転枠と向き（縦／横）を取り出します。
軽量バックボーンの **RepViT-M0.6** + **FPN64** に、細い縦書き行どうしがくっつかないよう「行の核」から段階的に広げる **3カーネル PSE（Progressive Scale Expansion）** を組み合わせています。

さらに広報紙や雑誌の写真模様を文字と誤検出しないよう、専用の**画像領域ヘッド**を併設しました。手修正 198 頁の評価では PDF で F1@0.50 **91.95%**（F1@0.75 **87.98%**）、NDL 実スキャンで F1@0.50 **88.28%**、±10° の傾きでも F1@0.75 **82.7〜85.9%** を保っています。

### ② 文字認識（`orono-rec` / 約 2.06M・縦横各 5.9 MB）

検出した各行を短辺 64px・1 チャンネル（白地 0／インク 1）で切り出して読む軽量 SVTR 系 CTC 認識器です。

入力の stem を Depthwise Separable Conv＋BatchNorm＋ReLU に削ぎ落として CPU 計算量をゴリゴリ削りつつ、文字識別ヘッドには **64 次元の字形辞書（8,707 文字＋CTC blank）** を持たせています。各時刻の特徴を字形空間に射影して辞書と内積を取り、中間層の予測を後段へ戻す **self-conditioning** で読み取りを安定させました。実データ 18,312 行（311,961 文字）の評価で単体 CER **1.165%**（縦書き PDF では **0.660%**）まで落ちています。

### ③ 読み順（`orono-order` / 約 7.2M・25.7 MB ＆ `NDL XY-cut`）

検出して読んだ行を「人が読む順番」に並べる段です。

* **`orono-order`**：座標（幾何）だけだと見出しと本文のつながりや段の切り替えを誤る場面があるため、検出器 `orono-det` がすでに計算した**レイアウト特徴マップを再利用**し、4点回転幾何＋テキスト境界特徴をまとめて統合しています。最後は閉路の出ない **max-regret 復号** で一意な読み順を取り出します。動的サイズ対応の ONNX にしているので、Python・Node.js・ブラウザ WASM のすべてで同じ読み順が再現します。
* **`NDL XY-cut`**：国立国会図書館が公開している [NDLOCR-Lite のブロック XY-cut（CC BY 4.0）](https://github.com/ndl-lab/ndlocr-lite/blob/d001dad2013ceabb5736ff8d637474e443eb73c2/src/reading_order/xy_cut/block_xy_cut.py) も切り替え可能にしました。重みゼロの幾何規則なのでメモリも推論時間もほぼタダです。

---

## 2. 推論高速化の工夫：CPUもGPUもちゃんとプロファイルして殴る

「精度がいいです」だけだと、結局手元で遅すぎて使われません。なので今回は、**Mac M2 CPU で 1.5 頁/秒超え・GPU で大量バッチ処理**を目標に、ランタイム周りを地道に詰めました。

1. **効くところだけ部分 INT8 量子化**
   認識器の `orono-rec` は Conv・Linear だけ INT8 に落としつつ、**字形辞書との内積や Attention・正規化は FP32 のまま残す**ことで精度劣化を抑えました（FP32 対 INT8 の行 CER 差はわずか 0.153%）。検出器の `orono-det` も全部量子化すると枠座標が崩れるので、影響の小さい層に絞った `light` 部分 INT8＋Conv/BN 融合を入れています。
2. **マスク付き長さバケット認識＋C 実装の PSE 後処理**
   1 ページの中には 2 文字の見出しも 40 文字の本文も混ざります。固定幅へ潰す代わりに、有効マスクを伝播させながら長さが近い行同士を束ね、PSE 領域拡張を C 拡張で一括処理しています。
3. **CPU スレッド配分とスピン待ち停止（これで一気に化けた！）**
   ここが一番おもしろかった発見です。認識器を軽くしただけでは、実は検出（2 スレッド）が詰まって全体が速くなりませんでした。
   そこで **ONNX Runtime のスピン待ち停止（`nospin`）＋`OMP_WAIT_POLICY=PASSIVE`＋先読み**を入れたうえで、スレッド配分を `検出2・認識4・読み順2` から **`検出3・認識3・読み順2`（`pipe:3-3-2`）** へ組み替えたところ、基準構成の **1.25 頁/秒 → 1.83 頁/秒（1.47 倍）** まで一気に伸びました！

![Mac M2 CPU における段別処理時間（行検出 529ms・行認識 481ms・読み順 185ms）と、pipe 3-3-2 並列化による 1.25 → 1.50 → 1.83 頁/秒のスループット推移。](/blog-images/orono-tiny-release/fig-04-stage-latency.svg)

さらに PyTorch / CUDA の超高速モード（`turbo/`）を NVIDIA L40S（batch 16）で回すと、**`NDL XY-cut` で 30.6 頁/秒（暖機後 32.1 頁/秒）、`orono-order` 付きでも 17.9 頁/秒（暖機後 18.5 頁/秒）** まで出ます！

---

## 3. ベンチマーク：全27モデル＆Stockmark-OCR比較まで正直に全部出します

### ① 活字・縦横混在ページ（VJRODa 61 頁・全 27 モデル）

同じ日本語縦横混在 61 ページ（58 資料・62,775 文字、NFKC 正規化・空白除去、空応答や打切りも除外せず同一採点）で、これまで試してきた商用 VLM API 14 モデル・日本語ローカル OCR・海外オープン OCR をぜんぶ並べた結果がこちらです。破線が**パレート最適線**です。

![VJRODa 61頁における全27モデルの処理速度（頁/秒・対数軸）と全文 micro CER（対数軸）の比較。パレート最適線上に GPT-6.1 Terra と Orono Tiny が並ぶ。](/blog-images/orono-tiny-release/fig-01-speed-vs-accuracy.svg)

![VJRODa 61頁における全27モデルの 1,000 頁あたり推論コスト（USD・対数軸）と全文 micro CER（対数軸）の比較。Orono Tiny は L40S 換算でも $0.018〜$0.030/1,000頁でパレート最適線を形成する。](/blog-images/orono-tiny-release/fig-02-cost-vs-accuracy.svg)

主要モデルの抜粋テーブルが以下です。

| モデル | 実行環境 | VJRODa 61頁 micro CER ↓ | 速度（頁/秒） ↑ | コスト / 1,000頁 |
|---|---|---:|---:|---:|
| **Orono Tiny（`orono-order`）** | **L40S GPU（batch 16）** | **2.63%** | **17.9**（暖機後 18.5） | **$0.030**（L40S 換算） |
| **Orono Tiny（`orono-order`）** | **Mac M2 CPU のみ** | **2.91%** | **1.83** | **$0（ローカル）** |
| **Orono Tiny（`NDL XY-cut`）** | **L40S GPU（batch 16）** | **3.96%** | **30.6**（暖機後 32.1） | **$0.018**（L40S 換算） |
| GPT-6.1 Terra | 商用 API（逐次） | 1.51% | 0.079 | $6.52 |
| Gemini 3.8 Flash | 商用 API（逐次） | 2.98% | 0.054 | $3.37 |
| Qwen3.8 Omni Flash | 商用 API（逐次） | 4.55% | 0.047 | $0.95 |
| YomiToku 0.15.0 lite | A40 GPU（batch 1） | 6.00% | 1.01 | $0.19 |
| NDLOCR-Lite | A40 GPU（batch 1） | 6.19% | 0.99 | $0.19 |
| Gemini 3.5 Flash-Lite | 商用 API（逐次） | 6.86% | 0.23 | $2.04 |
| Hayai OCR v2.5 | A40 GPU（crop b64） | 8.68% | 0.81 | $0.20 |
| Claude Sonnet 5.5 | 商用 API（逐次） | 10.59% | 0.11 | $15.50 |
| Qwen3.8 Flash | 商用 API（逐次） | 11.50% | 0.063 | $0.64 |
| GPT-6 Luna | 商用 API（逐次） | 11.85% | 0.058 | $1.24 |
| GLM-5.3 Flash | 商用 API（逐次） | 15.89% | 0.048 | $0.87 |
| HunyuanOCR-1.5 | A40 GPU（batch 1） | 22.82% | 0.058 | $2.83 |
| OvisOCR3 | L40S GPU（batch 1） | 25.01% | 0.76 | $0.71 |
| Xiaomi-OCR-0 | A40 GPU（batch 1） | 29.72% | 0.41 | $0.40 |
| GLM-OCR 0.9B | A40 GPU（batch 1） | 66.88% | 0.062 | $2.66 |
| PP-OCRv6 | A40 GPU（batch 8） | 84.13% | 1.60 | $0.10 |
| Nemotron OCR V2 | A40 GPU（batch 1） | 91.63% | 8.90 | $0.018 |

*（※ここは正直に書いておきますが、VJRODa 61 頁は開発中の比較にも参照してきた評価セットです。API は concurrency=1 の実課金、ローカル OCR はクラウド GPU 稼働換算（A40 $0.59/h・L40S $1.95/h）です。手元 CPU で動かす場合は API/GPU 課金ゼロです。）*

**全 27 モデルを並べたときに、速度でもコストでも `Orono Tiny` と `GPT-6.1 Terra` がきれいにパレート最適線を張っている**のが、`Orono Tiny` 一番のロマンだと思っています。クラウド GPU 換算でも **1,000 頁あたり 3 セント（約 4.5 円）**、しかも手元の Mac CPU 単体でも A40 GPU 上の既存日本語 OCR より速くて正確。最高に気持ちいいです。

### ② Stockmark-OCR（0.8B）等との 3 ベンチマーク比較（苦手な表・数式・手書きも正直に）

2026 年 12 月 10 日に公開された [Stockmark-OCR（0.8B）の技術記事](https://stockmark-tech.hatenablog.com/entry/2026/12/10/090042) では、**VJRODa（縦書き活字）・OmniDocBench-JASyn（表・数式・レイアウト総合）・JaWildText（手書き）**の 3 ベンチマークが報告されています。

Stockmark-OCR は速度・コストの公表値がなく、VJRODa も公式 89 頁採点（手元の Orono 復元計測は 78 頁）と母数が異なるため、上の速度・コスト散布図には混ぜず、**3 ベンチマーク横並びの別図と表**で得意・不得意の境界をはっきり見比べます。

![Stockmark-OCR（0.8B）等との3ベンチマーク比較。A: VJRODa 縦書き活字 CER（参考比較）、B: OmniDocBench-JASyn 518頁 Overall、C: JaWildText 手書き 1,065枚。](/blog-images/orono-tiny-release/fig-05-benchmarks-vs-stockmark.svg)

| モデル | パラメータ | VJRODa 公式採点 CER ↓ | JASyn 518頁 Overall ↑ | JASyn 本文 ED ↓ | JASyn 表 TEDS ↑ | JASyn 数式 CDM ↑ | JaWildText 手書き ↑ |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Orono Tiny**（旧候補計測*） | **11.6M（47 MB）** | **3.03%**（復元78頁） | 33.59 | 0.1258 | 0.00 | 13.36 | 0.5661 |
| **Stockmark-OCR**（記事公表値） | 0.8B | 6.28%（89頁） | **93.58** | **0.0579** | **93.89** | **92.63** | 0.8849 |
| YomiToku 0.16.2（記事公表値） | pipeline | 7.15%（89頁） | 50.57 | 0.0985 | 61.54 | 0.00 | 0.9069 |
| gemini-3.5-flash（記事公表値） | 商用 API | 5.66%（89頁） | 94.84 | 0.0663 | 95.74 | 95.40 | 0.9183 |
| gpt-6-luna（記事公表値） | 商用 API | 7.94%（89頁） | 89.50 | 0.1230 | 92.02 | 88.77 | 0.7370 |
| Xiaomi-OCR-0（記事公表値） | 0.8B | 16.31%（89頁） | 85.30 | 0.2130 | 88.70 | 88.48 | 0.8510 |

*（\*注：Orono Tiny の表・手書き・VJRODa 公式採点は直前の旧候補計測。VJRODa はソース URL 失効頁の差で復元 78 頁 vs 記事 89 頁のため参考比較。）*

これを見ると役割分担が一目瞭然です：

* **Orono Tiny（11.6M / 47 MB）**：縦書き・横書き混在の**活字文書**を、手元の CPU・ブラウザ・超低コスト GPU で爆速に捌くスペシャリスト。
* **Stockmark-OCR（0.8B・約 70 倍サイズ）**：表の HTML 化・数式の LaTeX 化・手書き・9 クラス構造化まで 1 モデルで解く GPU 向け構造化 VLM。

Orono Tiny は「行本文・4点座標・読み順」に役割を絞っているため、**表・数式復元は未対応、手書き・縁取り文字・図形・英語混在も現状はっきり弱い**です。また細かいところでは「行末の小さな句点 `。` がわずかに枠から外れて落ちる」「語彙 8,707 文字にない稀少漢字・異体字は出ない」「官報のような極端な多段組で読み順がジャンプする」といった弱点も残っています。

---

## 4. デモ & 使い方

### ブラウザ内でそのまま試す（サーバー送信ゼロ）

今回の公開にあわせて、画像をサーバーへ一切送らず**お使いのブラウザの中（ONNX Runtime Web / WASM）だけで `Orono Tiny` を動かせるデモ**を用意しました。回転 4 点枠・読み順番号・テキスト / Markdown / JSON をその場で確認できます。

👉 **[Hugging Face Space で今すぐ試す（Mori-kamiyama/orono-tiny-demo）](https://huggingface.co/spaces/Mori-kamiyama/orono-tiny-demo)**（ログイン不要・ブラウザ内 WASM 完結・サンプル紙面付き）

### 手元の CLI で 3 行で叩く

Python 版・Node.js 版どちらも初回実行時に Hugging Face（`Mori-kamiyama/orono-tiny`）からモデルを自動取得＆SHA-256 検証します。

```sh
# Node.js CLI（画像対応・CUDA / batch-size 対応）
npx @orono-ocr/cli@rc page.png --order koruri --format markdown -o page.md

# Python CLI（画像・PDF・検索可能PDF 対応）
git clone https://github.com/Mori-kamiyama/orono-ocr.git
pip install './orono-ocr/packages/orono-ocr[pdf]'
orono-ocr book.pdf --order koruri --format markdown -o book.md

# 大量バッチ向け GPU 超高速モード（L40S で 17.9〜30.6 頁/秒）
hf download Mori-kamiyama/orono-tiny --include "pytorch/fp32/*" --local-dir ./orono-tiny
python turbo/orono_turbo.py --weights-dir ./orono-tiny/pytorch/fp32 --batch-size 16 pages/*.jpg -o out/
```

出力 JSON には、本文に加えて 4 点回転座標（`quad`）・縦横の向き（`orientation`）・読み順（`order`）が全部入ります。

```json
{
  "id": "0:line:0002",
  "quad": [[785.2, 149.0], [815.3, 149.0], [815.3, 574.2], [785.2, 574.2]],
  "orientation": "vertical",
  "text": "古い本を開くと窓から風が入る",
  "page": 0,
  "order": 0
}
```

---

## 5. 学習データの透明性について

AI モデルを公開するとき、個人的に一番ちゃんとやりたいのが**「何のデータで学習して、何を除外したか」を誤魔化さずに書くこと**です。

実は開発の途中、読み順モデルの学習に研究用途限定・ライセンス制限のあるデータ（OmniDocBench / ReadingBank / CompHRDoc / ROOR）が混ざっていることが監査で判明しました。そのまま「はい公開！」とするわけにはいかないので、**公開版の `orono-order` はそれらの重みをすべて破棄し、クリーンな合成データ・直方市広報・人手修正データだけからゼロベースで新規再学習し直しました。**

* 学習に使った元 PDF・ページ画像・切り出し画像・本文・教師ラベル・フォントは、リポジトリにもモデル配布物にも**一切含みません**。
* そのうえで、初期重み（THU-MIG `RepViT-M0.6` / Apache-2.0）、幾何規則（国立国会図書館 `NDLOCR-Lite` ブロック XY-cut / CC BY 4.0）、公開学習データ（直方市「市報のおがた」、CODH・国語研「近代雑誌OCR学習用データセット v1」、国立国会図書館「PDM OCR Dataset Part 1」、NVIDIA「OCR-Synthetic-Multilingual-v1」、LLM-jp「JSSODa」「Synth-JDoc」「LLM-jp PDF Collection v1（日本国著作権法第30条の4に基づく情報解析）」、FinePDFs / Common Crawl、ETL Character Database、青空文庫、Google Fonts SIL OFL 1.1 等）はすべて配布物の `NOTICE` と `DATASETS.md` にクレジットと来歴を明記しています。

---

## 6. これから：`Orono Large` に向けて

`Orono Tiny` は「まず手元 CPU で実用になる活字 OCR を出し切る」ための第一弾です。次は、上で正直に書いた弱点を全部潰しにいく **`Orono Large`** を作ります！

1. **検出器の 4 大弱点（手書き・縁取り文字・図形混在・英語混在）の克服**：実画像と合成手書き・装飾レイアウトを増やして、表紙・ポスター・メモまで拾える検出器へ
2. **上位認識器（21M パラメータ系）の投入**：すでに実データ 311,961 文字の行評価で単体 CER **0.635%**（Tiny の `orono-rec` は 1.165%）を出している上位系をさらに強化
3. **読み順＋文書構造化（見出し・本文・表・図の 3 層構造化）**：クリーンな手修正アノテーションと大規模合成データを組み合わせて、Markdown や構造化 JSON まで一気通貫で出せるようにする

---

## 謝辞

Orono Tiny の開発は、日本語文書処理やコンピュータビジョンのオープンなデータ・実装なしには絶対に成り立ちませんでした。

* 読み順のブロック XY-cut 実装を公開している国立国会図書館ラボ（[NDLOCR-Lite](https://github.com/ndl-lab/ndlocr-lite)、CC BY 4.0）および日本語 OCR データセット群の整備に携わる皆さま
* 青空文庫、Mozilla Common Voice 日本語、CODH・国立国語研究所、NVIDIA、LLM-jp / 国立情報学研究所、福岡県直方市、産総研（ETL）、FinePDFs / Common Crawl、Google Fonts をはじめとするオープンデータ・書体の提供者の皆さま
* RepViT、OpenOCR、SegHist、OpenCV、ONNX Runtime をはじめとするオープンソース実装の作者の皆さま

本当にありがとうございました！使ってみて「この段組みで壊れたぞ！」「こんな資料も読んでほしい！」みたいな事例があれば、ぜひ [GitHub の Issue](https://github.com/Mori-kamiyama/orono-ocr/issues) や X で投げてもらえるとめちゃくちゃ嬉しいです！
