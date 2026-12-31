import { MAX_LIVE_PAINT_GAP } from '../../core/path/live-paint';
import type { Subpath } from '../../core/path/vector-path';
import { MAX_OUTLINE_WIDTH } from '../../core/place/geometry';
import { keptFill, prop } from '../../schema';
import { defineLayer } from '../define';
import { shape } from '../shape/spec';
import { livePaintVector } from './vector';

/** A shape's fill values, all but the color, which a face keeps by itself. */
const FACE_FILLS = Object.fromEntries(
  Object.entries(shape.props).filter(
    ([key]) => key.startsWith('fill') && key !== 'fill',
  ),
);

/** What of a shape's values a face is filled with (`LivePaintMark.fill`); null for a plain color. */
export const faceFillOf = (values: Record<string, unknown>) =>
  keptFill(FACE_FILLS, values);

/** A circle in 0–1 of the box: four curves. */
function circle(cx: number, cy: number, rx: number, ry: number): Subpath {
  const k = 0.5523;
  return {
    closed: true,
    points: [
      {
        x: cx,
        y: cy - ry,
        in: { x: cx - rx * k, y: cy - ry },
        out: { x: cx + rx * k, y: cy - ry },
      },
      {
        x: cx + rx,
        y: cy,
        in: { x: cx + rx, y: cy - ry * k },
        out: { x: cx + rx, y: cy + ry * k },
      },
      {
        x: cx,
        y: cy + ry,
        in: { x: cx + rx * k, y: cy + ry },
        out: { x: cx - rx * k, y: cy + ry },
      },
      {
        x: cx - rx,
        y: cy,
        in: { x: cx - rx, y: cy + ry * k },
        out: { x: cx - rx, y: cy - ry * k },
      },
    ],
  };
}

/**
 * Illustrator's Live Paint: paths, open or closed, that divide the plane
 * into faces (wherever they close a region off, where they cross too) and
 * edges (the lines between crossings), each painted on its own: a face
 * filled, an edge stroked or hidden. The paths stay paths, editable; what
 * is painted is kept at a point in the face or on the edge, so it stays
 * with it as the paths move.
 */
export const livePaint = defineLayer({
  kind: 'live-paint',
  label: 'Live paint',
  description:
    'Paths that divide into faces and edges wherever they cross, each painted on its own: a face filled with a color, an edge stroked or hidden. Moving the paths keeps each face’s color.',
  role: 'pixel',
  content: true,
  vector: livePaintVector,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    path: prop.path({
      label: 'Paths',
      hint: 'The lines that divide it into faces and edges.',
      default: [circle(0.33, 0.5, 0.33, 0.48), circle(0.67, 0.5, 0.33, 0.48)],
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.25, y: 0.3, width: 0.5, height: 0.4, rotation: 0 },
    }),
    fills: prop.paints({
      label: 'Face colors',
      hint: 'Each fills the face its point is in: with its color, or a gradient or a pattern (`fill`: a shape’s fill values, across the face’s own box; its color is then the first).',
      fills: FACE_FILLS,
      default: [
        { x: 0.15, y: 0.5, color: '#f59e0b' },
        { x: 0.5, y: 0.5, color: '#ef4444' },
        { x: 0.85, y: 0.5, color: '#3b82f6' },
      ],
    }),
    edges: prop.paints({
      label: 'Edge strokes',
      hint: 'Each strokes the edge nearest its point, or hides it with a width of 0.',
      default: [],
      edges: true,
    }),
    edgeWidth: prop.number({
      of: 'short',
      label: 'Edges',
      hint: 'Width of the edges not stroked on their own, as a share of the photo’s shorter side. 0 hides them.',
      default: 0.3,
      min: 0,
      max: MAX_OUTLINE_WIDTH,
      sliderMax: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    edgeColor: prop.color({
      label: 'Edge color',
      default: '#000000',
      visible: (values) => Number(values.edgeWidth) > 0,
    }),
    gap: prop.number({
      of: 'short',
      label: 'Close gaps',
      hint: 'Ends of paths this close to another path still close a face off: small 0.5, medium 1, large 2, as a share of the photo’s shorter side.',
      default: 0,
      min: 0,
      max: MAX_LIVE_PAINT_GAP,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
  },
});
