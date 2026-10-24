/*
 * Hue's change of one color in floats, as the GPU works it out
 * (`gpu.ts`, `render/gpu/color.ts`'s `WGSL_HSL`): HSL as `render.ts` has
 * it, the hue turned and the saturation scaled (or one hue and saturation
 * for all, to colorize), the lightness moved toward white or black. A
 * saturation pushed past HSL's 1 is kept (a color past sRGB), where the
 * 8-bit renderer clips it. Pure; the exact result the GPU is measured
 * against (G3).
 *
 * HSL is held with its chroma (most − least) in place of its saturation,
 * so every color goes and comes back, past black and white too: HSL's
 * saturation is the chroma over the room for it at the lightness
 * (`1 − |2l − 1|`), which is none at black and white and negative past
 * them, where it lost the color or turned it into its complement
 * (RT-136).
 */

export type HueSettings = {
  mode: string;
  shift: number;
  saturation: number;
  color: number;
  strength: number;
  lightness: number;
};

/** Hue (0–1), chroma (most − least) and lightness of a straight color, any number. */
export function hclOf(
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const d = most - least;
  const l = (most + least) / 2;
  if (d === 0) return [0, 0, l];
  let h: number;
  if (most === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (most === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, d, l];
}

function channel(p: number, q: number, t: number) {
  const u = t - Math.floor(t);
  if (u < 1 / 6) return p + (q - p) * 6 * u;
  if (u < 0.5) return q;
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
  return p;
}

/** The color of hue `h` (round the wheel), chroma `d` and lightness `l`. */
export function rgbOfHcl(h: number, d: number, l: number): number[] {
  const q = l + d / 2;
  const p = l - d / 2;
  return [channel(p, q, h + 1 / 3), channel(p, q, h), channel(p, q, h - 1 / 3)];
}

/** HSL's room for chroma at lightness `l`: none at black and white, nor past them. */
export const roomAt = (l: number) => Math.max(0, 1 - Math.abs(2 * l - 1));

/**
 * The chroma when a color of chroma `d` moves from lightness `l` to `to`
 * with its HSL saturation kept, as HSL does within sRGB. Chroma past HSL's
 * room (a color past sRGB, or light past black or white) has no
 * saturation to keep: the room's part goes with the room, as a saturated
 * color of that hue does, and the rest is scaled by `rest`. The
 * saturation is the chroma over the room, mirrored past black and white
 * (where none of a color past them is in the room), so a color nears it
 * smoothly from either side, and a gray past white stays gray.
 */
export function chromaAt(d: number, l: number, to: number, rest: number) {
  const room = 1 - Math.abs(2 * l - 1);
  const reach = Math.abs(room);
  const saturation = reach > 0 ? Math.min(d / reach, 1) : d > 0 ? 1 : 0;
  const held = Math.max(0, room) * saturation;
  return roomAt(to) * saturation + (d - held) * rest;
}

/** `rgb` (straight, 0–1 and past it) as the Hue layer with `settings` changes it. */
export function hueColor(
  rgb: readonly number[],
  settings: HueSettings,
): number[] {
  let [h, d, l] = hclOf(rgb[0], rgb[1], rgb[2]);
  if (settings.mode === 'shift') {
    h = h + settings.shift / 360 + 1;
    h -= Math.floor(h);
    d *= 1 + settings.saturation / 100;
  } else {
    h = settings.color / 360;
    d = (settings.strength / 100) * roomAt(l);
  }
  const color = rgbOfHcl(h, d, l);
  const light = settings.lightness / 100;
  if (light === 0) return color;
  // Toward white: within sRGB each channel a share of the way there;
  // toward black: each a share of the way down.
  const to = light > 0 ? l + (1 - l) * light : l * (1 + light);
  const moved = rgbOfHcl(h, chromaAt(d, l, to, 1 - Math.abs(light)), to);
  // Raising Lightness never lowers a value (light past white stays),
  // lowering it never raises one.
  return moved.map((v, c) =>
    light > 0 ? Math.max(v, color[c]) : Math.min(v, color[c]),
  );
}
