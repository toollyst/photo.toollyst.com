import { prop } from '../schema';
import { PATTERN_OPTIONS } from './pattern/spec';

/*
 * Illustrator's pattern swatches as a fill: a shape or path filled with a
 * built-in pattern in its fill color over a background, its size a share
 * of the picture's shorter side, turned, starting at the box's corner so it
 * moves and turns with the artwork. Shapes and paths both take these.
 */

type Values = Record<string, unknown>;

/** Whether `values` fill with a pattern. */
export const patterned = (values: Values) => values.fillStyle === 'pattern';

/** The fill type's choices shapes and paths have. */
export const FILL_STYLE_OPTIONS = [
  { value: 'solid', label: 'Color' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'radial', label: 'Radial' },
  { value: 'pattern', label: 'Pattern' },
];

/** The settings a pattern fill adds, shown when `shows` and the fill is a pattern. */
export function patternFillProps(
  shows: (values: Values) => boolean = () => true,
) {
  const visible = (values: Values) => shows(values) && patterned(values);
  return {
    fillPattern: prop.select({
      label: 'Pattern',
      default: 'dots',
      options: PATTERN_OPTIONS,
      visible,
    }),
    fillPatternBackground: prop.color({
      label: 'Pattern background',
      default: 'transparent',
      alpha: true,
      visible,
    }),
    fillPatternSize: prop.number({
      of: 'short',
      label: 'Pattern size',
      hint: 'How wide one repeat is, as % of the picture’s shorter side.',
      default: 5,
      min: 0.5,
      max: 100,
      step: 0.1,
      unit: '%',
      slider: true,
      visible,
    }),
    fillPatternAngle: prop.number({
      label: 'Pattern angle',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible,
    }),
  };
}

/** The keys a pattern fill keeps, for what copies or compares a fill. */
export const PATTERN_FILL_KEYS = Object.keys(patternFillProps());
