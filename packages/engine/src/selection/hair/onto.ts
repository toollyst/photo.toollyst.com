import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import { Cells } from '../edging/cells';
import { linesFor, ontoNoisyPixels } from '../edging/guided';
import type { NoiseTable } from '../edging/noise';
import type { PixelBlocks } from '../edging/pixels';
import { byte, type Steps } from '../edging/plane';
import { quietReach } from '../edging/quiet';
import { EPS } from '../edging/radius';
import { hullOf } from '../edging/rows';
import { UNSURE } from './trimap';

/*
 * What a model said of the cells of a large picture, put on its pixels: a
 * strand is thinner than a cell, and the colors there say where in it the
 * strand goes (the color guided filter, `edging/guided.ts`). Where all the
 * cells round say the same there is nothing to tell apart, and it is as it
 * was said, between them.
 */

/** Cells round each its colors are fitted in. */
const REACH = 2;
/** What the cells round one may differ by and still say the same, of 255. */
const SAME = 5;
/** Pixels a side worked out at once: as the picture is read. */
const TILE = 512;

/** The cells of a mask with one round them (`REACH` far) that says something else. */
function lively(alpha: Uint8Array, { width, height }: Size): Uint8Array {
  const least = new Uint8Array(alpha.length);
  const most = new Uint8Array(alpha.length);
  const out = new Uint8Array(alpha.length);
  for (let y = 0, p = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++, p++) {
      let [low, high] = [255, 0];
      const end = Math.min(width - 1, x + REACH);
      for (let u = Math.max(0, x - REACH); u <= end; u++) {
        const value = alpha[row + u];
        if (value < low) low = value;
        if (value > high) high = value;
      }
      least[p] = low;
      most[p] = high;
    }
  }
  for (let y = 0, p = 0; y < height; y++) {
    const from = Math.max(0, y - REACH) * width;
    const end = Math.min(height - 1, y + REACH) * width;
    for (let x = 0; x < width; x++, p++) {
      let [low, high] = [255, 0];
      for (let row = from; row <= end; row += width) {
        low = Math.min(low, least[row + x]);
        high = Math.max(high, most[row + x]);
      }
      out[p] = Number(high - low > SAME);
    }
  }
  return out;
}

/** Reads a mask of cells between their middles, at the pixels of a picture. */
function between(alpha: Uint8Array, { width, height }: Size, cell: number) {
  const near = (at: number, cells: number) => {
    const place = Math.min(cells - 1, Math.max(0, (at + 0.5) / cell - 0.5));
    const least = Math.floor(place);
    return [least, Math.min(cells - 1, least + 1), place - least];
  };
  return (x: number, y: number) => {
    const [left, right, u] = near(x, width);
    const [top, bottom, v] = near(y, height);
    const upper = alpha[top * width + left] * (1 - u);
    const lower = alpha[bottom * width + left] * (1 - u);
    return (
      (upper + alpha[top * width + right] * u) * (1 - v) +
      (lower + alpha[bottom * width + right] * u) * v
    );
  };
}

/**
 * `alpha`, a byte a cell of `cell` pixels a side, on the pixels of the
 * picture those were read from, where `asked` (a trimap of the cells) was
 * unsure, and as that says where it wasn't: a byte a pixel, a tile at a time. `noise`: the
 * picture's, not to be taken for any of the thing.
 */
export function* ontoPicture(
  alpha: Uint8Array,
  asked: Uint8Array,
  cell: number,
  pixels: PixelBlocks,
  noise: NoiseTable | null,
): Steps<Uint8Array> {
  const { size } = pixels;
  const out = new Uint8Array(size.width * size.height);
  const cells = new Cells(
    pixels,
    (left, top, width, height, into) => {
      for (let j = 0, p = 0; j < height; j++) {
        const row = Math.floor((top + j) / cell) * across;
        for (let i = 0; i < width; i++, p++) {
          into[p] = alpha[row + Math.floor((left + i) / cell)];
        }
      }
    },
    cell,
  );
  const { across, down } = cells;
  const differ = lively(alpha, { width: across, height: down });
  const said = between(alpha, { width: across, height: down }, cell);
  const room = noise ? quietReach(cell) : 0;
  const where = new Uint8Array(TILE * TILE);
  const found = new Uint8Array(TILE * TILE);
  for (let y = 0; y < size.height; y += TILE) {
    cells.forgetOver(Math.floor((y - room) / cell) - 2 * REACH - 2);
    for (let x = 0; x < size.width; x += TILE) {
      const box: PixelBox = {
        x,
        y,
        width: Math.min(TILE, size.width - x),
        height: Math.min(TILE, size.height - y),
      };
      let fits = false;
      for (let j = 0, p = 0; j < box.height; j++) {
        const row = Math.floor((y + j) / cell) * across;
        for (let i = 0; i < box.width; i++, p++) {
          const at = row + Math.floor((x + i) / cell);
          where[p] = 0;
          const to = (y + j) * size.width + x + i;
          if (asked[at] !== UNSURE) {
            out[to] = asked[at];
            continue;
          }
          out[to] = differ[at] ? byte(said(x + i, y + j)) : alpha[at];
          if (!differ[at]) continue;
          where[p] = 255;
          fits = true;
        }
      }
      if (!fits) continue;
      const lines = linesFor(cells, box, REACH, EPS, room);
      ontoNoisyPixels(
        lines,
        cells,
        pixels,
        noise,
        box,
        where,
        found,
        hullOf(where, box),
      );
      for (let j = 0, p = 0; j < box.height; j++) {
        let at = (y + j) * size.width + x;
        for (let i = 0; i < box.width; i++, p++, at++) {
          if (!where[p]) continue;
          out[at] = byte(out[at] + ((found[p] - out[at]) * where[p]) / 255);
        }
      }
      yield;
    }
  }
  return out;
}
