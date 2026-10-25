import { type SeamCarve, seamMaps } from '../../filters/seam-carve';
import { checkTableFits } from '../../render/gpu/asset-tables';
import { type GatherPass, runGatherPass } from '../../render/gpu/gather';
import { closePicture, type Picture, withRows } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { filteredPicture } from '../../render/gpu/resample-filter';
import { SMOOTHING_FILTERS } from '../resize/spec';
import { seamPlan, skinOf } from './plan';
import type { contentAwareScale as spec } from './spec';

/*
 * Worker only. Content-aware Scale on the GPU engine (`render.ts`): the
 * seams found on the CPU by the same search (a path search, one seam
 * after another, not a pass) on the same small gray copies, worked out
 * from the picture's floats read back as they are (`seamMaps`), so they
 * are the very seams. The pixels move on the GPU: each new pixel taken
 * from where the seams' maps say, in one pass for both sides. Then the
 * rest of the way scaled as a canvas's high-quality drawing scales, by
 * the filter it stands for.
 */

export const gpuContentAwareScale: GpuRenderer<typeof spec.props> = async (
  input,
  props,
  { device, status },
) => {
  const plan = seamPlan(input, props);
  if (!plan) return input;
  const { to, carved } = plan;
  status('Finding what can give…');
  const { width, height } = input;
  let middle = input;
  if (carved.width !== width || carved.height !== height) {
    const { across, down } = await withRows(device, input, (rows) =>
      seamMaps(
        { rows, width, height },
        carved.width,
        carved.height,
        props.protectSkin ? skinOf : undefined,
      ),
    );
    middle = carvedPicture(device, input, carved, across, down);
  }
  if (middle.width === to.width && middle.height === to.height) return middle;
  const out = filteredPicture(
    device,
    middle,
    to.width,
    to.height,
    SMOOTHING_FILTERS.high,
  );
  if (middle !== input) closePicture(device, middle);
  return out;
};

/**
 * `input` carved to `size` by the seams' maps: each row by `across`, then
 * each column of that by `down` (either null: that side as it is).
 */
function carvedPicture(
  device: GPUDevice,
  input: Picture,
  size: { width: number; height: number },
  across: SeamCarve | null,
  down: SeamCarve | null,
): Picture {
  const acrossLength = across ? across.map.length : 0;
  const table = new Float32Array(
    Math.max(1, acrossLength + (down ? down.map.length : 0)),
  );
  if (across) table.set(across.map);
  if (down) table.set(down.map, acrossLength);
  checkTableFits(device, table);
  return runGatherPass(
    device,
    CARVE,
    [input],
    size.width,
    size.height,
    {
      acrossRows: across?.rows ?? 0,
      downRows: down?.rows ?? 0,
      downStart: acrossLength,
      width: size.width,
      height: input.height,
    },
    table,
  );
}

/**
 * The seams' maps (`carveMap`'s, as floats: each new pixel's old place ×
 * 2, plus 1 for a doubled seam's average with its next pixel, −1 for
 * none) read where `carveRows` reads them: row y of the picture takes
 * map row `floor(y × rows / height)`, column x of the carved picture
 * `floor(x × rows / width)`. A kept pixel is its own value; a doubled
 * seam's average is the CPU's (a + b) / 2 in floats.
 */
const CARVE: GatherPass = {
  name: 'content-aware scale',
  inputs: 1,
  values: ['acrossRows', 'downRows', 'downStart', 'width', 'height'],
  table: true,
  code: /* wgsl */ `
fn across(x: i32, y: i32) -> vec4f {
  let rows = u32(values.acrossRows);
  if (rows == 0u) { return load0(vec2i(x, y)); }
  let row = min(rows - 1u, (u32(y) * rows) / u32(values.height));
  let e = i32(table[row * u32(values.width) + u32(x)]);
  if (e < 0) { return vec4f(0.0); }
  let a = load0(vec2i(e >> 1u, y));
  if ((e & 1) == 0) { return a; }
  return (a + load0(vec2i((e >> 1u) + 1, y))) * 0.5;
}
fn pixel(p: vec2i) -> vec4f {
  let rows = u32(values.downRows);
  if (rows == 0u) { return across(p.x, p.y); }
  let size = textureDimensions(output);
  let row = min(rows - 1u, (u32(p.x) * rows) / u32(values.width));
  let at = u32(values.downStart) + row * size.y + u32(p.y);
  let e = i32(table[at]);
  if (e < 0) { return vec4f(0.0); }
  let a = across(p.x, e >> 1u);
  if ((e & 1) == 0) { return a; }
  let next = min((e >> 1u) + 1, i32(values.height) - 1);
  return (a + across(p.x, next)) * 0.5;
}
`,
};
