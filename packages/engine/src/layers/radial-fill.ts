import { freeformIsSlow } from '../core/paint/freeform-gradient';
import { prop } from '../schema';

/*
 * Illustrator's freeform gradient (its points) and radial gradient on a
 * shape or path. The radial: where its middle is in
 * the box, how far it reaches (a share of the ellipse touching the box's
 * sides) and its focal point (where the first color is, toward the edge),
 * as the gradient annotator drags them.
 */

type Values = Record<string, unknown>;

/** The values a radial or freeform fill adds, in order. */
export const RADIAL_FILL_KEYS = [
  'fillPoints',
  'fillCenterX',
  'fillCenterY',
  'fillRadius',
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

/** The settings a radial fill adds, shown when `shows` and the fill is radial. */
export function radialFillProps(
  shows: (values: Values) => boolean = () => true,
) {
  const visible = (values: Values) =>
    shows(values) && values.fillStyle === 'radial';
  const place = (label: string) =>
    prop.number({
      label,
      hint: 'Where the gradient’s middle is, as a share of the box from its left or top.',
      default: 50,
      min: -100,
      max: 200,
      unit: '%',
      slider: true,
      visible,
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
  return {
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
      hint: 'How far it reaches, as a share of the ellipse touching the box’s sides.',
      default: 100,
      min: 1,
      max: 400,
      unit: '%',
      slider: true,
      visible,
    }),
    fillFocusX: focus('Focal point across'),
    fillFocusY: focus('Focal point down'),
  };
}
