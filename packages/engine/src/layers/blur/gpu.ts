import type { Iris } from '../../filters/aperture';
import { depthBlurMask } from '../../filters/blur-gallery';
import {
  lensBlur,
  motionSteps,
  type SmearStep,
  spinSteps,
  zoomSteps,
} from '../../filters/blurs';
import { pathBlur } from '../../filters/path-blur';
import { cachedDepth } from '../../render/depth';
import {
  blurPicture,
  boxMeanPicture,
  premultiplied,
} from '../../render/gpu/blur';
import { selfGuidedPicture } from '../../render/gpu/guided';
import { modelViewOf } from '../../render/gpu/model-input';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import { onPlanes } from '../../render/gpu/planes';
import { regionPicture } from '../../render/gpu/region';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import { smearPicture } from '../../render/gpu/smear';
import { runSumPass } from '../../render/gpu/sum';
import type { PropsOf } from '../../schema';
import type { blur } from './spec';

/*
 * Worker only. The blurs on the GPU (`render.ts` says what each is), at
 * full size and in floats on premultiplied color. Lens and path blur
 * still work on the CPU, in floats (`onPlanes`); by depth mixes lens
 * blurs by the depth model's map of the picture in 8 bits (a model's
 * input, `modelViewOf`).
 */

type Props = PropsOf<typeof blur.props>;

/** Photoshop's Smart Blur (`smartBlur`), straight color in and out. */
const SMART: PixelPass = {
  name: 'smart blur',
  values: ['radius', 'step', 'limit', 'mode'],
  code: /* wgsl */ `
fn lum(c: vec4f) -> f32 {
  return select(0.0, gray601_of(c.rgb), c.a > 0.0);
}
fn pixel(color: vec4f) -> vec4f {
  let size = vec2i(textureDimensions(input));
  let at = vec2i(here);
  let own = lum(color);
  if (values.mode > 0.0) {
    var edge = false;
    for (var k = 0; k < 4; k++) {
      let d = select(select(vec2i(0, -1), vec2i(-1, 0), k == 2), select(vec2i(0, 1), vec2i(1, 0), k == 0), k < 2);
      let n = at + d;
      if (any(n < vec2i(0)) || any(n >= size)) { continue; }
      if (abs(lum(textureLoad(input, vec2u(n), 0)) - own) > values.limit) { edge = true; }
    }
    if (values.mode == 1.0) {
      return vec4f(vec3f(select(0.0, 1.0, edge)), color.a);
    }
    if (edge) { return vec4f(vec3f(1.0), color.a); }
  }
  let r = i32(values.radius);
  let step = i32(values.step);
  var sum = vec4f(0.0);
  for (var dy = -r; dy <= r; dy += step) {
    let y = at.y + dy;
    if (y < 0 || y >= size.y) { continue; }
    for (var dx = -r; dx <= r; dx += step) {
      let x = at.x + dx;
      if (x < 0 || x >= size.x) { continue; }
      let c = textureLoad(input, vec2u(u32(x), u32(y)), 0);
      if (abs(lum(c) - own) > values.limit) { continue; }
      sum += vec4f(c.rgb * c.a, c.a);
    }
  }
  if (sum.a <= 0.0) { return color; }
  return vec4f(sum.rgb / sum.a, color.a);
}
`,
};

/** Smart Blur's sample spacing for its quality (`SMART_SAMPLES`). */
const SMART_SAMPLES: Record<string, number> = { low: 3, medium: 5, high: 8 };
const SMART_MODES: Record<string, number> = { normal: 0, edges: 1, overlay: 2 };

/** Every pixel the picture's average color, its own alpha kept. */
const AVERAGE: PixelPass = {
  name: 'average',
  values: ['r', 'g', 'b'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.a <= 0.0) { return vec4f(0.0); }
  return vec4f(values.r, values.g, values.b, color.a);
}
`,
};

/**
 * Tilt-shift, iris and field: each pixel between the two of five copies
 * (sharp, then blurred to a quarter … all of the strength) its blur falls
 * between (`tiltShiftMask`, `irisMask`, `fieldMask`, `mixByMask`). The
 * field's pins are in the table: x and y in pixels and the blur, 0–1.
 * By depth (method 3), the table is each pixel's blur, 0–1, `cols` wide.
 */
const GALLERY: PixelPass = {
  name: 'blur gallery',
  values: [
    'method',
    'cx',
    'cy',
    'sharp',
    'fade',
    'cos',
    'sin',
    'wide',
    'pins',
    'near',
    'cols',
  ],
  table: true,
  pictures: ['l1', 'l2', 'l3', 'l4'],
  code: /* wgsl */ `
fn ease(t: f32) -> f32 { return t * t * (3.0 - 2.0 * t); }
fn blurred_by() -> f32 {
  if (values.method == 3.0) { return table[here.y * u32(values.cols) + here.x]; }
  let p = vec2f(here) + 0.5;
  if (values.method == 2.0) {
    let count = u32(values.pins);
    if (count == 0u) { return 0.0; }
    var sum = 0.0;
    var weights = 0.0;
    for (var k = 0u; k < count; k++) {
      let d = p - vec2f(table[k * 3u], table[k * 3u + 1u]);
      let w = 1.0 / max(values.near, dot(d, d));
      sum += table[k * 3u + 2u] * w;
      weights += w;
    }
    return sum / weights;
  }
  let d = p - vec2f(values.cx, values.cy);
  var off: f32;
  if (values.method == 0.0) {
    off = abs(d.x * -values.sin + d.y * values.cos);
  } else {
    let u = (d.x * values.cos + d.y * values.sin) / values.wide;
    let v = (-d.x * values.sin + d.y * values.cos) * values.wide;
    off = length(vec2f(u, v));
  }
  return ease(clamp((off - values.sharp) / values.fade, 0.0, 1.0));
}
fn level(k: u32, sharp: vec4f) -> vec4f {
  switch k {
    case 0u: { return sharp; }
    case 1u: { return textureLoad(l1, here, 0); }
    case 2u: { return textureLoad(l2, here, 0); }
    case 3u: { return textureLoad(l3, here, 0); }
    default: { return textureLoad(l4, here, 0); }
  }
}
fn pixel(color: vec4f) -> vec4f {
  let at = clamp(blurred_by() * 4.0, 0.0, 4.0);
  let lo = min(3u, u32(floor(at)));
  return mix(level(lo, color), level(lo + 1u, color), at - f32(lo));
}
`,
};

/** Copies blurred to a quarter, half, three quarters and all of the strength. */
const GALLERY_LEVELS = 4;
const GALLERY_METHODS: Record<string, number> = {
  'tilt-shift': 0,
  iris: 1,
  field: 2,
};

function gallery(device: GPUDevice, input: Picture, props: Props): Picture {
  const { width, height } = input;
  const short = Math.min(width, height);
  const radius = (short * props.radius) / 100;
  const levels = Array.from({ length: GALLERY_LEVELS }, (_, k) =>
    blurPicture(device, input, (radius * (k + 1)) / GALLERY_LEVELS),
  );
  const rad = (props.angle * Math.PI) / 180;
  const pins = props.method === 'field' ? props.pins : [];
  const table = new Float32Array(Math.max(3, pins.length * 3));
  pins.forEach((pin, k) => {
    table.set([pin.x * width, pin.y * height, pin.blur / 100], k * 3);
  });
  const out = runPixelPass(
    device,
    GALLERY,
    input,
    {
      method: GALLERY_METHODS[props.method],
      cx: (width * props.centerX) / 100,
      cy: (height * props.centerY) / 100,
      sharp: (short * props.focus) / 100,
      fade: Math.max(1e-6, (short * props.fade) / 100),
      cos: Math.cos(rad),
      sin: Math.sin(rad),
      wide: Math.sqrt(Math.max(0.01, props.stretch / 100)),
      pins: pins.length,
      near: (short * 0.002) ** 2,
      cols: width,
    },
    {
      table,
      pictures: Object.fromEntries(levels.map((l, k) => [`l${k + 1}`, l])),
    },
  );
  for (const level of levels) if (level !== input) closePicture(device, level);
  return out;
}

/**
 * Lens Blur by depth: copies lens-blurred to a quarter, half, three
 * quarters and all of the strength (in light, on the CPU as `lens` is),
 * mixed by how far each pixel's depth is from the focal depth
 * (`depthBlurMask`), as the 8-bit engine's `blurByDepth`.
 */
async function byDepth(
  device: GPUDevice,
  input: Picture,
  props: Props,
  { status, scale }: GpuContext,
): Promise<Picture> {
  const { width, height } = input;
  const view = await modelViewOf(device, input);
  let depth: Awaited<ReturnType<typeof cachedDepth>>;
  try {
    depth = await cachedDepth(view, status);
  } finally {
    view.close();
  }
  status('Blurring by depth…');
  const radius = (Math.min(width, height) * props.radius) / 100;
  const levels: Picture[] = [];
  try {
    for (let k = 1; k <= GALLERY_LEVELS; k++) {
      levels.push(
        await onPlanes(
          device,
          input,
          (planes) =>
            lensBlur(
              planes,
              (radius * k) / GALLERY_LEVELS,
              props.highlights,
              props.highlightLevel,
              irisOf(props),
              scale,
            ),
          true,
        ),
      );
    }
    const mask = depthBlurMask(depth, width, height, {
      focus: props.focalDepth,
      range: props.depthRange,
      fade: props.depthFade,
    });
    return runPixelPass(
      device,
      GALLERY,
      input,
      {
        method: 3,
        cx: 0,
        cy: 0,
        sharp: 0,
        fade: 1,
        cos: 1,
        sin: 0,
        wide: 1,
        pins: 0,
        near: 1,
        cols: width,
      },
      {
        table: mask,
        pictures: Object.fromEntries(levels.map((l, k) => [`l${k + 1}`, l])),
      },
    );
  } finally {
    for (const level of levels) closePicture(device, level);
  }
}

/** The lens blur's iris, as the layer's values say it. */
const irisOf = (props: Props): Iris => ({
  blades: Number(props.blades),
  curvature: props.curvature,
  rotation: props.rotation,
  bokeh: props.bokeh,
});

async function blurred(
  input: Picture,
  props: Props,
  context: GpuContext,
): Promise<Picture> {
  const { device } = context;
  const { width, height } = input;
  const short = Math.min(width, height);
  const radius = (short * props.radius) / 100;
  const cx = (width * props.centerX) / 100;
  const cy = (height * props.centerY) / 100;
  const smear = (steps: SmearStep[]) =>
    steps.length
      ? premultiplied(device, input, (colors) =>
          smearPicture(device, colors, steps),
        )
      : input;
  switch (props.method) {
    case 'box':
      return premultiplied(device, input, (colors) =>
        boxMeanPicture(device, colors, Math.max(1, Math.round(radius))),
      );
    case 'motion':
      return smear(motionSteps(props.angle, (short * props.distance) / 100));
    case 'spin':
      return smear(spinSteps(width, height, cx, cy, props.spin));
    case 'zoom':
      return smear(zoomSteps(width, height, cx, cy, 1 + props.zoom / 100));
    case 'surface':
      return premultiplied(device, input, (colors) =>
        selfGuidedPicture(
          device,
          colors,
          Math.max(1, Math.round(radius)),
          (Math.max(1, props.edges) / 255) ** 2,
        ),
      );
    case 'smart': {
      const r = Math.max(1, Math.round(radius));
      return runPixelPass(device, SMART, input, {
        radius: r,
        step: Math.max(1, Math.round(r / SMART_SAMPLES[props.smartQuality])),
        limit: Math.max(0.1, props.smartThreshold) / 100,
        mode: SMART_MODES[props.smartMode] ?? 0,
      });
    }
    case 'average': {
      const [r, g, b, weight] = await runSumPass(
        device,
        {
          name: 'average sums',
          code: 'fn value(c: vec4f) -> vec4f { return vec4f(c.rgb * c.a, c.a); }',
        },
        input,
      );
      if (weight <= 0) return input;
      return runPixelPass(device, AVERAGE, input, {
        r: r / weight,
        g: g / weight,
        b: b / weight,
      });
    }
    case 'lens':
      // A lens mixes light as light does.
      return onPlanes(
        device,
        input,
        (planes) =>
          lensBlur(
            planes,
            radius,
            props.highlights,
            props.highlightLevel,
            irisOf(props),
            context.scale,
          ),
        true,
      );
    case 'path':
      return onPlanes(device, input, (planes) =>
        pathBlur(
          planes,
          props.path,
          (short * props.distance) / 100,
          props.centered,
        ),
      );
    case 'tilt-shift':
    case 'iris':
    case 'field':
      return gallery(device, input, props);
    case 'depth':
      return byDepth(device, input, props, context);
    default:
      return blurPicture(device, input, radius);
  }
}

export const gpuBlur: GpuRenderer<typeof blur.props> = async (
  input,
  props,
  context,
) => {
  const effected = await blurred(input, props, context);
  const out = regionPicture(context.device, input, effected, props);
  if (out !== effected && effected !== input) {
    closePicture(context.device, effected);
  }
  return out;
};
