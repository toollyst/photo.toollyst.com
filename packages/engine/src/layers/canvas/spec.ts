import { prop } from '../../schema';
import { defineLayer } from '../define';
import { ANCHOR_OPTIONS } from '../options';

/** The longest canvas side, in pixels. */
export const MAX_CANVAS = 16384;

export const canvas = defineLayer({
  kind: 'canvas',
  label: 'Canvas size',
  description:
    'Makes the canvas larger or smaller without scaling the picture: the picture stays at the anchor, and new space takes a color or stays clear.',
  role: 'geometry',
  props: {
    width: prop.number({
      label: 'Width',
      default: 1080,
      min: 1,
      max: MAX_CANVAS,
      unit: 'px',
    }),
    height: prop.number({
      label: 'Height',
      default: 1080,
      min: 1,
      max: MAX_CANVAS,
      unit: 'px',
    }),
    anchor: prop.select({
      label: 'Anchor',
      hint: 'Where the picture stays as the canvas changes.',
      default: 'center',
      options: ANCHOR_OPTIONS,
    }),
    color: prop.color({
      label: 'New space',
      hint: 'What fills the canvas around the picture.',
      default: '#ffffff',
      alpha: true,
    }),
  },
});
