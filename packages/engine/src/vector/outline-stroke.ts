import type { Fill } from '../core/paint/paint-geometry';
import {
  cleanOutline,
  combinePaths,
  type Outline,
  outlineStroke,
  type Paper,
} from '../core/path/path-ops';
import type { PathData } from '../core/path/vector-path';
import type { Size } from '../core/types';
import { getLayerSpec } from '../layers';
import type { BrushArtLookup } from '../layers/brushes';
import { layerSchema } from '../layers/define';
import type { VectorStroke } from '../layers/vector';
import { normalizeProps } from '../schema';
import { placedPath as placed, markPath as recorded } from './drawing';

/** What a layer draws of its own (no appearance), `art` finding what its brush draws. */
function ownDrawing(
  kind: string,
  raw: Record<string, unknown>,
  frame: Size,
  art?: BrushArtLookup,
) {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) return null;
  const props = normalizeProps(layerSchema(spec), raw) as Record<
    string,
    unknown
  >;
  // The layer's own outline: its appearance's more strokes are its own.
  return spec.vector.draw({ ...props, appearance: [] }, frame, undefined, art);
}

/*
 * A layer's outline (its stroke: a shape's, a path's) as filled outlines in
 * pixels of the picture, as Illustrator's Outline Stroke makes them: from
 * the marks the layer draws (its kind's `vector`), so what it gives is what
 * the canvas, SVG and PDF draw: its dashes, ends, corners, where it sits
 * and its arrowheads, mirrored, slanted and turned with its box, and a
 * calligraphic brush's nib. Only its own outline: the more strokes of its
 * appearance stay as they are, and a brush's artwork is its own paint
 * (`layerBrushPieces`).
 */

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
  const drawing = ownDrawing(kind, raw, frame);
  if (!drawing) return null;
  const { marks } = drawing;
  // Each outlined mark (one a piece: live effects may make copies), with
  // its arrowheads, right after it.
  const outline: PathData = [];
  marks.forEach((mark, index) => {
    if ((!mark.stroke && !mark.outline) || mark.brushed) return;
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

/** Whether a fill puts paint down. */
const paints = (fill: Fill) =>
  fill.type !== 'none' &&
  !(fill.type === 'color' && fill.color === 'transparent');

/**
 * All a layer of `kind` with `props` covers on a picture `frame` pixels
 * big, its fill and its stroke (with its arrowheads), as one filled
 * outline in its pixels (nonzero): where it draws, as Intertwine finds
 * where two cross. A brush's artwork is left out. Null when it covers
 * nothing it can outline.
 */
export function layerDrawnOutline(
  paper: Paper,
  kind: string,
  raw: Record<string, unknown>,
  frame: Size,
): PathData | null {
  const drawing = ownDrawing(kind, raw, frame);
  if (!drawing) return null;
  const parts: Outline[] = [];
  for (const mark of drawing.marks) {
    if (mark.painted || mark.brushed) continue;
    const path = recorded(mark);
    const fillRule = mark.fillRule ?? 'nonzero';
    if (paints(mark.fill)) parts.push({ path, fillRule });
    if (mark.stroke) {
      parts.push({
        path: outlineStroke(paper, path, mark.stroke, { fillRule }),
        fillRule: 'nonzero',
      });
    }
  }
  const covered = combinePaths(
    paper,
    'unite',
    parts.filter((part) => part.path.length),
  );
  return covered.length ? placed(drawing, covered) : null;
}

/** A piece a brush draws, in pixels of the picture, with its paint. */
export type BrushPiece = {
  path: PathData;
  fill: Fill;
  fillRule: 'nonzero' | 'evenodd';
  stroke?: VectorStroke;
  /** 0–1. */
  opacity: number;
};

/**
 * What a layer's brush draws (a shape's, a path's), as the paths it
 * fills and strokes in pixels of `frame`, bottom first: a calligraphic
 * nib's outline, every placed copy of its artwork's outlines (`art` finds
 * the artwork, as vectors). What Expand Appearance keeps of a brushed
 * stroke. Null when the brush paints (bristles, artwork that is a picture)
 * or draws nothing of its own.
 */
export function layerBrushPieces(
  kind: string,
  raw: Record<string, unknown>,
  frame: Size,
  art?: BrushArtLookup,
): BrushPiece[] | null {
  const drawing = ownDrawing(kind, raw, frame, art);
  if (!drawing) return null;
  const calligraphic = raw.brushType === 'calligraphic';
  const pieces: BrushPiece[] = [];
  for (const mark of drawing.marks) {
    if (mark.painted) return null;
    // A nib's outline, or the artwork's outlines.
    if (!mark.brushed && !mark.banded && !(calligraphic && mark.outline)) {
      continue;
    }
    const path = placed(drawing, recorded(mark));
    if (!path.length) continue;
    pieces.push({
      path,
      fill: mark.fill,
      fillRule: mark.fillRule ?? 'nonzero',
      ...(mark.stroke ? { stroke: mark.stroke } : {}),
      opacity: mark.mix?.opacity ?? 1,
    });
  }
  return pieces.length ? pieces : null;
}

/**
 * What a 3D object's Map Art draws (a shape's, a path's), as pieces in
 * pixels of `frame` with their paint, bottom first, and the front's
 * outline they are clipped to: what Expand Appearance keeps of it. No
 * pieces when it maps nothing; null when what it maps is a picture.
 */
export function layerMappedArt(
  kind: string,
  raw: Record<string, unknown>,
  frame: Size,
  art?: BrushArtLookup,
): { pieces: BrushPiece[]; clip: PathData | null } | null {
  const drawing = ownDrawing(kind, raw, frame, art);
  if (!drawing) return { pieces: [], clip: null };
  const pieces: BrushPiece[] = [];
  let clip: PathData | null = null;
  for (const mark of drawing.marks) {
    if (!mark.clip) continue;
    if (mark.painted) return null;
    const front = mark.clip;
    clip ??= placed(drawing, recorded({ ...mark, trace: front }));
    const path = placed(drawing, recorded(mark));
    if (!path.length) continue;
    pieces.push({
      path,
      fill: mark.fill,
      fillRule: mark.fillRule ?? 'nonzero',
      ...(mark.stroke ? { stroke: mark.stroke } : {}),
      opacity: mark.mix?.opacity ?? 1,
    });
  }
  return { pieces, clip };
}
