import {
  gridCells,
  KEPT,
  type SkinArea,
  type SkinSettings,
  skinChanges,
  spans,
} from '../../retouch/skin';
import { type GatherPass, runGatherPass } from './gather';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, floatsOf, type Picture } from './picture';

/*
 * Worker only. Skin smoothed on the GPU as `retouch/skin.ts`'s
 * `smoothSkin` smooths it, on unrounded levels: the skin's box averaged
 * down onto its grid here (the cells `gridCells` gives each pixel), the
 * grid read back (small: the face is a few hundred cells tall) and evened
 * on the CPU by the same code (`skinChanges`), then each pixel of the box
 * takes its cell's change here, read between cells where `spans` says.
 * The box's pixels never leave the GPU.
 */

/**
 * The box averaged down onto the grid: each cell's pixels (columns from
 * `table`, rows from `table` after the columns' `gw + 1` starts) summed in
 * levels (0–255) row by row and divided by how many, as `onGrid` sums.
 */
const SKIN_GRID: GatherPass = {
  name: 'skin grid',
  inputs: 1,
  values: ['bx', 'by', 'gw'],
  table: true,
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let rows = u32(values.gw) + 1u;
  let x0 = u32(table[p.x]);
  let x1 = u32(table[p.x + 1]);
  let y0 = u32(table[rows + u32(p.y)]);
  let y1 = u32(table[rows + u32(p.y) + 1u]);
  let corner = vec2i(i32(values.bx), i32(values.by));
  var sum = vec3f(0.0);
  for (var y = y0; y < y1; y++) {
    for (var x = x0; x < x1; x++) {
      sum += load0(corner + vec2i(i32(x), i32(y))).rgb * 255.0;
    }
  }
  let n = f32((x1 - x0) * (y1 - y0));
  return vec4f(sum / max(n, 1.0), 1.0);
}
`,
};

/**
 * Each pixel of the box (corner `bx`, `by`, `bw` × `bh`) with its cells'
 * change (`kept`, `KEPT` floats a cell, from 0 in `table`) read between
 * them (the columns' cells before, after and how far along from `cols`,
 * the rows' from `rows`), as `applySkin` takes it; the rest kept.
 */
const SKIN_APPLY: PixelPass = {
  name: 'skin apply',
  values: ['bx', 'by', 'bw', 'bh', 'gw', 'cols', 'rows', 'lose'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let x = i32(here.x) - i32(values.bx);
  let y = i32(here.y) - i32(values.by);
  let bw = u32(values.bw);
  let bh = u32(values.bh);
  if (x < 0 || y < 0 || u32(x) >= bw || u32(y) >= bh) { return color; }
  let cols = u32(values.cols) + u32(x);
  let rows = u32(values.rows) + u32(y);
  let gw = u32(values.gw);
  let left = u32(table[cols]);
  let right = u32(table[cols + bw]);
  let u = table[cols + 2u * bw];
  let top = u32(table[rows]) * gw;
  let bottom = u32(table[rows + bh]) * gw;
  let v = table[rows + 2u * bh];
  let a = (top + left) * ${KEPT}u;
  let b = (top + right) * ${KEPT}u;
  let c = (bottom + left) * ${KEPT}u;
  let d = (bottom + right) * ${KEPT}u;
  if (table[a] == 0.0 && table[b] == 0.0 && table[c] == 0.0 && table[d] == 0.0) {
    return color;
  }
  let wa = (1.0 - u) * (1.0 - v);
  let wb = u * (1.0 - v);
  let wc = (1.0 - u) * v;
  let wd = u * v;
  let m = table[a] * wa + table[b] * wb + table[c] * wc + table[d] * wd;
  var out = color;
  for (var k = 1u; k < 4u; k++) {
    let shift = table[a + k] * wa + table[b + k] * wb + table[c + k] * wc + table[d + k] * wd;
    let low = table[a + k + 3u] * wa + table[b + k + 3u] * wb +
      table[c + k + 3u] * wc + table[d + k + 3u] * wd;
    let value = color[k - 1u] * 255.0;
    out[k - 1u] = (value + m * (shift + values.lose * (value - low))) / 255.0;
  }
  return out;
}
`,
};

/** Where each cell's pixels start along one way, one more for the end: from the cell each pixel goes to. */
function cellStarts(
  cells: Int32Array,
  count: number,
  out: Float32Array,
  at: number,
) {
  for (let i = 0; i < cells.length; i++) out[at + cells[i] + 1]++;
  for (let i = 0; i < count; i++) out[at + i + 1] += out[at + i];
}

/**
 * The grid pass's table for `area`: where each column of cells starts in
 * the box, one more for the end, then the same for the rows.
 */
export function skinGridTable({ box, grid }: SkinArea): Float32Array {
  const cells = gridCells(box, grid);
  const starts = new Float32Array(grid.width + grid.height + 2);
  cellStarts(cells.columns, grid.width, starts, 0);
  cellStarts(cells.rows, grid.height, starts, grid.width + 1);
  return starts;
}

/**
 * What the apply pass is given: its numbers and its table (the cells'
 * change, `kept`, then the box's columns' cells before, after and how far
 * along, then its rows').
 */
export function skinApplyInputs(
  { box, grid }: SkinArea,
  kept: Float32Array,
  texture: number,
) {
  const columns = spans(box.width, grid.width);
  const rows = spans(box.height, grid.height);
  const cols = kept.length;
  const rowsAt = cols + box.width * 3;
  const table = new Float32Array(rowsAt + box.height * 3);
  table.set(kept, 0);
  table.set(columns.before, cols);
  table.set(columns.after, cols + box.width);
  table.set(columns.along, cols + box.width * 2);
  table.set(rows.before, rowsAt);
  table.set(rows.after, rowsAt + box.height);
  table.set(rows.along, rowsAt + box.height * 2);
  return {
    values: {
      bx: box.x,
      by: box.y,
      bw: box.width,
      bh: box.height,
      gw: grid.width,
      cols,
      rows: rowsAt,
      lose: texture - 1,
    },
    table,
  };
}

/**
 * `picture` with the skin of `area` smoothed (`smoothSkin`'s settings),
 * as a new picture.
 */
export async function smoothedSkinPicture(
  device: GPUDevice,
  picture: Picture,
  area: SkinArea,
  { smooth, texture }: SkinSettings,
): Promise<Picture> {
  const { box, grid } = area;
  const sums = runGatherPass(
    device,
    SKIN_GRID,
    [picture],
    grid.width,
    grid.height,
    { bx: box.x, by: box.y, gw: grid.width },
    skinGridTable(area),
  );
  const floats = await floatsOf(device, sums);
  closePicture(device, sums);
  const count = grid.width * grid.height;
  const low = [0, 1, 2].map((c) => {
    const plane = new Float32Array(count);
    for (let i = 0; i < count; i++) plane[i] = floats[i * 4 + c];
    return plane;
  });
  const { values, table } = skinApplyInputs(
    area,
    skinChanges(low, area, smooth),
    texture,
  );
  return runPixelPass(device, SKIN_APPLY, picture, values, table);
}
