import type { SubjectMask } from '../layers/cutout/segment';
import type { RenderContext } from '../layers/define';
import { SKYSEG } from '../models/catalog';
import { cleanSky } from '../selection/sky';
import { imagenetPlanes } from './model-input';
import { onnxSession } from './onnx';

/*
 * Worker only. Select Sky: the sky item's model, from the device's model
 * store, on a 320 px copy of the picture (so a preview and the full size
 * find the same sky), run once per picture.
 */

/** The model's input size, square. */
const SIZE = 320;

async function skyMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SubjectMask> {
  const { ort, session, model } = await onnxSession(
    'sky',
    status,
    'Loading the sky model…',
  ).catch(() => {
    throw new Error(
      'Couldn’t load the sky model. Check your connection and try again.',
    );
  });
  if (model !== SKYSEG.id) throw new Error('This sky model is not supported.');
  status('Finding the sky…');
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor(
      'float32',
      imagenetPlanes(input, SIZE, SIZE),
      [1, 3, SIZE, SIZE],
    ),
  });
  // The first output is the fused one, already 0–1.
  const sky = outputs[session.outputNames[0]].data;
  return { size: SIZE, data: cleanSky(sky, SIZE, SIZE) };
}

const masks = new WeakMap<ImageBitmap, Promise<SubjectMask>>();

/** The sky's likelihood on a square grid, remembered for this input. */
export function cachedSkyMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SubjectMask> {
  let pending = masks.get(input);
  if (!pending) {
    pending = skyMask(input, status);
    masks.set(input, pending);
    pending.catch(() => masks.delete(input));
  }
  return pending;
}
