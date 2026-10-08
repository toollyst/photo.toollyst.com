import { prop } from '../../schema';
import { defineLayer } from '../define';
import { GOOGLE_FONT, GOOGLE_FONTS } from './fonts';
import { anchoredBox, textAspect } from './layout';
import { textVector } from './vector';

const tiled = (values: Record<string, unknown>) => values.repeat === true;
const single = (values: Record<string, unknown>) => values.repeat !== true;
/** Placed by hand: the box on the photo sets where it goes and how big it is. */
const free = (values: Record<string, unknown>) =>
  single(values) && values.position === 'free';
/** Wrapped in its box at a set size, rather than filling the box. */
const wrapped = (values: Record<string, unknown>) =>
  free(values) && values.fit === 'wrap';

const DEVICE = 'This device';

export const TEXT_FONTS = [
  { value: 'sans', label: 'Sans', group: DEVICE },
  { value: 'serif', label: 'Serif', group: DEVICE },
  { value: 'mono', label: 'Mono', group: DEVICE },
  { value: 'impact', label: 'Impact', group: DEVICE },
  { value: 'hand', label: 'Handwritten', group: DEVICE },
  { value: 'rounded', label: 'Rounded', group: DEVICE },
  // Google Fonts, loaded the first time text uses one (fonts.ts).
  ...GOOGLE_FONTS.map(({ family, kind }) => ({
    value: `${GOOGLE_FONT}${family}`,
    label: family,
    group: kind,
  })),
];

export const TEXT_POSITIONS = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top', label: 'Top' },
  { value: 'top-right', label: 'Top right' },
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'free', label: 'Anywhere' },
] as const;

export const text = defineLayer({
  kind: 'text',
  label: 'Text',
  description:
    'Writes text on the image: captions, memes, watermarks and date stamps. Uses fonts the device already has.',
  role: 'pixel',
  content: true,
  vector: textVector,
  overlay: true,
  handles: {
    type: 'transform',
    prop: 'placement',
    aspect: textAspect,
    anchor: { prop: 'position', free: 'free', box: anchoredBox },
  },
  props: {
    text: prop.text({
      label: 'Text',
      default: 'Your text',
      multiline: true,
      maxLength: 300,
    }),
    font: prop.select({
      label: 'Font',
      default: 'sans',
      options: TEXT_FONTS,
      search: true,
      preview: 'font',
    }),
    weight: prop.select({
      label: 'Weight',
      default: 700,
      options: [
        { value: 400, label: 'Regular' },
        { value: 700, label: 'Bold' },
        { value: 900, label: 'Black' },
      ],
    }),
    size: prop.number({
      label: 'Size',
      hint: 'A share of the shorter side of the image.',
      default: 8,
      min: 1,
      max: 40,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => !free(values) || wrapped(values),
    }),
    color: prop.color({ label: 'Color', default: '#ffffff' }),
    uppercase: prop.boolean({ label: 'All caps', default: false }),
    align: prop.select({
      label: 'Align',
      hint: 'How the lines line up. Auto follows where the text sits.',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' },
      ],
    }),
    lineHeight: prop.number({
      label: 'Line spacing',
      hint: 'Distance between lines, per line of text.',
      default: 1.2,
      min: 0.7,
      max: 3,
      step: 0.05,
      unit: '×',
      slider: true,
    }),
    letterSpacing: prop.number({
      label: 'Letter spacing',
      hint: 'Room between letters, as a share of the font size.',
      default: 0,
      min: -10,
      max: 60,
      step: 1,
      unit: '%',
      slider: true,
    }),
    position: prop.select({
      label: 'Position',
      hint: 'Anywhere lets you drag the text on the photo, resize it and turn it.',
      default: 'bottom',
      options: TEXT_POSITIONS,
      visible: single,
    }),
    placement: prop.transform({
      label: 'Box',
      hint: 'Drag it on the photo. The corners resize the text, the round handle turns it.',
      default: { x: 0.2, y: 0.4, width: 0.6, height: 0.2, rotation: 0 },
      visible: free,
    }),
    fit: prop.select({
      label: 'In the box',
      hint: 'Fill: the text grows to fill its box. Wrap: the text keeps its size and breaks into lines at the box’s width, like a paragraph.',
      default: 'fill',
      options: [
        { value: 'fill', label: 'Fill the box' },
        { value: 'wrap', label: 'Wrap lines' },
      ],
      visible: free,
    }),
    margin: prop.number({
      label: 'Margin',
      hint: 'Space from the edge, as a share of the shorter side.',
      default: 5,
      min: 0,
      max: 45,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => single(values) && !free(values),
    }),
    outline: prop.color({
      label: 'Outline',
      default: 'transparent',
      alpha: true,
    }),
    outlineWidth: prop.number({
      label: 'Outline width',
      default: 12,
      min: 1,
      max: 40,
      unit: '%',
      slider: true,
      visible: (values) => values.outline !== 'transparent',
    }),
    shadow: prop.boolean({ label: 'Shadow', default: false }),
    background: prop.color({
      label: 'Box behind text',
      default: 'transparent',
      alpha: true,
      visible: single,
    }),
    repeat: prop.boolean({
      label: 'Repeat across the image',
      hint: 'Tiles the text, like a watermark.',
      default: false,
    }),
    angle: prop.number({
      label: 'Angle',
      default: -30,
      min: -90,
      max: 90,
      unit: '°',
      slider: true,
      visible: tiled,
    }),
    gap: prop.number({
      label: 'Spacing',
      default: 80,
      min: 10,
      max: 400,
      unit: '%',
      slider: true,
      visible: tiled,
    }),
  },
});
