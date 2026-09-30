import { placementBox } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import {
  BOX_PAD,
  blockSize,
  fontOf,
  framedSize,
  LINE_HEIGHT,
  textLines,
} from './layout';
import type { text } from './spec';

type Props = Parameters<LayerRenderer<typeof text.props>>[1];

function drawBlock(
  context: OffscreenCanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  px: number,
  props: Props,
) {
  const lineHeight = px * LINE_HEIGHT;
  if (props.outline !== 'transparent') {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = props.outline;
    context.lineWidth = (px * props.outlineWidth) / 100;
    lines.forEach((line, i) => {
      context.strokeText(line, x, y + i * lineHeight);
    });
    context.restore();
  }
  context.save();
  if (props.shadow) {
    context.shadowColor = 'rgba(0,0,0,0.55)';
    context.shadowBlur = px * 0.18;
    context.shadowOffsetY = px * 0.06;
  }
  context.fillStyle = props.color;
  lines.forEach((line, i) => {
    context.fillText(line, x, y + i * lineHeight);
  });
  context.restore();
}

/** The box behind a block whose top is at `y` and `x` is where its lines align. */
function drawBackground(
  context: OffscreenCanvasRenderingContext2D,
  block: { width: number; height: number },
  x: number,
  y: number,
  px: number,
  props: Props,
) {
  if (props.background === 'transparent') return;
  const pad = px * BOX_PAD;
  const align = context.textAlign;
  const left =
    align === 'left'
      ? x
      : align === 'right'
        ? x - block.width
        : x - block.width / 2;
  context.fillStyle = props.background;
  context.beginPath();
  context.roundRect(
    left - pad,
    y - pad,
    block.width + pad * 2,
    block.height + pad * 2,
    px * 0.25,
  );
  context.fill();
}

/** An overlay: only the text, on a clear canvas the size of the input. */
export const renderText: LayerRenderer<typeof text.props> = (input, props) => {
  const lines = textLines(props);
  // Nothing to draw leaves the input as it is.
  if (!lines.length) return input;
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.textBaseline = 'top';

  if (!props.repeat && props.position === 'free') {
    // The text fills its box whole, like a picture, and turns with it.
    const box = placementBox(props.placement, input);
    const reference = 100;
    context.font = fontOf(props, reference);
    const framed = framedSize(context, props, lines, reference);
    const px =
      reference *
      Math.min(box.width / framed.width, box.height / framed.height);
    if (!(px > 0)) return canvas;
    context.font = fontOf(props, px);
    const block = blockSize(context, lines, px);
    context.translate(box.cx, box.cy);
    context.rotate(box.angle);
    context.textAlign = 'center';
    drawBackground(context, block, 0, -block.height / 2, px, props);
    drawBlock(context, lines, 0, -block.height / 2, px, props);
    return canvas;
  }

  const short = Math.min(width, height);
  const px = (short * props.size) / 100;
  context.font = fontOf(props, px);
  const block = blockSize(context, lines, px);

  if (props.repeat) {
    context.textAlign = 'center';
    const stepX = block.width * (1 + props.gap / 100);
    const stepY = block.height * (1 + props.gap / 100) + px;
    const reach = Math.hypot(width, height) / 2;
    context.translate(width / 2, height / 2);
    context.rotate((props.angle * Math.PI) / 180);
    for (let row = 0, y = -reach; y < reach; row++, y += stepY) {
      const shift = row % 2 ? stepX / 2 : 0;
      for (let x = -reach - shift; x < reach + stepX; x += stepX) {
        drawBlock(context, lines, x, y, px, props);
      }
    }
    return canvas;
  }

  const [row, column] = props.position.includes('-')
    ? props.position.split('-')
    : ['top', 'bottom'].includes(props.position)
      ? [props.position, 'center']
      : ['middle', props.position];
  const margin = (short * props.margin) / 100;
  const align =
    column === 'left' ? 'left' : column === 'right' ? 'right' : 'center';
  const x =
    align === 'left' ? margin : align === 'right' ? width - margin : width / 2;
  const y =
    row === 'top'
      ? margin
      : row === 'bottom'
        ? height - margin - block.height
        : (height - block.height) / 2;
  context.textAlign = align;
  drawBackground(context, block, x, y, px, props);
  drawBlock(context, lines, x, y, px, props);
  return canvas;
};
