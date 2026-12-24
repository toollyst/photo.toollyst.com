import type { PropsOf } from '../../schema';
import { MIXER_BANDS, mixer } from './spec';

/*
 * The Color Mixer's settings round the color wheel: between two band
 * centers they blend smoothly, so no edge shows where one band ends.
 * Pure: both engines read it.
 */

/** How far a hue slider at ±100 turns its color, in degrees. */
const MAX_TURN = 30;
/** How much a luminance slider at ±100 changes brightness. */
const MAX_LIGHT = 0.6;

type Props = PropsOf<typeof mixer.props>;

/** Whether every slider is at 0. */
export const isNeutralMixer = (props: Props) =>
  (Object.keys(mixer.props) as (keyof typeof mixer.props)[]).every(
    (key) => !props[key],
  );

/** One of the mixer's colors, and how much of it a hue is. */
export type BandShare = {
  id: (typeof MIXER_BANDS)[number]['id'];
  /** 0–1. */
  share: number;
};

/** The two colors a hue (0–360) lies between, the one it is at or past first, and how much of each it is: together 1. */
export function bandShares(hue: number): [BandShare, BandShare] {
  const count = MIXER_BANDS.length;
  let i = count - 1;
  while (i > 0 && MIXER_BANDS[i].hue > hue) i--;
  const from = MIXER_BANDS[i];
  const to = MIXER_BANDS[(i + 1) % count];
  const span = (to.hue - from.hue + 360) % 360;
  const t = ((hue - from.hue + 360) % 360) / span;
  const w = t * t * (3 - 2 * t);
  return [
    { id: from.id, share: 1 - w },
    { id: to.id, share: w },
  ];
}

/** How far a color's channels may be apart (0–1) and still count as gray, and how far they are in a clear one. */
const GRAY = 0.02;
const CLEAR = 0.22;

/**
 * How much color there is (0–1) for the mixer to move, by how far apart
 * the channels are (0–1): a gray has no hue, and near-gray pixels move
 * little.
 */
export function clearness(spread: number): number {
  const t = Math.min(1, Math.max(0, (spread - GRAY) / (CLEAR - GRAY)));
  return t * t * (3 - 2 * t);
}

/** The same for a color's channels, 0–255. */
export const colorIn = (r: number, g: number, b: number) =>
  clearness((Math.max(r, g, b) - Math.min(r, g, b)) / 255);

/**
 * At `hue` (0–360): the turn (0–1 of the wheel), the saturation change and
 * the luminance change.
 */
export function bandsAt(props: Props, hue: number) {
  const [from, to] = bandShares(hue);
  const mix = (channel: 'Hue' | 'Saturation' | 'Luminance') =>
    (props[`${from.id}${channel}`] * from.share +
      props[`${to.id}${channel}`] * to.share) /
    100;
  return {
    turn: (mix('Hue') * MAX_TURN) / 360,
    saturate: mix('Saturation'),
    light: mix('Luminance') * MAX_LIGHT,
  };
}
