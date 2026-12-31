import {
  type MeshTriangles,
  meshBins,
} from '../../../core/paint/gradient-mesh';
import { type GatherPass, runGatherPass } from '../gather';
import { closePicture, type Picture } from '../picture';

/*
 * Worker only. A gradient mesh's triangles filled on the GPU as
 * `core/paint/gradient-mesh.ts`'s `fillMeshFloats` fills them on the CPU: each
 * pixel whose middle a triangle covers (the same barycentric weights and
 * the same allowance) takes its color there, mixed premultiplied and
 * straightened, the last triangle that covers it winning where the mesh
 * folds; then a pixel's worth past the edge takes its first covered
 * neighbour's color. Each pixel reads only its tile's triangles
 * (`meshBins`).
 */

/** The side of the tiles triangles are sorted into. */
const TILE = 16;
/** The most a table may hold for its places to be whole f32 numbers. */
const EXACT = 2 ** 24;
/** The most triangles one tile may have for each of its pixels to go through them on the GPU. */
const MOST_IN_A_TILE = 4096;

/**
 * Each pixel from its tile's triangles (`table` from 0: the tiles' starts,
 * then from `list` the triangles, from `positions` x, y per vertex, from
 * `colors` premultiplied RGBA per vertex, from `indices` three vertices
 * per triangle), the last that covers it; alpha −1 where none does.
 */
const MESH_FILL: GatherPass = {
  name: 'mesh fill',
  inputs: 0,
  values: ['columns', 'tile', 'list', 'positions', 'colors', 'indices'],
  table: true,
  code: /* wgsl */ `
fn corner(v: u32) -> vec2f {
  let at = u32(values.positions) + v * 2u;
  return vec2f(table[at], table[at + 1u]);
}
fn paint(v: u32) -> vec4f {
  let at = u32(values.colors) + v * 4u;
  return vec4f(table[at], table[at + 1u], table[at + 2u], table[at + 3u]);
}
fn pixel(p: vec2i) -> vec4f {
  let side = i32(values.tile);
  let t = u32((p.y / side) * i32(values.columns) + p.x / side);
  let first = u32(table[t]);
  let px = f32(p.x) + 0.5;
  let py = f32(p.y) + 0.5;
  for (var k = u32(table[t + 1u]); k > first; k--) {
    let at = u32(values.indices) + u32(table[u32(values.list) + k - 1u]) * 3u;
    let ia = u32(table[at]);
    let ib = u32(table[at + 1u]);
    let ic = u32(table[at + 2u]);
    let a = corner(ia);
    let b = corner(ib);
    let c = corner(ic);
    let area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    let wa = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
    let wb = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
    let wc = 1.0 - wa - wb;
    if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) { continue; }
    let mixed = paint(ia) * wa + paint(ib) * wb + paint(ic) * wc;
    let alpha = mixed.a;
    if (alpha > 0.0) { return vec4f(mixed.rgb / alpha, alpha); }
    return vec4f(0.0, 0.0, 0.0, alpha);
  }
  return vec4f(0.0, 0.0, 0.0, -1.0);
}
`,
};

/** A pixel no triangle covers takes its first covered neighbour's color, as `fillMeshInto` looks round it; clear if none. */
const MESH_EDGE: GatherPass = {
  name: 'mesh edge',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let own = load0(p);
  if (own.a > -0.5) { return own; }
  var around = array<vec2i, 8>(
    vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1),
    vec2i(-1, -1), vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1),
  );
  for (var k = 0; k < 8; k++) {
    let q = p + around[k];
    if (!has0(q)) { continue; }
    let next = load0(q);
    if (next.a > -0.5) { return next; }
  }
  return vec4f(0.0);
}
`,
};

/**
 * What the fill pass is given for `triangles` over a `width` × `height`
 * box: its numbers and its table; null when the table is too big for its
 * places to be whole f32 numbers, or a tile has too many triangles to go
 * through for each pixel (a mesh folded on itself many times).
 */
export function meshFillInputs(
  triangles: MeshTriangles,
  width: number,
  height: number,
) {
  const bins = meshBins(triangles, width, height, TILE);
  for (let t = 0; t + 1 < bins.starts.length; t++) {
    if (bins.starts[t + 1] - bins.starts[t] > MOST_IN_A_TILE) return null;
  }
  const { positions, colors, indices } = triangles;
  const list = bins.starts.length;
  const positionsAt = list + bins.list.length;
  const colorsAt = positionsAt + positions.length;
  const indicesAt = colorsAt + colors.length;
  const size = indicesAt + indices.length;
  if (size >= EXACT) return null;
  const table = new Float32Array(size);
  table.set(bins.starts, 0);
  table.set(bins.list, list);
  table.set(positions, positionsAt);
  table.set(colors, colorsAt);
  table.set(indices, indicesAt);
  return {
    values: {
      columns: bins.columns,
      tile: TILE,
      list,
      positions: positionsAt,
      colors: colorsAt,
      indices: indicesAt,
    },
    table,
  };
}

/**
 * The triangles filled into a new `width` × `height` picture (straight
 * RGBA), as `fillMeshFloats` fills them; null when the pass can't take
 * them (`meshFillInputs`) and the CPU fills them.
 */
export function meshFillPicture(
  device: GPUDevice,
  triangles: MeshTriangles,
  width: number,
  height: number,
): Picture | null {
  const inputs = meshFillInputs(triangles, width, height);
  if (!inputs) return null;
  const covered = runGatherPass(
    device,
    MESH_FILL,
    [],
    width,
    height,
    inputs.values,
    inputs.table,
  );
  const filled = runGatherPass(device, MESH_EDGE, [covered], width, height);
  closePicture(device, covered);
  return filled;
}
