import { createCanvas } from './canvas';

/*
 * Worker only. A picture as the vision models here take it: drawn at the
 * model's size, its red, green and blue as planes one after another,
 * standardised as ImageNet's mean and spread (what they were trained on).
 */

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** The picture at `width` × `height`, as standardised RGB planes. */
export function imagenetPlanes(
  input: CanvasImageSource,
  width: number,
  height: number,
): Float32Array {
  const [, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const count = width * height;
  const planes = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      planes[c * count + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return planes;
}
