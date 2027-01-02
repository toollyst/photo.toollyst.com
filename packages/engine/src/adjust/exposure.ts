/*
 * Photoshop's Image › Adjustments › Exposure, worked in linear light as
 * Photoshop does, which takes a plain power of 2.2 for it, not sRGB's
 * curve: the light multiplied by 2^exposure, then `offset` added (it moves
 * the shadows, the highlights hardly), then raised to 1 / `gamma`. The
 * same table for the three channels, so colors keep their hue. Pure.
 */

export type Exposure = {
  /** Stops, −20–20. */
  exposure: number;
  /** −0.5–0.5, in linear light. */
  offset: number;
  /** 0.01–9.99: above 1 lifts the midtones, below darkens them. */
  gamma: number;
};

/** What a tone is raised to, to be light. */
export const EXPOSURE_POWER = 2.2;

export const isNeutralExposure = ({ exposure, offset, gamma }: Exposure) =>
  exposure === 0 && offset === 0 && gamma === 1;

/** What each byte becomes. */
export function exposureTable({ exposure, offset, gamma }: Exposure) {
  const gain = 2 ** exposure;
  const power = 1 / Math.max(0.01, gamma) / EXPOSURE_POWER;
  return Uint8ClampedArray.from({ length: 256 }, (_, v) => {
    const light = Math.max(0, (v / 255) ** EXPOSURE_POWER * gain + offset);
    return Math.round(light ** power * 255);
  });
}

/** `data` (RGBA bytes) through the Exposure adjustment, in place. */
export function exposePixels(data: Uint8ClampedArray, settings: Exposure) {
  if (isNeutralExposure(settings)) return;
  const table = exposureTable(settings);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]];
    data[i + 1] = table[data[i + 1]];
    data[i + 2] = table[data[i + 2]];
  }
}
