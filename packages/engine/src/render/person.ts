import type { Area } from '../core/area';
import type { RenderContext } from '../layers/define';
import type { Steps } from '../selection/edging/plane';
import { Apart, FAINT } from '../warp/apart';
import type { ReadBox } from '../warp/read';
import { taken } from './breath';
import { createCanvas } from './canvas';
import { type MaskValues, maskOf } from './mask';

/*
 * Worker only. The person a layer moves (a face, a body), told apart from
 * what is behind them on a part of its input: who they are is kept with the
 * layer (`area`), as pixels.
 */

/** Pixels round someone whose color a camera and a JPEG spread. */
const RIM = 3;

/** How far in their edge is soft, in cells of the grid people are found on: it is found again over two of them each side. */
const SOFT = 2.5;
const PEOPLE_CELLS = 256;

/** Rows read at once. */
const ROWS = 256;

/** A part of a canvas, straight RGBA; or its alpha alone, a byte a pixel, but where it is `FAINT`. */
function* rowsOf(
  context: OffscreenCanvasRenderingContext2D,
  { left, top, right, bottom }: ReadBox,
  alpha: boolean,
): Steps<Uint8ClampedArray> {
  const wide = right - left;
  const size = alpha ? 1 : 4;
  const out = new Uint8ClampedArray(wide * (bottom - top) * size);
  for (let y = top; y < bottom; y += ROWS) {
    const rows = Math.min(ROWS, bottom - y);
    const { data } = context.getImageData(left, y, wide, rows);
    const o = (y - top) * wide;
    if (alpha) {
      for (let i = 0, n = wide * rows; i < n; i++) {
        const a = data[i * 4 + 3];
        if (a >= FAINT) out[o + i] = a;
      }
    } else out.set(data, o * 4);
    yield;
  }
  return out;
}

/** Who `area` is of, apart in `box` of `picture` (the input, or what was made of it); null when that isn't known, or all of it is one. */
export async function personApart(
  input: ImageBitmap,
  picture: ImageBitmap | OffscreenCanvas,
  area: Area | null,
  box: ReadBox,
  { status, layer, asset, asker, scale, check }: RenderContext,
): Promise<Apart | null> {
  if (!area) return null;
  const { width, height } = input;
  const mask = await maskOf(
    {
      mask: 'area',
      maskSelection: area,
      maskFeather: 0,
      maskInvert: false,
    } as MaskValues,
    input,
    status,
    { clip: layer, asset },
    asker,
  );
  if (!mask) return null;
  const live = () => {
    check();
    return true;
  };
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('Canvas is not available.');
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0);
  return taken(
    (function* () {
      return yield* Apart.of({
        mask: yield* rowsOf(maskContext, box, true),
        pixels: yield* rowsOf(context, box, false),
        width: box.right - box.left,
        height: box.bottom - box.top,
        soft: (SOFT * Math.min(width, height)) / PEOPLE_CELLS,
        rim: Math.max(1, Math.round(RIM * scale)),
      });
    })(),
    live,
  );
}
