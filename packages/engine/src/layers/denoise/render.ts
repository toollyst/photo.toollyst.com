import type { Tile } from '../../core/pixels/tiles';
import type { Size } from '../../core/types';
import { AT_ONCE, inBands } from '../../render/bands';
import { withPixels } from '../../render/canvas';
import {
  isWhole,
  type ModelPicture,
  pieceOf,
  wholeOf,
} from '../../render/models/model-pictures';
import { scaledSize } from '../../render/screen/copy-sizes';
import type { PixelBox } from '../../retouch/pixels';
import type { LayerRenderer, RenderContext } from '../define';
import {
  allOf,
  ask,
  cleanedOf,
  isOnScreen,
  layTile,
  tellCleaned,
  tilesFor,
} from './cleaning';
import type { denoise } from './spec';
import { meets } from './tile-order';

/**
 * The picture with its noise taken out by the model, mixed with the picture
 * as it was by `strength`. The model's part is kept (`cleaning.ts`), so
 * another strength is only mixed again. For the screen it is drawn as far
 * as it is: tiles that are there clean, the rest as the photo was, and
 * again as more come. A smaller copy is cleaned as itself, never the full
 * size's answer made smaller: that would wait for all of it.
 */
export const renderDenoise: LayerRenderer<typeof denoise.props> = async (
  input,
  props,
  context,
) => {
  const amount = props.strength / 100;
  if (amount <= 0) return input;
  const { desk, part, check, asker } = context;
  const from = part?.from ?? input;
  const picture = await cleanedOf(from, desk?.photo, asker);
  check();
  let whole = isWhole(picture) ? await wholeOf(picture) : null;
  if (whole) tellCleaned(from, picture, asker);
  const pieces: { bytes: Uint8ClampedArray; tile: Tile }[] = [];
  const { width, height } = input;
  const box = part
    ? { x: part.x, y: part.y, width, height }
    : { x: 0, y: 0, width, height };
  if (!whole) {
    const asked = askedBy(from, context);
    if (desk?.unfinished) {
      ask(picture, asked);
      desk.unfinished();
      if (desk.heavyAbove()) return input;
      for (const [index, tile] of tilesFor(picture).entries()) {
        if (!picture.pieces.has(index) || !meets(tile, box)) continue;
        const bytes = await pieceOf(picture, index);
        if (bytes) pieces.push({ bytes, tile });
      }
      if (!pieces.length) return input;
    } else {
      // A photo small enough has no smaller copy drawn before this: what
      // there is so far shows meanwhile all the same.
      if (desk && !isOnScreen(desk)) desk.again();
      await allOf(picture, asked);
      whole = await wholeOf(picture);
      if (!whole) throw new Error('The noise reduction was lost. Try again.');
      tellCleaned(from, picture, asker);
    }
  }
  /** Mixes what lies at `at` of the picture into its own pixels. */
  const mix = (data: Uint8ClampedArray, at: PixelBox) => {
    if (whole)
      mixIn(data, at, whole, { x: 0, y: 0, ...sizeOf(picture) }, amount);
    else mixIn(data, at, soFar(data, at, pieces), at, amount);
  };
  if (width * height <= AT_ONCE) {
    return withPixels(input, (data) => mix(data, box));
  }
  return inBands(
    input,
    0,
    (data, width, height, { y }) =>
      mix(data, { x: box.x, y: box.y + y, width, height }),
    check,
  );
};

const sizeOf = ({ width, height }: ModelPicture): Size => ({ width, height });

/** What the cleaning is told of a drawing that asks for it. */
function askedBy(
  input: ImageBitmap,
  { desk, part, scale, check, progress }: RenderContext,
): Parameters<typeof ask>[1] {
  const own = {};
  const { width, height } = input;
  const other =
    scale < 1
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
    seen: () => (scale < 1 ? null : (desk?.seen({ width, height }) ?? null)),
    other,
    progress,
    came: (box, all) => {
      if (!desk?.unfinished) return;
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
