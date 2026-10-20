import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
import { ensureFont } from '../text/fonts';
import { fontFamilyOf } from '../text/layout';
import type { dimension } from './spec';
import {
  DIMENSION_WEIGHT,
  type DimensionWords,
  dimensionMarks,
  dimensionOf,
  wordsOf,
} from './vector';

/**
 * An overlay: the dimension's lines and ends, and its measurement (of the
 * picture's own pixels, so a preview writes what the full size does) as
 * its letters' outlines; where they can't be, the canvas writes it.
 */
export const renderDimension: LayerRenderer<typeof dimension.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  const values = props as unknown as Record<string, unknown>;
  const { layout, text, px } = dimensionOf(values, input, context.scale);
  let loaded: DimensionWords | null = null;
  try {
    loaded = await wordsOf(props.font, text, px);
  } catch {
    loaded = null;
  }
  if (!loaded) await ensureFont(props.font, DIMENSION_WEIGHT, text);
  const width =
    (props.lineWidth / 100) * Math.max(1, Math.min(input.width, input.height));
  paintMarks(ctx, dimensionMarks(values, layout, width, loaded?.word ?? null));
  if (loaded || !text.trim()) return canvas;
  ctx.save();
  ctx.translate(layout.label.x, layout.label.y);
  ctx.rotate(layout.label.angle);
  ctx.fillStyle = props.textColor;
  ctx.font = `${DIMENSION_WEIGHT} ${px}px ${fontFamilyOf(props.font)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return canvas;
};
