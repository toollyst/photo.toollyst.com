import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. A picture made smaller on the GPU by area: each new pixel
 * the mean of the old pixels its square covers (parts of pixels counted
 * by how much of them it covers), on premultiplied color so see-through
 * pixels count for what shows of them. Across, then down. What a mosaic's
 * cells or a halftone's dots stand for; a canvas scaling down samples a
 * few pixels instead.
 */

const ACROSS: PixelPass = {
  name: 'shrink across',
  values: ['span'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let start = f32(here.x) * values.span;
  let end = start + values.span;
  let last = i32(textureDimensions(input).x) - 1;
  var sum = vec4f(0.0);
  for (var i = i32(floor(start)); f32(i) < end; i++) {
    let cover = min(end, f32(i + 1)) - max(start, f32(i));
    let c = textureLoad(input, vec2u(u32(clamp(i, 0, last)), here.y), 0);
    sum += vec4f(c.rgb * c.a, c.a) * cover;
  }
  return sum / values.span;
}
`,
};

const DOWN: PixelPass = {
  name: 'shrink down',
  values: ['span'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let start = f32(here.y) * values.span;
  let end = start + values.span;
  let last = i32(textureDimensions(input).y) - 1;
  var sum = vec4f(0.0);
  for (var i = i32(floor(start)); f32(i) < end; i++) {
    let cover = min(end, f32(i + 1)) - max(start, f32(i));
    sum += textureLoad(input, vec2u(here.x, u32(clamp(i, 0, last))), 0) * cover;
  }
  let mean = sum / values.span;
  if (mean.a <= 0.0) { return vec4f(0.0); }
  return vec4f(mean.rgb / mean.a, mean.a);
}
`,
};

/**
 * `picture` at `width` × `height` (no larger than it), each pixel the
 * mean of what it covers. A new picture; `picture` is left to the caller.
 */
export function shrinkPicture(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Picture {
  const across = runPixelPass(
    device,
    ACROSS,
    picture,
    { span: picture.width / width },
    { width, height: picture.height },
  );
  const out = runPixelPass(
    device,
    DOWN,
    across,
    { span: picture.height / height },
    { width, height },
  );
  closePicture(device, across);
  return out;
}
