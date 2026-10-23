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

/**
 * At `hue` (0–360): the turn (0–1 of the wheel), the saturation change and
 * the luminance change.
 */
export function bandsAt(props: Props, hue: number) {
  const count = MIXER_BANDS.length;
  let i = count - 1;
  while (i > 0 && MIXER_BANDS[i].hue > hue) i--;
  const from = MIXER_BANDS[i];
  const to = MIXER_BANDS[(i + 1) % count];
  const span = (to.hue - from.hue + 360) % 360;
  const t = ((hue - from.hue + 360) % 360) / span;
  const w = t * t * (3 - 2 * t);
  const mix = (channel: 'Hue' | 'Saturation' | 'Luminance') =>
    (props[`${from.id}${channel}`] * (1 - w) +
      props[`${to.id}${channel}`] * w) /
    100;
  return {
    turn: (mix('Hue') * MAX_TURN) / 360,
    saturate: mix('Saturation'),
    light: mix('Luminance') * MAX_LIGHT,
  };
}
