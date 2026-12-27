import { boxBlur } from '../core/box-blur';
import type { Steps } from '../selection/edging/plane';
import { boundsOf, clipBox, type PixelBox, type Pixels } from './pixels';
import {
  BLOCKS,
  CELLS,
  COARSE,
  type Cut,
  FINE,
  type Pieces,
  type Quilt,
} from './quilt';

/*
 * Lays the quilts `quilt.ts` chose over what a model drew, on the picture
 * at whatever size it is: each piece's own pixels, cut from its neighbours
 * along the seam that shows least, then the whole of it brought to the
 * model's light: what is coarser than the quilt keeps is the drawing's.
 */

/** Pixels of the picture laid at a time, a side. */
const TILE = 768;
/** How much of a piece's edge has to lie on something for a seam to be cut there. */
const MEETS = 0.3;

/** The least blur, in pixels, what a quilt adds is finer than: a smaller one would be none at all. */
const LEAST = 0.62;

/** A picture's box, three bytes a pixel. */
type Sheet = PixelBox & { data: Uint8ClampedArray };

/** The least noticed way down a `width` × `height` strip of differences: how many of each row's pixels stay the old. */
function seamDown(
  off: Float32Array,
  width: number,
  height: number,
  out: Int32Array,
) {
  for (let y = 1; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const above = row - width + x;
      let least = off[above];
      if (x > 0 && off[above - 1] < least) least = off[above - 1];
      if (x < width - 1 && off[above + 1] < least) least = off[above + 1];
      off[row + x] += least;
    }
  }
  let at = 0;
  const last = (height - 1) * width;
  for (let x = 1; x < width; x++) if (off[last + x] < off[last + at]) at = x;
  out[height - 1] = at;
  for (let y = height - 2; y >= 0; y--) {
    const row = y * width;
    let next = at;
    if (at > 0 && off[row + at - 1] < off[row + next]) next = at - 1;
    if (at < width - 1 && off[row + at + 1] < off[row + next]) next = at + 1;
    at = next;
    out[y] = at;
  }
}

/** Lays a quilt's pieces in `box`, the picture itself lying round the hole. */
function* laidIn(
  box: PixelBox,
  pieces: Pieces,
  { side }: Cut,
  picture: Pixels,
  hole: Uint8Array,
  drawn: Pixels,
): Steps<Sheet> {
  const { width, height, data } = picture;
  const sx = width / CELLS;
  const sy = height / CELLS;
  const wide = Math.min(width, Math.ceil(side * sx));
  const high = Math.min(height, Math.ceil(side * sy));
  const sheet: Sheet = {
    ...box,
    data: new Uint8ClampedArray(box.width * box.height * 3),
  };
  const lies = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    for (let x = 0; x < box.width; x++) {
      const at = from + x;
      const to = y * box.width + x;
      const source = hole[at] ? drawn.data : data;
      for (let c = 0; c < 3; c++) {
        sheet.data[to * 3 + c] = source[at * 4 + c];
      }
      lies[to] = hole[at] ? 0 : 1;
    }
  }
  yield;
  const halfWide = wide >> 1;
  const halfHigh = high >> 1;
  const down = new Float32Array(halfWide * high);
  const across = new Float32Array(halfHigh * wide);
  const stay = new Int32Array(high);
  const stayAbove = new Int32Array(wide);
  const place = (cell: number, scale: number, most: number) =>
    Math.min(Math.round(cell * scale), most);
  // Its light is told by a few of a piece's pixels a cell.
  const few = Math.max(1, Math.floor(Math.min(sx, sy) / 2));
  let since = 0;
  for (let i = 0; i < pieces.length; i += 4) {
    const x0 = place(pieces[i], sx, width - wide);
    const y0 = place(pieces[i + 1], sy, height - high);
    const fx = place(pieces[i + 2], sx, width - wide);
    const fy = place(pieces[i + 3], sy, height - high);
    // Where the piece lies: on the picture, and on the sheet.
    const on = y0 * width + x0;
    const from = fy * width + fx;
    const to = (y0 - box.y) * box.width + x0 - box.x;
    // Its light is that of what was drawn there.
    let [red, green, blue, count] = [0, 0, 0, 0];
    for (let y = 0; y < high; y += few) {
      for (let x = 0; x < wide; x += few) {
        const at = on + y * width + x;
        const under = hole[at] ? drawn.data : data;
        const a = at * 4;
        const b = (from + y * width + x) * 4;
        red += under[a] - data[b];
        green += under[a + 1] - data[b + 1];
        blue += under[a + 2] - data[b + 2];
        count++;
      }
    }
    red /= count;
    green /= count;
    blue /= count;
    /** How far what lies there is off the piece, squared; 0 where nothing does. */
    const offAt = (x: number, y: number) => {
      const at = to + y * box.width + x;
      if (!lies[at]) return 0;
      const b = (from + y * width + x) * 4;
      const c = at * 3;
      const r = data[b] + red - sheet.data[c];
      const g = data[b + 1] + green - sheet.data[c + 1];
      const l = data[b + 2] + blue - sheet.data[c + 2];
      return r * r + g * g + l * l;
    };
    let left = 0;
    for (let y = 0; y < high; y++) left += lies[to + y * box.width];
    let above = 0;
    for (let x = 0; x < wide; x++) above += lies[to + x];
    if (left > high * MEETS && halfWide > 1) {
      for (let y = 0; y < high; y++) {
        for (let x = 0; x < halfWide; x++) {
          down[y * halfWide + x] = offAt(x, y);
        }
      }
      seamDown(down, halfWide, high, stay);
    } else stay.fill(0);
    if (above > wide * MEETS && halfHigh > 1) {
      for (let y = 0; y < halfHigh; y++) {
        for (let x = 0; x < wide; x++) {
          across[x * halfHigh + y] = offAt(x, y);
        }
      }
      seamDown(across, halfHigh, wide, stayAbove);
    } else stayAbove.fill(0);
    for (let y = 0; y < high; y++) {
      const row = on + y * width;
      const line = to + y * box.width;
      const source = from + y * width;
      const start = stay[y];
      for (let x = 0; x < wide; x++) {
        const at = line + x;
        if (!hole[row + x]) continue;
        if (lies[at] && (x < start || y < stayAbove[x])) continue;
        lies[at] = 1;
        const b = (source + x) * 4;
        sheet.data[at * 3] = data[b] + red;
        sheet.data[at * 3 + 1] = data[b + 1] + green;
        sheet.data[at * 3 + 2] = data[b + 2] + blue;
      }
    }
    since += wide * high;
    if (since > 1 << 18) {
      since = 0;
      yield;
    }
  }
  return sheet;
}

/** How much of (x, y), in blocks, is the fine quilt's, 0–1: between the blocks' middles straight. */
function crispAt(crisp: ArrayLike<number>, x: number, y: number): number {
  const bx = Math.min(BLOCKS - 1, Math.max(0, x - 0.5));
  const by = Math.min(BLOCKS - 1, Math.max(0, y - 0.5));
  const x0 = Math.min(BLOCKS - 2, Math.floor(bx));
  const y0 = Math.min(BLOCKS - 2, Math.floor(by));
  const tx = bx - x0;
  const ty = by - y0;
  const at = y0 * BLOCKS + x0;
  const top = crisp[at] * (1 - tx) + crisp[at + 1] * tx;
  const low = crisp[at + BLOCKS] * (1 - tx) + crisp[at + BLOCKS + 1] * tx;
  return (top * (1 - ty) + low * ty) / 255;
}

/** Whether any of a quilt shows in `tile` of a picture: it has none where `crisp` is `none`. */
function showsIn(
  crisp: ArrayLike<number>,
  none: number,
  tile: PixelBox,
  { width, height }: Pixels,
): boolean {
  const first = (at: number, length: number) =>
    Math.max(0, Math.floor((at / length) * BLOCKS - 0.5));
  const last = (at: number, length: number) =>
    Math.min(BLOCKS - 1, Math.floor((at / length) * BLOCKS + 0.5));
  for (
    let y = first(tile.y, height);
    y <= last(tile.y + tile.height, height);
    y++
  ) {
    for (
      let x = first(tile.x, width);
      x <= last(tile.x + tile.width, width);
      x++
    ) {
      if (crisp[y * BLOCKS + x] !== none) return true;
    }
  }
  return false;
}

/**
 * `drawn` (what the model drew, at the size of `picture`) with the quilts'
 * texture in the hole (1 = fill), `amount` of it (0–1); drawn over.
 */
export function* laidSteps(
  { coarse, fine, crisp }: Quilt,
  picture: Pixels,
  hole: Uint8Array,
  drawn: Pixels,
  amount: number,
): Steps<Pixels> {
  const { width, height } = picture;
  const bounds = boundsOf(hole, width, height);
  if (!bounds || amount <= 0 || !(coarse.length + fine.length)) return drawn;
  const scale = Math.max(width, height) / CELLS;
  // As far as the blurs carry, and a whole piece.
  const reach = Math.ceil(Math.max(3 * COARSE.keeps, COARSE.side) * scale);
  const box = clipBox(
    {
      x: bounds.x - reach,
      y: bounds.y - reach,
      width: bounds.width + 2 * reach,
      height: bounds.height + 2 * reach,
    },
    width,
    height,
  );
  if (!box) return drawn;
  const quilts = [
    [coarse, COARSE],
    [fine, FINE],
  ] as const;
  const sheets: { sheet: Sheet; sigma: number; adds: boolean; none: number }[] =
    [];
  for (const [pieces, cut] of quilts) {
    sheets.push({
      sheet: yield* laidIn(box, pieces, cut, picture, hole, drawn),
      sigma: Math.max(cut.keeps * scale, LEAST),
      // The fine one only adds: nothing of the drawing gives way to it.
      adds: cut === FINE,
      none: cut.none,
    });
  }
  const across = Float32Array.from(
    { length: bounds.width },
    (_, x) => ((bounds.x + x + 0.5) / width) * BLOCKS,
  );
  // Each tile looks at the drawing round it, too: it stays till all are made.
  const made = new Uint8ClampedArray(bounds.width * bounds.height * 3);
  const line = new Float32Array(TILE * 3);
  for (let top = bounds.y; top < bounds.y + bounds.height; top += TILE) {
    for (let left = bounds.x; left < bounds.x + bounds.width; left += TILE) {
      const tile = {
        x: left,
        y: top,
        width: Math.min(TILE, bounds.x + bounds.width - left),
        height: Math.min(TILE, bounds.y + bounds.height - top),
      };
      const lights: { off: Float32Array; round: PixelBox; of: number }[] = [];
      for (const [of, { sheet, sigma, adds, none }] of sheets.entries()) {
        if (!showsIn(crisp, none, tile, picture)) continue;
        const far = Math.ceil(3 * sigma);
        const round = clipBox(
          {
            x: tile.x - far,
            y: tile.y - far,
            width: tile.width + 2 * far,
            height: tile.height + 2 * far,
          },
          width,
          height,
        ) as PixelBox;
        // What the quilt's light is off the drawing's by.
        const off = new Float32Array(round.width * round.height * 3);
        for (let y = 0; y < round.height; y++) {
          const row = (round.y + y) * width + round.x;
          const from =
            ((round.y + y - box.y) * box.width + round.x - box.x) * 3;
          const to = y * round.width * 3;
          for (let x = 0; x < round.width; x++) {
            if (adds) {
              for (let c = x * 3; c < x * 3 + 3; c++) {
                off[to + c] = -sheet.data[from + c];
              }
            } else if (hole[row + x]) {
              for (let c = 0; c < 3; c++) {
                off[to + x * 3 + c] =
                  drawn.data[(row + x) * 4 + c] - sheet.data[from + x * 3 + c];
              }
            }
          }
        }
        yield;
        boxBlur(off, round.width, round.height, sigma, 3);
        lights.push({ off, round, of });
        yield;
      }
      for (let y = 0; y < tile.height; y++) {
        const at = (tile.y + y) * width + tile.x;
        const down = ((tile.y + y + 0.5) / height) * BLOCKS;
        line.fill(0);
        for (const { off, round, of } of lights) {
          const { sheet, adds } = sheets[of];
          const light =
            ((tile.y + y - round.y) * round.width + tile.x - round.x) * 3;
          const from = ((tile.y + y - box.y) * box.width + tile.x - box.x) * 3;
          for (let x = 0; x < tile.width; x++) {
            if (!hole[at + x]) continue;
            const own = crispAt(crisp, across[tile.x - bounds.x + x], down);
            const share = adds ? own : 1 - own;
            if (!share) continue;
            for (let c = 0; c < 3; c++) {
              const under = adds ? drawn.data[(at + x) * 4 + c] : 0;
              const i = x * 3 + c;
              line[i] +=
                share * (under + sheet.data[from + i] + off[light + i]);
            }
          }
        }
        const to =
          ((tile.y + y - bounds.y) * bounds.width + tile.x - bounds.x) * 3;
        for (let i = 0; i < tile.width * 3; i++) made[to + i] = line[i];
      }
      yield;
    }
  }
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const at = (bounds.y + y) * width + bounds.x + x;
      if (!hole[at]) continue;
      const from = (y * bounds.width + x) * 3;
      for (let c = 0; c < 3; c++) {
        const was = drawn.data[at * 4 + c];
        drawn.data[at * 4 + c] = was + (made[from + c] - was) * amount;
      }
    }
  }
  return drawn;
}
