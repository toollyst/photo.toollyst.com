import { placeContext } from '../../core/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { ensureFont } from './fonts';
import { blockSize, lineHeightOf, setFont, textLines } from './layout';
import { type PlannedLine, planText } from './plan';
import type { text } from './spec';

type Props = Parameters<LayerRenderer<typeof text.props>>[1];

function drawBlock(
  context: OffscreenCanvasRenderingContext2D,
  lines: PlannedLine[],
  px: number,
  props: Props,
) {
  if (props.outline !== 'transparent') {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = props.outline;
    context.lineWidth = (px * props.outlineWidth) / 100;
    for (const line of lines) context.strokeText(line.text, line.x, line.y);
    context.restore();
  }
  context.save();
  if (props.shadow) {
    context.shadowColor = 'rgba(0,0,0,0.55)';
    context.shadowBlur = px * 0.18;
    context.shadowOffsetY = px * 0.06;
  }
  context.fillStyle = props.color;
  for (const line of lines) context.fillText(line.text, line.x, line.y);
  context.restore();
}

/** An overlay: only the text, on a clear canvas the size of the input. */
export const renderText: LayerRenderer<typeof text.props> = async (
  input,
  props,
) => {
  const lines = textLines(props);
  // Nothing to draw leaves the input as it is.
  if (!lines.length) return input;
  // A Google family loads first, only for these letters.
  await ensureFont(props.font, props.weight, lines.join(''));
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.textBaseline = 'top';

  if (!props.repeat) {
    const plan = planText(props, input, (px) => {
      setFont(context, props, px);
      return context;
    });
    if (!plan) return canvas;
    if (props.position === 'free') {
      // The box with its mirror and slant, as every boxed layer.
      placeContext(context, props.placement, input);
    } else {
      context.translate(plan.cx, plan.cy);
      context.rotate(plan.angle);
    }
    setFont(context, props, plan.px);
    context.textAlign = plan.align;
    if (plan.background) {
      const { x, y, width: w, height: h, radius } = plan.background;
      context.fillStyle = props.background;
      context.beginPath();
      context.roundRect(x, y, w, h, radius);
      context.fill();
    }
    drawBlock(context, plan.lines, plan.px, props);
    return canvas;
  }

  // Tiled across the image, like a watermark.
  const short = Math.min(width, height);
  const lineHeight = lineHeightOf(props);
  const px = (short * props.size) / 100;
  setFont(context, props, px);
  const block = blockSize(context, lines, px, lineHeight);
  context.textAlign = 'center';
  const stepX = block.width * (1 + props.gap / 100);
  const stepY = block.height * (1 + props.gap / 100) + px;
  const reach = Math.hypot(width, height) / 2;
  context.translate(width / 2, height / 2);
  context.rotate((props.angle * Math.PI) / 180);
  for (let row = 0, y = -reach; y < reach; row++, y += stepY) {
    const shift = row % 2 ? stepX / 2 : 0;
    for (let x = -reach - shift; x < reach + stepX; x += stepX) {
      drawBlock(
        context,
        lines.map((text, i) => ({ text, x, y: y + i * px * lineHeight })),
        px,
        props,
      );
    }
  }
  return canvas;
};
