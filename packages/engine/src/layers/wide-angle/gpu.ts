import {
  isPlainWideAngle,
  sphericalTurn,
  wideAngleBend,
  wideAngleLens,
} from '../../filters/wide-angle';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
import { type MapPass, remappedByPass } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { type wideAngle, wideAngleSettings } from './spec';

/*
 * Worker only. Adaptive Wide Angle on the GPU (`render.ts`): the map
 * `wideAngleMap` gives, worked out here for each pixel rather than on the
 * CPU and sent up, and the picture read through it in floats. The lens's
 * numbers and the traced lines' bend (a coarse grid, the same at any
 * size) come from the CPU; the arctangents, sines and cosines from
 * `trig.ts`. A Full Spherical panorama's turn is its matrix.
 */

const WIDE_ANGLE: MapPass = {
  name: 'wide-angle',
  values: [
    'width',
    'height',
    'mode',
    'cx',
    'cy',
    'scale',
    'focal',
    'stretch',
    'bend',
    'gw',
    'gh',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_TRIG}
fn bend_at(i: u32, j: u32) -> vec2f {
  let at = (j * u32(values.gw) + i) * 2u;
  return vec2f(table[at], table[at + 1u]);
}
fn spherical() -> vec2f {
  let w = values.width;
  let h = values.height;
  let lon = sin_cos_turns((f32(here.x) + 0.5) / w - 0.5);
  let lat = sin_cos_turns(0.25 - (f32(here.y) + 0.5) / (2.0 * h));
  let d = vec3f(lat.y * lon.x, lat.x, lat.y * lon.y);
  // The turn back: its transpose.
  let s = vec3f(
    dot(vec3f(table[0], table[3], table[6]), d),
    dot(vec3f(table[1], table[4], table[7]), d),
    dot(vec3f(table[2], table[5], table[8]), d),
  );
  let longitude = precise_atan2(s.x, s.z);
  let latitude = precise_atan2(s.y, length(s.xz));
  let p = vec2f((longitude / TAU + 0.5) * w, (0.25 - latitude / TAU) * 2.0 * h);
  return clamp(p, vec2f(0.5), vec2f(w - 0.5, h - 0.5)) - 0.5;
}
fn source_of() -> vec2f {
  if (values.mode == 2.0) { return spherical(); }
  let w = values.width;
  let h = values.height;
  let px = f32(here.x) + 0.5;
  let py = f32(here.y) + 0.5;
  // From the middle: half numbers, exact.
  var d = vec2f(px - values.cx, py - values.cy);
  if (values.bend > 0.0) {
    let gw = values.gw;
    let gh = values.gh;
    let gx = clamp(px / w * (gw - 1.0), 0.0, gw - 1.0);
    let gy = clamp(py / h * (gh - 1.0), 0.0, gh - 1.0);
    let i0 = min(gw - 2.0, floor(gx));
    let j0 = min(gh - 2.0, floor(gy));
    let u = gx - i0;
    let v = gy - j0;
    let i = u32(i0);
    let j = u32(j0);
    d += bend_at(i, j) * (1.0 - u) * (1.0 - v) +
      bend_at(i + 1u, j) * u * (1.0 - v) +
      bend_at(i, j + 1u) * (1.0 - u) * v +
      bend_at(i + 1u, j + 1u) * u * v;
  }
  if (values.mode == 1.0) {
    let r = length(d);
    if (r >= 1e-9) {
      d *= values.focal * precise_atan(r / values.stretch / values.focal) / r;
    }
  } else {
    d /= values.scale;
  }
  // The map's places are pixels' corners; the reading's, their centers.
  return vec2f(values.cx, values.cy) + d - 0.5;
}
`,
};

export const gpuWideAngle: GpuRenderer<typeof wideAngle.props> = (
  input,
  props,
  { device },
) => {
  const settings = wideAngleSettings(props);
  if (isPlainWideAngle(settings)) return input;
  const { width, height } = input;
  const lens = wideAngleLens(settings, width, height);
  const spherical = settings.correction === 'spherical';
  const bend = spherical ? null : wideAngleBend(settings, width, height);
  const table = spherical
    ? Float32Array.from(sphericalTurn(settings, width, height).flat())
    : (bend?.grid ?? new Float32Array(1));
  return remappedByPass(
    device,
    input,
    WIDE_ANGLE,
    {
      width,
      height,
      mode: spherical ? 2 : lens.fisheye ? 1 : 0,
      cx: lens.cx,
      cy: lens.cy,
      scale: lens.scale,
      focal: lens.fisheye?.f ?? 1,
      stretch: lens.fisheye?.k ?? 1,
      bend: bend ? 1 : 0,
      gw: bend?.gw ?? 2,
      gh: bend?.gh ?? 2,
    },
    'clear',
    { table },
  );
};
