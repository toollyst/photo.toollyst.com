import type { PathData } from '../../core/path/vector-path';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';

/** From low in the picture up, bent a little. */
const RISES: PathData = [
  {
    closed: false,
    points: [
      { x: 0.5, y: 0.88, out: { x: 0.5, y: 0.68 } },
      { x: 0.52, y: 0.3, in: { x: 0.44, y: 0.5 } },
    ],
  },
];

const rising = ({ flame: kind }: Record<string, unknown>) => kind === 'rising';

export const flame = defineLayer({
  kind: 'flame',
  label: 'Flame',
  description:
    'Draws fire along a line, as Photoshop’s Render › Flame does: one flame whose body goes along it, many that rise from it (a burning edge, a word, a ring), or a candle’s. The line’s points are dragged on the picture.',
  role: 'pixel',
  content: true,
  overlay: true,
  variants: 'flame',
  places: [
    { type: 'path', label: 'Flame line', prop: 'path', oneWay: () => true },
  ],
  props: {
    flame: prop.select({
      label: 'Flame',
      default: 'along',
      options: [
        { value: 'along', label: 'Along a line' },
        { value: 'rising', label: 'Rising from the line' },
        { value: 'candle', label: 'Candle' },
      ],
    }),
    path: prop.path({
      label: 'Flame line',
      whole: true,
      free: 'anywhere',
      hint: 'The line it burns along, from its foot to its tip, or that it rises from: 0–1 of the picture.',
      default: RISES,
    }),
    width: prop.number({
      of: 'short',
      label: 'Width',
      hint: 'How wide a flame is, a share of the shorter side.',
      default: 24,
      min: 0.5,
      max: 200,
      sliderMax: 80,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    length: prop.number({
      of: 'short',
      label: 'Height',
      hint: 'How high they rise, a share of the shorter side.',
      default: 35,
      min: 1,
      max: 300,
      sliderMax: 100,
      unit: '%',
      slider: true,
      visible: rising,
    }),
    tongues: prop.number({
      label: 'Flames',
      default: 24,
      min: 1,
      max: 400,
      sliderMax: 100,
      slider: true,
      visible: rising,
    }),
    direction: prop.number({
      heading: DIAL,
      label: 'They rise to',
      hint: 'Counterclockwise from the right; 90 is up.',
      default: 90,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: rising,
    }),
    turbulence: prop.number({
      label: 'Turbulence',
      hint: 'How wild it is; 0 burns still.',
      default: 55,
      min: 0,
      max: 100,
      slider: true,
    }),
    detail: prop.number({
      label: 'Detail',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
    glow: prop.number({
      label: 'Glow',
      hint: 'The light round it.',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
    hot: prop.color({ label: 'Hottest', default: '#fff4be' }),
    color: prop.color({ label: 'Flame color', default: '#ff700a' }),
    edge: prop.color({ label: 'Edge', default: '#961400' }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number burns another way.',
      default: 1,
      min: 1,
      max: 9999,
    }),
  },
});
