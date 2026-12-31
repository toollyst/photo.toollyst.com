import { PATTERNS, type PatternName } from '../../core/paint/pattern';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { UPRIGHT } from '../on-picture';

const NAMES: Record<PatternName, string> = {
  checker: 'Checkerboard',
  stripes: 'Stripes',
  dots: 'Dots',
  grid: 'Grid',
  diagonal: 'Diagonal stripes',
  crosshatch: 'Crosshatch',
  bricks: 'Bricks',
  waves: 'Waves',
  zigzag: 'Zigzag',
  triangles: 'Triangles',
};

/** The built-in patterns, for a select. */
export const PATTERN_OPTIONS = PATTERNS.map((value) => ({
  value,
  label: NAMES[value],
}));

const picture = (values: Record<string, unknown>) => values.pattern === 'image';
const builtIn = (values: Record<string, unknown>) => !picture(values);

export const pattern = defineLayer({
  kind: 'pattern',
  label: 'Pattern fill',
  description:
    'Covers the image with a repeating pattern, as Photoshop’s Pattern Fill does: a built-in one in two colors, or a picture defined as a pattern; scaled, turned and moved.',
  role: 'pixel',
  content: true,
  overlay: true,
  props: {
    pattern: prop.select({
      label: 'Pattern',
      default: 'checker',
      options: [...PATTERN_OPTIONS, { value: 'image', label: 'Picture' }],
    }),
    image: prop.asset({ label: 'Picture', default: '', visible: picture }),
    color: prop.color({
      label: 'Color',
      default: '#000000',
      alpha: true,
      visible: builtIn,
    }),
    background: prop.color({
      label: 'Background',
      default: '#ffffff',
      alpha: true,
      visible: builtIn,
    }),
    size: prop.number({
      of: 'short',
      label: 'Size',
      hint: 'How wide one repeat is, as % of the picture’s shorter side.',
      default: 10,
      min: 0.5,
      max: 100,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: builtIn,
    }),
    scale: prop.number({
      label: 'Scale',
      hint: 'The picture’s size in the pattern, as % of its own pixels.',
      default: 100,
      min: 1,
      max: 1000,
      unit: '%',
      slider: true,
      visible: picture,
    }),
    angle: prop.number({
      heading: UPRIGHT,
      label: 'Angle',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
    }),
    offsetX: prop.number({
      label: 'Shift across',
      hint: 'Moves the pattern, as % of one repeat.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    offsetY: prop.number({
      label: 'Shift down',
      hint: 'Moves the pattern, as % of one repeat.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
