import type { RenderContext } from '../../layers/define';
import { DEPTH_ANYTHING_V2_SMALL } from '../../models/catalog';
import { type DepthMap, scaledDepth } from '../../selection/depth';
import { type Asker, answered } from './answering';
import { rememberedOf } from './model-answers';
import { imagenetPlanes } from './model-input';
import { pixelsHash, planesKept } from './model-pictures';
import { onnxSession } from './onnx';

/*
 * Worker only. Depth Range: the depth item's model, from the device's model
 * store, on a copy of the picture SHORT pixels on its shorter side (so a
 * preview and the full size find the same depths), run once per picture
 * and made this picture's scale: 0 its nearest, 100 its farthest.
 */

/** The copy's shorter side; both sides are multiples of the model's patch. */
const SHORT = 518;
const PATCH = 14;
/** The longer side at most, for a very long picture. */
const LONG = SHORT * 3;

const MISSING_MODEL =
  'Couldn’t load the depth model. Check your connection and try again.';

/**
 * The copy's size for a picture: SHORT on its shorter side, or LONG on its
 * longer for a very long one, in its own shape either way (never squeezed:
 * the model's cells stay square); both multiples of PATCH.
 */
export function depthSize(width: number, height: number) {
  const scale = Math.min(
    SHORT / Math.min(width, height),
    LONG / Math.max(width, height),
  );
  const side = (length: number) =>
    Math.min(
      LONG,
      Math.max(PATCH, Math.round((length * scale) / PATCH) * PATCH),
    );
  return { width: side(width), height: side(height) };
}

async function depthMap(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<DepthMap> {
  const { ort, session, model } = await onnxSession(
    'depth',
    status,
    'Loading the depth model…',
  ).catch(() => {
    throw new Error(MISSING_MODEL);
  });
  if (model !== DEPTH_ANYTHING_V2_SMALL.id) {
    throw new Error('This depth model is not supported.');
  }
  status('Finding depth…');
  const { width, height } = depthSize(input.width, input.height);
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor(
      'float32',
      imagenetPlanes(input, width, height),
      [1, 3, height, width],
    ),
  });
  const { data, dims } = outputs[session.outputNames[0]];
  return {
    width: dims[dims.length - 1],
    height: dims[dims.length - 2],
    ...scaledDepth(data),
  };
}

const maps = rememberedOf<DepthMap>('depth');

/** How a depth is kept. */
const MAPS = planesKept<DepthMap>({
  to: ({ data, ...size }) => ({ about: size, planes: { data } }),
  from({ about, planes: { data } }) {
    const { width, height, endless } = about as DepthMap;
    if (!(data instanceof Float32Array) || data.length !== width * height) {
      throw new Error('not a depth');
    }
    return { width, height, data, endless };
  },
});

/** The picture's depth, remembered for this input, and kept with the photo of the step that asks. */
export function cachedDepth(
  input: ImageBitmap,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<DepthMap> {
  const find = () => maps.of(input, '', () => depthMap(input, status));
  if (!asker) return find();
  return answered(
    {
      kind: 'depth',
      item: 'depth',
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING_MODEL,
    },
    asker,
    MAPS,
    find,
  );
}
