import { FRAMES } from '../../core/drawn/frame';
import { FULL_PLACEMENT } from '../../core/place/placement';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';
import { frameVector } from './vector';

const LABELS: Readonly<Record<(typeof FRAMES)[number], string>> = {
  wood: 'Wood',
  gilded: 'Gilded',
  black: 'Black and gold',
  mat: 'Mat',
  lines: 'Lines',
  deco: 'Art deco',
  vine: 'Vine',
  garland: 'Garland',
  flowers: 'Flowers',
  dots: 'Dots',
  waves: 'Waves',
  scrolls: 'Scrolls',
  stamp: 'Postage stamp',
};
const MOULDED = ['wood', 'gilded', 'black', 'mat'];
const WILD = ['wood', 'vine', 'garland', 'flowers'];
const mine = ({ colors }: Record<string, unknown>) => colors === 'mine';

export const pictureFrame = defineLayer({
  kind: 'picture-frame',
  label: 'Picture frame',
  description:
    'Draws a frame over the edges of the picture, as Photoshop’s Render › Picture Frame does, in outlines that stay sharp at any size: mouldings of wood, gold or black lacquer, a mat, lines, art deco, a vine, a garland, flowers, dots, waves, scrolls or a postage stamp. Its corners always meet.',
  role: 'pixel',
  content: true,
  overlay: true,
  variants: 'style',
  vector: frameVector,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    style: prop.select({
      label: 'Frame',
      default: 'wood',
      options: FRAMES.map((value) => ({ value, label: LABELS[value] })),
    }),
    size: prop.number({
      of: 'short',
      label: 'Width',
      hint: 'A share of the shorter side of the picture.',
      default: 10,
      min: 0.5,
      max: 50,
      sliderMax: 30,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    margin: prop.number({
      of: 'short',
      label: 'Margin',
      hint: 'How far in from the edge it begins.',
      default: 0,
      min: 0,
      max: 45,
      sliderMax: 20,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    detail: prop.number({
      label: 'Ornament size',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
      visible: ({ style }) => style !== 'black' && style !== 'mat',
    }),
    colors: prop.select({
      label: 'Coloring',
      default: 'own',
      options: [
        { value: 'own', label: 'Its own' },
        { value: 'mine', label: 'Chosen by you' },
      ],
    }),
    color: prop.color({ label: 'Color', default: '#8a5a33', visible: mine }),
    second: prop.color({
      label: 'Second color',
      default: '#5d3a1f',
      visible: mine,
    }),
    light: prop.number({
      heading: DIAL,
      label: 'Light from',
      hint: 'Where the light comes from, counterclockwise from the right.',
      default: 120,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: ({ style }) => MOULDED.includes(String(style)),
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number draws its leaves and its grain another way.',
      default: 1,
      min: 1,
      max: 9999,
      visible: ({ style }) => WILD.includes(String(style)),
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'What it goes round: the whole picture by default.',
      default: FULL_PLACEMENT,
    }),
  },
});
