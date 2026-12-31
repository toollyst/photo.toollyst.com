import { fieldBounds, type LiquifyField } from '../warp/field';
import type { ReadBox, ReadBy } from '../warp/read';
import { readFrom, readSteps } from '../warp/read';
import { cellsAt, goingAlong } from '../warp/unsure';
import { breath, taken } from './breath';
import { createCanvas } from './canvas';
import { filesBeside, readOnFiles } from './files';
import type { PersonOnBox } from './models/person';

/*
 * Worker only. A layer's input read through a displacement field
 * (`warp/read.ts`): only what moves is read, in bands, one here and the
 * others on the file workers when there is much of it, with room between
 * its rows for what else this worker is asked, and stopped once it is no
 * longer wanted. The field may be over a part of the input alone, and of
 * that it may be one person who moves, what is behind them staying.
 */

/** Pixels from which it is worth handing some of them over. */
const MUCH = 1_000_000;
/** Rows bent together at once. */
const ROWS = 128;

type Picture = CanvasImageSource & { width: number; height: number };

export async function bent(
  input: Picture,
  field: LiquifyField,
  by: ReadBy,
  check: () => void,
  /** The part of the input the field is over, whole pixels; all of it when left out. */
  box: ReadBox = { left: 0, top: 0, right: input.width, bottom: input.height },
  /** Who alone moves, told apart on that part or one round it. */
  person: PersonOnBox | null = null,
): Promise<OffscreenCanvas> {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const live = () => {
    check();
    return true;
  };
  /** Room for what else is asked, between pieces that each take long. */
  const rests = async () => {
    await breath();
    check();
  };
  /** A part of the field's box, on the one they are told apart on. */
  const theirs = ({ left, top, right, bottom }: ReadBox): ReadBox => {
    const dx = box.left - (person?.box.left ?? 0);
    const dy = box.top - (person?.box.top ?? 0);
    return {
      left: left + dx,
      top: top + dy,
      right: right + dx,
      bottom: bottom + dy,
    };
  };
  await rests();
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  // It is drawn as it is first read: not with the first band as well.
  context.getImageData(0, 0, 1, 1);
  await rests();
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
    const data = person
      ? await taken(person.apart.alone(theirs(from)), live)
      : context.getImageData(
          box.left + from.left,
          box.top + from.top,
          from.right - from.left,
          from.bottom - from.top,
        ).data;
    await rests();
    jobs.push({
      band,
      part: {
        data,
        left: from.left,
        top: from.top,
        wide: from.right - from.left,
        high: from.bottom - from.top,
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
  const put = async (band: ReadBox, data: Uint8ClampedArray<ArrayBuffer>) => {
    if (person) await taken(person.apart.over(theirs(band), data), live);
    context.putImageData(
      new ImageData(data, wide, band.bottom - band.top),
      box.left + band.left,
      box.top + band.top,
    );
  };
  if (own) {
    const { band, part } = own;
    const data = new Uint8ClampedArray(wide * (band.bottom - band.top) * 4);
    await taken(readSteps(part, field, size, band, data, by), live);
    await put(band, data);
  }
  for (const [i, each] of asked.entries()) {
    const data = await each;
    await rests();
    await put(handed[i].band, data);
  }
  if (person?.apart.unsure) {
    await bendTogether(context, field, by, live, { box, region }, person);
  }
  return canvas;
}

/** Where it isn't clear what is the person, all that is there bends with them, over what was put there. */
async function bendTogether(
  context: OffscreenCanvasRenderingContext2D,
  field: LiquifyField,
  by: ReadBy,
  live: () => boolean,
  { box, region }: { box: ReadBox; region: ReadBox },
  { apart, box: round }: PersonOnBox,
) {
  const { unsure, picture } = apart;
  if (!unsure) return;
  const size = { width: box.right - box.left, height: box.bottom - box.top };
  /** Where the field's box begins in that they are told apart on. */
  const [dx, dy] = [box.left - round.left, box.top - round.top];
  const lies = {
    kx: size.width / field.width,
    ky: size.height / field.height,
    x: dx,
    y: dy,
  };
  const together = goingAlong(field, unsure, lies);
  const part = {
    data: picture,
    left: -dx,
    top: -dy,
    wide: round.right - round.left,
    high: round.bottom - round.top,
  };
  const on: ReadBox = {
    left: Math.max(region.left, unsure.box.left - dx),
    top: Math.max(region.top, unsure.box.top - dy),
    right: Math.min(region.right, unsure.box.right - dx),
    bottom: Math.min(region.bottom, unsure.box.bottom - dy),
  };
  const wide = on.right - on.left;
  if (wide <= 0) return;
  for (let top = on.top; top < on.bottom; top += ROWS) {
    const rows = { ...on, top, bottom: Math.min(on.bottom, top + ROWS) };
    const high = rows.bottom - top;
    const data = new Uint8ClampedArray(wide * high * 4);
    await taken(readSteps(part, together, size, rows, data, by), live);
    const [x, y] = [box.left + rows.left, box.top + top];
    const there = context.getImageData(x, y, wide, high);
    for (let j = 0, o = 0; j < high; j++) {
      for (let i = 0; i < wide; i++, o += 4) {
        const share = cellsAt(
          unsure,
          unsure.share,
          rows.left + i + dx,
          top + j + dy,
        );
        if (share <= 0) continue;
        for (let c = 0; c < 4; c++) {
          const was = there.data[o + c];
          there.data[o + c] = was + (data[o + c] - was) * share;
        }
      }
    }
    context.putImageData(there, x, y);
    await breath();
    live();
  }
}
