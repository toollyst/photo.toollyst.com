import { prop } from '../../schema';
import { defineLayer } from '../define';
import { BODY_POINT_COUNT } from './points';

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

/**
 * Reshapes one body: shoulders, arms, waist, hips and thighs narrower or
 * wider, legs longer. The body's points come from a pose model when the
 * layer is made and are kept in `points` (0–1 of the image), so the layer
 * draws the same anywhere, with or without the model. Each setting is
 * −100–100; it looks natural up to about ±30. Who the body is of is kept
 * too (`person`), so they get narrower and what is behind them stays.
 */
export const body = defineLayer({
  kind: 'body',
  label: 'Body shape',
  description:
    'Reshapes one body: its shoulders, arms, waist, hips and thighs, and longer legs. The body is found on the device.',
  role: 'pixel',
  props: {
    points: prop.landmarks({
      label: 'Body points',
      default: [],
      count: BODY_POINT_COUNT,
    }),
    shoulders: amount('Shoulders', 'Below 0 makes the shoulders narrower.'),
    arms: amount('Arms', 'Below 0 makes the arms slimmer.'),
    waist: amount('Waist', 'Below 0 makes the waist slimmer.'),
    hips: amount('Hips', 'Below 0 makes the hips narrower.'),
    thighs: amount(
      'Legs width',
      'Below 0 makes the thighs and calves slimmer.',
    ),
    legs: amount('Leg length', 'Above 0 makes the legs longer.'),
    background: prop.boolean({
      label: 'Keep the background',
      hint: 'Moves the person alone. Longer legs stretch what is beside them too.',
      default: true,
    }),
    person: prop.area({
      label: 'The person',
      hint: 'Who moves, found on the device.',
      default: null,
      own: true,
    }),
  },
});
