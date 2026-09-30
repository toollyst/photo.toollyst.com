import { prop } from '../schema';

const masked = (values: Record<string, unknown>) =>
  values.mask !== undefined && values.mask !== 'none';
const maskIs =
  (...kinds: string[]) =>
  (values: Record<string, unknown>) =>
    kinds.includes(String(values.mask));

/** Masks that need the subject model: the layer becomes heavy with them. */
export const MODEL_MASKS: readonly string[] = ['subject', 'background'];

/**
 * Where a pixel layer shows. Every pixel layer has these, like opacity and
 * blend mode, except ones that bring their own area (`scope`, e.g. blur).
 * Sizes are in 0–1 units or % of the image, so a preview matches the result.
 */
export const MASK_PROPS = {
  mask: prop.select({
    label: 'Mask',
    hint: 'Shows this layer only on part of the photo.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'rect', label: 'Rectangle' },
      { value: 'ellipse', label: 'Ellipse' },
      { value: 'linear', label: 'Linear gradient' },
      { value: 'subject', label: 'Subject' },
      { value: 'background', label: 'Background' },
      { value: 'brush', label: 'Brush' },
    ],
  }),
  maskArea: prop.rect({
    label: 'Mask frame',
    hint: 'Drag the frame on the photo.',
    default: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    visible: maskIs('rect', 'ellipse'),
  }),
  maskLine: prop.line({
    label: 'Gradient',
    hint: 'Full effect at the first point, fading to none at the second. Drag the points on the photo.',
    default: { x1: 0.5, y1: 0, x2: 0.5, y2: 0.5 },
    visible: maskIs('linear'),
  }),
  maskStrokes: prop.strokes({
    label: 'Brush strokes',
    hint: 'Paint on the photo where this layer shows. Erase takes strokes back.',
    default: [],
    visible: maskIs('brush'),
  }),
  maskFeather: prop.number({
    label: 'Mask soft edge',
    default: 5,
    min: 0,
    max: 50,
    step: 0.5,
    unit: '%',
    slider: true,
    visible: maskIs('rect', 'ellipse', 'subject', 'background', 'brush'),
  }),
  maskInvert: prop.boolean({
    label: 'Invert mask',
    default: false,
    visible: masked,
  }),
};
