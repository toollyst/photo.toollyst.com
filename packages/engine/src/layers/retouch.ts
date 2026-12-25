import { prop } from '../schema';

/*
 * What the retouching layers (clone stamp, healing brush, content-aware
 * fill, dodge and burn) share. Each keeps its strokes (or its area, the
 * mask) and paints only what it changed, over the picture under it, so the
 * retouching stays a layer: hidden, moved, dialled down or undone stroke by
 * stroke, and the photo under it never changes.
 */

/**
 * What retouching reads. On its own a retouching layer reads everything
 * under it either way; on a layer (board) it can read what shows there, the
 * layer with everything under it, or the layer's own pixels alone.
 */
export const SAMPLE_PROP = prop.select({
  label: 'Sample',
  hint: 'On a layer: copy from what shows, or from that layer alone.',
  default: 'all',
  options: [
    { value: 'all', label: 'Current and below' },
    { value: 'layer', label: 'Current layer' },
  ],
});

/** Whether a layer with that prop copies from under the layer it is on (`LayerSpec.seesThrough`). */
export const samplesBelow = (props: Record<string, unknown>) =>
  props.sample === 'all';

/**
 * Photoshop's Vanishing Point: the plane a copying stroke moves along, by
 * its top and bottom edges. Left as the picture's own edges, a copy is a
 * plain shift; drawn on a wall or a floor, the source comes in at the
 * size and slant the plane has where it lands (`retouch/plane.ts`).
 */
export const PLANE_PROPS = {
  planeTop: prop.line({
    label: 'Plane top',
    hint: 'Vanishing Point: the plane’s top edge, left corner to right. Left as the photo’s edges, copies are a plain shift.',
    default: { x1: 0, y1: 0, x2: 1, y2: 0 },
  }),
  planeBottom: prop.line({
    label: 'Plane bottom',
    hint: 'The plane’s bottom edge, left corner to right.',
    default: { x1: 0, y1: 1, x2: 1, y2: 1 },
  }),
};
