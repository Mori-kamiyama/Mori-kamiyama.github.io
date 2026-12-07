// One texture per adjustment, shared by all emphasis on the page.
// Stable paper grain keeps the mark still while changing the colour or pressure.
// The tile is displayed at 8em × 1em. Keep the nib at least .1em wide
// and sample the paper in clusters large enough to survive browser downsampling.
function drawGraphite(ctx: CanvasRenderingContext2D, colour: string, thickness: number, dry: number, wave: number, random: () => number) {
  const { width, height } = ctx.canvas;
  const image = ctx.createImageData(width, height);
  const pigment = parseInt(colour.slice(1), 16);
  function paper(cell: number) {
    const cols = Math.ceil(width / cell);
    const rows = Math.ceil(height / cell) + 1;
    const field = Array.from({ length: cols * rows }, random);
    return (x: number, y: number) => {
      const col = Math.floor(x / cell);
      const row = Math.floor(y / cell) * cols;
      const right = (col + 1) % cols;
      const fx = x / cell - col;
      const fy = y / cell - Math.floor(y / cell);
      return (1 - fy) * ((1 - fx) * field[row + col] + fx * field[row + right])
        + fy * ((1 - fx) * field[row + cols + col] + fx * field[row + cols + right]);
    };
  }
  const tooth = paper(7);
  const flecks = paper(3);
  const pressure = paper(64);
  // Join the last knot to the first so the hand movement continues across tiles.
  function drift(count: number) {
    const knots = Array.from({ length: count }, () => random() * 2 - 1);
    return (x: number) => {
      const t = x / width * count;
      const index = Math.floor(t);
      const f = t - index;
      return knots[index] + (knots[(index + 1) % count] - knots[index]) * f * f * (3 - 2 * f);
    };
  }
  const hand = drift(5);
  const tip = drift(13);
  for (let x = 0; x < width; x++) {
    const phase = 2 * Math.PI * x / width;
    const load = Math.min(1, .13 + .55 * (.5 + .5 * Math.sin(phase - .8)) + .47 * pressure(x, 37));
    const nib = height * .1 * Math.max(1, thickness) * (1 + .85 * load);
    const centre = height * (.79 + (.038 + wave * .078) * hand(x) + (.012 + wave * .012) * tip(x));
    const edge = centre - nib / 2 + (tooth(x, 10) - .5) * 3;
    const fringe = nib * .36;
    for (let y = Math.max(0, Math.floor(edge - 2)); y < Math.min(height, edge + nib + fringe); y++) {
      const depth = (y + .5 - edge) / nib;
      // Preserve the lead's contact band at reading size. Paper tooth has
      // progressively more influence towards the lightly loaded lower edge.
      const ridgeX = (x + y * .45) % width;
      const fibre = .65 * tooth(ridgeX, y) + .35 * flecks(x, y);
      const contact = Math.max(0, Math.min(1, (depth + .10) * 6));
      const shoulder = Math.max(0, Math.min(1, (depth - .28) / 1.08));
      const falloff = 1 - shoulder * shoulder * (3 - 2 * shoulder);
      const textureStrength = (.16 + .72 * shoulder) * (.45 + .55 * dry);
      const retention = 1 - textureStrength * (1 - fibre) ** 1.4 * 1.5;
      const base = contact * falloff * (.38 + .53 * load) * Math.max(0, retention);
      // Deposit small clusters on the loaded face and the softer lower lip.
      const cluster = Math.max(0, Math.min(1, (fibre - .58) * 7));
      const speck = contact * cluster * (.10 + .24 * load) * Math.max(0, 1 - Math.abs(depth - .76));
      const alpha = base + (1 - base) * speck;
      const i = 4 * (y * width + x);
      image.data[i] = pigment >> 16;
      image.data[i + 1] = (pigment >> 8) & 255;
      image.data[i + 2] = pigment & 255;
      image.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Extend the edge cross-section so the rounded cap carries the same grain.
export function graphiteCap(stroke: HTMLCanvasElement, end: 'start' | 'end') {
  const cap = document.createElement('canvas');
  cap.width = 11;
  cap.height = stroke.height;
  const ctx = cap.getContext('2d')!;
  const column = stroke.getContext('2d')!.getImageData(end === 'start' ? 0 : stroke.width - 1, 0, 1, cap.height).data;
  const pixels = ctx.createImageData(cap.width, cap.height);
  let top = 0, bottom = cap.height - 1;
  while (top < bottom && column[top * 4 + 3] < 8) top++;
  while (bottom > top && column[bottom * 4 + 3] < 8) bottom--;
  const radius = (bottom - top + 1) / 2;
  for (let y = top; y <= bottom; y++) {
    const dy = (y - top + .5 - radius) / radius;
    const edge = cap.width * (1 - Math.sqrt(Math.max(0, 1 - dy * dy)));
    for (let x = 0; x < cap.width; x++) {
      const i = (y * cap.width + x) * 4;
      pixels.data.set(column.subarray(y * 4, y * 4 + 4), i);
      pixels.data[i + 3] *= Math.max(0, Math.min(1, (end === 'start' ? x + 1 : cap.width - x) - edge));
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return cap;
}

export function strokeTexture(kind: 'pencil' | 'marker', colour: string, thickness: number, dry: number, pool: number, wave = 0) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = kind === 'pencil' ? 768 : 704;
  const height = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const pigment = parseInt(colour.slice(1), 16);
  let seed = 208;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  if (kind === 'pencil') {
    drawGraphite(ctx, colour, thickness, dry, wave, random);
    return canvas;
  }
  const fibres = Array.from({ length: height }, random);
  for (let x = 0; x < width; x++) {
    const u = x / width;
    const wave = Math.sin(u * 12);
    const ripple = Math.sin(u * 27 + .6);
    for (let y = 0; y < height; y++) {
      const grain = random();
      const halfWidth = 37 * thickness;
      const top = 47 - halfWidth + 1.6 * wave + ripple;
      const bottom = 47 + halfWidth - 2.2 * Math.sin(u * 8) - 4 * u;
      const left = 4 + (bottom - y) * .24 + .9 * Math.sin(y * .22);
      const right = width - 5 - (y - top) * .14;
      const edge = Math.min(x - left, right - x, y - top, bottom - y);
      const coverage = Math.max(0, Math.min(1, edge + .5 + grain - .5));
      const pooling = Math.exp(-Math.max(0, x - left) / 8) + Math.exp(-Math.max(0, right - x) / 7);
      const streak = Math.max(0, Math.sin(y * .48 + .35 * wave)) ** 4;
      const alpha = coverage * (.47 + .58 * pool * pooling + .06 * fibres[y]) * (1 - dry * (.72 * streak + .25 * grain));
      const i = 4 * (y * width + x);
      image.data[i] = pigment >> 16;
      image.data[i + 1] = (pigment >> 8) & 255;
      image.data[i + 2] = pigment & 255;
      image.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Fit the displaced stroke inside its original box so the edge never gets clipped.
export function waveTexture(source: HTMLImageElement | HTMLCanvasElement, strength: number) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = source.width;
  const height = canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  const amplitude = height * .18 * strength;
  for (let x = 0; x < width; x++) {
    const phase = 2 * Math.PI * x / width;
    const wave = .7 * Math.sin(phase * 2) + .3 * Math.sin(phase * 3);
    ctx.drawImage(source, x, 0, 1, height, x, amplitude * (1 + wave), 1, height - 2 * amplitude);
  }
  return 'url("' + canvas.toDataURL() + '")';
}
