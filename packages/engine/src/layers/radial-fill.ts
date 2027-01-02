import { freeformIsSlow } from '../core/paint/freeform-gradient';
import { prop } from '../schema';

/*
 * Illustrator's gradients on a shape or path, as its gradient annotator
 * drags them. A linear one's ends along its line; the freeform's points;
 * the radial's middle in the box, how far it reaches (a share of the
 * ellipse touching the box's sides) and its focal point (where the first
 * color is, toward the edge). Photoshop's others run from a middle too: a
 * radial one that stays a circle, a reflected one (the same both ways), one
 * that turns round it and one in squares.
 */

type Values = Record<string, unknown>;

/** The fills that run from a middle out, however they are shaped. */
const FROM_MIDDLE = ['radial', 'reflected', 'angle', 'diamond'];

/** Whether the fill is a gradient through its colors: not a freeform one. */
export const gradedFill = (values: Values) =>
  values.fillStyle === 'gradient' ||
  FROM_MIDDLE.includes(String(values.fillStyle));

/** Whether it is one that is turned to an angle. */
export const turnedFill = (values: Values) =>
  gradedFill(values) && values.fillStyle !== 'radial';

/** The values a linear, radial or freeform fill adds, in order; how its colors are mixed first. */
export const RADIAL_FILL_KEYS = [
  'fillBetween',
  'fillFrom',
  'fillTo',
  'fillPoints',
  'fillCenterX',
  'fillCenterY',
  'fillRadius',
  'fillRound',
  'fillFocusX',
  'fillFocusY',
] as const;

/**
 * Says so (`status`) when the freeform fill these values ask for has
 * points enough to take a while: every point weighs on every pixel. The
 * GPU engine gives the `pixels` of its picture: it works the fill out at
 * each of them.
 */
export function sayIfFreeformSlow(
  values: { fillStyle?: unknown; fillPoints?: readonly unknown[] },
  status: (message: string) => void,
  pixels?: number,
) {
  if (
    values.fillStyle === 'freeform' &&
    freeformIsSlow(values.fillPoints ?? [], pixels)
  )
    status('Blending the gradient…');
}

/** The settings a linear, a radial and a freeform fill add, each shown when `shows` and the fill is one. */
export function radialFillProps(
  shows: (values: Values) => boolean = () => true,
) {
  const visible = (values: Values) =>
    shows(values) && values.fillStyle === 'radial';
  const middle = (values: Values) =>
    shows(values) && FROM_MIDDLE.includes(String(values.fillStyle));
  const place = (label: string) =>
    prop.number({
      label,
      hint: 'Where the gradient’s middle is, as a share of the box from its left or top.',
      default: 50,
      min: -100,
      max: 200,
      unit: '%',
      slider: true,
      visible: middle,
    });
  const focus = (label: string) =>
    prop.number({
      label,
      hint: 'Where the first color is, as a share of the way from the middle to the edge; 0 is the middle.',
      default: 0,
      min: -99,
      max: 99,
      unit: '%',
      slider: true,
      visible,
    });
  const end = (label: string, hint: string, start: number) =>
    prop.number({
      label,
      hint,
      default: start,
      min: -1000,
      max: 1000,
      sliderMin: 0,
      sliderMax: 100,
      unit: '%',
      slider: true,
      visible: (values) => shows(values) && values.fillStyle === 'gradient',
    });
  return {
    fillFrom: end(
      'Gradient starts at',
      'Where along its line the first color is: 0 is one side of the box.',
      0,
    ),
    fillTo: end(
      'Gradient ends at',
      'Where along its line the last color is: 100 is the other side of the box.',
      100,
    ),
    fillPoints: prop.colorPoints({
      label: 'Gradient points',
      hint: 'A freeform gradient’s colors, each at a place in the box and reaching as far as its spread; between them they blend. None: the fill and the gradient end, corner to corner.',
      default: [],
      visible: (values) => shows(values) && values.fillStyle === 'freeform',
    }),
    fillCenterX: place('Gradient middle across'),
    fillCenterY: place('Gradient middle down'),
    fillRadius: prop.number({
      label: 'Gradient size',
      hint: 'How far it reaches: a radial one as a share of the ellipse touching the box’s sides, the others and a circle of half the box’s longer side.',
      default: 100,
      min: 0.1,
      max: 400,
      unit: '%',
      slider: true,
      visible: (values) => middle(values) && values.fillStyle !== 'angle',
    }),
    fillRound: prop.boolean({
      label: 'Gradient is a circle',
      hint: 'A circle in any box; off, it is stretched to the box as an ellipse.',
      default: false,
      visible,
    }),
    fillFocusX: focus('Focal point across'),
    fillFocusY: focus('Focal point down'),
  };
}
