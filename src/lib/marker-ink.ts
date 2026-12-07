// Same seed and pressure profile at build time and in the live preview.
export const inkDefaults = { startPool: 170, endPool: 200, rimPool: 60, dryChance: 50 };

const palette = {
  lavender: ['#9c6ee1', '#9870cc'],
  amber: ['#ecad24', '#c89026'],
  mint: ['#62bfa7', '#4d9b85'],
};
export type MarkerColour = keyof typeof palette;
export function isMarkerColour(value?: string): value is MarkerColour {
  return typeof value === 'string' && Object.hasOwn(palette, value);
}

export function markerInk(seed: number, wave = 0, settings = inkDefaults, colour: MarkerColour = 'lavender') {
  const [inkColour, rimColour] = palette[colour];
  let state = seed;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const opacity = (base: number, range: number) => (base + range * random()).toFixed(2);
  const body = opacity(.25, .1);
  const pooled = (peak: string, strength: number) =>
    Math.min(1, Number(body) + (Number(peak) - Number(body)) * strength / 100).toFixed(2);
  const start = pooled(opacity(.48, .25), settings.startPool);
  const rim = (Number(opacity(.19, .19)) * settings.rimPool / 100).toFixed(2);
  const dry = random() < settings.dryChance / 100;
  const end = dry ? opacity(.04, .08) : pooled(opacity(.46, .3), settings.endPool);
  const angle = 6 + 12 * random();
  const phase = random() * Math.PI;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = 24 + i * 26;
    const offset = wave * 9 * Math.sin(i * .55 + phase);
    const taper = dry ? Math.max(0, i - 18) : 0;
    top.push(x + ',' + (10 + offset + taper + random() * 3).toFixed(1));
    bottom.unshift(x + ',' + (114 + offset - taper + random() * 3).toFixed(1));
  }
  const path = 'M' + top.join(' L') + ' Q664,13 663,25 L659,102 Q658,116 ' + bottom.join(' L') + ' Q3,117 4,105 L' + angle.toFixed(1) + ',22 Q16,11 ' + top[0] + ' Z';
  // Fine channels open towards the lift-off end and let the paper show through.
  let channels = '';
  if (dry) {
    for (let i = 0; i < 16; i++) {
      const x = Math.round(558 + random() * 79);
      const y = Math.round(25 + random() * 75);
      channels += '<path d="M' + x + ' ' + y + 'l116 -2v5z" fill="black" opacity="' + opacity(.47, .48) + '"/>';
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="672" height="128"><defs>
    <linearGradient id="ink"><stop stop-color="${inkColour}" stop-opacity="${start}"/><stop offset=".034" stop-color="${inkColour}" stop-opacity="${body}"/><stop offset=".75" stop-color="${inkColour}" stop-opacity="${body}"/><stop offset=".96" stop-color="${inkColour}" stop-opacity="${dry ? end : body}"/><stop offset="1" stop-color="${inkColour}" stop-opacity="${end}"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".14 .2" numOctaves="2" seed="${seed % 101}"/><feColorMatrix type="saturate" values="0"/></filter>
    <mask id="paper"><path d="${path}" fill="white"/><rect width="672" height="128" filter="url(#grain)" opacity=".16"/>${channels}</mask></defs>
    <g mask="url(#paper)"><path d="${path}" fill="url(#ink)" stroke="${rimColour}" stroke-opacity="${rim}" stroke-linejoin="round" stroke-width="4"/></g></svg>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27') + '")';
}
