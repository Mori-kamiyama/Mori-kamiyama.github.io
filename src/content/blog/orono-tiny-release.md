---
title: 爆速でテキスト化する日本語OCR「Orono Tiny」を公開します！
description: 手元のMac CPUでもブラウザでも動く合計約47MB・MITの日本語OCR「Orono
  Tiny」を公開します！設計・高速化・全27モデル＆Stockmark-OCR比較・弱点・今後のLarge計画まで全部書きます！
date: 2026-12-11
ogTitle: |-
  Orono Tinyを公開します！
  縦書きの紙面を読む順番ごと手元CPUで
emphasisStyle: lavender
featured: false
draft: true
---
![Orono — Japanese OCR model](/blog-images/orono-tiny-release/orono-logo-horizontal.svg)

## 初めに

こんにちは、神山まるごと高専という学校に在学中の森川結太です。

私は今「ホンノキ」という蔵書の正確な位置検索サービスを構築しています。ホンノキでは大量の本の背表紙をOCRしているのですが、現状使用しているGemini 3.1 flash liteでは**コスト・処理速度**ともに限界がきました。

代替手段として挙げられるモデルを考えると

1. 多言語モデルOCR\
   最近だと[OCRia-nano](https://www.llamaindex.ai/blog/introducing-ocria-nano-1)など\
   本の背表紙特有の縦書きが苦手。
2. 日本語特化モデル\
   [NDLOCR lite](https://github.com/ndl-lab/ndlocr-lite)や[Yomitoku](https://kotaro-kinoshita.github.io/yomitoku/)など\
   高速なモデルではないことや、商用にハードルがある。
3. VLM系\
   [GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)や[sarashina2.2-ocr](https://huggingface.co/sbintuitions/sarashina2.2-ocr)など\
   非常に高性能。しかし速度が遅いことやセルフホストにもお金がかかる。

このような現状で、自分が欲している

* より早く・安く処理できる
* 商用も可能なライセンス

が**実現可能なモデルがあまりない**ことから

日本語の縦書き・横書き混在の紙面から**本文・行の4点座標・読む順番**をまとめて取り出す軽量OCR、**Orono Tiny** を作成しました

<br />

Orono Tinyは推論ライブラリ（[GitHub: Mori-kamiyama/orono-ocr](https://github.com/Mori-kamiyama/orono-ocr)）もモデル重み（[Hugging Face: Mori-kamiyama/orono-tiny](https://huggingface.co/Mori-kamiyama/orono-tiny)）もMIT Licenseで公開しています。

<br />

本記事では、**Orono Tinyの特徴・工夫・他モデルとの比較・今後の Orono Large 計画**までを紹介させていただこうと思います。

***

## Orono Tinyの特徴

まずより詳しくざっくり特徴を説明すると

* 本文・4点回転座標・読み順を全部JSONで返す：\
  テキストやMarkdownはもちろん、検索可能PDFの生成が可能です。
* モデルサイズは合計約47MBで手元のMac CPUだけで完結：\
  部分INT8量子化したONNXモデル群により、GPUなしで **Mac M2 CPUで 1.83 頁/秒** が出ます。
* 日本語の活字の精度はNo1:\
  **活字文書に対する性能が高く**、難読漢字や旧字体なども見分けて認識することが可能です。
* 学習済み読み順 `orono-order` と重みゼロ `NDL XY-cut` を切り替え可能：\
  複雑な段組や見出し混在に強い `orono-order`（25.7 MB）と、さらに超軽量な幾何規則 `NDL XY-cut`を選んで変更可能。
* 大量バッチ用のGPU超高速モード（`turbo/`）も同梱：\
  PyTorch / CUDA 向けのターボモードを使うと、L40Sで **17.9 頁/秒**、XY-cutを使用すれば **30.6 頁/秒** にまで到達します。
* Python・Node CLI・ブラウザ内WASM（サーバー送信なし）：\
  画像をサーバーへ一切送らず、手元のブラウザだけでそのまま動かせる ライブラリ（`@orono-ocr/web` ）とライブデモも用意しています。
* 縦書き・横書き混在にそのまま対応：\
  横行を無理やり90度回して縦へ押し込むのではなくそのままモデルで処理します。

***

## 1. アーキテクチャ

Orono Tiny では、アーキテクチャを **「行検出→ 文字認識→ 読み順」** の3層に分けています。

![Orono Tiny の3段階分離パイプライン構成図。検出器 orono-det（9.1MB）→ 認識器 orono-rec 縦/横（各5.9MB）→ 読み順 orono-order（25.7MB）/ NDL XY-cut（0MB）。検出器のレイアウト特徴マップを読み順段へ再利用する。](/blog-images/orono-tiny-release/fig-03-pipeline-architecture.svg)

### ① 行検出（`orono-det` / 約 2.3M・9.1 MB）

縦横混在やちょっと傾いたスキャン紙面から、各行の4点回転枠と向き（縦／横）を取り出します。

軽量バックボーンの RepViT-M0.6 + FPN64 にRGBの画像を入力、細い縦書き行どうしがくっつかないよう段階的に広げる **3カーネル PSE** を組み合わせています。

学習では、PDFなどから文字領域を取得し教師データとして活用しました。 NDLの公開しているデータセットは古い日本語の文章なので非常にアノテーションが汚いことがありました。それを手動で修正し、自動で品質の悪いcropを除外するCNNを学習させました

学習スケジュールはPP OCR v5の論文を参考に確証度が低いものや高いものを省き、30epoch学習させました。

さらに性能を向上させるために、**より大きな検出モデルの蒸留**も行い、小型ながら検出品質の高いモデルを構築することができました。

### ② 文字認識（`orono-rec` / 約 2.06M・縦横各 5.9 MB）

検出した各行を短辺 64px・1 チャンネル（白地 0／インク 1）で切り出して読む軽量 SVTR 系 CTC 認識器です。

入力の stem を Depthwise Separable Conv＋BatchNorm＋ReLU に削ぎ落として CPU 計算量をゴリゴリ削りつつ、文字識別ヘッドには **64 次元の字形辞書（8,707 文字＋CTC blank）** を持たせています。\
各時刻の特徴を字形空間に射影して辞書と内積を取り、中間層の予測を後段へ戻す **self-conditioning** で読み取りを安定させました。 字形の辞書を用いることで出力層の次元数を削減し小型化を図っています。\
また、辞書を用いることで学習していない文字や、書体でも予測が安定化することも確認しています。\
実データ 18,312 行（311,961 文字）の評価で単体 CER \*\*1.165%\*\*まで到達しました。

よりサイズの大きい21.66Mパラメーターの認識モデルも作成したのですが、教師モデルとして蒸留することに失敗してしまいました。

### ③ 読み順（`orono-order` / 約 7.2M・25.7 MB ＆ `NDL XY-cut`）

検出して読んだ行を人が読む順番に並べるモジュールです。\
これは性能と速度の兼ね合いから、ある程度の規則性がある場合は`XY-cut`をポスターや新聞などのより難しい文章では`orono-order`を使うように学習させました。今後より小型で速い背表紙専用の`orono-order-spine`も公開する予定です。

#### orono-order

座標（幾何）だけだと見出しと本文のつながりや段の切り替えを誤る場面があるため、検出器がすでに計算した**レイアウト特徴マップを再利用**し、4点回転幾何＋テキスト境界特徴をまとめて統合しています。

最後は閉路の出ない **max-regret 復号** で一意な読み順を取り出します。\
学習では、storkmark-ocrの報告を参考に合成データを作成したり、よりリッチな文章で複数の読み順が考えられる場合は [Zhang et al., 2024 らの研究](https://arxiv.org/abs/2409.19672)を参考に有向グラフとしてデータセットを構築し学習の安定化を行っています。 Zhangらの手法を用いた、読み順を関係グラフとして予測する高性能なorderモデルの公開も予定しています。

#### NDL XY-cut

国立国会図書館が公開している [NDLOCR-Lite のブロック XY-cut（CC BY 4.0）](https://github.com/ndl-lab/ndlocr-lite/blob/d001dad2013ceabb5736ff8d637474e443eb73c2/src/reading_order/xy_cut/block_xy_cut.py) も切り替え可能にしました。\
規則的なデータに対しては非常に早く計算できるため向いています。

***

## 2. 推論高速化の工夫

より高速に動かすためにランタイムの最適化も行っています。

1. 量子化\
   認識機は、Conv・LinearだけをINT8に落とし、それ以外の部分はFP32で残しています。\
   検出器は量子化に対する耐性がないため、影響の小さい層に絞って`light` 部分 INT8＋Conv/BN 融合を入れています。
2. バケット認識\
   近い長さのものをあらかじめ設定した固定幅に潰す代わりに、有効マスクを伝播させながら長さが近い行同士を束ね一度に処理させています。またその処理もC言語で書いたPSE後処理を用いて高速化を図っています。
3. CPUスレットの配分と先読み\
   認識機を早くするだけでは、検出が詰まってしまうため、ONNX Runtimeのスピン待ちを停止し、先読みを入れ、スレットの配分を`検出2・認識4・読み順2` から `検出3・認識3・読み順2`に変更しました。

![Mac M2 CPU における段別処理時間（行検出 529ms・行認識 481ms・読み順 185ms）と、pipe 3-3-2 並列化による 1.25 → 1.50 → 1.83 頁/秒のスループット推移。](/blog-images/orono-tiny-release/fig-04-stage-latency.svg)

<br />

ONNX Runtimeの限界もあるため、さらに PyTorch / CUDA の超高速モード（`turbo/`）を NVIDIA L40S（batch 16）で回すと、`NDL XY-cut` で 30.6 頁/秒（暖機後 32.1 頁/秒）、`orono-order` 付きでも 17.9 頁/秒（暖機後 18.5 頁/秒） で動きます。

***

## 3. ベンチマーク

### ① 活字・縦横混在ページ（VJRODa 61 頁）

同じ日本語縦横混在 61 ページ（取得失敗していて少ないです）で、\
これまで試してきた商用 VLM API 14 モデル・日本語ローカル OCR・海外オープン OCR をぜんぶ並べた結果がこちらです。破線が**パレート最適線**です。

![VJRODa 61頁における全27モデルの処理速度（頁/秒・対数軸）と全文 micro CER（対数軸）の比較。パレート最適線上に GPT-6.1 Terra と Orono Tiny が並ぶ。](/blog-images/orono-tiny-release/fig-01-speed-vs-accuracy.svg)

<br />

![VJRODa 61頁における全27モデルの 1,000 頁あたり推論コスト（USD・対数軸）と全文 micro CER（対数軸）の比較。Orono Tiny は L40S 換算でも $0.018〜$0.030/1,000頁でパレート最適線を形成する。](/blog-images/orono-tiny-release/fig-02-cost-vs-accuracy.svg)

主要モデルの抜粋テーブルが以下です。

| モデル                                    | 実行環境          | VJRODa 61頁 micro CER ↓ |          速度（頁/秒） ↑ | コスト / 1,000頁 |
| -------------------------------------- | ------------- | ---------------------: | -----------------: | -----------: |
| Orono Tiny turbo（orono-order / b16）    | L40S GPU      |                  2.63% |     17.9（暖機後 18.5） |       $0.030 |
| Orono Tiny turbo（orono-order / b1）     | L40S GPU      |                  2.62% |               12.5 |       $0.043 |
| Orono Tiny（orono-order）                | Mac M2 CPU のみ |                  2.91% |               1.83 | **$0**（ローカル） |
| Orono Tiny turbo（NDL XY-cut / b16）     | L40S GPU      |                  3.96% | **30.6**（暖機後 32.1） |       $0.018 |
| Orono Tiny ONNX CUDA（NDL XY-cut / b16） | L40S GPU      |                  4.14% |               2.82 |        $0.19 |
| GPT-6.1 Terra                          | 商用 API（逐次）    |              **1.51%** |              0.079 |        $6.52 |
| Gemini 3.8 Flash                       | 商用 API（逐次）    |                  2.98% |              0.054 |        $3.37 |
| Qwen3.8 Omni Flash                     | 商用 API（逐次）    |                  4.55% |              0.047 |        $0.95 |
| YomiToku 0.15.0 lite                   | L40S GPU      |                  6.00% |               2.25 |        $0.24 |
| YomiToku 0.15.0 standard               | L40S GPU      |                  6.18% |               1.88 |        $0.29 |
| NDLOCR-Lite                            | L40S GPU      |                  6.19% |               1.75 |        $0.31 |
| Gemini 3.5 Flash-Lite                  | 商用 API（逐次）    |                  6.86% |               0.23 |        $2.04 |
| Hayai OCR v2.5                         | L40S GPU      |                  8.70% |               1.92 |        $0.28 |
| Claude Sonnet 5.5                      | 商用 API（逐次）    |                 10.59% |               0.11 |       $15.50 |
| Qwen3.8 Flash                          | 商用 API（逐次）    |                 11.50% |              0.063 |        $0.64 |
| GPT-6 Luna                             | 商用 API（逐次）    |                 11.85% |              0.058 |        $1.24 |
| GLM-5.3 Flash                          | 商用 API（逐次）    |                 15.89% |              0.048 |        $0.87 |
| OvisOCR3                               | L40S GPU      |                 25.01% |               0.76 |        $0.71 |
| Xiaomi-OCR-0                           | L40S GPU      |                 31.44% |               0.54 |        $1.00 |
| HunyuanOCR-1.5                         | L40S GPU      |                 36.26% |              0.043 |       $12.60 |
| GLM-OCR 0.9B                           | L40S GPU      |                 67.48% |              0.055 |        $9.82 |
| PP-OCRv6                               | L40S GPU      |                 84.14% |               1.61 |        $0.34 |
| Nemotron OCR V2                        | L40S GPU      |                 91.61% |               6.80 |       $0.080 |

*（※ここは正直に書いておきますが、VJRODa は開発中の比較にも参照してきた評価セットです。*\
なので、ある程度OronoはVJRODaにオーバーフィッティングしている可能性があります。 ）

(*※今書きながら、確認したら取得エラーで**取得できていなかったページが39ページあった**ので参考程度に見てください。お金がないので再実行はできないです、より正しいスコアを見たいかたは ②の方のベンチマークを見てください。ごめんなさい*)

（*※API は concurrency=1 の実課金、ローカル OCR はすべて同一の NVIDIA L40S（$1.95/h）実測からの換算です。）*

<br />

**全 27 モデルを並べたときに、速度でもコストでも `Orono Tiny` と `GPT-6.1 Terra` がきれいにパレート最適線を張っている**のがわかります。

クラウド GPU 換算でも **1,000 頁あたり 3 セント（約 4.5 円）**、batch 1 でも 12.5 頁/秒（約 4.3 セント）で、手元の Mac CPU 単体でも L40S 上の NDLOCR-Lite（1.75 頁/秒）を上回る速度になりました。

### ② 他の日本語特化OCRモデルとの比較

2026 年 12 月 10 日に公開された [Stockmark-OCR（0.8B）の技術記事](https://stockmark-tech.hatenablog.com/entry/2026/12/10/090042) では、VJRODa（縦書き活字）・OmniDocBench-JASyn（表・数式・レイアウト総合）・JaWildText（手書き）の 3 ベンチマークを参考に、Orono Tinyでもどのくらいの性能になるのかほかのベンチマークの比較も掲示します。

![3つの日本語OCRベンチマークにおける各モデルの比較。A: VJRODa 縦書き活字 CER（参考比較）、B: OmniDocBench-JASyn 518頁 Overall、C: JaWildText 手書き 1,065枚。](/blog-images/orono-tiny-release/fig-05-benchmarks-vs-stockmark.svg)

<br />

| モデル                     |        パラメータ | VJRODa 公式採点 CER ↓ | JASyn 518頁 Overall ↑ | JASyn 本文 ED ↓ | JASyn 表 TEDS ↑ | JASyn 数式 CDM ↑ | JaWildText 手書き ↑ |
| ----------------------- | -----------: | ----------------: | -------------------: | ------------: | -------------: | -------------: | ---------------: |
| Orono Tiny（0.1.0-rc.2）   | 11.6M（47 MB） |  **5.26%**（復元92頁） |                33.58 |        0.1262 |           0.00 |          13.36 |           0.5646 |
| Stockmark-OCR（記事公表値）    |         0.8B |        6.28%（89頁） |                93.58 |    **0.0579** |          93.89 |          92.63 |           0.8849 |
| YomiToku 0.16.2（記事公表値）  |     pipeline |        7.15%（89頁） |                50.57 |        0.0985 |          61.54 |           0.00 |           0.9069 |
| gemini-3.5-flash（記事公表値） |       商用 API |        5.66%（89頁） |            **94.84** |        0.0663 |      **95.74** |      **95.40** |       **0.9183** |
| gpt-6-luna（記事公表値）       |       商用 API |        7.94%（89頁） |                89.50 |        0.1230 |          92.02 |          88.77 |           0.7370 |
| Xiaomi-OCR-0（記事公表値）     |         0.8B |       16.31%（89頁） |                85.30 |        0.2130 |          88.70 |          88.48 |           0.8510 |

*（※VJRODa は著作権の都合で画像本体ではなく元 PDF の URL と国立国会図書館 WARP のアーカイブ URL のみが配布され、各自で復元して評価する形式です。①の比較時は取得漏れで 61 頁でしたが、②では WARP の閲覧ページ（iframe）を展開しつつ間隔を空けて丁寧に取得し直したことで、Stockmark 記事の 89 頁より多い **92 / 100 頁** まで復元して公式評価器で計測しています。残る 8 頁は WARP 側が恒常的に 403 Forbidden を返すため取得不可でした。）*

Orono Tiny は「行本文・4点座標・読み順」に役割を絞っているため、**表・数式復元は未対応、手書き・縁取り文字・図形・英語混在も現状はっきり弱い**です。また細かいところでは「行末の小さな句点 `。` がわずかに枠から外れて落ちる」「語彙 8,707 文字にない稀少漢字・異体字は出ない」「官報のような極端な多段組で読み順がジャンプする」といった弱点も残っています。

手書きのデータは収集が難しく、有料のデータセットが多いことや、日本語の構造化データが足りないため、ここらの課題解決の方法に関しては現在実験中です。

***

## 4. デモ & 使い方

### ブラウザ内でそのまま試す（サーバー送信ゼロ）

今回の公開にあわせて、画像をサーバーへ一切送らずお使いのブラウザの中（ONNX Runtime Web / WASM）だけで `Orono Tiny` を動かせるデモを用意しました。回転 4 点枠・読み順番号・テキスト / Markdown / JSON をその場で確認できます。

👉 **[Hugging Face Space で今すぐ試す（Mori-kamiyama/orono-tiny-demo）](https://huggingface.co/spaces/Mori-kamiyama/orono-tiny-demo)**

### 手元の CLI で 3 行で叩く

CLIでたたけるものも用意しました。

Python 版・Node.js 版どちらも初回実行時に Hugging Face（`Mori-kamiyama/orono-tiny`）からモデルを自動取得します。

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

***

## 5. 学習データの透明性について

公開版の `orono-order` はなるべく透明性のあるデータセットを活用することを心がけました。

学習に使った元 PDF・ページ画像・切り出し画像・本文・教師ラベル・フォントは、リポジトリにもモデル配布物にも**一切含みません**。

そのうえで、初期重み（THU-MIG `RepViT-M0.6` / Apache-2.0）、幾何規則（国立国会図書館 `NDLOCR-Lite` ブロック XY-cut / CC BY 4.0）、公開学習データとして、直方市「市報のおがた」、CODH・国語研「近代雑誌OCR学習用データセット v1」、国立国会図書館「PDM OCR Dataset Part 1」、NVIDIA「OCR-Synthetic-Multilingual-v1」、LLM-jp「JSSODa」「Synth-JDoc」「LLM-jp PDF Collection v1（日本国著作権法第30条の4に基づく情報解析）」、FinePDFs / Common Crawl、ETL Character Database、青空文庫、Google Fonts SIL OFL 1.1 等はすべて配布物の `NOTICE` と `DATASETS.md` にクレジットと来歴を明記しています。

気をつけたのですが、もしも問題があった場合はすぐに対応させていただきますので連絡お願いします。

***

## 6. これから：`Orono Large` に向けて

`Orono Tiny` は「まず手元 CPU で実用になる活字 OCR を出し切る」ための第一弾です。\
今後は、上で正直に書いた弱点を全部潰しにいく **`Orono Large`** を作ります！

1. 検出器の 4 大弱点（手書き・縁取り文字・図形混在・英語混在）の克服\
   実画像と合成手書き・装飾レイアウトを増やして、表紙・ポスター・メモまで拾える検出器へ
2. 上位認識器（21M パラメータ系）の投入\
   すでに実データ 311,961 文字の行評価で単体 CER 0.635%（Tiny の `orono-rec` は 1.165%）を出している上位系をさらに強化
3. 読み順＋文書構造化（見出し・本文・表・図の 3 層構造化）\
   クリーンな手修正アノテーションと大規模合成データを組み合わせて、Markdown や構造化 JSON まで一気通貫で出せるようにする

あとは、**お金が足りなすぎ**てできていないものがいっぱいあるので、**誰かお金をください**。

***

## 謝辞

Orono Tiny の開発は、日本語文書処理やコンピュータビジョンのオープンなデータ・実装なしには絶対に成り立ちませんでした。

* 読み順のブロック XY-cut 実装を公開している国立国会図書館ラボ（[NDLOCR-Lite](https://github.com/ndl-lab/ndlocr-lite)、CC BY 4.0）および日本語 OCR データセット群の整備に携わる皆さま
* 青空文庫、Mozilla Common Voice 日本語、CODH・国立国語研究所、NVIDIA、LLM-jp / 国立情報学研究所、福岡県直方市、産総研（ETL）、FinePDFs / Common Crawl、Google Fonts をはじめとするオープンデータ・書体の提供者の皆さま
* RepViT、OpenOCR、SegHist、OpenCV、ONNX Runtime をはじめとするオープンソース実装の作者の皆さま

本当にありがとうございました！使ってみて「この段組みで壊れたぞ！」「こんな資料も読んでほしい！」みたいな事例があれば、ぜひ [GitHub の Issue](https://github.com/Mori-kamiyama/orono-ocr/issues) や X で投げてもらえるとめちゃくちゃ嬉しいです！
