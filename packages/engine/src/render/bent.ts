import { fieldBounds, type LiquifyField } from '../warp/field';
import type { ReadBox, ReadBy } from '../warp/read';
import { readFrom, readSteps } from '../warp/read';
import { taken } from './breath';
import { createCanvas } from './canvas';
import { filesBeside, readOnFiles } from './files';

/*
 * Worker only. A layer's input read through a displacement field
 * (`warp/read.ts`): only what moves is read, in bands, one here and the
 * others on the file workers when there is much of it, with room between
 * its rows for what else this worker is asked, and stopped once it is no
 * longer wanted.
 */

/** Pixels from which it is worth handing some of them over. */
const MUCH = 1_000_000;

type Picture = CanvasImageSource & { width: number; height: number };

export async function bent(
  input: Picture,
  field: LiquifyField,
  by: ReadBy,
  check: () => void,
): Promise<OffscreenCanvas> {
  const { width, height } = input;
  const live = () => {
    check();
    return true;
  };
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const inclusive = fieldBounds(field, width, height);
  const region: ReadBox = {
    left: inclusive.left,
    top: inclusive.top,
    right: inclusive.right + 1,
    bottom: inclusive.bottom + 1,
  };
  const wide = region.right - region.left;
  const high = region.bottom - region.top;
  const others = wide * high > MUCH ? await filesBeside() : 0;
  const bands = Array.from({ length: others + 1 }, (_, i): ReadBox => {
    const at = (k: number) =>
      region.top + Math.round((high * k) / (others + 1));
    return { ...region, top: at(i), bottom: at(i + 1) };
  }).filter((band) => band.bottom > band.top);
  // All are taken out before any is put back.
  const jobs = [];
  for (const band of bands) {
    const from = readFrom(field, width, height, band);
    const image = context.getImageData(
      from.left,
      from.top,
      from.right - from.left,
      from.bottom - from.top,
    );
    live();
    jobs.push({
      band,
      part: {
        data: image.data,
        left: from.left,
        top: from.top,
        wide: image.width,
        high: image.height,
      },
    });
  }
  const size = { width, height };
  const [own, ...handed] = jobs;
  const asked = handed.map(({ band, part }) =>
    readOnFiles({ part, field, size, box: band, by }),
  );
  // Heard below; not wanted any more, they are let go unheard.
  for (const each of asked) each.catch(() => {});
  const put = (band: ReadBox, data: Uint8ClampedArray<ArrayBuffer>) =>
    context.putImageData(
      new ImageData(data, wide, band.bottom - band.top),
      band.left,
      band.top,
    );
  if (own) {
    const { band, part } = own;
    const data = new Uint8ClampedArray(wide * (band.bottom - band.top) * 4);
    await taken(readSteps(part, field, size, band, data, by), live);
    put(band, data);
  }
  for (const [i, each] of asked.entries()) {
    const data = await each;
    live();
    put(handed[i].band, data);
  }
  return canvas;
}
