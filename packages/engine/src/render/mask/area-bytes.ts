import { type Area, isAreaKept } from '../../core/area/area';
import type { Size } from '../../core/types';
import { paintedBuffers } from '../../selection/edging/handed';
import { seenWhole, wholeView } from '../../selection/edging/views';
import { areaEdgeOf, areaMaskBytes } from '../bake';
import { letGoOf } from '../cache';
import { createCanvas } from '../canvas';
import { answeringOf, askerFor } from '../models/answering';
import type { AreaJob, KnownEdge, MaskBytes, PaintedEdge } from '../protocol';
import type { PhotoState, Work } from '../state';
import { type AreaSources, areaAlpha } from './area';

/*
 * Worker only. An area selection over its photo as bytes, no file of it
 * made (the `area-mask` request): what the line round it is drawn from
 * when it looks at the photo's pixels. One that doesn't is drawn by a
 * selection worker, which waits for no photo. And what its edge is refined
 * on (`area-edge`), for that worker to follow a hand by.
 */

/** The last asked for, by photo and by what it is of: the one before is left where it is. */
const wanted = new Map<string, number>();

/** What `of` asks of a photo is asked for by `id` now: whether it still is. */
function asked(photoId: string, of: string | undefined, id: number) {
  if (of === undefined) return () => true;
  const key = `${of} ${photoId}`;
  wanted.set(key, id);
  return () => wanted.get(key) === id;
}

/** What was asked for is not wanted any more: something else is selected, or nothing. */
export const leaveArea = (photoId: string, of: string) =>
  wanted.delete(`${of} ${photoId}`);

/** What a photo keeps of models' answers is found, for what is under what is asked for too. */
const working = (photo: PhotoState, answers = answeringOf(photo)): Work => ({
  live: () => !photo.dropped,
  status: () => {},
  answers,
});

/** A small picture of a mask, drawn that small where it looks at nothing of the picture: a list has one for each layer. */
async function smallBytes(
  photo: PhotoState,
  area: AreaJob,
  { step, ...small }: Size & { step: string },
): Promise<MaskBytes> {
  if (isAreaKept(area as Area)) {
    const [canvas] = createCanvas(small.width, small.height);
    const clear = canvas.transferToImageBitmap();
    try {
      const { data } = await areaAlpha(area, clear, BLIND);
      return { ...small, data: data as MaskBytes['data'] };
    } finally {
      letGoOf(clear);
    }
  }
  // Nor is a model asked for what is under it.
  const answers = { ...answeringOf(photo), keptOnly: {} };
  const made = await areaMaskBytes(photo, area, working(photo, answers), {
    live: () => !photo.dropped,
    asker: { ...askerFor(photo, step), answers },
  });
  const { data } = seenWhole(made.data, made, wholeView(made, small));
  return { ...small, data };
}

/** What a mask of its own shapes and pixels alone never asks. */
const BLIND: AreaSources = {
  layer: async () => null,
  under: () => Promise.reject(new Error('This mask looks at nothing.')),
  status: () => {},
};

export async function areaBytes(
  photo: PhotoState,
  area: AreaJob,
  {
    photoId,
    of,
    id,
    small,
  }: {
    photoId: string;
    of?: string;
    id: number;
    small?: Size & { step: string };
  },
  finding: (found: number, of: number) => void,
): Promise<MaskBytes> {
  if (small) return smallBytes(photo, area, small);
  const latest = asked(photoId, of, id);
  const made = await areaMaskBytes(photo, area, working(photo), {
    live: () => !photo.dropped && latest(),
    finding,
  });
  const { width, height } = made;
  return { width, height, data: made.data as MaskBytes['data'] };
}

export const areaEdgeBytes = (
  photo: PhotoState,
  area: AreaJob,
  known?: KnownEdge,
): Promise<PaintedEdge> => areaEdgeOf(photo, area, working(photo), known);

export const edgeBuffers = (value: unknown) =>
  paintedBuffers(value as PaintedEdge);
