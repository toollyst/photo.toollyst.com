import {
  FIRST_READ,
  gaussianKernel,
  LEAST_SLOPE,
  MIN_EDGES,
  MOST_BLUR,
  readReach,
  secondRead,
  steepestPlace,
  strongEdge,
} from '../../filters/composite';
import { boxMeanPicture } from './blur';
import { valueAtPlaceOf } from './math/value-at';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture, type PictureBox } from './picture';

/*
 * Worker only. How blurred a picture's edges are, on the GPU
 * (`filters/composite.ts`'s `edgeBlur`, its reference, walks every pixel
 * on the CPU: 15 s at 24 MP): the same light, the same true Gaussian over
 * it, each pixel's slope before and after, and the two values it takes by
 * their place in order counted (`valueAtPlaceOf`), in floats.
 */

/** A weight (0–1) as 48 bits of fraction in three 16-bit words, the lowest first. */
const words = (weight: number) => {
  const all = Math.round(weight * 2 ** 48);
  return [
    all % 65536,
    Math.floor(all / 65536) % 65536,
    Math.floor(all / 2 ** 32),
  ]
    .map((word) => `${word}u`)
    .join(', ');
};

/**
 * `light_of`: a color's light (Rec. 601) to the float a double's sum
 * rounds to, as the reference has it. An 8-bit photo's slopes are whole
 * and half levels, many of them equal, or right at the least an edge
 * has: a float's own rounding of the sum would say of thousands of them
 * at random which is the steeper, and the median with them (0.02 px at
 * 6.7). So it is summed in whole numbers of 2⁻⁴⁸ levels and rounded once.
 */
const WGSL_LIGHT = /* wgsl */ `
struct Sum { hi: u32, lo: u32 }
fn added(a: Sum, hi: u32, lo: u32) -> Sum {
  let sum = a.lo + lo;
  return Sum(a.hi + hi + select(0u, 1u, sum < lo), sum);
}
// v (0–1023) times a weight, added: v's whole levels, then its fraction's two halves.
fn weighed(a: Sum, v: f32, w: vec3u) -> Sum {
  let whole = floor(v);
  let part = u32((v - whole) * 4294967296.0);
  let x = vec3u(part & 0xffffu, part >> 16u, u32(whole));
  var sum = added(a, x.z * w.z, 0u);
  let c = x.z * w.y;
  sum = added(sum, c >> 16u, c << 16u);
  let d = x.y * w.z;
  sum = added(sum, d >> 16u, d << 16u);
  sum = added(sum, 0u, x.z * w.x);
  sum = added(sum, 0u, x.y * w.y);
  sum = added(sum, 0u, x.x * w.z);
  return added(sum, 0u, ((x.y * w.x) >> 16u) + ((x.x * w.y) >> 16u));
}
fn light_of(c: vec3f) -> f32 {
  // Below black or far past white, where no two are equal: as floats are.
  if (!(all(c >= vec3f(0.0)) && all(c < vec3f(1024.0)))) {
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  }
  var sum = weighed(Sum(0u, 0u), c.r, vec3u(${words(0.299)}));
  sum = weighed(sum, c.g, vec3u(${words(0.587)}));
  sum = weighed(sum, c.b, vec3u(${words(0.114)}));
  // Its first 24 bits, rounded by the next: the float nearest it.
  if (sum.hi == 0u) { return f32(sum.lo) / 281474976710656.0; }
  let up = countLeadingZeros(sum.hi);
  let top = select((sum.hi << up) | (sum.lo >> (32u - up)), sum.hi, up == 0u);
  let kept = (top >> 8u) + ((top >> 7u) & 1u);
  return ldexp(f32(kept), 40 - 48 - i32(up));
}
`;

/** The part of the picture from (`x`, `y`): its light in levels (red), and 1 where it is not opaque (green) when only its `opaque` parts are read. */
const LIGHT: PixelPass = {
  name: 'edge blur: light',
  values: ['x', 'y', 'opaque'],
  code: /* wgsl */ `
${WGSL_LIGHT}
fn pixel(color: vec4f) -> vec4f {
  let c = textureLoad(input, here + vec2u(u32(values.x), u32(values.y)), 0) * 255.0;
  return vec4f(
    light_of(c.rgb),
    select(values.opaque, 0.0, c.a >= 254.5),
    0.0,
    1.0,
  );
}
`,
};

/**
 * Red blurred by a Gaussian one way, edges held. Summed as what each
 * pixel differs from the middle by, so floats keep their precision where
 * the slopes are read from it.
 */
const GAUSSIAN: PixelPass = {
  name: 'edge blur: gaussian',
  values: ['dx', 'dy', 'radius', 'total'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let r = i32(values.radius);
  let step = vec2i(i32(values.dx), i32(values.dy));
  var sum = 0.0;
  for (var k = -r; k <= r; k++) {
    sum += (load_at(input, vec2i(here) + step * k).r - color.r) * table[u32(k + r)];
  }
  return vec4f(color.r * values.total + sum, 0.0, 0.0, 1.0);
}
`,
};

/**
 * Each pixel's slope of the light (red) and of the light blurred (green),
 * the first again where it might be an edge to read (blue: as steep as
 * `least`, and all round it opaque, `near`'s green 0), and which way it
 * slopes most (alpha 1 across). Nothing on the picture's border.
 */
const SLOPES: PixelPass = {
  name: 'edge blur: slopes',
  values: ['least'],
  pictures: ['soft', 'near'],
  code: /* wgsl */ `
fn slope(t: texture_2d<f32>, p: vec2i) -> vec2f {
  return vec2f(
    textureLoad(t, p + vec2i(1, 0), 0).r - textureLoad(t, p - vec2i(1, 0), 0).r,
    textureLoad(t, p + vec2i(0, 1), 0).r - textureLoad(t, p - vec2i(0, 1), 0).r,
  ) * 0.5;
}
fn pixel(color: vec4f) -> vec4f {
  let p = vec2i(here);
  let last = vec2i(textureDimensions(input)) - 1;
  if (any(p < vec2i(1)) || any(p >= last)) { return vec4f(0.0); }
  let g = slope(input, p);
  let size = sqrt(dot(g, g));
  let s = slope(soft, p);
  let used = size >= values.least && textureLoad(near, p, 0).g <= 0.0;
  return vec4f(
    size,
    sqrt(dot(s, s)),
    select(0.0, size, used),
    select(0.0, 1.0, abs(g.x) >= abs(g.y)),
  );
}
`,
};

/** The blur read at each strong edge's middle (red; 0 where there is none), as a Gaussian's σ in pixels. */
const BLURS: PixelPass = {
  name: 'edge blur: blurs',
  values: ['strong', 'sigma', 'most'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let p = vec2i(here);
  let size = vec2i(textureDimensions(input));
  if (any(p < vec2i(2)) || any(p >= size - 2)) { return vec4f(0.0); }
  let own = color.r;
  if (!(color.b > 0.0) || own < values.strong) { return vec4f(0.0); }
  // Only the middle of an edge: no steeper along its slope.
  let along = select(vec2i(0, 1), vec2i(1, 0), color.a > 0.0);
  if (own < textureLoad(input, p - along, 0).r || own < textureLoad(input, p + along, 0).r) {
    return vec4f(0.0);
  }
  let softer = max(color.g, 1e-6);
  // σ0 / √(ratio² − 1), the ratio of the slopes, without rounding it first.
  if (own <= softer * 1.0001) { return vec4f(values.most, 0.0, 0.0, 1.0); }
  let blur = values.sigma * softer / sqrt((own - softer) * (own + softer));
  return vec4f(min(values.most, blur), 0.0, 0.0, 1.0);
}
`,
};

/** `light`'s red blurred by a true Gaussian of `sigma` (`gaussianPlane`): a new picture. */
function gaussianOf(device: GPUDevice, light: Picture, sigma: number) {
  const { kernel, radius } = gaussianKernel(sigma);
  const total = kernel.reduce((sum, weight) => sum + weight, 0);
  const one = (from: Picture, dx: number, dy: number) =>
    runPixelPass(device, GAUSSIAN, from, { dx, dy, radius, total }, kernel);
  const across = one(light, 1, 0);
  const out = one(across, 0, 1);
  closePicture(device, across);
  return out;
}

/** `edgeBlur`'s reading blurring once more by `sigma`: null with too few strong edges. */
async function blurAt(
  device: GPUDevice,
  light: Picture,
  opaque: boolean,
  sigma: number,
): Promise<number | null> {
  const soft = gaussianOf(device, light, sigma);
  // Above 0 where any pixel within reach is not opaque (sums are exact).
  const near = opaque ? boxMeanPicture(device, light, readReach(sigma)) : light;
  const slopes = runPixelPass(
    device,
    SLOPES,
    light,
    { least: LEAST_SLOPE },
    { pictures: { soft, near } },
  );
  closePicture(device, soft);
  if (near !== light) closePicture(device, near);
  try {
    const steep = await valueAtPlaceOf(device, slopes, 'b', (count) =>
      count < MIN_EDGES ? null : steepestPlace(count),
    );
    if (steep === null) return null;
    const blurs = runPixelPass(device, BLURS, slopes, {
      strong: strongEdge(steep),
      sigma,
      most: MOST_BLUR,
    });
    try {
      return await valueAtPlaceOf(device, blurs, 'r', (count) =>
        count < MIN_EDGES ? null : Math.floor(count / 2),
      );
    } finally {
      closePicture(device, blurs);
    }
  } finally {
    closePicture(device, slopes);
  }
}

/**
 * How blurred the edges in `box` of `picture` are, as a Gaussian's σ in
 * pixels; with `opaque`, read only where the picture is opaque as far
 * round as the reading looks. Null with too few strong edges
 * (`edgeBlur`).
 */
export async function edgeBlurOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
  opaque: boolean,
): Promise<number | null> {
  const light = runPixelPass(
    device,
    LIGHT,
    picture,
    { x: box.x, y: box.y, opaque: opaque ? 1 : 0 },
    { width: box.width, height: box.height },
  );
  try {
    const first = await blurAt(device, light, opaque, FIRST_READ);
    if (first === null) return null;
    return await blurAt(device, light, opaque, secondRead(first));
  } finally {
    closePicture(device, light);
  }
}
