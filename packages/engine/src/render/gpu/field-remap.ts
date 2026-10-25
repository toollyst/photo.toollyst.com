import { fieldReach, type LiquifyField } from '../liquify';
import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';
import { EDGES, WGSL_REMAP_READ } from './remap';

/*
 * Worker only. A picture read through a displacement field (Liquify's,
 * a face's, a body's: `render/liquify.ts`) on the GPU. Only the field goes
 * up, on its own small grid (FIELD_SIDE across); each pixel reads it where
 * `fieldReader` does (bilinear, edges held, in its cells), so a 24 MP
 * picture needs no map of its own (192 MB) worked out on the CPU and put
 * up. A pixel the field doesn't reach, or moves by less than a thousandth
 * of a pixel, keeps its own color; the others read the picture between
 * pixels as `remap.ts` reads it, edges held (`displacePixels`).
 */

const FIELD_REMAP: PixelPass = {
  name: 'field remap',
  values: ['edge', 'fw', 'fh', 'kx', 'ky', 'left', 'top', 'right', 'bottom'],
  table: true,
  code: /* wgsl */ `
${WGSL_REMAP_READ}
fn field_at(first: u32, x: f32, y: f32) -> f32 {
  let w = u32(values.fw);
  let fx = min(values.fw - 1.0, max(0.0, x - 0.5));
  let fy = min(values.fh - 1.0, max(0.0, y - 0.5));
  let x0 = floor(fx);
  let y0 = floor(fy);
  let u = fx - x0;
  let v = fy - y0;
  let i0 = u32(x0);
  let j0 = u32(y0);
  let i1 = min(w - 1u, i0 + 1u);
  let j1 = min(u32(values.fh) - 1u, j0 + 1u);
  let top = table[first + j0 * w + i0] * (1.0 - u) + table[first + j0 * w + i1] * u;
  let bottom = table[first + j1 * w + i0] * (1.0 - u) + table[first + j1 * w + i1] * u;
  return top * (1.0 - v) + bottom * v;
}
fn pixel(color: vec4f) -> vec4f {
  let x = f32(here.x);
  let y = f32(here.y);
  if (x < values.left || x > values.right || y < values.top || y > values.bottom) {
    return color;
  }
  let fx = (x + 0.5) * values.kx;
  let fy = (y + 0.5) * values.ky;
  let dx = field_at(0u, fx, fy) / values.kx;
  let dy = field_at(u32(values.fw) * u32(values.fh), fx, fy) / values.ky;
  if (abs(dx) < 1e-3 && abs(dy) < 1e-3) { return color; }
  let last = vec2f(textureDimensions(input)) - 1.0;
  return read_at(clamp(vec2f(x + dx, y + dy), vec2f(0.0), last));
}
`,
};

/**
 * What the field pass is given for `field` on a `width` × `height`
 * picture: its numbers (`FIELD_REMAP`'s values: where the field reaches,
 * `fieldReach`) and its table (the field's dx, then its dy, row by row).
 */
export function fieldPassInputs(
  field: LiquifyField,
  width: number,
  height: number,
) {
  const reach = fieldReach(field, width, height);
  const table = new Float32Array(field.dx.length * 2);
  table.set(field.dx, 0);
  table.set(field.dy, field.dx.length);
  return {
    values: {
      edge: EDGES.hold,
      fw: field.width,
      fh: field.height,
      kx: reach.kx,
      ky: reach.ky,
      left: reach.left,
      top: reach.top,
      right: reach.right,
      bottom: reach.bottom,
    },
    table,
  };
}

/**
 * `picture` read through `field` (its size's), as `displacePixels` reads
 * it: a new picture.
 */
export function fieldRemappedPicture(
  device: GPUDevice,
  picture: Picture,
  field: LiquifyField,
): Picture {
  const { values, table } = fieldPassInputs(
    field,
    picture.width,
    picture.height,
  );
  return runPixelPass(device, FIELD_REMAP, picture, values, table);
}
