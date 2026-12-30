import { stepRefs } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { create } from 'zustand';

import { stripExtension } from '../../../shared/lib/format';
import { photoNamed } from '../lib/photo-named';
import { usePhotoStore } from './store';
import type { Step } from './types';

/*
 * The pictures a sheet names: files put beside it, that no photo is open
 * for. A layer reads one as it does another open photo, by an id of its
 * own; the engine has it only while something is drawn with it, so a
 * hundred rows don't hold a hundred pictures. They are the person's files,
 * not copied: gone with the window, and asked for again.
 */

/** A file put beside a sheet, read as a picture when it is drawn. */
export type SheetFile = { name: string; read: () => Promise<Blob> };

type Held = SheetFile & { id: string };

/** By photo, then by name (`plain`). */
export const useSheetFiles = create<{
  of: Readonly<Record<string, ReadonlyMap<string, Held>>>;
}>(() => ({ of: {} }));

const PREFIX = 'sheet:';

/** Names as they are compared: the file's own, whatever folder is said before it. */
const plain = (name: string) =>
  (name.split(/[/\\]/).at(-1) ?? name).normalize('NFC').trim().toLowerCase();

let last = 0;

/** Puts files beside a photo's sheet; one of a name that is there takes its place. */
export function addSheetFiles(photoId: string, files: readonly SheetFile[]) {
  if (!files.length) return;
  useSheetFiles.setState(({ of }) => {
    const named = new Map(of[photoId]);
    for (const file of files) {
      named.set(plain(file.name), { ...file, id: `${PREFIX}${++last}` });
    }
    return { of: { ...of, [photoId]: named } };
  });
}

/** Its pictures go with the photo. */
usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  const { of } = useSheetFiles.getState();
  if (Object.keys(of).every((id) => photos[id])) return;
  useSheetFiles.setState({
    of: Object.fromEntries(Object.entries(of).filter(([id]) => photos[id])),
  });
});

/**
 * What a sheet's word for a picture is of: a file beside it, with or
 * without its extension, else an open photo (its name or its id). Null
 * when none is called so.
 */
export function sheetPicture(photoId: string, word: string): string | null {
  const files = useSheetFiles.getState().of[photoId];
  const wanted = plain(word);
  if (!wanted) return null;
  const { photos, order } = usePhotoStore.getState();
  const found =
    files?.get(wanted) ??
    [...(files ?? [])].find(([name]) => stripExtension(name) === wanted)?.[1];
  return found?.id ?? photoNamed(photos, order, word);
}

/** Those the engine has now: how many drawings want each. */
const open = new Map<string, { ready: Promise<unknown>; wanted: number }>();
/** How many it keeps that none wants just now: a logo in every row is read once. */
const IDLE = 8;

function letGo() {
  const idle = [...open].filter(([, { wanted }]) => !wanted);
  for (const [id] of idle.slice(0, Math.max(0, idle.length - IDLE))) {
    open.delete(id);
    renderEngine.close(id);
  }
}

/** Has the engine open the files `steps` read, until what is given back is called. Throws when one can't be read. */
export async function openSheetPictures(
  steps: readonly Step[],
): Promise<() => void> {
  const ids = stepRefs([...steps]).filter((id) => id.startsWith(PREFIX));
  const files = Object.values(useSheetFiles.getState().of);
  const held = ids.flatMap((id) => {
    const file = files.flatMap((named) =>
      [...named.values()].filter((each) => each.id === id),
    )[0];
    if (!file) return [];
    const now = open.get(id) ?? {
      ready: file.read().then((blob) => renderEngine.open(id, blob)),
      wanted: 0,
    };
    now.wanted++;
    // The last used is the last let go.
    open.delete(id);
    open.set(id, now);
    return [{ id, file, now }];
  });
  let isDone = false;
  const done = () => {
    if (isDone) return;
    isDone = true;
    for (const { now } of held) now.wanted--;
    letGo();
  };
  for (const { id, file, now } of held) {
    try {
      await now.ready;
    } catch {
      done();
      open.delete(id);
      renderEngine.close(id);
      throw new Error(`${file.name} can’t be read as a picture.`);
    }
  }
  return done;
}
