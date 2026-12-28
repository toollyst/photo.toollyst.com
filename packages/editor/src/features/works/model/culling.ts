import {
  type CullRules,
  type CullVerdict,
  cullPhotos as cullVerdicts,
} from '@photo/doc';
import { CULL_SIDE, type CullReading, renderEngine } from '@photo/engine';

import { eachOf } from '../../../shared/lib/each-of';
import { findFaces } from '../../../shared/models';
import { flagPhotos, libraryPhotos } from './library';
import { pictureOf } from './picture';

/*
 * Lightroom's assisted culling over the library's photos: each read on this
 * device (its faces' eyes by the face model, its focus from its edges;
 * never sent anywhere, never kept), and those with closed eyes or out of
 * focus set aside, flagged as rejects when asked.
 */

/**
 * A picture (handed over) read for culling: its faces (with `faces`, the
 * face model: downloaded once) and its focus. Off the window.
 */
export async function cullPicture(
  picture: ImageBitmap,
  faces = true,
): Promise<CullReading> {
  // The face model takes its picture along: one more of the same for the focus.
  const own = faces ? await createImageBitmap(picture) : picture;
  const found = faces ? await findFaces(picture) : [];
  return renderEngine.cullReading(own, found);
}

/**
 * Reads photos (`ids`, all with none) for culling, a few at once. The
 * readings by photo, and the photos that couldn't be read. `onRead` hears
 * how many are done; `signal` ends it with what was read by then.
 */
export async function readForCulling({
  ids,
  faces = true,
  onRead,
  signal,
}: {
  ids?: readonly string[];
  faces?: boolean;
  onRead?: (done: number, total: number) => void;
  signal?: AbortSignal;
} = {}): Promise<{
  readings: Record<string, CullReading>;
  failed: string[];
}> {
  const wanted = ids && new Set(ids);
  const items = (await libraryPhotos()).filter(
    ({ id }) => !wanted || wanted.has(id),
  );
  const read = new Map<string, CullReading | null>();
  // One is with the face model while the next ones are read.
  await eachOf(items, renderEngine.glancesAtOnce() + 1, async (item) => {
    if (signal?.aborted) return;
    const picture = await pictureOf(item, CULL_SIDE).catch(() => null);
    read.set(item.id, picture && (await cullPicture(picture, faces)));
    onRead?.(read.size, items.length);
  });
  const readings: Record<string, CullReading> = {};
  const failed: string[] = [];
  for (const { id } of items) {
    const reading = read.get(id);
    if (reading) readings[id] = reading;
    else if (reading === null) failed.push(id);
  }
  return { readings, failed };
}

/**
 * Culls photos (`ids`, all with none): which to keep and which to set
 * aside (closed eyes, out of focus, as `rules` asks), and with `flag`,
 * those flagged as rejects. Photos that couldn't be read are in `failed`.
 */
export async function cullLibraryPhotos({
  ids,
  rules = {},
  flag = false,
}: {
  ids?: readonly string[];
  rules?: CullRules;
  flag?: boolean;
} = {}): Promise<{
  keep: string[];
  reject: CullVerdict[];
  failed: string[];
}> {
  const { readings, failed } = await readForCulling({
    ids,
    faces: rules.eyes !== false,
  });
  const { keep, reject } = cullVerdicts(readings, rules);
  if (flag && reject.length) {
    await flagPhotos(
      reject.map((verdict) => verdict.id),
      'reject',
    );
  }
  return { keep, reject, failed };
}
