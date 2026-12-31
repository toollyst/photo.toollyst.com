import { type PassInputs, type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A picture read back through a map on the GPU: for each
 * pixel of the new picture, where in the old one it shows (an inverse
 * map), read between pixels from the four nearest in premultiplied color
 * so a see-through edge doesn't darken or tint what it is mixed with. The
 * map is worked out on the CPU by the same pure function the 8-bit engine
 * reads through (`filters/wide-angle.ts`'s `remapPixels`, `filters/distort.ts`,
 * `render/strokes/liquify.ts`'s `displacePixels`, `filters/displace.ts`); only the
 * reading is here. Where the map would be the most of the work, a pass
 * works it out on the GPU instead and is read the same way
 * (`remappedByPass`). Layers that bend their pixels by a map share it, as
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

const EDGES: Record<RemapEdge, number> = { clear: 0, hold: 1, wrap: 2 };

/**
 * `read_through(s, color)`: the input read at `s` (pixels, centers at
 * whole numbers) as `values.edge` says, `color` where `s.x` is `KEEP`.
 */
const WGSL_READ_THROUGH = /* wgsl */ `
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
fn read_through(s: vec2f, color: vec4f) -> vec4f {
  if (s.x < -1e29) { return color; }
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

const REMAP: PixelPass = {
  name: 'remap',
  values: ['width', 'edge'],
  table: true,
  code: /* wgsl */ `
${WGSL_READ_THROUGH}
fn pixel(color: vec4f) -> vec4f {
  let at = (here.y * u32(values.width) + here.x) * 2u;
  return read_through(vec2f(table[at], table[at + 1u]), color);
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

/**
 * A map worked out on the GPU a pixel at a time, where sending the map up
 * would be most of the work (a 24 MP picture's is 190 MB): WGSL with
 * `fn source_of() -> vec2f`, where in the input the pixel `here` shows,
 * as `remappedPicture`'s map gives it (`KEEP` as `vec2f(-1e30, 0.0)`).
 * It reads its own `values` (`edge` is the reading's) and, with `table`
 * and `pictures`, its table and other pictures.
 */
export type MapPass = Pick<
  PixelPass,
  'name' | 'values' | 'code' | 'table' | 'pictures'
>;

const mapPasses = new WeakMap<MapPass, PixelPass>();

function pixelPassOf(pass: MapPass): PixelPass {
  let made = mapPasses.get(pass);
  if (!made) {
    made = {
      name: pass.name,
      values: ['edge', ...pass.values],
      table: pass.table,
      pictures: pass.pictures,
      code: /* wgsl */ `
${WGSL_READ_THROUGH}
${pass.code}
fn pixel(color: vec4f) -> vec4f {
  return read_through(source_of(), color);
}
`,
    };
    mapPasses.set(pass, made);
  }
  return made;
}

/** `picture` read through the map `pass` works out, as `remappedPicture` reads. A new picture. */
export function remappedByPass(
  device: GPUDevice,
  picture: Picture,
  pass: MapPass,
  values: Record<string, number>,
  edge: RemapEdge,
  inputs: PassInputs = {},
): Picture {
  return runPixelPass(
    device,
    pixelPassOf(pass),
    picture,
    { ...values, edge: EDGES[edge] },
    inputs,
  );
}
