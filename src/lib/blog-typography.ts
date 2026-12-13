import { markerInk, type MarkerColour } from './marker-ink';
import Typesetter from 'palt-typesetting';
import { addSeparatorsToSegment } from 'palt-typesetting/dist/insert-separators.js';
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';

export const defaults = {
  bodyTracking: 0.06,
  headingTracking: 0.06,
  thinSpace: 0.15,
  bodyBreak: true,
  headingBreak: true,
  insertThinSpaces: true,
  noSpaceBetweenNoBreaks: true,
};

export function renderBlogTypography(html: string, settings = defaults, articleKey = '', includeInk = true, colour: MarkerColour = 'lavender') {
  const options = {
    wrapLatin: false,
    thinSpaceWidth: settings.thinSpace + 'em',
    insertThinSpaces: settings.insertThinSpaces,
    noSpaceBetweenNoBreaks: settings.noSpaceBetweenNoBreaks,
  };
  const body = new Typesetter({ ...options, useWordBreak: settings.bodyBreak });
  const heading = new Typesetter({ ...options, useWordBreak: settings.headingBreak });
  const fragment = parseFragment(html);
  let seed = 2166136261;
  for (const ch of articleKey) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const nextStroke = () => seed = (seed + 0x9e3779b9) >>> 0;
  typeset(fragment, body, heading, options, includeInk ? nextStroke : undefined, colour);
  return serialize(fragment);
}

const protectedTags = new Set(['pre', 'code', 'kbd', 'samp', 'script', 'style', 'textarea', 'ruby', 'template']);
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Read across inline markup, stopping at block boundaries, images and explicit breaks.
const inlineTags = new Set(['a', 'strong', 'em', 'b', 'i', 'span', 'del', 'mark', 'small', 'sup', 'sub']);

function edgeChar(node: DefaultTreeAdapterTypes.ChildNode, start: boolean): string {
  if ('value' in node) return node.value.match(start ? /^./su : /.$/su)?.[0] ?? '';
  if (!('tagName' in node) || !inlineTags.has(node.tagName)) return '';
  const child = start ? node.childNodes[0] : node.childNodes.at(-1);
  return child ? edgeChar(child, start) : '';
}

function typeset(parent: DefaultTreeAdapterTypes.ParentNode, setter: Typesetter, heading: Typesetter, options: { insertThinSpaces: boolean; thinSpaceWidth: string }, nextStroke: (() => number) | undefined, colour: MarkerColour) {
  // Compute boundaries before recursive typesetting introduces its own spans.
  const gaps = parent.childNodes.map((node, index, nodes) => {
    if (!index || !options.insertThinSpaces) return [];
    const left = edgeChar(nodes[index - 1], false);
    const right = edgeChar(node, true);
    if (!left || !right) return [];
    const separator = addSeparatorsToSegment(left, right, options).slice(left.length);
    return parseFragment(separator).childNodes;
  });
  parent.childNodes = parent.childNodes.flatMap((node, index) => {
    if ('tagName' in node && node.namespaceURI === 'http://www.w3.org/1999/xhtml' && !protectedTags.has(node.tagName)) {
      if (node.attrs.some(attr => attr.name === 'class' && attr.value.split(/\s+/).includes('katex'))) return [...gaps[index], node];
      if (node.tagName === 'strong' && nextStroke) {
        const seed = nextStroke();
        node.attrs.push({ name: 'data-stroke', value: String(seed) });
        const style = node.attrs.find(attr => attr.name === 'style');
        const ink = '--ink-stroke:' + markerInk(seed, 0, undefined, colour);
        if (style) style.value += ';' + ink;
        else node.attrs.push({ name: 'style', value: ink });
      }
      const isHeading = /^h[1-6]$/.test(node.tagName);
      const label = node.childNodes.length === 1 ? node.childNodes[0] : undefined;
      if (isHeading && label && 'value' in label && japanese.test(label.value) && !node.attrs.some(attr => attr.name === 'aria-label')) {
        // Keep the original accessible name across decorative word breaks.
        node.attrs.push({ name: 'aria-label', value: label.value });
      }
      typeset(node, isHeading ? heading : setter, heading, options, nextStroke, colour);
    }
    if (node.nodeName !== '#text' || !('value' in node) || !japanese.test(node.value)) return [...gaps[index], node];
    // Keep literal HTML delimiters as text when passing prose to the HTML-based typesetter.
    return [...gaps[index], ...node.value.split(/([<&])/).flatMap(part => {
      if (!japanese.test(part)) return [{ ...node, value: part }];
      return parseFragment(setter.render(part)).childNodes;
    })];
  });
}
