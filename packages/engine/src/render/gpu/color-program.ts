import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A color program (`color/program.ts`) run for each pixel: the
 * same ops, read from the pass's `table`, as `runProgram` takes them on the
 * CPU. `run_program(rgb)` gives the program's channels, `run_program4` the
 * same from four channels in (ink). It reads no texture through a sampler,
 * so it needs no optional feature (`float32-filterable`): the profiles'
 * tables are read point by point and blended here, as on the CPU.
 */

export const WGSL_COLOR_PROGRAM = /* wgsl */ `
const D50_WHITE = vec3f(0.96422, 1.0, 0.82521);
const LAB_E = 216.0 / 24389.0;
const LAB_K = 24389.0 / 27.0;
const XYZ_CODED_TOP = 65535.0 / 32768.0;

fn program_curve(at: u32, x: f32) -> f32 {
  let kind = table[at];
  if (kind == 0.0) {
    return select(pow(x, table[at + 1u]), 0.0, x <= 0.0);
  }
  if (kind == 2.0) {
    let start = u32(table[at + 1u]);
    let count = u32(table[at + 2u]);
    if (count == 0u) { return x; }
    if (count == 1u) { return table[start]; }
    let along = x * f32(count - 1u);
    let i = min(count - 2u, u32(floor(along)));
    let a = table[start + i];
    return a + (table[start + i + 1u] - a) * (along - f32(i));
  }
  let kind_of = table[at + 1u];
  let g = table[at + 2u];
  let a = table[at + 3u];
  let b = table[at + 4u];
  let c = table[at + 5u];
  let d = table[at + 6u];
  let e = table[at + 7u];
  let f = table[at + 8u];
  let base = a * x + b;
  let power = select(0.0, pow(max(base, 0.0), g), base > 0.0);
  if (kind_of == 0.0) { return select(0.0, pow(x, g), x > 0.0); }
  if (kind_of == 1.0) { return select(0.0, power, x >= -b / a); }
  if (kind_of == 2.0) { return select(c, power + c, x >= -b / a); }
  if (kind_of == 3.0) { return select(c * x, power, x >= d); }
  return select(c * x + f, power + e, x >= d);
}

// program.ts's extendedIn: mirrored below 0, the formula on above 1, a table along its last step.
fn program_extended(at: u32, x: f32) -> f32 {
  let along = abs(x);
  var y: f32;
  let count = u32(table[at + 2u]);
  if (table[at] == 2.0 && count > 1u && along > 1.0) {
    let start = u32(table[at + 1u]);
    let last = table[start + count - 1u];
    let slope = (last - table[start + count - 2u]) * f32(count - 1u);
    y = last + (along - 1.0) * slope;
  } else {
    y = program_curve(at, along);
  }
  return select(y, -y, x < 0.0);
}

fn program_clut(at: u32, v: vec4f) -> vec4f {
  let inputs = u32(table[at + 1u]);
  let outputs = u32(table[at + 2u]);
  let start = u32(table[at + 3u]);
  var base = vec4u(0u);
  var frac = vec4f(0.0);
  var stride = vec4u(0u);
  var s = outputs;
  for (var k = 0u; k < inputs; k++) {
    let i = inputs - 1u - k;
    stride[i] = s;
    s *= u32(table[at + 4u + i]);
  }
  for (var i = 0u; i < inputs; i++) {
    let grid = table[at + 4u + i];
    let along = clamp(v[i], 0.0, 1.0) * (grid - 1.0);
    let b = max(0.0, min(grid - 2.0, floor(along)));
    base[i] = u32(b);
    frac[i] = select(0.0, along - b, grid > 1.0);
  }
  var sum = vec4f(0.0);
  for (var corner = 0u; corner < (1u << inputs); corner++) {
    var weight = 1.0;
    var index = start;
    for (var i = 0u; i < inputs; i++) {
      let up = (corner >> i) & 1u;
      weight *= select(1.0 - frac[i], frac[i], up == 1u);
      let rise = select(0u, up, table[at + 4u + i] > 1.0);
      index += (base[i] + rise) * stride[i];
    }
    if (weight == 0.0) { continue; }
    for (var o = 0u; o < outputs; o++) {
      sum[o] += weight * table[index + o];
    }
  }
  return sum;
}

fn program_lab_curve(t: f32) -> f32 {
  return select((LAB_K * t + 16.0) / 116.0, pow(t, 1.0 / 3.0), t > LAB_E);
}
fn program_lab_inverse(f: f32) -> f32 {
  let cube = f * f * f;
  return select((116.0 * f - 16.0) / LAB_K, cube, cube > LAB_E);
}
fn program_lab_of(xyz: vec3f) -> vec3f {
  let t = xyz / D50_WHITE;
  let f = vec3f(program_lab_curve(t.x), program_lab_curve(t.y), program_lab_curve(t.z));
  return vec3f(116.0 * f.y - 16.0, 500.0 * (f.x - f.y), 200.0 * (f.y - f.z));
}

fn run_program(rgb: vec3f) -> vec4f {
  return run_program4(vec4f(rgb, 0.0));
}

fn run_program4(start: vec4f) -> vec4f {
  var v = start;
  var saved = vec3f(0.0);
  var at = 1u;
  loop {
    let op = table[at];
    if (op == 0.0) { break; }
    if (op == 1.0) {
      let n = u32(table[at + 1u]);
      for (var i = 0u; i < n; i++) {
        v[i] = program_curve(at + 2u + i * 9u, clamp(v[i], 0.0, 1.0));
      }
      at += 2u + n * 9u;
    } else if (op == 10.0) {
      let n = u32(table[at + 1u]);
      for (var i = 0u; i < n; i++) {
        v[i] = program_extended(at + 2u + i * 9u, v[i]);
      }
      at += 2u + n * 9u;
    } else if (op == 2.0) {
      let m = at + 1u;
      let x = v.xyz;
      v.x = table[m] * x.x + table[m + 1u] * x.y + table[m + 2u] * x.z + table[m + 9u];
      v.y = table[m + 3u] * x.x + table[m + 4u] * x.y + table[m + 5u] * x.z + table[m + 10u];
      v.z = table[m + 6u] * x.x + table[m + 7u] * x.y + table[m + 8u] * x.z + table[m + 11u];
      at += 13u;
    } else if (op == 3.0) {
      v = program_clut(at, v);
      at += 8u;
    } else if (op == 4.0) {
      let top = table[at + 2u];
      if (table[at + 1u] != 0.0) {
        let fy = (v.x * top * 100.0 + 16.0) / 116.0;
        let fx = fy + (v.y * top * 255.0 - 128.0) / 500.0;
        let fz = fy - (v.z * top * 255.0 - 128.0) / 200.0;
        v = vec4f(
          program_lab_inverse(fx) * D50_WHITE.x,
          program_lab_inverse(fy) * D50_WHITE.y,
          program_lab_inverse(fz) * D50_WHITE.z,
          v.w,
        );
      } else {
        v = vec4f(v.xyz * XYZ_CODED_TOP, v.w);
      }
      at += 3u;
    } else if (op == 5.0) {
      let top = table[at + 2u];
      if (table[at + 1u] != 0.0) {
        let lab = program_lab_of(v.xyz);
        let coded = vec3f(lab.x / 100.0, (lab.y + 128.0) / 255.0, (lab.z + 128.0) / 255.0) / top;
        v = vec4f(clamp(coded, vec3f(0.0), vec3f(1.0)), v.w);
      } else {
        v = vec4f(clamp(v.xyz / XYZ_CODED_TOP, vec3f(0.0), vec3f(1.0)), v.w);
      }
      at += 3u;
    } else if (op == 6.0) {
      let scale = vec3f(table[at + 1u], table[at + 2u], table[at + 3u]);
      let offset = vec3f(table[at + 4u], table[at + 5u], table[at + 6u]);
      v = vec4f(v.xyz * scale + offset, v.w);
      at += 7u;
    } else if (op == 7.0) {
      let n = u32(table[at + 1u]);
      for (var i = 0u; i < n; i++) { v[i] = clamp(v[i], 0.0, 1.0); }
      at += 2u;
    } else if (op == 11.0) {
      // encoded_of: sRGB's curve, odd around 0, the formula on past 1 (pass.ts's WGSL_COLOR).
      v = vec4f(encoded_of(v.x), encoded_of(v.y), encoded_of(v.z), v.w);
      at += 1u;
    } else if (op == 8.0) {
      saved = program_lab_of(v.xyz);
      at += 1u;
    } else if (op == 9.0) {
      v = vec4f(distance(program_lab_of(v.xyz), saved), 0.0, 0.0, 0.0);
      at += 1u;
    } else {
      break;
    }
  }
  return v;
}
`;

/**
 * A pass running a three-channel program (in its `table`) on each pixel's
 * color, its alpha kept: the proof, a file's table profile into the
 * working space.
 */
export const PROGRAM_PASS: PixelPass = {
  name: 'color program',
  values: [],
  table: true,
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(run_program(color.rgb).rgb, color.a);
}
`,
};

/** `picture` through a three-channel color program, its alpha kept: a new picture. */
export const programPicture = (
  device: GPUDevice,
  picture: Picture,
  program: Float32Array,
): Picture => runPixelPass(device, PROGRAM_PASS, picture, {}, program);
