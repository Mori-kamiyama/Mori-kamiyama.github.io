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

export function renderBlogTypography(html: string, settings = defaults) {
  const options = {
    wrapLatin: false,
    thinSpaceWidth: settings.thinSpace + 'em',
    insertThinSpaces: settings.insertThinSpaces,
    noSpaceBetweenNoBreaks: settings.noSpaceBetweenNoBreaks,
  };
  const body = new Typesetter({ ...options, useWordBreak: settings.bodyBreak });
  const heading = new Typesetter({ ...options, useWordBreak: settings.headingBreak });
  const fragment = parseFragment(html);
  typeset(fragment, body, heading, options);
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

function typeset(parent: DefaultTreeAdapterTypes.ParentNode, setter: Typesetter, heading: Typesetter, options: { insertThinSpaces: boolean; thinSpaceWidth: string }) {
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
      const isHeading = /^h[1-6]$/.test(node.tagName);
      const label = node.childNodes.length === 1 ? node.childNodes[0] : undefined;
      if (isHeading && label && 'value' in label && japanese.test(label.value) && !node.attrs.some(attr => attr.name === 'aria-label')) {
        // Keep the original accessible name across decorative word breaks.
        node.attrs.push({ name: 'aria-label', value: label.value });
      }
      typeset(node, isHeading ? heading : setter, heading, options);
    }
    if (node.nodeName !== '#text' || !('value' in node) || !japanese.test(node.value)) return [...gaps[index], node];
    // Keep literal HTML delimiters as text when passing prose to the HTML-based typesetter.
    return [...gaps[index], ...node.value.split(/([<&])/).flatMap(part => {
      if (!japanese.test(part)) return [{ ...node, value: part }];
      return parseFragment(setter.render(part)).childNodes;
    })];
  });
}
