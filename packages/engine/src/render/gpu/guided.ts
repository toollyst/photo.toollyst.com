import { boxMeanPicture } from './blur';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. The guided filter on the GPU (`retouch/guided-filter.ts`
 * says what it is): the same box means and lines, in floats, on planes
 * packed in a picture's channels. Up to three planes ride in red, green
 * and blue; their guide is either one gray plane in alpha (`guidedPicture`)
 * or each plane itself (`selfGuidedPicture`, the surface blur).
 */

const EPS = ['eps0', 'eps1', 'eps2'] as const;

/** guide × plane and guide², or each plane², for their box means. */
const PRODUCTS: Record<'gray' | 'self', PixelPass> = {
  gray: {
    name: 'guided products',
    values: [],
    code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a * c.a); }
`,
  },
  self: {
    name: 'self-guided products',
    values: [],
    code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f { return vec4f(c.rgb * c.rgb, c.a); }
`,
  },
};

/** Each box's line: its slope `a` (`part` 0) or offset `b` (`part` 1), per plane. */
function linesPass(guide: 'gray' | 'self', part: 0 | 1): PixelPass {
  const spread = guide === 'gray' ? 'vec3f(m.a * m.a)' : 'm.rgb * m.rgb';
  const cross = guide === 'gray' ? 'm.rgb * m.a' : 'm.rgb * m.rgb';
  const square = guide === 'gray' ? 'vec3f(p.a)' : 'p.rgb';
  const mean = guide === 'gray' ? 'vec3f(m.a)' : 'm.rgb';
  return {
    name: `guided lines ${guide} ${part}`,
    values: EPS,
    pictures: ['products'],
    code: /* wgsl */ `
fn pixel(m: vec4f) -> vec4f {
  let p = textureLoad(products, here, 0);
  let eps = vec3f(values.eps0, values.eps1, values.eps2);
  let a = (p.rgb - ${cross}) / (${square} - ${spread} + eps);
  ${part === 0 ? 'return vec4f(a, m.a);' : `return vec4f(m.rgb - a * ${mean}, m.a);`}
}
`,
  };
}

/** The mean line through each pixel's own guide value. */
const FILTERED: Record<'gray' | 'self', PixelPass> = {
  gray: {
    name: 'guided',
    values: [],
    pictures: ['slopes', 'offsets'],
    code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f {
  let a = textureLoad(slopes, here, 0).rgb;
  let b = textureLoad(offsets, here, 0).rgb;
  return vec4f(a * c.a + b, c.a);
}
`,
  },
  self: {
    name: 'self-guided',
    values: [],
    pictures: ['slopes', 'offsets'],
    code: /* wgsl */ `
fn pixel(c: vec4f) -> vec4f {
  let a = textureLoad(slopes, here, 0).rgb;
  let b = textureLoad(offsets, here, 0).rgb;
  return vec4f(a * c.rgb + b, c.a);
}
`,
  },
};

function filtered(
  device: GPUDevice,
  guide: 'gray' | 'self',
  planes: Picture,
  radius: number,
  eps: readonly [number, number, number],
): Picture {
  const values = Object.fromEntries(EPS.map((name, i) => [name, eps[i]]));
  const products = runPixelPass(device, PRODUCTS[guide], planes, {});
  const meanProducts = boxMeanPicture(device, products, radius);
  closePicture(device, products);
  const means = boxMeanPicture(device, planes, radius);
  const lines = ([0, 1] as const).map((part) => {
    const line = runPixelPass(device, linesPass(guide, part), means, values, {
      pictures: { products: meanProducts },
    });
    const mean = boxMeanPicture(device, line, radius);
    closePicture(device, line);
    return mean;
  });
  closePicture(device, meanProducts);
  if (means !== planes) closePicture(device, means);
  const out = runPixelPass(
    device,
    FILTERED[guide],
    planes,
    {},
    {
      pictures: { slopes: lines[0], offsets: lines[1] },
    },
  );
  for (const line of lines) closePicture(device, line);
  return out;
}

/**
 * The planes in red, green and blue filtered with the gray guide in alpha
 * (`guidedFilter(guide, planes, …)`), in boxes `radius` pixels round, each
 * with its own `eps`; the guide stays in alpha. Radius under 1: the
 * means are the values, so every plane comes back as it is. `planes` is
 * left to the caller.
 */
export function guidedPicture(
  device: GPUDevice,
  planes: Picture,
  radius: number,
  eps: readonly [number, number, number],
): Picture {
  return filtered(device, 'gray', planes, radius, eps);
}

/** One plane (red), its gray guide (green), their product (blue) and the guide squared (alpha): all a guided filter averages, for `guidedLine`. */
export const WGSL_GUIDED_PLANE = /* wgsl */ `
fn guided_plane(plane: f32, guide: f32) -> vec4f {
  return vec4f(plane, guide, plane * guide, guide * guide);
}
`;

/** Each box's line from those four's means: its slope (red) and offset (green). */
const LINE: PixelPass = {
  name: 'guided line',
  values: ['eps'],
  code: /* wgsl */ `
fn pixel(m: vec4f) -> vec4f {
  let a = (m.b - m.r * m.g) / (m.a - m.g * m.g + values.eps);
  return vec4f(a, m.r - a * m.g, 0.0, 1.0);
}
`,
};

/**
 * `guidedPicture` of one plane, half its box means: `planes` as
 * `guided_plane` packs them, let go. The mean line of each pixel, so the
 * plane filtered there is its slope (red) × the guide + its offset
 * (green).
 */
export function guidedLine(
  device: GPUDevice,
  planes: Picture,
  radius: number,
  eps: number,
): Picture {
  const means = boxMeanPicture(device, planes, radius);
  if (means !== planes) closePicture(device, planes);
  const lines = runPixelPass(device, LINE, means, { eps });
  closePicture(device, means);
  const line = boxMeanPicture(device, lines, radius);
  if (line !== lines) closePicture(device, lines);
  return line;
}

/**
 * Red, green and blue each filtered with itself as its guide (the surface
 * blur's `guidedFilter(plane, [plane], …)`); alpha kept.
 */
export function selfGuidedPicture(
  device: GPUDevice,
  planes: Picture,
  radius: number,
  eps: number,
): Picture {
  return filtered(device, 'self', planes, radius, [eps, eps, eps]);
}
