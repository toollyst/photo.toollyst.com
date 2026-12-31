import { modelView } from '../../core/model-view';
import { FULL_RECT } from '../../core/place/geometry';
import { MASKS, type SubjectMask } from '../../layers/cutout/segment';
import type { RenderContext } from '../../layers/define';
import { SKYSEG } from '../../models/catalog';
import { cleanSky } from '../../selection/sky';
import { type Asker, answered } from './answering';
import { rememberedOf } from './model-answers';
import { imagenetPlanes } from './model-input';
import { pixelsHash } from './model-pictures';
import { onnxSession } from './onnx';

/*
 * Worker only. Select Sky: the sky item's model, from the device's model
 * store, on a 320 px copy of the picture (so a preview and the full size
 * find the same sky), run once per picture. Trained on photos squeezed to
 * its square, it sees the picture whole, a long one in a view widened
 * round it (`modelView`, STRETCH), never squeezed into a strip.
 */

/** The model's input size, square. */
const SIZE = 320;
/** The most the model's square stretches what it looks at: as it was trained. */
const STRETCH = 2;

const MISSING_MODEL =
  'Couldn’t load the sky model. Check your connection and try again.';

async function skyMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SubjectMask> {
  const { ort, session, model } = await onnxSession(
    'sky',
    status,
    'Loading the sky model…',
  ).catch(() => {
    throw new Error(MISSING_MODEL);
  });
  if (model !== SKYSEG.id) throw new Error('This sky model is not supported.');
  status('Finding the sky…');
  const view = modelView(FULL_RECT, input, { stretch: STRETCH });
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor(
      'float32',
      imagenetPlanes(input, SIZE, SIZE, view),
      [1, 3, SIZE, SIZE],
    ),
  });
  // The first output is the fused one, already 0–1.
  const sky = outputs[session.outputNames[0]].data;
  // The picture's rows and columns of the grid: its top is the sky's.
  const cells = (start: number, length: number) =>
    Math.min(SIZE, Math.round(((1 - start) / length) * SIZE)) -
    Math.max(0, Math.round((-start / length) * SIZE));
  const top = Math.max(0, Math.round((-view.y / view.height) * SIZE));
  return {
    size: SIZE,
    data: cleanSky(sky, SIZE, SIZE, {
      top,
      cells: cells(view.x, view.width) * cells(view.y, view.height),
    }),
    view,
  };
}

const masks = rememberedOf<SubjectMask>('sky');

/** The sky's likelihood on a square grid, remembered for this input, and kept with the photo of the step that asks. */
export function cachedSkyMask(
  input: ImageBitmap,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<SubjectMask> {
  const find = () => masks.of(input, '', () => skyMask(input, status));
  if (!asker) return find();
  return answered(
    {
      kind: 'sky',
      item: 'sky',
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING_MODEL,
    },
    asker,
    MASKS,
    find,
  );
}
