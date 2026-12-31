import { rgbOfHex } from '../../core/color/color-space';
import { kuwaharaPicture } from '../../render/gpu/kuwahara';
import { WGSL_HASH } from '../../render/gpu/math/hash';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import { regionPicture } from '../../render/gpu/region';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { shrinkPicture } from '../../render/gpu/resample';
import type { PropsOf } from '../../schema';
import type { pixelate } from './spec';

/*
 * Worker only. The Pixelate filters on the GPU (`render.ts`,
 * `filters/pixelate.ts`), in floats: Mosaic's blocks each the mean of what
 * they cover, Crystallize's and Pointillize's cells round the same hashed
 * points, Mezzotint's same hashed thresholds, Facet's Kuwahara and
 * Fragment's four copies.
 */

type Props = PropsOf<typeof pixelate.props>;

/** Each block the small copy's pixel over it, its colors in `levels` steps. */
const MOSAIC: PixelPass = {
  name: 'mosaic',
  values: ['levels'],
  pictures: ['small'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let size = vec2f(textureDimensions(small));
  let at = vec2u(min(size - 1.0, floor((vec2f(here) + 0.5) * size / vec2f(textureDimensions(input)))));
  let c = textureLoad(small, at, 0);
  if (values.levels < 2.0) { return c; }
  let steps = values.levels - 1.0;
  return vec4f(round(c.rgb * steps) / steps, c.a);
}
`,
};

/** The cell seeds, as `cells` places them. */
const WGSL_SEEDS = /* wgsl */ `
${WGSL_HASH}
fn seed(i: i32, j: i32) -> vec2f {
  return vec2f(f32(i) + hash(u32(i), u32(j), 1u), f32(j) + hash(u32(i), u32(j), 2u)) * values.size;
}
`;

/** Each pixel's nearest seed: its cell's column and row, and how far. */
const OWNERS: PixelPass = {
  name: 'cell owners',
  values: ['size', 'columns', 'rows'],
  code: /* wgsl */ `
${WGSL_SEEDS}
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(here) + 0.5;
  let i0 = i32(floor(f32(here.x) / values.size));
  let j0 = i32(floor(f32(here.y) / values.size));
  var best = vec2i(-1);
  var near = 3.4e38;
  for (var j = j0 - 1; j <= j0 + 1; j++) {
    if (j < 0 || j >= i32(values.rows)) { continue; }
    for (var i = i0 - 1; i <= i0 + 1; i++) {
      if (i < 0 || i >= i32(values.columns)) { continue; }
      let d = seed(i, j) - p;
      let dd = dot(d, d);
      if (dd < near) {
        near = dd;
        best = vec2i(i, j);
      }
    }
  }
  return vec4f(f32(best.x), f32(best.y), sqrt(near), 1.0);
}
`,
};

/** Each cell's mean color (straight, as `cellColors`): one pixel a cell. */
const CELL_COLORS: PixelPass = {
  name: 'cell colors',
  values: ['size'],
  pictures: ['owners', 'picture'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let size = vec2i(textureDimensions(picture));
  let cell = vec2i(here);
  let s = values.size;
  // Only pixels within a cell of this one can be its.
  let lo = max(vec2i(0), vec2i(floor(vec2f(cell - 1) * s)));
  let hi = min(size, vec2i(ceil(vec2f(cell + 2) * s)));
  var sum = vec3f(0.0);
  var count = 0.0;
  for (var y = lo.y; y < hi.y; y++) {
    for (var x = lo.x; x < hi.x; x++) {
      let at = vec2u(u32(x), u32(y));
      let owner = textureLoad(owners, at, 0);
      if (i32(owner.x) == cell.x && i32(owner.y) == cell.y) {
        sum += textureLoad(picture, at, 0).rgb;
        count += 1.0;
      }
    }
  }
  return vec4f(sum / max(count, 1.0), 1.0);
}
`,
};

/** Crystallize (`dots` 0) or Pointillize's dots on the background. */
const CELLS: PixelPass = {
  name: 'cells',
  values: ['dots', 'radius', 'r', 'g', 'b'],
  pictures: ['owners', 'colors'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let owner = textureLoad(owners, here, 0);
  let c = textureLoad(colors, vec2u(u32(owner.x), u32(owner.y)), 0).rgb;
  if (values.dots == 0.0) { return vec4f(c, color.a); }
  let inside = clamp(values.radius - owner.z + 0.5, 0.0, 1.0);
  let back = vec3f(values.r, values.g, values.b);
  return vec4f(back + (c - back) * inside, color.a);
}
`,
};

/** Each channel full or none against a hashed threshold (`mezzotint`). */
const MEZZOTINT: PixelPass = {
  name: 'mezzotint',
  values: ['kind', 'run'],
  code: /* wgsl */ `
${WGSL_HASH}
fn pixel(color: vec4f) -> vec4f {
  var out = color;
  for (var c = 0u; c < 3u; c++) {
    var threshold: f32;
    if (values.kind == 0.0) {
      threshold = hash(here.x, here.y, c + 3u);
    } else if (values.kind == 1.0) {
      threshold = hash(0u, here.y, c + 3u);
    } else {
      threshold = hash(here.x / u32(values.run), here.y, c + 3u);
    }
    out[c] = select(0.0, 1.0, color[c] > threshold);
  }
  return out;
}
`,
};

/** Four copies `d` pixels apart, corner to corner, averaged (`fragment`). */
const FRAGMENT: PixelPass = {
  name: 'fragment',
  values: ['d'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let d = i32(values.d);
  let at = vec2i(here);
  let sum = load_at(input, at + vec2i(-d, -d)) + load_at(input, at + vec2i(d, -d))
    + load_at(input, at + vec2i(-d, d)) + load_at(input, at + vec2i(d, d));
  return vec4f(sum.rgb / 4.0, color.a);
}
`,
};

const MEZZOTINTS: Record<string, number> = { dots: 0, lines: 1, strokes: 2 };

/** Crystallize or Pointillize: cells about `cell` pixels across. */
function cells(
  device: GPUDevice,
  input: Picture,
  cell: number,
  dots: boolean,
  background: string,
): Picture {
  const size = Math.max(2, cell);
  const columns = Math.ceil(input.width / size) + 1;
  const rows = Math.ceil(input.height / size) + 1;
  const owners = runPixelPass(device, OWNERS, input, { size, columns, rows });
  const colors = runPixelPass(
    device,
    CELL_COLORS,
    input,
    { size },
    { width: columns, height: rows, pictures: { owners, picture: input } },
  );
  const [r, g, b] = rgbOfHex(background).map((v) => v / 255);
  const out = runPixelPass(
    device,
    CELLS,
    input,
    { dots: dots ? 1 : 0, radius: size * 0.5, r, g, b },
    { pictures: { owners, colors } },
  );
  closePicture(device, owners);
  closePicture(device, colors);
  return out;
}

function mosaic(
  device: GPUDevice,
  input: Picture,
  props: Props,
  block: number,
) {
  const small = shrinkPicture(
    device,
    input,
    Math.max(1, Math.round(input.width / block)),
    Math.max(1, Math.round(input.height / block)),
  );
  const out = runPixelPass(
    device,
    MOSAIC,
    input,
    { levels: props.levels },
    { pictures: { small } },
  );
  closePicture(device, small);
  return out;
}

export const gpuPixelate: GpuRenderer<typeof pixelate.props> = (
  input,
  props,
  { device, scale },
) => {
  const block = Math.max(
    1,
    (Math.max(input.width, input.height) * props.size) / 100,
  );
  let made: Picture;
  switch (props.method) {
    case 'crystallize':
    case 'pointillize':
      made = cells(
        device,
        input,
        block,
        props.method === 'pointillize',
        props.background,
      );
      break;
    case 'mezzotint':
      made = runPixelPass(device, MEZZOTINT, input, {
        kind: MEZZOTINTS[props.mezzotint] ?? 0,
        run: Math.max(1, Math.round(8 * scale)),
      });
      break;
    case 'facet':
      made = kuwaharaPicture(device, input, 2);
      break;
    case 'fragment':
      made = runPixelPass(device, FRAGMENT, input, {
        d: Math.max(1, Math.round(4 * scale)),
      });
      break;
    default:
      made = mosaic(device, input, props, block);
  }
  const out = regionPicture(device, input, made, props);
  if (out !== made) closePicture(device, made);
  return out;
};
