import { boxBlur } from '../core/pixels/box-blur';
import { finish, type Steps } from '../selection/edging/plane';
import { guidedFilter } from './guided-filter';
import type { LevelPixels, PixelBox, Pixels } from './pixels';

/*
 * Smoothing skin by frequency separation, the way a retoucher does it by
 * hand: the picture splits into a low band (tone and color: blemishes,
 * redness, blotches) and a high band (texture: pores, fine hairs). The low
 * band is evened out with an edge-keeping filter (the guided filter), so the
 * eyes, nostrils, lips and the face's shading keep their edges; the high
 * band goes back on at `texture`, so pores stay and the skin does not turn
 * to plastic. Every radius is a share of the face's size, so a preview and
 * the full-size file look the same. Plain arithmetic, no canvas.
 */

/** Where the skin is, worked out from a face (see the face layer's skin mask). */
export type SkinArea = {
  /** The part of the image the skin is in, whole pixels. */
  box: PixelBox;
  /** The grid the low band is evened on, `width` × `height` cells over `box`. */
  grid: { width: number; height: number };
  /** How much each cell of the grid is skin, 0–1. */
  mask: Float32Array;
  /** The face's size in pixels (forehead to chin), every radius a share of it. */
  size: number;
};

/** Each 0–1: how much the skin is smoothed, and how much of its texture stays. */
export type SkinSettings = { smooth: number; texture: number };

/** The low band is what a blur this wide leaves: pores go to the high band, blemishes stay low. */
const SPLIT = 0.008;
/** The low band is evened over boxes this wide... */
const EVEN_RADIUS = 0.06;
/** ...where its brightness varies by less than about this much (0–255)... */
const EVEN_SPREAD = 16;
/** ...and its color (redness, blotches) by less than this much: color is evened more. */
const EVEN_COLOR_SPREAD = 40;

/** Rows of the picture between two rests. */
const ROWS = 64;

/** Brightness from red, green and blue. */
const luma = (r: number, g: number, b: number) =>
  0.299 * r + 0.587 * g + 0.114 * b;

/**
 * The grid's cell for each pixel of `box` across (`columns`) and down
 * (`rows`): the cell a pixel's sum goes to.
 */
export function gridCells(box: PixelBox, grid: SkinArea['grid']) {
  const kx = grid.width / box.width;
  const ky = grid.height / box.height;
  const columns = new Int32Array(box.width);
  for (let x = 0; x < box.width; x++) {
    columns[x] = Math.min(grid.width - 1, Math.floor(x * kx));
  }
  const rows = new Int32Array(box.height);
  for (let y = 0; y < box.height; y++) {
    rows[y] = Math.min(grid.height - 1, Math.floor(y * ky));
  }
  return { columns, rows };
}

/** The picture in `box` averaged down onto the grid, as R, G and B planes. */
function* onGrid(
  pixels: Pixels | LevelPixels,
  box: PixelBox,
  grid: SkinArea['grid'],
): Steps<Float32Array[]> {
  const count = grid.width * grid.height;
  const planes = [0, 1, 2].map(() => new Float32Array(count));
  const seen = new Float32Array(count);
  const { columns: column, rows } = gridCells(box, grid);
  const { data } = pixels;
  for (let y = 0; y < box.height; y++) {
    if (!(y % ROWS)) yield;
    const row = rows[y] * grid.width;
    const from = ((box.y + y) * pixels.width + box.x) * 4;
    for (let x = 0; x < box.width; x++) {
      const cell = row + column[x];
      const at = from + x * 4;
      planes[0][cell] += data[at];
      planes[1][cell] += data[at + 1];
      planes[2][cell] += data[at + 2];
      seen[cell]++;
    }
  }
  for (let i = 0; i < count; i++) {
    const n = seen[i] || 1;
    for (const plane of planes) plane[i] /= n;
  }
  return planes;
}

/** Where pixels `0…length − 1` fall between the grid's cells: the cell before, the one after, and how far along. */
export function spans(length: number, cells: number) {
  const k = cells / length;
  const before = new Int32Array(length);
  const after = new Int32Array(length);
  const along = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const g = Math.min(cells - 1, Math.max(0, (i + 0.5) * k - 0.5));
    before[i] = Math.floor(g);
    after[i] = Math.min(cells - 1, before[i] + 1);
    along[i] = g - before[i];
  }
  return { before, after, along };
}

/** Floats a cell keeps for the last step: the mask, the change to the low band (RGB) and the low band (RGB). */
export const KEPT = 7;

/**
 * Smooths the skin of `area` in `pixels`, in place: the low band evened out
 * by `smooth`, the texture kept at `texture` (1 keeps all of it). Pixels the
 * mask leaves out do not change. Bytes are rounded and clipped; levels
 * (floats, the GPU engine's) are not.
 */
export function* smoothSkinSteps(
  pixels: Pixels | LevelPixels,
  area: SkinArea,
  { smooth, texture }: SkinSettings,
): Steps<void> {
  if (smooth <= 0) return;
  const low = yield* onGrid(pixels, area.box, area.grid);
  yield;
  const kept = skinChanges(low, area, smooth);
  yield* applySkin(pixels, area, kept, texture);
}

/** The same, in one go. */
export const smoothSkin = (...of: Parameters<typeof smoothSkinSteps>): void =>
  finish(smoothSkinSteps(...of));

/**
 * What each cell of the grid does (`KEPT` floats each): from the low band
 * on the grid (the box averaged down onto it, R, G and B planes, blurred
 * here in place), its evened change at `smooth`.
 */
export function skinChanges(
  low: Float32Array[],
  { box, grid, mask, size }: SkinArea,
  smooth: number,
): Float32Array {
  const cell = box.width / grid.width;
  // The low band on the grid (the grid is finer than the split, so it holds it).
  for (const plane of low) {
    boxBlur(plane, grid.width, grid.height, (SPLIT * size) / cell, 1);
  }
  // The low band evened out: brightness (the guide that keeps the edges)
  // and color (red and blue less the brightness), each by its own spread.
  const count = grid.width * grid.height;
  const bright = new Float32Array(count);
  const red = new Float32Array(count);
  const blue = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    bright[i] = luma(low[0][i], low[1][i], low[2][i]);
    red[i] = low[0][i] - bright[i];
    blue[i] = low[2][i] - bright[i];
  }
  const [evenBright, evenRed, evenBlue] = guidedFilter(
    bright,
    [bright, red, blue],
    grid.width,
    grid.height,
    Math.max(1, Math.round((EVEN_RADIUS * size) / cell)),
    [EVEN_SPREAD ** 2, EVEN_COLOR_SPREAD ** 2, EVEN_COLOR_SPREAD ** 2],
  );
  const kept = new Float32Array(count * KEPT);
  for (let i = 0; i < count; i++) {
    const at = i * KEPT;
    const dy = evenBright[i] - bright[i];
    const dr = dy + evenRed[i] - red[i];
    const db = dy + evenBlue[i] - blue[i];
    kept[at] = mask[i] * smooth;
    kept[at + 1] = dr;
    kept[at + 2] = (dy - 0.299 * dr - 0.114 * db) / 0.587;
    kept[at + 3] = db;
    for (let c = 0; c < 3; c++) kept[at + 4 + c] = low[c][i];
  }
  return kept;
}

/**
 * At full size: each pixel of the box takes the evened low band (`kept`,
 * read between the grid's cells) and loses 1 − `texture` of its high band
 * (itself less the low band).
 */
function* applySkin(
  pixels: Pixels | LevelPixels,
  { box, grid }: SkinArea,
  kept: Float32Array,
  texture: number,
): Steps<void> {
  const columns = spans(box.width, grid.width);
  const rows = spans(box.height, grid.height);
  const lose = texture - 1;
  const { data } = pixels;
  for (let y = 0; y < box.height; y++) {
    if (!(y % ROWS)) yield;
    const top = rows.before[y] * grid.width;
    const bottom = rows.after[y] * grid.width;
    const v = rows.along[y];
    for (let x = 0; x < box.width; x++) {
      const u = columns.along[x];
      const a = (top + columns.before[x]) * KEPT;
      const b = (top + columns.after[x]) * KEPT;
      const c0 = (bottom + columns.before[x]) * KEPT;
      const d = (bottom + columns.after[x]) * KEPT;
      if (!kept[a] && !kept[b] && !kept[c0] && !kept[d]) continue;
      const wa = (1 - u) * (1 - v);
      const wb = u * (1 - v);
      const wc = (1 - u) * v;
      const wd = u * v;
      const m = kept[a] * wa + kept[b] * wb + kept[c0] * wc + kept[d] * wd;
      const at = ((box.y + y) * pixels.width + box.x + x) * 4;
      for (let c = 0; c < 3; c++) {
        const k = 1 + c;
        const shift =
          kept[a + k] * wa +
          kept[b + k] * wb +
          kept[c0 + k] * wc +
          kept[d + k] * wd;
        const lowAt =
          kept[a + k + 3] * wa +
          kept[b + k + 3] * wb +
          kept[c0 + k + 3] * wc +
          kept[d + k + 3] * wd;
        const value = data[at + c];
        data[at + c] = value + m * (shift + lose * (value - lowAt));
      }
    }
  }
}
