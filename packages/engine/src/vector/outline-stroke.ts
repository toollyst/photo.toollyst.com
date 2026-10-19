import { cleanOutline, outlineStroke, type Paper } from '../core/path-ops';
import { placementLinear } from '../core/placement';
import type { Size } from '../core/types';
import { mapPath, type PathData } from '../core/vector-path';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { PathRecorder } from '../layers/shape/to-path';
import type { VectorDrawing, VectorMark } from '../layers/vector';
import { normalizeProps } from '../schema';

/*
 * A layer's outline (its stroke: a shape's, a path's) as filled outlines in
 * pixels of the picture, as Illustrator's Outline Stroke makes them: from
 * the marks the layer draws (its kind's `vector`), so what it gives is what
 * the canvas, SVG and PDF draw: its dashes, ends, corners, where it sits
 * and its arrowheads, mirrored, slanted and turned with its box. Only its
 * own outline: the more strokes of its appearance stay as they are.
 */

/** What a mark traces, as path data (pixels around its box's middle). */
function recorded(mark: VectorMark): PathData {
  const recorder = new PathRecorder();
  mark.trace(recorder);
  return recorder.subpaths.filter((subpath) => subpath.points.length > 0);
}

/** Pixels around a drawing's box's middle in pixels of the picture. */
function placed(drawing: VectorDrawing, path: PathData): PathData {
  const { place } = drawing;
  if (!place) return path;
  const [a, b, c, d] = placementLinear(place.placement);
  return mapPath(path, ({ x, y }) => ({
    x: a * x + c * y + place.cx,
    y: b * x + d * y + place.cy,
  }));
}

/**
 * The outline a layer of `kind` with `props` strokes on a picture `frame`
 * pixels big, as filled outlines in its pixels (nonzero). Null when it has
 * no outline: not vector artwork, or no stroke.
 */
export function layerStrokeOutline(
  paper: Paper,
  kind: string,
  raw: Record<string, unknown>,
  frame: Size,
): PathData | null {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) return null;
  const props = normalizeProps(layerSchema(spec), raw) as Record<
    string,
    unknown
  >;
  // The layer's own outline: its appearance's more strokes are its own.
  const drawing = spec.vector.draw({ ...props, appearance: [] }, frame);
  const { marks } = drawing;
  // Each outlined mark (one a piece: live effects may make copies), with
  // its arrowheads, right after it.
  const outline: PathData = [];
  marks.forEach((mark, index) => {
    if (!mark.stroke && !mark.outline) return;
    const arrows: PathData = [];
    for (const each of marks.slice(index + 1)) {
      if (!each.arrowheads) break;
      arrows.push(...recorded(each));
    }
    // A width that changes along it is drawn as its outline already.
    outline.push(
      ...(mark.stroke
        ? outlineStroke(paper, recorded(mark), mark.stroke, {
            fillRule: mark.fillRule ?? 'nonzero',
            arrows,
          })
        : cleanOutline(paper, [
            ...recorded(mark).map((piece) => [piece]),
            ...(arrows.length ? [arrows] : []),
          ])),
    );
  });
  return outline.length ? placed(drawing, outline) : null;
}
