import { paintedBuffers } from '../selection/edging/handed';
import { areaEdgeOf, areaMaskBytes } from './bake';
import type { AreaJob, KnownEdge, MaskBytes, PaintedEdge } from './protocol';
import type { PhotoState } from './state';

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

const working = (photo: PhotoState) => ({
  live: () => !photo.dropped,
  status: () => {},
});

export async function areaBytes(
  photo: PhotoState,
  area: AreaJob,
  { photoId, of, id }: { photoId: string; of?: string; id: number },
  finding: (found: number, of: number) => void,
): Promise<MaskBytes> {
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
