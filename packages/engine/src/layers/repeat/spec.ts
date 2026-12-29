import { prop } from '../../schema';
import { defineLayer } from '../define';
import { placeOn, TURNED } from '../on-picture';

const is =
  (...modes: string[]) =>
  (values: Record<string, unknown>) =>
    modes.includes(String(values.mode));

export const repeat = defineLayer({
  kind: 'repeat',
  label: 'Repeat',
  description:
    'Repeats what is on its layer, as Illustrator’s Repeat does: copies around a circle, in a grid, or mirrored across a line. The copies follow the artwork as it changes.',
  role: 'pixel',
  places: [
    {
      type: 'point',
      label: 'Middle of the circle',
      x: 'x',
      y: 'y',
      visible: is('radial'),
    },
    {
      type: 'axis',
      label: 'Mirror line',
      x: 'x',
      y: 'y',
      angle: 'axis',
      visible: is('mirror'),
    },
    {
      type: 'spacing',
      label: 'Next copy',
      across: 'gapX',
      down: 'gapY',
      columns: 'columns',
      rows: 'rows',
      visible: is('grid'),
    },
  ],
  props: {
    mode: prop.select({
      label: 'Repeat',
      default: 'radial',
      options: [
        { value: 'radial', label: 'Radial' },
        { value: 'grid', label: 'Grid' },
        { value: 'mirror', label: 'Mirror' },
      ],
    }),
    count: prop.number({
      label: 'Copies',
      hint: 'How many around the circle, the artwork one of them.',
      default: 8,
      min: 2,
      max: 100,
      slider: true,
      visible: is('radial'),
    }),
    x: placeOn('Center across', { down: 'y', visible: is('radial', 'mirror') }),
    y: placeOn('Center down', { visible: is('radial', 'mirror') }),
    turn: prop.boolean({
      label: 'Turn copies',
      hint: 'Copies turn as they go round; off, they stay upright.',
      default: true,
      visible: is('radial'),
    }),
    // Illustrator's grid repeat has no most (RT-139): the slider ends at 50.
    columns: prop.number({
      label: 'Columns',
      default: 3,
      min: 1,
      max: Number.POSITIVE_INFINITY,
      sliderMax: 50,
      slider: true,
      visible: is('grid'),
    }),
    rows: prop.number({
      label: 'Rows',
      default: 3,
      min: 1,
      max: Number.POSITIVE_INFINITY,
      sliderMax: 50,
      slider: true,
      visible: is('grid'),
    }),
    gapX: prop.number({
      of: 'short',
      label: 'Gap across',
      hint: 'Room between copies, as % of the picture’s shorter side. Below 0 they overlap.',
      default: 2,
      min: -50,
      max: 100,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: is('grid'),
    }),
    gapY: prop.number({
      of: 'short',
      label: 'Gap down',
      hint: 'Room between copies, as % of the picture’s shorter side. Below 0 they overlap.',
      default: 2,
      min: -50,
      max: 100,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: is('grid'),
    }),
    stagger: prop.select({
      label: 'Brick offset',
      hint: 'Moves every other row or column half a step, as bricks.',
      default: 'none',
      options: [
        { value: 'none', label: 'None' },
        { value: 'rows', label: 'Rows' },
        { value: 'columns', label: 'Columns' },
      ],
      visible: is('grid'),
    }),
    axis: prop.number({
      heading: { ...TURNED, same: 180 },
      label: 'Mirror axis',
      hint: 'The line’s angle: 90° is upright, 0° across.',
      default: 90,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: is('mirror'),
    }),
  },
});
