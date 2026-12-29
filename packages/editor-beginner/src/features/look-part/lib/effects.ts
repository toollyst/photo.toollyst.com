import { msg } from '@photo/editor';
import type { VectorEffectType } from '@photo/engine';

/** How one value of an effect is shown; the ones left out are a choice of the drawing's own (`seed`) or set on the photo. */
export type Shown =
  | {
      kind: 'length' | 'number';
      name: string;
      unit?: '%' | '°';
      /** Where its slider starts and ends; more can be typed. Of a length: % of the photo's shorter side. */
      from: number;
      to: number;
    }
  | { kind: 'choice'; name: string; options: readonly [string, string][] }
  | { kind: 'switch'; name: string };

const length = (name: string, from: number, to: number): Shown => ({
  kind: 'length',
  name,
  from,
  to,
});
const share = (name: string, from: number, to: number): Shown => ({
  kind: 'number',
  unit: '%',
  name,
  from,
  to,
});
const turn = (name: string, from: number, to: number): Shown => ({
  kind: 'number',
  unit: '°',
  name,
  from,
  to,
});
const count = (name: string, to: number): Shown => ({
  kind: 'number',
  name,
  from: 0,
  to,
});

const POINTS: Shown = {
  kind: 'choice',
  name: msg('Points'),
  options: [
    ['smooth', msg('Smooth')],
    ['corner', msg('Corners')],
  ],
};

/** Every effect: its name, a picture of it (`d` in 20 × 20), and the values it is set by. */
export const EFFECTS: Record<
  VectorEffectType,
  { name: string; d: string; values: Readonly<Record<string, Shown>> }
> = {
  offset: {
    name: msg('Offset path'),
    d: 'M3 3h14v14H3zM7 7h6v6H7z',
    values: {
      amount: length(msg('Distance'), -10, 10),
      join: {
        kind: 'choice',
        name: msg('Corners'),
        options: [
          ['miter', msg('Sharp')],
          ['round', msg('Round')],
          ['bevel', msg('Beveled')],
        ],
      },
    },
  },
  roughen: {
    name: msg('Roughen'),
    d: 'M3 10l2-4 2 6 2-8 2 10 2-7 2 5 2-3',
    values: {
      size: length(msg('Size'), 0, 5),
      detail: count(msg('Detail'), 40),
      points: POINTS,
    },
  },
  zigzag: {
    name: msg('Zig zag'),
    d: 'M2 12l4-5 4 5 4-5 4 5',
    values: {
      size: length(msg('Size'), 0, 5),
      ridges: count(msg('Ridges'), 20),
      points: POINTS,
    },
  },
  pucker: {
    name: msg('Pucker & bloat'),
    d: 'M10 2Q11 9 18 10Q11 11 10 18Q9 11 2 10Q9 9 10 2z',
    values: { amount: share(msg('Amount'), -100, 100) },
  },
  twist: {
    name: msg('Twist'),
    d: 'M10 10q0-3 3-3q4 0 4 4q0 6-7 6q-8 0-8-8q0-7 8-7',
    values: { angle: turn(msg('Angle'), -360, 360) },
  },
  round: {
    name: msg('Round corners'),
    d: 'M4 17v-6a7 7 0 0 1 7-7h6',
    values: {
      radius: length(msg('Radius'), 0, 10),
      corner: {
        kind: 'choice',
        name: msg('Corners'),
        options: [
          ['round', msg('Round')],
          ['inverted', msg('Inward')],
          ['chamfer', msg('Cut straight')],
        ],
      },
    },
  },
  transform: {
    name: msg('Transform'),
    d: 'M3 11h6v6H3zM8 8h6v6M12 4h5v5',
    values: {
      scaleX: share(msg('Width'), 0, 200),
      scaleY: share(msg('Height'), 0, 200),
      moveX: length(msg('Moved across'), -50, 50),
      moveY: length(msg('Moved down'), -50, 50),
      rotate: turn(msg('Rotation'), -180, 180),
      copies: count(msg('Copies'), 36),
      flipX: { kind: 'switch', name: msg('Flip left to right') },
      flipY: { kind: 'switch', name: msg('Flip top to bottom') },
    },
  },
  tweak: {
    name: msg('Tweak'),
    d: 'M4 6l11-2 2 11-9 2zM4 6h.01M15 4h.01',
    values: {
      horizontal: share(msg('Across'), 0, 50),
      vertical: share(msg('Down'), 0, 50),
    },
  },
  'free-distort': {
    name: msg('Free distort'),
    d: 'M2 4l15 3-2 10-10-1z',
    values: {
      topLeftX: share(msg('Top left, across'), -100, 100),
      topLeftY: share(msg('Top left, down'), -100, 100),
      topRightX: share(msg('Top right, across'), -100, 100),
      topRightY: share(msg('Top right, down'), -100, 100),
      bottomRightX: share(msg('Bottom right, across'), -100, 100),
      bottomRightY: share(msg('Bottom right, down'), -100, 100),
      bottomLeftX: share(msg('Bottom left, across'), -100, 100),
      bottomLeftY: share(msg('Bottom left, down'), -100, 100),
    },
  },
  scribble: {
    name: msg('Scribble'),
    d: 'M3 14L9 3 6 16l7-13-3 14 7-12',
    values: {
      angle: turn(msg('Angle'), -180, 180),
      width: length(msg('Line width'), 0.05, 3),
      spacing: length(msg('Spacing'), 0.1, 5),
      spacingVariation: length(msg('Uneven spacing'), 0, 3),
      overlap: length(msg('Past the edge'), -5, 5),
      overlapVariation: length(msg('Uneven edge'), 0, 3),
      curviness: share(msg('Round turns'), 0, 100),
    },
  },
  shape: {
    name: msg('Convert to shape'),
    d: 'M3 5h14v10H3zM10 7a3 3 0 1 0 .01 0z',
    values: {
      shape: {
        kind: 'choice',
        name: msg('Shape'),
        options: [
          ['rect', msg('Rectangle')],
          ['rounded', msg('Rounded')],
          ['ellipse', msg('Ellipse')],
        ],
      },
      extraWidth: length(msg('Wider'), -20, 20),
      extraHeight: length(msg('Taller'), -20, 20),
      radius: length(msg('Radius'), 0, 20),
    },
  },
};

/** The effects made by chance: another try is another drawing. */
export const BY_CHANCE = new Set<VectorEffectType>([
  'roughen',
  'tweak',
  'scribble',
]);
