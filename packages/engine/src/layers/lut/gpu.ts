import { decodeLut, LUT_GRID } from '../../core/lut';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lut } from './spec';

/*
 * Worker only. A LUT on the GPU (`core/lut.ts`'s `applyLut`): the stored
 * table read between its grid points. The table is defined over 0–1, so a
 * color past it takes its edge.
 */

const LUT: PixelPass = {
  name: 'lut',
  values: [],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(lut3_at(color.rgb, 0u, ${LUT_GRID}u), color.a);
}
`,
};

// Decoding is quick, but a slider drag re-renders often with the same table.
const decoded = new Map<string, Float32Array>();

function tableOf(data: string) {
  const known = decoded.get(data);
  if (known) return known;
  const bytes = decodeLut(data);
  if (!bytes) return null;
  const table = Float32Array.from(bytes, (v) => v / 255);
  if (decoded.size >= 4) decoded.delete(decoded.keys().next().value ?? '');
  decoded.set(data, table);
  return table;
}

export const gpuLut: GpuRenderer<typeof lut.props> = (
  input,
  props,
  { device },
) => {
  const table = props.lut.data ? tableOf(props.lut.data) : null;
  return table ? runPixelPass(device, LUT, input, {}, table) : input;
};
