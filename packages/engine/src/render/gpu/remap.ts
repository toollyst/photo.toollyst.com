import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A picture read back through a map on the GPU: for each
 * pixel of the new picture, where in the old one it shows (an inverse
 * map), read between pixels from the four nearest in premultiplied color
 * so a see-through edge doesn't darken or tint what it is mixed with. The
 * map is worked out on the CPU by the same pure function the 8-bit engine
 * reads through (`filters/wide-angle.ts`'s `remapPixels`, `filters/distort.ts`,
 * `render/liquify.ts`'s `displacePixels`, `filters/displace.ts`); only the
 * reading is here (`WGSL_REMAP_READ`, which `field-remap.ts` shares: a
 * displacement field read on the GPU itself, no map). Layers that bend their pixels by a map share it, as
 * layers that move a picture whole share `resample.ts`'s mesh.
 */

/**
 * What lies past the picture's edge: nothing (`clear`, as `remapPixels`
 * reads: a point within a pixel of the edge fades out), the edge pixels
 * (`hold`, as `sampleInto` and `displacePixels` read) or the far side
 * (`wrap`, as Displace and Shear's Wrap Around).
 */
export type RemapEdge = 'clear' | 'hold' | 'wrap';

/** A map's x for a pixel that keeps the input's own color. */
export const KEEP = -1e30;
/** A map's x for a pixel read from nowhere (clear with `clear`). */
export const NOWHERE = -1e9;

/**
 * WGSL: `read_at(s)`, the input read at `s` (pixels, centers at whole
 * numbers) between its four nearest pixels in premultiplied color, past
 * its edge as `values.edge` says (`EDGES`). For a pixel pass with an
 * `edge` value.
 */
export const WGSL_REMAP_READ = /* wgsl */ `
fn tap(p: vec2i, size: vec2i) -> vec4f {
  var q = p;
  if (values.edge == 0.0) {
    if (any(q < vec2i(0)) || any(q >= size)) { return vec4f(0.0); }
  } else if (values.edge == 1.0) {
    q = clamp(q, vec2i(0), size - 1);
  } else {
    q = ((q % size) + size) % size;
  }
  let c = textureLoad(input, vec2u(q), 0);
  return vec4f(c.rgb * c.a, c.a);
}
fn fold(v: f32, size: f32) -> f32 {
  if (values.edge == 1.0) { return clamp(v, 0.0, size - 1.0); }
  if (values.edge == 2.0 && (v < 0.0 || v > size - 1.0)) {
    return v - floor(v / size) * size;
  }
  return v;
}
fn read_at(s: vec2f) -> vec4f {
  let size = vec2i(textureDimensions(input));
  if (values.edge == 0.0 &&
      !(s.x > -1.0 && s.y > -1.0 && s.x < f32(size.x) && s.y < f32(size.y))) {
    return vec4f(0.0);
  }
  let f = vec2f(fold(s.x, f32(size.x)), fold(s.y, f32(size.y)));
  let base = floor(f);
  let k = f - base;
  let i = vec2i(base);
  let top = mix(tap(i, size), tap(i + vec2i(1, 0), size), k.x);
  let bottom = mix(tap(i + vec2i(0, 1), size), tap(i + vec2i(1, 1), size), k.x);
  let sum = mix(top, bottom, k.y);
  if (sum.a <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / sum.a, sum.a);
}
`;

/** The edge `WGSL_REMAP_READ` reads past, as its `edge` value. */
export const EDGES: Record<RemapEdge, number> = { clear: 0, hold: 1, wrap: 2 };

const REMAP: PixelPass = {
  name: 'remap',
  values: ['width', 'edge'],
  table: true,
  code: /* wgsl */ `
${WGSL_REMAP_READ}
fn pixel(color: vec4f) -> vec4f {
  let at = (here.y * u32(values.width) + here.x) * 2u;
  let s = vec2f(table[at], table[at + 1u]);
  if (s.x < -1e29) { return color; }
  return read_at(s);
}
`,
};

/**
 * `picture` read through `map`: for each pixel of a `size` picture (row
 * by row), the x and y in `picture` it shows, in pixels with each
 * pixel's center at whole numbers; `KEEP` keeps the input's own pixel
 * there (a map the input's size), `NOWHERE` (or anything not a number)
 * reads past the edge. A new picture.
 */
export function remappedPicture(
  device: GPUDevice,
  picture: Picture,
  map: Float32Array,
  edge: RemapEdge,
  size: { width: number; height: number } = picture,
): Picture {
  // A GPU need not keep NaN through a comparison: read from nowhere.
  for (let i = 0; i < map.length; i++) {
    if (Number.isNaN(map[i])) map[i] = NOWHERE;
  }
  return runPixelPass(
    device,
    REMAP,
    picture,
    { width: size.width, edge: EDGES[edge] },
    { table: map, width: size.width, height: size.height },
  );
}
