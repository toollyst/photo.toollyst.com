import { type PuppetMode, pinsOf, puppetPlan } from '../../filters/puppet';
import { fieldPictureRemapped } from '../../render/gpu/field';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { puppet } from './spec';

/*
 * Worker only. Puppet Warp on the GPU (`render.ts`): the pins' field
 * worked out a cell at a time by the same moving least squares as
 * `filters/puppet.ts`'s `puppetField` (`core/place/mls.ts`'s `pinnedPoint`),
 * then the picture read through it as `displacePixels` reads it
 * (`field.ts`), in floats. Each cell works from the pins' places less its
 * own, so its move comes out of small numbers rather than as the
 * difference of two near ones.
 */

const MODES: Record<PuppetMode, number> = { rigid: 0, normal: 1, distort: 2 };

/** A cell's move, x then y in cells, in red and green (`puppetField`'s `dx`, `dy`). */
const PUPPET_FIELD: PixelPass = {
  name: 'puppet-field',
  values: ['pins', 'aspect', 'fw', 'fh', 'mode', 'power'],
  table: true,
  code: /* wgsl */ `
// Pin i from v: where it is (xy) and where it was (zw).
fn pin_from(i: u32, v: vec2f) -> vec4f {
  let at = i * 4u;
  return vec4f(table[at], table[at + 1u], table[at + 2u], table[at + 3u]) -
    vec4f(v, v);
}
// Where v goes, less v.
fn pinned(v: vec2f) -> vec2f {
  let n = u32(values.pins);
  var sw = 0.0;
  var ps = vec2f(0.0);
  var qs = vec2f(0.0);
  for (var i = 0u; i < n; i++) {
    let e = pin_from(i, v);
    let d2 = dot(e.xy, e.xy);
    if (d2 < 1e-12) { return e.zw; }
    let w = 1.0 / pow(d2, values.power);
    sw += w;
    ps += w * e.xy;
    qs += w * e.zw;
  }
  ps /= sw;
  qs /= sw;
  let d = -ps;
  if (values.mode == 2.0) {
    var a = 0.0;
    var b = 0.0;
    var c = 0.0;
    var m = vec4f(0.0);
    for (var i = 0u; i < n; i++) {
      let e = pin_from(i, v);
      let w = 1.0 / pow(dot(e.xy, e.xy), values.power);
      let p = e.xy - ps;
      let q = e.zw - qs;
      a += w * p.x * p.x;
      b += w * p.x * p.y;
      c += w * p.y * p.y;
      m += w * vec4f(p.x * q.x, p.x * q.y, p.y * q.x, p.y * q.y);
    }
    let det = a * c - b * b;
    if (abs(det) > 1e-12) {
      let i00 = c / det;
      let i01 = -b / det;
      let i11 = a / det;
      let r00 = i00 * m.x + i01 * m.z;
      let r01 = i00 * m.y + i01 * m.w;
      let r10 = i01 * m.x + i11 * m.z;
      let r11 = i01 * m.y + i11 * m.w;
      return vec2f(d.x * r00 + d.y * r10, d.x * r01 + d.y * r11) + qs;
    }
  }
  var tr = 0.0;
  var ti = 0.0;
  var mu = 0.0;
  for (var i = 0u; i < n; i++) {
    let e = pin_from(i, v);
    let w = 1.0 / pow(dot(e.xy, e.xy), values.power);
    let p = e.xy - ps;
    let q = e.zw - qs;
    tr += w * (p.x * q.x + p.y * q.y);
    ti += w * (p.x * q.y - p.y * q.x);
    mu += w * dot(p, p);
  }
  let size = length(vec2f(tr, ti));
  if (size < 1e-12 || mu < 1e-12) { return d + qs; }
  let k = select(1.0 / mu, 1.0 / size, values.mode == 0.0);
  let cr = tr * k;
  let ci = ti * k;
  return vec2f(d.x * cr - d.y * ci, d.x * ci + d.y * cr) + qs;
}
fn pixel(color: vec4f) -> vec4f {
  let v = vec2f(
    (f32(here.x) + 0.5) / values.fw * values.aspect,
    (f32(here.y) + 0.5) / values.fh,
  );
  let moved = pinned(v);
  return vec4f(moved.x / values.aspect * values.fw, moved.y * values.fh, 0.0, 1.0);
}
`,
};

export const gpuPuppet: GpuRenderer<typeof puppet.props> = (
  input,
  props,
  { device },
) => {
  const plan = puppetPlan(pinsOf(props.pins), input.width, input.height);
  if (!plan) return input;
  const { fw, fh, aspect, p, q } = plan;
  const field = runPixelPass(
    device,
    PUPPET_FIELD,
    input,
    {
      pins: p.length,
      aspect,
      fw,
      fh,
      mode: MODES[String(props.mode) as PuppetMode] ?? MODES.normal,
      // Low reach weighs near pins most: the weight's power is its inverse.
      power: 1 / props.reach,
    },
    {
      table: Float32Array.from(p.flatMap((at, i) => [...at, ...q[i]])),
      width: fw,
      height: fh,
    },
  );
  const out = fieldPictureRemapped(device, input, field, [
    0,
    0,
    fw - 1,
    fh - 1,
  ]);
  closePicture(device, field);
  return out;
};
