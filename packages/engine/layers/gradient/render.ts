import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { gradient } from './spec';

const colorOf = (color: string) =>
  color === 'transparent' ? 'rgba(0,0,0,0)' : color;

export const renderGradient: LayerRenderer<typeof gradient.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const reach = props.reach / 100;
  let paint: CanvasGradient;
  if (props.shape === 'radial') {
    const x = (width * props.x) / 100;
    const y = (height * props.y) / 100;
    paint = context.createRadialGradient(
      x,
      y,
      0,
      x,
      y,
      Math.hypot(width, height) * reach,
    );
  } else {
    // Along the angle, through the middle, over `reach` of the diagonal.
    const theta = ((props.angle - 90) * Math.PI) / 180;
    const half = (Math.hypot(width, height) / 2) * reach;
    const dx = Math.cos(theta) * half;
    const dy = Math.sin(theta) * half;
    paint = context.createLinearGradient(
      width / 2 - dx,
      height / 2 - dy,
      width / 2 + dx,
      height / 2 + dy,
    );
  }
  paint.addColorStop(0, colorOf(props.from));
  paint.addColorStop(1, colorOf(props.to));
  context.globalCompositeOperation = props.mix as GlobalCompositeOperation;
  context.fillStyle = paint;
  context.fillRect(0, 0, width, height);
  return canvas;
};
