import type { PhotoRef } from '@photo/platform';

import {
  type AssetLink,
  loadWorks,
  photosMoved,
  readWorkRecordOf,
} from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { photoSources } from '../../../shared/platform';

/*
 * Photos that aren't where they were, looked for in a folder the person
 * picks (Lightroom's Find Missing Folder, for every photo at once): each by
 * its name and its size, so one renamed or edited isn't taken for it.
 */

/** How many are asked about at once. */
const AT_ONCE = 32;
/** How much of two files alike is read to tell whether they are one. */
const LOOK = 64 * 1024;

type Wanted = Pick<AssetLink, 'name' | 'size' | 'modified'>;

/** The files works refer to that are not there, by their references. */
async function missingFiles(): Promise<Map<PhotoRef, Wanted>> {
  const works = await loadWorks();
  const there = new Map<PhotoRef, boolean>();
  await eachOf(
    new Set(works.flatMap((work) => work.refs)),
    AT_ONCE,
    async (ref) => {
      there.set(
        ref,
        await photoSources()
          .has(ref)
          .catch(() => true),
      );
    },
  );
  const wanted = new Map<PhotoRef, Wanted>();
  await eachOf(works, AT_ONCE, async (work) => {
    const gone = work.refs.filter((ref) => there.get(ref) === false);
    if (!gone.length) return;
    const { source } = work;
    if (source.kind === 'file' && source.ref) wanted.set(source.ref, source);
    if (gone.every((ref) => wanted.has(ref))) return;
    const record = await readWorkRecordOf(work.id);
    for (const link of Object.values(record?.linked ?? {})) {
      if (!wanted.has(link.ref)) wanted.set(link.ref, link);
    }
  });
  for (const ref of wanted.keys()) {
    if (there.get(ref) !== false) wanted.delete(ref);
  }
  return wanted;
}

/** How many photos are not where they were. */
export const countMissing = async () => (await missingFiles()).size;

async function isSame(a: File, b: File): Promise<boolean> {
  for (const part of [
    [0, LOOK],
    [Math.max(0, a.size - LOOK), a.size],
  ]) {
    const [one, other] = await Promise.all(
      [a, b].map(
        async (file) =>
          new Uint8Array(await file.slice(part[0], part[1]).arrayBuffer()),
      ),
    );
    if (one.some((byte, i) => byte !== other[i])) return false;
  }
  return true;
}

/** Which of the files with its name and size it is; null when they are not one. */
async function oneOf(files: readonly File[], modified: number | null) {
  const [first, ...rest] = files;
  if (!first) return null;
  const then = files.filter((file) => file.lastModified === modified);
  if (then.length === 1 || !rest.length) return then[0] ?? first;
  for (const file of rest) if (!(await isSame(first, file))) return null;
  return first;
}

/**
 * Finds missing photos among files of a folder, and has their works refer
 * to them there. `beside`: where a library's file says it put each, by its
 * reference, which is the very one however its time changed on the way.
 */
export async function findPhotosIn(
  files: readonly File[],
  beside: Readonly<Record<PhotoRef, string>> = {},
): Promise<{ found: number; left: number; unkept: boolean }> {
  const wanted = await missingFiles();
  const byName = new Map<string, File[]>();
  for (const file of files) {
    const name = file.name.toLowerCase();
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }
  const moved: Record<PhotoRef, PhotoRef> = {};
  const same = new Set<PhotoRef>();
  let unkept = false;
  await eachOf(wanted, AT_ONCE, async ([ref, { name, size, modified }]) => {
    const path = beside[ref];
    const put = byName
      .get(path?.split('/').at(-1)?.toLowerCase() ?? '')
      ?.find(
        (file) =>
          (size === null || file.size === size) &&
          `/${file.webkitRelativePath}`.endsWith(`/${path}`),
      );
    const file =
      put ??
      (await oneOf(
        (byName.get(name.toLowerCase()) ?? []).filter(
          (each) => size === null || each.size === size,
        ),
        modified,
      ));
    if (!file) return;
    const to = await photoSources().remember(file);
    if (!to) unkept = true;
    else if (to !== ref) {
      moved[ref] = to;
      if (put) same.add(ref);
    }
  });
  const count = Object.keys(moved).length;
  if (count) await photosMoved(moved, '', same);
  return { found: count, left: wanted.size - count, unkept };
}
