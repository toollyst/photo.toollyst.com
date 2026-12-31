import type { RenderContext } from '../../layers/define';
import { DEPTH_ANYTHING_V2_SMALL } from '../../models/catalog';
import { normalizeDepth } from '../../selection/depth';
import { answerKey } from './model-answers';
import { imagenetPlanes } from './model-input';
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

/** Depth 0–100 on a `width` × `height` grid over the picture. */
export type DepthMap = { width: number; height: number; data: Float32Array };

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
    throw new Error(
      'Couldn’t load the depth model. Check your connection and try again.',
    );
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
    data: normalizeDepth(data),
  };
}

const maps = new WeakMap<object, Promise<DepthMap>>();

/** The picture's depth, remembered for this input. */
export function cachedDepth(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<DepthMap> {
  const key = answerKey(input);
  let pending = maps.get(key);
  if (!pending) {
    pending = depthMap(input, status);
    maps.set(key, pending);
    pending.catch(() => maps.delete(key));
  }
  return pending;
}

/** The answer `cachedDepth` keeps for this picture, if the model has looked at it. */
export const keptDepth = (picture: object) => maps.get(answerKey(picture));
