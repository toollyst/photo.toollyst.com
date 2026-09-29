import { prop } from '../../schema';
import { defineLayer } from '../define';

const tiled = (values: Record<string, unknown>) => values.repeat === true;
const single = (values: Record<string, unknown>) => values.repeat !== true;

export const TEXT_FONTS = [
  { value: 'sans', label: 'Sans' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
  { value: 'impact', label: 'Impact' },
  { value: 'hand', label: 'Handwritten' },
  { value: 'rounded', label: 'Rounded' },
] as const;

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
] as const;

export const text = defineLayer({
  kind: 'text',
  label: 'Text',
  description:
    'Writes text on the image: captions, memes, watermarks and date stamps. Uses fonts the device already has.',
  role: 'pixel',
  props: {
    text: prop.text({
      label: 'Text',
      default: 'Your text',
      multiline: true,
      maxLength: 300,
    }),
    font: prop.select({ label: 'Font', default: 'sans', options: TEXT_FONTS }),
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
    }),
    color: prop.color({ label: 'Color', default: '#ffffff' }),
    uppercase: prop.boolean({ label: 'All caps', default: false }),
    position: prop.select({
      label: 'Position',
      default: 'bottom',
      options: TEXT_POSITIONS,
      visible: single,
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
      visible: single,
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
