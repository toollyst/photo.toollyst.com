/*
 * Color Balance, as Photoshop has it: each of shadows, midtones and
 * highlights pushed toward red or cyan, green or magenta, blue or yellow,
 * and optionally the pixel's lightness kept. The tonal weights are GIMP's
 * reading of Photoshop's (overlapping ramps on HSL lightness). Pure, on
 * RGBA bytes in place.
 */

/** −100 (cyan, magenta, yellow) … 100 (red, green, blue) for one range. */
export type BalanceShift = { red: number; green: number; blue: number };

export type ColorBalance = {
  shadows: BalanceShift;
  midtones: BalanceShift;
  highlights: BalanceShift;
  preserveLuminosity: boolean;
};

const A = 0.25;
const B = 0.333;
const SCALE = 0.7;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** How much of each range a pixel of HSL lightness `l` (0–1) is in. */
export function balanceWeights(l: number): [number, number, number] {
  return [
    clamp01((l - B) / -A + 0.5) * SCALE,
    clamp01((l - B) / A + 0.5) * clamp01((l + B - 1) / -A + 0.5) * SCALE,
    clamp01((l + B - 1) / A + 0.5) * SCALE,
  ];
}

const lightness = (r: number, g: number, b: number) =>
  (Math.max(r, g, b) + Math.min(r, g, b)) / 2;

/** The color (0–1 channels) with its HSL lightness set to `l`. */
function withLightness(rgb: number[], l: number): number[] {
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const now = (max + min) / 2;
  if (max === min) return [l, l, l];
  const d = max - min;
  const s = now > 0.5 ? d / (2 - max - min) : d / (max + min);
  // Hue from the old color, saturation kept, lightness replaced.
  let h: number;
  const [r, g, b] = rgb;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let u = t;
    if (u < 0) u += 1;
    if (u > 1) u -= 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}

/** Whether the balance changes nothing. */
export const isNeutralBalance = (balance: ColorBalance) =>
  [balance.shadows, balance.midtones, balance.highlights].every(
    (shift) => !shift.red && !shift.green && !shift.blue,
  );

export function colorBalance(
  data: Uint8ClampedArray,
  balance: ColorBalance,
): void {
  if (isNeutralBalance(balance)) return;
  const ranges = [balance.shadows, balance.midtones, balance.highlights];
  const keys = ['red', 'green', 'blue'] as const;
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const l = lightness(rgb[0], rgb[1], rgb[2]);
    const weights = balanceWeights(l);
    let out = rgb.map((value, c) => {
      let v = value;
      for (let range = 0; range < 3; range++) {
        v += (ranges[range][keys[c]] / 100) * weights[range];
      }
      return clamp01(v);
    });
    if (balance.preserveLuminosity) out = withLightness(out, l);
    data[i] = out[0] * 255;
    data[i + 1] = out[1] * 255;
    data[i + 2] = out[2] * 255;
  }
}
