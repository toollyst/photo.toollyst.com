import type { Rect, Size } from '../../core/types';
import {
  edgeMask,
  edgeStrength,
  sharpenOnCopy,
  sharpenReach,
} from '../../filters/detail';
import { maskFromOriginal } from '../../layers/sharpen/edges';
import type { PixelBox } from '../../retouch/pixels';
import { reading } from '../cache';
import { createCanvas, scaledCopy } from '../canvas';
import { pixelsOf } from '../models/desk';
import { pixelsAt } from '../pipeline';
import type { CountReport, EdgesView } from '../protocol';
import { previewScaleOf, scaledSize } from '../screen/copy-sizes';
import { grown } from '../screen/part-rules';
import type { PhotoState } from '../state';

/*
 * Worker only. The edges a sharpening keeps to (Lightroom's Masking held
 * with ⌥), as a picture: white where it sharpens, black where it leaves the
 * photo alone. At 100 % and over it is what the photo's own pixels give
 * where the view is; else what the smaller copy is masked by
 * (`layers/sharpen/edges.ts`), so it shows what is sharpened.
 */

/** The mask of `picture`, `key`'s own as the screen has it: see `EdgesView`. */
export async function edgesPicture(
  photo: PhotoState,
  key: string,
  picture: ImageBitmap,
  { masking, radius, seen }: EdgesView,
): Promise<Pick<CountReport, 'marks' | 'box' | 'unfinished'>> {
  const full = await fullUnder(photo, key);
  const scale = photo.size ? previewScaleOf(photo.size) : 1;
  if (full && (seen || scale >= 1)) {
    return reading([full], async () => {
      const box = seen
        ? pixelsOf(seen, full)
        : { x: 0, y: 0, width: full.width, height: full.height };
      return {
        marks: await gray(ownMask(full, box, masking, radius), box),
        box: shareOf(box, full),
      };
    });
  }
  // The photo's smaller copy: the mask it is sharpened by.
  let unfinished = false;
  const chain = chainOf(photo, key);
  const small = full ? scaledSize(full, scale) : sizeOf(picture);
  const settings = {
    masking,
    radius,
    reach: sharpenOnCopy({ radius, threshold: 0 }, scale).reach,
  };
  const shared = maskFromOriginal(
    {
      photo,
      under: chain,
      original: () => (full ? Promise.resolve(full) : null),
      unfinished: () => {
        unfinished = true;
      },
      again: () => {},
    },
    small,
    settings,
  );
  if (shared) return { marks: await gray(shared, small) };
  const copy = full ? scaledCopy(full, small.width, small.height) : picture;
  try {
    const own = { x: 0, y: 0, ...small };
    const mask = ownMask(copy, own, masking, settings.reach);
    return { marks: await gray(mask, small), unfinished };
  } finally {
    if (full) copy.close();
  }
}

const sizeOf = ({ width, height }: Size): Size => ({ width, height });

const chainOf = (photo: PhotoState, key: string) => {
  const index = photo.jobs.findIndex(({ id }) => id === key);
  return photo.chains[index] ?? 'source';
};

/** The node's full-size picture, when it is there without drawing anything for it. */
async function fullUnder(
  photo: PhotoState,
  key: string,
): Promise<ImageBitmap | null> {
  const index = photo.jobs.findIndex(({ id }) => id === key);
  const entry = photo.steps.get(key);
  const there =
    index < 0
      ? photo.source || photo.sourceSpill
      : entry?.chain === photo.chains[index] && (entry.bitmap || entry.spill);
  if (!there) return null;
  const work = { live: () => !photo.dropped, status: () => {} };
  return (await pixelsAt(photo, index, work)).bitmap;
}

/** The mask of the pixels of `picture` in `box`, by the picture's own edges. */
function ownMask(
  picture: ImageBitmap,
  box: PixelBox,
  masking: number,
  reach: number,
): Float32Array {
  const around = grown(box, sharpenReach({ reach, masking: 1 }), picture);
  const { width, height } = around;
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, -around.x, -around.y);
  const { data } = context.getImageData(0, 0, width, height);
  const strength = edgeStrength(data, width, height);
  const mask = edgeMask(strength, width, height, masking, reach);
  if (width === box.width && height === box.height) return mask;
  const out = new Float32Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (box.y - around.y + y) * width + box.x - around.x;
    out.set(mask.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

const shareOf = (box: PixelBox, whole: Size): Rect => ({
  x: box.x / whole.width,
  y: box.y / whole.height,
  width: box.width / whole.width,
  height: box.height / whole.height,
});

/** A mask (0–1 a pixel) as a gray picture: black only where it is 0. */
function gray(
  mask: Float32Array,
  { width, height }: Size,
): Promise<ImageBitmap> {
  const image = new ImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  for (let p = 0; p < mask.length; p++) {
    const level = Math.ceil(mask[p] * 255);
    pixels[p] = 0xff000000 | (level << 16) | (level << 8) | level;
  }
  return createImageBitmap(image);
}
