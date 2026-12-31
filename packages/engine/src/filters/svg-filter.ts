/*
 * SVG's filter effects on pixels, as Illustrator's Effect › SVG Filters
 * applies them and an SVG file's filters are drawn: a `<filter>`'s
 * primitives (blur, offset, flood, composite, blend, merge, color matrix,
 * component transfer, morphology, convolve matrix, turbulence,
 * displacement map, diffuse and specular lighting, drop shadow) run in
 * order on premultiplied floats, each in its color space (linear light
 * unless `color-interpolation-filters` says sRGB). Lengths are the
 * filter's user units, `scale` pixels each, so a smaller copy draws the
 * same. Primitive subregions are the whole picture; feImage draws nothing
 * and feTile passes its input on. The graph is read once
 * (`runFilterWith`) and run by a set of operations: here on the CPU's
 * floats, in `layers/svg-filter/gpu.ts` as GPU passes, given the same
 * numbers. Pure, no canvas.
 */

import { type BlendMode, SEPARABLE_BLENDS } from '../core/color/blend-modes';
import { boxSizesFor } from '../core/pixels/box-blur';
import { type TransferFunction, transferAt } from '../svg/import/filter';
import { parseColor } from '../svg/import/style';
import { parseXml, type XmlElement } from '../svg/import/xml';

/** Where the filter's user space is: pixels a unit, and the unit at the picture's top left. */
export type FilterSpace = { scale: number; originX?: number; originY?: number };

/** RGBA floats 0–1, color premultiplied, in linear light or sRGB. */
type Image = { data: Float32Array; linear: boolean };

type Size = { width: number; height: number };

/**
 * sRGB's curve both ways, odd round 0 and the formula on past 1, as the
 * GPU's bridge has it (`render/gpu/planes.ts`, `WGSL_COLOR`): nothing past
 * 0–1 is clipped (RT-124).
 */
const toLight = (v: number) => {
  const a = Math.abs(v);
  return (
    Math.sign(v) * (a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4)
  );
};
const toEncoded = (v: number) => {
  const a = Math.abs(v);
  return (
    Math.sign(v) * (a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055)
  );
};

/**
 * `image` in linear light or sRGB, each value worked out on its own (no
 * table to round it to: a step a transfer decides then falls where the
 * pixel's own value puts it), past 0–1 too.
 */
function inSpace(image: Image, linear: boolean): Image {
  if (image.linear === linear) return image;
  const convert = linear ? toLight : toEncoded;
  const from = image.data;
  const data = new Float32Array(from.length);
  for (let i = 0; i < from.length; i += 4) {
    const a = from[i + 3];
    data[i + 3] = a;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) {
      data[i + c] = convert(from[i + c] / a) * a;
    }
  }
  return { data, linear };
}

/** Each value 0–1 and no color past its alpha. */
function clampImage(data: Float32Array): Float32Array {
  for (let i = 0; i < data.length; i += 4) {
    const a = Math.min(1, Math.max(0, data[i + 3]));
    data[i + 3] = a;
    for (let c = 0; c < 3; c++) {
      data[i + c] = Math.min(a, Math.max(0, data[i + c]));
    }
  }
  return data;
}

const number = (value: string | undefined, fallback = 0) => {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) ? n : fallback;
};
const numbers = (value: string | undefined) =>
  (value ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);

/** An element's style attribute as properties. */
function styleOf(element: XmlElement): Record<string, string> {
  const style: Record<string, string> = {};
  for (const part of (element.attrs.style ?? '').split(';')) {
    const at = part.indexOf(':');
    if (at > 0) style[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return style;
}

/** A presentation property, from the style or the attribute. */
const propertyOf = (element: XmlElement, name: string) =>
  styleOf(element)[name] ?? element.attrs[name];

/** A color and opacity as premultiplied floats in `linear` light or not. */
export function colorOf(
  raw: string | undefined,
  opacity: number,
  linear: boolean,
): [number, number, number, number] {
  const color = parseColor(raw ?? 'black') ?? { hex: '#000000', alpha: 1 };
  const a = Math.min(1, Math.max(0, color.alpha * opacity));
  const hex = color.hex.slice(1);
  return [
    ...[0, 2, 4].map((at) => {
      const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return (linear ? toLight(v) : v) * a;
    }),
    a,
  ] as [number, number, number, number];
}

/** One axis of a box blur, what is past the edges see-through. */
function boxAxis(
  from: Float32Array,
  to: Float32Array,
  { width, height }: Size,
  radius: number,
  horizontal: boolean,
) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const stride = horizontal ? 4 : width * 4;
  const share = 1 / (radius * 2 + 1);
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width * 4 : line * 4;
    for (let c = 0; c < 4; c++) {
      const base = start + c;
      let sum = 0;
      for (let i = 0; i <= Math.min(radius, length - 1); i++) {
        sum += from[base + i * stride];
      }
      for (let i = 0; i < length; i++) {
        to[base + i * stride] = sum * share;
        const add = i + radius + 1;
        const drop = i - radius;
        if (add < length) sum += from[base + add * stride];
        if (drop >= 0) sum -= from[base + drop * stride];
      }
    }
  }
}

/** A Gaussian blur of `sx` × `sy` pixels as three box blurs an axis. */
function gaussian(data: Float32Array, size: Size, sx: number, sy: number) {
  const buffer = new Float32Array(data.length);
  for (const [sigma, horizontal] of [
    [sx, true],
    [sy, false],
  ] as const) {
    if (sigma < 0.3) continue;
    for (const box of boxSizesFor(sigma)) {
      const radius = Math.max(0, (box - 1) / 2);
      boxAxis(data, buffer, size, radius, horizontal);
      data.set(buffer);
    }
  }
}

/** The pixel at (x, y), mixed from the four nearest, past the edge see-through. */
function sample(
  data: Float32Array,
  { width, height }: Size,
  x: number,
  y: number,
  out: Float32Array,
) {
  const x0 = Math.floor(x - 0.5);
  const y0 = Math.floor(y - 0.5);
  const fx = x - 0.5 - x0;
  const fy = y - 0.5 - y0;
  out.fill(0);
  for (const [dx, dy, w] of [
    [0, 0, (1 - fx) * (1 - fy)],
    [1, 0, fx * (1 - fy)],
    [0, 1, (1 - fx) * fy],
    [1, 1, fx * fy],
  ] as const) {
    const px = x0 + dx;
    const py = y0 + dy;
    if (w === 0 || px < 0 || py < 0 || px >= width || py >= height) continue;
    const at = (py * width + px) * 4;
    for (let c = 0; c < 4; c++) out[c] += data[at + c] * w;
  }
}

/* Turbulence: the SVG specification's reference code, as written. */

const B_SIZE = 0x100;
const BM = 0xff;
const PERLIN_N = 0x1000;
const RAND_M = 2147483647;
const RAND_A = 16807;
const RAND_Q = 127773;
const RAND_R = 2836;

function setupSeed(seed: number) {
  let s = seed;
  if (s <= 0) s = -(s % (RAND_M - 1)) + 1;
  if (s > RAND_M - 1) s = RAND_M - 1;
  return s;
}

function random(seed: number) {
  let result = RAND_A * (seed % RAND_Q) - RAND_R * Math.trunc(seed / RAND_Q);
  if (result <= 0) result += RAND_M;
  return result;
}

export type Lattice = { selector: Int32Array; gradient: Float64Array[] };

function lattice(seedValue: number): Lattice {
  const selector = new Int32Array(B_SIZE + B_SIZE + 2);
  const gradient = [0, 1, 2, 3].map(
    () => new Float64Array((B_SIZE + B_SIZE + 2) * 2),
  );
  let seed = setupSeed(seedValue);
  let i = 0;
  for (let k = 0; k < 4; k++) {
    for (i = 0; i < B_SIZE; i++) {
      selector[i] = i;
      for (let j = 0; j < 2; j++) {
        seed = random(seed);
        gradient[k][i * 2 + j] = ((seed % (B_SIZE + B_SIZE)) - B_SIZE) / B_SIZE;
      }
      const s = Math.hypot(gradient[k][i * 2], gradient[k][i * 2 + 1]);
      gradient[k][i * 2] /= s;
      gradient[k][i * 2 + 1] /= s;
    }
  }
  while (--i) {
    const k = selector[i];
    seed = random(seed);
    const j = seed % B_SIZE;
    selector[i] = selector[j];
    selector[j] = k;
  }
  for (i = 0; i < B_SIZE + 2; i++) {
    selector[B_SIZE + i] = selector[i];
    for (let k = 0; k < 4; k++) {
      for (let j = 0; j < 2; j++) {
        gradient[k][(B_SIZE + i) * 2 + j] = gradient[k][i * 2 + j];
      }
    }
  }
  return { selector, gradient };
}

export type Stitch = {
  width: number;
  height: number;
  wrapX: number;
  wrapY: number;
};

const sCurve = (t: number) => t * t * (3 - 2 * t);
const lerp = (t: number, a: number, b: number) => a + t * (b - a);

function noise2(
  { selector, gradient }: Lattice,
  channel: number,
  vx: number,
  vy: number,
  stitch: Stitch | null,
) {
  let t = vx + PERLIN_N;
  let bx0 = Math.trunc(t) & BM;
  let bx1 = (bx0 + 1) & BM;
  const rx0 = t - Math.trunc(t);
  const rx1 = rx0 - 1;
  t = vy + PERLIN_N;
  let by0 = Math.trunc(t) & BM;
  let by1 = (by0 + 1) & BM;
  const ry0 = t - Math.trunc(t);
  const ry1 = ry0 - 1;
  if (stitch) {
    if (bx0 >= stitch.wrapX) bx0 -= stitch.width;
    if (bx1 >= stitch.wrapX) bx1 -= stitch.width;
    if (by0 >= stitch.wrapY) by0 -= stitch.height;
    if (by1 >= stitch.wrapY) by1 -= stitch.height;
  }
  bx0 &= BM;
  bx1 &= BM;
  by0 &= BM;
  by1 &= BM;
  const i = selector[bx0];
  const j = selector[bx1];
  const b00 = selector[i + by0];
  const b10 = selector[j + by0];
  const b01 = selector[i + by1];
  const b11 = selector[j + by1];
  const sx = sCurve(rx0);
  const sy = sCurve(ry0);
  const g = gradient[channel];
  let u = rx0 * g[b00 * 2] + ry0 * g[b00 * 2 + 1];
  let v = rx1 * g[b10 * 2] + ry0 * g[b10 * 2 + 1];
  const a = lerp(sx, u, v);
  u = rx0 * g[b01 * 2] + ry1 * g[b01 * 2 + 1];
  v = rx1 * g[b11 * 2] + ry1 * g[b11 * 2 + 1];
  const b = lerp(sx, u, v);
  return lerp(sy, a, b);
}

export type TurbulenceSettings = {
  baseX: number;
  baseY: number;
  octaves: number;
  fractal: boolean;
  /** The tile stitched to, in user units; none when it doesn't stitch. */
  tile: { x: number; y: number; width: number; height: number } | null;
};

/**
 * How turbulence reads its lattice: the base frequencies (moved, when it
 * stitches, to fit whole cycles in the tile) and each octave's stitch,
 * as the reference code works them out (each octave's twice the last).
 */
export type TurbulencePlan = {
  baseX: number;
  baseY: number;
  fractal: boolean;
  /** One for each octave: its stitch, or null when it doesn't stitch. */
  stitches: (Stitch | null)[];
};

export function turbulencePlan({
  baseX: fx,
  baseY: fy,
  octaves,
  fractal,
  tile,
}: TurbulenceSettings): TurbulencePlan {
  let baseX = fx;
  let baseY = fy;
  let stitch: Stitch | null = null;
  if (tile) {
    if (baseX !== 0) {
      const lo = Math.floor(tile.width * baseX) / tile.width;
      const hi = Math.ceil(tile.width * baseX) / tile.width;
      baseX = baseX / lo < hi / baseX ? lo : hi;
    }
    if (baseY !== 0) {
      const lo = Math.floor(tile.height * baseY) / tile.height;
      const hi = Math.ceil(tile.height * baseY) / tile.height;
      baseY = baseY / lo < hi / baseY ? lo : hi;
    }
    const width = Math.trunc(tile.width * baseX + 0.5);
    const height = Math.trunc(tile.height * baseY + 0.5);
    stitch = {
      width,
      height,
      wrapX: Math.trunc(tile.x * baseX + PERLIN_N + width),
      wrapY: Math.trunc(tile.y * baseY + PERLIN_N + height),
    };
  }
  const stitches: (Stitch | null)[] = [];
  for (let octave = 0; octave < octaves; octave++) {
    stitches.push(stitch && { ...stitch });
    if (stitch) {
      stitch.width *= 2;
      stitch.wrapX = 2 * stitch.wrapX - PERLIN_N;
      stitch.height *= 2;
      stitch.wrapY = 2 * stitch.wrapY - PERLIN_N;
    }
  }
  return { baseX, baseY, fractal, stitches };
}

/** The turbulence of one channel at a point of user space. */
export function turbulenceAt(
  noise: Lattice,
  channel: number,
  x: number,
  y: number,
  { baseX, baseY, fractal, stitches }: TurbulencePlan,
): number {
  let sum = 0;
  let vx = x * baseX;
  let vy = y * baseY;
  let ratio = 1;
  for (const stitch of stitches) {
    const n = noise2(noise, channel, vx, vy, stitch);
    sum += (fractal ? n : Math.abs(n)) / ratio;
    vx *= 2;
    vy *= 2;
    ratio *= 2;
  }
  return sum;
}

/** The lattice of a seed, as turbulence makes it. */
export const turbulenceLattice = (seed: number) => lattice(seed);

/** Where the lattice's coordinates start: added to each before its cell is read. */
export const TURBULENCE_OFFSET = PERLIN_N;

/** An feBlend mode as `core/color/blend-modes.ts` names it: one with no channel formula is normal. */
function blendModeOf(mode = 'normal'): BlendMode {
  const name = (mode === 'normal' ? 'source-over' : mode) as BlendMode;
  return SEPARABLE_BLENDS[name] ? name : 'source-over';
}

export type Rgba = [number, number, number, number];

export type CompositeOperator =
  | 'over'
  | 'in'
  | 'out'
  | 'atop'
  | 'xor'
  | 'lighter'
  | 'arithmetic';

/** feConvolveMatrix's taps (pixels from the one worked out, row by row of the kernel) and how it sums them. */
export type Kernel = {
  taps: { dx: number; dy: number; weight: number }[];
  divisor: number;
  bias: number;
  preserveAlpha: boolean;
  edge: 'duplicate' | 'wrap' | 'none';
};

/** A lighting primitive's light, in user space. */
export type Light =
  | { kind: 'distant'; azimuth: number; elevation: number }
  | {
      kind: 'point' | 'spot';
      x: number;
      y: number;
      z: number;
      at?: { x: number; y: number; z: number };
      exponent?: number;
      cone?: number;
    };

/** What a lighting primitive draws with. */
export type Lighting = {
  specular: boolean;
  light: Light;
  surface: number;
  /** The diffuse or the specular constant. */
  constant: number;
  /** The specular exponent, 1–128. */
  exponent: number;
  /** The light's color, in the primitive's space. */
  color: [number, number, number];
  /** How far apart the normal reads the alpha, pixels: a user unit, at least 1. */
  reach: number;
  space: Required<FilterSpace>;
};

/** A turbulence primitive, in pixels of `space`. */
export type Turbulence = {
  plan: TurbulencePlan;
  lattice: Lattice;
  space: Required<FilterSpace>;
};

/** feDropShadow's shadow: its color in the primitive's space, offset and blur in pixels. */
export type Shadow = {
  color: Rgba;
  dx: number;
  dy: number;
  sx: number;
  sy: number;
};

/**
 * What each primitive does to pictures, the filter's graph run over them
 * by `runFilterWith`: on the CPU's floats (`CPU_OPS`) or on the GPU
 * (`layers/svg-filter/gpu.ts`), the same numbers given to both. Pictures
 * are RGBA, color premultiplied; each operation makes a new one and
 * leaves what it is given as it is.
 */
export type FilterOps<I> = {
  /** `image`'s colors in linear light (`linear`) or sRGB, from the other. */
  inSpace(image: I, linear: boolean): I;
  /** `image`'s alpha alone, its colors black. */
  alphaOf(image: I): I;
  /** Nothing drawn. */
  clear(): I;
  /** Gaussian by `sx` × `sy` pixels, past the edge see-through. */
  blur(image: I, sx: number, sy: number): I;
  /** Moved by whole pixels. */
  offset(image: I, dx: number, dy: number): I;
  flood(color: Rgba): I;
  composite(
    top: I,
    under: I,
    operator: CompositeOperator,
    k: [number, number, number, number],
  ): I;
  blend(top: I, under: I, mode: BlendMode): I;
  /** Each over the ones before it. */
  merge(layers: I[]): I;
  /** By a 4 × 5 matrix, row by row. */
  colorMatrix(image: I, matrix: number[]): I;
  /** Red, green, blue and alpha each by its function. */
  transfer(image: I, fns: TransferFunction[]): I;
  morphology(image: I, rx: number, ry: number, dilate: boolean): I;
  convolve(image: I, kernel: Kernel): I;
  turbulence(noise: Turbulence): I;
  displacement(image: I, map: I, scale: number, xc: number, yc: number): I;
  lighting(image: I, lighting: Lighting): I;
  dropShadow(image: I, shadow: Shadow): I;
  copy(image: I): I;
  /** Lets go of a picture made for one primitive and not kept (one that holds memory). */
  release?(image: I): void;
};

/** A picture a filter holds, in linear light or sRGB; `passing` when made for one primitive only. */
type Held<I> = { image: I; linear: boolean; passing?: boolean };

/** The 4 × 5 matrix of an feColorMatrix. */
function colorMatrixOf(element: XmlElement): number[] {
  const type = element.attrs.type ?? 'matrix';
  const v = numbers(element.attrs.values);
  if (type === 'saturate') {
    const s = v[0] ?? 1;
    return [
      0.213 + 0.787 * s,
      0.715 - 0.715 * s,
      0.072 - 0.072 * s,
      0,
      0,
      0.213 - 0.213 * s,
      0.715 + 0.285 * s,
      0.072 - 0.072 * s,
      0,
      0,
      0.213 - 0.213 * s,
      0.715 - 0.715 * s,
      0.072 + 0.928 * s,
      0,
      0,
      0,
      0,
      0,
      1,
      0,
    ];
  }
  if (type === 'hueRotate') {
    const turn = ((v[0] ?? 0) * Math.PI) / 180;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return [
      0.213 + c * 0.787 - s * 0.213,
      0.715 - c * 0.715 - s * 0.715,
      0.072 - c * 0.072 + s * 0.928,
      0,
      0,
      0.213 - c * 0.213 + s * 0.143,
      0.715 + c * 0.285 + s * 0.14,
      0.072 - c * 0.072 - s * 0.283,
      0,
      0,
      0.213 - c * 0.213 - s * 0.787,
      0.715 - c * 0.715 + s * 0.715,
      0.072 + c * 0.928 + s * 0.072,
      0,
      0,
      0,
      0,
      0,
      1,
      0,
    ];
  }
  if (type === 'luminanceToAlpha') {
    return [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.2125, 0.7154, 0.0721, 0, 0,
    ];
  }
  return v.length === 20
    ? v
    : [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
}

/** A `feFuncX` as its function. */
function transferOf(element: XmlElement | undefined): TransferFunction {
  const type = element?.attrs.type ?? 'identity';
  if (!element || type === 'identity') return { type: 'identity' };
  if (type === 'table' || type === 'discrete') {
    const values = numbers(element.attrs.tableValues);
    return values.length ? { type, values } : { type: 'identity' };
  }
  if (type === 'linear') {
    return {
      type,
      slope: number(element.attrs.slope, 1),
      intercept: number(element.attrs.intercept),
    };
  }
  if (type === 'gamma') {
    return {
      type,
      amplitude: number(element.attrs.amplitude, 1),
      exponent: number(element.attrs.exponent, 1),
      offset: number(element.attrs.offset),
    };
  }
  return { type: 'identity' };
}

/** An feComponentTransfer's functions: red, green, blue, alpha (the last of each child). */
function transfersOf(element: XmlElement): TransferFunction[] {
  const children = element.children.filter(
    (child): child is XmlElement => typeof child !== 'string',
  );
  return ['feFuncR', 'feFuncG', 'feFuncB', 'feFuncA'].map((name) =>
    transferOf([...children].reverse().find((child) => child.name === name)),
  );
}

/** An feConvolveMatrix's kernel at `step` pixels a user unit, or null when it has none it can use. */
function kernelOf(element: XmlElement, step: number): Kernel | null {
  const order = numbers(element.attrs.order);
  const ox = Math.max(1, Math.round(order[0] ?? 3));
  const oy = Math.max(1, Math.round(order[1] ?? ox));
  const kernel = numbers(element.attrs.kernelMatrix);
  if (kernel.length !== ox * oy) return null;
  const sum = kernel.reduce((a, b) => a + b, 0);
  const tx = Math.round(number(element.attrs.targetX, Math.floor(ox / 2)));
  const ty = Math.round(number(element.attrs.targetY, Math.floor(oy / 2)));
  const taps: Kernel['taps'] = [];
  for (let i = 0; i < oy; i++) {
    for (let j = 0; j < ox; j++) {
      taps.push({
        dx: Math.round((j - tx) * step),
        dy: Math.round((i - ty) * step),
        weight: kernel[(oy - i - 1) * ox + (ox - j - 1)],
      });
    }
  }
  const edge = element.attrs.edgeMode ?? 'duplicate';
  return {
    taps,
    divisor: number(element.attrs.divisor, sum === 0 ? 1 : sum) || 1,
    bias: number(element.attrs.bias),
    preserveAlpha: element.attrs.preserveAlpha === 'true',
    edge: edge === 'wrap' || edge === 'none' ? edge : 'duplicate',
  };
}

function lightOf(element: XmlElement): Light | null {
  const child = element.children.find(
    (each): each is XmlElement =>
      typeof each !== 'string' &&
      /^fe(Distant|Point|Spot)Light$/.test(each.name),
  );
  if (!child) return null;
  const a = child.attrs;
  if (child.name === 'feDistantLight') {
    return {
      kind: 'distant',
      azimuth: number(a.azimuth),
      elevation: number(a.elevation),
    };
  }
  const base = { x: number(a.x), y: number(a.y), z: number(a.z) };
  if (child.name === 'fePointLight') return { kind: 'point', ...base };
  return {
    kind: 'spot',
    ...base,
    at: {
      x: number(a.pointsAtX),
      y: number(a.pointsAtY),
      z: number(a.pointsAtZ),
    },
    exponent: number(a.specularExponent, 1),
    cone:
      a.limitingConeAngle === undefined
        ? undefined
        : number(a.limitingConeAngle),
  };
}

/** A lighting primitive's settings, or null with no light. */
function lightingOf(
  element: XmlElement,
  space: Required<FilterSpace>,
  linear: boolean,
  specular: boolean,
): Lighting | null {
  const light = lightOf(element);
  if (!light) return null;
  const [r, g, b] = colorOf(
    propertyOf(element, 'lighting-color') ?? 'white',
    1,
    linear,
  );
  return {
    specular,
    light,
    surface: number(element.attrs.surfaceScale, 1),
    constant: specular
      ? number(element.attrs.specularConstant, 1)
      : number(element.attrs.diffuseConstant, 1),
    exponent: Math.min(
      128,
      Math.max(1, number(element.attrs.specularExponent, 1)),
    ),
    color: [r, g, b],
    // One user unit apart: the normal is the same at any size.
    reach: Math.max(1, space.scale),
    space,
  };
}

/** A distant light's direction. */
export function distantVector(azimuth: number, elevation: number) {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  return [
    Math.cos(az) * Math.cos(el),
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
  ] as const;
}

/** A spotlight's axis (unit, from the light toward where it points), or null for another light. */
export function spotAxis(light: Light) {
  if (light.kind !== 'spot' || !light.at) return null;
  const v = [light.at.x - light.x, light.at.y - light.y, light.at.z - light.z];
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return v.map((each) => each / n) as [number, number, number];
}

/** The cosine of a spotlight's limiting cone, or null with none. */
export const coneCosine = (light: Light) =>
  light.kind === 'spot' && light.cone !== undefined
    ? Math.cos((Math.abs(light.cone) * Math.PI) / 180)
    : null;

function turbulenceOf(
  element: XmlElement,
  size: Size,
  space: Required<FilterSpace>,
): Turbulence {
  const base = numbers(element.attrs.baseFrequency);
  const settings: TurbulenceSettings = {
    baseX: Math.max(0, base[0] ?? 0),
    baseY: Math.max(0, base[1] ?? base[0] ?? 0),
    octaves: Math.min(
      10,
      Math.max(0, Math.round(number(element.attrs.numOctaves, 1))),
    ),
    fractal: element.attrs.type === 'fractalNoise',
    tile:
      element.attrs.stitchTiles === 'stitch'
        ? {
            x: space.originX,
            y: space.originY,
            width: size.width / space.scale,
            height: size.height / space.scale,
          }
        : null,
  };
  return {
    plan: turbulencePlan(settings),
    lattice: lattice(Math.round(number(element.attrs.seed))),
    space,
  };
}

/** A displacement map's channel by its selector's letter. */
const channelOf = (name: string | undefined) =>
  ({ R: 0, G: 1, B: 2, A: 3 })[name ?? 'A'] ?? 3;

/** The filter's primitives run on `source` by `ops`; the result, in sRGB. */
export function runFilterWith<I>(
  filter: XmlElement,
  source: I,
  size: Size,
  space: Required<FilterSpace>,
  ops: FilterOps<I>,
): I {
  const sourceHeld: Held<I> = { image: source, linear: false };
  const results = new Map<string, Held<I>>();
  let last: Held<I> | null = null;
  const input = (name: string | undefined): Held<I> => {
    if (!name) return last ?? sourceHeld;
    if (name === 'SourceGraphic') return sourceHeld;
    if (name === 'SourceAlpha') {
      return { image: ops.alphaOf(source), linear: false, passing: true };
    }
    const named = results.get(name);
    if (named) return named;
    // BackgroundImage, FillPaint and StrokePaint: nothing here.
    if (
      /^(BackgroundImage|BackgroundAlpha|FillPaint|StrokePaint)$/.test(name)
    ) {
      return { image: ops.clear(), linear: false, passing: true };
    }
    // An unknown name is the previous result, as browsers draw it.
    return last ?? sourceHeld;
  };
  const inSpace = (held: Held<I>, linear: boolean) =>
    held.linear === linear ? held.image : ops.inSpace(held.image, linear);
  // What a primitive's inputs made only for it: let go once it is done.
  const passing: I[] = [];
  const use = (held: Held<I>, linear: boolean) => {
    const image = inSpace(held, linear);
    if (held.passing) passing.push(held.image);
    if (image !== held.image) passing.push(image);
    return image;
  };
  const filterLinear =
    (propertyOf(filter, 'color-interpolation-filters') ?? 'linearRGB') ===
    'linearRGB';
  for (const element of filter.children) {
    if (typeof element === 'string' || !element.name.startsWith('fe')) continue;
    const own = propertyOf(element, 'color-interpolation-filters');
    const linear =
      own === undefined || own === 'inherit'
        ? filterLinear
        : own === 'linearRGB';
    const a = element.attrs;
    const first = () => use(input(a.in), linear);
    const second = () => use(input(a.in2), linear);
    const px = (value: number) => value * space.scale;
    let image: I;
    switch (element.name) {
      case 'feGaussianBlur': {
        const [sx = 0, sy = sx] = numbers(a.stdDeviation);
        image = ops.blur(first(), px(Math.max(0, sx)), px(Math.max(0, sy)));
        break;
      }
      case 'feOffset':
        image = ops.offset(
          first(),
          Math.round(px(number(a.dx))),
          Math.round(px(number(a.dy))),
        );
        break;
      case 'feFlood':
        image = ops.flood(
          colorOf(
            propertyOf(element, 'flood-color'),
            number(propertyOf(element, 'flood-opacity'), 1),
            linear,
          ),
        );
        break;
      case 'feComposite': {
        const operator = a.operator ?? 'over';
        image = ops.composite(
          first(),
          second(),
          (['in', 'out', 'atop', 'xor', 'lighter', 'arithmetic'] as const).find(
            (each) => each === operator,
          ) ?? 'over',
          [number(a.k1), number(a.k2), number(a.k3), number(a.k4)],
        );
        break;
      }
      case 'feBlend':
        image = ops.blend(first(), second(), blendModeOf(a.mode));
        break;
      case 'feMerge': {
        const layers: I[] = [];
        for (const node of element.children) {
          if (typeof node === 'string' || node.name !== 'feMergeNode') continue;
          layers.push(use(input(node.attrs.in), linear));
        }
        image = ops.merge(layers);
        break;
      }
      case 'feColorMatrix':
        image = ops.colorMatrix(first(), colorMatrixOf(element));
        break;
      case 'feComponentTransfer':
        image = ops.transfer(first(), transfersOf(element));
        break;
      case 'feMorphology': {
        const [rx = 0, ry = rx] = numbers(a.radius);
        const limit = Math.max(size.width, size.height);
        image = ops.morphology(
          first(),
          Math.min(limit, Math.round(px(Math.max(0, rx)))),
          Math.min(limit, Math.round(px(Math.max(0, ry)))),
          a.operator === 'dilate',
        );
        break;
      }
      case 'feConvolveMatrix': {
        const from = first();
        const kernel = kernelOf(element, space.scale);
        image = kernel ? ops.convolve(from, kernel) : ops.copy(from);
        break;
      }
      case 'feTurbulence':
        image = ops.turbulence(turbulenceOf(element, size, space));
        break;
      case 'feDisplacementMap':
        image = ops.displacement(
          first(),
          second(),
          number(a.scale) * space.scale,
          channelOf(a.xChannelSelector),
          channelOf(a.yChannelSelector),
        );
        break;
      case 'feDiffuseLighting':
      case 'feSpecularLighting': {
        const from = first();
        const lighting = lightingOf(
          element,
          space,
          linear,
          element.name === 'feSpecularLighting',
        );
        image = lighting ? ops.lighting(from, lighting) : ops.clear();
        break;
      }
      case 'feDropShadow': {
        const [sx = 2, sy = sx] = numbers(a.stdDeviation ?? '2');
        image = ops.dropShadow(first(), {
          color: colorOf(
            propertyOf(element, 'flood-color'),
            number(propertyOf(element, 'flood-opacity'), 1),
            linear,
          ),
          dx: Math.round(px(number(a.dx, 2))),
          dy: Math.round(px(number(a.dy, 2))),
          sx: px(sx),
          sy: px(sy),
        });
        break;
      }
      case 'feTile':
        image = ops.copy(first());
        break;
      default:
        // feImage and what isn't a primitive: nothing drawn.
        image = ops.clear();
    }
    for (const each of passing.splice(0)) {
      if (each !== image) ops.release?.(each);
    }
    const made: Held<I> = { image, linear };
    if (a.result) results.set(a.result, made);
    last = made;
  }
  return inSpace(last ?? sourceHeld, false);
}

/** Each pixel's color unpremultiplied, changed, premultiplied again, clamped to 0–1. */
function perPixel(
  from: Float32Array,
  change: (rgba: Float32Array) => void,
): Float32Array {
  const data = new Float32Array(from.length);
  const rgba = new Float32Array(4);
  for (let i = 0; i < from.length; i += 4) {
    const a = from[i + 3];
    for (let c = 0; c < 3; c++) rgba[c] = a > 0 ? from[i + c] / a : 0;
    rgba[3] = a;
    change(rgba);
    const na = Math.min(1, Math.max(0, rgba[3]));
    for (let c = 0; c < 3; c++) {
      data[i + c] = Math.min(1, Math.max(0, rgba[c])) * na;
    }
    data[i + 3] = na;
  }
  return data;
}

/** Each channel the least (erode) or most (dilate) within the rectangle `rx` × `ry`. */
function morphology(
  from: Float32Array,
  size: Size,
  rx: number,
  ry: number,
  dilate: boolean,
): Float32Array {
  const pick = dilate ? Math.max : Math.min;
  const pass = (src: Float32Array, radius: number, horizontal: boolean) => {
    const out = new Float32Array(src.length);
    const { width, height } = size;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        for (let c = 0; c < 4; c++) {
          let v = src[at + c];
          for (let d = -radius; d <= radius; d++) {
            const px = horizontal ? x + d : x;
            const py = horizontal ? y : y + d;
            // Past the edge is see-through.
            const w =
              px < 0 || py < 0 || px >= width || py >= height
                ? 0
                : src[(py * width + px) * 4 + c];
            v = pick(v, w);
          }
          out[at + c] = v;
        }
      }
    }
    return out;
  };
  return pass(pass(from, rx, true), ry, false);
}

function convolve(
  from: Float32Array,
  { width, height }: Size,
  { taps, divisor, bias, preserveAlpha, edge }: Kernel,
): Float32Array {
  const read = (x: number, y: number, c: number) => {
    let px = x;
    let py = y;
    if (px < 0 || py < 0 || px >= width || py >= height) {
      if (edge === 'none') return 0;
      if (edge === 'wrap') {
        px = ((px % width) + width) % width;
        py = ((py % height) + height) % height;
      } else {
        px = Math.min(width - 1, Math.max(0, px));
        py = Math.min(height - 1, Math.max(0, py));
      }
    }
    const at = (py * width + px) * 4;
    if (!preserveAlpha || c === 3) return from[at + c];
    return from[at + 3] > 0 ? from[at + c] / from[at + 3] : 0;
  };
  const out = new Float32Array(from.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const channels = preserveAlpha ? 3 : 4;
      for (let c = 0; c < channels; c++) {
        let total = 0;
        for (const { dx, dy, weight } of taps) {
          total += read(x + dx, y + dy, c) * weight;
        }
        out[at + c] =
          total / divisor + bias * (preserveAlpha ? 1 : from[at + 3]);
      }
      if (preserveAlpha) {
        const a = from[at + 3];
        out[at + 3] = a;
        for (let c = 0; c < 3; c++)
          out[at + c] = Math.min(1, Math.max(0, out[at + c])) * a;
      }
    }
  }
  return clampImage(out);
}

function lighting(
  from: Float32Array,
  { width, height }: Size,
  {
    specular,
    light,
    surface,
    constant,
    exponent,
    color: [lr, lg, lb],
    reach: d,
    space,
  }: Lighting,
): Float32Array {
  const out = new Float32Array(from.length);
  const alpha = (x: number, y: number) => {
    const px = Math.min(width - 1, Math.max(0, Math.round(x)));
    const py = Math.min(height - 1, Math.max(0, Math.round(y)));
    return from[(py * width + px) * 4 + 3];
  };
  const distant =
    light.kind === 'distant'
      ? distantVector(light.azimuth, light.elevation)
      : null;
  const axis = spotAxis(light);
  const coneCos = coneCosine(light);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx =
        -surface *
        0.25 *
        (alpha(x + d, y - d) +
          2 * alpha(x + d, y) +
          alpha(x + d, y + d) -
          (alpha(x - d, y - d) + 2 * alpha(x - d, y) + alpha(x - d, y + d)));
      const ny =
        -surface *
        0.25 *
        (alpha(x - d, y + d) +
          2 * alpha(x, y + d) +
          alpha(x + d, y + d) -
          (alpha(x - d, y - d) + 2 * alpha(x, y - d) + alpha(x + d, y - d)));
      const nl = Math.hypot(nx, ny, 1);
      const n = [nx / nl, ny / nl, 1 / nl];
      let l: readonly number[] | null = distant;
      let shade = 1;
      if (!l && light.kind !== 'distant') {
        const ux = space.originX + (x + 0.5) / space.scale;
        const uy = space.originY + (y + 0.5) / space.scale;
        const z = surface * from[(y * width + x) * 4 + 3];
        const v = [light.x - ux, light.y - uy, light.z - z];
        const len = Math.hypot(v[0], v[1], v[2]) || 1;
        l = v.map((each) => each / len);
        if (axis) {
          const minusLS = -(l[0] * axis[0] + l[1] * axis[1] + l[2] * axis[2]);
          shade =
            minusLS <= 0 || (coneCos !== null && minusLS < coneCos)
              ? 0
              : minusLS ** (light.exponent ?? 1);
        }
      }
      if (!l) continue;
      let factor: number;
      if (specular) {
        const h = [l[0], l[1], l[2] + 1];
        const hl = Math.hypot(h[0], h[1], h[2]) || 1;
        const nh = (n[0] * h[0] + n[1] * h[1] + n[2] * h[2]) / hl;
        factor = constant * Math.max(0, nh) ** exponent;
      } else {
        factor =
          constant * Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]);
      }
      const at = (y * width + x) * 4;
      const r = Math.min(1, factor * lr * shade);
      const g = Math.min(1, factor * lg * shade);
      const b = Math.min(1, factor * lb * shade);
      out[at] = r;
      out[at + 1] = g;
      out[at + 2] = b;
      // Specular: its alpha the brightest channel, the colors already over it.
      out[at + 3] = specular ? Math.max(r, g, b) : 1;
    }
  }
  return out;
}

function turbulence(
  { width, height }: Size,
  { plan, lattice: noise, space }: Turbulence,
): Float32Array {
  const out = new Float32Array(width * height * 4);
  const rgba = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ux = space.originX + x / space.scale;
      const uy = space.originY + y / space.scale;
      for (let c = 0; c < 4; c++) {
        const sum = turbulenceAt(noise, c, ux, uy, plan);
        rgba[c] = Math.min(1, Math.max(0, plan.fractal ? (sum + 1) / 2 : sum));
      }
      const at = (y * width + x) * 4;
      // In the primitive's own space already: premultiply.
      out[at] = rgba[0] * rgba[3];
      out[at + 1] = rgba[1] * rgba[3];
      out[at + 2] = rgba[2] * rgba[3];
      out[at + 3] = rgba[3];
    }
  }
  return out;
}

function displacement(
  from: Float32Array,
  map: Float32Array,
  size: Size,
  scale: number,
  xc: number,
  yc: number,
): Float32Array {
  const out = new Float32Array(from.length);
  const pixel = new Float32Array(4);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const at = (y * size.width + x) * 4;
      const a = map[at + 3];
      // The map's own colors, not premultiplied.
      const value = (c: number) => (c === 3 ? a : a > 0 ? map[at + c] / a : 0);
      const dx = scale * (value(xc) - 0.5);
      const dy = scale * (value(yc) - 0.5);
      sample(from, size, x + 0.5 + dx, y + 0.5 + dy, pixel);
      out.set(pixel, at);
    }
  }
  return out;
}

/** Over: each layer's premultiplied color and alpha over what is under it. */
function overInto(data: Float32Array, layer: Float32Array) {
  for (let i = 0; i < data.length; i += 4) {
    const keep = 1 - layer[i + 3];
    for (let c = 0; c < 4; c++) data[i + c] = layer[i + c] + data[i + c] * keep;
  }
}

/** The primitives on the CPU's floats, `size` large. */
function cpuOps(size: Size): FilterOps<Float32Array> {
  const pixels = size.width * size.height * 4;
  /** Each pixel `dx`, `dy` on from where it was, within the picture: where to, where from. */
  const offsetOf = (
    dx: number,
    dy: number,
    each: (to: number, at: number) => void,
  ) => {
    for (let y = 0; y < size.height; y++) {
      const sy = y - dy;
      if (sy < 0 || sy >= size.height) continue;
      for (let x = 0; x < size.width; x++) {
        const sx = x - dx;
        if (sx < 0 || sx >= size.width) continue;
        each((y * size.width + x) * 4, (sy * size.width + sx) * 4);
      }
    }
  };
  return {
    inSpace: (data, linear) => inSpace({ data, linear: !linear }, linear).data,
    alphaOf(source) {
      const data = new Float32Array(source.length);
      for (let i = 3; i < data.length; i += 4) data[i] = source[i];
      return data;
    },
    clear: () => new Float32Array(pixels),
    blur(from, sx, sy) {
      const data = from.slice();
      gaussian(data, size, sx, sy);
      return data;
    },
    offset(from, dx, dy) {
      const data = new Float32Array(from.length);
      offsetOf(dx, dy, (to, at) => {
        data[to] = from[at];
        data[to + 1] = from[at + 1];
        data[to + 2] = from[at + 2];
        data[to + 3] = from[at + 3];
      });
      return data;
    },
    flood(color) {
      const data = new Float32Array(pixels);
      for (let i = 0; i < data.length; i += 4) data.set(color, i);
      return data;
    },
    composite(top, under, op, [k1, k2, k3, k4]) {
      const data = new Float32Array(top.length);
      for (let i = 0; i < top.length; i += 4) {
        const at = top[i + 3];
        const bt = under[i + 3];
        for (let c = 0; c < 4; c++) {
          const s = top[i + c];
          const b = under[i + c];
          data[i + c] =
            op === 'in'
              ? s * bt
              : op === 'out'
                ? s * (1 - bt)
                : op === 'atop'
                  ? s * bt + b * (1 - at)
                  : op === 'xor'
                    ? s * (1 - bt) + b * (1 - at)
                    : op === 'lighter'
                      ? s + b
                      : op === 'arithmetic'
                        ? k1 * s * b + k2 * s + k3 * b + k4
                        : s + b * (1 - at);
        }
      }
      return clampImage(data);
    },
    blend(top, under, mode) {
      const formula = SEPARABLE_BLENDS[mode] ?? ((_b: number, s: number) => s);
      const data = new Float32Array(top.length);
      for (let i = 0; i < top.length; i += 4) {
        const as = top[i + 3];
        const ab = under[i + 3];
        for (let c = 0; c < 3; c++) {
          const cs = as > 0 ? top[i + c] / as : 0;
          const cb = ab > 0 ? under[i + c] / ab : 0;
          data[i + c] =
            (1 - ab) * top[i + c] +
            (1 - as) * under[i + c] +
            as * ab * formula(cb, cs);
        }
        data[i + 3] = as + ab - as * ab;
      }
      return clampImage(data);
    },
    merge(layers) {
      const data = new Float32Array(pixels);
      for (const layer of layers) overInto(data, layer);
      return data;
    },
    colorMatrix(from, m) {
      const was = new Float32Array(4);
      return perPixel(from, (rgba) => {
        was.set(rgba);
        for (let row = 0; row < 4; row++) {
          const r = row * 5;
          rgba[row] =
            m[r] * was[0] +
            m[r + 1] * was[1] +
            m[r + 2] * was[2] +
            m[r + 3] * was[3] +
            m[r + 4];
        }
      });
    },
    transfer: (from, fns) =>
      perPixel(from, (rgba) => {
        for (let c = 0; c < 4; c++) rgba[c] = transferAt(fns[c], rgba[c]);
      }),
    morphology: (from, rx, ry, dilate) =>
      morphology(from, size, rx, ry, dilate),
    convolve: (from, kernel) => convolve(from, size, kernel),
    turbulence: (noise) => turbulence(size, noise),
    displacement: (from, map, scale, xc, yc) =>
      displacement(from, map, size, scale, xc, yc),
    lighting: (from, light) => lighting(from, size, light),
    dropShadow(from, { color, dx, dy, sx, sy }) {
      const shadow = new Float32Array(from.length);
      offsetOf(dx, dy, (to, at) => {
        const alpha = from[at + 3];
        for (let c = 0; c < 4; c++) shadow[to + c] = color[c] * alpha;
      });
      gaussian(shadow, size, sx, sy);
      const data = from.slice();
      // The picture over its shadow.
      for (let i = 0; i < data.length; i += 4) {
        const keep = 1 - from[i + 3];
        for (let c = 0; c < 4; c++) data[i + c] += shadow[i + c] * keep;
      }
      return data;
    },
    copy: (from) => from.slice(),
  };
}

/** A `<filter>` in `markup` (alone, or the first in an SVG), or its primitives with no filter round them. */
export function readSvgFilter(markup: string): XmlElement | null {
  const find = (element: XmlElement): XmlElement | null => {
    if (element.name === 'filter') return element;
    for (const child of element.children) {
      if (typeof child === 'string') continue;
      const found = find(child);
      if (found) return found;
    }
    return null;
  };
  try {
    // Bare primitives get a filter round them.
    const root = parseXml(
      /<(\w+:)?filter[\s>/]/.test(markup)
        ? markup
        : `<filter>${markup}</filter>`,
    );
    const filter = find(root);
    return filter?.children.some(
      (child) => typeof child !== 'string' && child.name.startsWith('fe'),
    )
      ? filter
      : null;
  } catch {
    return null;
  }
}

/** A filter's space with its origin filled in. */
export const filterSpaceOf = (space: FilterSpace): Required<FilterSpace> => ({
  scale: space.scale,
  originX: space.originX ?? 0,
  originY: space.originY ?? 0,
});

/**
 * `source` (RGBA floats, `width` × `height`, color premultiplied, 0–1 in
 * sRGB) with the SVG filter of `markup` on it, the same way: a new
 * picture, or null when `markup` holds no filter.
 */
export function svgFilterFloats(
  source: Float32Array,
  width: number,
  height: number,
  markup: string,
  space: FilterSpace,
): Float32Array | null {
  const filter = readSvgFilter(markup);
  if (!filter || !(space.scale > 0)) return null;
  const size = { width, height };
  return runFilterWith(
    filter,
    source,
    size,
    filterSpaceOf(space),
    cpuOps(size),
  );
}

/**
 * `pixels` (RGBA bytes, `width` × `height`) with the SVG filter of
 * `markup` on them; the same pixels when it holds no filter.
 */
export function applySvgFilter(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  markup: string,
  space: FilterSpace,
): Uint8ClampedArray {
  const source = new Float32Array(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3] / 255;
    source[i + 3] = a;
    for (let c = 0; c < 3; c++) source[i + c] = (pixels[i + c] / 255) * a;
  }
  const result = svgFilterFloats(source, width, height, markup, space);
  if (!result) return pixels;
  const out = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = result[i + 3];
    out[i + 3] = Math.round(a * 255);
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++)
      out[i + c] = Math.round((result[i + c] / a) * 255);
  }
  return out;
}
