import { pathExtent, tracePath } from '../../core/path/vector-path';
import type { Rect } from '../../core/types';
import { appearanceMarks } from '../appearance';
import {
  NO_FILL,
  type VectorLayer,
  type VectorMark,
  type VectorTracer,
} from '../vector';
import { withTextEffects } from './effects';
import { isOutlinable, isOutlineProblem, type TextOutline } from './outline';
import { outlineText } from './outline-fonts';

/*
 * Text as its letters' outlines (from its font's files), drawn as the
 * worker draws it: the box behind, the outline under the letters (the
 * canvas strokes first, then fills over it), the letters, and their shadow
 * straight down whatever the turn, as a canvas shadow falls; its
 * appearance's more fills and outlines under the outline and over the
 * letters. Only text that is outlinable at all, and whose outlines load,
 * is vectors.
 */
/** What a gradient across text runs over: its block, by size and middle. */
export const textBox = (block: Rect) => ({
  width: block.width,
  height: block.height,
  cx: block.x + block.width / 2,
  cy: block.y + block.height / 2,
});

export const textVector: VectorLayer = {
  can: isOutlinable,
  async load(props, image) {
    const outline = await outlineText(props, image);
    return isOutlineProblem(outline)
      ? null
      : withTextEffects(outline, props, image);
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
    const { under, over } = appearanceMarks(props.appearance, {
      path: outline.path,
      trace: letters,
      fills: true,
      corners: true,
      unit: outline.px / 100,
      box: textBox(outline.block ?? pathExtent(outline.path)),
      plain: true,
    });
    marks.push(...under);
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
    const shadow =
      props.shadow === true
        ? {
            shadow: {
              offsetX: 0,
              offsetY: outline.px * 0.06,
              blur: outline.px * 0.18,
              color: '#000000',
              alpha: 0.55,
            },
          }
        : {};
    // Text in more than one color: each color's letters as their own fill.
    for (const part of outline.parts ?? [
      { path: outline.path, color: String(props.color) },
    ]) {
      marks.push({
        trace: (to) => tracePath(to, part.path, (point) => point),
        fill: { type: 'color', color: part.color },
        ...shadow,
      });
    }
    marks.push(...over);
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
