import type { Size } from '../../core/types';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { collagePlan, LAYOUTS } from './plan';

export { type Cell, LAYOUTS } from './plan';

export const LAYOUT_OPTIONS = Object.entries(LAYOUTS).map(
  ([value, layout]) => ({
    value,
    label: layout.label,
  }),
);

const MAX_OTHERS =
  Math.max(...Object.values(LAYOUTS).map((l) => l.cells.length)) - 1;

export const collage = defineLayer({
  kind: 'collage',
  label: 'Collage',
  description:
    'Lays this photo out with other open photos in a grid, a strip or a mosaic.',
  role: 'geometry',
  props: {
    layout: prop.select({
      label: 'Layout',
      default: 'grid-4',
      options: LAYOUT_OPTIONS,
    }),
    photos: prop.photos({
      label: 'Other photos',
      hint: 'This photo takes the first spot. Pick open photos for the rest.',
      default: [],
      max: MAX_OTHERS,
    }),
    cell: prop.select({
      label: 'Cell shape',
      default: '1:1',
      options: [
        { value: 'photo', label: 'Like this photo' },
        { value: '1:1', label: '1:1' },
        { value: '4:5', label: '4:5' },
        { value: '3:4', label: '3:4' },
        { value: '4:3', label: '4:3' },
        { value: '3:2', label: '3:2' },
        { value: '16:9', label: '16:9' },
      ],
    }),
    fit: prop.select({
      label: 'Fit',
      default: 'cover',
      options: [
        { value: 'cover', label: 'Fill cells' },
        { value: 'contain', label: 'Show whole photos' },
      ],
    }),
    width: prop.number({
      label: 'Width',
      default: 2400,
      min: 200,
      max: 8000,
      unit: 'px',
    }),
    gap: prop.number({
      label: 'Gap',
      hint: 'Space between photos, as a share of the width.',
      default: 1.5,
      min: 0,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    padding: prop.number({
      label: 'Outer margin',
      default: 3,
      min: 0,
      max: 15,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    radius: prop.number({
      label: 'Corner radius',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
    }),
    background: prop.color({
      label: 'Background',
      default: '#ffffff',
      alpha: true,
    }),
  },
  // A grid's canvas is its width and its cells' shape; a joined line's
  // takes the other photos' shapes, known only once they are drawn.
  size: (input, values): Size | null => {
    if (LAYOUTS[values.layout]?.join) return null;
    try {
      const plan = collagePlan([input], values, 1);
      return collageSize(plan);
    } catch {
      // No room for the photos: it fails to draw, and hands its input on.
      return { width: input.width, height: input.height };
    }
  },
});

/** The canvas a collage's plan draws on, in whole pixels. */
export const collageSize = (plan: { width: number; height: number }): Size => ({
  width: Math.max(1, Math.round(plan.width)),
  height: Math.max(1, Math.round(plan.height)),
});
