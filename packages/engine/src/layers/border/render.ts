import { parseAspect } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { border } from './spec';

export const renderBorder: LayerRenderer<typeof border.props> = (
  input,
  props,
) => {
  const pad = Math.round(
    (Math.min(input.width, input.height) * props.size) / 100,
  );
  const bottom =
    props.mode === 'even'
      ? Math.round((Math.min(input.width, input.height) * props.bottom) / 100)
      : 0;
  let width = input.width + pad * 2;
  let height = input.height + pad * 2 + bottom;
  if (props.mode === 'aspect') {
    const aspect = parseAspect(props.aspect);
    if (aspect > 0) {
      if (width / height < aspect) width = Math.round(height * aspect);
      else height = Math.round(width / aspect);
    }
  }
  if (width === input.width && height === input.height && !props.radius) {
    return input;
  }

  const [canvas, context] = createCanvas(width, height);
  const radius = (Math.min(width, height) * props.radius) / 100;
  context.beginPath();
  context.roundRect(0, 0, width, height, radius);
  context.clip();
  if (props.color !== 'transparent') {
    context.fillStyle = props.color;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(
    input,
    Math.round((width - input.width) / 2),
    Math.round((height - bottom - input.height) / 2),
  );
  return canvas;
};
