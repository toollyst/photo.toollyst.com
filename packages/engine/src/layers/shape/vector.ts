import { fillOf } from '../../core/paint/paint-geometry';
import { type PathData, tracePath } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { PropsOf } from '../../schema';
import { appearanceMarks } from '../appearance';
import { brushIsVector } from '../brushes';
import { liveBend, liveOutline } from '../live-effects';
import { withArtwork } from '../pattern-fill';
import { strokedMarks } from '../stroke';
import { facesSayIt, isThreeD, threeDMarks } from '../three-d';
import {
  type LayerOutline,
  NO_FILL,
  type VectorLayer,
  type VectorTracer,
} from '../vector';
import { type ShapeTracer, traceShape } from './geometry';
import type { shape } from './spec';
import { PathRecorder, shapePath } from './to-path';

type Props = PropsOf<typeof shape.props>;

/** What a shape's outline runs through, in pixels around its box's middle. */
function recorded(trace: (to: ShapeTracer) => void): PathData {
  const recorder = new PathRecorder();
  trace(recorder);
  return recorder.subpaths.filter((subpath) => subpath.points.length > 1);
}

/**
 * What a shape draws its outline through: the outline `trace` draws, or
 * its live effects' and envelope's pieces (`liveOutline`), each traced on
 * its own; and all of it as one, for its appearance.
 */
function drawnOutline(
  props: Props,
  trace: (to: ShapeTracer) => void,
  box: { width: number; height: number },
  short: number,
) {
  const path = recorded(trace);
  const traced = (piece: PathData) => ({
    path: piece,
    trace: (to: VectorTracer) => tracePath(to, piece, (point) => point),
  });
  // Distort Appearance: each piece's stroke outlined before it is bent.
  const bent = props.warpAppearance ? liveBend(props, path, box, short) : null;
  if (bent) {
    const pieces = bent.pieces.map((piece) => ({
      ...traced(bent.bend(piece)),
      bend: { path: piece, by: bent.bend },
    }));
    return {
      whole: traced(pieces.flatMap((piece) => piece.path)),
      pieces,
    };
  }
  const pieces = liveOutline(props, path, box, short);
  if (!pieces) return { whole: { path, trace }, pieces: [{ path, trace }] };
  return { whole: traced(pieces.flat()), pieces: pieces.map(traced) };
}

/** A shape as vectors: the outline the canvas draws, its fill and outline. */
export const shapeVector: VectorLayer = {
  // A pattern or freeform fill is pixels: the file gets a picture of it.
  can: (props, isVector) =>
    props.fillStyle !== 'pattern' &&
    props.fillStyle !== 'freeform' &&
    facesSayIt(props) &&
    brushIsVector(props, isVector ?? (() => false)),
  draw(raw, image, _loaded, art) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const w = box.width;
    const h = box.height;
    const short = Math.min(image.width, image.height);
    const line = (props.strokeWidth / 100) * short;
    const place = { placement: props.placement, cx: box.cx, cy: box.cy };
    const host = (
      whole: { path: PathData; trace: (to: VectorTracer) => void },
      fills: boolean,
    ) => ({
      ...whole,
      fills,
      corners: fills,
      unit: short / 100,
      box: { width: w, height: h, cx: 0, cy: 0 },
    });
    const size = { width: w, height: h };
    if (props.shape === 'line') {
      const trace = (to: ShapeTracer) => {
        to.moveTo(-w / 2, 0);
        to.lineTo(w / 2, 0);
      };
      const { whole, pieces } = drawnOutline(props, trace, box, short);
      // 3D: its faces, lit, in place of its outline.
      if (isThreeD(props)) {
        return {
          place,
          marks: threeDMarks(props, whole.path, size, short, NO_FILL),
        };
      }
      const { under, over } = appearanceMarks(
        props.appearance,
        host(whole, false),
      );
      return {
        place,
        marks: [
          ...under,
          ...pieces.flatMap((piece) =>
            strokedMarks(props, {
              ...piece,
              fill: NO_FILL,
              // At least a hairline, so it shows.
              width: Math.max(line, 1),
              short,
              // An effect may turn it: then its corners count.
              corners: piece.trace !== trace,
              art,
            }),
          ),
          ...over,
        ],
      };
    }
    const corner = (props.radius / 100) * Math.min(w, h);
    const trace = (to: ShapeTracer) => traceShape(to, props, w, h, corner);
    const { whole, pieces } = drawnOutline(props, trace, box, short);
    if (isThreeD(props)) {
      return {
        place,
        marks: threeDMarks(
          props,
          whole.path,
          size,
          short,
          fillOf(props, w, h, short),
          art,
        ),
      };
    }
    const { under, over } = appearanceMarks(
      props.appearance,
      host(whole, true),
    );
    const fill = withArtwork(fillOf(props, w, h, short), art);
    return {
      place,
      marks: [
        ...under,
        ...pieces.flatMap((piece) =>
          strokedMarks(props, {
            ...piece,
            fill,
            width: line,
            short,
            corners: true,
            art,
          }),
        ),
        ...over,
      ],
    };
  },
};

/** A shape's outline: no holes of its own, so it fills nonzero. */
export const shapeOutline: LayerOutline = (props, box) => ({
  path: shapePath(props as Props, box),
  fillRule: 'nonzero',
});
