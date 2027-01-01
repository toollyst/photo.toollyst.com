import { prop } from '../../schema';
import { defineLayer } from '../define';

type Values = Record<string, unknown>;
const two = (values: Values) => values.look === 'two';
const table = (values: Values) => !two(values);

/** The most colors a table has: what a PNG-8 and a GIF hold. */
export const MOST_COLORS = 256;

export const fewColors = defineLayer({
  kind: 'few-colors',
  label: 'Few colors',
  description:
    'Draws the picture in few colors, as Photoshop’s Indexed Color and Bitmap modes do: a table chosen from the picture or your own, or two colors by how light it is, the shades between mixed of them. What shows is what a PNG-8 or a GIF holds.',
  role: 'pixel',
  keepsScene: true,
  props: {
    look: prop.select({
      label: 'Drawn in',
      default: 'table',
      options: [
        { value: 'table', label: 'A table of them' },
        { value: 'two', label: 'Two' },
      ],
    }),
    from: prop.select({
      label: 'Chosen from',
      default: 'picture',
      options: [
        { value: 'picture', label: 'The picture' },
        { value: 'own', label: 'My colors' },
      ],
      visible: table,
    }),
    count: prop.number({
      label: 'How many colors',
      default: 32,
      min: 2,
      max: MOST_COLORS,
      slider: true,
      visible: (values) => table(values) && values.from !== 'own',
    }),
    table: prop.colors({
      label: 'Color table',
      hint: 'Colors kept in the table, each maybe drawn as another; with My colors, all there are.',
      default: [],
      most: MOST_COLORS,
      visible: table,
    }),
    ink: prop.color({ label: 'Ink', default: '#000000', visible: two }),
    paper: prop.color({
      label: 'Paper',
      default: '#ffffff',
      alpha: true,
      visible: two,
    }),
    level: prop.number({
      label: 'Level',
      hint: 'How light it has to be to be paper: higher is more ink.',
      default: 128,
      min: 1,
      max: 255,
      slider: true,
      visible: two,
    }),
    mixing: prop.select({
      label: 'Shades between',
      hint: 'How what the colors lack is mixed of them.',
      default: 'even',
      options: [
        { value: 'even', label: 'Even grain' },
        { value: 'spread', label: 'Handed on' },
        { value: 'woven', label: 'Woven' },
        { value: 'none', label: 'None' },
      ],
    }),
    amount: prop.number({
      label: 'Grain',
      hint: 'How much of a shade is mixed: less leaves flatter colors.',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.mixing !== 'none',
    }),
  },
});
