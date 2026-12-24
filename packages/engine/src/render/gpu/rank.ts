import { medianNetwork } from './median-network';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';
import { histogramRank, STEPS } from './rank-histogram';

/*
 * Worker only. A rank filter on the GPU (`filters/stylize.ts`'s
 * `rankFilter`): each channel the value of a given rank in the square
 * `radius` pixels round each pixel, edges held. The minimum and maximum
 * are separable (a line across, then down). In a 3 × 3 window each pixel
 * picks its value out exactly. In a larger one values are counted in steps
 * of a sixteenth of a level: a 5 × 5 window's median by comparisons
 * (`medianPass`), any other rank by histograms (`rank-histogram.ts`).
 * Values past 0–1 are ranked as they are.
 */

/** The minimum or maximum along a line, rows or columns, edges held. */
const LINE: PixelPass = {
  name: 'rank line',
  values: ['radius', 'across', 'most'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let r = i32(values.radius);
  let step = select(vec2i(0, 1), vec2i(1, 0), values.across == 1.0);
  var m = color.rgb;
  for (var d = -r; d <= r; d++) {
    let c = load_at(input, vec2i(here) + step * d).rgb;
    m = select(min(m, c), max(m, c), values.most == 1.0);
  }
  return vec4f(m, color.a);
}
`,
};

/** Largest radius picked out directly, value by value. */
const SMALL = 1;

/**
 * A small window's rank, exactly: each channel the window's value with
 * at most \`goal\` values below it and more than \`goal\` at or below it.
 */
const PICKED: PixelPass = {
  name: 'rank picked',
  values: ['radius', 'goal'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let r = i32(values.radius);
  let goal = u32(values.goal);
  var window: array<vec3f, ${(2 * SMALL + 1) ** 2}>;
  var n = 0u;
  for (var dy = -r; dy <= r; dy++) {
    for (var dx = -r; dx <= r; dx++) {
      window[n] = load_at(input, vec2i(here) + vec2i(dx, dy)).rgb;
      n++;
    }
  }
  var out = color.rgb;
  for (var c = 0u; c < 3u; c++) {
    for (var i = 0u; i < n; i++) {
      let v = window[i][c];
      var below = 0u;
      var same = 0u;
      for (var j = 0u; j < n; j++) {
        let w = window[j][c];
        below += select(0u, 1u, w < v);
        same += select(0u, 1u, w == v);
      }
      if (below <= goal && goal < below + same) {
        out[c] = v;
        break;
      }
    }
  }
  return vec4f(out, color.a);
}
`,
};

/**
 * The median of a window `r` px round each pixel by comparisons alone
 * (`median-network.ts`), three channels at once, in the steps the
 * histogram counts: a window of 5 × 5 is quicker so whatever is in it.
 * Whole numbers throughout, so −0 comes out as the histogram's 0 does.
 */
export function medianPass(r: number): PixelPass {
  const side = 2 * r + 1;
  const steps = medianNetwork(side * side).map((step) =>
    'load' in step
      ? `v${step.place} = steps_at(${(step.load % side) - r}, ${Math.floor(step.load / side) - r});`
      : `t = min(v${step.low}, v${step.high}); v${step.high} = max(v${step.low}, v${step.high}); v${step.low} = t;`,
  );
  const places = Array.from({ length: (side * side + 1) / 2 + 1 }, (_, i) => i);
  return {
    name: `rank network ${side}`,
    values: [],
    code: /* wgsl */ `
fn steps_at(dx: i32, dy: i32) -> vec3i {
  let v = load_at(input, vec2i(here) + vec2i(dx, dy)).rgb;
  return vec3i(round(clamp(v * ${STEPS}.0, vec3f(-2e9), vec3f(2e9))));
}
fn pixel(color: vec4f) -> vec4f {
  var t: vec3i;
  ${places.map((i) => `var v${i}: vec3i;`).join(' ')}
  ${steps.join('\n  ')}
  return vec4f(vec3f(v1) / ${STEPS}.0, color.a);
}
`,
  };
}

/** The largest radius whose median is found so; past it the histogram is quicker. */
const NETWORK = 2;

/**
 * Each channel of `picture` the value of rank `rank` (0 the minimum, 0.5
 * the median, 1 the maximum) in the square `radius` pixels round each
 * pixel (at least 1, rounded), edges held; alpha kept. A new picture.
 */
export async function rankPicture(
  device: GPUDevice,
  picture: Picture,
  radius: number,
  rank: number,
): Promise<Picture> {
  const r = Math.max(1, Math.round(radius));
  const side = 2 * r + 1;
  const target = Math.min(side * side - 1, Math.floor(rank * side * side));
  if (target === 0 || target === side * side - 1) {
    const most = target === 0 ? 0 : 1;
    const across = runPixelPass(device, LINE, picture, {
      radius: r,
      across: 1,
      most,
    });
    const out = runPixelPass(device, LINE, across, {
      radius: r,
      across: 0,
      most,
    });
    closePicture(device, across);
    return out;
  }
  if (r <= SMALL) {
    return runPixelPass(device, PICKED, picture, { radius: r, goal: target });
  }
  if (r <= NETWORK && target === (side * side - 1) / 2) {
    return runPixelPass(device, medianPass(r), picture, {});
  }
  return histogramRank(device, picture, r, target);
}
