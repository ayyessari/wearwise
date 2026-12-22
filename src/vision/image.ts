import { rgbToHex } from '../engine/color';

async function toBitmap(blob: Blob): Promise<ImageBitmap> {
  // Modern browsers apply EXIF orientation by default.
  return createImageBitmap(blob, { imageOrientation: 'from-image' });
}

function drawScaled(bmp: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  // JPEG: Safari can't encode WebP from canvas reliably.
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), 'image/jpeg', quality),
  );
}

export interface ProcessedPhoto {
  full: Blob;
  thumb: Blob;
  colors: string[];
}

export async function processPhoto(file: Blob): Promise<ProcessedPhoto> {
  const bmp = await toBitmap(file);
  try {
    const full = await canvasToBlob(drawScaled(bmp, 1024), 0.82);
    const thumb = await canvasToBlob(drawScaled(bmp, 320), 0.75);
    const colors = extractColors(drawScaled(bmp, 96));
    return { full, thumb, colors };
  } finally {
    bmp.close();
  }
}

/** Base64 JPEG (no data: prefix), downscaled for the AI. */
export async function toAiImage(blob: Blob, maxSide = 768): Promise<string> {
  const bmp = await toBitmap(blob);
  try {
    const out = await canvasToBlob(drawScaled(bmp, maxSide), 0.8);
    const buf = new Uint8Array(await out.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  } finally {
    bmp.close();
  }
}

type Rgb = [number, number, number];
const dist2 = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * Dominant item colors with a background heuristic: pixels close to the
 * average border color are treated as background and ignored.
 */
export function extractColors(canvas: HTMLCanvasElement, k = 3): string[] {
  const { width: w, height: h } = canvas;
  const data = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const px = (x: number, y: number): Rgb => {
    const o = (y * w + x) * 4;
    return [data[o]!, data[o + 1]!, data[o + 2]!];
  };

  const border: Rgb[] = [];
  for (let x = 0; x < w; x++) border.push(px(x, 0), px(x, h - 1));
  for (let y = 0; y < h; y++) border.push(px(0, y), px(w - 1, y));
  const bg = border.reduce<Rgb>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / border.length) as Rgb;

  let pixels: Rgb[] = [];
  for (let y = Math.floor(h * 0.1); y < h * 0.9; y++)
    for (let x = Math.floor(w * 0.1); x < w * 0.9; x++) {
      const p = px(x, y);
      if (dist2(p, bg) > 45 ** 2) pixels.push(p);
    }
  if (pixels.length < 50) {
    pixels = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels.push(px(x, y));
  }

  // k-means
  let centers: Rgb[] = Array.from({ length: k }, (_, i) => pixels[Math.floor(((i + 0.5) * pixels.length) / k)]!);
  let assign = new Array<number>(pixels.length).fill(0);
  for (let iter = 0; iter < 10; iter++) {
    assign = pixels.map((p) => {
      let best = 0;
      for (let c = 1; c < k; c++) if (dist2(p, centers[c]!) < dist2(p, centers[best]!)) best = c;
      return best;
    });
    centers = centers.map((c, ci) => {
      const members = pixels.filter((_, i) => assign[i] === ci);
      if (!members.length) return c;
      return members.reduce<Rgb>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / members.length) as Rgb;
    });
  }
  const sizes = centers.map((_, ci) => assign.filter((a) => a === ci).length);
  return centers
    .map((c, i) => ({ c, size: sizes[i]! }))
    .filter((x) => x.size / pixels.length > 0.12)
    .sort((a, b) => b.size - a.size)
    .slice(0, 2)
    .map((x) => rgbToHex(...x.c));
}
