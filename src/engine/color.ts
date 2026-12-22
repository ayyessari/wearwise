export interface Hsl {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '');
  const n = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * Neutrals go with everything: black, white, grey, plus the "honorary"
 * neutrals of menswear and womenswear: navy, denim, beige, camel, brown, olive.
 */
export function isNeutral(hex: string): boolean {
  const { h, s, l } = hexToHsl(hex);
  if (s < 0.15 || l < 0.12 || l > 0.92) return true; // black / white / grey
  if (h >= 200 && h <= 245 && l < 0.35) return true; // navy
  if (h >= 195 && h <= 225 && s < 0.55 && l < 0.6) return true; // denim
  if (h >= 20 && h <= 50 && s < 0.6) return true; // beige / camel / brown
  if (h >= 60 && h <= 100 && s < 0.4 && l < 0.45) return true; // olive / khaki
  return false;
}

/** A saturated, non-neutral color that draws the eye. */
export function isLoud(hex: string): boolean {
  if (isNeutral(hex)) return false;
  const { s, l } = hexToHsl(hex);
  return s > 0.5 && l > 0.25 && l < 0.8;
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** 0..1 compatibility between two colors. */
export function harmony(a: string, b: string): number {
  if (isNeutral(a) || isNeutral(b)) return 1;
  const d = hueDistance(hexToHsl(a).h, hexToHsl(b).h);
  if (d < 30) return 0.9; // analogous / tonal
  if (d >= 150) return 0.8; // complementary
  if (d >= 110) return 0.6; // triadic-ish
  return 0.35; // awkward middle distances (e.g. red + green-yellow)
}

/** Coarse human color name, used to describe items to the AI stylist. */
export function colorName(hex: string): string {
  const { h, s, l } = hexToHsl(hex);
  if (l < 0.12) return 'black';
  if (l > 0.92) return 'white';
  if (s < 0.12) return l < 0.4 ? 'charcoal' : l < 0.7 ? 'grey' : 'light grey';
  if (h >= 200 && h <= 245 && l < 0.35) return 'navy';
  if (h >= 195 && h <= 225 && s < 0.55 && l < 0.6) return 'denim blue';
  if (h >= 20 && h <= 50 && s < 0.6) return l < 0.35 ? 'brown' : l < 0.6 ? 'camel' : 'beige';
  if (h >= 60 && h <= 100 && s < 0.4 && l < 0.45) return 'olive';
  if (h < 15 || h >= 345) return l < 0.35 ? 'burgundy' : 'red';
  if (h < 40) return 'orange';
  if (h < 65) return 'yellow';
  if (h < 160) return 'green';
  if (h < 195) return 'teal';
  if (h < 250) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}
