import { applyLut } from '../../core/color/lut';
import { lutTableHere, lutTableOf } from '../../layers/lut/table';
import { createCanvas } from '../canvas';

/*
 * Worker only. A picture on its way to the screen seen through a color
 * view (`color/view.ts`: as it prints, the plates, what changes), given by
 * its asset: the photo itself, its steps and its files know nothing of it.
 */

function seenThrough(
  picture: ImageBitmap,
  table: Awaited<ReturnType<typeof lutTableOf>>,
): ImageBitmap {
  const [canvas, context] = createCanvas(picture.width, picture.height);
  context.drawImage(picture, 0, 0);
  picture.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  applyLut(image.data, table);
  context.putImageData(image, 0, 0);
  return canvas.transferToImageBitmap();
}

/** The picture through the view, which takes its place: it is closed. */
export const through = async (
  picture: ImageBitmap,
  view: string,
): Promise<ImageBitmap> => seenThrough(picture, await lutTableOf(view));

/** `through` at once, where the view's table is made already; the picture as it is where it isn't. */
export function throughNow(picture: ImageBitmap, view: string): ImageBitmap {
  const table = lutTableHere(view);
  return table ? seenThrough(picture, table) : picture;
}
