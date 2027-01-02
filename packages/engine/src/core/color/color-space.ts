/*
 * Color spaces for color corrections that must see light as it is: sRGB
 * bytes ↔ linear light, linear sRGB ↔ CIE XYZ (D65), the Bradford cone
 * space for white balance, and Oklab for matching colors by eye. Pure
 * functions and tables, so they run on any thread and in tests.
 */

export type Rgb = [number, number, number];

/** A 3 × 3 matrix, row by row. */
export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** An sRGB value (0–1) in linear light. */
export const toLinear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

/** Linear light (0–1) as an sRGB value. */
export const toSrgb = (value: number) =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

/**
 * Both curves extended past 0–1, odd round 0 (WGSL's `linear_of` and
 * `encoded_of`): light brighter than white and colors outside sRGB keep
 * going, signs kept.
 */
export const toLinearSigned = (value: number) =>
  Math.sign(value) * toLinear(Math.abs(value));
export const toSrgbSigned = (value: number) =>
  Math.sign(value) * toSrgb(Math.abs(value));

/** Each sRGB byte in linear light. */
export const LINEAR_OF_BYTE = Float32Array.from({ length: 256 }, (_, v) =>
  toLinear(v / 255),
);

/** Steps of the linear → byte table: under a level apart even in the shadows. */
const ENCODE_STEPS = 1 << 14;
let encodeTable: Uint8Array | null = null;

/** Linear light (any number) as an sRGB byte, clamped, from a table. */
export function byteOfLinear(value: number): number {
  if (!encodeTable) {
    encodeTable = Uint8Array.from({ length: ENCODE_STEPS + 1 }, (_, i) =>
      Math.round(toSrgb(i / ENCODE_STEPS) * 255),
    );
  }
  if (!(value > 0)) return 0;
  if (value >= 1) return 255;
  return encodeTable[Math.round(value * ENCODE_STEPS)];
}

export const multiply = (a: Mat3, b: Mat3): Mat3 => {
  const out = new Array<number>(9);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      out[row * 3 + col] =
        a[row * 3] * b[col] +
        a[row * 3 + 1] * b[3 + col] +
        a[row * 3 + 2] * b[6 + col];
    }
  }
  return out as unknown as Mat3;
};

/** A 3 × 3 matrix's inverse. */
export function inverse([a, b, c, d, e, f, g, h, i]: Mat3): Mat3 {
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det,
    -(b * i - c * h) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    -(a * f - c * d) / det,
    C / det,
    -(a * h - b * g) / det,
    (a * e - b * d) / det,
  ];
}

export const transform = (m: Mat3, [x, y, z]: readonly number[]): Rgb => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];

export const diagonal = ([a, b, c]: readonly number[]): Mat3 => [
  a,
  0,
  0,
  0,
  b,
  0,
  0,
  0,
  c,
];

/** Linear sRGB → CIE XYZ, D65 white (IEC 61966-2-1). */
export const XYZ_OF_RGB: Mat3 = [
  0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.072175, 0.0193339,
  0.119192, 0.9503041,
];

/** CIE XYZ → linear sRGB. */
export const RGB_OF_XYZ: Mat3 = [
  3.2404542, -1.5371385, -0.4985314, -0.969266, 1.8760108, 0.041556, 0.0556434,
  -0.2040259, 1.0572252,
];

/** CIE XYZ → Bradford cone responses (ρ, γ, β). */
export const BRADFORD: Mat3 = [
  0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296,
];

export const BRADFORD_INVERSE: Mat3 = [
  0.9869929, -0.1470543, 0.1599627, 0.4323053, 0.5183603, 0.0492912, -0.0085287,
  0.0400428, 0.9684867,
];

/** Luminance (Y) of a linear sRGB color. */
export const luminanceOf = ([r, g, b]: readonly number[]) =>
  0.2126729 * r + 0.7151522 * g + 0.072175 * b;

/** Linear sRGB → Oklab (L 0–1, a and b about ±0.4), into `out`. */
export function oklabOf(r: number, g: number, b: number, out: number[]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

/** Oklab → linear sRGB (may leave 0–1), into `out`. */
export function linearOfOklab(L: number, a: number, b: number, out: number[]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
}

/** A `#rrggbb` color as 0–255 channels (black if it can't be read). */
export function rgbOfHex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1, 7), 16) || 0;
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** 0–255 channels as a `#rrggbb` color, rounded and kept in range. */
export const hexOfRgb = (rgb: readonly number[]): string =>
  `#${rgb
    .slice(0, 3)
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** CIE D50 white in XYZ: the white Photoshop's Lab numbers are counted from. */
export const D50: Rgb = [0.96422, 1, 0.82521];
const D65: Rgb = [0.95047, 1, 1.08883];

/** D65 XYZ → D50 XYZ by Bradford, as an ICC profile connects sRGB to Lab. */
const D50_OF_D65 = (() => {
  const from = transform(BRADFORD, D65);
  const to = transform(BRADFORD, D50);
  return multiply(
    BRADFORD_INVERSE,
    multiply(
      diagonal([to[0] / from[0], to[1] / from[1], to[2] / from[2]]),
      BRADFORD,
    ),
  );
})();

const labCurve = (t: number) =>
  t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;

/** D50 XYZ (white Y 1) in CIELAB: L 0–100, a and b about ±128. */
export function labOfXyz(xyz: readonly number[]): Rgb {
  const [fx, fy, fz] = [0, 1, 2].map((i) => labCurve(xyz[i] / D50[i]));
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const D50_OF_RGB = multiply(D50_OF_D65, XYZ_OF_RGB);

/**
 * An sRGB color (0–255 channels) in CIELAB, D50 white, as Photoshop's Info
 * panel and color picker say it: L 0–100, a and b about ±128.
 */
export function labOf(r: number, g: number, b: number): Rgb {
  return labOfXyz(
    transform(
      D50_OF_RGB,
      [r, g, b].map((v) => toLinear(v / 255)),
    ),
  );
}

/** D50 XYZ → D65 XYZ: the way back. */
const D65_OF_D50 = (() => {
  const from = transform(BRADFORD, D50);
  const to = transform(BRADFORD, D65);
  return multiply(
    BRADFORD_INVERSE,
    multiply(
      diagonal([to[0] / from[0], to[1] / from[1], to[2] / from[2]]),
      BRADFORD,
    ),
  );
})();

/** The light (0–1 of the white's) CIELAB's curve makes `f` of. */
export const labCurveInverse = (f: number) => {
  const cube = f * f * f;
  return cube > 216 / 24389 ? cube : (116 * f - 16) / (24389 / 27);
};

/** A CIELAB color (D50) as D50 XYZ, white Y 1. */
export function xyzOfLab(L: number, a: number, b: number): Rgb {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  return [fx, fy, fz].map((f, i) => labCurveInverse(f) * D50[i]) as Rgb;
}

/** sRGB's linear light from D50 XYZ, and back: how an ICC profile's PCS meets the canvas. */
export const LINEAR_SRGB_OF_D50: Mat3 = multiply(RGB_OF_XYZ, D65_OF_D50);
export const D50_OF_LINEAR_SRGB: Mat3 = multiply(D50_OF_D65, XYZ_OF_RGB);

/** A CIELAB color (D50, as `labOf` says it) as sRGB 0–255 channels, clipped to sRGB. */
export function rgbOfLab(L: number, a: number, b: number): Rgb {
  const linear = transform(LINEAR_SRGB_OF_D50, xyzOfLab(L, a, b));
  return [
    byteOfLinear(linear[0]),
    byteOfLinear(linear[1]),
    byteOfLinear(linear[2]),
  ];
}

/** An sRGB color (0–255 channels) as hue (degrees), saturation and brightness (0–100). */
export function hsbOf(r: number, g: number, b: number): Rgb {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  let hue = 0;
  if (range) {
    if (max === r) hue = ((g - b) / range) % 6;
    else if (max === g) hue = (b - r) / range + 2;
    else hue = (r - g) / range + 4;
  }
  return [
    (hue * 60 + 360) % 360,
    max ? (range / max) * 100 : 0,
    (max / 255) * 100,
  ];
}

/** Hue (degrees), saturation and brightness (0–100) as an sRGB color, 0–255 channels. */
export function rgbOfHsb(hue: number, saturation: number, brightness: number) {
  const value = (brightness / 100) * 255;
  const range = value * (saturation / 100);
  const channel = (from: number): number => {
    const k = (from + (((hue % 360) + 360) % 360) / 60) % 6;
    return value - range * Math.max(0, Math.min(1, k, 4 - k));
  };
  return [channel(5), channel(3), channel(1)] satisfies Rgb;
}
