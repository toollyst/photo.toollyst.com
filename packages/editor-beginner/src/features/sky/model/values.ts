import type { SkyValues } from '@photo/doc';
import { msg } from '@photo/editor';
import { type PropSpec, prop } from '@photo/engine';

/*
 * What is set of a sky that is in: each value where it starts, in the order
 * and under the names a person looks for them by. They are on several
 * layers, which doc's `changeSky` knows.
 */

type Key = Exclude<keyof SkyValues, 'flip'>;

type Value = { key: Key; spec: PropSpec; track?: string };

const slider = (
  key: Key,
  label: string,
  start: number,
  [min, max]: [number, number],
  {
    hint,
    unit,
    step = 1,
    track,
  }: { hint?: string; unit?: string; step?: number; track?: string } = {},
): Value => ({
  key,
  spec: prop.number({
    label,
    hint,
    default: start,
    min,
    max,
    step,
    unit,
    slider: true,
  }),
  track,
});

export const SKY_GROUPS: readonly {
  label: string;
  values: readonly Value[];
}[] = [
  {
    label: msg('The new sky'),
    values: [
      slider('brightness', msg('Brightness'), 0, [-100, 100]),
      slider('temperature', msg('Temperature'), 0, [-100, 100], {
        track: 'band-temperature',
      }),
    ],
  },
  {
    label: msg('Its edge'),
    values: [
      slider('shift', msg('Move'), 0, [-10, 10], {
        step: 0.1,
        unit: '%',
        hint: msg(
          'Above 0 the sky goes over what stands before it; below 0 it draws back.',
        ),
      }),
      slider('fade', msg('Softness'), 0, [0, 25], { step: 0.1, unit: '%' }),
      slider('edge', msg('Old sky’s color out'), 100, [0, 100], {
        hint: msg(
          'Takes the color of the sky that was there off leaves, hair and roofs.',
        ),
      }),
    ],
  },
  {
    label: msg('The light under it'),
    values: [
      slider('lighting', msg('Brightness of the light'), 50, [0, 100], {
        hint: msg(
          'How far the rest is lit as it would be under the new sky: darker at dusk, brighter at noon.',
        ),
      }),
      slider('color', msg('Color of the light'), 50, [0, 100]),
    ],
  },
];
