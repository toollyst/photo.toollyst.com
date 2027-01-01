import {
  type LensDoing,
  type LensProfile,
  lensOn,
} from '../../core/lens-profile';
import type { Stroke } from '../../core/types';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const slider = (label: string, hint?: string) =>
  prop.number({
    label,
    hint,
    default: 0,
    min: -100,
    max: 100,
    slider: true,
  });

/** Values of its own that move the picture when they aren't 0. */
const BENDS = [
  'distortion',
  'vertical',
  'horizontal',
  'rotate',
  'aspect',
  'offsetX',
  'offsetY',
] as const;

const on = (values: Record<string, unknown>) =>
  lensOn(values.profile as LensProfile | null);

/** Whether the light is evened by white paper, which shows the lens's vignetting too. */
export const evensLight = (values: Record<string, unknown>) =>
  !!values.flat && Number(values.flatLight ?? 100) > 0;

/** Whether a profile is on and something is left of a lens's doing for it to undo. */
const undoes = (values: Record<string, unknown>, doing: LensDoing) => {
  const profile = values.profile as LensProfile | null;
  if (doing === 'vignetting' && evensLight(values)) return false;
  return !!on(values) && !profile?.done?.includes(doing);
};

/** Whether a profile moves what is in the picture. */
const bendsBy = (profile: LensProfile | null) =>
  !!profile &&
  (!!profile.fisheye || !!profile.lean || profile.distortion.some((n) => !!n));

export const lensCorrection = defineLayer({
  kind: 'lens-correction',
  label: 'Lens correction',
  description:
    'Undoes what a lens and a tilted camera did, as Lightroom’s Lens Corrections and Transform do: the lens’s profile, distortion, color fringes, vignetting, and lines made upright, by hand or measured from the photo.',
  role: 'pixel',
  bends: (props) =>
    BENDS.some((key) => !!props[key]) ||
    props.scale !== 100 ||
    props.upright !== 'off' ||
    !!props.projection ||
    (!!props.profileDistortion && bendsBy(on(props))),
  props: {
    profile: prop.lens({
      label: 'Lens profile',
      hint: 'The lens as measured (lensfun’s database), found from what the photo’s file says: its distortion, color fringes and vignetting undone.',
      default: null,
    }),
    profileDistortion: prop.number({
      label: 'Profile distortion',
      hint: 'How much of the profile’s distortion is undone; 100 is all of it.',
      default: 100,
      min: 0,
      max: 200,
      slider: true,
      visible: (values) => undoes(values, 'distortion'),
    }),
    profileVignetting: prop.number({
      label: 'Profile vignetting',
      hint: 'How much of the profile’s vignetting is undone; 100 is all of it.',
      default: 100,
      min: 0,
      max: 200,
      slider: true,
      visible: (values) => undoes(values, 'vignetting'),
    }),
    flat: prop.flat({
      label: 'White paper',
      hint: 'How uneven a photo of plain white paper by the same lens came out, measured: this photo is evened by it.',
      default: null,
      own: true,
    }),
    flatLight: prop.number({
      label: 'Even light',
      hint: 'How much of the darkness toward the edges the white paper showed is undone; the profile’s vignetting is then left out.',
      default: 100,
      min: 0,
      max: 100,
      slider: true,
      visible: (values) => !!values.flat,
    }),
    flatColor: prop.number({
      label: 'Even color',
      hint: 'How much of the color toward the edges the white paper showed is undone. With Even light at 0, only the color.',
      default: 100,
      min: 0,
      max: 100,
      slider: true,
      visible: (values) => !!values.flat,
    }),
    flatKnee: prop.number({
      label: 'Highlights start',
      hint: 'Where a RAW’s highlights were rolled off from: evened in the light before that.',
      default: 0,
      min: 0,
      max: 1,
      step: 0.001,
      told: true,
      visible: () => false,
    }),
    upright: prop.select({
      label: 'Upright',
      hint: 'Auto, Horizon, Vertical and Full are found in the photo once and written as Rotate and the two perspectives below, this left off; Guided straightens along the Guides.',
      default: 'off',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'auto', label: 'Auto' },
        { value: 'level', label: 'Horizon' },
        { value: 'vertical', label: 'Vertical' },
        { value: 'full', label: 'Full' },
        { value: 'guided', label: 'Guided' },
      ],
    }),
    guides: prop.strokes({
      label: 'Guides',
      hint: 'Up to four lines drawn along what should stand straight or lie level: each line from its first point to its last.',
      default: [],
      visible: (values) => values.upright === 'guided',
    }),
    distortion: slider(
      'Distortion',
      'Above 0 pulls in a bulging (barrel) lens; below 0 pushes out a pinched one.',
    ),
    vertical: slider(
      'Vertical perspective',
      'Below 0 widens the top, so buildings that lean back stand up.',
    ),
    horizontal: slider(
      'Horizontal perspective',
      'Above 0 widens the right side; below 0 the left.',
    ),
    projection: prop.number({
      label: 'Edge stretch',
      hint: 'Takes back how a wide lens stretches what is near the edges, faces most of all: 50 is all that 24 mm does, 75 all of 16 mm (35 mm equivalent). The photo stays filled.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    projectionKeeps: prop.select({
      label: 'Keeps',
      hint: 'Straight lines keeps walls and floors straight and faces in the corners a little stretched; Round faces makes every face as it is and bends lines near the edges a little.',
      default: 'lines',
      options: [
        { value: 'lines', label: 'Straight lines' },
        { value: 'faces', label: 'Round faces' },
      ],
      visible: (values) => Number(values.projection ?? 0) !== 0,
    }),
    rotate: prop.number({
      label: 'Rotate',
      hint: 'Turns the photo clockwise.',
      default: 0,
      min: -45,
      max: 45,
      step: 0.1,
      unit: '°',
      slider: true,
    }),
    aspect: slider('Aspect', 'Above 0 wider, below 0 taller.'),
    scale: prop.number({
      label: 'Scale',
      default: 100,
      min: 50,
      max: 150,
      unit: '%',
      slider: true,
    }),
    offsetX: slider('Offset across'),
    offsetY: slider('Offset down'),
    constrain: prop.boolean({
      label: 'Constrain crop',
      hint: 'Zooms in just enough that no empty edge shows.',
      default: false,
    }),
    fringeRed: slider(
      'Red/cyan fringe',
      'Moves the red against the green, to line up a red or cyan edge.',
    ),
    fringeBlue: slider(
      'Blue/yellow fringe',
      'Moves the blue against the green, to line up a blue or yellow edge.',
    ),
    purple: prop.number({
      label: 'Purple fringe',
      hint: 'Takes the color off purple edges beside hard contrast.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    green: prop.number({
      label: 'Green fringe',
      hint: 'Takes the color off green edges beside hard contrast.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    vignette: slider(
      'Lens vignetting',
      'Above 0 lightens the corners the lens darkened.',
    ),
    midpoint: prop.number({
      label: 'Midpoint',
      hint: 'How far out from the middle the correction starts.',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
      visible: (values) => Number(values.vignette ?? 0) !== 0,
    }),
  },
});

/** Upright's guides as lines: each traced guide's first and last points. */
export function guideLines(
  guides: readonly Stroke[],
): (readonly [number, number, number, number])[] {
  return guides.flatMap(({ points }) =>
    points.length >= 4
      ? [
          [
            points[0],
            points[1],
            points[points.length - 2],
            points[points.length - 1],
          ] as const,
        ]
      : [],
  );
}
