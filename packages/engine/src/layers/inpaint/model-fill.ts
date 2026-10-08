import { createCanvas } from '../../render/canvas';
import { onnxSession } from '../../render/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. Fills a hole with the erase item's model (Big LaMa, see the
 * catalog): the picture around the hole, scaled to the model's 512 px, and
 * what it draws scaled back. The model sees the same share of the picture
 * at every size, so the preview and the full-size file get the same fill.
 */

/** The model's fixed input size. */
const SIZE = 512;

/** `picture` with the hole (1 = fill) drawn in by the model; the same size. */
export async function modelFill(
  picture: Pixels,
  hole: Uint8Array,
  status: RenderContext['status'],
): Promise<Pixels> {
  const { ort, session } = await onnxSession(
    'erase',
    status,
    'Loading the remove model…',
  ).catch(() => {
    throw new Error(
      'Couldn’t load the remove model. Check your connection and try again.',
    );
  });
  status('Removing…');
  const { width, height } = picture;
  const [full, fullContext] = createCanvas(width, height);
  fullContext.putImageData(
    new ImageData(new Uint8ClampedArray(picture.data), width, height),
    0,
    0,
  );
  const [small, smallContext] = createCanvas(SIZE, SIZE);
  smallContext.imageSmoothingQuality = 'high';
  smallContext.drawImage(full, 0, 0, SIZE, SIZE);
  const seen = smallContext.getImageData(0, 0, SIZE, SIZE).data;

  // The hole at 512, grown to every pixel it touches, so none of what is
  // removed bleeds back in from the edge.
  const [holes, holesContext] = createCanvas(width, height);
  const holeImage = holesContext.createImageData(width, height);
  for (let i = 0; i < hole.length; i++)
    holeImage.data[i * 4 + 3] = hole[i] * 255;
  holesContext.putImageData(holeImage, 0, 0);
  smallContext.clearRect(0, 0, SIZE, SIZE);
  smallContext.drawImage(holes, 0, 0, SIZE, SIZE);
  const holeSeen = smallContext.getImageData(0, 0, SIZE, SIZE).data;

  const count = SIZE * SIZE;
  const image = new Float32Array(3 * count);
  const mask = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const inside = holeSeen[i * 4 + 3] > 0 ? 1 : 0;
    mask[i] = inside;
    for (let c = 0; c < 3; c++) {
      image[c * count + i] = inside ? 0 : seen[i * 4 + c] / 255;
    }
  }
  const feeds: Record<string, unknown> = {};
  for (const name of session.inputNames) {
    feeds[name] = /mask/i.test(name)
      ? new ort.Tensor('float32', mask, [1, 1, SIZE, SIZE])
      : new ort.Tensor('float32', image, [1, 3, SIZE, SIZE]);
  }
  const outputs = await session.run(feeds);
  const drawn = outputs[session.outputNames[0]].data;
  // Some exports give 0–1, this one 0–255.
  let most = 0;
  for (let i = 0; i < drawn.length; i++) most = Math.max(most, drawn[i]);
  const scale = most <= 1.5 ? 255 : 1;
  const filled = smallContext.createImageData(SIZE, SIZE);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      filled.data[i * 4 + c] = drawn[c * count + i] * scale;
    }
    filled.data[i * 4 + 3] = 255;
  }
  smallContext.putImageData(filled, 0, 0);
  fullContext.imageSmoothingQuality = 'high';
  fullContext.drawImage(small, 0, 0, width, height);
  const back = fullContext.getImageData(0, 0, width, height);
  full.width = 0;
  holes.width = 0;
  return { width, height, data: back.data };
}
