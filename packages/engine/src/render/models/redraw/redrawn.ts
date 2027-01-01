import type { Tile } from '../../../core/pixels/tiles';
import type { Size } from '../../../core/types';
import type { Raster, RenderContext } from '../../../layers/define';
import type { PixelBox } from '../../../retouch/pixels';
import { AT_ONCE, inBands } from '../../bands';
import { createCanvas, withPixels } from '../../canvas';
import { scaledSize } from '../../screen/copy-sizes';
import {
  isWhole,
  type ModelPicture,
  pieceOf,
  wholeOf,
} from '../model-pictures';
import type { PixelModel } from './pixel-model';
import {
  allOf,
  ask,
  isOnScreen,
  layTile,
  redrawnOf,
  tellRedrawn,
  tilesFor,
} from './redrawing';
import { meets } from './tile-order';

/*
 * Worker only. The picture as a model draws it again (`pixel-model.ts`),
 * mixed with the picture as it was: what a layer with such a model does.
 */

/** What a model draws of a picture, and how much of it shows. */
export type Redraw = {
  model: PixelModel;
  /** How much of it is mixed in, 0–1. */
  amount: number;
  /**
   * How many times smaller the model sees the picture, one after another:
   * 1 as it is; a smaller one brings what is too broad for the model within
   * its reach, and its change is laid back at the picture's own size.
   */
  passes: readonly number[];
};

/**
 * The picture drawn again by the model, mixed with the picture as it was.
 * The model's part is kept (`redrawing.ts`), so another amount is only
 * mixed again. For the screen it is drawn as far as it is: tiles that are
 * there, the rest as the photo was, and again as more come. A smaller copy
 * is drawn as itself, never the full size's answer made smaller: that
 * would wait for all of it.
 */
export async function redrawn(
  { model, amount, passes }: Redraw,
  input: ImageBitmap,
  context: RenderContext,
): Promise<Raster> {
  if (amount <= 0) return input;
  const { desk, part, check, asker } = context;
  let from = part?.from ?? input;
  const own = from;
  for (const times of passes) {
    if (times <= 1) continue;
    const laid = await laidFrom(model, from, times, context);
    if (!laid) return input;
    from = laid;
  }
  const { width, height } = input;
  const box = part
    ? { x: part.x, y: part.y, width, height }
    : { x: 0, y: 0, width, height };
  if (!passes.includes(1)) {
    const whole = colorsOf(from);
    return mixed(input, box, check, (data, at) =>
      mixIn(data, at, whole, { x: 0, y: 0, ...sizeOf(from) }, amount),
    );
  }
  const named = from === own ? undefined : LAST;
  const picture = await redrawnOf(model, from, desk?.photo, asker, named);
  check();
  let whole = isWhole(picture) ? await wholeOf(picture) : null;
  if (whole) tellRedrawn(model, from, picture, asker, named);
  const pieces: { bytes: Uint8ClampedArray; tile: Tile }[] = [];
  if (!whole) {
    const asked = askedBy(from, context);
    if (desk?.unfinished) {
      ask(model, picture, asked);
      desk.unfinished();
      if (desk.heavyAbove()) return input;
      for (const [index, tile] of tilesFor(model, picture).entries()) {
        if (!picture.pieces.has(index) || !meets(tile, box)) continue;
        const bytes = await pieceOf(picture, index);
        if (bytes) pieces.push({ bytes, tile });
      }
      if (!pieces.length) return input;
    } else {
      // A photo small enough has no smaller copy drawn before this: what
      // there is so far shows meanwhile all the same.
      if (desk && !isOnScreen(desk)) desk.again();
      await allOf(model, picture, asked);
      whole = await wholeOf(picture);
      if (!whole) throw new Error(LOST);
      tellRedrawn(model, from, picture, asker, named);
    }
  }
  /** Mixes what lies at `at` of the picture into its own pixels. */
  return mixed(input, box, check, (data, at) => {
    if (whole)
      mixIn(data, at, whole, { x: 0, y: 0, ...sizeOf(picture) }, amount);
    else mixIn(data, at, soFar(data, at, pieces), at, amount);
  });
}

const LOST = 'What the model drew was lost. Try again.';
/** The last pass over what smaller ones changed: another picture than the layer's own. */
const LAST = 'last';

/** `mix` over the picture's pixels (`data`, RGBA, lying at `at`), some rows at a time when it is large. */
function mixed(
  input: ImageBitmap,
  box: PixelBox,
  check: () => void,
  mix: (data: Uint8ClampedArray, at: PixelBox) => void,
) {
  if (input.width * input.height <= AT_ONCE) {
    return withPixels(input, (data) => mix(data, box));
  }
  return inBands(
    input,
    0,
    (data, width, height, { y }) =>
      mix(data, { x: box.x, y: box.y + y, width, height }),
    check,
  );
}

/** A picture made smaller for the model, and with its change laid back once that is there. */
type Stage = { small: ImageBitmap; laid?: ImageBitmap };

/** By the picture it was made of, and how many times smaller: a drawing again finds them. */
const stages = new WeakMap<ImageBitmap, Map<number, Stage>>();

/** What the model sees at, `times` smaller than the picture. */
export const smallerBy = ({ width, height }: Size, times: number): Size => ({
  width: Math.max(1, Math.round(width / times)),
  height: Math.max(1, Math.round(height / times)),
});

/**
 * The picture with what the model changed of it `times` smaller; null while
 * that is still drawn and the drawing for the screen goes on without.
 */
async function laidFrom(
  model: PixelModel,
  input: ImageBitmap,
  times: number,
  context: RenderContext,
): Promise<ImageBitmap | null> {
  const { desk, asker, check } = context;
  const named = `1/${times}`;
  const own = stages.get(input) ?? new Map<number, Stage>();
  stages.set(input, own);
  let stage = own.get(times);
  if (!stage) {
    const { width, height } = smallerBy(input, times);
    stage = {
      small: await createImageBitmap(input, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      }),
    };
    own.set(times, stage);
  }
  const { small } = stage;
  const picture = await redrawnOf(model, small, desk?.photo, asker, named);
  check();
  if (!isWhole(picture)) {
    const asked = askedBy(small, context, true);
    if (desk?.unfinished) {
      ask(model, picture, asked);
      desk.unfinished();
      return null;
    }
    await allOf(model, picture, asked);
  }
  tellRedrawn(model, small, picture, asker, named);
  if (stage.laid) return stage.laid;
  const drawn = await wholeOf(picture);
  if (!drawn) throw new Error(LOST);
  const seen = colorsOf(small);
  const change = new Int16Array(drawn.length);
  for (let i = 0; i < change.length; i++) change[i] = drawn[i] - seen[i];
  const size = sizeOf(small);
  const raster = await mixed(
    input,
    { x: 0, y: 0, ...sizeOf(input) },
    check,
    (data, at) => addSmoothly(data, at, input, change, size),
  );
  stage.laid = await createImageBitmap(raster);
  return stage.laid;
}

/** `change` (RGB, `of` its size) added to `data` (RGBA, where `at` lies in a picture `whole` large), read between its pixels. */
export function addSmoothly(
  data: Uint8ClampedArray | Float32Array,
  at: PixelBox,
  whole: Size,
  change: Int16Array | Float32Array,
  of: Size,
) {
  const [across, down] = [of.width / whole.width, of.height / whole.height];
  const clamp = (n: number, size: number) => Math.min(size - 1, Math.max(0, n));
  for (let y = 0; y < at.height; y++) {
    const fy = (at.y + y + 0.5) * down - 0.5;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const upper = clamp(y0, of.height) * of.width;
    const lower = clamp(y0 + 1, of.height) * of.width;
    for (let x = 0; x < at.width; x++) {
      const fx = (at.x + x + 0.5) * across - 0.5;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const left = clamp(x0, of.width);
      const right = clamp(x0 + 1, of.width);
      const to = (y * at.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top =
          change[(upper + left) * 3 + c] * (1 - tx) +
          change[(upper + right) * 3 + c] * tx;
        const bottom =
          change[(lower + left) * 3 + c] * (1 - tx) +
          change[(lower + right) * 3 + c] * tx;
        data[to + c] += top * (1 - ty) + bottom * ty;
      }
    }
  }
}

/** A picture's own colors, RGB bytes. */
function colorsOf(picture: ImageBitmap): Uint8ClampedArray {
  const { width, height } = picture;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  canvas.width = 0;
  const out = new Uint8ClampedArray(width * height * 3);
  for (let p = 0, q = 0; q < out.length; p += 4, q += 3) {
    out[q] = data[p];
    out[q + 1] = data[p + 1];
    out[q + 2] = data[p + 2];
  }
  return out;
}

const sizeOf = ({ width, height }: Size): Size => ({ width, height });

/** What the work on `input` is told of a drawing that asks for it; `smaller`: it is a smaller one of the picture, no place of it on the screen. */
function askedBy(
  input: ImageBitmap,
  { desk, part, scale, check, progress }: RenderContext,
  smaller = false,
): Parameters<typeof ask>[2] {
  const own = {};
  const { width, height } = input;
  const other = smaller
    ? undefined
    : scale < 1
      ? { width: Math.round(width / scale), height: Math.round(height / scale) }
      : part && desk && desk.copyScale < 1
        ? scaledSize(input, desk.copyScale)
        : undefined;
  return {
    input,
    by: !desk?.unfinished ? 'run' : part ? 'part' : 'copy',
    photo: desk?.photo ?? own,
    chain: desk?.chain ?? '',
    wanted: () => {
      try {
        check();
        return true;
      } catch {
        return false;
      }
    },
    // What is on the screen, in this picture's pixels: not in a copy's.
    seen: () =>
      smaller || scale < 1 ? null : (desk?.seen({ width, height }) ?? null),
    other,
    progress,
    came: (box, all) => {
      if (!desk?.unfinished || (smaller && !all)) return;
      if (all || !desk.heavyAbove()) desk.again(part ? box : undefined, all);
    },
  };
}

/** The picture's own RGB at `box` (`data`, RGBA) with the tiles there are laid over it. */
function soFar(
  data: Uint8ClampedArray,
  box: PixelBox,
  pieces: readonly { bytes: Uint8ClampedArray; tile: Tile }[],
): Uint8ClampedArray {
  const out = new Uint8ClampedArray((data.length / 4) * 3);
  for (let p = 0, q = 0; q < out.length; p += 4, q += 3) {
    out[q] = data[p];
    out[q + 1] = data[p + 1];
    out[q + 2] = data[p + 2];
  }
  for (const { bytes, tile } of pieces) layTile(out, box, bytes, tile);
  return out;
}

/** `data` (RGBA, where `at` lies) moved toward `clean` (RGB, where `of` lies) by `amount`. */
function mixIn(
  data: Uint8ClampedArray,
  at: PixelBox,
  clean: Uint8ClampedArray,
  of: PixelBox,
  amount: number,
) {
  for (let y = 0; y < at.height; y++) {
    let p = y * at.width * 4;
    let q = ((at.y + y - of.y) * of.width + at.x - of.x) * 3;
    for (let x = 0; x < at.width; x++, p += 4, q += 3) {
      data[p] += (clean[q] - data[p]) * amount;
      data[p + 1] += (clean[q + 1] - data[p + 1]) * amount;
      data[p + 2] += (clean[q + 2] - data[p + 2]) * amount;
    }
  }
}
