import { fillOf } from '../../core/paint/paint-geometry';
import { mapPath, type PathData, tracePath } from '../../core/path/vector-path';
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
import type { path } from './spec';

type Props = PropsOf<typeof path.props>;

const fillRuleOf = (props: Record<string, unknown>) =>
  props.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';

/** A path as vectors: its points in its box, filled when closed. */
export const pathVector: VectorLayer = {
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
    // 0–1 in the box to pixels around its centre.
    const drawn = mapPath(props.path, (point) => ({
      x: (point.x - 0.5) * w,
      y: (point.y - 0.5) * h,
    }));
    // Its live effects and envelope: pieces, each drawn on its own.
    // Distort Appearance: each piece's stroke outlined before it is bent.
    const bent = props.warpAppearance
      ? liveBend(props, drawn, box, short)
      : null;
    const pieces = bent
      ? bent.pieces.map(bent.bend)
      : (liveOutline(props, drawn, box, short) ?? [drawn]);
    const whole = pieces.length === 1 ? pieces[0] : pieces.flat();
    const traceOf = (piece: PathData) => (to: VectorTracer) =>
      tracePath(to, piece, (point) => point);
    // Only closed shapes fill; an open line is drawn by its outline.
    const closed = whole.some((subpath) => subpath.closed);
    const fillRule = fillRuleOf(props);
    const fill = closed
      ? withArtwork(fillOf(props, w, h, short), art)
      : NO_FILL;
    const place = { placement: props.placement, cx: box.cx, cy: box.cy };
    // 3D: its faces, lit, in place of its fill and outline.
    if (isThreeD(props)) {
      const color = closed ? fillOf(props, w, h, short) : NO_FILL;
      return {
        place,
        marks: threeDMarks(
          props,
          whole,
          { width: w, height: h },
          short,
          color,
          art,
        ),
      };
    }
    const { under, over } = appearanceMarks(props.appearance, {
      path: whole,
      trace: traceOf(whole),
      fillRule,
      fills: closed,
      corners: true,
      unit: short / 100,
      box: { width: w, height: h, cx: 0, cy: 0 },
    });
    return {
      place,
      marks: [
        ...under,
        ...pieces.flatMap((piece, index) =>
          strokedMarks(props, {
            ...(bent
              ? { bend: { path: bent.pieces[index], by: bent.bend } }
              : {}),
            path: piece,
            trace: traceOf(piece),
            fill,
            fillRule,
            width: (props.strokeWidth / 100) * short,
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

/** A path's outline is its points, filled by its rule. */
export const pathOutline: LayerOutline = (props) => ({
  path: props.path as PathData,
  fillRule: fillRuleOf(props),
});
