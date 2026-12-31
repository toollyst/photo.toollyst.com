import { IDENTITY_AFFINE } from '../../core/place/affine';
import type { Size } from '../../core/types';
import { type Drawing, opaqueStyle, rgbaOfColor } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import { drawnFromValues } from '../../render/gpu/paint/kept-drawings';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { drawMarks } from '../paint-ops';
import { ensureFont } from '../text/fonts';
import { fontFamilyOf } from '../text/layout';
import { dimension } from './spec';
import {
  DIMENSION_WEIGHT,
  type DimensionWords,
  dimensionMarks,
  dimensionOf,
  wordsOf,
} from './vector';

/*
 * Worker only. A dimension on the GPU (`render.ts`): its lines, ends and
 * measurement (its letters' outlines) each rasterised as the canvas draws
 * them and painted in floats (`paint-ops.ts`); where the outlines can't be
 * had, the canvas writes the measurement's coverage and its color is laid
 * on in floats. An overlay.
 */
const drawDimension: GpuRenderer<typeof dimension.props> = async (
  input,
  props,
  { device, scale },
) =>
  drawnPicture(
    device,
    input.width,
    input.height,
    await dimensionDrawing(input, props, scale),
  );

/** What a dimension draws on a picture `image` big at `scale` (a preview's), said to a sink. */
export async function dimensionDrawing(
  input: Size,
  props: PropsOf<typeof dimension.props>,
  scale: number,
): Promise<Drawing> {
  const values = props as unknown as Record<string, unknown>;
  const { layout, text, px } = dimensionOf(values, input, scale);
  let loaded: DimensionWords | null = null;
  try {
    loaded = await wordsOf(props.font, text, px);
  } catch {
    loaded = null;
  }
  if (!loaded) await ensureFont(props.font, DIMENSION_WEIGHT, text);
  const width =
    (props.lineWidth / 100) * Math.max(1, Math.min(input.width, input.height));
  const marks = dimensionMarks(values, layout, width, loaded?.word ?? null);
  return (sink, cover) => {
    drawMarks(sink, cover, marks, IDENTITY_AFFINE);
    if (loaded || !text.trim()) return;
    const drawn = cover.draw(null, IDENTITY_AFFINE, (ctx) => {
      ctx.translate(layout.label.x, layout.label.y);
      ctx.rotate(layout.label.angle);
      ctx.fillStyle = opaqueStyle(props.textColor);
      ctx.font = `${DIMENSION_WEIGHT} ${px}px ${fontFamilyOf(props.font)}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 0, 0);
    });
    if (drawn) {
      sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(props.textColor) });
    }
  };
}

/** Kept while its values stay (`drawnFromValues`): it draws from them alone. */
export const gpuDimension = drawnFromValues(dimension, drawDimension);
