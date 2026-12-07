import { defaults, renderBlogTypography } from './blog-typography';

const article = document.querySelector<HTMLElement>('.blog-detail')!;
const form = article.querySelector<HTMLFormElement>('#type-controls form')!;
const source = article.querySelector<HTMLTemplateElement>('#type-source')!.innerHTML;
document.body.append(form.closest("details")!);

function update(regenerate: boolean) {
  const settings = { ...defaults };
  for (const key of ['bodyTracking', 'headingTracking', 'thinSpace'] as const) {
    const input = form.elements.namedItem(key) as HTMLInputElement;
    settings[key] = input.valueAsNumber;
    form.querySelector<HTMLOutputElement>(`output[for=${key}]`)!.value = input.value + 'em';
  }
  for (const key of ['bodyBreak', 'headingBreak', 'insertThinSpaces', 'noSpaceBetweenNoBreaks'] as const) {
    settings[key] = (form.elements.namedItem(key) as HTMLInputElement).checked;
  }
  article.style.setProperty('--bodyTracking', settings.bodyTracking + 'em');
  article.style.setProperty('--headingTracking', settings.headingTracking + 'em');
  if (regenerate) {
    const next = document.createElement('template');
    next.innerHTML = renderBlogTypography(source, settings);
    for (const selector of ['h1', '.prose']) {
      article.querySelector(selector)!.replaceWith(next.content.querySelector(selector)!);
    }
  }
}

form.addEventListener('input', event => {
  const input = event.target as HTMLInputElement;
  update(!['bodyTracking', 'headingTracking'].includes(input.name));
});
form.addEventListener('reset', () => setTimeout(() => update(true), 0));
