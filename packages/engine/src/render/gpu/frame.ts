import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A picture put on a new canvas on the GPU, unscaled: at
 * whole pixels, over a color (or clear), cut where the canvas ends, and
 * cut to a shape's coverage when given one. What the layers that change
 * the canvas without resampling share (crop, canvas size, border, trim,
 * and a turned picture over its background), as the 8-bit ones draw the
 * picture into a new canvas.
 */

const FRAME: PixelPass = {
  name: 'frame',
  values: ['x', 'y', 'r', 'g', 'b', 'a', 'clipped'],
  pictures: ['clip'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let size = vec2i(textureDimensions(input));
  let p = vec2i(here) - vec2i(i32(values.x), i32(values.y));
  var top = vec4f(0.0);
  if (all(p >= vec2i(0)) && all(p < size)) {
    top = textureLoad(input, vec2u(p), 0);
  }
  let below = values.a * (1.0 - top.a);
  var a = top.a + below;
  var rgb = vec3f(0.0);
  if (a > 0.0) {
    rgb = (top.rgb * top.a + vec3f(values.r, values.g, values.b) * below) / a;
  }
  if (values.clipped > 0.0) { a *= textureLoad(clip, here, 0).a; }
  return vec4f(rgb, a);
}
`,
};

export type Frame = {
  /** Where the picture's top left goes, in whole pixels of the canvas. */
  at: { x: number; y: number };
  /** What fills the canvas under it: straight RGBA, 0–1 (alpha 0 is clear). */
  background?: readonly [number, number, number, number];
  /** A canvas-size picture whose alpha the result is cut to. */
  clip?: Picture | null;
};

/** A `size` canvas all `color` (straight RGBA, 0–1); `like` is any picture on the device. A new picture. */
export function filledPicture(
  device: GPUDevice,
  like: Picture,
  size: { width: number; height: number },
  color: readonly [number, number, number, number],
): Picture {
  // The picture put past the canvas: only the color shows.
  return framedPicture(device, like, size, {
    at: { x: size.width, y: size.height },
    background: color,
  });
}

/**
 * `picture` at `frame.at` on a `size` canvas over its background, cut to
 * its clip. A new picture.
 */
export function framedPicture(
  device: GPUDevice,
  picture: Picture,
  size: { width: number; height: number },
  { at, background = [0, 0, 0, 0], clip = null }: Frame,
): Picture {
  const [r, g, b, a] = background;
  return runPixelPass(
    device,
    FRAME,
    picture,
    { x: at.x, y: at.y, r, g, b, a, clipped: clip ? 1 : 0 },
    {
      // A pass reads every picture it names: without a clip, the picture.
      pictures: { clip: clip ?? picture },
      width: size.width,
      height: size.height,
    },
  );
}
