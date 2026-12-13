import katex from 'katex';
import { visit } from 'unist-util-visit';

// Match Crepe's inline math delimiters, including its guard for dollar prices.
export default function remarkKatex() {
  return (tree, file) => {
    const source = String(file);
    visit(tree, ['inlineMath', 'math'], (node, index, parent) => {
      const displayMode = node.type === 'math';
      if (!displayMode) {
        const { start, end } = node.position;
        const raw = source.slice(start.offset, end.offset);
        if (!raw.startsWith('$$') && (/^\$\s|\s\$$/.test(raw) || /\d/.test(source[end.offset] ?? ''))) {
          parent.children[index] = { type: 'text', value: raw };
          return;
        }
      }
      parent.children[index] = {
        type: 'html',
        value: katex.renderToString(node.value, { displayMode, throwOnError: false }),
      };
    });
  };
}
