import type { Size } from '../../core/types';
import { type Drawing, opaqueStyle, rgbaOfColor } from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import { type ArtSources, brushArtOf } from '../brushes';
import { drawMarks, placeTransform } from '../paint-ops';
import { ensureFont } from '../text/fonts';
import { wordTop } from '../text/labels';
import { fontFamilyOf } from '../text/layout';
import type { graph } from './spec';
import {
  designOf,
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
export const gpuGraph: GpuRenderer<typeof graph.props> = async (
  input,
  props,
  { device, art },
) =>
  drawnPicture(
    device,
    input.width,
    input.height,
    await graphDrawing(input, props, { art }),
  );

/** What a graph draws on a picture `input` big, said to a sink. */
export async function graphDrawing(
  input: Size,
  props: PropsOf<typeof graph.props>,
  { art }: Pick<ArtSources, 'art'> = {},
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
  const marks = graphMarks(
    layout,
    box,
    loaded?.words ?? null,
    props.textColor,
    designOf(values, await brushArtOf(values, art ?? (async () => null))),
  );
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
