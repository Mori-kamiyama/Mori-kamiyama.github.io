---
draft: false
title: "PaperScrap"
description: "論文の検索・収集と引用関係の探索に取り組むmacOSアプリ。複数の論文検索サービスをSwiftUIの画面につなぎます。"
year: 2026
order: 16
categories: ["Program", "Design"]
cover: "../../assets/paperscrap-search-result.webp"
coverAlt: "PaperScrapの検索結果画面。論文が1件ずつカードで表示され、下にスキップ・保存などの操作が並ぶ"
imageFit: "contain"
gallery:
  - image: ../../assets/paperscrap-start.webp
    alt: PaperScrapの最初の画面。中央に検索欄があり、検索の方法と検索先の数を選べる
    caption: 最初の画面です。調べたい言葉や問いを入れ、検索の方法と、検索先のサービスを選びます。
  - image: ../../assets/paperscrap-search-result.webp
    alt: 検索結果の論文カード。題名、著者、要旨、一致度が表示され、下にスキップ・保存・原文・メモ・開くのボタンとキーの割り当てがある
    caption: 検索結果は一度に1件ずつカードで出ます。Kでスキップ、Jで保存と、キーボードだけで仕分けられるようにしました。
  - image: ../../assets/paperscrap-scrapbox.webp
    alt: Scrapboxの画面。Inboxフォルダに19件の論文が入っている
    caption: 保存した論文はScrapboxに集まります。この時点で、仕分けた19件がInboxに入っています。
  - image: ../../assets/paperscrap-knowledge-map.webp
    alt: Knowledge Mapの画面。19件の論文が色分けされた複数のまとまりとして配置され、右側にまとまりの一覧がある
    caption: 保存した19件を、内容の近さでまとめた画面です。まとまりの名前がどれも同じ「医療画像」になっていて、中身と合っていません。名前の付け方は直す必要があります。
technologies: ["Swift", "SwiftUI", "arXiv", "Semantic Scholar"]
links:
  - label: "ソースコード"
    url: "https://github.com/Mori-kamiyama/paperscrap"
---

## 論文を素早く仕分けたい

研究論文を探し、読む価値のあるものを保存し、関係をたどるためのmacOSアプリです。論文を読み始める前に「読むかどうか」を判断する場面を、速く気持ちよくしたいと考えました。

## 最初はダミーデータで操作を試す

最初に決めたのは、arXivの検索や保存機能より先に、ダミーの論文カードでキーボード操作を試作することです。中心の問いは、キーだけで論文を次々に仕分けられるかどうかでした。設計では、一度に表示する論文は一つだけにし、保存とスキップを左右の操作で切り替える想定にしています。

## 検索は並べ替えとして考える

検索を単純なキーワード一致ではなく、話題ごとの順位付けとして扱うことにしました。話題のプロファイルごとに保存とスキップの履歴を分けて学習させ、順位の内訳を決まった計算で示す方針です。AIを使った検索の計画は、任意の機能として検討しています。代わりに仕組みは複雑になり、AIを使う場合は費用や待ち時間、信頼性の管理が必要になります。

## 今の状態と残る課題

ソースには、arXiv、Semantic Scholar、CiNii、J-STAGEの検索処理に加え、引用グラフと知識マップの画面が含まれています。検索して1件ずつ仕分け、保存した論文を知識マップにまとめるところまでは動いています。一方で、知識マップのまとまりに付く名前は中身と合わないことがあり、調整が必要です。引用グラフと翻訳の動作は、まだ十分に確かめていません。
