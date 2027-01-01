import { changeMask, pressReading } from '../../color/inks';
import { separatePixels } from '../../color/separation';
import { cmykOf } from '../../color/settings';
import { lutSourceOf, lutTableOf } from '../../layers/lut/table';
import { reportOfBytes } from '../bake';
import { createCanvas } from '../canvas';
import { copyOf } from '../frames';
import type { OnPress, Separated } from '../protocol';

/* Worker only. What a picture comes to on paper, by a color view's settings. */

/** What a color view is made by. */
export const settingsOf = async (view: string) =>
  (await lutSourceOf(view)).view?.settings;

export async function inksOf(view: string, colors: number[][]) {
  const settings = await settingsOf(view);
  // What the view shows is worked out with it: it is seen next.
  await lutTableOf(view);
  return colors.map(([r, g, b]) => cmykOf(settings, r, g, b));
}

export async function inkAt(
  bitmap: ImageBitmap,
  view: string,
  { x, y }: { x: number; y: number },
): Promise<number[] | null> {
  const [, context] = createCanvas(1, 1);
  const { width, height } = bitmap;
  const [left, top] = [
    Math.min(width - 1, Math.max(0, Math.floor(x * width))),
    Math.min(height - 1, Math.max(0, Math.floor(y * height))),
  ];
  context.drawImage(bitmap, -left, -top);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  return a ? cmykOf(await settingsOf(view), r, g, b) : null;
}

/** So many rows are separated at a time: other photos go on between them. */
const ROWS = 256;

export async function separated(
  view: string,
  picture: Blob,
  flat: boolean,
): Promise<Separated> {
  const settings = await settingsOf(view);
  const bitmap = await createImageBitmap(picture, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const { width, height } = bitmap;
  const [, context] = createCanvas(width, height);
  if (flat) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const ink = new Uint8Array(width * height * 4);
  const alpha = new Uint8Array(width * height);
  let icc = new Uint8Array();
  for (let top = 0; top < height; top += ROWS) {
    const rows = Math.min(ROWS, height - top);
    const { data } = context.getImageData(0, top, width, rows);
    const part = separatePixels(data, settings);
    ink.set(part.ink, top * width * 4);
    alpha.set(part.alpha, top * width);
    icc = part.icc as Uint8Array<ArrayBuffer>;
    await new Promise((next) => setTimeout(next, 0));
  }
  return { ink, alpha, icc: icc.slice(), width, height };
}

export async function onPress(
  bitmap: ImageBitmap,
  {
    view,
    limit,
    maxSide = 0,
    mask = false,
  }: { view: string; limit: number; maxSide?: number; mask?: boolean },
): Promise<OnPress> {
  const settings = await settingsOf(view);
  const copy = await copyOf(bitmap, maxSide);
  const { width, height } = copy;
  const [, context] = createCanvas(width, height);
  context.drawImage(copy, 0, 0);
  copy.close();
  const { data } = context.getImageData(0, 0, width, height);
  return {
    ...pressReading(data, settings, limit),
    mask: mask
      ? await reportOfBytes({ data: changeMask(data, settings), width, height })
      : null,
  };
}
