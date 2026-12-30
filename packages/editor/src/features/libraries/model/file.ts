import { type FontFile, readLibrary, type SharedItems } from '@photo/doc';

import { addAsset, assetBlob, forgetAssets } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { createZip, listZip, readZip } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import {
  keepInSharedLibrary,
  removeFromSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
} from './library';

/*
 * The library, or some of it, as one file: what it says (JSON) and the
 * files it draws, in a ZIP. Opened on another device each item keeps its
 * id, so a photo that has it finds it there too.
 */

export const LIBRARY_FILE = '.toollyst-library';

const TOLD = 'library.json';
const VERSION = 1;

type Told = {
  version: number;
  items: SharedItems;
  fonts: FontFile[];
  /** Each file's type, by its asset. */
  types: Record<string, string>;
};

/** These items (all when null) as a file. */
export async function libraryFile(
  ids: readonly string[] | null = null,
): Promise<Blob> {
  const { items, assets = {}, fonts = [] } = await sharedLibraryItems(ids);
  const told: Told = {
    version: VERSION,
    items,
    fonts: [...fonts],
    types: Object.fromEntries(
      Object.entries(assets).map(([id, blob]) => [id, blob.type]),
    ),
  };
  return createZip([
    { name: TOLD, blob: new Blob([JSON.stringify(told)]) },
    ...Object.entries(assets).map(([id, blob]) => ({
      name: `assets/${id}`,
      blob,
    })),
  ]);
}

/** All of the library saved as a file by this name. */
export const saveLibraryFile = async (name: string) =>
  saver().save(await libraryFile(), `${name}${LIBRARY_FILE}`);

/** What a library's file holds brought into this one: how many came or changed. Throws, saying why, when it is none. */
export async function openLibraryFile(file: Blob): Promise<number> {
  const none = () => new Error(translate('It is not a library file.'));
  const listed = await listZip(file).catch(() => {
    throw none();
  });
  if (!listed.some(({ name }) => name === TOLD)) throw none();
  const files = await readZip(file);
  let told: Told;
  try {
    told = JSON.parse((await files.get(TOLD)?.text()) ?? '') as Told;
  } catch {
    throw none();
  }
  if (told.version > VERSION) {
    throw new Error(
      translate(
        'It was saved by a newer version of the app. Update the app to open it.',
      ),
    );
  }
  const brought: string[] = [];
  for (const [id, type] of Object.entries(told.types ?? {})) {
    const blob = files.get(`assets/${id}`);
    if (!blob || assetBlob(id)) continue;
    addAsset(new Blob([blob], { type }), id);
    brought.push(id);
  }
  try {
    const ids = await keepInSharedLibrary(
      readLibrary(told.items),
      told.fonts ?? [],
      { merge: true },
    );
    return ids?.length ?? 0;
  } finally {
    forgetAssets(brought);
  }
}

/** An item taken out of the library; what puts it back as it was. */
export async function takeOutOfLibrary(
  id: string,
): Promise<() => Promise<number>> {
  const whole = await libraryFile([id]);
  await removeFromSharedLibrary([id]);
  return () => openLibraryFile(whole);
}

/** An item called something else. */
export async function renameInLibrary(id: string, name: string) {
  const entry = (await sharedLibrary()).find((each) => each.id === id);
  if (!entry || !name.trim() || entry.name === name.trim()) return;
  const { items, fonts } = await sharedLibraryItems([id]);
  const [item] = items[entry.kind] ?? [];
  if (!item) return;
  await keepInSharedLibrary(
    { [entry.kind]: [{ ...item, name: name.trim() }] },
    fonts,
    { over: id },
  );
}
