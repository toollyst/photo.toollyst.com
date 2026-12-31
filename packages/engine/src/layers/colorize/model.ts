import { COLORIZE_SIDE, colorizeInput } from '../../filters/colorize';
import { onnxSession } from '../../render/models/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. The colors the colorize item's model (DDColor, see the
 * catalog) gives a picture: two planes (a and b) of 512 × 512, from its
 * gray copy at that size. The last two answers are kept by that copy, so
 * a look at the photo (an agent's render) doesn't run the model again.
 */

const SIDE = COLORIZE_SIDE;

const kept: { key: string; ab: Promise<Float32Array> }[] = [];

/** A key for the model's input: its values, hashed. */
function keyOf(input: Float32Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < SIDE * SIDE; i++) {
    hash = Math.imul(hash ^ Math.round(input[i] * 255), 0x01000193);
  }
  return String(hash >>> 0);
}

/** The model's colors (a, then b) for a picture. */
export const colorsOf = (picture: Pixels, status: RenderContext['status']) =>
  colorsOfInput(colorizeInput(picture), status);

/** The model's colors (a, then b) for what it is given (`colorizeInputOf`). */
export function colorsOfInput(
  input: Float32Array,
  status: RenderContext['status'],
): Promise<Float32Array> {
  const key = keyOf(input);
  const found = kept.find((each) => each.key === key);
  if (found) return found.ab;
  const ab = (async () => {
    const { ort, session } = await onnxSession(
      'colorize',
      status,
      'Loading the colorize model…',
    ).catch(() => {
      throw new Error(
        'Couldn’t load the colorize model. Check your connection and try again.',
      );
    });
    status('Coloring…');
    const outputs = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', input, [
        1,
        3,
        SIDE,
        SIDE,
      ]),
    });
    const result = outputs[session.outputNames[0]];
    if (
      result.dims[1] !== 2 ||
      result.dims[2] !== SIDE ||
      result.dims[3] !== SIDE
    ) {
      throw new Error('This colorize model is not supported.');
    }
    return Float32Array.from(result.data as Float32Array);
  })();
  const mine = { key, ab };
  kept.unshift(mine);
  kept.splice(2);
  ab.catch(() => {
    // A failed run isn't kept: the next look tries again.
    const at = kept.indexOf(mine);
    if (at >= 0) kept.splice(at, 1);
  });
  return ab;
}
