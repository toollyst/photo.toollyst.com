import { MAX_CANVAS } from '../../core/place/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { placeOn } from '../on-picture';

type Values = Record<string, unknown>;
const method =
  (...methods: string[]) =>
  (values: Values) =>
    methods.includes(String(values.method ?? 'spherize'));

/** What a method works round, dragged on the photo; a wave has none. */
const center = (label: string, down?: string) =>
  placeOn(label, {
    down,
    hint: 'What the effect is centered on, a share of the photo.',
    visible: (values) => !method('wave', 'ripple')(values),
  });

export const distort = defineLayer({
  kind: 'distort',
  label: 'Distort',
  description:
    'Bends the picture as Photoshop’s Distort filters do: spherize, pinch, twirl, wave, ripple, zigzag and polar coordinates.',
  role: 'pixel',
  variants: 'method',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'spherize',
      options: [
        { value: 'spherize', label: 'Spherize' },
        { value: 'pinch', label: 'Pinch' },
        { value: 'twirl', label: 'Twirl' },
        { value: 'wave', label: 'Wave' },
        { value: 'ripple', label: 'Ripple' },
        { value: 'zigzag', label: 'Zigzag' },
        { value: 'polar', label: 'Rectangular to polar' },
        { value: 'rectangular', label: 'Polar to rectangular' },
      ],
    }),
    amount: prop.number({
      label: 'Amount',
      hint: 'Above 0 swells (spherize) or squeezes in (pinch); below 0 the other way.',
      default: 50,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
      visible: method('spherize', 'pinch', 'zigzag'),
    }),
    angle: prop.number({
      handed: true,
      label: 'Angle',
      hint: 'How far the middle turns; the edge stays.',
      default: 50,
      min: -999,
      max: 999,
      unit: '°',
      slider: true,
      visible: method('twirl'),
    }),
    waves: prop.number({
      label: 'Waves',
      hint: 'How many waves or ridges across the picture.',
      default: 5,
      // Photoshop's Wave is 1–999 px long: a 1 px wave on the largest
      // canvas is this many across it (RT-180b; was 40).
      min: 1,
      max: MAX_CANVAS,
      sliderMax: 40,
      slider: true,
      visible: method('wave', 'ripple', 'zigzag'),
    }),
    height: prop.number({
      of: 'short',
      label: 'Height',
      hint: 'How far the waves move pixels, a share of the shorter side.',
      default: 1.5,
      // Photoshop's Wave moves 1–999 px (RT-180; was 0.1–20%).
      min: 0.005,
      max: 100,
      sliderMin: 0.1,
      sliderMax: 20,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: method('wave', 'ripple'),
    }),
    centerX: center('Center across', 'centerY'),
    centerY: center('Center down'),
  },
  // Polar to rectangular has a center but no place for it on the result: it
  // is where the picture under it is read from.
  handles: {
    type: 'points',
    points: [
      {
        x: 'centerX',
        y: 'centerY',
        label: 'Center of the effect',
        visible: method('spherize', 'pinch', 'twirl', 'zigzag', 'polar'),
      },
    ],
  },
});
