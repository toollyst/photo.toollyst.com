import { placementBox } from '../../core/geometry';
import { placeContext } from '../../core/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { ensureFont } from './fonts';
import {
  BOX_PAD,
  blockSize,
  framedSize,
  lineHeightOf,
  setFont,
  textLines,
  wrapLines,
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
  const lineHeight = px * lineHeightOf(props);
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

  const short = Math.min(width, height);
  const lineHeight = lineHeightOf(props);

  if (!props.repeat && props.position === 'free') {
    const box = placementBox(props.placement, input);
    placeContext(context, props.placement, input);
    if (props.fit === 'wrap') {
      // A paragraph: its size set, its lines broken at the box's width.
      const px = (short * props.size) / 100;
      setFont(context, props, px);
      const pad = props.background === 'transparent' ? 0 : px * BOX_PAD;
      const wrapped = wrapLines(context, lines, box.width - pad * 2);
      const block = blockSize(context, wrapped, px, lineHeight);
      const align = props.align === 'auto' ? 'left' : props.align;
      const x =
        align === 'left'
          ? -box.width / 2 + pad
          : align === 'right'
            ? box.width / 2 - pad
            : 0;
      const y = -box.height / 2 + pad;
      context.textAlign = align;
      drawBackground(context, block, x, y, px, props);
      drawBlock(context, wrapped, x, y, px, props);
      return canvas;
    }
    // The text fills its box whole, like a picture, and turns with it.
    const reference = 100;
    setFont(context, props, reference);
    const framed = framedSize(context, props, lines, reference);
    const px =
      reference *
      Math.min(box.width / framed.width, box.height / framed.height);
    if (!(px > 0)) return canvas;
    setFont(context, props, px);
    const block = blockSize(context, lines, px, lineHeight);
    const align = props.align === 'auto' ? 'center' : props.align;
    const x =
      align === 'left'
        ? -block.width / 2
        : align === 'right'
          ? block.width / 2
          : 0;
    context.textAlign = align;
    drawBackground(context, block, x, -block.height / 2, px, props);
    drawBlock(context, lines, x, -block.height / 2, px, props);
    return canvas;
  }

  const px = (short * props.size) / 100;
  setFont(context, props, px);
  const block = blockSize(context, lines, px, lineHeight);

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
  // The block sits by its position; its lines line up by Align.
  const left =
    column === 'left'
      ? margin
      : column === 'right'
        ? width - margin - block.width
        : (width - block.width) / 2;
  const align =
    props.align !== 'auto'
      ? props.align
      : column === 'left'
        ? 'left'
        : column === 'right'
          ? 'right'
          : 'center';
  const x =
    align === 'left'
      ? left
      : align === 'right'
        ? left + block.width
        : left + block.width / 2;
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
