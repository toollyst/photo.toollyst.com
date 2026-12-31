import {
  EXTRUDE_COLOR,
  EXTRUDE_KEPT,
  type ExtrudeSettings,
  type ExtrudeTiles,
} from '../../filters/extrude';
import { BUFFER } from '../../render/gpu/flags';
import { WGSL_F64, wgslDouble } from '../../render/gpu/math/f64';

/*
 * Worker only. Extrude's map (`filters/extrude.ts`) worked out on the GPU,
 * to the bit: the codes `extrudeMap` gives, a pixel a thread. A raised
 * block covers what lies between its tile and the tile scaled out from
 * the middle, so the tiles that may show at a pixel lie on the short line
 * from it toward the middle; of those that paint it, the one painted
 * last shows, and of its faces the last painted.
 *
 * Floats decide almost every pixel: each face's edges are measured from
 * the pixel's middle (errors of 1/100 000 of a pixel), and a face the
 * pixel is clearly in or out of decides. A pixel that lies within
 * `MARGIN` of an edge that matters, or of a step of a face's picture, is
 * worked out again as the painter works it, in doubles (`f64.ts`): the
 * same sums in the same order, the same rounding. Those few go on a list
 * a second pass works through, so the rest never wait on them; any the
 * list has no room for, a last pass finds by their mark. The order the
 * tiles are painted in is compared exactly: heights by their doubles,
 * distances from the middle as whole numbers.
 */

/** A code no pixel shows: the pixel is worked out in doubles. */
const DOUBT = 0xffffffff;
/** Pixels the second pass takes from the list; past it, the last pass. */
const LISTED = 1 << 22;
/** Bytes ahead of the list's items: its count and padding. */
const LIST_HEAD = 16;

/** What the passes share: their bindings, a tile, the order of painting. */
const WGSL_TILES = /* wgsl */ `
${WGSL_F64}

struct Info {
  width: u32, height: u32, size: u32, columns: u32,
  rows: u32, pyramids: u32, solid: u32, most: u32,
  cx: f32, cy: f32, eye: f32, nearest: f32,
  cxd: vec2u, cyd: vec2u,
  eyed: vec2u, whole: u32, pad: u32,
}
struct List { count: atomic<u32>, pad0: u32, pad1: u32, pad2: u32, items: array<u32> }

@group(0) @binding(0) var<uniform> info: Info;
// A tile: its height as a float, as a double (high word, low word), 1 if flat.
@group(0) @binding(1) var<storage, read> tiles: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> shows: array<u32>;
@group(0) @binding(3) var<storage, read_write> list: List;
// The second pass's workgroups, worked out by the count pass (its own group:
// a buffer can't be read for a dispatch while it is bound to be written).
@group(1) @binding(0) var<storage, read_write> dispatch: array<u32, 3>;

const KEPT = ${EXTRUDE_KEPT}u;
const COLOR = ${EXTRUDE_COLOR}u;
const DOUBT = ${DOUBT}u;
// How near an edge (in pixels) a pixel's middle must be for floats to leave it to doubles.
const MARGIN = 5e-4;
// How much more of the line the walk takes in: never fewer tiles than the painter's.
const SLACK = 1e-2;
const OUT = 0u;
const IN = 1u;
const UNSURE = 2u;
const HALF = ${wgslDouble(0.5)};
const ONE = ${wgslDouble(1)};

// The faces' lights (filters/extrude.ts): blocks' sides, pyramids' faces.
var<private> SIDE_LIGHTS = array<u32, 4>(4u, 5u, 6u, 2u);
var<private> PYRAMID_LIGHTS = array<u32, 4>(1u, 2u, 3u, 0u);

struct Tile { x: i32, y: i32, w: i32, h: i32, at: u32 }

fn tile_of(at: u32) -> Tile {
  let x = i32((at % info.columns) * info.size);
  let y = i32((at / info.columns) * info.size);
  return Tile(
    x,
    y,
    min(i32(info.size), i32(info.width) - x),
    min(i32(info.size), i32(info.height) - y),
    at,
  );
}

// 32 bits by 32, all 64 of the product.
fn mul_wide(a: u32, b: u32) -> vec2u {
  let a0 = a & 0xffffu;
  let a1 = a >> 16u;
  let b0 = b & 0xffffu;
  let b1 = b >> 16u;
  let p00 = a0 * b0;
  let p01 = a0 * b1;
  let p10 = a1 * b0;
  let mid = (p00 >> 16u) + (p01 & 0xffffu) + (p10 & 0xffffu);
  return vec2u(
    a1 * b1 + (p01 >> 16u) + (p10 >> 16u) + (mid >> 16u),
    (p00 & 0xffffu) | (mid << 16u),
  );
}

// What orders the painting: the height, twice the distance of the tile's
// middle from the picture's squared (whole numbers, ordered as the
// painter's Math.hypot), the tile's index.
struct Key { rise: vec2u, spread: vec2u, at: u32 }

fn key_of(t: Tile, rise: vec2u) -> Key {
  let a = u32(abs(2 * t.x + t.w - i32(info.width)));
  let b = u32(abs(2 * t.y + t.h - i32(info.height)));
  return Key(rise, u64_add(mul_wide(a, a), mul_wide(b, b)), t.at);
}

// Whether the tile of \`a\` is painted after that of \`b\`: higher, then nearer the middle, then later.
fn after(a: Key, b: Key) -> bool {
  if (d_less(b.rise, a.rise)) { return true; }
  if (d_less(a.rise, b.rise)) { return false; }
  if (u64_less(a.spread, b.spread)) { return true; }
  if (u64_less(b.spread, a.spread)) { return false; }
  return a.at > b.at;
}
`;

/** What a tile paints a pixel, in floats (`paints_f`). */
const WGSL_FLOATS = /* wgsl */ `
fn cross2(a: vec2f, b: vec2f) -> f32 { return a.x * b.y - a.y * b.x; }

// A convex polygon, its corners \`a\` measured from the pixel's middle and
// its edges \`e\` (from each corner to the next), turning as \`turn\`'s sign:
// whether the middle is in it, out of it, or too near an edge to say.
fn polygon_f(corners: array<vec2f, 4>, edges: array<vec2f, 4>, n: u32, turn: f32) -> u32 {
  var a = corners;
  var e = edges;
  var lowest = 1e30;
  var highest = -1e30;
  for (var k = 0u; k < n; k++) {
    let len = length(e[k]);
    if (len == 0.0) { continue; }
    // How far the middle is to the edge's left.
    let d = cross2(a[k], e[k]) / len;
    lowest = min(lowest, d);
    highest = max(highest, d);
  }
  if (turn > 0.0) {
    if (lowest > MARGIN) { return IN; }
    if (lowest < -MARGIN) { return OUT; }
    return UNSURE;
  }
  if (turn < 0.0) {
    if (highest < -MARGIN) { return IN; }
    if (highest > MARGIN) { return OUT; }
    return UNSURE;
  }
  // Flat, a line: the middle is never on it unless it is near.
  if (max(-lowest, highest) > MARGIN) { return OUT; }
  return UNSURE;
}

// Whether \`t\` (0 to \`n\`) is too near a whole number inside for floats to floor it.
fn near_step(t: f32, n: i32) -> bool {
  let k = round(t);
  return k >= 1.0 && k <= f32(n - 1) && abs(t - k) < MARGIN;
}

struct Look { state: u32, code: u32 }

// What tile \`t\`, raised \`rise\`, paints the pixel whose middle is at \`p\`, in floats.
fn paints_f(t: Tile, rise: f32, p: vec2f) -> Look {
  let m = max(1.0, info.eye - rise);
  // The lift less 1: how far a corner moves out, by its distance from the middle.
  let out = (info.eye - m) / m;
  let middle = vec2f(info.cx, info.cy);
  var bx = array<f32, 4>(f32(t.x), f32(t.x + t.w), f32(t.x + t.w), f32(t.x));
  var by = array<f32, 4>(f32(t.y), f32(t.y), f32(t.y + t.h), f32(t.y + t.h));
  // The tile's corners from the pixel's middle, and how far each moves.
  var a: array<vec2f, 4>;
  var d: array<vec2f, 4>;
  for (var k = 0u; k < 4u; k++) {
    a[k] = vec2f(bx[k], by[k]) - p;
    d[k] = (vec2f(bx[k], by[k]) - middle) * out;
  }
  let code = COLOR | t.at;
  if (info.pyramids == 1u) {
    let c = vec2f(f32(t.x) + f32(t.w) * 0.5, f32(t.y) + f32(t.h) * 0.5);
    let apex = (c - p) + (c - middle) * out;
    // The last painted first: the faces go round from the top.
    for (var side = 3; side >= 0; side--) {
      let next = u32(side + 1) % 4u;
      let a0 = a[side];
      let a1 = a[next];
      let s = polygon_f(
        array<vec2f, 4>(a0, a1, apex, vec2f(0.0)),
        array<vec2f, 4>(a1 - a0, apex - a1, a0 - apex, vec2f(0.0)),
        3u,
        cross2(a1 - a0, apex - a1),
      );
      if (s == IN) { return Look(IN, code | (PYRAMID_LIGHTS[side] << 28u)); }
      if (s == UNSURE) { return Look(UNSURE, 0u); }
    }
    return Look(OUT, KEPT);
  }
  // The raised face, an upright rectangle.
  let fx0 = a[0].x + d[0].x;
  let fx2 = a[2].x + d[2].x;
  let fy0 = a[0].y + d[0].y;
  let fy2 = a[2].y + d[2].y;
  let inside = fx0 < -MARGIN && fx2 > MARGIN && fy0 < -MARGIN && fy2 > MARGIN;
  let outside = fx0 > MARGIN || fx2 < -MARGIN || fy0 > MARGIN || fy2 < -MARGIN;
  if (!inside && !outside) { return Look(UNSURE, 0u); }
  if (inside) {
    if (info.solid == 1u) { return Look(IN, code); }
    // The tile's own pixel the face shows here.
    let lift = 1.0 + out;
    let u = -fx0 / lift;
    let v = -fy0 / lift;
    if (near_step(u, t.w) || near_step(v, t.h)) { return Look(UNSURE, 0u); }
    let uu = clamp(i32(floor(u)), 0, t.w - 1);
    let vv = clamp(i32(floor(v)), 0, t.h - 1);
    return Look(IN, u32((t.y + vv) * i32(info.width) + t.x + uu) + 1u);
  }
  // The sides between the tile and its face, the last painted first.
  for (var side = 3; side >= 0; side--) {
    let next = u32(side + 1) % 4u;
    let edge = a[next] - a[side];
    let s = polygon_f(
      array<vec2f, 4>(a[side], a[next], a[next] + d[next], a[side] + d[side]),
      array<vec2f, 4>(edge, d[next], -edge * (1.0 + out), -d[side]),
      4u,
      cross2(edge, d[side] + d[next]),
    );
    if (s == IN) { return Look(IN, code | (SIDE_LIGHTS[side] << 28u)); }
    if (s == UNSURE) { return Look(UNSURE, 0u); }
  }
  return Look(OUT, KEPT);
}
`;

/**
 * What a tile paints a pixel, in doubles (`paints_d`). Each sum is written
 * once, in a loop: a GPU in software compiles every call in place, and ten
 * copies of the doubles' division took it half a minute.
 */
const WGSL_DOUBLES = /* wgsl */ `
fn d_i(i: i32) -> vec2u { return d_of_i32(i); }

// The floor of \`v\`, a double near a float.
fn floor_d(v: vec2u) -> i32 {
  var k = i32(floor(f32_of_d(v)));
  for (var i = 0; i < 4 && d_less(v, d_i(k)); i++) { k -= 1; }
  for (var i = 0; i < 4 && !d_less(v, d_i(k + 1)); i++) { k += 1; }
  return k;
}

// Whether the convex polygon \`xs\`, \`ys\` (\`n\` corners) fills the pixel as
// filters/extrude.ts's fillPolygon fills it, in its doubles.
fn fills_d(across: array<vec2u, 4>, down: array<vec2u, 4>, n: u32, px: i32, py: i32) -> bool {
  var xs = across;
  var ys = down;
  var least = ys[0];
  var most = ys[0];
  for (var k = 1u; k < n; k++) {
    if (d_less(ys[k], least)) { least = ys[k]; }
    if (d_less(most, ys[k])) { most = ys[k]; }
  }
  // Its rows: floor(least) to ceil(most).
  if (!d_less(least, d_i(py + 1))) { return false; }
  if (!d_less(d_i(py - 1), most)) { return false; }
  let cy = d_add(d_i(py), HALF);
  var crossed = false;
  var left = D_ZERO;
  var right = D_ZERO;
  for (var k = 0u; k < n; k++) {
    let next = (k + 1u) % n;
    let ay = ys[k];
    let by = ys[next];
    if ((!d_less(cy, ay) && d_less(cy, by)) || (!d_less(cy, by) && d_less(cy, ay))) {
      let x = d_add(xs[k], d_mul(d_div(d_sub(cy, ay), d_sub(by, ay)), d_sub(xs[next], xs[k])));
      if (!crossed) {
        left = x;
        right = x;
        crossed = true;
      } else {
        if (d_less(x, left)) { left = x; }
        if (d_less(right, x)) { right = x; }
      }
    }
  }
  if (!crossed) { return false; }
  let x = d_i(px);
  return !d_less(x, d_sub(left, HALF)) && !d_less(d_sub(right, HALF), x);
}

// What tile \`t\`, raised \`rise\` (a double), paints the pixel as the painter does.
fn paints_d(t: Tile, rise: vec2u, px: i32, py: i32) -> u32 {
  var m = d_sub(info.eyed, rise);
  if (d_less(m, ONE)) { m = ONE; }
  let lift = d_div(info.eyed, m);
  let code = COLOR | t.at;
  let pyramids = info.pyramids == 1u;
  // The tile's corners and its middle, then where each is raised to.
  var bx = array<vec2u, 5>(
    d_i(t.x), d_i(t.x + t.w), d_i(t.x + t.w), d_i(t.x), d_of_f32(f32(t.x) + f32(t.w) * 0.5),
  );
  var by = array<vec2u, 5>(
    d_i(t.y), d_i(t.y), d_i(t.y + t.h), d_i(t.y + t.h), d_of_f32(f32(t.y) + f32(t.h) * 0.5),
  );
  var fx: array<vec2u, 5>;
  var fy: array<vec2u, 5>;
  for (var k = 0u; k < 10u; k++) {
    let i = k % 5u;
    let down = k >= 5u;
    let middle = select(info.cxd, info.cyd, down);
    let raised = d_add(middle, d_mul(d_sub(select(bx[i], by[i], down), middle), lift));
    if (down) { fy[i] = raised; } else { fx[i] = raised; }
  }
  if (!pyramids && info.solid == 0u) {
    let x = d_i(px);
    let mid = d_add(d_i(py), HALF);
    if (
      !d_less(x, d_sub(fx[0], HALF)) &&
      !d_less(d_sub(fx[2], HALF), x) &&
      d_less(fy[0], d_i(py + 1)) &&
      d_less(d_i(py - 1), fy[2]) &&
      !d_less(mid, fy[0]) &&
      d_less(mid, fy[2])
    ) {
      // The tile's own pixel shown: across, then down.
      var own = vec2i(0);
      for (var k = 0; k < 2; k++) {
        let down = k == 1;
        let start = select(fx[0], fy[0], down);
        let end = select(fx[2], fy[2], down);
        let place = select(d_add(x, HALF), mid, down);
        let n = select(t.w, t.h, down);
        own[k] = clamp(floor_d(d_mul(d_div(d_sub(place, start), d_sub(end, start)), d_i(n))), 0, n - 1);
      }
      return u32((t.y + own.y) * i32(info.width) + t.x + 1 + own.x);
    }
  }
  // The faces, the last painted first: a solid block's own (4), then the
  // four round it.
  for (var side = select(3, 4, !pyramids && info.solid == 1u); side >= 0; side--) {
    let next = u32(side + 1) % 4u;
    var xs = array<vec2u, 4>(fx[0], fx[1], fx[2], fx[3]);
    var ys = array<vec2u, 4>(fy[0], fy[1], fy[2], fy[3]);
    if (side < 4 && pyramids) {
      xs = array<vec2u, 4>(bx[side], bx[next], fx[4], D_ZERO);
      ys = array<vec2u, 4>(by[side], by[next], fy[4], D_ZERO);
    } else if (side < 4) {
      xs = array<vec2u, 4>(bx[side], bx[next], fx[next], fx[side]);
      ys = array<vec2u, 4>(by[side], by[next], fy[next], fy[side]);
    }
    if (fills_d(xs, ys, select(4u, 3u, pyramids), px, py)) {
      if (side == 4) { return code; }
      return code | (select(SIDE_LIGHTS[side], PYRAMID_LIGHTS[side], pyramids) << 28u);
    }
  }
  return KEPT;
}
`;

/** The pixel's code: in floats (DOUBT where they can't say), or in doubles (`exact`). */
const decideOf = (exact: boolean) => /* wgsl */ `
fn decide(px: u32, py: u32) -> u32 {
  let p = vec2f(f32(px) + 0.5, f32(py) + 0.5);
  let dx = p.x - info.cx;
  let dy = p.y - info.cy;
  let size = f32(info.size);
  var found = false;
  var best = Key(vec2u(0u), vec2u(0u), 0u);
  var shown = KEPT;
${
  exact
    ? ''
    : `  var unsure = false;
  var doubted = Key(vec2u(0u), vec2u(0u), 0u);`
}
  // The line from the pixel (share 1) toward the middle (share \`nearest\`).
  let xA = info.cx + dx * info.nearest;
  let first_column = max(0, i32(floor((min(xA, p.x) - SLACK) / size)));
  let last_column = min(i32(info.columns) - 1, i32(floor((max(xA, p.x) + SLACK) / size)));
  for (var c = first_column; c <= last_column; c++) {
    var lo = info.nearest;
    var hi = 1.0;
    if (dx != 0.0) {
      let x0 = (f32(c) * size - SLACK - info.cx) / dx;
      let x1 = (f32(min(i32(info.width), (c + 1) * i32(info.size))) + SLACK - info.cx) / dx;
      if (dx > 0.0) {
        lo = max(lo, x0);
        hi = min(hi, x1);
      } else {
        lo = max(lo, x1);
        hi = min(hi, x0);
      }
      if (lo > hi) { continue; }
    }
    let yA = info.cy + dy * lo;
    let yB = info.cy + dy * hi;
    let first_row = max(0, i32(floor((min(yA, yB) - SLACK) / size)));
    let last_row = min(i32(info.rows) - 1, i32(floor((max(yA, yB) + SLACK) / size)));
    for (var r = first_row; r <= last_row; r++) {
      var top = hi;
      let y0 = f32(r) * size - SLACK;
      let y1 = f32(min(i32(info.height), (r + 1) * i32(info.size))) + SLACK;
      if (dy > 0.0) {
        top = min(top, (y1 - info.cy) / dy);
        if ((y0 - info.cy) / dy > top) { continue; }
      } else if (dy < 0.0) {
        top = min(top, (y0 - info.cy) / dy);
        if ((y1 - info.cy) / dy > top) { continue; }
      }
      let at = u32(r) * info.columns + u32(c);
      let tile = tiles[at];
      if (tile.w == 1u) { continue; }
      let rise = bitcast<f32>(tile.x);
      // Raised this high, the tile reaches back this far along the line.
      if (top < max(1.0, info.eye - rise) / info.eye - 1e-5) { continue; }
      let t = tile_of(at);
      let key = key_of(t, tile.yz);
      // Only a tile painted after the one that shows so far can show.
      if (found && !after(key, best)) { continue; }
${
  exact
    ? `      let code = paints_d(t, tile.yz, i32(px), i32(py));
      if (code != KEPT) {
        found = true;
        best = key;
        shown = code;
      }`
    : `      let look = paints_f(t, rise, p);
      if (look.state == IN) {
        found = true;
        best = key;
        shown = look.code;
      } else if (look.state == UNSURE && (!unsure || after(key, doubted))) {
        unsure = true;
        doubted = key;
      }`
}
    }
  }
${exact ? '' : '  if (unsure && (!found || after(doubted, best))) { return DOUBT; }'}
  return shown;
}
`;

const FLOATS = /* wgsl */ `
${WGSL_TILES}
${WGSL_FLOATS}
${decideOf(false)}
@compute @workgroup_size(16, 16)
fn floats(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= info.width || id.y >= info.height) { return; }
  let at = id.y * info.width + id.x;
  let code = decide(id.x, id.y);
  shows[at] = code;
  if (code == DOUBT) {
    let slot = atomicAdd(&list.count, 1u);
    if (slot < info.most) { list.items[slot] = at; }
  }
}

@compute @workgroup_size(1)
fn count() {
  let listed = min(atomicLoad(&list.count), info.most);
  dispatch[0] = (listed + 63u) / 64u;
  dispatch[1] = 1u;
  dispatch[2] = 1u;
}
`;

/**
 * The pixels worked out in doubles: those listed, or (`info.whole`) each
 * row's still marked, for those the list had no room for.
 */
const DOUBLES = /* wgsl */ `
${WGSL_TILES}
${WGSL_DOUBLES}
${decideOf(true)}
@compute @workgroup_size(64)
fn doubles(@builtin(global_invocation_id) id: vec3u) {
  var at = id.y * info.width + id.x;
  if (info.whole == 1u) {
    if (id.x >= info.width || shows[at] != DOUBT) { return; }
  } else {
    if (id.x >= min(atomicLoad(&list.count), info.most)) { return; }
    at = list.items[id.x];
  }
  shows[at] = decide(at % info.width, at / info.width);
}
`;

type Pipelines = Record<'floats' | 'count' | 'doubles', GPUComputePipeline>;

const pipelines = new WeakMap<GPUDevice, Pipelines>();

function pipelinesOf(device: GPUDevice): Pipelines {
  let made = pipelines.get(device);
  if (!made) {
    const floats = device.createShaderModule({
      label: 'extrude map',
      code: FLOATS,
    });
    const doubles = device.createShaderModule({
      label: 'extrude map doubles',
      code: DOUBLES,
    });
    const layout = device.createBindGroupLayout({
      label: 'extrude map',
      entries: [
        { binding: 0, visibility: 4, buffer: { type: 'uniform' } },
        { binding: 1, visibility: 4, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: 4, buffer: { type: 'storage' } },
        { binding: 3, visibility: 4, buffer: { type: 'storage' } },
      ],
    });
    const counts = device.createBindGroupLayout({
      label: 'extrude map dispatch',
      entries: [{ binding: 0, visibility: 4, buffer: { type: 'storage' } }],
    });
    const of = (
      module: GPUShaderModule,
      entryPoint: string,
      groups: GPUBindGroupLayout[],
    ) =>
      device.createComputePipeline({
        label: `extrude map ${entryPoint}`,
        layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
        compute: { module, entryPoint },
      });
    made = {
      floats: of(floats, 'floats', [layout]),
      count: of(floats, 'count', [layout, counts]),
      doubles: of(doubles, 'doubles', [layout]),
    };
    pipelines.set(device, made);
  }
  return made;
}

/** The double `value`'s words, high then low. */
function words(value: number): [number, number] {
  const bits = new Uint32Array(new Float64Array([value]).buffer);
  return [bits[1], bits[0]];
}

/**
 * Tiles on the GPU as the map reads them: a `vec4u` a tile, its height as
 * a float, as a double (high word, low word), and 1 if it is flat.
 */
export type ExtrudeTileBuffer = {
  size: number;
  columns: number;
  rows: number;
  buffer: GPUBuffer;
};

/** `tiles`' heights as `ExtrudeTileBuffer` holds them. */
export function packTiles({ rise }: ExtrudeTiles): Uint32Array {
  const packed = new Uint32Array(rise.length * 4);
  const asFloat = new Float32Array(packed.buffer);
  // The heights' doubles as they are held: low word, then high.
  const bits = new Uint32Array(rise.buffer, rise.byteOffset, rise.length * 2);
  for (let k = 0; k < rise.length; k++) {
    const up = rise[k];
    if (Number.isNaN(up)) {
      packed[k * 4 + 3] = 1;
      continue;
    }
    asFloat[k * 4] = up;
    packed[k * 4 + 1] = bits[k * 2 + 1];
    packed[k * 4 + 2] = bits[k * 2];
  }
  return packed;
}

/** `tiles` worked out on the CPU, put on the GPU (the caller destroys the buffer). */
export function extrudeTileBuffer(
  device: GPUDevice,
  tiles: ExtrudeTiles,
): ExtrudeTileBuffer {
  const { size, columns, rows } = tiles;
  const packed = packTiles(tiles);
  const buffer = device.createBuffer({
    label: 'extrude map tiles',
    size: packed.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.COPY_SRC,
  });
  device.queue.writeBuffer(buffer, 0, packed);
  return { size, columns, rows, buffer };
}

/**
 * Extrude's map (`extrudeMap`'s codes, a u32 a pixel, row by row) of a
 * `width` × `height` picture with `tiles`, in a storage buffer the caller
 * destroys.
 */
export function extrudeMapOnGpu(
  device: GPUDevice,
  width: number,
  height: number,
  settings: ExtrudeSettings,
  tiles: ExtrudeTileBuffer,
): GPUBuffer {
  const { size, columns, rows } = tiles;
  const cx = width / 2;
  const cy = height / 2;
  const eye = Math.max(width, height) * 1.5;
  const nearest = Math.max(1, eye - Math.max(0, settings.depth)) / eye;

  const info = new ArrayBuffer(80);
  new Uint32Array(info, 0, 8).set([
    width,
    height,
    size,
    columns,
    rows,
    settings.type === 'pyramids' ? 1 : 0,
    settings.solid ? 1 : 0,
    LISTED,
  ]);
  // The share's floats a hair short of the doubles: the walk takes in more.
  new Float32Array(info, 32, 4).set([cx, cy, eye, Math.fround(nearest) - 1e-6]);
  new Uint32Array(info, 48, 8).set([
    ...words(cx),
    ...words(cy),
    ...words(eye),
    0,
    0,
  ]);
  // For the listed pixels, and for the last pass over every row (`whole`).
  const [infoBuffer, wholeInfo] = [0, 1].map((whole) => {
    new Uint32Array(info, 72, 1)[0] = whole;
    const buffer = device.createBuffer({
      label: 'extrude map info',
      size: info.byteLength,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, info);
    return buffer;
  });

  const shows = device.createBuffer({
    label: 'extrude map',
    size: width * height * 4,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const list = device.createBuffer({
    label: 'extrude map doubts',
    size: LIST_HEAD + LISTED * 4,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(list, 0, new Uint32Array(4));
  const dispatch = device.createBuffer({
    label: 'extrude map dispatch',
    size: 12,
    usage: BUFFER.STORAGE | BUFFER.INDIRECT,
  });

  const made = pipelinesOf(device);
  const groupOf = (buffer: GPUBuffer) =>
    device.createBindGroup({
      layout: made.floats.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: { buffer: tiles.buffer } },
        { binding: 2, resource: { buffer: shows } },
        { binding: 3, resource: { buffer: list } },
      ],
    });
  const counted = device.createBindGroup({
    layout: made.count.getBindGroupLayout(1),
    entries: [{ binding: 0, resource: { buffer: dispatch } }],
  });
  const encoder = device.createCommandEncoder({ label: 'extrude map' });
  const pass = encoder.beginComputePass({ label: 'extrude map' });
  pass.setBindGroup(0, groupOf(infoBuffer));
  pass.setPipeline(made.floats);
  pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
  pass.setPipeline(made.count);
  pass.setBindGroup(1, counted);
  pass.dispatchWorkgroups(1);
  pass.setPipeline(made.doubles);
  pass.dispatchWorkgroupsIndirect(dispatch, 0);
  pass.setBindGroup(0, groupOf(wholeInfo));
  pass.dispatchWorkgroups(Math.ceil(width / 64), height);
  pass.end();
  device.queue.submit([encoder.finish()]);
  infoBuffer.destroy();
  wholeInfo.destroy();
  list.destroy();
  dispatch.destroy();
  return shows;
}
