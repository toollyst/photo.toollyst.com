import { MAX_CANVAS } from '../../core/place/geometry';
import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';
import { ANCHOR_OPTIONS, anchorShare } from '../options';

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
    // Grown first to one side and then to another: where the picture is
    // then, told by one step.
    shiftX: prop.number({
      label: 'Moved across',
      hint: 'How far right of the anchor the picture is, in pixels.',
      default: 0,
      min: -MAX_CANVAS,
      max: MAX_CANVAS,
      unit: 'px',
    }),
    shiftY: prop.number({
      label: 'Moved down',
      hint: 'How far under the anchor the picture is, in pixels.',
      default: 0,
      min: -MAX_CANVAS,
      max: MAX_CANVAS,
      unit: 'px',
    }),
    color: prop.color({
      label: 'New space',
      hint: 'What fills the canvas around the picture.',
      default: '#ffffff',
      alpha: true,
    }),
  },
  size: (_, values): Size | null => canvasSizeAt(values, 1),
});

/** The canvas asked, in pixels of a picture `scale` times the full size (a preview's). */
export function canvasSizeAt(
  values: Pick<PropsOf<typeof canvas.props>, 'width' | 'height'>,
  scale: number,
): Size {
  return {
    width: Math.max(1, Math.round(values.width * scale)),
    height: Math.max(1, Math.round(values.height * scale)),
  };
}

/** Where the picture's top left is on the canvas, in the same pixels. */
export function canvasPlaceAt(
  values: Pick<
    PropsOf<typeof canvas.props>,
    'width' | 'height' | 'anchor' | 'shiftX' | 'shiftY'
  >,
  input: Size,
  scale: number,
): { x: number; y: number } {
  const { width, height } = canvasSizeAt(values, scale);
  const share = anchorShare(values.anchor);
  return {
    x: Math.round((width - input.width) * share.x + values.shiftX * scale),
    y: Math.round((height - input.height) * share.y + values.shiftY * scale),
  };
}
