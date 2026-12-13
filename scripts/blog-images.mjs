import { decodeString } from 'micromark-util-decode-string';

export function readFigure(raw) {
  const match = raw.match(/^<figure class="blog-images" data-align="(left|center|right)" style="width:(\d{1,3})%">((?:<img src="[^"]+" alt="[^"]*"(?: title="[^"]*")?>)+)<\/figure>$/);
  if (!match) return;
  const images = Array.from(match[3].matchAll(/<img src="([^"]+)" alt="([^"]*)"(?: title="([^"]*)")?>/g),
    ([, src, alt, title]) => ({ src: decodeString(src), alt: decodeString(alt), title: decodeString(title || '') }));
  return { align: match[1], width: Math.min(100, Number(match[2])), images };
}
