import type { ColorSamples, PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { withLayout } from './guides';

/*
 * Color samples: places pinned on the photo whose color is read while its
 * values change (Photoshop's Color Sampler). Kept with the photo in the
 * canvas's pixels, and gone with the picture where it is cropped or turned;
 * never drawn in it. Pure.
 */

type Place = { x: number; y: number };

/** How large a square a sample is the mean of, in pixels: Photoshop's. */
export const SAMPLE_SIZES = [1, 3, 5, 11, 31, 51, 101] as const;

/** A size it can be: odd, so the place pressed is in its middle. */
export const sampleSizeOf = (size: number) =>
  Math.min(101, Math.max(1, Math.round(size) | 1));

const NONE: ColorSamples = { points: [], size: 1 };

export const samplesOf = (photo: Pick<PhotoDocument, 'layout'>): ColorSamples =>
  photo.layout?.samples ?? NONE;

const tidy = (n: number) => Math.round(n * 100) / 100;

function withSamples<R>(
  photo: PhotoDocument,
  label: string,
  samples: ColorSamples,
  result: R,
  key?: string,
): Edit<R> | null {
  const { samples: _old, ...rest } = photo.layout ?? {};
  // The size they are read at is kept for the next one.
  const some = samples.points.length || samples.size !== NONE.size;
  return withLayout(
    photo,
    label,
    some ? { ...rest, samples } : rest,
    result,
    key,
  );
}

/** Samples pinned at places, in the canvas's pixels; their ids. */
export function addSamples(
  photo: PhotoDocument,
  places: readonly Place[],
): Edit<string[]> | null {
  if (!places.length) return null;
  const samples = samplesOf(photo);
  const made = places.map(({ x, y }) => ({
    id: crypto.randomUUID(),
    x: tidy(x),
    y: tidy(y),
  }));
  return withSamples(
    photo,
    'Add color sample',
    { ...samples, points: [...samples.points, ...made] },
    made.map(({ id }) => id),
  );
}

/** A sample put elsewhere: one drag is one undo. */
export function moveSample(
  photo: PhotoDocument,
  id: string,
  { x, y }: Place,
): Edit<true> | null {
  const samples = samplesOf(photo);
  if (!samples.points.some((each) => each.id === id)) return null;
  return withSamples(
    photo,
    'Move color sample',
    {
      ...samples,
      points: samples.points.map((each) =>
        each.id === id ? { id, x: tidy(x), y: tidy(y) } : each,
      ),
    },
    true,
    `sample:${id}`,
  );
}

/** Samples taken away; all of them unless it says which. */
export function removeSamples(
  photo: PhotoDocument,
  ids?: readonly string[],
): Edit<true> | null {
  const samples = samplesOf(photo);
  const points = ids
    ? samples.points.filter(({ id }) => !ids.includes(id))
    : [];
  if (points.length === samples.points.length) return null;
  return withSamples(
    photo,
    samples.points.length - points.length > 1
      ? 'Remove color samples'
      : 'Remove color sample',
    { ...samples, points },
    true,
  );
}

/** How large a square each sample is the mean of. */
export const setSampleSize = (
  photo: PhotoDocument,
  size: number,
): Edit<true> | null =>
  withSamples(
    photo,
    'Color sample size',
    { ...samplesOf(photo), size: sampleSizeOf(size) },
    true,
  );
