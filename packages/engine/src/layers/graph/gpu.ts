import type { Size } from '../../core/types';
import { type Drawing, opaqueStyle, rgbaOfColor } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import { drawnFromValues } from '../../render/gpu/paint/kept-drawings';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { drawMarks, placeTransform } from '../paint-ops';
import { ensureFont } from '../text/fonts';
import { wordTop } from '../text/labels';
import { fontFamilyOf } from '../text/layout';
import { graph } from './spec';
import {
  GRAPH_WEIGHT,
  type GraphWords,
  graphBox,
  graphMarks,
  graphVector,
  layoutOf,
} from './vector';

/*
 * Worker only. A graph on the GPU (`render.ts`): in its box, turned with
 * it, its bars, lines and words (their letters' outlines) each rasterised
 * as the canvas draws them and painted in floats (`paint-ops.ts`); where
 * the outlines can't be had (a device font), the canvas writes each word's
 * coverage in that font and its color is laid on in floats. An overlay.
 */
const drawGraph: GpuRenderer<typeof graph.props> = async (
  input,
  props,
  { device },
) =>
  drawnPicture(
    device,
    input.width,
    input.height,
    await graphDrawing(input, props),
  );

/** What a graph draws on a picture `input` big, said to a sink. */
export async function graphDrawing(
  input: Size,
  props: PropsOf<typeof graph.props>,
): Promise<Drawing> {
  const values = props as unknown as Record<string, unknown>;
  const box = graphBox(values, input);
  const layout = layoutOf(values, box);
  let loaded: GraphWords | null = null;
  try {
    loaded = (await graphVector.load?.(values, input)) as GraphWords | null;
  } catch {
    loaded = null;
  }
  const text = layout.labels.map((label) => label.text).join('');
  if (!loaded) await ensureFont(props.font, GRAPH_WEIGHT, text);
  const marks = graphMarks(layout, box, loaded?.words ?? null, props.textColor);
  const place = placeTransform(props.placement, input);
  return (sink, cover) => {
    drawMarks(sink, cover, marks, place);
    if (loaded) return;
    for (const label of layout.labels) {
      const color = label.color ?? props.textColor;
      const drawn = cover.draw(null, place, (ctx) => {
        ctx.textBaseline = 'top';
        ctx.fillStyle = opaqueStyle(color);
        ctx.font = `${GRAPH_WEIGHT} ${label.px}px ${fontFamilyOf(props.font)}`;
        ctx.textAlign = label.align;
        ctx.fillText(
          label.text,
          label.x - box.width / 2,
          wordTop(label) - box.height / 2,
        );
      });
      if (drawn) sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(color) });
    }
  };
}

/** Kept while its values stay (`drawnFromValues`): it draws from them alone. */
export const gpuGraph = drawnFromValues(graph, drawGraph);
