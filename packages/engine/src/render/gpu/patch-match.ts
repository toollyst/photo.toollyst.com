import {
  BUCKETS,
  FillDriver,
  KERNELS,
  type KernelName,
  planFill,
  type Runner,
  runFill,
  SOURCE_TRIES,
  WEIGHT_COUNT,
} from '../../retouch/patch-match-parallel';
import type { PixelBox } from '../../retouch/pixels';
import { isSoftwareDevice } from './device';
import { BUFFER, TEXTURE } from './flags';
import { computePipeline } from './pass';
import { closePicture, newPicture, type Picture } from './picture';

/*
 * Worker only. Content-aware fill on the GPU: `retouch/patch-match-
 * parallel.ts`'s kernels in WGSL, line for line, run by its `FillDriver`
 * (the same steps and order as the reference runs on the CPU). Levels are
 * float pictures holding whole numbers of 1/65536 (level 0 the area as
 * read, its hole filled in place), flags and marks are r32uint, a field
 * (match, cost) rg32uint; the histogram, spread and weights are small
 * storage buffers. Nothing is read back: the hole's box comes out as a
 * picture.
 *
 * Two things are not in the reference, and change no bit. A search pass
 * runs only the workgroups that hold a target (`GROUPS`): the rest would
 * pass their field on as it is, no match and no cost, which both fields
 * hold there since the level's start and measure. And nearly every place
 * it tries loses, so each is first measured on a picture of a quarter the
 * bytes (`LOW`), which never says more than the distance is: one that
 * loses there already is not measured in floats (`loses`).
 */

/** How a kernel's grid is bound, by its name in `KERNELS`. */
type Binding =
  | 'picture'
  | 'bits'
  | 'picture out'
  | 'bits out'
  | 'field out'
  | 'counts atomic'
  | 'counts'
  | 'spread out'
  | 'spread'
  | 'weights'
  | 'found'
  | 'found out';

const DECLARATIONS: Record<Binding, (name: string, at: number) => string> = {
  picture: (name, at) =>
    `@group(0) @binding(${at}) var ${name}: texture_2d<f32>;`,
  bits: (name, at) => `@group(0) @binding(${at}) var ${name}: texture_2d<u32>;`,
  'picture out': (name, at) =>
    `@group(0) @binding(${at}) var ${name}: texture_storage_2d<rgba32float, write>;`,
  'bits out': (name, at) =>
    `@group(0) @binding(${at}) var ${name}: texture_storage_2d<r32uint, write>;`,
  'field out': (name, at) =>
    `@group(0) @binding(${at}) var ${name}: texture_storage_2d<rg32uint, write>;`,
  'counts atomic': (name, at) =>
    `@group(0) @binding(${at}) var<storage, read_write> ${name}: array<atomic<u32>, ${BUCKETS}>;`,
  counts: (name, at) =>
    `@group(0) @binding(${at}) var<storage, read_write> ${name}: array<u32, ${BUCKETS}>;`,
  'spread out': (name, at) =>
    `@group(0) @binding(${at}) var<storage, read_write> ${name}: array<u32, 4>;`,
  spread: (name, at) =>
    `@group(0) @binding(${at}) var<storage, read> ${name}: array<u32, 4>;`,
  weights: (name, at) =>
    `@group(0) @binding(${at}) var<storage, read> ${name}: array<u32, ${WEIGHT_COUNT}>;`,
  found: (name, at) =>
    `@group(0) @binding(${at}) var<storage, read> ${name}: array<u32>;`,
  'found out': (name, at) =>
    `@group(0) @binding(${at}) var<storage, read_write> ${name}: array<u32>;`,
};

/** A workgroup's side, in threads. */
const WORKGROUP = 16;

/** Pure helpers, as the reference's. */
const WGSL_COMMON = /* wgsl */ `
const R: i32 = 3;
const NONE: u32 = 0xffffffffu;
const TARGET: u32 = 1u;
const BLOCKED: u32 = 2u;
const HOLE: u32 = 4u;
const IN_HOLE: u32 = 1u;
const AVOID: u32 = 2u;

fn fixed_of(v: vec4f) -> vec4i {
  return vec4i(floor(clamp(v, vec4f(-63.0), vec4f(63.0)) * 65536.0 + 0.5));
}
fn value_of(q: vec4i) -> vec4f {
  return vec4f(q) / 65536.0;
}
fn floor_div(a: i32, b: i32) -> i32 {
  var q = a / b;
  if (q * b > a) { q -= 1; }
  return q;
}
fn round_div(a: i32, n: i32) -> i32 {
  return floor_div(2 * a + n, 2 * n);
}
fn weighted_mean(high: i32, low: u32, weight: u32) -> i32 {
  let w = i32(weight);
  let a = floor_div(high, w);
  let rest = u32(high - a * w) * 4096u + low;
  return a * 4096 + i32((2u * rest + weight) / (2u * weight));
}
fn weighted_means(high: vec4i, low: vec4u, weight: u32) -> vec4i {
  return vec4i(
    weighted_mean(high.x, low.x, weight),
    weighted_mean(high.y, low.y, weight),
    weighted_mean(high.z, low.z, weight),
    weighted_mean(high.w, low.w, weight),
  );
}
fn hash3(a: u32, b: u32, c: u32) -> u32 {
  var h = a * 0x9e3779b1u + b * 0x85ebca77u + c * 0xc2b2ae3du;
  h = h ^ (h >> 16u);
  h = h * 0x7feb352du;
  h = h ^ (h >> 15u);
  h = h * 0x846ca68bu;
  return h ^ (h >> 16u);
}
fn pack(p: vec2i) -> u32 {
  return (u32(p.y) << 16u) | u32(p.x);
}
fn unpack(m: u32) -> vec2i {
  return vec2i(i32(m & 0xffffu), i32(m >> 16u));
}
fn bucket_of(cost: u32) -> u32 {
  if (cost < 8u) { return cost; }
  let m = firstLeadingBit(cost);
  return (m - 2u) * 8u + ((cost >> (m - 3u)) & 7u);
}
fn bucket_floor(bucket: u32) -> u32 {
  if (bucket < 8u) { return bucket; }
  let m = (bucket >> 3u) + 2u;
  return (8u + (bucket & 7u)) << (m - 3u);
}
`;

/** Reading a level's picture in fixed point (`fixed_at`, and `fixed_float` as floats). */
const WGSL_BASE = /* wgsl */ `
// Below full size a level's picture holds fixed point exactly (\`storeFixed\`,
// within ±63): read as it is, not rounded again. Set by the pipeline for
// the level (\`EXACT_LEVELS\`).
override exact_fixed = false;
// A pixel in fixed point, held as floats: whole numbers under 2^23, exact.
fn fixed_float(p: vec2i) -> vec4f {
  let v = textureLoad(base, p, 0);
  if (exact_fixed) { return v * 65536.0; }
  return floor(clamp(v, vec4f(-63.0), vec4f(63.0)) * 65536.0 + 0.5);
}
fn fixed_at(p: vec2i) -> vec4i {
  return vec4i(fixed_float(p));
}
`;

/**
 * Whether level \`level\` has anywhere to copy from (\`found\`), the same
 * in every thread of the workgroup: a kernel with nothing to do there
 * returns before reading its tile, the workgroup together.
 */
const WGSL_FOUND = /* wgsl */ `
var<workgroup> found_here: u32;
fn copies_from(level: u32, local: vec2u) -> bool {
  if (all(local == vec2u(0u))) { found_here = found[level]; }
  return workgroupUniformLoad(&found_here) != 0u;
}
`;

/**
 * The pixels round a workgroup's targets in fixed point, read once into
 * its memory (`load_tile`, before any thread returns), and a patch
 * distance from a target among them (`distance_here`): the sum of squares
 * of the values' differences in 1/1024ths of a unit, each at most 4095,
 * as the reference's \`distance\`.
 *
 * Worked out in floats, to the bit: the tile holds the fixed-point values
 * over 64 and the source's are scaled so too (powers of two, exact), so a
 * difference is a whole number of 1/64ths under 2^24 (exact), its floor
 * the integer \`>> 6\`, and its square at most 4095² < 2^24 (exact). Only
 * the sum, which may pass 2^24, is in whole numbers. Floats are what the
 * GPU works fastest; 32-bit integer products are not.
 */
const WGSL_TILE = /* wgsl */ `
const TILE: u32 = ${WORKGROUP + 6}u;
var<workgroup> tile: array<vec4f, ${(WORKGROUP + 6) ** 2}>;
fn load_tile(origin: vec2i, local: vec2u) {
  let size = vec2i(textureDimensions(base));
  for (var i = local.y * ${WORKGROUP}u + local.x; i < TILE * TILE; i += ${WORKGROUP ** 2}u) {
    let q = origin + vec2i(i32(i % TILE), i32(i / TILE));
    if (all(q >= vec2i(0)) && all(q < size)) { tile[i] = fixed_float(q) * (1.0 / 64.0); }
  }
  workgroupBarrier();
}
fn squares(a: vec4f, s: vec2i) -> u32 {
  let d = min(floor(abs(a - fixed_float(s) * (1.0 / 64.0))), vec4f(4095.0));
  let dd = vec4u(d * d);
  return dd.x + dd.y + dd.z + dd.w;
}
fn distance_here(t: vec2i, origin: vec2i, s: vec2i, bound: u32) -> u32 {
  let size = vec2i(textureDimensions(base));
  var sum = 0u;
  // Away from the edges (nearly every target) no pixel is past them: the
  // same sum in the same order, unchecked.
  if (all(t >= vec2i(R)) && all(t < size - R)) {
    let corner = t - origin - R;
    for (var dy = 0; dy <= 2 * R; dy++) {
      let row = u32(corner.y + dy) * TILE + u32(corner.x);
      let source = s + vec2i(-R, dy - R);
      for (var dx = 0; dx <= 2 * R; dx++) {
        sum += squares(tile[row + u32(dx)], source + vec2i(dx, 0));
        if (sum > bound) { return sum; }
      }
    }
    return sum;
  }
  for (var dy = -R; dy <= R; dy++) {
    let y = t.y + dy;
    if (y < 0 || y >= size.y) { continue; }
    let row = u32(y - origin.y) * TILE;
    for (var dx = -R; dx <= R; dx++) {
      let x = t.x + dx;
      if (x < 0 || x >= size.x) { continue; }
      sum += squares(tile[row + u32(x - origin.x)], vec2i(s.x + dx, s.y + dy));
      if (sum > bound) { return sum; }
    }
  }
  return sum;
}
`;

/**
 * Whether the patch at `s` cannot be nearer to the target at `t` than
 * `bound`, from the picture in fewer bits (`LOW`): its red, green and
 * blue in 1/1024ths of a unit, each held to 0–1023. Two of those differ
 * by at most one more than the 1/1024ths their values differ by (each
 * rounds down), and holding both to a range only brings them nearer, so
 * the sum of squares of one less than they differ by is never more than
 * `distance_here`'s: past `bound`, the patch would lose. `target` reads
 * the target's pixel as `distance_here` has it.
 */
const losesOf = (target: string) => /* wgsl */ `
fn loses(t: vec2i, origin: vec2i, s: vec2i, bound: u32) -> bool {
  if (bound == NONE) { return false; }
  let size = vec2i(textureDimensions(base));
  let least = max(t - R, vec2i(0)) - t;
  let most = min(t + R, size - 1) - t;
  var sum = 0u;
  for (var dy = least.y; dy <= most.y; dy++) {
    for (var dx = least.x; dx <= most.x; dx++) {
      let by = vec2i(dx, dy);
      let a = floor(clamp(${target}, vec3f(0.0), vec3f(1023.0)));
      let v = textureLoad(low, s + by, 0).r;
      let b = vec3f(vec3u(v, v >> 10u, v >> 20u) & vec3u(1023u));
      let d = max(abs(a - b) - 1.0, vec3f(0.0));
      sum += u32(dot(d, d));
      if (sum >= bound) { return true; }
    }
  }
  return false;
}
`;
const WGSL_LOSES = losesOf(
  'tile[u32(t.y + dy - origin.y) * TILE + u32(t.x + dx - origin.x)].rgb',
);
const WGSL_LOSES_DIRECT = losesOf('fixed_float(t + by).rgb * (1.0 / 64.0)');

/** `copies_from` with nothing shared. */
const WGSL_FOUND_DIRECT = /* wgsl */ `
fn copies_from(level: u32, local: vec2u) -> bool {
  return found[level] != 0u;
}
`;

/** `distance_here` with nothing shared: the same sum in the same order. */
const WGSL_TILE_DIRECT = /* wgsl */ `
fn load_tile(origin: vec2i, local: vec2u) {}
fn distance_here(t: vec2i, origin: vec2i, s: vec2i, bound: u32) -> u32 {
  let size = vec2i(textureDimensions(base));
  let least = max(t - R, vec2i(0)) - t;
  let most = min(t + R, size - 1) - t;
  var sum = 0u;
  for (var dy = least.y; dy <= most.y; dy++) {
    for (var dx = least.x; dx <= most.x; dx++) {
      let by = vec2i(dx, dy);
      let d = min(floor(abs((fixed_float(t + by) - fixed_float(s + by)) * (1.0 / 64.0))), vec4f(4095.0));
      let dd = vec4u(d * d);
      sum += dd.x + dd.y + dd.z + dd.w;
      if (sum > bound) { return sum; }
    }
  }
  return sum;
}
`;

/** Where patches may come from (`is_source`), and a random such place (`random_source`). */
const WGSL_SOURCES = /* wgsl */ `
fn is_source(p: vec2i) -> bool {
  let size = vec2i(textureDimensions(marks));
  if (p.x < R || p.y < R || p.x >= size.x - R || p.y >= size.y - R) { return false; }
  return (textureLoad(marks, p, 0).r & BLOCKED) == 0u;
}
fn random_source(p: vec2i, key: u32) -> u32 {
  if (u.sourcesW == 0u) { return NONE; }
  for (var i = 0u; i < ${SOURCE_TRIES}u; i++) {
    let sx = i32(u.sourcesX + hash3(u32(p.x), u32(p.y), hash3(key, i, 1u)) % u.sourcesW);
    let sy = i32(u.sourcesY + hash3(u32(p.x), u32(p.y), hash3(key, i, 2u)) % u.sourcesH);
    if (is_source(vec2i(sx, sy))) { return pack(vec2i(sx, sy)); }
  }
  return NONE;
}
`;

type Shader = {
  bindings: Record<string, Binding>;
  helpers: string[];
  /** The body of `main`, `id` the thread (vec2i). */
  main: string;
  /** The same with no memory shared, for the software adapter (what differs of it). */
  direct?: { helpers: string[]; main?: string };
};

/**
 * `vote`'s main: the matches of the patches over each pixel, read once
 * into the workgroup's memory (`shared`), or each as it is asked for.
 */
const voteMain = (shared: boolean) => /* wgsl */ `
  if (!copies_from(u.level, local.xy)) {
    if (id.x < i32(u.boxW) && id.y < i32(u.boxH)) {
      textureStore(part, id, textureLoad(base, id + vec2i(i32(u.boxX), i32(u.boxY)), 0));
    }
    return;
  }
  let grown = vec2i(i32(u.grownX), i32(u.grownY));
  let origin = vec2i(group * ${WORKGROUP}u) + vec2i(i32(u.boxX), i32(u.boxY)) - grown - R;
  let span = vec2i(textureDimensions(field));
${
  shared
    ? `  for (var i = local.y * ${WORKGROUP}u + local.x; i < ${(WORKGROUP + 6) ** 2}u; i += ${WORKGROUP ** 2}u) {
    let q = origin + vec2i(i32(i % ${WORKGROUP + 6}u), i32(i / ${WORKGROUP + 6}u));
    var f = vec2u(NONE, NONE);
    if (all(q >= vec2i(0)) && all(q < span)) { f = textureLoad(field, q, 0).rg; }
    fields[i] = f;
  }
  workgroupBarrier();`
    : ''
}
  if (id.x >= i32(u.boxW) || id.y >= i32(u.boxH)) { return; }
  let p = id + vec2i(i32(u.boxX), i32(u.boxY));
  if ((textureLoad(marks, p, 0).r & HOLE) == 0u || (u.uniform != 0u && found[u.coarserLevel] == 0u)) {
    textureStore(part, id, textureLoad(base, p, 0));
    return;
  }
  let size = vec2i(textureDimensions(base));
  let unit = max(1u, (spread[0] >> 7u) * u.share);
  var high = vec4i(0);
  var low = vec4u(0u);
  var weight = 0u;
  for (var ty = max(0, p.y - R); ty <= min(size.y - 1, p.y + R); ty++) {
    for (var tx = max(0, p.x - R); tx <= min(size.x - 1, p.x + R); tx++) {
      let t = vec2i(tx, ty);
${
  shared
    ? `      let at = t - grown - origin;
      let f = fields[u32(at.y) * ${WORKGROUP + 6}u + u32(at.x)];`
    : `      let q0 = t - grown;
      if (any(q0 < vec2i(0)) || any(q0 >= span)) { continue; }
      let f = textureLoad(field, q0, 0).rg;`
}
      if (f.r == NONE) { continue; }
      let wt = select(weights[min(${WEIGHT_COUNT - 1}u, f.g / unit)], 1u, u.uniform != 0u);
      let q = fixed_at(unpack(f.r) + p - t);
      high += i32(wt) * (q >> vec4u(12u));
      low += wt * vec4u(q & vec4i(4095));
      weight += wt;
    }
  }
  if (weight == 0u) {
    textureStore(part, id, textureLoad(base, p, 0));
    return;
  }
  textureStore(part, id, value_of(weighted_means(high, low, weight)));`;

const SHADERS: Record<KernelName, Shader> = {
  flags: {
    bindings: { hole: 'bits', avoid: 'bits', flags: 'bits out' },
    helpers: [],
    main: /* wgsl */ `
  let size = vec2i(textureDimensions(flags));
  if (id.x >= size.x || id.y >= size.y) { return; }
  var bits = 0u;
  let b = id - vec2i(i32(u.boxX), i32(u.boxY));
  if (b.x >= 0 && b.y >= 0 && b.x < i32(u.boxW) && b.y < i32(u.boxH) && textureLoad(hole, b, 0).r != 0u) {
    bits = IN_HOLE;
  }
  if (u.avoids != 0u && textureLoad(avoid, id, 0).r != 0u) { bits |= AVOID; }
  textureStore(flags, id, vec4u(bits, 0u, 0u, 0u));`,
  },
  halve: {
    bindings: {
      base: 'picture',
      flags: 'bits',
      next: 'picture out',
      nextFlags: 'bits out',
    },
    helpers: [WGSL_BASE],
    main: /* wgsl */ `
  let size = vec2i(textureDimensions(next));
  if (id.x >= size.x || id.y >= size.y) { return; }
  let size0 = vec2i(textureDimensions(base));
  var n = 0;
  var flag = 0u;
  var sum = vec4i(0);
  for (var dy = 0; dy < 2; dy++) {
    for (var dx = 0; dx < 2; dx++) {
      let c = id * 2 + vec2i(dx, dy);
      if (c.x >= size0.x || c.y >= size0.y) { continue; }
      flag |= textureLoad(flags, c, 0).r;
      sum += fixed_at(c);
      n++;
    }
  }
  let q = vec4i(round_div(sum.x, n), round_div(sum.y, n), round_div(sum.z, n), round_div(sum.w, n));
  textureStore(next, id, value_of(q));
  textureStore(nextFlags, id, vec4u(flag, 0u, 0u, 0u));`,
  },
  rows: {
    bindings: { flags: 'bits', rows: 'bits out' },
    helpers: [],
    main: /* wgsl */ `
  if (id.x >= i32(u.regionW) || id.y >= i32(u.regionH)) { return; }
  let p = id + vec2i(i32(u.regionX), i32(u.regionY));
  let width = i32(textureDimensions(flags).x);
  var any = 0u;
  for (var dx = -R; dx <= R; dx++) {
    let sx = p.x + dx;
    if (sx < 0 || sx >= width) { continue; }
    any |= textureLoad(flags, vec2i(sx, p.y), 0).r;
  }
  let own = textureLoad(flags, p, 0).r & IN_HOLE;
  let bits = select(0u, TARGET | BLOCKED, (any & IN_HOLE) != 0u)
    | select(0u, BLOCKED, (any & AVOID) != 0u)
    | select(0u, HOLE, own != 0u);
  textureStore(rows, p, vec4u(bits, 0u, 0u, 0u));`,
  },
  columns: {
    bindings: { rows: 'bits', marks: 'bits out' },
    helpers: [],
    main: /* wgsl */ `
  if (id.x >= i32(u.regionW) || id.y >= i32(u.regionH)) { return; }
  let p = id + vec2i(i32(u.regionX), i32(u.regionY));
  let height = i32(textureDimensions(rows).y);
  var any = 0u;
  for (var dy = -R; dy <= R; dy++) {
    let sy = p.y + dy;
    if (sy < 0 || sy >= height) { continue; }
    any |= textureLoad(rows, vec2i(p.x, sy), 0).r;
  }
  let bits = (any & (TARGET | BLOCKED)) | (textureLoad(rows, p, 0).r & HOLE);
  textureStore(marks, p, vec4u(bits, 0u, 0u, 0u));`,
  },
  sources: {
    bindings: { marks: 'bits', found: 'found out' },
    helpers: [WGSL_SOURCES],
    main: /* wgsl */ `
  if (id.x >= i32(u.sourcesW) || id.y >= i32(u.sourcesH)) { return; }
  if (is_source(id + vec2i(i32(u.sourcesX), i32(u.sourcesY)))) { found[u.level] = 1u; }`,
  },
  smooth: {
    bindings: { base: 'picture', marks: 'bits', part: 'picture out' },
    helpers: [WGSL_BASE],
    main: /* wgsl */ `
  if (id.x >= i32(u.boxW) || id.y >= i32(u.boxH)) { return; }
  let p = id + vec2i(i32(u.boxX), i32(u.boxY));
  let size = vec2i(textureDimensions(base));
  if ((textureLoad(marks, p, 0).r & HOLE) == 0u) {
    textureStore(part, id, textureLoad(base, p, 0));
    return;
  }
  var directions = array<vec2i, 8>(
    vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1),
    vec2i(1, 1), vec2i(-1, -1), vec2i(1, -1), vec2i(-1, 1),
  );
  var high = vec4i(0);
  var low = vec4u(0u);
  var weight = 0u;
  for (var d = 0; d < 8; d++) {
    let step = directions[d];
    var k = 1;
    loop {
      let s = p + step * k;
      if (s.x < 0 || s.y < 0 || s.x >= size.x || s.y >= size.y) { break; }
      if ((textureLoad(marks, s, 0).r & HOLE) != 0u) {
        k++;
        continue;
      }
      let wk = 16384u / u32(k * k * (step.x * step.x + step.y * step.y));
      let q = fixed_at(s);
      high += i32(wk) * (q >> vec4u(12u));
      low += wk * vec4u(q & vec4i(4095));
      weight += wk;
      break;
    }
  }
  if (weight == 0u) {
    textureStore(part, id, textureLoad(base, p, 0));
    return;
  }
  textureStore(part, id, value_of(weighted_means(high, low, weight)));`,
  },
  upsample: {
    bindings: {
      base: 'picture',
      marks: 'bits',
      coarser: 'picture',
      found: 'found',
      part: 'picture out',
    },
    helpers: [],
    main: /* wgsl */ `
  if (id.x >= i32(u.boxW) || id.y >= i32(u.boxH)) { return; }
  let p = id + vec2i(i32(u.boxX), i32(u.boxY));
  if ((textureLoad(marks, p, 0).r & HOLE) == 0u) {
    textureStore(part, id, textureLoad(base, p, 0));
    return;
  }
  let size = vec2i(textureDimensions(coarser));
  let parent = vec2i(min(size.x - 1, p.x >> 1u), min(size.y - 1, p.y >> 1u));
  if (found[u.coarserLevel] == 0u) {
    let other = clamp(parent + (p & vec2i(1)) * 2 - 1, vec2i(0), size - 1);
    let sum = 9 * fixed_of(textureLoad(coarser, parent, 0))
      + 3 * (fixed_of(textureLoad(coarser, vec2i(other.x, parent.y), 0))
        + fixed_of(textureLoad(coarser, vec2i(parent.x, other.y), 0)))
      + fixed_of(textureLoad(coarser, other, 0));
    textureStore(part, id, value_of(vec4i(
      round_div(sum.x, 16), round_div(sum.y, 16), round_div(sum.z, 16), round_div(sum.w, 16),
    )));
    return;
  }
  textureStore(part, id, textureLoad(coarser, parent, 0));`,
  },
  start: {
    bindings: {
      marks: 'bits',
      coarserMarks: 'bits',
      coarserField: 'bits',
      found: 'found',
      field: 'field out',
    },
    helpers: [WGSL_SOURCES],
    main: /* wgsl */ `
  if (id.x >= i32(u.grownW) || id.y >= i32(u.grownH)) { return; }
  let p = id + vec2i(i32(u.grownX), i32(u.grownY));
  var s = NONE;
  if ((textureLoad(marks, p, 0).r & TARGET) != 0u && found[u.level] != 0u) {
    if (u.coarser != 0u) {
      let size = vec2i(textureDimensions(coarserMarks));
      let parent = vec2i(min(size.x - 1, p.x >> 1u), min(size.y - 1, p.y >> 1u));
      if ((textureLoad(coarserMarks, parent, 0).r & TARGET) != 0u) {
        let m = textureLoad(coarserField, parent - vec2i(i32(u.coarserX), i32(u.coarserY)), 0).r;
        if (m != NONE) {
          let c = unpack(m) * 2 + (p & vec2i(1));
          if (is_source(c)) { s = pack(c); }
        }
      }
    }
    if (s == NONE) { s = random_source(p, u.key); }
  }
  textureStore(field, id, vec4u(s, NONE, 0u, 0u));`,
  },
  measure: {
    bindings: {
      base: 'picture',
      marks: 'bits',
      field: 'bits',
      found: 'found',
      next: 'field out',
    },
    helpers: [WGSL_BASE, WGSL_TILE, WGSL_FOUND],
    direct: { helpers: [WGSL_BASE, WGSL_TILE_DIRECT, WGSL_FOUND_DIRECT] },
    main: /* wgsl */ `
  let inside = id.x < i32(u.grownW) && id.y < i32(u.grownH);
  if (!copies_from(u.level, local.xy)) {
    if (inside) { textureStore(next, id, vec4u(textureLoad(field, id, 0).r, NONE, 0u, 0u)); }
    return;
  }
  let origin = vec2i(group * ${WORKGROUP}u) + vec2i(i32(u.grownX), i32(u.grownY)) - R;
  load_tile(origin, local.xy);
  if (!inside) { return; }
  let p = id + vec2i(i32(u.grownX), i32(u.grownY));
  let m = textureLoad(field, id, 0).r;
  var cost = NONE;
  if ((textureLoad(marks, p, 0).r & TARGET) != 0u && m != NONE) {
    cost = distance_here(p, origin, unpack(m), NONE);
  }
  textureStore(next, id, vec4u(m, cost, 0u, 0u));`,
  },
  search: {
    bindings: {
      base: 'picture',
      marks: 'bits',
      field: 'bits',
      found: 'found',
      next: 'field out',
    },
    helpers: [WGSL_BASE, WGSL_TILE, WGSL_LOSES, WGSL_SOURCES, WGSL_FOUND],
    direct: {
      helpers: [
        WGSL_BASE,
        WGSL_TILE_DIRECT,
        WGSL_LOSES_DIRECT,
        WGSL_SOURCES,
        WGSL_FOUND_DIRECT,
      ],
    },
    main: /* wgsl */ `
  let inside = id.x < i32(u.grownW) && id.y < i32(u.grownH);
  if (!copies_from(u.level, local.xy)) {
    if (inside) { textureStore(next, id, textureLoad(field, id, 0)); }
    return;
  }
  let origin = vec2i(group * ${WORKGROUP}u) + vec2i(i32(u.grownX), i32(u.grownY)) - R;
  load_tile(origin, local.xy);
  if (!inside) { return; }
  let p = id + vec2i(i32(u.grownX), i32(u.grownY));
  let f = textureLoad(field, id, 0);
  var best = f.r;
  var cost = f.g;
  // A perfect match stays: nothing can cost less.
  if ((textureLoad(marks, p, 0).r & TARGET) != 0u && cost != 0u) {
    var neighbours = array<vec2i, 4>(vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1));
    var tried = array<u32, 3>(NONE, NONE, NONE);
    for (var n = 0; n < 4; n++) {
      let d = neighbours[n] * i32(u.jump);
      let q = id + d;
      if (q.x < 0 || q.y < 0 || q.x >= i32(u.grownW) || q.y >= i32(u.grownH)) { continue; }
      if ((textureLoad(marks, p + d, 0).r & TARGET) == 0u) { continue; }
      let m = textureLoad(field, q, 0).r;
      if (m == NONE) { continue; }
      let c = unpack(m) - d;
      if (!is_source(c)) { continue; }
      let s = pack(c);
      if (s == best || s == tried[0] || s == tried[1] || s == tried[2]) { continue; }
      if (n < 3) { tried[n] = s; }
      if (loses(p, origin, c, cost)) { continue; }
      let e = distance_here(p, origin, c, cost);
      if (e < cost) {
        best = s;
        cost = e;
      }
    }
    for (var i = 0u; i < u.tries; i++) {
      var s: u32;
      if (best == NONE) {
        s = random_source(p, hash3(u.key, i, 3u));
        if (s == NONE) { continue; }
      } else {
        let radius = i32(u.reach >> i);
        let span = u32(2 * radius + 1);
        let c = unpack(best) + vec2i(
          i32(hash3(u32(p.x), u32(p.y), hash3(u.key, i, 1u)) % span) - radius,
          i32(hash3(u32(p.x), u32(p.y), hash3(u.key, i, 2u)) % span) - radius,
        );
        if (!is_source(c)) { continue; }
        s = pack(c);
        if (s == best) { continue; }
      }
      if (loses(p, origin, unpack(s), cost)) { continue; }
      let e = distance_here(p, origin, unpack(s), cost);
      if (e < cost) {
        best = s;
        cost = e;
      }
    }
  }
  textureStore(next, id, vec4u(best, cost, 0u, 0u));`,
  },
  count: {
    bindings: { marks: 'bits', field: 'bits', counts: 'counts atomic' },
    // The workgroup's own counts first, then added to the whole once.
    helpers: [`var<workgroup> own: array<atomic<u32>, ${BUCKETS}>;`],
    main: /* wgsl */ `
  let index = local.y * ${WORKGROUP}u + local.x;
  for (var b = index; b < ${BUCKETS}u; b += ${WORKGROUP ** 2}u) { atomicStore(&own[b], 0u); }
  workgroupBarrier();
  if (id.x < i32(u.grownW) && id.y < i32(u.grownH)) {
    let cost = textureLoad(field, id, 0).g;
    let p = id + vec2i(i32(u.grownX), i32(u.grownY));
    if ((textureLoad(marks, p, 0).r & TARGET) != 0u && cost != NONE) {
      atomicAdd(&own[bucket_of(cost)], 1u);
    }
  }
  workgroupBarrier();
  for (var b = index; b < ${BUCKETS}u; b += ${WORKGROUP ** 2}u) {
    let n = atomicLoad(&own[b]);
    if (n > 0u) { atomicAdd(&counts[b], n); }
  }`,
    direct: {
      helpers: [],
      main: /* wgsl */ `
  if (id.x < i32(u.grownW) && id.y < i32(u.grownH)) {
    let cost = textureLoad(field, id, 0).g;
    let p = id + vec2i(i32(u.grownX), i32(u.grownY));
    if ((textureLoad(marks, p, 0).r & TARGET) != 0u && cost != NONE) {
      atomicAdd(&counts[bucket_of(cost)], 1u);
    }
  }`,
    },
  },
  spread: {
    bindings: { counts: 'counts', spread: 'spread out' },
    helpers: [],
    main: /* wgsl */ `
  if (id.x > 0 || id.y > 0) { return; }
  var total = 0u;
  for (var b = 0u; b < ${BUCKETS}u; b++) { total += counts[b]; }
  let at = (total * 3u) / 4u;
  var seen = 0u;
  var found = 1u;
  for (var b = 0u; b < ${BUCKETS}u; b++) {
    seen += counts[b];
    if (seen > at) {
      found = max(1u, bucket_floor(b));
      break;
    }
  }
  for (var b = 0u; b < ${BUCKETS}u; b++) { counts[b] = 0u; }
  spread[0] = found;`,
  },
  vote: {
    bindings: {
      base: 'picture',
      marks: 'bits',
      field: 'bits',
      weights: 'weights',
      spread: 'spread',
      found: 'found',
      part: 'picture out',
    },
    // The matches of the patches over the workgroup's pixels, read once.
    helpers: [
      WGSL_BASE,
      WGSL_FOUND,
      `var<workgroup> fields: array<vec2u, ${(WORKGROUP + 6) ** 2}>;`,
    ],
    main: voteMain(true),
    direct: { helpers: [WGSL_BASE, WGSL_FOUND_DIRECT], main: voteMain(false) },
  },
};

/** Workgroups across a dispatch of those that hold a target: a long list goes over 65,535 in one row. */
const LISTED = 256;
/** Words before the list: what is dispatched (x, y, z), then how many there are. */
const LIST_HEAD = 4;

/**
 * The workgroups of a level's field that hold a target, one thread each:
 * their places into `groups`, and how many rows of `LISTED` they are.
 */
const GROUPS = /* wgsl */ `
struct Values { grownX: u32, grownY: u32, grownW: u32, grownH: u32 }
@group(0) @binding(0) var<uniform> u: Values;
@group(0) @binding(1) var marks: texture_2d<u32>;
@group(0) @binding(2) var<storage, read_write> groups: array<atomic<u32>>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) at: vec3u) {
  let start = at.xy * ${WORKGROUP}u;
  let span = vec2u(u.grownW, u.grownH);
  if (any(start >= span)) { return; }
  let end = min(start + ${WORKGROUP}u, span);
  for (var y = start.y; y < end.y; y++) {
    for (var x = start.x; x < end.x; x++) {
      if ((textureLoad(marks, vec2u(x + u.grownX, y + u.grownY), 0).r & 1u) == 0u) { continue; }
      let k = atomicAdd(&groups[3], 1u);
      atomicStore(&groups[${LIST_HEAD}u + k], (at.y << 16u) | at.x);
      atomicMax(&groups[1], k / ${LISTED}u + 1u);
      return;
    }
  }
}
`;

/** A level's picture in fewer bits, for `loses`: red, green and blue, 10 bits each. */
const LOW = /* wgsl */ `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var low: texture_storage_2d<r32uint, write>;
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(low))) { return; }
  // In fixed point first, as \`fixed_float\`, then its 1/1024ths.
  let q = floor(clamp(textureLoad(base, id.xy, 0).rgb, vec3f(-63.0), vec3f(63.0)) * 65536.0 + 0.5);
  let v = vec3u(clamp(floor(q * (1.0 / 64.0)), vec3f(0.0), vec3f(1023.0)));
  textureStore(low, id.xy, vec4u(v.r | (v.g << 10u) | (v.b << 20u), 0u, 0u, 0u));
}
`;

/** The kernel run on the listed workgroups alone (`GROUPS`), the list and the picture in fewer bits (`LOW`) bound after its grids. */
const isListed = (name: KernelName) => name === 'search';

/** A kernel's WGSL: its uniforms at binding 0, then what it reads and writes in `KERNELS`' order; its `direct` where asked. */
export function shaderOf(name: KernelName, direct = false): string {
  const kernel = KERNELS[name];
  const own = SHADERS[name];
  const shader = direct ? { ...own, ...own.direct } : own;
  const names = [...kernel.reads, ...kernel.writes] as string[];
  const fields = [...kernel.uniforms] as string[];
  const uniform = `struct Values {
${(fields.length ? fields : ['unused']).map((field) => `  ${field}: u32,`).join('\n')}
}
@group(0) @binding(0) var<uniform> u: Values;`;
  const bindings = names
    .map((grid, i) => DECLARATIONS[shader.bindings[grid]](grid, i + 1))
    .join('\n');
  const listed = isListed(name);
  return /* wgsl */ `
${uniform}
${bindings}
${
  listed
    ? `@group(0) @binding(${names.length + 1}) var<storage, read> groups: array<u32>;
@group(0) @binding(${names.length + 2}) var low: texture_2d<u32>;`
    : ''
}
${WGSL_COMMON}
${shader.helpers.join('\n')}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(
  @builtin(local_invocation_id) local: vec3u,
  @builtin(workgroup_id) dispatched: vec3u,
) {
  _ = u;
${
  listed
    ? `  let listed = dispatched.y * ${LISTED}u + dispatched.x;
  if (listed >= groups[3]) { return; }
  let group = vec2u(unpack(groups[${LIST_HEAD}u + listed]));`
    : '  let group = dispatched.xy;'
}
  let id = vec2i(group * ${WORKGROUP}u + local.xy);
${shader.main}
}
`;
}

/** A grid on the GPU: a texture (a picture's, or one of u32) or a storage buffer. */
export type GpuGrid = {
  width: number;
  height: number;
  texture: GPUTexture | null;
  buffer: GPUBuffer | null;
  /** A picture from the pool (`newPicture`): it goes back to it. */
  picture: Picture | null;
};

/** Kernels that read a level's picture in fixed point (\`fixed_at\`): a pipeline for full size and one for below. */
const EXACT_LEVELS: ReadonlySet<KernelName> = new Set([
  'measure',
  'search',
  'vote',
]);

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, name: KernelName, below: boolean) {
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  const key = below ? `${name} below` : name;
  let pipeline = made.get(key);
  if (!pipeline) {
    const label = `fill ${name}`;
    pipeline = device.createComputePipeline({
      label,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          label,
          code: shaderOf(name, isSoftwareDevice(device)),
        }),
        entryPoint: 'main',
        ...(below ? { constants: { exact_fixed: 1 } } : {}),
      },
    });
    made.set(key, pipeline);
  }
  return pipeline;
}

/**
 * The kernels on a device: each run a compute pass in one command encoder
 * (`submit` sends it), its uniforms a small buffer of their own. What is
 * let go is destroyed once the work using it is sent.
 */
export class GpuRunner implements Runner<GpuGrid> {
  private encoder: GPUCommandEncoder;
  private readonly spent: { destroy(): void }[] = [];
  /** What a level's searches read beside its grids, by its marks: the workgroups that hold a target (`GROUPS`) and its picture in fewer bits (`LOW`). Let go with them. */
  private readonly beside = new Map<
    GpuGrid,
    { list: GPUBuffer; low: GPUTexture }
  >();

  constructor(private readonly device: GPUDevice) {
    this.encoder = device.createCommandEncoder({ label: 'fill' });
  }

  private texture(
    width: number,
    height: number,
    format: GPUTextureFormat,
    usage = TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING,
  ): GpuGrid {
    const texture = this.device.createTexture({
      label: `fill ${format}`,
      size: [width, height],
      format,
      usage,
    });
    return { width, height, texture, buffer: null, picture: null };
  }

  picture(width: number, height: number): GpuGrid {
    const picture = newPicture(this.device, width, height);
    return { width, height, texture: picture.texture, buffer: null, picture };
  }

  /** `picture` as a grid the fill writes in (its own: it is never let go here). */
  given(picture: Picture): GpuGrid {
    const { width, height, texture } = picture;
    return { width, height, texture, buffer: null, picture: null };
  }

  bits(width: number, height: number) {
    return this.texture(width, height, 'r32uint');
  }

  /** The caller's texture as a grid the fill reads (never let go here). */
  held(texture: GPUTexture, width: number, height: number): GpuGrid {
    return { width, height, texture, buffer: null, picture: null };
  }

  field(width: number, height: number) {
    return this.texture(width, height, 'rg32uint');
  }

  list(values: Uint32Array | number): GpuGrid {
    const length = typeof values === 'number' ? values : values.length;
    const buffer = this.device.createBuffer({
      label: 'fill list',
      size: Math.ceil((length * 4) / 16) * 16,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    if (typeof values !== 'number') {
      this.device.queue.writeBuffer(buffer, 0, values);
    }
    return { width: length, height: 1, texture: null, buffer, picture: null };
  }

  bitsOf(values: Uint8Array, width: number, height: number): GpuGrid {
    const grid = this.texture(
      width,
      height,
      'r8uint',
      TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
    );
    this.device.queue.writeTexture(
      { texture: grid.texture as GPUTexture },
      values,
      { bytesPerRow: width, rowsPerImage: height },
      [width, height],
    );
    return grid;
  }

  /**
   * What a level's searches read beside its grids (`beside`), made as the
   * first asks. The picture's hole changes with every vote, but no patch
   * a search tries has a pixel of it: read once.
   */
  private besideOf(
    { base, marks }: Record<string, GpuGrid>,
    uniforms: Record<string, number>,
  ) {
    const known = this.beside.get(marks);
    if (known) return known;
    const made = { list: this.listOf(marks, uniforms), low: this.lowOf(base) };
    this.beside.set(marks, made);
    return made;
  }

  /** One compute pass of `code` over `groups` workgroups, what it reads and writes bound in order. */
  private pass(
    label: string,
    code: string,
    resources: GPUBindingResource[],
    groups: [number, number],
  ) {
    const { device } = this;
    const pipeline = computePipeline(device, label, code);
    const pass = this.encoder.beginComputePass({ label });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: resources.map((resource, binding) => ({ binding, resource })),
      }),
    );
    pass.dispatchWorkgroups(...groups);
    pass.end();
  }

  private listOf(marks: GpuGrid, uniforms: Record<string, number>) {
    const { device } = this;
    const { grownX, grownY, grownW, grownH } = uniforms;
    const across = Math.ceil(grownW / WORKGROUP);
    const down = Math.ceil(grownH / WORKGROUP);
    const list = device.createBuffer({
      label: 'fill groups',
      size: (LIST_HEAD + across * down) * 4,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST | BUFFER.INDIRECT,
    });
    device.queue.writeBuffer(list, 0, new Uint32Array([LISTED, 0, 1, 0]));
    const box = device.createBuffer({
      label: 'fill groups values',
      size: 16,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(
      box,
      0,
      new Uint32Array([grownX, grownY, grownW, grownH]),
    );
    this.spent.push(box);
    this.pass(
      'fill groups',
      GROUPS,
      [
        { buffer: box },
        (marks.texture as GPUTexture).createView(),
        { buffer: list },
      ],
      [Math.ceil(across / 8), Math.ceil(down / 8)],
    );
    return list;
  }

  private lowOf(base: GpuGrid) {
    const { width, height } = base;
    const low = this.bits(width, height).texture as GPUTexture;
    this.pass(
      'fill low',
      LOW,
      [(base.texture as GPUTexture).createView(), low.createView()],
      [Math.ceil(width / WORKGROUP), Math.ceil(height / WORKGROUP)],
    );
    return low;
  }

  run(
    name: KernelName,
    [width, height]: [number, number],
    grids: Record<string, GpuGrid>,
    uniforms: Record<string, number>,
  ) {
    const { device } = this;
    const kernel = KERNELS[name];
    const fields = kernel.uniforms as readonly string[];
    const numbers = new Uint32Array(
      Math.max(4, Math.ceil(fields.length / 4) * 4),
    );
    fields.forEach((field, i) => {
      numbers[i] = uniforms[field];
    });
    const uniform = device.createBuffer({
      label: `fill ${name} values`,
      size: numbers.byteLength,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(uniform, 0, numbers);
    this.spent.push(uniform);
    const pipeline = pipelineOf(
      device,
      name,
      EXACT_LEVELS.has(name) && uniforms.level > 0,
    );
    const names = [...kernel.reads, ...kernel.writes] as string[];
    const beside = isListed(name) ? this.besideOf(grids, uniforms) : null;
    // How large a listed one is can't be read off its dispatch (the G5
    // bench tells a fill's levels apart by it): said here.
    const across = `${Math.ceil(width / WORKGROUP)}×${Math.ceil(height / WORKGROUP)}`;
    const compute = this.encoder.beginComputePass({
      label: `fill ${name}${beside ? ` ${across}` : ''}`,
    });
    compute.setPipeline(pipeline);
    compute.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          ...names.map((grid, i) => {
            const { texture, buffer } = grids[grid];
            return {
              binding: i + 1,
              resource: texture
                ? texture.createView()
                : { buffer: buffer as GPUBuffer },
            };
          }),
          ...(beside
            ? [
                {
                  binding: names.length + 1,
                  resource: { buffer: beside.list },
                },
                {
                  binding: names.length + 2,
                  resource: beside.low.createView(),
                },
              ]
            : []),
        ],
      }),
    );
    if (beside) compute.dispatchWorkgroupsIndirect(beside.list, 0);
    else {
      compute.dispatchWorkgroups(
        Math.ceil(width / WORKGROUP),
        Math.ceil(height / WORKGROUP),
      );
    }
    compute.end();
  }

  copy(part: GpuGrid, picture: GpuGrid, x: number, y: number) {
    this.encoder.copyTextureToTexture(
      { texture: part.texture as GPUTexture },
      { texture: picture.texture as GPUTexture, origin: [x, y] },
      [part.width, part.height],
    );
  }

  free(grid: GpuGrid) {
    const beside = this.beside.get(grid);
    if (beside) {
      this.beside.delete(grid);
      this.spent.push(beside.list, beside.low);
    }
    if (grid.picture) closePicture(this.device, grid.picture);
    else if (grid.texture) this.spent.push(grid.texture);
    else if (grid.buffer) this.spent.push(grid.buffer);
  }

  /** Sends the work encoded so far; what was let go goes once it is sent. */
  flush() {
    this.device.queue.submit([this.encoder.finish()]);
    for (const spent of this.spent.splice(0)) spent.destroy();
    this.encoder = this.device.createCommandEncoder({ label: 'fill' });
  }
}

const holePipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

/**
 * Where to fill in `box` of `picture`, as `gpuFill` takes it: an r32uint
 * texture of the box's size, 1 where `test` (WGSL `fn hole(c: vec4f) ->
 * bool`) says, worked out on the GPU. The caller destroys it.
 */
export function holeOnGpu(
  device: GPUDevice,
  picture: Picture,
  box: PixelBox,
  test: string,
): GPUTexture {
  let made = holePipelines.get(device);
  if (!made) {
    made = new Map();
    holePipelines.set(device, made);
  }
  let pipeline = made.get(test);
  if (!pipeline) {
    const code = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var holes: texture_storage_2d<r32uint, write>;
@group(0) @binding(2) var<uniform> at: vec2u;
${test}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(holes))) { return; }
  let c = textureLoad(input, id.xy + at, 0);
  textureStore(holes, id.xy, vec4u(select(0u, 1u, hole(c)), 0u, 0u, 0u));
}
`;
    pipeline = device.createComputePipeline({
      label: 'fill hole',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'fill hole', code }),
        entryPoint: 'main',
      },
    });
    made.set(test, pipeline);
  }
  const texture = device.createTexture({
    label: 'fill hole',
    size: [box.width, box.height],
    format: 'r32uint',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING,
  });
  const at = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(at, 0, new Uint32Array([box.x, box.y, 0, 0]));
  const encoder = device.createCommandEncoder({ label: 'fill hole' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: { buffer: at } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.ceil(box.width / WORKGROUP),
    Math.ceil(box.height / WORKGROUP),
  );
  pass.end();
  device.queue.submit([encoder.finish()]);
  at.destroy();
  return texture;
}

/**
 * Fills the hole in `area` on the GPU, in place (`area` is the caller's
 * own: its hole is written): `hole` is 1 where to fill in `box` (its
 * size, on the area: bytes, or a texture `holeOnGpu` made), `avoid` 1
 * where patches may not come from (the area's size), `sampled` the box
 * round where they may. A new picture of the hole's box as filled.
 */
export function gpuFill(
  device: GPUDevice,
  area: Picture,
  box: PixelBox,
  hole: Uint8Array | GPUTexture,
  avoid: Uint8Array | undefined,
  sampled: PixelBox | null,
  seed: number,
): Picture {
  const runner = new GpuRunner(device);
  const levels = planFill(
    area.width,
    area.height,
    box,
    sampled,
    Boolean(avoid),
  );
  const holeGrid =
    hole instanceof Uint8Array
      ? runner.bitsOf(hole, box.width, box.height)
      : runner.held(hole, box.width, box.height);
  const avoidGrid = avoid
    ? runner.bitsOf(avoid, area.width, area.height)
    : null;
  const driver = new FillDriver(
    runner,
    levels,
    runner.given(area),
    holeGrid,
    avoidGrid,
  );
  runFill(driver, levels, seed);
  if (hole instanceof Uint8Array) runner.free(holeGrid);
  if (avoidGrid) runner.free(avoidGrid);
  runner.flush();
  return (driver.result as GpuGrid).picture as Picture;
}
