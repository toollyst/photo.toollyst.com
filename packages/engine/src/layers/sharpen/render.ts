import { deblurCorrection } from '../../filters/deblur';
import { sharpenPixels } from '../../filters/detail';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { sharpen } from './spec';

export const renderSharpen: LayerRenderer<typeof sharpen.props> = (
  input,
  props,
  { scale, status },
) => {
  if (props.amount === 0) return input;
  const removes = props.remove === 'lens' || props.remove === 'motion';
  if (removes) status('Removing the blur…');
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const reach = props.radius * scale;
  const soft = removes
    ? undone(image.data, canvas.width, canvas.height, props, reach)
    : blurCanvas(input, reach)
        .getContext('2d')
        ?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!soft) return input;
  sharpenPixels(image.data, soft, canvas.width, canvas.height, {
    ...props,
    reach,
  });
  context.putImageData(image, 0, 0);
  return canvas;
};

/**
 * A stand-in for the blurred copy that makes the unsharp mask add what
 * deconvolving the brightness by a lens or motion blur adds: data − it.
 */
function undone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  props: { remove: string; angle: number },
  reach: number,
): Float32Array {
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) {
    light[p] =
      0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  }
  const correction = deblurCorrection(
    light,
    width,
    height,
    props.remove === 'motion'
      ? { kind: 'motion', length: reach * 2, angle: props.angle }
      : { kind: 'lens', radius: reach },
  );
  const out = new Float32Array(data.length);
  for (let p = 0; p < light.length; p++) {
    for (let c = 0; c < 3; c++) {
      out[p * 4 + c] = data[p * 4 + c] - correction[p];
    }
    out[p * 4 + 3] = data[p * 4 + 3];
  }
  return out;
}
