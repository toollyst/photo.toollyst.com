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
