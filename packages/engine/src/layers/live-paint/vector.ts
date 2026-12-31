import {
  type LivePaintMark,
  paintedFaces,
  strokedEdges,
} from '../../core/path/live-paint';
import { type PathData, tracePath } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import { NO_FILL, type VectorLayer, type VectorMark } from '../vector';
import { EDGE_REACH, livePaintLayout, marksIn } from './graph';

/*
 * A Live Paint as vectors: its faces filled, then its edges stroked, in
 * pixels around its box's middle. Faces of one color are one mark (filled
 * nonzero, holes running the other way), so where they meet there is no
 * seam; edges of one stroke are one mark too.
 */

export const livePaintVector: VectorLayer = {
  draw(props, image) {
    const box = placementBox(props.placement as never, image);
    const { graph, toGraph, short } = livePaintLayout(props, image);
    const px = (point: { x: number; y: number }) => ({
      x: point.x * short,
      y: point.y * short,
    });
    const marks: VectorMark[] = [];
    const byColor = new Map<string, PathData>();
    for (const [face, color] of paintedFaces(
      graph,
      marksIn(props.fills as LivePaintMark[], toGraph),
    )) {
      byColor.set(color, [
        ...(byColor.get(color) ?? []),
        ...graph.faces[face].path,
      ]);
    }
    for (const [color, path] of byColor) {
      marks.push({
        trace: (to) => tracePath(to, path, px),
        fill: { type: 'color', color },
        fillRule: 'nonzero',
      });
    }
    const strokes = strokedEdges(
      graph,
      marksIn(props.edges as LivePaintMark[], toGraph),
      {
        color: String(props.edgeColor),
        width: Number(props.edgeWidth) || 0,
      },
      EDGE_REACH,
    );
    const byStroke = new Map<string, PathData>();
    strokes.forEach((stroke, edge) => {
      if (!stroke) return;
      const key = `${stroke.color} ${stroke.width}`;
      byStroke.set(key, [...(byStroke.get(key) ?? []), graph.edges[edge].path]);
    });
    for (const [key, path] of byStroke) {
      const [color, width] = key.split(' ');
      marks.push({
        trace: (to) => tracePath(to, path, px),
        fill: NO_FILL,
        stroke: {
          color,
          width: (Number(width) / 100) * short,
          join: 'miter',
          cap: 'round',
        },
      });
    }
    return {
      place: {
        placement: props.placement as never,
        cx: box.cx,
        cy: box.cy,
      },
      marks,
    };
  },
};
