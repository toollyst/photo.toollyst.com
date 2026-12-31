import { flatColorMesh } from '../../core/paint/gradient-mesh';
import { prop } from '../../schema';
import { defineLayer } from '../define';

/** A first mesh: three by three, lighter in the middle, as a highlight. */
const START = (() => {
  const mesh = flatColorMesh(3, 3, '#1d4ed8');
  mesh.colors[4] = '#93c5fd';
  return mesh;
})();

/**
 * Illustrator's gradient mesh: colors on the points of a grid over a box,
 * flowing smoothly between them. Moving a point bends the grid and the
 * colors with it; more lines (rows, columns) give more points to color.
 */
export const gradientMesh = defineLayer({
  kind: 'gradient-mesh',
  label: 'Gradient mesh',
  description:
    'Colors that flow smoothly between the points of a mesh. Move a point or change its color, and the colors around it follow.',
  role: 'pixel',
  content: true,
  picture: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    mesh: prop.colorMesh({ label: 'Mesh', default: START }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    }),
  },
});
