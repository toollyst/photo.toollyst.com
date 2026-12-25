import { vignettePixels, vignetteRing } from '../../adjust/vignette';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { vignette } from './spec';

export const renderVignette: LayerRenderer<typeof vignette.props> = (
  input,
  props,
  { part },
) => {
  if (props.amount === 0) return input;
  const { width, height } = input;
  if (props.style === 'highlight' || props.style === 'color') {
    const style = props.style;
    return withPixels(input, (data) =>
      vignettePixels(data, width, height, style, props, part),
    );
  }
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);

  // Paint overlay: a gradient of black or white over the ring.
  const { x, y, whole } = part ?? { x: 0, y: 0, whole: input };
  const { sx, sy, corner, start, end } = vignetteRing(
    whole.width,
    whole.height,
    props,
  );
  const color = props.amount > 0 ? '0,0,0' : '255,255,255';
  const alpha = Math.abs(props.amount) / 100;

  context.translate(whole.width / 2 - x, whole.height / 2 - y);
  context.scale(sx, sy);
  const gradient = context.createRadialGradient(0, 0, start, 0, 0, end);
  gradient.addColorStop(0, `rgba(${color},0)`);
  gradient.addColorStop(1, `rgba(${color},${alpha})`);
  context.fillStyle = gradient;
  context.fillRect(-corner, -corner, corner * 2, corner * 2);
  return canvas;
};
