import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { halftone } from './spec';

export const renderHalftone: LayerRenderer<typeof halftone.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const step = Math.max(2, (Math.min(width, height) * props.size) / 100);
  // Sample brightness from a small copy: one pixel per dot cell.
  const [small, smallContext] = createCanvas(
    Math.ceil(width / step),
    Math.ceil(height / step),
  );
  smallContext.drawImage(input, 0, 0, small.width, small.height);
  const data = smallContext.getImageData(0, 0, small.width, small.height).data;
  const c = props.contrast * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const darkness = (x: number, y: number) => {
    const sx = Math.min(small.width - 1, Math.max(0, Math.floor(x / step)));
    const sy = Math.min(small.height - 1, Math.max(0, Math.floor(y / step)));
    const i = (sy * small.width + sx) * 4;
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const v = Math.min(255, Math.max(0, factor * (luma - 128) + 128));
    return 1 - v / 255;
  };

  const [canvas, context] = createCanvas(width, height);
  fillBackground(context, props.paper);
  context.fillStyle = props.ink;
  const theta = (props.angle * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const reach = Math.hypot(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const maxRadius = (step / 2) * Math.SQRT2;
  // Walk a rotated grid that covers the whole image.
  for (let v = -reach / 2; v < reach / 2; v += step) {
    for (let u = -reach / 2; u < reach / 2; u += step) {
      const x = cx + u * cos - v * sin;
      const y = cy + u * sin + v * cos;
      if (x < -step || y < -step || x > width + step || y > height + step) {
        continue;
      }
      const radius = maxRadius * Math.sqrt(darkness(x, y));
      if (radius < 0.3) continue;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
  }
  return canvas;
};
