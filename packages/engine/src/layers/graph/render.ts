import { placeContext } from '../../core/place/placement';
import { createCanvas } from '../../render/canvas';
import { brushArtOf } from '../brushes';
import type { LayerRenderer } from '../define';
import { paintMarks } from '../paint';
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

/**
 * An overlay: the graph in its box, turned with it. Its words are their
 * letters' outlines, as a vector file has them; where they can't be
 * (a device font), the canvas writes them in that font.
 */
export const renderGraph: LayerRenderer<typeof graph.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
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
  placeContext(ctx, props.placement, input);
  paintMarks(
    ctx,
    graphMarks(
      layout,
      box,
      loaded?.words ?? null,
      props.textColor,
      designOf(values, await brushArtOf(values, context.art)),
    ),
  );
  if (loaded) return canvas;
  ctx.textBaseline = 'top';
  for (const label of layout.labels) {
    ctx.fillStyle = label.color ?? props.textColor;
    ctx.font = `${GRAPH_WEIGHT} ${label.px}px ${fontFamilyOf(props.font)}`;
    ctx.textAlign = label.align;
    ctx.fillText(
      label.text,
      label.x - box.width / 2,
      wordTop(label) - box.height / 2,
    );
  }
  return canvas;
};
