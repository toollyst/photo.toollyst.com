import { placementBox } from '../../core/geometry';
import { fillOf } from '../../core/paint-geometry';
import type { PathData } from '../../core/vector-path';
import type { PropsOf } from '../../schema';
import { appearanceMarks } from '../appearance';
import { strokedMarks } from '../stroke';
import { type LayerOutline, NO_FILL, type VectorLayer } from '../vector';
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

/** A shape as vectors: the outline the canvas draws, its fill and outline. */
export const shapeVector: VectorLayer = {
  draw(raw, image) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const w = box.width;
    const h = box.height;
    const short = Math.min(image.width, image.height);
    const line = (props.strokeWidth / 100) * short;
    const place = { placement: props.placement, cx: box.cx, cy: box.cy };
    const host = (trace: (to: ShapeTracer) => void, fills: boolean) => ({
      path: recorded(trace),
      trace,
      fills,
      corners: fills,
      unit: short / 100,
      box: { width: w, height: h, cx: 0, cy: 0 },
    });
    if (props.shape === 'line') {
      const trace = (to: ShapeTracer) => {
        to.moveTo(-w / 2, 0);
        to.lineTo(w / 2, 0);
      };
      const { under, over } = appearanceMarks(
        props.appearance,
        host(trace, false),
      );
      return {
        place,
        marks: [
          ...under,
          ...strokedMarks(props, {
            path: recorded(trace),
            trace,
            fill: NO_FILL,
            // At least a hairline, so it shows.
            width: Math.max(line, 1),
            short,
            corners: false,
          }),
          ...over,
        ],
      };
    }
    const corner = (props.radius / 100) * Math.min(w, h);
    const trace = (to: ShapeTracer) => traceShape(to, props, w, h, corner);
    const { under, over } = appearanceMarks(
      props.appearance,
      host(trace, true),
    );
    return {
      place,
      marks: [
        ...under,
        ...strokedMarks(props, {
          path: recorded(trace),
          trace,
          fill: fillOf(props, w, h),
          width: line,
          short,
          corners: true,
        }),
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
