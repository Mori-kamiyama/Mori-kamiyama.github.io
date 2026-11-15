---
draft: false
title: "My Portfolio"
description: "自分の技術力・デザイン力・マネジメント力をありのままに伝えるポートフォリオ。白黒と作品グリッドを軸に設計しました。"
year: 2026
order: 23
categories: ["Program","Design"]
cover: "../../assets/portrait.jpeg"
coverAlt: "森川結太のポートレート"
imageFit: "cover"
technologies: ["Figma","Studio","Astro","TypeScript"]
gallery:
  - image: "../../assets/portfolio-img202601141523501.png"
    alt: "デザインの参考資料を集めたムードボード"
    caption: "表現やレイアウトを検討するためのムードボード。"
links:
  - label: "ソースコード"
    url: "https://github.com/Mori-kamiyama/Mori-kamiyama.github.io"
---

## コンセプト

高専に入学してからの取り組みをまとめたポートフォリオです。採用やインターン先に渡すことを重視し、実績と信念が伝わるレイアウトを考えました。

![ポートフォリオのコンセプトシート](../../assets/portfolio-img2.png)

*採用・インターン先に渡すことを想定したコンセプト設計。*

見る人の目的を、ペルソナモデルで整理しました。

![ポートフォリオのペルソナモデル](../../assets/portfolio-img1.png)

*見る人の目的を整理したペルソナモデル。*

## デザインの変遷

最初に、どの情報をどこに置くかをワイヤーフレームで試しました。

![初期デザインのHomeとAbout me](../../assets/portfolio-img202601141554271.png)

*情報の並べ方を試したワイヤーフレーム。*

そこから形にした最初の案は、新聞をイメージした白黒ベースのデザインです。異なる情報やテーマが隣り合うことで多才さを表現しようとしました。しかし、統一感が薄れ、読みづらくなる課題がありました。

![初期デザインのSkillsとWorks](../../assets/portfolio-img202601141554351.png)

*新聞をイメージした初期のレイアウト。*

そこで、グリッドをベースとした商品棚のようなデザインに変えました。作品を同じ形式で並べながら、一つひとつの内容が伝わる形にしました。

## コードでつくるポートフォリオ

FigmaとStudioで制作したデザインをもとに、このサイトはAstroで構築しています。作品と記事はMarkdownで管理し、パソコンとスマートフォンのそれぞれで読みやすいレイアウトに調整しました。
