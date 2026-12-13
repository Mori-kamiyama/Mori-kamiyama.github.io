import { readFigure } from './blog-images.mjs';
import { visit } from 'unist-util-visit';

export default function remarkMedia() {
  return tree => {
    // Expose layout images to Astro's image pipeline, including relative src/assets URLs.
    visit(tree, 'html', (node, index, parent) => {
      const figure = readFigure(node.value);
      if (!figure) return;
      parent.children[index] = {
        type: 'paragraph',
        data: { hName: 'figure', hProperties: { className: ['blog-images'], 'data-align': figure.align, style: 'width:' + figure.width + '%' } },
        children: figure.images.map(({ src, alt, title }) => ({ type: 'image', url: src, alt, title })),
      };
    });
    visit(tree, 'code', (node, index, parent) => {
      if (node.lang?.toLowerCase() !== 'mermaid') return;
      // Preserve newlines and avoid syntax highlighting in diagram source.
      parent.children[index] = {
        type: 'paragraph',
        data: { hName: 'pre', hProperties: { className: ['blog-mermaid'] } },
        children: [{ type: 'text', value: node.value }],
      };
    });
    visit(tree, 'image', node => {
      const match = node.alt?.match(/^(?:(.*)\|)?(0\.\d+|1\.0+)$/s);
      if (!match || Number(match[2]) <= 0) return;
      node.alt = match[1] ?? '';
      node.data = { hProperties: { style: 'width:' + Number(match[2]) * 100 + '%' } };
    });
  };
}
