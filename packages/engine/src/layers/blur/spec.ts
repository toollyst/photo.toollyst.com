import { prop } from '../../schema';
import { defineLayer } from '../define';
import { REGION_PROPS } from '../region';

type Values = Record<string, unknown>;
const method =
  (...methods: string[]) =>
  (values: Values) =>
    methods.includes(String(values.method ?? 'gaussian'));

export const blur = defineLayer({
  kind: 'blur',
  label: 'Blur',
  description:
    'Softens the image, everywhere or only inside or outside a frame: an even blur, or Photoshop’s motion, spin, zoom, surface and lens blurs.',
  role: 'pixel',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'gaussian',
      options: [
        { value: 'gaussian', label: 'Gaussian' },
        { value: 'box', label: 'Box' },
        { value: 'motion', label: 'Motion' },
        { value: 'spin', label: 'Spin' },
        { value: 'zoom', label: 'Zoom' },
        { value: 'surface', label: 'Surface' },
        { value: 'lens', label: 'Lens' },
      ],
    }),
    radius: prop.number({
      of: 'short',
      label: 'Strength',
      hint: 'A share of the shorter side of the image.',
      default: 1.5,
      min: 0.1,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: method('gaussian', 'box', 'surface', 'lens'),
    }),
    angle: prop.number({
      label: 'Angle',
      hint: 'The direction things moved in.',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: method('motion'),
    }),
    distance: prop.number({
      of: 'short',
      label: 'Distance',
      hint: 'How far things moved, a share of the shorter side.',
      default: 3,
      min: 0.1,
      max: 30,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: method('motion'),
    }),
    spin: prop.number({
      label: 'Spin',
      hint: 'How far it turned while the shutter was open.',
      default: 10,
      min: 1,
      max: 90,
      unit: '°',
      slider: true,
      visible: method('spin'),
    }),
    zoom: prop.number({
      label: 'Zoom',
      hint: 'How much it zoomed while the shutter was open.',
      default: 20,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
      visible: method('zoom'),
    }),
    centerX: prop.number({
      label: 'Center across',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: method('spin', 'zoom'),
    }),
    centerY: prop.number({
      label: 'Center down',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: method('spin', 'zoom'),
    }),
    edges: prop.number({
      label: 'Edge threshold',
      hint: 'Differences under this are smoothed; bigger ones are edges and stay.',
      default: 15,
      min: 2,
      max: 255,
      slider: true,
      visible: method('surface'),
    }),
    highlights: prop.number({
      label: 'Highlight brightness',
      hint: 'How much bright spots bloom into bokeh.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
      visible: method('lens'),
    }),
    highlightLevel: prop.number({
      label: 'Highlight level',
      hint: 'How bright a spot must be to bloom.',
      default: 230,
      min: 0,
      max: 255,
      slider: true,
      visible: method('lens'),
    }),
    ...REGION_PROPS,
  },
  handles: { type: 'rect', prop: 'area' },
});
