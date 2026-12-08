import { inkDefaults, markerInk, isMarkerColour } from './marker-ink';
import { graphiteCap, strokeTexture, waveTexture } from './material-preview';
import { defaults, renderBlogTypography } from './blog-typography';

const article = document.querySelector<HTMLElement>('.blog-detail')!;
const form = article.querySelector<HTMLFormElement>('#type-controls form')!;
const source = article.querySelector<HTMLTemplateElement>('#type-source')!.innerHTML;
document.body.append(form.closest("details")!);

const initialEmphasis = form.elements.namedItem('emphasis') as HTMLSelectElement;
for (const option of initialEmphasis.options) option.defaultSelected = option.value === article.dataset.emphasis;
initialEmphasis.value = article.dataset.emphasis ?? 'pencil';

function update(regenerate: boolean) {
  article.dataset.subheading = (form.elements.namedItem('subheading') as HTMLSelectElement).value;
  article.dataset.headline = (form.elements.namedItem('headline') as HTMLSelectElement).value;
  article.dataset.emphasis = (form.elements.namedItem('emphasis') as HTMLSelectElement).value;
  const weight = (form.elements.namedItem('emphasisWeight') as HTMLSelectElement).value;
  if (weight === 'auto') article.style.removeProperty('--emphasis-weight');
  else article.style.setProperty('--emphasis-weight', weight);
  article.style.setProperty('--preview-heading-weight', (form.elements.namedItem('headingWeight') as HTMLSelectElement).value);
  const settings = { ...defaults };
  for (const key of ['bodyTracking', 'headingTracking', 'thinSpace'] as const) {
    const input = form.elements.namedItem(key) as HTMLInputElement;
    settings[key] = input.valueAsNumber;
    form.querySelector<HTMLOutputElement>(`output[for=${key}]`)!.value = input.value + 'em';
  }
  for (const key of ['bodyBreak', 'headingBreak', 'insertThinSpaces', 'noSpaceBetweenNoBreaks'] as const) {
    settings[key] = (form.elements.namedItem(key) as HTMLInputElement).checked;
  }
  // Keep the adjustable space width available when previewing a custom value.
  article.toggleAttribute('data-native-spacing', settings.insertThinSpaces && settings.thinSpace === defaults.thinSpace);
  article.style.setProperty('--bodyTracking', settings.bodyTracking + 'em');
  article.style.setProperty('--headingTracking', settings.headingTracking + 'em');
  if (regenerate) {
    const next = document.createElement('template');
    next.innerHTML = renderBlogTypography(source, settings, location.pathname);
    for (const selector of ['h1', '.prose']) {
      article.querySelector(selector)!.replaceWith(next.content.querySelector(selector)!);
    }
  }
  if (regenerate) updateMarkerInk();
}

const waveInput = form.elements.namedItem('strokeWave') as HTMLInputElement;
const waveOutput = form.querySelector<HTMLOutputElement>('output[for=strokeWave]')!;
const paintings = ['headline-stroke', 'pastel', 'watercolour'].map(name => {
  const image = new Image();
  image.onload = scheduleWave;
  image.src = new URL(`../assets/typography/${name}.png`, import.meta.url).href;
  return { name, image };
});
let waveFrame = 0;

function updateMarkerInk() {
  const colour = article.dataset.emphasis;
  if (!isMarkerColour(colour)) return;
  const settings = { ...inkDefaults };
  for (const key of Object.keys(settings) as (keyof typeof settings)[]) {
    const input = form.elements.namedItem(key) as HTMLInputElement;
    settings[key] = input.valueAsNumber;
    form.querySelector<HTMLOutputElement>(`output[for=${key}]`)!.value = input.value + '%';
  }
  for (const node of article.querySelectorAll<HTMLElement>('strong[data-stroke]')) {
    node.style.setProperty('--ink-stroke', markerInk(Number(node.dataset.stroke), waveInput.valueAsNumber / 100, settings, colour));
  }
}

function scheduleWave() {
  waveOutput.value = waveInput.value + '%';
  cancelAnimationFrame(waveFrame);
  waveFrame = requestAnimationFrame(() => {
    const strength = waveInput.valueAsNumber / 100;
    for (const { name, image } of paintings) {
      if (!strength) article.style.removeProperty('--wave-' + name);
      else if (image.naturalWidth) article.style.setProperty('--wave-' + name, waveTexture(image, strength));
    }
    updateMarkerInk();
    updateMaterial();
  });
}

function updateMaterial() {
  const kind = (form.elements.namedItem('emphasis') as HTMLSelectElement).value;
  for (const fields of form.querySelectorAll<HTMLElement>('[data-material]')) {
    fields.hidden = fields.dataset.material !== (isMarkerColour(kind) ? 'lavender' : kind);
  }
  if (kind !== 'marker' && kind !== 'pencil') return;
  const field = (key: string) => form.elements.namedItem(kind + key) as HTMLInputElement;
  const amount = (key: string) => {
    const control = field(key);
    form.querySelector<HTMLOutputElement>(`output[for=${control.name}]`)!.value = control.value + '%';
    return control.valueAsNumber / 100;
  };
  const texture = strokeTexture(kind, field('Colour').value, amount('Width'), amount('Dry'), kind === 'marker' ? amount('Pool') : 0, waveInput.valueAsNumber / 100);
  const stroke = kind === 'pencil' ? 'url("' + texture.toDataURL() + '")' : waveTexture(texture, waveInput.valueAsNumber / 100);
  if (kind === 'pencil') {
    for (const end of ['start', 'end'] as const) {
      article.style.setProperty('--graphite-' + end, 'url("' + graphiteCap(texture, end).toDataURL() + '")');
    }
  }
  article.style.setProperty('--material-stroke', stroke);
}

update(false);
updateMaterial();

form.addEventListener('input', event => {
  const input = event.target as HTMLInputElement;
  if (input === waveInput) {
    scheduleWave();
    return;
  }
  if (input.closest('[data-material="lavender"]')) {
    updateMarkerInk();
    return;
  }
  if (input.closest('[data-material]')) {
    updateMaterial();
    return;
  }
  if (input.name === 'emphasis') updateMaterial();
  update(!['bodyTracking', 'headingTracking', 'headingWeight', 'headline', 'subheading', 'emphasis', 'emphasisWeight'].includes(input.name));
  if (input.name === 'emphasis') updateMarkerInk();
});
form.addEventListener('reset', () => setTimeout(() => {
  update(true);
  scheduleWave();
}, 0));
