import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { text } from './spec';

/** System font stacks: workers can't load web fonts reliably, so text uses what the device has. */
const FONT_STACKS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono: 'ui-monospace, Menlo, Consolas, "Courier New", monospace',
  impact:
    'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif',
  hand: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive',
  rounded:
    'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif',
};

type Props = Parameters<LayerRenderer<typeof text.props>>[1];

function drawBlock(
  context: OffscreenCanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  px: number,
  props: Props,
) {
  const lineHeight = px * 1.2;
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

export const renderText: LayerRenderer<typeof text.props> = (input, props) => {
  const content = props.uppercase ? props.text.toUpperCase() : props.text;
  if (!content.trim()) return input;
  const { width, height } = input;
  const short = Math.min(width, height);
  const px = (short * props.size) / 100;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  context.font = `${props.weight} ${px}px ${FONT_STACKS[props.font] ?? FONT_STACKS.sans}`;
  context.textBaseline = 'top';
  const lines = content.split('\n');
  const blockWidth = Math.max(
    ...lines.map((line) => context.measureText(line).width),
  );
  const blockHeight = px * 1.2 * lines.length - px * 0.2;

  if (props.repeat) {
    context.textAlign = 'center';
    const stepX = blockWidth * (1 + props.gap / 100);
    const stepY = blockHeight * (1 + props.gap / 100) + px;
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
        ? height - margin - blockHeight
        : (height - blockHeight) / 2;
  context.textAlign = align;

  if (props.background !== 'transparent') {
    const pad = px * 0.35;
    const left =
      align === 'left'
        ? x
        : align === 'right'
          ? x - blockWidth
          : x - blockWidth / 2;
    context.fillStyle = props.background;
    context.beginPath();
    context.roundRect(
      left - pad,
      y - pad,
      blockWidth + pad * 2,
      blockHeight + pad * 2,
      px * 0.25,
    );
    context.fill();
  }
  drawBlock(context, lines, x, y, px, props);
  return canvas;
};
