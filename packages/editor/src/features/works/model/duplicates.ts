import { duplicateGroups, type KeptPhoto, mayBeOne } from '@photo/doc';
import {
  alikeHashes,
  isSamePicture,
  renderEngine,
  SAME_SIDE,
  type SmallLook,
} from '@photo/engine';

import { loadWorks, readWorkThumb, type Work } from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { isRaw } from '../../../shared/lib/image';
import { inSlices } from '../../../shared/lib/in-slices';
import { pictureOf } from './picture';

/*
 * Photos kept twice in the library, found by their pictures: each is read
 * once, small, on this device; those whose hashes are nearly one are read
 * again and laid on each other. Nothing is kept of it, and nothing marked.
 */

/** A photo's picture as taken, small: its thumbnail while it has no edits. */
async function lookOf(work: Work): Promise<SmallLook | null> {
  const thumb = work.edited ? null : await readWorkThumb(work.id);
  const picture = thumb
    ? await createImageBitmap(thumb)
    : await pictureOf(work, SAME_SIDE * 2);
  return (
    picture &&
    renderEngine.smallLook(picture, Math.max(work.size.width, work.size.height))
  );
}

const keptOf = ({
  id,
  source,
  info,
  file,
  edited,
  size,
  createdAt,
}: Work): KeptPhoto => ({
  id,
  ref: source.kind === 'file' ? source.ref : null,
  taken: file?.taken,
  raw: source.kind === 'file' && isRaw(source),
  edited,
  marked: !!(
    info.rating ||
    info.flag === 'pick' ||
    info.label ||
    info.keywords.length
  ),
  pixels: size.width * size.height,
  bytes: source.kind === 'file' ? source.size : null,
  createdAt,
});

/**
 * Finds the photos kept twice or more among these (`ids`, all with none):
 * the groups, each the one worth keeping first, and those that couldn't be
 * read. `onRead` hears how many are done; `signal` ends it with none.
 */
export async function findDuplicates({
  ids,
  onRead,
  signal,
}: {
  ids?: readonly string[];
  onRead?: (done: number, total: number) => void;
  signal?: AbortSignal;
} = {}): Promise<{ groups: string[][]; read: number; failed: string[] }> {
  const wanted = ids && new Set(ids);
  // A canvas is its own work, never a picture kept twice.
  const works = (await loadWorks()).filter(
    ({ id, source }) => source.kind !== 'canvas' && (!wanted || wanted.has(id)),
  );
  const hashes = new Map<Work, SmallLook['hash'] | null>();
  const atOnce = renderEngine.glancesAtOnce() + 1;
  await eachOf(works, atOnce, async (work) => {
    if (signal?.aborted) return;
    const look = await lookOf(work).catch(() => null);
    hashes.set(work, look?.hash ?? null);
    onRead?.(hashes.size, works.length);
  });
  if (signal?.aborted) return { groups: [], read: 0, failed: [] };
  const read = works.filter((work) => hashes.get(work));
  const photos = read.map(keptOf);
  const alike = (
    await inSlices(alikeHashes(read.map((work) => hashes.get(work) ?? [0, 0])))
  ).filter(([a, b]) => mayBeOne(photos[a], photos[b]));
  // The first of each pair, one after another: its others are compared with it while it is here.
  const others = new Map<number, number[]>();
  for (const [a, b] of alike) {
    const there = others.get(a);
    if (there) there.push(b);
    else others.set(a, [b]);
  }
  const same: [number, number][] = [];
  await eachOf([...others], atOnce, async ([a, those]) => {
    if (signal?.aborted) return;
    const look = await lookOf(read[a]).catch(() => null);
    if (!look) return;
    for (const b of those) {
      if (signal?.aborted) return;
      const other = await lookOf(read[b]).catch(() => null);
      if (other && isSamePicture(look, other)) same.push([a, b]);
    }
  });
  if (signal?.aborted) return { groups: [], read: 0, failed: [] };
  return {
    groups: duplicateGroups(photos, same),
    read: read.length,
    failed: works.flatMap((work) => (hashes.get(work) ? [] : [work.id])),
  };
}
