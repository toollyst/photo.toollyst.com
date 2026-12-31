import { dabBins } from '../../../brush/dab-bins';
import type { Dab } from '../../../brush/dabs';
import { type BrushTip, dabReach } from '../../../brush/paint';
import { type GatherPass, runGatherPass } from '../gather';
import type { Picture } from '../picture';

/*
 * Worker only. A brush stroke's dabs stamped on the GPU into its own
 * paint, as `brush/paint.ts`'s `paintedStroke` stamps them: each pixel
 * of the stroke's box lays the dabs that reach it (`dabBins`, its tile's
 * list) in order, each over the last (premultiplied, so low flow builds up
 * where they overlap), a round tip by `tipCover`'s rule or a sampled one
 * read between its texels as `tipAt` reads it; then the brush's opacity.
 * The stroke's dabs (where, how big, turned, their jitter) come from
 * `strokeDabs`, the same seeds. Each dab's middle is kept as a whole
 * pixel and a fraction, so a pixel's distance from it is as exact in f32
 * however large the picture. A tip with noise, a dual tip, a texture, a
 * pattern or wet edges is stamped on the CPU (`dabsAlone`).
 */

/** The side of the tiles dabs are sorted into. */
const TILE = 16;
/** Numbers kept for each dab (`DABS` reads them). */
const DAB = 20;
/** The most a table may hold for its places to be whole f32 numbers. */
const EXACT = 2 ** 24;

/**
 * The stroke's own paint over its box (premultiplied): from the box's
 * tile lists (`table` from 0), the dabs (from `dabs`, `DAB` numbers each:
 * a whole pixel and a fraction across and down, the reach cut to the box,
 * radius, cos, sin, roundness, flips, alpha, color, size) and a sampled
 * tip's texels (from `tip`).
 */
const DABS: GatherPass = {
  name: 'brush dabs',
  inputs: 0,
  values: [
    'columns',
    'tile',
    'list',
    'dabs',
    'tip',
    'tipW',
    'tipH',
    'sampled',
    'hardness',
    'aliased',
    'opacity',
  ],
  table: true,
  code: /* wgsl */ `
fn tip_at(x: f32, y: f32) -> f32 {
  let fx = x - 0.5;
  let fy = y - 0.5;
  let x0 = floor(fx);
  let y0 = floor(fy);
  let tx = fx - x0;
  let ty = fy - y0;
  let w = i32(values.tipW);
  let h = i32(values.tipH);
  var sum = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let sx = i32(x0) + i32(k & 1u);
    let sy = i32(y0) + i32(k >> 1u);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) { continue; }
    let wx = select(1.0 - tx, tx, (k & 1u) == 1u);
    let wy = select(1.0 - ty, ty, (k >> 1u) == 1u);
    sum += table[u32(values.tip) + u32(sy * w + sx)] * wx * wy;
  }
  return sum / 255.0;
}
fn round_cover(dx: f32, dy: f32, at: u32) -> f32 {
  let radius = table[at + 8u];
  let c = table[at + 9u];
  let s = table[at + 10u];
  let ro = table[at + 11u];
  let u = (dx * c + dy * s) / radius;
  let v = (-dx * s + dy * c) / (radius * ro);
  let d = sqrt(u * u + v * v);
  if (values.aliased > 0.5) { return select(0.0, 1.0, d <= 1.0); }
  let edge = clamp((1.0 - d) * radius * ro + 0.5, 0.0, 1.0);
  let hard = values.hardness;
  if (d <= hard || hard >= 1.0) { return edge; }
  let t = (d - hard) / (1.0 - hard);
  let fall = 1.0 - t * t * (3.0 - 2.0 * t);
  return max(0.0, min(edge, fall));
}
fn sampled_cover(dx: f32, dy: f32, at: u32) -> f32 {
  let c = table[at + 9u];
  let s = table[at + 10u];
  var u = dx * c + dy * s;
  var v = (-dx * s + dy * c) / table[at + 11u];
  if (table[at + 12u] > 0.5) { u = -u; }
  if (table[at + 13u] > 0.5) { v = -v; }
  let scale = max(values.tipW, values.tipH) / table[at + 18u];
  let cover = tip_at(u * scale + values.tipW / 2.0, v * scale + values.tipH / 2.0);
  if (values.aliased > 0.5) { return select(0.0, 1.0, cover >= 0.5); }
  return cover;
}
fn pixel(p: vec2i) -> vec4f {
  let side = i32(values.tile);
  let t = u32((p.y / side) * i32(values.columns) + p.x / side);
  let first = u32(table[t]);
  let last = u32(table[t + 1u]);
  var acc = vec4f(0.0);
  for (var k = first; k < last; k++) {
    let at = u32(values.dabs) + u32(table[u32(values.list) + k]) * ${DAB}u;
    if (p.x < i32(table[at + 4u]) || p.x >= i32(table[at + 5u]) ||
        p.y < i32(table[at + 6u]) || p.y >= i32(table[at + 7u])) { continue; }
    let dx = f32(p.x - i32(table[at])) + 0.5 - table[at + 1u];
    let dy = f32(p.y - i32(table[at + 2u])) + 0.5 - table[at + 3u];
    var cover = 0.0;
    if (values.sampled > 0.5) { cover = sampled_cover(dx, dy, at); }
    else { cover = round_cover(dx, dy, at); }
    if (cover <= 0.0) { continue; }
    let a = cover * table[at + 14u];
    let keep = 1.0 - a;
    let color = vec3f(table[at + 15u], table[at + 16u], table[at + 17u]);
    acc = vec4f(color * a + acc.rgb * keep, a + acc.a * keep);
  }
  return acc * values.opacity;
}
`,
};

/**
 * `dabs` (from `strokeDabs`) stamped over `box` (`dabsBox`) with `tip`
 * at `opacity` (0–1): the stroke's own paint, premultiplied, a new
 * `box`-sized picture; null when the stroke is too large for the pass
 * to index (the caller stamps it on the CPU).
 */
export function dabsPicture(
  device: GPUDevice,
  dabs: readonly Dab[],
  box: { x: number; y: number; width: number; height: number },
  { tip, hardness, aliased }: BrushTip,
  opacity: number,
): Picture | null {
  const sampled = tip !== null;
  const bins = dabBins(dabs, box, TILE, sampled);
  const list = bins.starts.length;
  const at = list + bins.list.length;
  const tipAt = at + dabs.length * DAB;
  const size = tipAt + (tip ? tip.data.length : 0);
  if (size >= EXACT) return null;
  const table = new Float32Array(Math.max(1, size));
  table.set(bins.starts, 0);
  table.set(bins.list, list);
  dabs.forEach((dab, index) => {
    const r = dabReach(dab, sampled);
    const x = dab.x - box.x;
    const y = dab.y - box.y;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fromX = Math.max(0, Math.floor(dab.x - r) - box.x);
    const toX = Math.min(box.width, Math.ceil(dab.x + r) - box.x);
    const fromY = Math.max(0, Math.floor(dab.y - r) - box.y);
    const toY = Math.min(box.height, Math.ceil(dab.y + r) - box.y);
    table.set(
      [
        ix,
        x - ix,
        iy,
        y - iy,
        fromX,
        toX,
        fromY,
        toY,
        dab.size / 2,
        Math.cos(dab.angle),
        Math.sin(dab.angle),
        dab.roundness,
        dab.flipX ? 1 : 0,
        dab.flipY ? 1 : 0,
        dab.alpha,
        dab.color[0] / 255,
        dab.color[1] / 255,
        dab.color[2] / 255,
        dab.size,
        0,
      ],
      at + index * DAB,
    );
  });
  if (tip) table.set(tip.data, tipAt);
  return runGatherPass(
    device,
    DABS,
    [],
    box.width,
    box.height,
    {
      columns: bins.columns,
      tile: TILE,
      list,
      dabs: at,
      tip: tipAt,
      tipW: tip?.width ?? 1,
      tipH: tip?.height ?? 1,
      sampled: sampled ? 1 : 0,
      hardness,
      aliased: aliased ? 1 : 0,
      opacity,
    },
    table,
  );
}
