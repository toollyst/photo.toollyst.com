import { areaPixels, fitSide } from '../../render/screen/copy-sizes';
import type { Rect, Size } from '../types';
import type { Within } from './scopes';

/*
 * Counting a picture's levels, one way for all who do: the histogram and
 * the clipping marks a person sees (`render/histogram.ts`, in the render
 * worker) and the numbers an agent gets (`sample`). A large picture is
 * read by picking pixels (`pickedPixels`), never by mixing them: mixed, a
 * lost highlight beside a pixel that isn't one is no longer lost.
 */

/** How many pixels are at each of the 256 levels, and how many are lost. */
export type LevelCounts = {
  /** Photoshop's luminosity: 0.3 red + 0.59 green + 0.11 blue. */
  luma: Uint32Array;
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
  /** Pixels counted: those that show (alpha half or more). */
  shown: number;
  /** Pixels read, see-through ones with them. */
  read: number;
  /** Pixels shown with a channel at 0. */
  shadows: number;
  /** Pixels shown with a channel at 255. */
  highlights: number;
};

/** Each level's share of the luminosity, by channel: read, not worked out for every pixel. */
const SHARES = [0.3, 0.59, 0.11].map((share) =>
  Float64Array.from({ length: 256 }, (_, level) => share * level),
);
const [OF_RED, OF_GREEN, OF_BLUE] = SHARES;

/** A picture's luminosity as Photoshop's histogram counts it, 0–255, to the nearest level. */
export const lumaOf = (r: number, g: number, b: number) =>
  Math.floor(OF_RED[r] + OF_GREEN[g] + OF_BLUE[b] + 0.5);

/** Those of a picture's straight RGBA bytes outside a mask made clear, so nothing counts them; the bytes given are changed. */
export function keepWithin(
  data: Uint8ClampedArray,
  { width, height }: Size,
  within: Within,
) {
  for (let y = 0; y < height; y++) {
    const row = Math.floor(((y + 0.5) / height) * within.height) * within.width;
    for (let x = 0; x < width; x++) {
      const at = row + Math.floor(((x + 0.5) / width) * within.width);
      if (within.data[at] < 128) data[(y * width + x) * 4 + 3] = 0;
    }
  }
}

/** A square of a picture's own pixels round a place (0–1), `size` of them on a side, cut off at its edges; `px`: the pixel in its middle. */
export function squareAt(
  { x, y }: { x: number; y: number },
  size: number,
  frame: Size,
): { px: [number, number]; box: Rect } {
  const px = Math.min(
    frame.width - 1,
    Math.max(0, Math.floor(x * frame.width)),
  );
  const py = Math.min(
    frame.height - 1,
    Math.max(0, Math.floor(y * frame.height)),
  );
  const half = size >> 1;
  const left = Math.max(0, px - half);
  const top = Math.max(0, py - half);
  return {
    px: [px, py],
    box: {
      x: left,
      y: top,
      width: Math.min(frame.width, px + half + 1) - left,
      height: Math.min(frame.height, py + half + 1) - top,
    },
  };
}

/** A mean color, 0–255, and how opaque it is in all, 0–1. */
export type MeanColor = { rgb: [number, number, number]; alpha: number };

/** The mean color of straight RGBA bytes, see-through pixels counting by how much they show; null when nothing shows. */
export function meanColor(
  data: Uint8ClampedArray | Uint8Array,
): MeanColor | null {
  let [r, g, b, weight] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    r += data[i] * a;
    g += data[i + 1] * a;
    b += data[i + 2] * a;
    weight += a;
  }
  return weight
    ? {
        rgb: [r / weight, g / weight, b / weight],
        alpha: weight / 255 / (data.length / 4),
      }
    : null;
}

/** The levels of straight RGBA bytes. */
export function countLevels(data: Uint8ClampedArray | Uint8Array): LevelCounts {
  const luma = new Uint32Array(256);
  const red = new Uint32Array(256);
  const green = new Uint32Array(256);
  const blue = new Uint32Array(256);
  const end = data.length;
  let shown = 0;
  let shadows = 0;
  let highlights = 0;
  for (let i = 0; i < end; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    shown++;
    luma[lumaOf(r, g, b)]++;
    red[r]++;
    green[g]++;
    blue[b]++;
    if (r === 0 || g === 0 || b === 0) shadows++;
    if (r === 255 || g === 255 || b === 255) highlights++;
  }
  return {
    luma,
    red,
    green,
    blue,
    shown,
    read: data.length / 4,
    shadows,
    highlights,
  };
}

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/**
 * A picture's own pixels, at most `side` of them on the long side: those
 * between are left out, none is mixed with another. `area`: a part of it
 * (0–1).
 */
export function pickedPixels(
  picture: ImageBitmap,
  side: number,
  area: Rect = WHOLE,
): ImageData {
  const from = areaPixels(area, picture);
  const { width, height }: Size = fitSide(from, side);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas to count the picture on.');
  context.imageSmoothingEnabled = false;
  context.drawImage(
    picture,
    from.x,
    from.y,
    from.width,
    from.height,
    0,
    0,
    width,
    height,
  );
  return context.getImageData(0, 0, width, height);
}

/**
 * How lost pixels are shown: marked over the picture, either end or both
 * (highlights red, shadows blue), or one end alone in the picture's place,
 * the channels lost there on black (highlights) or white (shadows).
 */
export type ClipView =
  | { shadows: boolean; highlights: boolean }
  | 'shadows'
  | 'highlights';

/** Which of straight RGBA bytes are lost, as a picture the same size. */
export function clippedPicture(
  data: Uint8ClampedArray,
  view: ClipView,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length);
  const pixels = new Uint32Array(out.buffer);
  // As the bytes of a pixel lie in memory: red first, alpha last.
  const color = (r: boolean, g: boolean, b: boolean) =>
    ((255 << 24) | (b ? 255 << 16 : 0) | (g ? 255 << 8 : 0) | (r ? 255 : 0)) >>>
    0;
  if (typeof view === 'object') {
    const red = color(true, false, false);
    const blue = color(false, false, true);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      if (data[i + 3] < 128) continue;
      const at = (end: number) =>
        data[i] === end || data[i + 1] === end || data[i + 2] === end;
      if (view.highlights && at(255)) pixels[p] = red;
      else if (view.shadows && at(0)) pixels[p] = blue;
    }
    return out;
  }
  const dark = view === 'shadows';
  const end = dark ? 0 : 255;
  const nothing = color(dark, dark, dark);
  const all = color(!dark, !dark, !dark);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lost = data[i + 3] >= 128;
    const r = lost && data[i] === end;
    const g = lost && data[i + 1] === end;
    const b = lost && data[i + 2] === end;
    pixels[p] = r && g && b ? all : r || g || b ? color(r, g, b) : nothing;
  }
  return out;
}
