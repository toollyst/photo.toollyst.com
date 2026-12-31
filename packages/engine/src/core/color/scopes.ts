import type { Size } from '../types';

/*
 * A picture's colors as a colorist's scopes show them: where each lies
 * round the hues (a vectorscope), how light each column is (a waveform),
 * and each channel of it on its own (a parade). Counted from straight RGBA
 * bytes, and drawn as a small picture of light on dark. Pure.
 */

export type ScopeKind = 'vectorscope' | 'waveform' | 'parade';

/** What is asked of a picture: which scope, and of a vectorscope its middle twice as large (`near`). */
export type ScopeAsk = { kind: ScopeKind; near?: boolean };

/** Where the pixels counted are: a mask of any size over the whole picture, at least half there. */
export type Within = Size & { data: Uint8Array | Uint8ClampedArray };

export type Scope = Size & {
  /** How many pixels lie on each cell; a parade's red, green and blue side by side. */
  counts: Uint32Array;
  /** Pixels counted: those that show, and are within. */
  shown: number;
};

/** The vectorscope's cells across and down; the others' down, and across. */
export const SCOPE_CELLS = 256;
export const WAVE_ACROSS = 384;

/** Rec. 709: what light is of each channel, and what a full blue or red differs from it by. */
const [KR, KG, KB] = [0.2126, 0.7152, 0.0722];
const [BLUE, RED] = [2 * (1 - KB), 2 * (1 - KR)];

/** A color's place round the hues, as video has it: blue less light to the right, red less light up; neutral at 0, a full color about half away. */
export function chromaOf(
  r: number,
  g: number,
  b: number,
): { x: number; y: number } {
  const light = KR * r + KG * g + KB * b;
  return { x: (b - light) / BLUE / 255, y: (r - light) / RED / 255 };
}

/** How far it is from a vectorscope's middle to its edge: a full color is just inside. */
export const SCOPE_REACH = 0.54;

/** Where a color lies on a vectorscope, 0–1 from its top left. */
export function onVectorscope(
  r: number,
  g: number,
  b: number,
  near = false,
): { x: number; y: number } {
  const { x, y } = chromaOf(r, g, b);
  const scale = (near ? 2 : 1) / (2 * SCOPE_REACH);
  return { x: 0.5 + x * scale, y: 0.5 - y * scale };
}

/**
 * Which way skin lies, in degrees from the right, counterclockwise: people
 * differ in how light and how strong theirs is, hardly in its hue (blood
 * under more or less pigment). Video's −I axis; so far to each side is
 * common too.
 */
export const SKIN_ANGLE = 123;
export const SKIN_ASIDE = 9;

/** How many degrees a color lies from the line skin is on: more red below 0, more yellow above; null for one that has hardly any. */
export function fromSkin(r: number, g: number, b: number): number | null {
  const { x, y } = chromaOf(r, g, b);
  if (Math.hypot(x, y) < 0.02) return null;
  const angle = (Math.atan2(y, x) * 180) / Math.PI;
  return ((angle - SKIN_ANGLE + 540) % 360) - 180;
}

const clamped = (value: number, most: number) =>
  value < 0 ? 0 : value > most ? most : value;

/** Counts a picture for a scope. */
export function countScope(
  data: Uint8ClampedArray | Uint8Array,
  { width, height }: Size,
  { kind, near = false }: ScopeAsk,
  within?: Within | null,
): Scope {
  const across = kind === 'vectorscope' ? SCOPE_CELLS : WAVE_ACROSS;
  const down = SCOPE_CELLS;
  const planes = kind === 'parade' ? 3 : 1;
  const counts = new Uint32Array(across * down);
  const part = across / planes;
  const scale = ((near ? 2 : 1) / (2 * SCOPE_REACH) / 255) * SCOPE_CELLS;
  let shown = 0;
  for (let y = 0; y < height; y++) {
    const row = within
      ? Math.min(
          within.height - 1,
          Math.floor(((y + 0.5) / height) * within.height),
        ) * within.width
      : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      if (
        within &&
        within.data[
          row +
            Math.min(
              within.width - 1,
              Math.floor(((x + 0.5) / width) * within.width),
            )
        ] < 128
      ) {
        continue;
      }
      shown++;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (kind === 'vectorscope') {
        const light = KR * r + KG * g + KB * b;
        const cx = SCOPE_CELLS / 2 + ((b - light) / BLUE) * scale;
        const cy = SCOPE_CELLS / 2 - ((r - light) / RED) * scale;
        // What lies past its edge is not on it.
        if (cx < 0 || cy < 0 || cx >= across || cy >= down) continue;
        counts[Math.floor(cy) * across + Math.floor(cx)]++;
        continue;
      }
      const column = Math.min(part - 1, Math.floor(((x + 0.5) / width) * part));
      if (kind === 'waveform') {
        const light = Math.round(clamped(KR * r + KG * g + KB * b, 255));
        counts[(255 - light) * across + column]++;
      } else {
        counts[(255 - r) * across + column]++;
        counts[(255 - g) * across + part + column]++;
        counts[(255 - b) * across + 2 * part + column]++;
      }
    }
  }
  return { width: across, height: down, counts, shown };
}

/** How the channels of a parade glow. */
const GLOWS = [
  [255, 96, 88],
  [92, 232, 120],
  [96, 152, 255],
];
const PLAIN = [226, 230, 234];

/** The color a place of a vectorscope is of, light enough to see. */
function hueAt(x: number, y: number, near: boolean): number[] {
  const reach = (2 * SCOPE_REACH) / (near ? 2 : 1);
  const cb = ((x + 0.5) / SCOPE_CELLS - 0.5) * reach;
  const cr = (0.5 - (y + 0.5) / SCOPE_CELLS) * reach;
  const light = 0.62;
  // Weak colors are told apart too.
  const strong = 0.36 / Math.max(0.12, Math.hypot(cb, cr));
  const [u, v] = [cb * strong, cr * strong];
  const r = light + RED * v;
  const b = light + BLUE * u;
  const g = (light - KR * r - KB * b) / KG;
  return [r, g, b].map((each) => clamped(each, 1) * 255);
}

/**
 * A scope as a picture to lay on dark: the more pixels on a cell, the
 * brighter, evenly to the eye, so that a few show and many don't glare.
 */
export function scopePicture(
  { width, height, counts, shown }: Scope,
  { kind, near = false }: ScopeAsk,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  if (!shown) return out;
  // As bright as it gets: far more than each cell's even share.
  const columns =
    kind === 'vectorscope' ? 1 : width / (kind === 'parade' ? 3 : 1);
  const full = Math.log1p(
    (shown / columns) * (kind === 'vectorscope' ? 0.02 : 0.12),
  );
  const part = width / 3;
  for (let i = 0; i < counts.length; i++) {
    const count = counts[i];
    if (!count) continue;
    const x = i % width;
    const color =
      kind === 'vectorscope'
        ? hueAt(x, Math.floor(i / width), near)
        : kind === 'parade'
          ? GLOWS[Math.floor(x / part)]
          : PLAIN;
    const glow = Math.min(1, Math.log1p(count) / full);
    out[i * 4] = color[0];
    out[i * 4 + 1] = color[1];
    out[i * 4 + 2] = color[2];
    out[i * 4 + 3] = 55 + 200 * glow;
  }
  return out;
}
