import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  rgbOfHex,
  toLinear,
} from '../core/color/color-space';
import type { FreeformPoint } from '../core/paint/freeform-gradient';
import { boxBlur } from '../core/pixels/box-blur';
import { mapped } from '../core/pixels/mapped';
import type { Pixels } from '../retouch/pixels';

/*
 * Photoshop's Colorize (a Neural Filter) around the colorize model, on
 * plain RGBA arrays: what the model is given, and how its answer and the
 * person's own settings color the picture. The model (DDColor) sees a
 * 512 × 512 gray copy and answers only the color (CIELAB's a and b, D65,
 * as OpenCV counts them); the lightness stays the picture's own at its full
 * size, so detail is never the model's. Focal points color by hand: each
 * spreads its color over the picture near it and of a tone like the one
 * under it. With the model off they color the picture's own colors, so a
 * black-and-white photo can be colored by hand alone.
 */

/** The side of the square copy the model sees, and of the color it answers. */
export const COLORIZE_SIDE = 512;

export type ColorizeSettings = {
  /** The model's colors (Auto color image); off, the picture's own. */
  auto: boolean;
  /** Focal points: 0–1 of the picture, a color, a reach (% of the shorter side). */
  points: readonly FreeformPoint[];
  /** −50 (gray) to 50 (twice as colorful). */
  saturation: number;
  /** −50 to 50, toward each slider's second color. */
  cyanRed: number;
  magentaGreen: number;
  yellowBlue: number;
  /** 0–100: how much the colors are smoothed, so stray blotches go. */
  artifacts: number;
};

/** D65 white, as OpenCV's float Lab divides by. */
const XN = 0.950456;
const ZN = 1.088754;

const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fInverse = (t: number) =>
  t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787;

/** Lightness (0–100) of a luminance (0–1). */
const lightOf = (y: number) => 116 * f(y) - 16;

/** Linear sRGB → a and b, into `out`. */
function abOf(r: number, g: number, b: number, out: number[]) {
  const x = (0.412453 * r + 0.35758 * g + 0.180423 * b) / XN;
  const y = 0.212671 * r + 0.71516 * g + 0.072169 * b;
  const z = (0.019334 * r + 0.119193 * g + 0.950227 * b) / ZN;
  const fy = f(y);
  out[0] = 500 * (f(x) - fy);
  out[1] = 200 * (fy - f(z));
}

/** Lab → linear sRGB, into `out`. */
function linearOfLab(L: number, a: number, b: number, out: number[]) {
  const fy = (L + 16) / 116;
  const x = fInverse(fy + a / 500) * XN;
  const y = fInverse(fy);
  const z = fInverse(fy - b / 200) * ZN;
  out[0] = 3.240479 * x - 1.53715 * y - 0.498535 * z;
  out[1] = -0.969256 * x + 1.875991 * y + 0.041556 * z;
  out[2] = 0.055648 * x - 0.204043 * y + 1.057311 * z;
}

/** Each pixel's luminance (linear, 0–1). */
function luminances({ data, width, height }: Pixels): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) {
    out[i] =
      0.212671 * LINEAR_OF_BYTE[data[i * 4]] +
      0.71516 * LINEAR_OF_BYTE[data[i * 4 + 1]] +
      0.072169 * LINEAR_OF_BYTE[data[i * 4 + 2]];
  }
  return out;
}

/**
 * A plane of `width` × `height` at `side` × `side`: the mean of the pixels
 * each cell covers, or read between pixels when the picture is smaller.
 */
export function squeezed(
  plane: Float32Array,
  width: number,
  height: number,
  side: number,
): Float32Array {
  const out = new Float32Array(side * side);
  const sx = width / side;
  const sy = height / side;
  for (let oy = 0; oy < side; oy++) {
    const y0 = oy * sy;
    const y1 = y0 + sy;
    for (let ox = 0; ox < side; ox++) {
      const x0 = ox * sx;
      const x1 = x0 + sx;
      if (sx >= 1 && sy >= 1) {
        let sum = 0;
        let count = 0;
        for (let y = Math.floor(y0); y < Math.min(height, Math.ceil(y1)); y++) {
          for (
            let x = Math.floor(x0);
            x < Math.min(width, Math.ceil(x1));
            x++
          ) {
            sum += plane[y * width + x];
            count++;
          }
        }
        out[oy * side + ox] = count ? sum / count : 0;
      } else {
        out[oy * side + ox] = sampled(
          plane,
          width,
          height,
          (x0 + x1) / 2 - 0.5,
          (y0 + y1) / 2 - 0.5,
        );
      }
    }
  }
  return out;
}

/** A plane read between its pixels (edges clamped). */
function sampled(
  plane: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  channels = 1,
  channel = 0,
): number {
  const cx = Math.min(width - 1, Math.max(0, x));
  const cy = Math.min(height - 1, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;
  const at = (px: number, py: number) =>
    plane[(py * width + px) * channels + channel];
  return (
    (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) +
    (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty
  );
}

/**
 * What the model is given: the picture's lightness alone, as gray RGB
 * (0–1), three planes of 512 × 512.
 */
export function colorizeInput(picture: Pixels): Float32Array {
  return colorizeInputOf(
    squeezed(luminances(picture), picture.width, picture.height, COLORIZE_SIDE),
  );
}

/** What the model is given, from the luminance at 512 × 512 (`squeezed`). */
export function colorizeInputOf(small: Float32Array): Float32Array {
  const side = COLORIZE_SIDE;
  const out = new Float32Array(3 * side * side);
  for (let i = 0; i < small.length; i++) {
    const gray = byteOfLinear(small[i]) / 255;
    out[i] = gray;
    out[side * side + i] = gray;
    out[2 * side * side + i] = gray;
  }
  return out;
}

/** Each slider's second color, as a direction in a and b. */
const TOWARD = (() => {
  const unit = (hex: string) => {
    const [r, g, b] = rgbOfHex(hex).map((v) => toLinear(v / 255));
    const ab = [0, 0];
    abOf(r, g, b, ab);
    const length = Math.hypot(ab[0], ab[1]);
    return [ab[0] / length, ab[1] / length] as const;
  };
  return {
    red: unit('#ff0000'),
    green: unit('#00ff00'),
    blue: unit('#0000ff'),
  };
})();

/** How far a slider at 50 moves the colors, in a and b. */
const SHIFT = 30;
/** How unlike in lightness a focal point's color still reaches. */
const TONE_REACH = 20;

/**
 * The focal points over a `side` × `side` grid of the picture: how much of
 * the points' color each cell takes (0–1) and that color's a and b. Null
 * when there are none.
 */
function focalGrid(
  points: readonly FreeformPoint[],
  light: Float32Array,
  width: number,
  height: number,
  side: number,
): { weight: Float32Array; ab: Float32Array } | null {
  if (!points.length) return null;
  const short = Math.min(width, height);
  const marks = points.map((point) => {
    const [r, g, b] = rgbOfHex(point.color).map((v) => toLinear(v / 255));
    const ab = [0, 0];
    abOf(r, g, b, ab);
    return {
      x: point.x * width,
      y: point.y * height,
      reach: (short * Math.max(1, point.spread)) / 100,
      tone: sampled(
        light,
        side,
        side,
        point.x * side - 0.5,
        point.y * side - 0.5,
      ),
      a: ab[0],
      b: ab[1],
    };
  });
  const weight = new Float32Array(side * side);
  const ab = new Float32Array(2 * side * side);
  for (let gy = 0; gy < side; gy++) {
    const y = ((gy + 0.5) / side) * height;
    for (let gx = 0; gx < side; gx++) {
      const i = gy * side + gx;
      const x = ((gx + 0.5) / side) * width;
      let total = 0;
      let a = 0;
      let b = 0;
      for (const mark of marks) {
        const d = Math.hypot(x - mark.x, y - mark.y) / mark.reach;
        const tone = (light[i] - mark.tone) / TONE_REACH;
        const w = Math.exp(-d * d - tone * tone);
        total += w;
        a += w * mark.a;
        b += w * mark.b;
      }
      if (total > 0) {
        weight[i] = Math.min(1, total);
        ab[i * 2] = a / total;
        ab[i * 2 + 1] = b / total;
      }
    }
  }
  return { weight, ab };
}

/** Point-cells past which the focal points' grid takes about half a second or more. */
const SLOW_FOCAL = 3e7;

/**
 * Whether the focal points take a while to work out (about a hundred or
 * more): every point weighs on every cell of the grid, and there is no most.
 */
export const colorizeIsSlow = (points: readonly unknown[]) =>
  points.length * COLORIZE_SIDE * COLORIZE_SIDE > SLOW_FOCAL;

/** Whether the settings leave the picture as it is. */
export const colorizesNothing = (settings: ColorizeSettings) =>
  !settings.auto &&
  !settings.points.length &&
  !settings.saturation &&
  !settings.cyanRed &&
  !settings.magentaGreen &&
  !settings.yellowBlue;

/**
 * What colors each pixel, from the luminance at 512 × 512 (`squeezed`)
 * and the model's colors (`ab`, two planes of 512 × 512, when `auto`): the
 * model's colors smoothed as asked, the focal points' grid, and the
 * sliders' saturation and move in a and b. Both engines color through it.
 */
export type ColorizeGrids = {
  /** The model's a and b, two values a cell; null to keep the picture's own. */
  model: Float32Array | null;
  focal: { weight: Float32Array; ab: Float32Array } | null;
  saturation: number;
  moveA: number;
  moveB: number;
};

export function colorizeGrids(
  small: Float32Array,
  ab: Float32Array | null,
  settings: ColorizeSettings,
  width: number,
  height: number,
): ColorizeGrids {
  const side = COLORIZE_SIDE;
  const plane = side * side;
  let model: Float32Array | null = null;
  if (settings.auto && ab) {
    model = new Float32Array(2 * plane);
    for (let i = 0; i < plane; i++) {
      model[i * 2] = ab[i];
      model[i * 2 + 1] = ab[plane + i];
    }
    boxBlur(model, side, side, (settings.artifacts / 100) * 6, 2);
  }
  const light = mapped(new Float32Array(small.length), small, lightOf);
  const focal = focalGrid(settings.points, light, width, height, side);
  const shift = (amount: number, [a, b]: readonly [number, number]) => [
    (amount / 50) * SHIFT * a,
    (amount / 50) * SHIFT * b,
  ];
  const red = shift(settings.cyanRed, TOWARD.red);
  const green = shift(settings.magentaGreen, TOWARD.green);
  const blue = shift(settings.yellowBlue, TOWARD.blue);
  return {
    model,
    focal,
    saturation: 1 + settings.saturation / 50,
    moveA: red[0] + green[0] + blue[0],
    moveB: red[1] + green[1] + blue[1],
  };
}

/**
 * One pixel colored, into `out`: linear `r`, `g`, `b` in, its luminance
 * `lum`, at (`gx`, `gy`) on the grids; linear out, unclipped.
 */
export function colorizeLinear(
  r: number,
  g: number,
  b: number,
  lum: number,
  gx: number,
  gy: number,
  grids: ColorizeGrids,
  out: number[],
) {
  const side = COLORIZE_SIDE;
  const { model, focal } = grids;
  let a: number;
  let bb: number;
  if (model) {
    a = sampled(model, side, side, gx, gy, 2, 0);
    bb = sampled(model, side, side, gx, gy, 2, 1);
  } else {
    abOf(r, g, b, out);
    [a, bb] = out;
  }
  if (focal) {
    const w = sampled(focal.weight, side, side, gx, gy);
    if (w > 0) {
      a += (sampled(focal.ab, side, side, gx, gy, 2, 0) - a) * w;
      bb += (sampled(focal.ab, side, side, gx, gy, 2, 1) - bb) * w;
    }
  }
  linearOfLab(
    lightOf(lum),
    a * grids.saturation + grids.moveA,
    bb * grids.saturation + grids.moveB,
    out,
  );
}

/** Where a pixel's center falls on the 512 grids, along a side of `size`. */
export const gridAt = (at: number, size: number) =>
  ((at + 0.5) / size) * COLORIZE_SIDE - 0.5;

/**
 * The picture colored: its own lightness, the model's colors (`ab`, two
 * planes of 512 × 512, when `auto`) or its own, the focal points' over
 * them, then the sliders. Alpha as it was.
 */
export function colorizePixels(
  picture: Pixels,
  ab: Float32Array | null,
  settings: ColorizeSettings,
): Pixels {
  const { width, height, data } = picture;
  const lum = luminances(picture);
  const grids = colorizeGrids(
    squeezed(lum, width, height, COLORIZE_SIDE),
    ab,
    settings,
    width,
    height,
  );
  const out = new Uint8ClampedArray(data.length);
  const rgb = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const gy = gridAt(y, height);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      colorizeLinear(
        LINEAR_OF_BYTE[data[i * 4]],
        LINEAR_OF_BYTE[data[i * 4 + 1]],
        LINEAR_OF_BYTE[data[i * 4 + 2]],
        lum[i],
        gridAt(x, width),
        gy,
        grids,
        rgb,
      );
      out[i * 4] = byteOfLinear(rgb[0]);
      out[i * 4 + 1] = byteOfLinear(rgb[1]);
      out[i * 4 + 2] = byteOfLinear(rgb[2]);
      out[i * 4 + 3] = data[i * 4 + 3];
    }
  }
  return { width, height, data: out };
}
