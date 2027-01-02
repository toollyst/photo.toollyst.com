import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';
import { HUE_RANGES } from './color';

type RangeId = (typeof HUE_RANGES)[number]['id'];
type End =
  | 'Hue'
  | 'Saturation'
  | 'Lightness'
  | 'From'
  | 'Full'
  | 'Fades'
  | 'To';

const percent = (label: string, hint?: string) =>
  prop.number({
    label,
    ...(hint ? { hint } : {}),
    default: 0,
    min: -100,
    max: 100,
    slider: true,
  });
const turned = (label: string) =>
  prop.number({
    label,
    default: 0,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
  });
const edge = (label: string, value: number) =>
  prop.number({ label, default: value, min: 0, max: 360, unit: '°' });

/** Each range's three changes, then its four edges round the color wheel. */
const ranges = Object.fromEntries(
  HUE_RANGES.flatMap(({ id, label, edges: [from, full, fades, to] }) => [
    [`${id}Hue`, turned(`${label} hue`)],
    [`${id}Saturation`, percent(`${label} saturation`)],
    [`${id}Lightness`, percent(`${label} lightness`)],
    [`${id}From`, edge(`${label} start at`, from)],
    [`${id}Full`, edge(`${label} full from`, full)],
    [`${id}Fades`, edge(`${label} full to`, fades)],
    [`${id}To`, edge(`${label} end at`, to)],
  ]),
) as Record<`${RangeId}${End}`, NumberProp>;

export const hueSaturation = defineLayer({
  kind: 'hue-saturation',
  label: 'Hue/Saturation',
  description:
    'Photoshop’s Hue/Saturation: turns, strengthens and lightens all colors, and each of six ranges of hue on top, whose edges on the color wheel can be moved.',
  role: 'pixel',
  keepsScene: true,
  props: {
    hue: turned('Hue'),
    saturation: percent(
      'Saturation',
      '100 takes every color as strong as it goes, −100 leaves gray.',
    ),
    lightness: percent('Lightness'),
    ...ranges,
  },
});
