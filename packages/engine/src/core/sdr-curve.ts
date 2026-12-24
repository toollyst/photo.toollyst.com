/*
 * An HDR photo's SDR picture (docs/build/items/E-09.md): the light past
 * white pressed in under it, for an SDR screen, a file of up to 16 bits, a
 * thumbnail, and the picture in front of a gain map: one curve for all of
 * them. Measured on a pixel's brightest channel, in linear light, and the
 * same share taken of all three, so a color stays its color. Up to the
 * knee nothing changes; past it the light rises ever more slowly and is
 * white exactly at the ceiling. The ceiling is a number of stops, never
 * measured from the picture: cropping it, or dragging a value, never moves
 * the rest. The numbers are the person's choice (2026-12-23): white 237 of
 * 255, light kept up to 6.5 stops past it. Pure.
 */

/** Below this much light nothing changes. */
export const SDR_KNEE = 0.7;
/** How many stops past white a file and the SDR picture tell apart. */
export const HDR_STOPS = 6.5;
/** The light the SDR picture is white at. */
export const HDR_CEILING = 2 ** HDR_STOPS;

const SPAN = 1 - SDR_KNEE;
const END = (HDR_CEILING - SDR_KNEE) / SPAN;

/** The light `light` (a pixel's brightest channel) shows as in the SDR picture. */
export function sdrLight(light: number): number {
  if (!(light > SDR_KNEE)) return light;
  if (light >= HDR_CEILING) return 1;
  const u = (light - SDR_KNEE) / SPAN;
  return SDR_KNEE + (SPAN * u * (1 + u / (END * END))) / (1 + u);
}

/** The curve in WGSL: `sdr_light(light)`. */
export const WGSL_SDR_LIGHT = /* wgsl */ `
fn sdr_light(light: f32) -> f32 {
  if (!(light > ${SDR_KNEE})) { return light; }
  if (light >= ${HDR_CEILING}) { return 1.0; }
  let u = (light - ${SDR_KNEE}) / ${SPAN};
  return ${SDR_KNEE} + ${SPAN} * u * (1.0 + u / ${END * END}) / (1.0 + u);
}
`;
