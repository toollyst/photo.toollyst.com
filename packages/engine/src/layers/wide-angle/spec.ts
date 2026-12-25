import type {
  WideAngleCorrection,
  WideAngleSettings,
} from '../../filters/wide-angle';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';

const traced = (label: string, hint: string) =>
  prop.strokes({ label, hint, default: [] });

/**
 * Adaptive Wide Angle, as in Photoshop: a wide or fisheye lens undone, and
 * lines traced along what should be straight made so. A traced line is a
 * stroke of points along it, in 0–1 of the picture; two points are enough
 * for a fisheye's curve, which the lens bends as it should.
 */
export const wideAngle = defineLayer({
  kind: 'wide-angle',
  label: 'Adaptive wide angle',
  description:
    'Undoes a wide or fisheye lens and straightens lines you trace along a horizon, a wall or a building, as if shot with a straight lens.',
  role: 'pixel',
  bends: () => true,
  props: {
    correction: prop.select({
      label: 'Correction',
      hint: 'Fisheye undoes the lens’s round bend by its focal length; Perspective keeps the lens and only straightens the traced lines. Full spherical turns a 360° panorama (2:1) so its traced uprights stand straight and its level lines lie on the horizon.',
      default: 'fisheye',
      options: [
        { value: 'fisheye', label: 'Fisheye' },
        { value: 'perspective', label: 'Perspective' },
        { value: 'spherical', label: 'Full spherical' },
      ],
    }),
    focal: prop.number({
      label: 'Focal length',
      hint: 'The lens’s focal length, 35 mm equivalent: shorter bends more.',
      min: 4,
      max: 50,
      step: 0.5,
      default: 15,
      slider: true,
    }),
    scale: prop.number({
      label: 'Scale',
      hint: 'How big the result is drawn: smaller shows the corners the correction pulled in.',
      min: 50,
      max: 200,
      default: 100,
      slider: true,
    }),
    lines: traced(
      'Straight lines',
      'Lines traced along what should be straight, any way they run: each a stroke of points along it.',
    ),
    horizontals: traced(
      'Level lines',
      'Lines traced along what should be straight and level, as a horizon.',
    ),
    verticals: traced(
      'Upright lines',
      'Lines traced along what should be straight and upright, as a wall’s edge.',
    ),
  },
});

/** The layer's values as `filters/wide-angle.ts` reads them. */
export function wideAngleSettings(
  props: PropsOf<typeof wideAngle.props>,
): WideAngleSettings {
  return {
    correction: String(props.correction) as WideAngleCorrection,
    focal: props.focal,
    scale: props.scale,
    lines: props.lines,
    horizontals: props.horizontals,
    verticals: props.verticals,
  };
}
