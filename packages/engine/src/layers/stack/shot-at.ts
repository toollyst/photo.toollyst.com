import { ROW_FLOATS } from '../../stack/band-rows';

/**
 * Shot k's pixel (`x`, `y`) lined up (`warpRows`): its four pixels round
 * the place its row of `table` says (a shot's own table holds it alone,
 * as shot 0; a group's, its shots in turn), mixed; alpha 1 where it covers, all
 * 0 where it does not. The place is held to the picture (a float may
 * round just past its edge where the doubles are on it).
 */
export const SHOT_AT = /* wgsl */ `
fn shot_at(t: texture_2d<f32>, s: vec4i, k: i32, x: i32, y: i32) -> vec4f {
  let o = u32(k * band.size.y + y) * ${ROW_FLOATS}u;
  if (x < i32(table[o]) || x >= i32(table[o + 1u])) { return vec4f(0.0); }
  let u = table[o + 4u] + table[o + 6u] * f32(x);
  let v = table[o + 5u] + table[o + 7u] * f32(x);
  let fu = floor(u);
  let fv = floor(v);
  var x0 = i32(table[o + 2u]) + x + i32(fu);
  var y0 = i32(table[o + 3u]) + i32(fv);
  var tx = u - fu;
  var ty = v - fv;
  if (x0 < 0) { x0 = 0; tx = 0.0; }
  if (x0 > s.x - 1) { x0 = s.x - 1; tx = 0.0; }
  if (y0 < 0) { y0 = 0; ty = 0.0; }
  if (y0 > s.y - 1) { y0 = s.y - 1; ty = 0.0; }
  let x1 = min(s.x - 1, x0 + 1);
  let y1 = min(s.y - 1, y0 + 1);
  let a = textureLoad(t, vec2i(x0, y0 - s.z), 0).rgb;
  let b = textureLoad(t, vec2i(x1, y0 - s.z), 0).rgb;
  let d = textureLoad(t, vec2i(x0, y1 - s.z), 0).rgb;
  let e = textureLoad(t, vec2i(x1, y1 - s.z), 0).rgb;
  let upper = a + (b - a) * tx;
  return vec4f(upper + (d + (e - d) * tx - upper) * ty, 1.0);
}
`;
