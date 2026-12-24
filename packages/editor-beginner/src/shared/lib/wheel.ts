/*
 * A color wheel's geometry: a color's hue is its angle (red on the right,
 * on round against the clock) and how strong it is how far from the middle.
 * Places are shares of the wheel's box from its middle, up and right
 * positive. Pure.
 */

import { hexOfRgb, tintOffsets } from '@photo/engine';

/** Of the wheel's box: how far out the strongest colors are, and the ring round them for the hue alone. */
export const DISC = 0.41;
export const RING = { from: 0.435, to: 0.5 } as const;

/** Nearer the middle than this, a place says nothing of the hue. */
const MIDDLE = 0.004;

export type Spot = { x: number; y: number };
export type Tint = { hue: number; saturation: number };

const TURN = Math.PI / 180;

/** What the engine tints toward at a hue, as a color of the wheel: a little toward gray, which moves no hue. */
export function hueColor(hue: number): string {
  const tint = tintOffsets(hue);
  const least = Math.min(...tint);
  return hexOfRgb(tint.map((channel) => 26 + (channel - least) * 204));
}

/** Where on a circle `out` from the middle a hue is. */
export const spotOf = (hue: number, out: number): Spot => ({
  x: Math.cos(hue * TURN) * out,
  y: Math.sin(hue * TURN) * out,
});

export const spotOfTint = ({ hue, saturation }: Tint): Spot =>
  spotOf(hue, (saturation / 100) * DISC);

/** The hue a place is at, whole degrees; `was` in the middle, where there is none. */
export function hueAt({ x, y }: Spot, was: number): number {
  if (Math.hypot(x, y) < MIDDLE) return was;
  return (Math.round(Math.atan2(y, x) / TURN) + 360) % 360;
}

/** The hue and strength at a place, whole steps; `keep`: the one of them that stays as it was. */
export function tintAt(
  spot: Spot,
  was: Tint,
  keep: 'hue' | 'saturation' | null = null,
): Tint {
  const strong = () => {
    // Along the hue that stays, else as far out as the place is.
    const along = spotOf(was.hue, 1);
    const out =
      keep === 'hue'
        ? spot.x * along.x + spot.y * along.y
        : Math.hypot(spot.x, spot.y);
    return Math.round(Math.min(1, Math.max(0, out / DISC)) * 100);
  };
  return {
    hue: keep === 'hue' ? was.hue : hueAt(spot, was.hue),
    saturation: keep === 'saturation' ? was.saturation : strong(),
  };
}
