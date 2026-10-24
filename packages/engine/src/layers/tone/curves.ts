/*
 * Shadows/Highlights' curves (`render.ts`, `gpu.ts`): how much each
 * brightness of an area is lifted or pulled, and how far whites and blacks
 * move each brightness. Pure: numbers in, numbers out.
 */

/**
 * Gain for each brightness of the area around a pixel, `steps` evenly
 * over 0–1 (256: one for each 8-bit level). Shadows move dark areas and
 * highlights bright ones, so a pixel keeps its contrast with its
 * neighbours. The curve always rises: a darker area never ends up
 * brighter than a lighter one.
 */
export function areaGains(
  shadows: number,
  highlights: number,
  shadowsWidth = 0.6,
  highlightsWidth = 0.6,
  steps = 256,
): Float32Array {
  // The largest strengths that keep the curve's slope at 1/4 or more at the
  // usual width of 0.6; other widths are held to that slope below.
  const lift = shadows > 0 ? 2 : 0.75;
  const pull = 0.375;
  const last = steps - 1;
  const gains = new Float32Array(steps);
  let before = 0;
  for (let v = 0; v < steps; v++) {
    const b = Math.max(v / last, 0.02);
    const dark = Math.max(0, 1 - b / shadowsWidth) ** 2;
    const bright =
      Math.max(0, (b - (1 - highlightsWidth)) / highlightsWidth) ** 2;
    const target = Math.max(
      v === 0 ? 0 : before + 0.25 / last,
      b + shadows * lift * b * dark + highlights * pull * 0.6 * bright,
    );
    before = target;
    gains[v] = target / b;
  }
  return gains;
}

/** A Tone slider (0–100, 50 the usual) as the share of tones it reaches. */
export const toneWidth = (tone: number) => 0.2 + (tone / 100) * 0.8;

/** How far whites and blacks move a brightness `l` (0–1), in 0–1 units. */
export const endShift = (whites: number, blacks: number, l: number) =>
  whites * 0.3 * l ** 3 + blacks * 0.3 * (1 - l) ** 3;

/** Brightness as whites and blacks read it (Rec. 709 luma). */
export const lumaOf = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Whites and blacks on one channel `c` of a color of luma `l`, moved by
 * `shift` (in the units of both). A bright color is scaled, keeping its
 * hue; a dark one, below `dark`, is shifted evenly too, so its noise isn't
 * multiplied. Both move the luma by `shift`, and of the channel's distance
 * from the luma `keep` is left: the same for every color darker than
 * `dark`, a luma below black too, so a color past sRGB doesn't jump as its
 * luma crosses 0. At Blacks near −100 the darkest colors' share went below
 * 0 and turned them toward their complement (seen once a later layer
 * lifts them out of black); it stops at 0 there, a gray of the new luma.
 */
export function endsChannel(c: number, l: number, shift: number, dark: number) {
  const keep = Math.max(0, 1 + shift / Math.max(l, dark));
  return keep * (c - l) + l + shift;
}

/**
 * Whites and blacks (−1–1 each) on a color in floats, 0–1 and past it, as
 * the GPU works them out (`gpu.ts`).
 */
export function endsColor(
  rgb: readonly number[],
  whites: number,
  blacks: number,
): number[] {
  const l = lumaOf(rgb[0], rgb[1], rgb[2]);
  const shift = endShift(whites, blacks, Math.min(1, Math.max(0, l)));
  return [0, 1, 2].map((c) => endsChannel(rgb[c], l, shift, 64 / 255));
}
