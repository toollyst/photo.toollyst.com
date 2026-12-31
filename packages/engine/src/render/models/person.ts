import type { Area } from '../../core/area/area';
import type { RenderContext } from '../../layers/define';
import type { Steps } from '../../selection/edging/plane';
import { Apart, edgeAt, FAINT } from '../../warp/apart';
import type { ReadBox } from '../../warp/read';
import { taken } from '../breath';
import { createCanvas } from '../canvas';
import { type MaskValues, maskOf } from '../mask/mask';
import { forgetElsewhere, holdElsewhere } from '../memory-budget';

/*
 * Worker only. The person a layer moves (a face, a body), told apart from
 * what is behind them on a part of its input: who they are is kept with the
 * layer (`area`), as pixels.
 */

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

/** Who was told apart last, of which picture: moved again, they are the same. */
type Kept = {
  input: ImageBitmap;
  of: string;
  box: ReadBox;
  apart: Apart | null;
};
let kept: readonly Kept[] = [];
/** A face and a body, in the first smaller picture and in full. */
const KEEPS = 4;
/** Not asked for so long, they are let go of. */
const IDLE = 60_000;
let idle: ReturnType<typeof setTimeout> | undefined;

function keep(next: readonly Kept[]) {
  kept = next;
  clearTimeout(idle);
  if (!kept.length) {
    forgetElsewhere('persons');
    return;
  }
  const bytes = kept.reduce((sum, { apart }) => sum + (apart?.bytes ?? 0), 0);
  // Any room asked for is all of it: they are told apart again.
  holdElsewhere('persons', { bytes, idle: bytes }, () => keep([]));
  idle = setTimeout(() => keep([]), IDLE);
}

/** A box is told a little wider, so the next setting's is mostly the same. */
const WIDER = 128;
function wider(box: ReadBox, { width, height }: ImageBitmap): ReadBox {
  const down = (n: number) => Math.max(0, Math.floor(n / WIDER) * WIDER);
  const up = (n: number, most: number) =>
    Math.min(most, Math.ceil(n / WIDER) * WIDER);
  return {
    left: down(box.left),
    top: down(box.top),
    right: up(box.right, width),
    bottom: up(box.bottom, height),
  };
}

const isSame = (a: ReadBox, b: ReadBox) =>
  a.left === b.left &&
  a.top === b.top &&
  a.right === b.right &&
  a.bottom === b.bottom;

/** Someone told apart, on a part of the picture. */
export type PersonOnBox = { apart: Apart; box: ReadBox };

/**
 * Who `area` is of, apart in `box` of `picture` (the input, or what was made
 * of it), or in one round it; null when that isn't known, or all of it is one.
 */
export async function personApart(
  input: ImageBitmap,
  picture: ImageBitmap | OffscreenCanvas,
  area: Area | null,
  box: ReadBox,
  context: RenderContext,
): Promise<PersonOnBox | null> {
  if (!area) return null;
  const of = JSON.stringify(area);
  // The very same box: a larger one is told a little otherwise.
  const round = wider(box, input);
  const last = kept.find(
    (each) => each.input === input && each.of === of && isSame(each.box, round),
  );
  if (last && picture === input) {
    keep([last, ...kept.filter((each) => each !== last)]);
    return last.apart && { apart: last.apart, box: last.box };
  }
  const apart = await tellApart(input, picture, area, round, context);
  if (picture === input) {
    const others = kept.filter(
      (each) => each.input !== input || each.of !== of,
    );
    keep([{ input, of, box: round, apart }, ...others].slice(0, KEEPS));
  }
  return apart && { apart, box: round };
}

async function tellApart(
  input: ImageBitmap,
  picture: ImageBitmap | OffscreenCanvas,
  area: Area,
  box: ReadBox,
  { status, layer, asset, asker, scale, check }: RenderContext,
): Promise<Apart | null> {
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
        ...edgeAt(Math.min(width, height), scale),
      });
    })(),
    live,
  );
}
