import { applyPresence } from '../../adjust/presence';
import {
  rgbOfHex,
  toLinear,
  toLinearSigned,
  toSrgb,
  toSrgbSigned,
} from '../../core/color/color-space';
import { noiseRamp } from '../../core/paint/noise-gradient';
import { type ColorStop, gradientStops } from '../../core/paint/paint-geometry';
import { type PatternName, patternTile } from '../../core/paint/pattern';
import type { PathData } from '../../core/path/vector-path';
import { boxBlur } from '../../core/pixels/box-blur';
import type { Stroke } from '../../core/types';
import type { Iris } from '../../filters/aperture';
import { depthBlurMask } from '../../filters/blur-gallery';
import {
  averageBlur,
  boxBlurPlanes,
  lensBlur,
  motionBlur,
  smartBlur,
  spinBlur,
  surfaceBlur,
  zoomBlur,
} from '../../filters/blurs';
import {
  COLORIZE_SIDE,
  type ColorizeSettings,
  colorizeGrids,
  colorizeLinear,
  gridAt,
  squeezed,
} from '../../filters/colorize';
import { deblurCorrection } from '../../filters/deblur';
import { sharpenPixels } from '../../filters/detail';
import { convolveInto, readKernel } from '../../filters/displace';
import { type GalleryEffect, galleryEffect } from '../../filters/gallery';
import { grainLevels } from '../../filters/grain';
import { pathBlur } from '../../filters/path-blur';
import type { Planes } from '../../filters/planes';
import { gallerySettings } from '../../layers/gallery/settings';
import { gradientLayerField } from '../../layers/gradient/field';
import { noiseGradientOf } from '../../layers/noise-gradient';
import { areaGains, endShift, toneWidth } from '../../layers/tone/curves';
import { clipBox } from '../../retouch/pixels';
import { strokeBounds } from '../../retouch/strokes';
import { type ToneMode, type ToneRange, toneBrush } from '../../retouch/tone';
import { patternPlace } from '../../style/paint';
import { exactBlur } from '../exact';
import { CURVE_SAMPLES } from '../gpu/tables';
import { cachedDepth } from '../models/depth';
import { strokeCoverage } from '../strokes/retouch';
import { exactGradient, exactPattern, over } from '../style-exact';

/*
 * The layers that read neighbouring pixels, worked out exactly in floats
 * on the CPU from the same pure functions the 8-bit engine uses: what the
 * GPU engine must give where the 8-bit result is wrong
 * (docs/high-bit-pipeline.md §7). Each takes the layer's settings and the
 * picture as straight RGBA floats, 0–1, and gives the result the same way;
 * `scale` is a preview's (below 1: the picture that much smaller, sizes in
 * pixels with it). Slow; for checks only.
 */

type Props = Record<string, unknown>;
type Picture<Made = Float32Array> = (
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  other: unknown,
  scale: number,
) => Made;
/** A picture a model has a say in. */
type AskedPicture = Picture<Float32Array | Promise<Float32Array>>;

const n = (props: Props, name: string) => Number(props[name]);

/** Straight RGBA floats (0–1) as premultiplied planes (0–255), and back. */
export function planesOfFloats(
  floats: Float32Array,
  width: number,
  height: number,
): Planes {
  const data = new Float32Array(floats.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = floats[i + 3];
    for (let c = 0; c < 3; c++) data[i + c] = floats[i + c] * 255 * a;
    data[i + 3] = a * 255;
  }
  return { width, height, data };
}
export function floatsOfPlanes({ data }: Planes): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    out[i + 3] = a / 255;
    if (a > 0) for (let c = 0; c < 3; c++) out[i + c] = data[i + c] / a;
  }
  return out;
}

/** The picture's mean over each pixel of a `w` × `h` copy (premultiplied). */
export function exactShrink(
  source: Float32Array,
  width: number,
  height: number,
  w: number,
  h: number,
): Float32Array {
  const out = new Float32Array(w * h * 4);
  const kx = width / w;
  const ky = height / h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0];
      for (let sy = Math.floor(y * ky); sy < (y + 1) * ky; sy++) {
        const cover = Math.min((y + 1) * ky, sy + 1) - Math.max(y * ky, sy);
        for (let sx = Math.floor(x * kx); sx < (x + 1) * kx; sx++) {
          const k =
            cover * (Math.min((x + 1) * kx, sx + 1) - Math.max(x * kx, sx));
          const i =
            (Math.min(height - 1, sy) * width + Math.min(width - 1, sx)) * 4;
          const a = source[i + 3];
          for (let c = 0; c < 3; c++) sum[c] += source[i + c] * a * k;
          sum[3] += a * k;
        }
      }
      const o = (y * w + x) * 4;
      const a = sum[3] / (kx * ky);
      out[o + 3] = a;
      for (let c = 0; c < 3; c++) {
        out[o + c] = a > 0 ? sum[c] / (kx * ky) / a : 0;
      }
    }
  }
  return out;
}

const luma = (f: ArrayLike<number>, i: number) =>
  0.2126 * f[i] + 0.7152 * f[i + 1] + 0.0722 * f[i + 2];

/** The picture lens-blurred, in light: what `lens` and each copy of `depth` is. */
export function exactLens(
  props: Props,
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
  scale: number,
): Float32Array {
  const light = source.map((v, i) => (i % 4 === 3 ? v : toLinearSigned(v)));
  const out = floatsOfPlanes(
    lensBlur(
      planesOfFloats(light, width, height),
      radius,
      n(props, 'highlights'),
      n(props, 'highlightLevel'),
      {
        blades: n(props, 'blades'),
        curvature: n(props, 'curvature'),
        rotation: n(props, 'rotation'),
        bokeh: props.bokeh as Iris['bokeh'],
      },
      scale,
    ),
  );
  return out.map((v, i) => (i % 4 === 3 ? v : toSrgbSigned(v)));
}

/** The depth model's map of the picture, as it is given it: in 8 bits. */
export async function depthOfFloats(
  source: Float32Array,
  width: number,
  height: number,
) {
  const bytes = Uint8ClampedArray.from(source, (v) => v * 255);
  const view = await createImageBitmap(new ImageData(bytes, width, height), {
    premultiplyAlpha: 'none',
  });
  try {
    return await cachedDepth(view, () => {});
  } finally {
    view.close();
  }
}

/** Lens by depth: each pixel between the two of its four lens blurs (and itself) its depth falls between, in straight color. */
const lensByDepth: AskedPicture = async (
  props,
  source,
  width,
  height,
  _other,
  scale,
) => {
  const radius = (Math.min(width, height) * n(props, 'radius')) / 100;
  const levels = [source];
  for (let k = 1; k <= 4; k++) {
    levels.push(
      exactLens(props, source, width, height, (radius * k) / 4, scale),
    );
  }
  const mask = depthBlurMask(
    await depthOfFloats(source, width, height),
    width,
    height,
    {
      focus: n(props, 'focalDepth'),
      range: n(props, 'depthRange'),
      fade: n(props, 'depthFade'),
    },
  );
  const out = new Float32Array(source.length);
  for (let i = 0; i < out.length; i++) {
    const at = mask[i >> 2] * 4;
    const lo = Math.min(3, Math.floor(at));
    const t = at - lo;
    out[i] = levels[lo][i] * (1 - t) + levels[lo + 1][i] * t;
  }
  return out;
};

const blur: AskedPicture = (props, source, width, height, other, scale) => {
  const short = Math.min(width, height);
  const radius = (short * n(props, 'radius')) / 100;
  const cx = (width * n(props, 'centerX')) / 100;
  const cy = (height * n(props, 'centerY')) / 100;
  const planes = planesOfFloats(source, width, height);
  switch (props.method) {
    case 'box':
      return floatsOfPlanes(boxBlurPlanes(planes, radius));
    case 'motion':
      return floatsOfPlanes(
        motionBlur(
          planes,
          n(props, 'angle'),
          (short * n(props, 'distance')) / 100,
        ),
      );
    case 'spin':
      return floatsOfPlanes(spinBlur(planes, cx, cy, n(props, 'spin')));
    case 'zoom':
      return floatsOfPlanes(
        zoomBlur(planes, cx, cy, 1 + n(props, 'zoom') / 100),
      );
    case 'surface':
      return floatsOfPlanes(surfaceBlur(planes, radius, n(props, 'edges')));
    case 'smart':
      return floatsOfPlanes(
        smartBlur(
          planes,
          radius,
          n(props, 'smartThreshold'),
          props.smartQuality as 'low' | 'medium' | 'high',
          props.smartMode as 'normal' | 'edges' | 'overlay',
        ),
      );
    case 'average':
      return floatsOfPlanes(averageBlur(planes));
    case 'lens':
      return exactLens(props, source, width, height, radius, scale);
    case 'depth':
      return lensByDepth(props, source, width, height, other, scale);
    case 'path':
      return floatsOfPlanes(
        pathBlur(
          planes,
          props.path as PathData,
          (short * n(props, 'distance')) / 100,
          props.centered as boolean,
        ),
      );
    default:
      return exactBlur(source, width, height, radius);
  }
};

/** The Custom filter on unrounded levels: the same sum (`convolveInto`), nothing clipped. */
const custom: Picture = (props, source, width, height) => {
  const kernel = readKernel(String(props.kernel));
  if (!kernel) return source;
  const levels = source.map((v) => v * 255);
  const out = convolveInto(
    { data: levels, width, height },
    kernel,
    n(props, 'scale'),
    n(props, 'offset'),
    Float32Array.from(levels),
  );
  return out.map((v, i) => (i % 4 === 3 ? source[i] : v / 255));
};

const sharpen: Picture = (props, source, width, height, _other, scale) => {
  const reach = n(props, 'radius') * scale;
  const data = source.map((v) => v * 255);
  const soft =
    props.remove === 'lens' || props.remove === 'motion'
      ? deblurredSoft(source, width, height, props, reach)
      : exactBlur(source, width, height, reach).map((v) => v * 255);
  sharpenPixels(data, soft, width, height, {
    ...(props as unknown as Parameters<typeof sharpenPixels>[4]),
    reach,
  });
  return data.map((v) => v / 255);
};

/** Removing a lens or motion blur: the picture (levels) less what deconvolving its brightness adds, on the CPU. */
function deblurredSoft(
  source: Float32Array,
  width: number,
  height: number,
  props: Props,
  reach: number,
): Float32Array {
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) {
    const i = p * 4;
    light[p] =
      (0.299 * source[i] + 0.587 * source[i + 1] + 0.114 * source[i + 2]) * 255;
  }
  const correction = deblurCorrection(
    light,
    width,
    height,
    props.remove === 'motion'
      ? { kind: 'motion', length: reach * 2, angle: n(props, 'angle') }
      : { kind: 'lens', radius: reach },
  );
  const soft = source.map((v) => v * 255);
  for (let p = 0; p < light.length; p++) {
    for (let c = 0; c < 3; c++) soft[p * 4 + c] -= correction[p];
  }
  return soft;
}

const sketch: Picture = (props, source, width, height) => {
  const count = width * height;
  const inverted = Float32Array.from(
    { length: count },
    (_, p) => 1 - luma(source, p * 4),
  );
  boxBlur(
    inverted,
    width,
    height,
    (Math.min(width, height) * n(props, 'detail')) / 100,
    1,
  );
  const gamma = 1 + (n(props, 'darkness') / 100) * 2;
  const out = new Float32Array(source.length);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    const b = inverted[p];
    const gray = luma(source, i);
    const dodge = b >= 1 ? 1 : Math.min(1, gray / (1 - b));
    const line = Math.sign(dodge) * Math.abs(dodge) ** gamma;
    for (let c = 0; c < 3; c++) {
      out[i + c] = props.color
        ? 1 - (1 - source[i + c]) * (1 - line) * 0.9
        : line;
    }
    out[i + 3] = source[i + 3];
  }
  return out;
};

const tone: Picture = (props, source, width, height) => {
  const shadows = n(props, 'shadows') / 100;
  const highlights = n(props, 'highlights') / 100;
  const whites = n(props, 'whites') / 100;
  const blacks = n(props, 'blacks') / 100;
  const local = shadows !== 0 || highlights !== 0;
  const area = exactBlur(
    source,
    width,
    height,
    (n(props, 'radius') / 100) * Math.max(width, height),
  );
  const gains = areaGains(
    shadows,
    highlights,
    toneWidth(n(props, 'shadowsTone')),
    toneWidth(n(props, 'highlightsTone')),
    CURVE_SAMPLES,
  );
  const last = CURVE_SAMPLES - 1;
  const out = new Float32Array(source.length);
  for (let i = 0; i < source.length; i += 4) {
    let rgb = [source[i], source[i + 1], source[i + 2]];
    if (local) {
      const at = Math.min(1, Math.max(0, luma(area, i))) * last;
      const k = Math.min(last - 1, Math.floor(at));
      const gain = gains[k] + (gains[k + 1] - gains[k]) * (at - k);
      rgb = rgb.map((v) => v * gain);
    }
    if (whites || blacks) {
      const l = luma(rgb, 0);
      const shift = endShift(whites, blacks, Math.min(1, Math.max(0, l)));
      const scaled = l > 0 ? Math.min(1, (l * 255) / 64) : 0;
      const gain = scaled ? (l + shift) / l : 1;
      rgb = rgb.map((v) => scaled * v * gain + (1 - scaled) * (v + shift));
    }
    out.set(rgb, i);
    out[i + 3] = source[i + 3];
  }
  return out;
};

const presence: Picture = (props, source, width, height) => {
  const data = source.map((v) => v * 255);
  applyPresence(data, width, height, {
    texture: n(props, 'texture'),
    clarity: n(props, 'clarity'),
    dehaze: n(props, 'dehaze'),
  });
  return data.map((v) => v / 255);
};

/** Mosaic: each block the mean of what it covers, in `levels` steps. */
const pixelate: Picture = (props, source, width, height) => {
  const block = Math.max(1, (Math.max(width, height) * n(props, 'size')) / 100);
  const w = Math.max(1, Math.round(width / block));
  const h = Math.max(1, Math.round(height / block));
  const small = exactShrink(source, width, height, w, h);
  const levels = n(props, 'levels');
  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.floor(((y + 0.5) * h) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(w - 1, Math.floor(((x + 0.5) * w) / width));
      const c = Array.from(
        small.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4),
      );
      if (levels >= 2) {
        for (let k = 0; k < 3; k++) {
          c[k] = Math.round(c[k] * (levels - 1)) / (levels - 1);
        }
      }
      out.set(c, (y * width + x) * 4);
    }
  }
  return out;
};

/**
 * The Filter Gallery in floats: the effect on levels (0–255) as the GPU
 * engine works it, the same function the 8-bit engine rounds at each
 * stage (`galleryEffect`); Paper Cutout's median exact (the window put in
 * order), where the GPU ranks by sixteenths of a level.
 */
export const exactGallery: Picture = (
  props,
  source,
  width,
  height,
  _other,
  scale,
) => {
  const levels = source.map((v) => v * 255);
  const out = galleryEffect(
    { data: levels, width, height },
    props.effect as GalleryEffect,
    gallerySettings(props as never, scale),
  );
  return out.map((v, i) => (i % 4 === 3 ? source[i] : v / 255));
};

/** Halftone: the canvas's own loop over the turned grid, each dot drawn soft over its last pixel. */
const halftone: Picture = (props, source, width, height) => {
  const step = Math.max(2, (Math.min(width, height) * n(props, 'size')) / 100);
  const sw = Math.ceil(width / step);
  const sh = Math.ceil(height / step);
  const small = exactShrink(source, width, height, sw, sh);
  const c = n(props, 'contrast') * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const darkness = (x: number, y: number) => {
    const sx = Math.min(sw - 1, Math.max(0, Math.floor(x / step)));
    const sy = Math.min(sh - 1, Math.max(0, Math.floor(y / step)));
    const l = luma(small, (sy * sw + sx) * 4) * 255;
    return 1 - Math.min(255, Math.max(0, factor * (l - 128) + 128)) / 255;
  };
  const bare = new Float32Array(width * height).fill(1);
  const theta = (n(props, 'angle') * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const reach = Math.hypot(width, height);
  const most = (step / 2) * Math.SQRT2;
  const count = Math.ceil(reach / step);
  for (let j = 0; j < count; j++) {
    for (let i = 0; i < count; i++) {
      const u = -reach / 2 + i * step;
      const v = -reach / 2 + j * step;
      const x = width / 2 + u * cos - v * sin;
      const y = height / 2 + u * sin + v * cos;
      if (x < -step || y < -step || x > width + step || y > height + step) {
        continue;
      }
      const r = most * Math.sqrt(darkness(x, y));
      if (r < 0.3) continue;
      const top = Math.max(0, Math.floor(y - r - 1));
      const left = Math.max(0, Math.floor(x - r - 1));
      for (let py = top; py < Math.min(height, y + r + 1); py++) {
        for (let px = left; px < Math.min(width, x + r + 1); px++) {
          const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
          bare[py * width + px] *= 1 - Math.min(1, Math.max(0, r - d + 0.5));
        }
      }
    }
  }
  const ink = rgbOfHex(String(props.ink)).map((v) => v / 255);
  const paperColor = String(props.paper);
  const paper =
    paperColor === 'transparent'
      ? [0, 0, 0, 0]
      : [
          ...rgbOfHex(paperColor).map((v) => v / 255),
          paperColor.length === 9
            ? Number.parseInt(paperColor.slice(7, 9), 16) / 255
            : 1,
        ];
  const out = new Float32Array(source.length);
  for (let p = 0; p < width * height; p++) {
    const k = 1 - bare[p];
    const a = k + paper[3] * (1 - k);
    if (a <= 0) continue;
    for (let ch = 0; ch < 3; ch++) {
      out[p * 4 + ch] = (ink[ch] * k + paper[ch] * paper[3] * (1 - k)) / a;
    }
    out[p * 4 + 3] = a;
  }
  return out;
};

/**
 * Film grain: the seeded noise, one value a grain, read between grains
 * (bilinear, pixel centres matched, edges held) at the picture's size and
 * laid over it in Overlay at 0.6 × amount.
 */
const grain: Picture = (props, source, width, height, _other, scale) => {
  const size = Math.max(
    Math.min(1, n(props, 'size')),
    n(props, 'size') * scale,
  );
  const w = Math.ceil(width / size);
  const h = Math.ceil(height / size);
  const noise = grainLevels(w, h, props as Parameters<typeof grainLevels>[2]);
  const grown = new Float32Array(width * height * 4);
  const at = (v: number, last: number) => Math.min(last, Math.max(0, v));
  for (let y = 0; y < height; y++) {
    const fy = at(((y + 0.5) * h) / height - 0.5, h - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, h - 1);
    const ky = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = at(((x + 0.5) * w) / width - 0.5, w - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, w - 1);
      const kx = fx - x0;
      for (let c = 0; c < 4; c++) {
        const v = (xx: number, yy: number) => noise[(yy * w + xx) * 4 + c];
        const top = v(x0, y0) + (v(x1, y0) - v(x0, y0)) * kx;
        const bottom = v(x0, y1) + (v(x1, y1) - v(x0, y1)) * kx;
        grown[(y * width + x) * 4 + c] = top + (bottom - top) * ky;
      }
    }
  }
  return over(
    { data: source, width, height },
    { data: grown, width, height },
    n(props, 'amount') * 0.6,
    'overlay',
  ).data;
};

/**
 * Gradient fill: its field's colors mixed straight between the stops (a
 * noise gradient's 256 read between), over the picture with its Mix.
 */
const gradient: Picture = (props, source, width, height) => {
  const noise = noiseGradientOf(props);
  const paint = exactGradient(
    width,
    height,
    gradientLayerField(
      props as Parameters<typeof gradientLayerField>[0],
      width,
      height,
    ),
    noise
      ? { ramp: noiseRamp(noise) }
      : {
          stops: gradientStops(
            String(props.from),
            props.stops as ColorStop[],
            String(props.to),
          ),
        },
  );
  return over({ data: source, width, height }, paint, 100, String(props.mix))
    .data;
};

/**
 * Pattern fill (an overlay: the layer alone): its tile read between texels
 * where the canvas pattern's transform puts each pixel.
 */
const pattern: Picture = (props, _source, width, height) => {
  const side = (Math.min(width, height) * n(props, 'size')) / 100;
  const tile = patternTile(
    props.pattern as PatternName,
    side,
    String(props.color),
    String(props.background),
  );
  const place = patternPlace(
    side,
    n(props, 'angle'),
    {
      x: (n(props, 'offsetX') / 100) * side,
      y: ((n(props, 'offsetY') / 100) * side * tile.height) / tile.width,
    },
    tile.width,
  );
  return exactPattern(width, height, tile, place).data;
};

/** Straight RGBA `top` over `bottom`, at `t` and `b` in them. */
function overAt(
  top: ArrayLike<number>,
  t: number,
  bottom: ArrayLike<number>,
  b: number,
) {
  const ta = top[t + 3];
  const a = ta + bottom[b + 3] * (1 - ta);
  if (a <= 0) return [0, 0, 0, 0];
  const out = [0, 0, 0, a];
  for (let c = 0; c < 3; c++) {
    out[c] = (top[t + c] * ta + bottom[b + c] * bottom[b + 3] * (1 - ta)) / a;
  }
  return out;
}

/**
 * Dodge, burn and sponge: stroke by stroke onto a clear layer, each
 * reading what shows as the strokes before it left it and painting the
 * toned colors through its brush (drawn by the same canvas code), the
 * layer laid over the picture.
 */
const dodge: Picture = (props, source, width, height) => {
  const painted = new Float32Array(source.length);
  const toned = new Float32Array(4);
  for (const stroke of props.strokes as Stroke[]) {
    const box = clipBox(strokeBounds(stroke, width, height), width, height);
    if (!box) continue;
    const brush = strokeCoverage(stroke, box, width, height)
      .getContext('2d')
      ?.getImageData(0, 0, box.width, box.height).data;
    if (!brush) continue;
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const c = brush[(y * box.width + x) * 4 + 3] / 255;
        const i = ((y + box.y) * width + x + box.x) * 4;
        if (stroke.erase) {
          painted[i + 3] *= 1 - c;
          continue;
        }
        const read = overAt(painted, i, source, i);
        toned.set(read.map((v, k) => (k < 3 ? v * 255 : v)));
        toneBrush(
          toned,
          props.mode as ToneMode,
          props.range as ToneRange,
          n(props, 'exposure') / 100,
        );
        const patch = [
          toned[0] / 255,
          toned[1] / 255,
          toned[2] / 255,
          read[3] * c,
        ];
        painted.set(overAt(patch, 0, painted, i), i);
      }
    }
  }
  const out = new Float32Array(source.length);
  for (let i = 0; i < out.length; i += 4)
    out.set(overAt(painted, i, source, i), i);
  return out;
};

/**
 * Colorize by hand (the model isn't in the bench; both engines run the
 * same code round it): its grids from the luminance squeezed as the 8-bit
 * layer squeezes it, each pixel colored in floats, unclipped.
 */
const colorize: Picture = (props, source, width, height) => {
  const linear = (v: number) => Math.sign(v) * toLinear(Math.abs(v));
  const encoded = (v: number) => Math.sign(v) * toSrgb(Math.abs(v));
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) {
    lum[i] =
      0.212671 * linear(source[i * 4]) +
      0.71516 * linear(source[i * 4 + 1]) +
      0.072169 * linear(source[i * 4 + 2]);
  }
  const grids = colorizeGrids(
    squeezed(lum, width, height, COLORIZE_SIDE),
    null,
    props as unknown as ColorizeSettings,
    width,
    height,
  );
  const out = new Float32Array(source.length);
  const rgb = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      colorizeLinear(
        linear(source[i * 4]),
        linear(source[i * 4 + 1]),
        linear(source[i * 4 + 2]),
        lum[i],
        gridAt(x, width),
        gridAt(y, height),
        grids,
        rgb,
      );
      out.set([...rgb.map(encoded), source[i * 4 + 3]], i * 4);
    }
  }
  return out;
};

/**
 * The neighbourhood layers' exact results and the settings tried over the
 * bench's. Sharpen's are at Threshold 0: a threshold is a step, so a
 * difference worth a few floats' noise there may flip it.
 */
export const EXACT_PICTURES: Record<
  string,
  { cases: Props[]; picture: AskedPicture }
> = {
  blur: {
    cases: [
      {},
      { method: 'box' },
      { method: 'motion' },
      { method: 'spin' },
      { method: 'zoom' },
      { method: 'surface' },
      { method: 'smart' },
      { method: 'average' },
      // More of each in gpu-lens.spec.ts (`bench-lens.ts`).
      { method: 'lens' },
      { method: 'lens', radius: 1.2, bokeh: 'ring' },
      { method: 'depth' },
      { method: 'path' },
    ],
    picture: blur,
  },
  grain: {
    cases: [{}, { size: 1 }, { roughness: 60, color: true }],
    picture: grain,
  },
  // Watercolor (the bench's), Paper Cutout (the GPU's median passes),
  // Dry Brush (a posterize after the oil paint: a rounded paint crosses a
  // step), Glass (a displacement map) and Dark Strokes (a smear).
  gallery: {
    cases: [
      {},
      { effect: 'cutout' },
      { effect: 'dry-brush' },
      { effect: 'glass' },
      { effect: 'dark-strokes' },
    ],
    picture: exactGallery,
  },
  // The bench's scale and offset turn everything far past white: a
  // sharpen, a 5 × 5 soften with an offset, an emboss past 0–1 both ways.
  custom: {
    cases: [
      { scale: 1, offset: 0 },
      {
        kernel: '1 1 1 1 1 1 2 2 2 1 1 2 4 2 1 1 2 2 2 1 1 1 1 1 1',
        scale: 40,
        offset: 12,
      },
      { kernel: '-2 -1 0\n-1 1 1\n0 1 2', scale: 1, offset: 128 },
    ],
    picture: custom,
  },
  colorize: {
    // By hand: sliders past sRGB, focal points over the picture, gray.
    cases: [
      { auto: false, saturation: 30, cyanRed: 25 },
      {
        auto: false,
        points: [
          { x: 0.3, y: 0.3, color: '#c03040', spread: 30 },
          { x: 0.7, y: 0.8, color: '#2060d0', spread: 50 },
        ],
        yellowBlue: -20,
      },
      { auto: false, saturation: -50, cyanRed: 0, magentaGreen: 0 },
    ],
    picture: colorize,
  },
  dodge: {
    // A dab and two strokes, soft and hard, one taking some back.
    cases: [
      {
        strokes: [
          { erase: false, size: 20, soft: 60, points: [0.3, 0.4] },
          {
            erase: false,
            size: 8,
            soft: 0,
            points: [0.1, 0.2, 0.6, 0.7, 0.9, 0.3],
          },
          { erase: true, size: 6, soft: 50, points: [0.2, 0.8, 0.8, 0.2] },
        ],
      },
      {
        mode: 'saturate',
        range: 'shadows',
        strokes: [
          { erase: false, size: 30, soft: 100, points: [0.5, 0.5, 0.7, 0.6] },
          {
            erase: false,
            size: 30,
            soft: 100,
            points: [0.55, 0.5, 0.75, 0.65],
          },
        ],
      },
    ],
    picture: dodge,
  },
  gradient: {
    cases: [
      {},
      { shape: 'radial', x: 30, y: 40, to: '#2040ff', mix: 'multiply' },
      {
        shape: 'diamond',
        x: 60,
        y: 30,
        mix: 'overlay',
        stops: [
          { at: 40, color: '#30ff60' },
          { at: 70, color: 'transparent' },
        ],
      },
      {
        gradientType: 'noise',
        shape: 'angle',
        x: 50,
        y: 50,
        mix: 'source-over',
      },
    ],
    picture: gradient,
  },
  halftone: { cases: [{}, { angle: 0, contrast: -40 }], picture: halftone },
  pattern: {
    // Opaque patterns: the reference is the layer alone, the 8-bit step
    // lays it over the input.
    cases: [
      {},
      { pattern: 'dots', angle: 0, offsetX: 0, offsetY: 0 },
      {
        pattern: 'waves',
        angle: 30,
        size: 7,
        color: '#d03030',
        background: '#204080',
      },
    ],
    picture: pattern,
  },
  pixelate: { cases: [{}, { levels: 0 }], picture: pixelate },
  presence: {
    cases: [{}, { dehaze: 0 }, { texture: 0, clarity: 0 }],
    picture: presence,
  },
  sharpen: {
    cases: [
      { threshold: 0 },
      { threshold: 0, masking: 0, noise: 0, shadowFade: 0, highlightFade: 0 },
      { threshold: 0, detail: 100 },
      { threshold: 0, remove: 'lens', radius: 3 },
      { threshold: 0, remove: 'motion', radius: 3, angle: 30 },
      { threshold: 0, remove: 'lens', radius: 9 },
    ],
    picture: sharpen,
  },
  sketch: { cases: [{}, { color: true }], picture: sketch },
  tone: {
    cases: [{}, { whites: 0, blacks: 0 }, { shadows: 0, highlights: 0 }],
    picture: tone,
  },
};
