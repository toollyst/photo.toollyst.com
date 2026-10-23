/*
 * Hue's change of one color in floats, as the GPU works it out
 * (`gpu.ts`, `render/gpu/color.ts`'s `WGSL_HSL`): HSL as `render.ts` has
 * it, the hue turned and the saturation scaled (or one hue and saturation
 * for all, to colorize), the lightness moved toward white or black. A
 * saturation pushed past HSL's 1 is kept (a color past sRGB), where the
 * 8-bit renderer clips it. Pure; the exact result the GPU is measured
 * against (G3).
 */

export type HueSettings = {
  mode: string;
  shift: number;
  saturation: number;
  color: number;
  strength: number;
  lightness: number;
};

/** HSL of a straight color (h in 0–1); past 0–1, no saturation where HSL has none to give. */
function hslOf(r: number, g: number, b: number): [number, number, number] {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const d = most - least;
  const l = (most + least) / 2;
  if (d === 0) return [0, 0, l];
  const room = l > 0.5 ? 2 - most - least : most + least;
  const s = room === 0 ? 0 : d / room;
  let h: number;
  if (most === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (most === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function channel(p: number, q: number, t: number) {
  const u = t - Math.floor(t);
  if (u < 1 / 6) return p + (q - p) * 6 * u;
  if (u < 0.5) return q;
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
  return p;
}

function rgbOfHsl(h: number, s: number, l: number): number[] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [channel(p, q, h + 1 / 3), channel(p, q, h), channel(p, q, h - 1 / 3)];
}

/** `rgb` (straight, 0–1 and past it) as the Hue layer with `settings` changes it. */
export function hueColor(
  rgb: readonly number[],
  settings: HueSettings,
): number[] {
  let [h, s, l] = hslOf(rgb[0], rgb[1], rgb[2]);
  if (settings.mode === 'shift') {
    h = h + settings.shift / 360 + 1;
    h -= Math.floor(h);
    s *= 1 + settings.saturation / 100;
  } else {
    h = settings.color / 360;
    s = settings.strength / 100;
  }
  const light = settings.lightness / 100;
  l = light >= 0 ? l + (1 - l) * light : l * (1 + light);
  return rgbOfHsl(h, s, l);
}
