import { boxBlur } from '../core/pixels/box-blur';
import type { Steps } from '../selection/edging/plane';
import { clipBox, type PixelBox, type Pixels } from './pixels';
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

/** Pixels of the picture laid at a time, a side; where a cell is large, a tile reads far round itself. */
const TILE = 256;
const LARGER = 384;
/** Pixels gone through before room is given to what waits: some milliseconds. */
const MANY = 1 << 17;
/** A blur of so many pixels is told from means of as many: smooth as it is, it is the same, and many times sooner. */
const COARSER = 1.5;
/** Pixels a cell from which a seam is looked for at every other pixel. */
const LARGE = 4;
/** How wide one piece fades into what lies there along a seam, and at its far edges, in cells. */
const FADE = 0.5;
const ENDS = 1;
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

/** Where a seam is at a pixel along it, looked for at `every` few: straight from one to the next. */
function seamAt(seam: Int32Array, at: number, every: number): number {
  if (every === 1) return seam[at];
  const i = (at / every) | 0;
  const next = seam[Math.min(seam.length - 1, i + 1)];
  return seam[i] * every + (next - seam[i]) * (at % every);
}

/** Whether what waits is let in after row `y` of rows so `wide`. */
const rests = (y: number, wide: number) =>
  y % Math.max(1, Math.floor(MANY / wide)) === 0;

/** A copy, a part at a time. */
function* copied<Bytes extends Uint8Array | Uint8ClampedArray>(
  from: Bytes,
): Steps<Bytes> {
  const out = new (from.constructor as new (length: number) => Bytes)(
    from.length,
  );
  const part = MANY * 32;
  for (let at = 0; at < from.length; at += part) {
    out.set(from.subarray(at, at + part), at);
    yield;
  }
  return out;
}

/** The box round the hole (1), a part of the rows at a time; null without one. */
function* boundsIn(
  hole: Uint8Array,
  width: number,
  height: number,
): Steps<PixelBox | null> {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    const row = hole.subarray(y * width, (y + 1) * width);
    const first = row.indexOf(1);
    if (first >= 0) {
      left = Math.min(left, first);
      right = Math.max(right, row.lastIndexOf(1));
      top = Math.min(top, y);
      bottom = y;
    }
    if (rests(y, width)) yield;
  }
  if (bottom < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** What a quilt is laid on: the drawing in the hole, the picture round it, and where that is (1). */
type Ground = { sheet: Sheet; lies: Uint8Array };

function* groundIn(
  box: PixelBox,
  { width, data }: Pixels,
  hole: Uint8Array,
  drawn: Pixels,
): Steps<Ground> {
  const sheet = new Uint8ClampedArray(box.width * box.height * 3);
  yield;
  const lies = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    for (let x = 0; x < box.width; x++) {
      const at = from + x;
      const to = y * box.width + x;
      const source = hole[at] ? drawn.data : data;
      for (let c = 0; c < 3; c++) sheet[to * 3 + c] = source[at * 4 + c];
      lies[to] = hole[at] ? 0 : 1;
    }
    if (rests(y, box.width)) yield;
  }
  yield;
  return { sheet: { ...box, data: sheet }, lies };
}

/** Lays a quilt's pieces on the `ground`. */
function* laidIn(
  ground: Ground,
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
  const box = ground.sheet;
  const sheet: Sheet = { ...box, data: yield* copied(box.data) };
  const lies = yield* copied(ground.lies);
  const halfWide = wide >> 1;
  const halfHigh = high >> 1;
  const every = Math.min(sx, sy) >= LARGE ? 2 : 1;
  const [seamWide, seamHigh] = [halfWide, halfHigh].map((n) =>
    Math.ceil(n / every),
  );
  const [longWide, longHigh] = [wide, high].map((n) => Math.ceil(n / every));
  const down = new Float32Array(seamWide * longHigh);
  const across = new Float32Array(seamHigh * longWide);
  const stay = new Int32Array(longHigh);
  const stayAbove = new Int32Array(longWide);
  const startAbove = new Float32Array(wide);
  const [fade, ends] = [FADE, ENDS].map((cells) =>
    Math.max(1, cells * Math.min(sx, sy)),
  );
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
    if (left > high * MEETS && seamWide > 1) {
      for (let y = 0; y < longHigh; y++) {
        for (let x = 0; x < seamWide; x++) {
          down[y * seamWide + x] = offAt(x * every, y * every);
        }
      }
      seamDown(down, seamWide, longHigh, stay);
    } else stay.fill(0);
    if (above > wide * MEETS && seamHigh > 1) {
      for (let y = 0; y < seamHigh; y++) {
        for (let x = 0; x < longWide; x++) {
          across[x * seamHigh + y] = offAt(x * every, y * every);
        }
      }
      seamDown(across, seamHigh, longWide, stayAbove);
    } else stayAbove.fill(0);
    for (let x = 0; x < wide; x++) startAbove[x] = seamAt(stayAbove, x, every);
    for (let y = 0; y < high; y++) {
      const row = on + y * width;
      const line = to + y * box.width;
      const source = from + y * width;
      const start = seamAt(stay, y, every);
      for (let x = 0; x < wide; x++) {
        const at = line + x;
        if (!hole[row + x]) continue;
        // How far past both seams it is, half way in on them; and nothing
        // is left of it at its far edges, where what lies there goes on.
        const past = Math.min(
          Math.min(x - start, y - startAbove[x]) / fade + 0.5,
          Math.min(wide - x, high - y) / ends,
        );
        if (lies[at] && past <= 0) continue;
        const b = (source + x) * 4;
        const c = at * 3;
        if (lies[at] && past < 1) {
          const under = 1 - past;
          sheet.data[c] = sheet.data[c] * under + (data[b] + red) * past;
          sheet.data[c + 1] =
            sheet.data[c + 1] * under + (data[b + 1] + green) * past;
          sheet.data[c + 2] =
            sheet.data[c + 2] * under + (data[b + 2] + blue) * past;
          continue;
        }
        lies[at] = 1;
        sheet.data[c] = data[b] + red;
        sheet.data[c + 1] = data[b + 1] + green;
        sheet.data[c + 2] = data[b + 2] + blue;
      }
    }
    since += wide * high;
    if (since > MANY) {
      since = 0;
      yield;
    }
  }
  return sheet;
}

/** How much of a row of pixels at `y` (in blocks) is the fine quilt's, 0–1, by where each is across: between the blocks' middles straight. */
function crispRow(
  crisp: ArrayLike<number>,
  across: Float32Array,
  y: number,
  out: Float32Array,
) {
  const by = Math.min(BLOCKS - 1, Math.max(0, y - 0.5));
  const y0 = Math.min(BLOCKS - 2, Math.floor(by));
  const ty = by - y0;
  for (let i = 0; i < across.length; i++) {
    const bx = Math.min(BLOCKS - 1, Math.max(0, across[i] - 0.5));
    const x0 = Math.min(BLOCKS - 2, bx | 0);
    const tx = bx - x0;
    const at = y0 * BLOCKS + x0;
    const top = crisp[at] * (1 - tx) + crisp[at + 1] * tx;
    const low = crisp[at + BLOCKS] * (1 - tx) + crisp[at + BLOCKS + 1] * tx;
    out[i] = (top * (1 - ty) + low * ty) / 255;
  }
}

/** A box's values, `each` pixels a cell, from a corner on a whole cell of the picture. */
type Light = {
  off: Float32Array;
  each: number;
  /** The corner, in cells. */
  left: number;
  top: number;
  wide: number;
  high: number;
};

/**
 * What a quilt's light in `tile` is off by, smoothed by `sigma` pixels:
 * the drawing's less its own in the hole, or its own alone (`adds`).
 */
function lightOf(
  { sheet, sigma, adds }: { sheet: Sheet; sigma: number; adds: boolean },
  tile: PixelBox,
  { width, height }: Pixels,
  hole: Uint8Array,
  drawn: Pixels,
): Light {
  const each = Math.max(1, Math.floor(sigma / COARSER));
  const far = Math.ceil(3 * sigma) + each;
  const left = Math.max(0, Math.floor((tile.x - far) / each));
  const top = Math.max(0, Math.floor((tile.y - far) / each));
  const right = Math.min(width, tile.x + tile.width + far);
  const bottom = Math.min(height, tile.y + tile.height + far);
  const wide = Math.ceil(right / each) - left;
  const high = Math.ceil(bottom / each) - top;
  const off = new Float32Array(wide * high * 3);
  const cells = new Int32Array(right - left * each);
  for (let x = 0; x < cells.length; x++) cells[x] = ((x / each) | 0) * 3;
  for (let y = top * each; y < bottom; y++) {
    const row = y * width + left * each;
    const from = ((y - sheet.y) * sheet.width + left * each - sheet.x) * 3;
    const to = (((y / each) | 0) - top) * wide * 3;
    for (let x = 0; x < cells.length; x++) {
      const cell = to + cells[x];
      const at = from + x * 3;
      if (adds) {
        off[cell] -= sheet.data[at];
        off[cell + 1] -= sheet.data[at + 1];
        off[cell + 2] -= sheet.data[at + 2];
      } else if (hole[row + x]) {
        const under = (row + x) * 4;
        off[cell] += drawn.data[under] - sheet.data[at];
        off[cell + 1] += drawn.data[under + 1] - sheet.data[at + 1];
        off[cell + 2] += drawn.data[under + 2] - sheet.data[at + 2];
      }
    }
  }
  if (each > 1) {
    for (let j = 0; j < high; j++) {
      const rows = Math.min(bottom, (top + j + 1) * each) - (top + j) * each;
      for (let i = 0; i < wide; i++) {
        const columns =
          Math.min(right, (left + i + 1) * each) - (left + i) * each;
        const at = (j * wide + i) * 3;
        for (let c = at; c < at + 3; c++) off[c] /= rows * columns;
      }
    }
  }
  // Means of `each` pixels, and going straight from one to the next, blur too.
  const rest = Math.sqrt(sigma ** 2 - (each > 1 ? each ** 2 / 4 : 0)) / each;
  boxBlur(off, wide, high, rest, 3);
  return { off, each, left, top, wide, high };
}

/** A row of a light at `y` of the picture, three numbers a cell. */
function lightRow(
  { off, each, top, wide, high }: Light,
  y: number,
  out: Float32Array,
) {
  const at = Math.min(high - 1, Math.max(0, (y + 0.5) / each - 0.5 - top));
  const above = Math.min(high - 1, at | 0);
  const below = Math.min(high - 1, above + 1);
  const t = at - above;
  for (let i = 0; i < wide * 3; i++) {
    out[i] =
      off[above * wide * 3 + i] * (1 - t) + off[below * wide * 3 + i] * t;
  }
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
  if (amount <= 0 || !(coarse.length + fine.length)) return drawn;
  const bounds = yield* boundsIn(hole, width, height);
  if (!bounds) return drawn;
  const scale = Math.max(width, height) / CELLS;
  const side = scale < LARGE ? TILE : LARGER;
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
  const ground = yield* groundIn(box, picture, hole, drawn);
  for (const [pieces, cut] of quilts) {
    if (!showsIn(crisp, cut.none, bounds, picture)) continue;
    sheets.push({
      sheet: yield* laidIn(ground, pieces, cut, picture, hole, drawn),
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
  const line = new Float32Array(side * 3);
  const crisps = new Float32Array(side);
  for (let top = bounds.y; top < bounds.y + bounds.height; top += side) {
    for (let left = bounds.x; left < bounds.x + bounds.width; left += side) {
      const tile = {
        x: left,
        y: top,
        width: Math.min(side, bounds.x + bounds.width - left),
        height: Math.min(side, bounds.y + bounds.height - top),
      };
      const lights: { light: Light; row: Float32Array; of: number }[] = [];
      for (const [of, sheet] of sheets.entries()) {
        if (!showsIn(crisp, sheet.none, tile, picture)) continue;
        const light = lightOf(sheet, tile, picture, hole, drawn);
        lights.push({ light, row: new Float32Array(light.wide * 3), of });
        yield;
      }
      const blocks = across.subarray(
        tile.x - bounds.x,
        tile.x - bounds.x + tile.width,
      );
      for (let y = 0; y < tile.height; y++) {
        const at = (tile.y + y) * width + tile.x;
        crispRow(crisp, blocks, ((tile.y + y + 0.5) / height) * BLOCKS, crisps);
        line.fill(0);
        for (const { light, row, of } of lights) {
          const { sheet, adds } = sheets[of];
          const { each, left: first, wide } = light;
          lightRow(light, tile.y + y, row);
          const from = ((tile.y + y - box.y) * box.width + tile.x - box.x) * 3;
          for (let x = 0; x < tile.width; x++) {
            if (!hole[at + x]) continue;
            const share = adds ? crisps[x] : 1 - crisps[x];
            if (!share) continue;
            const cell = Math.max(0, (tile.x + x + 0.5) / each - 0.5 - first);
            const before = Math.min(wide - 1, cell | 0);
            const t = cell - before;
            const a = before * 3;
            const b = Math.min(wide - 1, before + 1) * 3;
            const under = (at + x) * 4;
            const i = x * 3;
            for (let c = 0; c < 3; c++) {
              line[i + c] +=
                share *
                ((adds ? drawn.data[under + c] : 0) +
                  sheet.data[from + i + c] +
                  row[a + c] * (1 - t) +
                  row[b + c] * t);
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
    if (rests(y, bounds.width)) yield;
  }
  return drawn;
}
