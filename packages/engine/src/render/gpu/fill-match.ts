import {
  ALIKE,
  APART,
  BEFORE,
  EDGE_LEAST,
  LEVEL,
  type MATCH_KERNELS,
  NEAR,
  OWN_LEAST,
  PAIRS,
  PICTURE_LEAST,
  PLANE_LEAST,
  ROUND,
  SHOWN_ALPHA,
  SMALL_LEAST,
  SMOOTH,
  SPREAD,
  SPREAD_LEAST,
  STEP,
} from '../../retouch/fill-match';
import { SMALLEST, SMALLEST_SWEEPS } from '../../retouch/membrane';
import type { Shader } from './patch-match';

/*
 * Worker only. A fill brought to the light round it on the GPU:
 * `retouch/fill-match.ts`'s kernels in WGSL, line for line, three colors
 * at once. They run with the fill's own (`patch-match.ts`), whose fixed
 * point and helpers they use. Every value is a whole number that fits 32
 * bits: the reference's to the bit.
 */

/** Weights and means, as the reference's. */
const WGSL_WEIGHTS = /* wgsl */ `
fn round3(a: vec3i, n: i32) -> vec3i {
  return vec3i(round_div(a.x, n), round_div(a.y, n), round_div(a.z, n));
}
fn ramp(v: i32, whole: i32, none: i32) -> i32 {
  if (v <= whole) { return 4096; }
  if (v >= none) { return 0; }
  return round_div((none - v) * 4096, none - whole);
}
fn times(a: i32, b: i32) -> i32 {
  return (a * b + 2048) >> 12u;
}
fn times3(a: vec3i, b: i32) -> vec3i {
  return (a * b + 2048) >> vec3u(12u);
}
fn greatest(a: vec3i) -> i32 {
  return max(a.x, max(a.y, a.z));
}
/** The mean of colors added up, with how many (w). */
fn mean_of(sum: vec4i) -> vec4i {
  if (sum.w == 0) { return vec4i(0); }
  return vec4i(round3(sum.xyz, sum.w), sum.w);
}
const STEP = vec2i(${STEP.join(', ')});
`;

/** Whether this thread is one of a cell, and which (`cell`). */
const WGSL_CELL = /* wgsl */ `
  if (id.x >= i32(u.cellsW) || id.y >= i32(u.cellsH)) { return; }
  let cells = vec2i(i32(u.cellsW), i32(u.cellsH));
  let cell = id.y * cells.x + id.x;`;

const WGSL_FILLED = /* wgsl */ `
fn filled_in(cell: i32) -> u32 {
  return countOneBits(holes[cell].x) + countOneBits(holes[cell].y);
}
`;

/** The step at an edge cell (`step_at`) and how far it is believed (`belief`). */
const WGSL_EDGE = /* wgsl */ `
struct Step { found: bool, step: vec3i, outer: i32, inner: i32, alike: i32 }
const NO_STEP = Step(false, vec3i(0), 0, 0, 0);

fn scaled(f: i32, g: vec3i) -> vec3i {
  return f * (g >> vec3u(12u)) + ((f * (g & vec3i(4095)) + 2048) >> vec3u(12u));
}
fn ratio(a: vec3i, b: i32) -> vec3i {
  let q = vec3i(floor_div(a.x, b), floor_div(a.y, b), floor_div(a.z, b));
  return q * 4096 + round3((a - q * b) * 4096, b);
}
fn root_of(v: i32) -> i32 {
  var root = 0;
  for (var bit = 1 << 14u; bit > 0; bit = bit >> 1u) {
    if ((root + bit) * (root + bit) <= v) { root += bit; }
  }
  return root;
}
/** Small cell \`k\` of the square round the cell; none (w 0) past the picture. */
fn small_at(side: texture_2d<f32>, corner: vec2i, k: i32) -> vec4i {
  let p = corner + vec2i(k % ${ROUND}, k / ${ROUND});
  if (any(p < vec2i(0)) || any(p >= vec2i(textureDimensions(side)))) { return vec4i(0); }
  return fixed_of(textureLoad(side, p, 0));
}
/** Its place from the cell's middle, in half small cells. */
fn place_of(k: i32) -> vec2i {
  return 2 * vec2i(k % ${ROUND}, k / ${ROUND}) - ${ROUND - 1};
}
fn fine(v: vec3i) -> vec3i {
  let held = clamp(v, vec3i(${-33 * LEVEL}), vec3i(${33 * LEVEL}));
  return clamp(round3(held * 32, ${LEVEL}), vec3i(-1024), vec3i(1024));
}
fn step_at(id: vec2i) -> Step {
  let corner = id * 2 - ${BEFORE};
  const held = vec3i(${64 * LEVEL});
  var n = 0;
  var m = 0;
  var s = vec2i(0);
  var sxx = 0;
  var sxy = 0;
  var syy = 0;
  var sum = vec3i(0);
  for (var k = 0; k < ${ROUND ** 2}; k++) {
    let q = small_at(outer, corner, k);
    if (q.w >= ${SMALL_LEAST}) {
      let p = place_of(k);
      n++;
      s += p;
      sxx += p.x * p.x;
      sxy += p.x * p.y;
      syy += p.y * p.y;
      sum += q.xyz;
    }
    if (small_at(inner, corner, k).w >= ${SMALL_LEAST}) { m++; }
  }
  if (n < ${PLANE_LEAST} || m < ${PLANE_LEAST}) { return NO_STEP; }
  let a = 16 * (sxx + n) - round_div(16 * s.x * s.x, n);
  let b = 16 * sxy - round_div(16 * s.x * s.y, n);
  let d = 16 * (syy + n) - round_div(16 * s.y * s.y, n);
  let turned = d > a;
  let first = max(a, d);
  let f = round_div(b * 4096, first);
  let rest = min(a, d) - round_div(f * b, 4096);
  let mean = round3(sum, n);
  var t = vec3i(0);
  var gx = vec3i(0);
  var gy = vec3i(0);
  for (var k = 0; k < ${ROUND ** 2}; k++) {
    let q = small_at(outer, corner, k);
    if (q.w < ${SMALL_LEAST}) { continue; }
    let v = clamp(q.xyz - mean, -held, held);
    let p = place_of(k);
    t += v;
    gx += p.x * v;
    gy += p.y * v;
  }
  gx -= round3(s.x * t, n);
  gy -= round3(s.y * t, n);
  let g = select(gx, gy, turned);
  let h = select(gy, gx, turned);
  let last = ratio(h - scaled(f, g), rest);
  let lead = ratio(g - scaled(b, last), first);
  let across = select(lead, last, turned);
  let down = select(last, lead, turned);
  let plane = mean + round3(t - round3(s.x * across, 256) - round3(s.y * down, 256), n);
  var apart = vec3i(0);
  for (var k = 0; k < ${ROUND ** 2}; k++) {
    let q = small_at(inner, corner, k);
    if (q.w < ${SMALL_LEAST}) { continue; }
    let p = place_of(k);
    apart += clamp(q.xyz - plane - round3(p.x * across + p.y * down, 256), -held, held);
  }
  apart = round3(apart, m);
  var left: array<vec4i, ${ROUND ** 2}>;
  var squares = vec3i(0);
  var inside = vec3i(0);
  for (var k = 0; k < ${ROUND ** 2}; k++) {
    let p = place_of(k);
    let on = plane + round3(p.x * across + p.y * down, 256);
    let o = small_at(outer, corner, k);
    if (o.w >= ${SMALL_LEAST}) {
      let e = fine(o.xyz - on);
      left[k] = vec4i(e, 1);
      squares += e * e;
    }
    let i = small_at(inner, corner, k);
    if (i.w >= ${SMALL_LEAST}) {
      let e = fine(i.xyz - on - apart);
      inside += e * e;
    }
  }
  squares = round3(squares, n);
  inside = round3(inside, m);
  let all = squares.x + squares.y + squares.z;
  var alike = -1;
  var ways = array<vec2i, 4>(vec2i(1, 0), vec2i(0, 1), vec2i(1, 1), vec2i(1, -1));
  for (var w = 0; w < 4 && all > 0; w++) {
    var sums = vec3i(0);
    var pairs = 0;
    for (var k = 0; k < ${ROUND ** 2}; k++) {
      let to = vec2i(k % ${ROUND}, k / ${ROUND}) + ways[w];
      if (any(to < vec2i(0)) || any(to >= vec2i(${ROUND}))) { continue; }
      let e = left[k];
      let next = left[to.y * ${ROUND} + to.x];
      if (e.w == 0 || next.w == 0) { continue; }
      sums += e.xyz * next.xyz;
      pairs++;
    }
    if (pairs <= ${PAIRS}) { continue; }
    let both = min(abs(round_div(sums.x + sums.y + sums.z, pairs)), all);
    alike = max(alike, round_div(both * 256, all));
  }
  return Step(
    true,
    -apart,
    root_of(greatest(squares) * 16),
    root_of(greatest(inside) * 16),
    select(alike, 256, alike < 0),
  );
}
fn spreads_apart(a: i32, b: i32) -> i32 {
  return ramp(round_div(a * 256, max(${SPREAD_LEAST}, b)), ${APART.join(', ')});
}
fn belief(at: Step) -> i32 {
  let grain = times(
    ramp(at.alike, ${ALIKE.join(', ')}),
    times(spreads_apart(at.inner, at.outer), spreads_apart(at.outer, at.inner)),
  );
  let flat_to = ${SPREAD.pattern} + times(grain, ${SPREAD.grain - SPREAD.pattern});
  return times(
    ramp(max(at.outer, round_div(at.inner * 2, 3)), flat_to, 2 * flat_to),
    ramp(greatest(abs(at.step)), STEP.x, STEP.y),
  );
}
`;

/** Which of a surface's channels are known. */
const WGSL_KNOWN = /* wgsl */ `
fn known_of(v: vec4i) -> vec3i {
  return (vec3i(v.w) >> vec3u(0u, 1u, 2u)) & vec3i(1);
}
`;

/** Twice the jump over the middle of the 2 x 2 finer cells at \`p\`, across (0) and down (1). */
const WGSL_WITHIN = /* wgsl */ `
fn twice_within(p: vec2i) -> array<vec3i, 2> {
  let w = i32(u.fineW);
  let right = p.x + 1 < w;
  let below = p.y + 1 < i32(u.fineH);
  let at = p.y * w + p.x;
  var out = array<vec3i, 2>(vec3i(0), vec3i(0));
  if (right) {
    let v = fineAcross[at].xyz;
    if (below) { out[0] = v + fineAcross[at + w].xyz; } else { out[0] = 2 * v; }
  }
  if (below) {
    let v = fineDown[at].xyz;
    if (right) { out[1] = v + fineDown[at + 1].xyz; } else { out[1] = 2 * v; }
  }
  return out;
}
`;

export const MATCH_SHADERS: Record<keyof typeof MATCH_KERNELS, Shader> = {
  holes: {
    bindings: { marks: 'bits', found: 'found', holes: 'holes out' },
    helpers: [],
    main: /* wgsl */ `${WGSL_CELL}
  if (found[0] == 0u) { return; }
  let size = vec2i(textureDimensions(marks));
  var bits = vec2u(0u);
  for (var k = 0; k < 64; k++) {
    let p = id * 8 + vec2i(k & 7, k >> 3u);
    if (any(p >= size) || (textureLoad(marks, p, 0).r & HOLE) == 0u) { continue; }
    bits[k >> 5u] |= 1u << u32(k & 31);
  }
  holes[cell] = bits;`,
  },
  means: {
    bindings: {
      base: 'picture',
      holes: 'holes',
      inner: 'picture out',
      outer: 'picture out',
    },
    helpers: [WGSL_WEIGHTS],
    main: /* wgsl */ `
  if (any(id >= vec2i(textureDimensions(inner)))) { return; }
  let bits = holes[(id.y >> 1u) * i32(u.cellsW) + (id.x >> 1u)];
  let word = bits[id.y & 1] >> u32((id.x & 1) * 4);
  let size = vec2i(textureDimensions(base));
  var own = vec4i(0);
  var round = vec4i(0);
  for (var dy = 0; dy < 4; dy++) {
    for (var dx = 0; dx < 4; dx++) {
      let p = id * 4 + vec2i(dx, dy);
      if (any(p >= size)) { continue; }
      let c = textureLoad(base, p, 0);
      let q = vec4i(fixed_of(c).xyz, 1);
      if (((word >> u32(dy * 8 + dx)) & 1u) != 0u) {
        own += q;
      } else if (c.a >= ${SHOWN_ALPHA}) {
        round += q;
      }
    }
  }
  textureStore(inner, id, value_of(mean_of(own)));
  textureStore(outer, id, value_of(mean_of(round)));`,
  },
  cells: {
    bindings: {
      inner: 'picture',
      outer: 'picture',
      inside: 'cells out',
      outside: 'cells out',
    },
    helpers: [
      WGSL_WEIGHTS,
      /* wgsl */ `
fn cell_mean(side: texture_2d<f32>, id: vec2i) -> vec4i {
  let size = vec2i(textureDimensions(side));
  var sum = vec4i(0);
  for (var k = 0; k < 4; k++) {
    let s = id * 2 + vec2i(k & 1, k >> 1u);
    if (any(s >= size)) { continue; }
    let q = fixed_of(textureLoad(side, s, 0));
    sum += vec4i(q.xyz * q.w, q.w);
  }
  return mean_of(sum);
}
`,
    ],
    main: /* wgsl */ `${WGSL_CELL}
  outside[cell] = cell_mean(outer, id);
  let own = cell_mean(inner, id);
  var smoothness = 0;
  if (own.w >= ${OWN_LEAST}) {
    let size = vec2i(textureDimensions(inner));
    var steps = 0;
    var pairs = 0;
    for (var k = 0; k < 4; k++) {
      let s = id * 2 + vec2i(k & 1, k >> 1u);
      if (any(s >= size)) { continue; }
      let q = fixed_of(textureLoad(inner, s, 0));
      if (q.w < ${SMALL_LEAST}) { continue; }
      for (var way = 0; way < 2; way++) {
        let next = s + vec2i(1 - way, way);
        if (any(next >= size)) { continue; }
        let r = fixed_of(textureLoad(inner, next, 0));
        if (r.w < ${SMALL_LEAST}) { continue; }
        steps += greatest(abs(q.xyz - r.xyz));
        pairs++;
      }
    }
    if (pairs > 0) { smoothness = ramp(round_div(steps, pairs), ${SMOOTH.join(', ')}); }
  }
  inside[cell] = vec4i(own.xyz, smoothness);`,
  },
  edges: {
    bindings: {
      inner: 'picture',
      outer: 'picture',
      holes: 'holes',
      outside: 'cells',
      surface: 'cells out',
      measured: 'found out',
    },
    helpers: [WGSL_WEIGHTS, WGSL_FILLED, WGSL_EDGE],
    main: /* wgsl */ `${WGSL_CELL}
  if (filled_in(cell) < ${EDGE_LEAST}u) { return; }
  var touched = outside[cell].w >= ${EDGE_LEAST};
  if (id.x > 0 && outside[cell - 1].w >= ${EDGE_LEAST}) { touched = true; }
  if (id.x + 1 < cells.x && outside[cell + 1].w >= ${EDGE_LEAST}) { touched = true; }
  if (id.y > 0 && outside[cell - cells.x].w >= ${EDGE_LEAST}) { touched = true; }
  if (id.y + 1 < cells.y && outside[cell + cells.x].w >= ${EDGE_LEAST}) { touched = true; }
  if (!touched) { return; }
  let at = step_at(id);
  if (!at.found) { return; }
  let weight = belief(at);
  surface[cell] = vec4i(select(vec3i(0), times3(at.step, weight), weight != 0), 7);
  measured[0] = 1u;`,
  },
  slopes: {
    bindings: {
      holes: 'holes',
      outside: 'cells',
      surface: 'cells out',
      measured: 'found out',
    },
    helpers: [WGSL_WEIGHTS, WGSL_FILLED],
    main: /* wgsl */ `${WGSL_CELL}
  let own = outside[cell];
  if (own.w < ${PICTURE_LEAST}) { return; }
  var near = false;
  for (var y = max(0, id.y - ${NEAR}); y <= min(cells.y - 1, id.y + ${NEAR}); y++) {
    for (var x = max(0, id.x - ${NEAR}); x <= min(cells.x - 1, id.x + ${NEAR}); x++) {
      if (filled_in(y * cells.x + x) >= ${OWN_LEAST}u) { near = true; }
    }
  }
  if (!near) { return; }
  var out = vec4i(0);
  if (id.x + 1 < cells.x) {
    let next = outside[cell + 1];
    if (next.w >= ${PICTURE_LEAST}) {
      out.x = greatest(abs(next.xyz - own.xyz));
      out.w |= 1;
      measured[1] = 1u;
    }
  }
  if (id.y + 1 < cells.y) {
    let next = outside[cell + cells.x];
    if (next.w >= ${PICTURE_LEAST}) {
      out.y = greatest(abs(next.xyz - own.xyz));
      out.w |= 2;
      measured[2] = 1u;
    }
  }
  surface[cell] = out;`,
  },
  jumps: {
    bindings: {
      inside: 'cells',
      slopes: 'cells',
      measured: 'found',
      across: 'cells out',
      down: 'cells out',
    },
    helpers: [
      WGSL_WEIGHTS,
      /* wgsl */ `
fn jump(own: vec4i, next: vec4i, slope: i32) -> vec4i {
  let smoothness = min(own.w, next.w);
  if (smoothness == 0) { return vec4i(0); }
  let steps = next.xyz - own.xyz;
  let weight = times(smoothness, ramp(greatest(abs(steps)), STEP.x, STEP.y));
  if (weight == 0) { return vec4i(0); }
  let past = times3(max(vec3i(0), abs(steps) - slope), weight);
  return vec4i(select(past, -past, steps > vec3i(0)), 0);
}
`,
    ],
    main: /* wgsl */ `${WGSL_CELL}
  if (measured[0] == 0u) { return; }
  if (id.x + 1 < cells.x && measured[1] != 0u) { across[cell] = jump(inside[cell], inside[cell + 1], slopes[cell].x); }
  if (id.y + 1 < cells.y && measured[2] != 0u) { down[cell] = jump(inside[cell], inside[cell + cells.x], slopes[cell].y); }`,
  },
  coarsen: {
    bindings: {
      fine: 'cells',
      fineAcross: 'cells',
      fineDown: 'cells',
      surface: 'cells out',
      across: 'cells out',
      down: 'cells out',
    },
    helpers: [WGSL_WEIGHTS, WGSL_KNOWN, WGSL_WITHIN],
    main: /* wgsl */ `
  let size = vec2i(i32(u.width), i32(u.height));
  if (any(id >= size)) { return; }
  let fineSize = vec2i(i32(u.fineW), i32(u.fineH));
  let cell = id.y * size.x + id.x;
  let corner = id.y * 2 * fineSize.x + id.x * 2;
  let own = twice_within(id * 2);
  var sum = vec3i(0);
  var count = vec3i(0);
  for (var k = 0; k < 4; k++) {
    let d = vec2i(k & 1, k >> 1u);
    let p = id * 2 + d;
    if (any(p >= fineSize)) { continue; }
    let v = fine[p.y * fineSize.x + p.x];
    let known = known_of(v);
    sum += known * (4 * v.xyz - (2 * d.x - 1) * own[0] - (2 * d.y - 1) * own[1]);
    count += known;
  }
  var out = vec4i(0);
  for (var c = 0; c < 3; c++) {
    if (count[c] == 0) { continue; }
    out[c] = round_div(sum[c], 4 * count[c]);
    out.w |= 1 << u32(c);
  }
  surface[cell] = out;
  var right = vec3i(0);
  if (id.x + 1 < size.x) {
    let between = corner + 1;
    var link = fineAcross[between].xyz;
    if (id.y * 2 + 1 < fineSize.y) {
      link = 2 * (link + fineAcross[between + fineSize.x].xyz);
    } else {
      link = 4 * link;
    }
    let next = twice_within(id * 2 + vec2i(2, 0));
    right = round3(own[0] + link + next[0], 4);
  }
  across[cell] = vec4i(right, 0);
  var below = vec3i(0);
  if (id.y + 1 < size.y) {
    let between = corner + fineSize.x;
    var link = fineDown[between].xyz;
    if (id.x * 2 + 1 < fineSize.x) {
      link = 2 * (link + fineDown[between + 1].xyz);
    } else {
      link = 4 * link;
    }
    let next = twice_within(id * 2 + vec2i(0, 2));
    below = round3(own[1] + link + next[1], 4);
  }
  down[cell] = vec4i(below, 0);`,
  },
  settle: {
    bindings: { across: 'cells', down: 'cells', surface: 'cells out' },
    helpers: [WGSL_WEIGHTS, WGSL_KNOWN],
    main: /* wgsl */ `
  if (id.x > 0 || id.y > 0) { return; }
  let w = i32(u.width);
  let h = i32(u.height);
  var own: array<vec4i, ${SMALLEST ** 2}>;
  for (var i = 0; i < w * h; i++) { own[i] = surface[i]; }
  for (var half = 0; half < ${2 * SMALLEST_SWEEPS}; half++) {
    for (var y = 0; y < h; y++) {
      for (var x = (y + half) & 1; x < w; x += 2) {
        let i = y * w + x;
        var sum = vec3i(0);
        var count = 0;
        if (x > 0) { sum += own[i - 1].xyz + across[i - 1].xyz; count++; }
        if (x + 1 < w) { sum += own[i + 1].xyz - across[i].xyz; count++; }
        if (y > 0) { sum += own[i - w].xyz + down[i - w].xyz; count++; }
        if (y + 1 < h) { sum += own[i + w].xyz - down[i].xyz; count++; }
        if (count == 0) { continue; }
        let v = own[i];
        own[i] = vec4i(select(round3(sum, count), v.xyz, known_of(v) != vec3i(0)), v.w);
      }
    }
  }
  for (var i = 0; i < w * h; i++) { surface[i] = own[i]; }`,
  },
  refine: {
    bindings: {
      surface: 'cells',
      fineAcross: 'cells',
      fineDown: 'cells',
      fine: 'cells out',
    },
    helpers: [WGSL_WEIGHTS, WGSL_KNOWN, WGSL_WITHIN],
    main: /* wgsl */ `
  if (id.x >= i32(u.fineW) || id.y >= i32(u.fineH)) { return; }
  let cell = id.y * i32(u.fineW) + id.x;
  let v = fine[cell];
  let start = surface[(id.y >> 1u) * i32(u.width) + (id.x >> 1u)].xyz;
  let own = twice_within(vec2i(id.x & -2, id.y & -2));
  let moved = start + round3((2 * (id.x & 1) - 1) * own[0] + (2 * (id.y & 1) - 1) * own[1], 4);
  fine[cell] = vec4i(select(moved, v.xyz, known_of(v) != vec3i(0)), v.w);`,
  },
  relax: {
    bindings: { across: 'cells', down: 'cells', surface: 'cells out' },
    helpers: [WGSL_WEIGHTS, WGSL_KNOWN],
    main: /* wgsl */ `
  let w = i32(u.width);
  let h = i32(u.height);
  let y = id.y;
  let x = 2 * id.x + ((y + i32(u.half)) & 1);
  if (x >= w || y >= h) { return; }
  let i = y * w + x;
  let v = surface[i];
  var sum = vec3i(0);
  var count = 0;
  if (x > 0) { sum += surface[i - 1].xyz + across[i - 1].xyz; count++; }
  if (x + 1 < w) { sum += surface[i + 1].xyz - across[i].xyz; count++; }
  if (y > 0) { sum += surface[i - w].xyz + down[i - w].xyz; count++; }
  if (y + 1 < h) { sum += surface[i + w].xyz - down[i].xyz; count++; }
  if (count == 0) { return; }
  surface[i] = vec4i(select(round3(sum, count), v.xyz, known_of(v) != vec3i(0)), v.w);`,
  },
  lay: {
    bindings: {
      base: 'picture',
      holes: 'holes',
      surface: 'cells',
      part: 'picture out',
    },
    helpers: [],
    main: /* wgsl */ `
  if (id.x >= i32(u.boxW) || id.y >= i32(u.boxH)) { return; }
  let p = id + vec2i(i32(u.boxX), i32(u.boxY));
  let c = textureLoad(base, p, 0);
  let w = i32(u.cellsW);
  let bits = holes[(p.y >> 3u) * w + (p.x >> 3u)][(p.y >> 2u) & 1];
  if (((bits >> u32((p.y & 3) * 8 + (p.x & 7))) & 1u) == 0u) {
    textureStore(part, id, c);
    return;
  }
  let most = vec2i(w, i32(u.cellsH)) - 1;
  let at = clamp(2 * p - 7, vec2i(0), most * 16);
  let near = at >> vec2u(4u);
  let far = min(most, near + 1);
  let t = at & vec2i(15);
  let above = surface[near.y * w + near.x].xyz * (16 - t.x) + surface[near.y * w + far.x].xyz * t.x;
  let below = surface[far.y * w + near.x].xyz * (16 - t.x) + surface[far.y * w + far.x].xyz * t.x;
  let add = (above * (16 - t.y) + below * t.y + 128) >> vec3u(8u);
  textureStore(part, id, value_of(fixed_of(c) + vec4i(add, 0)));`,
  },
};
