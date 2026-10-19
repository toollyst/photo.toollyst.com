import { placeContext, placementLinear } from '../../core/placement';
import type { Placement, Size } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import { drawMapped } from '../../render/distort';
import type { LayerRenderer } from '../define';
import { ensureFont } from './fonts';
import {
  blockSize,
  contextMeasurer,
  lineHeightOf,
  setFont,
  textLines,
} from './layout';
import { type PlannedLine, planText, type TextPlan, warpPoint } from './plan';
import type { text } from './spec';

type Props = Parameters<LayerRenderer<typeof text.props>>[1];

/** Draws every line or piece of text with `paint`, each from its own place. */
function eachText(
  context: OffscreenCanvasRenderingContext2D,
  plan: Pick<TextPlan, 'lines' | 'pieces'>,
  paint: (text: string, x: number, y: number) => void,
) {
  if (!plan.pieces) {
    for (const line of plan.lines) paint(line.text, line.x, line.y);
    return;
  }
  for (const piece of plan.pieces) {
    context.save();
    const [a, b, c, d] = piece.m;
    context.transform(a, b, c, d, piece.x, piece.y);
    paint(piece.text, 0, 0);
    context.restore();
  }
}

function drawBlock(
  context: OffscreenCanvasRenderingContext2D,
  plan: Pick<TextPlan, 'lines' | 'pieces'>,
  px: number,
  props: Props,
) {
  if (props.outline !== 'transparent') {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = props.outline;
    context.lineWidth = (px * props.outlineWidth) / 100;
    eachText(context, plan, (text, x, y) => context.strokeText(text, x, y));
    context.restore();
  }
  context.save();
  if (props.shadow) {
    context.shadowColor = 'rgba(0,0,0,0.55)';
    context.shadowBlur = px * 0.18;
    context.shadowOffsetY = px * 0.06;
  }
  context.fillStyle = props.color;
  eachText(context, plan, (text, x, y) => context.fillText(text, x, y));
  context.restore();
}

/** A plan drawn in its own units: the box behind, then the text. */
function drawPlan(
  context: OffscreenCanvasRenderingContext2D,
  plan: TextPlan,
  props: Props,
) {
  setFont(context, props, plan.px);
  if (plan.background) {
    const { x, y, width: w, height: h, radius } = plan.background;
    context.fillStyle = props.background;
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fill();
  }
  // Pieces are set from their baseline, lines from their top.
  context.textAlign = plan.pieces ? 'left' : plan.align;
  context.textBaseline = plan.pieces ? 'alphabetic' : 'top';
  drawBlock(context, plan, plan.px, props);
}

/** From the plan's units to the image's: the box's mirror, slant and turn. */
function planToImage(plan: TextPlan, props: Props) {
  const [a, b, c, d] =
    props.position === 'free'
      ? placementLinear(props.placement as Placement)
      : [
          Math.cos(plan.angle),
          Math.sin(plan.angle),
          -Math.sin(plan.angle),
          Math.cos(plan.angle),
        ];
  return (x: number, y: number): [number, number] => [
    plan.cx + a * x + c * y,
    plan.cy + b * x + d * y,
  ];
}

/**
 * Warped text: the block drawn flat on its own canvas, a little past its
 * rect for the letters that reach out of it, then bent onto the image
 * through the warp, as a picture is.
 */
function drawWarped(plan: TextPlan, props: Props, image: Size) {
  const bend = warpPoint(plan);
  const { block, px } = plan;
  const reach = px * 0.6;
  const x0 = block.x - reach;
  const y0 = block.y - reach;
  const width = Math.max(1, Math.ceil(block.width + reach * 2));
  const height = Math.max(1, Math.ceil(block.height + reach * 2));
  const [flat, context] = createCanvas(width, height);
  context.translate(-x0, -y0);
  drawPlan(context, plan, props);
  const place = planToImage(plan, props);
  return drawMapped(
    flat,
    (s, t) => {
      const x = x0 + s * width;
      const y = y0 + t * height;
      const [bx, by] = bend ? bend(x, y) : [x, y];
      return place(bx, by);
    },
    image,
    24,
  );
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
    const plan = planText(props, input, contextMeasurer(context, props));
    if (!plan) return canvas;
    if (plan.warp) return drawWarped(plan, props, input);
    if (props.position === 'free') {
      // The box with its mirror and slant, as every boxed layer.
      placeContext(context, props.placement, input);
    } else {
      context.translate(plan.cx, plan.cy);
      context.rotate(plan.angle);
    }
    drawPlan(context, plan, props);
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
      const tile: PlannedLine[] = lines.map((text, i) => ({
        text,
        x,
        y: y + i * px * lineHeight,
      }));
      drawBlock(context, { lines: tile, pieces: null }, px, props);
    }
  }
  return canvas;
};
