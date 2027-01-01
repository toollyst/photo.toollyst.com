import { LOOK_NUMBERS, packLook } from '../looks/closeness';
import { type Pieces, readPieces } from '../looks/pieces';
import { modelFiles } from './files';
import { runModel } from './onnx';

/*
 * Model worker only. What pictures show and what words say, as numbers
 * that are close when they fit (the `looks` item's model): one graph looks
 * at pictures, several at once; the other reads words.
 */

const ITEM = 'looks';
/** The model's files, by their place in the catalog entry. */
const [LOOK, WORDS, PIECES] = [0, 1, 2];
/** The square a picture is shown in, whatever its shape. */
const SIDE = 256;
/** The pieces the words are made of, filled up. */
const LENGTH = 64;

const canvas = () =>
  new OffscreenCanvas(SIDE, SIDE).getContext('2d', {
    willReadFrequently: true,
  });
let drawn: ReturnType<typeof canvas> = null;

export async function lookAt(
  images: readonly ImageBitmap[],
): Promise<Int8Array> {
  drawn ??= canvas();
  const context = drawn;
  if (!context) throw new Error('No 2D canvas to read pictures on.');
  context.imageSmoothingQuality = 'high';
  const count = SIDE * SIDE;
  const planes = new Float32Array(images.length * 3 * count);
  for (const [n, image] of images.entries()) {
    // What is clear is white, as on a page.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, SIDE, SIDE);
    context.drawImage(image, 0, 0, SIDE, SIDE);
    const { data } = context.getImageData(0, 0, SIDE, SIDE);
    const from = n * 3 * count;
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        planes[from + c * count + i] = data[i * 4 + c] / 127.5 - 1;
      }
    }
  }
  const { pooler_output: said } = await runModel(
    ITEM,
    LOOK,
    {
      pixel_values: { data: planes, dims: [images.length, 3, SIDE, SIDE] },
    },
    true,
  );
  const looks = new Int8Array(images.length * LOOK_NUMBERS);
  if (said?.type === 'int64' || said?.data.length !== looks.length) {
    throw new Error('This model of what photos show is not supported.');
  }
  for (let n = 0; n < images.length; n++) {
    const at = n * LOOK_NUMBERS;
    looks.set(packLook(said.data.subarray(at, at + LOOK_NUMBERS)), at);
  }
  return looks;
}

let pieces: Promise<Pieces> | null = null;

export async function readWords(words: string): Promise<Float32Array> {
  pieces ??= modelFiles(ITEM, PIECES).then(({ files }) => {
    const { buffer, byteOffset, byteLength } = files[PIECES];
    return readPieces(
      buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer,
    );
  });
  pieces.catch(() => {
    pieces = null;
  });
  const ids = (await pieces).of(words, LENGTH);
  const { pooler_output: said } = await runModel(ITEM, WORDS, {
    input_ids: {
      type: 'int64',
      data: BigInt64Array.from(ids, BigInt),
      dims: [1, LENGTH],
    },
  });
  if (!said || said.type === 'int64' || said.data.length !== LOOK_NUMBERS) {
    throw new Error('This model of what photos show is not supported.');
  }
  return said.data;
}
