import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';

type Values = Record<string, unknown>;
const method =
  (...methods: string[]) =>
  (values: Values) =>
    methods.includes(String(values.method ?? 'emboss'));

export const stylize = defineLayer({
  kind: 'stylize',
  label: 'Stylize',
  description:
    'Photoshop’s Stylize filters: emboss, find edges, solarize, oil paint, diffuse, wind, tiles, trace contour and extrude.',
  role: 'pixel',
  variants: 'method',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'emboss',
      options: [
        { value: 'emboss', label: 'Emboss' },
        { value: 'edges', label: 'Find edges' },
        { value: 'solarize', label: 'Solarize' },
        { value: 'oil', label: 'Oil paint' },
        { value: 'diffuse', label: 'Diffuse' },
        { value: 'wind', label: 'Wind' },
        { value: 'tiles', label: 'Tiles' },
        { value: 'contour', label: 'Trace contour' },
        { value: 'extrude', label: 'Extrude' },
      ],
    }),
    diffuse: prop.select({
      label: 'Mode',
      default: 'normal',
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'darken', label: 'Darken only' },
        { value: 'lighten', label: 'Lighten only' },
      ],
      visible: method('diffuse'),
    }),
    wind: prop.select({
      label: 'Method',
      default: 'wind',
      options: [
        { value: 'wind', label: 'Wind' },
        { value: 'blast', label: 'Blast' },
        { value: 'stagger', label: 'Stagger' },
      ],
      visible: method('wind'),
    }),
    from: prop.select({
      label: 'From',
      default: 'right',
      compass: ['right', null, 'left', null],
      options: [
        { value: 'right', label: 'Right' },
        { value: 'left', label: 'Left' },
      ],
      visible: method('wind'),
    }),
    tiles: prop.number({
      label: 'Tiles',
      hint: 'How many across the shorter side.',
      default: 10,
      min: 1,
      max: 99,
      slider: true,
      visible: method('tiles'),
    }),
    offset: prop.number({
      label: 'Maximum offset',
      hint: 'How far each tile may move, as a share of its size.',
      default: 10,
      min: 1,
      max: 99,
      unit: '%',
      slider: true,
      visible: method('tiles'),
    }),
    gaps: prop.select({
      label: 'Fill gaps with',
      default: 'background',
      options: [
        { value: 'background', label: 'Background color' },
        { value: 'inverse', label: 'Inverse image' },
        { value: 'unaltered', label: 'Unaltered image' },
      ],
      visible: method('tiles'),
    }),
    background: prop.color({
      label: 'Background',
      default: '#ffffff',
      visible: (values) =>
        method('tiles')(values) && values.gaps === 'background',
    }),
    level: prop.number({
      label: 'Level',
      hint: 'The brightness each channel’s lines follow.',
      default: 128,
      min: 0,
      max: 255,
      slider: true,
      visible: method('contour'),
    }),
    edge: prop.select({
      label: 'Edge',
      default: 'lower',
      options: [
        { value: 'lower', label: 'Lower' },
        { value: 'upper', label: 'Upper' },
      ],
      visible: method('contour'),
    }),
    angle: prop.number({
      heading: DIAL,
      label: 'Angle',
      hint: 'Where the light comes from.',
      default: 135,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: method('emboss'),
    }),
    height: prop.number({
      label: 'Height',
      hint: 'How deep the relief is.',
      default: 3,
      // Photoshop's Emboss is 1–100 px high (RT-180; was 10).
      min: 1,
      max: 100,
      sliderMax: 10,
      unit: 'px',
      slider: true,
      visible: method('emboss'),
    }),
    amount: prop.number({
      label: 'Amount',
      default: 100,
      min: 1,
      max: 500,
      unit: '%',
      slider: true,
      visible: method('emboss'),
    }),
    brush: prop.number({
      label: 'Brush size',
      hint: 'How wide the strokes are.',
      default: 4,
      min: 1,
      max: 30,
      unit: 'px',
      slider: true,
      visible: method('oil'),
    }),
    extrude: prop.select({
      label: 'Type',
      default: 'blocks',
      options: [
        { value: 'blocks', label: 'Blocks' },
        { value: 'pyramids', label: 'Pyramids' },
      ],
      visible: method('extrude'),
    }),
    blockSize: prop.number({
      label: 'Size',
      hint: 'Each block’s side.',
      default: 30,
      min: 2,
      max: 255,
      unit: 'px',
      slider: true,
      visible: method('extrude'),
    }),
    depth: prop.number({
      label: 'Depth',
      hint: 'How high the highest block rises.',
      default: 30,
      min: 1,
      max: 255,
      unit: 'px',
      slider: true,
      visible: method('extrude'),
    }),
    depthBy: prop.select({
      label: 'Depth by',
      default: 'random',
      options: [
        { value: 'random', label: 'Random' },
        { value: 'level', label: 'Level-based' },
      ],
      visible: method('extrude'),
    }),
    solid: prop.boolean({
      label: 'Solid front faces',
      hint: 'Each block’s face in its one color, not its piece of the picture.',
      default: false,
      visible: (values) =>
        method('extrude')(values) && values.extrude !== 'pyramids',
    }),
    maskIncomplete: prop.boolean({
      label: 'Mask incomplete blocks',
      hint: 'Blocks the edge cuts stay flat.',
      default: false,
      visible: method('extrude'),
    }),
  },
});
