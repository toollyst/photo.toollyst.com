import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { transform } from './spec';

type Source = ImageBitmap | OffscreenCanvas;

function turn(
  input: Source,
  degrees: number,
  flipH: boolean,
  flipV: boolean,
): Source {
  if (!degrees && !flipH && !flipV) return input;
  const sideways = degrees === 90 || degrees === 270;
  const width = sideways ? input.height : input.width;
  const height = sideways ? input.width : input.height;
  const [canvas, context] = createCanvas(width, height);
  context.translate(width / 2, height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  context.drawImage(input, -input.width / 2, -input.height / 2);
  return canvas;
}

function straighten(
  input: Source,
  degrees: number,
  edges: string,
  background: string,
): OffscreenCanvas {
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  const { width: w, height: h } = input;
  let width: number;
  let height: number;
  if (edges === 'expand') {
    width = w * cos + h * sin;
    height = w * sin + h * cos;
  } else {
    // The largest upright rect with the same shape inside the tilted image.
    const scale = Math.min(w / (w * cos + h * sin), h / (w * sin + h * cos));
    width = w * scale;
    height = h * scale;
  }
  const [canvas, context] = createCanvas(width, height);
  if (edges === 'expand') fillBackground(context, background);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(theta);
  context.drawImage(input, -w / 2, -h / 2);
  return canvas;
}

export const renderTransform: LayerRenderer<typeof transform.props> = (
  input,
  props,
) => {
  const turned = turn(input, Number(props.rotate), props.flipH, props.flipV);
  if (!props.angle) return turned;
  return straighten(turned, props.angle, props.edges, props.background);
};
