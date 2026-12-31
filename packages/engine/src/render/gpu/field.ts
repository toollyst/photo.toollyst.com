import { fieldBounds, type LiquifyField } from '../strokes/liquify';
import { closePicture, type Picture, pictureOfFloats } from './picture';
import { type MapPass, remappedByPass } from './remap';

/*
 * Worker only. A picture read through a liquify-like field on the GPU
 * (Liquify's strokes, Puppet Warp's pins): the field, a coarse grid the
 * same at any size (in cells, x in red and y in green), and each pixel
 * reading it between its cells as `render/strokes/liquify.ts`'s `fieldReader`
 * does, rather than the CPU reading it for every pixel and sending the
 * map up. Edges held, pixels the field doesn't move kept, as
 * `displacePixels`.
 */

const FIELD: MapPass = {
  name: 'field',
  values: ['width', 'height', 'left', 'top', 'right', 'bottom'],
  pictures: ['field'],
  code: /* wgsl */ `
fn cell(x: u32, y: u32) -> vec2f {
  return textureLoad(field, vec2u(x, y), 0).rg;
}
// The field read between its cells at (x, y) in cells, edges held.
fn field_at(x: f32, y: f32) -> vec2f {
  let size = vec2f(textureDimensions(field));
  let fx = clamp(x - 0.5, 0.0, size.x - 1.0);
  let fy = clamp(y - 0.5, 0.0, size.y - 1.0);
  let x0 = floor(fx);
  let y0 = floor(fy);
  let u = fx - x0;
  let v = fy - y0;
  let i0 = u32(x0);
  let j0 = u32(y0);
  let i1 = u32(min(size.x - 1.0, x0 + 1.0));
  let j1 = u32(min(size.y - 1.0, y0 + 1.0));
  return (cell(i0, j0) * (1.0 - u) + cell(i1, j0) * u) * (1.0 - v) +
    (cell(i0, j1) * (1.0 - u) + cell(i1, j1) * u) * v;
}
fn source_of() -> vec2f {
  let x = f32(here.x);
  let y = f32(here.y);
  if (x < values.left || x > values.right || y < values.top || y > values.bottom) {
    return vec2f(-1e30, 0.0);
  }
  let size = vec2f(textureDimensions(field));
  let w = values.width;
  let h = values.height;
  // (x + 0.5) × the field's width, whole, over the picture's: as the doubles do.
  let f = field_at((x + 0.5) * size.x / w, (y + 0.5) * size.y / h);
  let d = vec2f(f.x * w / size.x, f.y * h / size.y);
  if (abs(d.x) < 1e-3 && abs(d.y) < 1e-3) { return vec2f(-1e30, 0.0); }
  return clamp(vec2f(x, y) + d, vec2f(0.0), vec2f(w - 1.0, h - 1.0));
}
`,
};

/**
 * `picture` read through a field already on the GPU (`field`, its cells'
 * moves in red and green), as `displacePixels` reads it; `touched` the
 * cells it moves, as a `LiquifyField`'s. A new picture.
 */
export function fieldPictureRemapped(
  device: GPUDevice,
  picture: Picture,
  field: Picture,
  touched: LiquifyField['touched'],
): Picture {
  const { width, height } = picture;
  const bounds = fieldBounds(
    { width: field.width, height: field.height, touched },
    width,
    height,
  );
  return remappedByPass(
    device,
    picture,
    FIELD,
    { width, height, ...bounds },
    'hold',
    { pictures: { field } },
  );
}

/** `picture` read through `field`, as `displacePixels` reads it. A new picture. */
export function fieldRemappedPicture(
  device: GPUDevice,
  picture: Picture,
  field: LiquifyField,
): Picture {
  const cells = new Float32Array(field.dx.length * 4);
  for (let i = 0; i < field.dx.length; i++) {
    cells[i * 4] = field.dx[i];
    cells[i * 4 + 1] = field.dy[i];
  }
  const up = pictureOfFloats(device, field.width, field.height, cells);
  const out = fieldPictureRemapped(device, picture, up, field.touched);
  closePicture(device, up);
  return out;
}
