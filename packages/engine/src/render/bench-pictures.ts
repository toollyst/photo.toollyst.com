import { createCanvas } from './canvas';

/*
 * Worker only. The made-up pictures the engine's benches and GPU parity
 * comparisons (`bench.ts`, `bench-parts.ts`) work on, and how far apart
 * two results are.
 */

let picture: { key: string; bitmap: ImageBitmap } | null = null;

/** A photo-like picture: soft gradients, hard edges and fine grain. */
export function pictureOf(width: number, height: number): ImageBitmap {
  const key = `${width}x${height}`;
  if (picture?.key === key) return picture.bitmap;
  picture?.bitmap.close();
  const [canvas, context] = createCanvas(width, height);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1d3b6e');
  sky.addColorStop(0.55, '#f3c27a');
  sky.addColorStop(1, '#2b2118');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  const sun = context.createRadialGradient(
    width * 0.7,
    height * 0.45,
    0,
    width * 0.7,
    height * 0.45,
    height * 0.4,
  );
  sun.addColorStop(0, 'rgb(255 244 214 / 0.9)');
  sun.addColorStop(1, 'rgb(255 244 214 / 0)');
  context.fillStyle = sun;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#3a5a40';
  for (let i = 0; i < 24; i++) {
    const x = ((i * 0.618) % 1) * width;
    context.fillRect(x, height * 0.6, width / 40, height * 0.4);
  }
  const grain = context.getImageData(0, 0, width, height);
  let seed = 1;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 9) - 4;
    grain.data[i] += n;
    grain.data[i + 1] += n;
    grain.data[i + 2] += n;
  }
  context.putImageData(grain, 0, 0);
  picture = { key, bitmap: canvas.transferToImageBitmap() };
  return picture.bitmap;
}

/** A see-through layer for blending: colors across, alpha rising from the middle out. */
export function layerOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, '#ff2050');
  across.addColorStop(0.5, '#30d0a0');
  across.addColorStop(1, '#4060ff');
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  const reach = context.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 2,
  );
  reach.addColorStop(0, 'rgb(0 0 0 / 0.2)');
  reach.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = reach;
  context.fillRect(0, 0, width, height);
  return canvas.transferToImageBitmap();
}

/** A mask fading from hidden at the top to shown at the bottom. */
export function fadeMask(width: number, height: number): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const down = context.createLinearGradient(0, 0, 0, height);
  down.addColorStop(0, 'rgb(0 0 0 / 0)');
  down.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = down;
  context.fillRect(0, 0, width, height);
  return canvas;
}

/** The largest difference, in levels of 255, between 8-bit RGBA and floats. */
export function apart(bytes: Uint8ClampedArray, floats: Float32Array) {
  let max = 0;
  for (let i = 0; i < bytes.length; i++) {
    // Where nothing shows, its color means nothing.
    if (i % 4 !== 3 && bytes[i - (i % 4) + 3] === 0) continue;
    const level = Math.min(255, Math.max(0, floats[i] * 255));
    max = Math.max(max, Math.abs(level - bytes[i]));
  }
  return Math.round(max * 100) / 100;
}

/** The largest difference between two float pictures, in levels of 255. */
export function farthest(a: Float32Array, b: Float32Array) {
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    max = Math.max(max, Math.abs(a[i] - b[i]) * 255);
  }
  return Math.round(max * 100) / 100;
}

/**
 * The largest difference between two pictures as they show, in levels of
 * 255: colors times their alpha (a pixel barely there may have any color)
 * and the alpha. `a` may be 8-bit RGBA (`b` is then clipped to 0–1 as
 * 8 bits would hold it); `b` is floats, 0–1.
 */
export function shownApart(
  a: Uint8ClampedArray | Float32Array,
  b: Float32Array,
) {
  const bytes = a instanceof Uint8ClampedArray;
  const scale = bytes ? 1 / 255 : 1;
  const level = (v: number) => (bytes ? Math.min(1, Math.max(0, v)) : v);
  let max = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3] * scale;
    const ba = b[i + 3];
    max = Math.max(max, Math.abs(aa - ba));
    for (let c = 0; c < 3; c++) {
      const shown = level(a[i + c] * scale) * aa - level(b[i + c]) * ba;
      max = Math.max(max, Math.abs(shown));
    }
  }
  return Math.round(max * 25500) / 100;
}

/** A picture's 8-bit RGBA, drawn at its own size. */
export function bytesOf(picture: ImageBitmap | OffscreenCanvas) {
  const { width, height } = picture;
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0);
  return context.getImageData(0, 0, width, height).data;
}

/**
 * The largest difference between two masks' alpha, in levels of 255. `a`
 * may be 8-bit RGBA; `b` is floats, 0–1.
 */
export function alphaApart(
  a: Uint8ClampedArray | Float32Array,
  b: Float32Array,
) {
  const scale = a instanceof Uint8ClampedArray ? 1 / 255 : 1;
  let max = 0;
  for (let i = 3; i < a.length; i += 4) {
    max = Math.max(max, Math.abs(a[i] * scale - b[i]));
  }
  return Math.round(max * 25500) / 100;
}
