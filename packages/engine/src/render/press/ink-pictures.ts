import { inkAmounts, type SpotInks } from '../../color/spots';
import { letGoOf, reading } from '../cache';
import { createCanvas } from '../canvas';
import { compose, pixelsAt } from '../pipeline';
import type { StepJob } from '../protocol';
import type { DrawnBox } from '../screen/drawn';
import type { PhotoState, Work } from '../state';
import { inkJobs, inksIn } from './ink-jobs';

/*
 * Worker only. The inks of their own in what steps draw, whatever draws
 * it, fades it or lies over it: each told from two pictures of the steps,
 * one with the ink white, one with it the gray of its tint
 * (`color/spots.ts`).
 */

/** How much of an ink (0–255) is in a box of a picture. */
export type InkPicture = { ink: number; amounts: Uint8Array; box: DrawnBox };

/** Draws steps, and hands the picture to `use`; it is let go of after. */
export type DrawSteps = <T>(
  jobs: StepJob[],
  use: (bitmap: ImageBitmap) => T | Promise<T>,
) => Promise<T>;

const pixelsOf = (bitmap: ImageBitmap) => {
  const { width, height } = bitmap;
  const [, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, width, height);
};

/** Amounts cut to where there are any; null when there are none. */
export function cutAmounts(
  amounts: Uint8Array,
  width: number,
  height: number,
): Omit<InkPicture, 'ink'> | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let p = 0; p < amounts.length; p++) {
    if (!amounts[p]) continue;
    const x = p % width;
    if (x < left) left = x;
    if (x > right) right = x;
    bottom = Math.floor(p / width);
    if (bottom < top) top = bottom;
  }
  if (right < 0) return null;
  const box = {
    x: left,
    y: top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
  const cut = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (top + y) * width + left;
    cut.set(amounts.subarray(from, from + box.width), y * box.width);
  }
  return { amounts: cut, box };
}

/** Each ink in what `jobs` draw, in the inks' order. */
export async function inkPictures(
  jobs: StepJob[],
  spots: SpotInks,
  draw: DrawSteps,
): Promise<InkPicture[]> {
  const pictures: InkPicture[] = [];
  for (const ink of inksIn(jobs, spots)) {
    const white = await draw(inkJobs(jobs, spots, ink), pixelsOf);
    const gray = await draw(inkJobs(jobs, spots, ink, true), pixelsOf);
    const cut = cutAmounts(
      inkAmounts(white.data, gray.data),
      white.width,
      white.height,
    );
    if (cut) pictures.push({ ink, ...cut });
  }
  return pictures;
}

/**
 * The photo's steps up to `end` from the first an ink is in, and how to
 * draw them on what is under them; null when no ink is in them.
 */
export async function inkedSteps(
  photo: PhotoState,
  end: number,
  spots: SpotInks,
  work: Work,
): Promise<{ jobs: StepJob[]; draw: DrawSteps } | null> {
  let first = photo.jobs.findIndex((job) => inksIn([job], spots).length > 0);
  if (first < 0 || first > end) return null;
  const { board } = photo.jobs[first];
  while (board && first > 0 && photo.jobs[first - 1].board === board) first--;
  return {
    jobs: photo.jobs.slice(first, end + 1),
    draw: async (jobs, use) => {
      const under = await pixelsAt(photo, first - 1, work);
      return reading([under.bitmap], async () => {
        const { bitmap } = await compose(under, jobs, work);
        try {
          return await use(bitmap);
        } finally {
          if (bitmap !== under.bitmap) letGoOf(bitmap);
        }
      });
    },
  };
}
