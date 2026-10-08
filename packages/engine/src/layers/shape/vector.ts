import { placementBox } from '../../core/geometry';
import { fillOf } from '../../core/paint-geometry';
import type { PropsOf } from '../../schema';
import {
  type LayerOutline,
  NO_FILL,
  type VectorLayer,
  vectorStroke,
} from '../vector';
import { traceShape } from './geometry';
import type { shape } from './spec';
import { shapePath } from './to-path';

type Props = PropsOf<typeof shape.props>;

/** A shape as vectors: the outline the canvas draws, its fill and outline. */
export const shapeVector: VectorLayer = {
  draw(raw, image) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const w = box.width;
    const h = box.height;
    const line =
      (props.strokeWidth / 100) * Math.min(image.width, image.height);
    const place = { placement: props.placement, cx: box.cx, cy: box.cy };
    if (props.shape === 'line') {
      return {
        place,
        marks: [
          {
            trace: (to) => {
              to.moveTo(-w / 2, 0);
              to.lineTo(w / 2, 0);
            },
            fill: NO_FILL,
            stroke: vectorStroke(props.stroke, Math.max(line, 1), props.dash, {
              cap: 'round',
            }),
          },
        ],
      };
    }
    const corner = (props.radius / 100) * Math.min(w, h);
    return {
      place,
      marks: [
        {
          trace: (to) => traceShape(to, props, w, h, corner),
          fill: fillOf(props, w, h),
          ...(line > 0
            ? {
                stroke: vectorStroke(props.stroke, line, props.dash, {
                  join: 'round',
                }),
              }
            : {}),
        },
      ],
    };
  },
};

/** A shape's outline: no holes of its own, so it fills nonzero. */
export const shapeOutline: LayerOutline = (props, box) => ({
  path: shapePath(props as Props, box),
  fillRule: 'nonzero',
});
