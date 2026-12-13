// Keep generated SVG isolated from the document and load the renderer only for diagrams.
let renderer;
export async function renderDiagram(code) {
  renderer ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
      htmlLabels: false, theme: 'neutral', fontFamily: 'sans-serif',
    });
    return mermaid;
  });
  const mermaid = await renderer;
  const { svg } = await mermaid.render('diagram-' + crypto.randomUUID(), code);
  const image = new Image();
  image.alt = code;
  image.style.maxWidth = '100%';
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return image;
}

export function previewDiagram(language, code, apply) {
  if (language.toLowerCase() !== 'mermaid' || !code.trim()) return null;
  const container = document.createElement('div');
  container.id = 'preview-' + crypto.randomUUID();
  container.className = 'diagram-preview';
  container.textContent = '図を描画中…';
  setTimeout(async () => {
    if (!document.getElementById(container.id)) return;
    try {
      const image = await renderDiagram(code);
      if (document.getElementById(container.id)) apply(image);
    } catch {
      if (document.getElementById(container.id)) apply('図を描画できません。Mermaid の構文を確認してください。');
    }
  }, 350);
  return container;
}
