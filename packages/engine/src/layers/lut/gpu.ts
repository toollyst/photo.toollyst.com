import { colorViewProgram, WARNING_GRAY } from '../../color/view';
import type { LutTable } from '../../core/lut';
import { assetTable } from '../../render/gpu/asset-tables';
import { WGSL_COLOR_PROGRAM } from '../../render/gpu/color-program';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lut } from './spec';
import { lutSourceOf } from './table';

/*
 * Worker only. A LUT on the GPU (`core/lut.ts`'s `sampleLut`, as the
 * 8-bit `applyLut` reads it): the file's own table in floats, read between
 * its points, the color taken in the table's range (DOMAIN_MIN/MAX); past
 * it, the table's edge. Nothing rounded or clipped on the way out. A
 * color view's asset (the proof, the gamut warning) is worked out for
 * each pixel instead (`PROOF`, `GAMUT`).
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

/**
 * The proof (`color/view.ts`): the color program worked out for each
 * pixel, the profiles' own tables read as `colorTransform` reads them, so
 * nothing stands between it and the exact proof but float rounding (a
 * 65³ grid of results read between its points was 3.3 levels off at
 * worst; the user, 2026-10-23). The pixel goes in as it is, past sRGB
 * too (`fromWorkingSpace`, RT-123); the press's tables then hold it to
 * their own domain, as a CMM does.
 */
const PROOF: PixelPass = {
  name: 'proof',
  values: [],
  table: true,
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(run_program(color.rgb).rgb, color.a);
}
`,
};

/**
 * The gamut warning: each pixel's own distance (ΔE) from what prints,
 * worked out for it, then gray at the limit or more and the pixel as it
 * is below it: the edge as crisp as the pixels, never a table's blend.
 */
const GAMUT: PixelPass = {
  name: 'gamut warning',
  values: ['limit'],
  table: true,
  code: /* wgsl */ `${WGSL_COLOR_PROGRAM}
fn pixel(color: vec4f) -> vec4f {
  let d = run_program(color.rgb).x;
  return select(color, vec4f(vec3f(${WARNING_GRAY}), color.a), d >= values.limit);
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

/**
 * The LUT's table on the GPU, laid out for its pass, with its range: put
 * up once per asset and used again (`assetTable`), since a big .cube costs
 * more to upload than the pass that reads it.
 */
const tableOn = (device: GPUDevice, asset: string) =>
  assetTable(device, asset, async () => {
    const source = await lutSourceOf(asset);
    if (source.view) {
      // A color view: its program goes up, once per settings (the asset
      // is named by them), in place of a table.
      const { program, limit } = colorViewProgram(source.view);
      return {
        table: program,
        info: {
          pass: limit === null ? PROOF : GAMUT,
          values: { limit: limit ?? 0 } as Record<string, number>,
        },
      };
    }
    const { table } = source;
    return {
      table: table.dimensions === 3 ? table.data : curvesOf(table),
      info: {
        pass: table.dimensions === 3 ? LUT_3D : LUT_1D,
        values: {
          r0: table.min[0],
          g0: table.min[1],
          b0: table.min[2],
          r1: table.max[0],
          g1: table.max[1],
          b1: table.max[2],
          size: table.size,
        },
      },
    };
  });

export const gpuLut: GpuRenderer<typeof lut.props> = async (
  input,
  props,
  { device },
) => {
  if (!props.lut.asset) return input;
  const { buffer, info } = await tableOn(device, props.lut.asset);
  return runPixelPass(device, info.pass, input, info.values, { table: buffer });
};
