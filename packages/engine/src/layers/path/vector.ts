import { placementBox } from '../../core/geometry';
import { fillOf } from '../../core/paint-geometry';
import { mapPath, type PathData, tracePath } from '../../core/vector-path';
import type { PropsOf } from '../../schema';
import { strokedMarks } from '../stroke';
import { type LayerOutline, NO_FILL, type VectorLayer } from '../vector';
import type { path } from './spec';

type Props = PropsOf<typeof path.props>;

const fillRuleOf = (props: Record<string, unknown>) =>
  props.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';

/** A path as vectors: its points in its box, filled when closed. */
export const pathVector: VectorLayer = {
  draw(raw, image) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const w = box.width;
    const h = box.height;
    const short = Math.min(image.width, image.height);
    // 0–1 in the box to pixels around its centre.
    const drawn = mapPath(props.path, (point) => ({
      x: (point.x - 0.5) * w,
      y: (point.y - 0.5) * h,
    }));
    // Only closed shapes fill; an open line is drawn by its outline.
    const closed = props.path.some((subpath) => subpath.closed);
    return {
      place: { placement: props.placement, cx: box.cx, cy: box.cy },
      marks: strokedMarks(props, {
        path: drawn,
        trace: (to) => tracePath(to, drawn, (point) => point),
        fill: closed ? fillOf(props, w, h) : NO_FILL,
        fillRule: fillRuleOf(props),
        width: (props.strokeWidth / 100) * short,
        short,
        corners: true,
      }),
    };
  },
};

/** A path's outline is its points, filled by its rule. */
export const pathOutline: LayerOutline = (props) => ({
  path: props.path as PathData,
  fillRule: fillRuleOf(props),
});
