import { rgbOfHex } from '../../core/color/color-space';
import { type CastShadow, shadowFall } from '../../filters/composite';
import { boxBlurPicture } from '../../render/gpu/blur';
import { type GatherPass, runGatherPass } from '../../render/gpu/gather';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, floatsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { castShadow } from './spec';

/*
 * Worker only. A cast shadow on the GPU (`filters/composite.ts`'s
 * `castShadow`): the layer's silhouette laid on the ground from its
 * lowest row, softer and fainter the further it falls (the laid shadow at
 * four blurs, picked by distance), under what the layer holds, in floats.
 */

/** Each row, in a column a pixel wide: 1 where the layer covers more than half a pixel of it. */
const ROWS: GatherPass = {
  name: 'cast shadow rows',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let width = i32(textureDimensions(input0).x);
  for (var x = 0; x < width; x++) {
    if (load0(vec2i(x, p.y)).a > 0.5) { return vec4f(1.0); }
  }
  return vec4f(0.0);
}
`,
};

/** The silhouette laid on the ground (red) and how far along it each row is (green). */
const LAID: GatherPass = {
  name: 'cast shadow laid',
  inputs: 1,
  values: ['foot', 'tall', 'along', 'up', 'reads'],
  code: /* wgsl */ `
// Coverage at a pixel, none past the layer's edges.
fn cover(x: i32, y: i32) -> f32 {
  if (!has0(vec2i(x, y))) { return 0.0; }
  return load0(vec2i(x, y)).a;
}
fn sample(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let x = i32(i.x);
  let y = i32(i.y);
  return cover(x, y) * (1.0 - f.x) * (1.0 - f.y)
    + cover(x + 1, y) * f.x * (1.0 - f.y)
    + cover(x, y + 1) * (1.0 - f.x) * f.y
    + cover(x + 1, y + 1) * f.x * f.y;
}
fn pixel(p: vec2i) -> vec4f {
  let h = (values.foot - f32(p.y)) / values.up;
  if (h < 0.0 || h > values.tall) { return vec4f(0.0); }
  // A row of the shadow covers 1 / |up| rows of the subject: all read.
  let reads = u32(values.reads);
  var sum = 0.0;
  for (var k = 0u; k < reads; k++) {
    let at = min(values.tall, h + f32(k) / (f32(reads) * abs(values.up)));
    sum += sample(vec2f(f32(p.x) - at * values.along, values.foot - at));
  }
  return vec4f(sum / f32(reads), h / values.tall, 0.0, 0.0);
}
`,
};

const SHADED: PixelPass = {
  name: 'cast shadow',
  values: ['opacity', 'fade', 'r', 'g', 'b'],
  pictures: ['laid', 'soft1', 'soft2', 'soft3'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let base = textureLoad(laid, here, 0);
  let blurs = array<f32, 4>(
    base.r,
    textureLoad(soft1, here, 0).r,
    textureLoad(soft2, here, 0).r,
    textureLoad(soft3, here, 0).r,
  );
  // How far a blurred edge reaches: past where the shadow's rows end.
  let reach = textureLoad(soft3, here, 0).g;
  let t = min(1.0, max(base.g, reach));
  let level = t * 3.0;
  let low = u32(min(2.0, floor(level)));
  let mixed = level - f32(low);
  let covered = blurs[low] * (1.0 - mixed) + blurs[low + 1u] * mixed;
  let shade = covered * values.opacity * (1.0 - values.fade * t);
  if (shade <= 0.0) { return color; }
  let out = color.a + shade * (1.0 - color.a);
  if (out <= 0.0) { return color; }
  let under = shade * (1.0 - color.a) / out;
  return vec4f(color.rgb * (1.0 - under) + vec3f(values.r, values.g, values.b) * under, out);
}
`,
};

/** Off a layer the picture covers everything: it is left as it is. */
export const gpuCastShadow: GpuRenderer<typeof castShadow.props> = async (
  input,
  props,
  { device, under },
) => {
  if (!under || props.darkness <= 0) return input;
  const { width, height } = input;
  const short = Math.min(width, height);
  const shadow: CastShadow = {
    angle: props.angle,
    length: props.length / 100,
    softness: (props.softness / 100) * short,
    opacity: props.darkness / 100,
    fade: props.fade / 100,
    color: rgbOfHex(props.color),
  };
  const { along, up } = shadowFall(shadow);
  if (Math.abs(up) < 0.1) return input;
  // The subject's foot and top: its lowest and highest rows.
  const marks = runGatherPass(device, ROWS, [input], 1, height);
  const rows = await floatsOf(device, marks);
  closePicture(device, marks);
  let top = -1;
  let foot = -1;
  for (let y = 0; y < height; y++) {
    if (rows[y * 4] === 0) continue;
    if (top < 0) top = y;
    foot = y;
  }
  if (foot < 0 || foot <= top) return input;
  const laid = runGatherPass(device, LAID, [input], width, height, {
    foot,
    tall: foot - top,
    along,
    up,
    reads: Math.min(8, Math.max(1, Math.ceil(1 / Math.abs(up)))),
  });
  // The laid shadow at three more blurs; the softest also spreads how far
  // along each row is.
  const soft = [1, 2, 3].map((k) =>
    boxBlurPicture(device, laid, (shadow.softness * k) / 3),
  );
  const [r, g, b] = shadow.color.map((v) => v / 255);
  const out = runPixelPass(
    device,
    SHADED,
    input,
    { opacity: shadow.opacity, fade: shadow.fade, r, g, b },
    { pictures: { laid, soft1: soft[0], soft2: soft[1], soft3: soft[2] } },
  );
  for (const picture of new Set([laid, ...soft])) closePicture(device, picture);
  return out;
};
