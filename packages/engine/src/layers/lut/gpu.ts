import type { LutTable } from '../../core/lut';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lut } from './spec';
import { lutTableOf } from './table';

/*
 * Worker only. A LUT on the GPU (`core/lut.ts`'s `sampleLut`, as the
 * 8-bit `applyLut` reads it): the file's own table in floats, read between
 * its points, the color taken in the table's range (DOMAIN_MIN/MAX); past
 * it, the table's edge. Nothing rounded or clipped on the way out.
 */

const RANGE = ['r0', 'g0', 'b0', 'r1', 'g1', 'b1', 'size'];

const IN_RANGE = /* wgsl */ `
fn in_range(c: vec3f) -> vec3f {
  let low = vec3f(values.r0, values.g0, values.b0);
  let high = vec3f(values.r1, values.g1, values.b1);
  return clamp((c - low) / (high - low), vec3f(0.0), vec3f(1.0));
}
`;

/** A 3D table, red fastest, as the file keeps it. */
const LUT_3D: PixelPass = {
  name: 'lut 3d',
  values: RANGE,
  table: true,
  code: /* wgsl */ `${IN_RANGE}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(lut3_at(in_range(color.rgb), 0u, u32(values.size)), color.a);
}
`,
};

/** 1D curves, laid out a channel after another (`curvesOf`). */
const LUT_1D: PixelPass = {
  name: 'lut 1d',
  values: RANGE,
  table: true,
  code: /* wgsl */ `${IN_RANGE}
fn pixel(color: vec4f) -> vec4f {
  let n = u32(values.size);
  let c = in_range(color.rgb);
  return vec4f(curve_at(c.r, 0u, n), curve_at(c.g, n, n), curve_at(c.b, 2u * n, n), color.a);
}
`,
};

/** A 1D table's points, red's curve, then green's, then blue's (`curve_at`). */
function curvesOf(table: LutTable): Float32Array {
  const { size, data } = table;
  const out = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    for (let c = 0; c < 3; c++) out[c * size + i] = data[i * 3 + c];
  }
  return out;
}

// The 1D tables laid out for the GPU, by the table they came from.
const curves = new WeakMap<LutTable, Float32Array>();

export const gpuLut: GpuRenderer<typeof lut.props> = async (
  input,
  props,
  { device },
) => {
  if (!props.lut.asset) return input;
  const table = await lutTableOf(props.lut.asset);
  const values = {
    r0: table.min[0],
    g0: table.min[1],
    b0: table.min[2],
    r1: table.max[0],
    g1: table.max[1],
    b1: table.max[2],
    size: table.size,
  };
  if (table.dimensions === 3) {
    return runPixelPass(device, LUT_3D, input, values, table.data);
  }
  let laid = curves.get(table);
  if (!laid) {
    laid = curvesOf(table);
    curves.set(table, laid);
  }
  return runPixelPass(device, LUT_1D, input, values, laid);
};
