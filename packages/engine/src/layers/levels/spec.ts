import { LEVELS_CHANNELS } from '../../adjust/levels';
import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

const byHand = (values: Record<string, unknown>) => values.auto !== true;

const level = (label: string, value: number, min: number, max: number) =>
  prop.number({
    label,
    default: value,
    min,
    max,
    slider: true,
    visible: byHand,
  });

/** Red, green and blue's own levels, before those of all three. */
const channels = Object.fromEntries(
  LEVELS_CHANNELS.flatMap((channel) => {
    const name = channel[0].toUpperCase() + channel.slice(1);
    return [
      [`${channel}Black`, level(`${name} black point`, 0, 0, 253)],
      [`${channel}White`, level(`${name} white point`, 255, 2, 255)],
      [
        `${channel}Gamma`,
        prop.number({
          label: `${name} midtones`,
          default: 1,
          min: 0.1,
          max: 9.99,
          step: 0.01,
          slider: true,
          visible: byHand,
        }),
      ],
      [`${channel}OutputBlack`, level(`${name} output black`, 0, 0, 255)],
      [`${channel}OutputWhite`, level(`${name} output white`, 255, 0, 255)],
    ];
  }),
) as Record<
  `${(typeof LEVELS_CHANNELS)[number]}${'Black' | 'White' | 'Gamma' | 'OutputBlack' | 'OutputWhite'}`,
  NumberProp
>;

export const levels = defineLayer({
  kind: 'levels',
  label: 'Levels',
  description:
    'Sets the black and white points. Auto finds them from the photo, which fixes flat or hazy shots.',
  role: 'pixel',
  keepsScene: true,
  props: {
    auto: prop.boolean({ label: 'Automatic', default: true }),
    perChannel: prop.boolean({
      label: 'Fix color cast',
      hint: 'Balances red, green and blue separately, which removes yellow or blue tints.',
      default: true,
      visible: (values) => values.auto === true,
    }),
    clip: prop.number({
      label: 'Clip',
      hint: 'Share of the darkest and brightest pixels allowed to turn pure black or white.',
      default: 0.5,
      min: 0,
      max: 5,
      step: 0.1,
      unit: '%',
      visible: (values) => values.auto === true,
    }),
    black: prop.number({
      label: 'Black point',
      default: 0,
      min: 0,
      max: 253,
      slider: true,
      visible: byHand,
    }),
    white: prop.number({
      label: 'White point',
      default: 255,
      min: 2,
      max: 255,
      slider: true,
      visible: byHand,
    }),
    gamma: prop.number({
      label: 'Midtones',
      hint: 'Above 1 brightens the middle tones, below 1 darkens them.',
      default: 1,
      min: 0.1,
      max: 9.99,
      step: 0.01,
      slider: true,
    }),
    // Photoshop's output levels: where black and white go.
    outputBlack: prop.number({
      label: 'Output black',
      hint: 'Lifts the darkest tone to this level, which fades the shadows.',
      default: 0,
      min: 0,
      max: 255,
      slider: true,
    }),
    outputWhite: prop.number({
      label: 'Output white',
      hint: 'Lowers the brightest tone to this level, which dims the highlights.',
      default: 255,
      min: 0,
      max: 255,
      slider: true,
    }),
    hold: prop.boolean({
      label: 'Stop at the points',
      hint: 'Tones past the black and white points become them, as in Photoshop’s 8 and 16 bits. Off, what is past them is kept, and a later layer can bring it back.',
      default: false,
    }),
    ...channels,
  },
});
