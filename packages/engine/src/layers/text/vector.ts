import { tracePath } from '../../core/vector-path';
import {
  NO_FILL,
  type VectorLayer,
  type VectorMark,
  type VectorTracer,
} from '../vector';
import { isOutlinable, isOutlineProblem, type TextOutline } from './outline';
import { outlineText } from './outline-fonts';

/*
 * Text as its letters' outlines (from its font's files), drawn as the
 * worker draws it: the box behind, the outline under the letters (the
 * canvas strokes first, then fills over it), the letters, and their shadow
 * straight down whatever the turn, as a canvas shadow falls. Only text that
 * is outlinable at all, and whose outlines load, is vectors.
 */
export const textVector: VectorLayer = {
  can: isOutlinable,
  async load(props, image) {
    const outline = await outlineText(props, image);
    return isOutlineProblem(outline) ? null : outline;
  },
  draw(props, _image, loaded) {
    const outline = loaded as TextOutline;
    const letters = (to: VectorTracer) =>
      tracePath(to, outline.path, (point) => point);
    const marks: VectorMark[] = [];
    const { background, backgroundPath } = outline;
    if (backgroundPath) {
      marks.push({
        trace: (to) => tracePath(to, backgroundPath, (point) => point),
        fill: { type: 'color', color: String(props.background) },
      });
    } else if (background) {
      marks.push({
        trace: (to) =>
          to.roundRect(
            background.x,
            background.y,
            background.width,
            background.height,
            background.radius,
          ),
        fill: { type: 'color', color: String(props.background) },
      });
    }
    if (props.outline !== 'transparent') {
      marks.push({
        trace: letters,
        fill: NO_FILL,
        stroke: {
          color: String(props.outline),
          width: (outline.px * Number(props.outlineWidth)) / 100,
          join: 'round',
        },
      });
    }
    marks.push({
      trace: letters,
      fill: { type: 'color', color: String(props.color) },
      ...(props.shadow === true
        ? {
            shadow: {
              offsetX: 0,
              offsetY: outline.px * 0.06,
              blur: outline.px * 0.18,
              color: '#000000',
              alpha: 0.55,
            },
          }
        : {}),
    });
    // Only turned: mirrored or slanted text is not outlined (`isOutlinable`).
    return {
      place: {
        placement: {
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          rotation: (outline.angle * 180) / Math.PI,
        },
        cx: outline.cx,
        cy: outline.cy,
      },
      marks,
    };
  },
};
