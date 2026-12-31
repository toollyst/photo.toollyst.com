import type {
  DocumentLibrary,
  FontFile,
  NamedStyle,
  PhotoDocument,
  Swatch,
} from '../document';
import type { Edit } from '../edit';
import { libraryOf } from '../history/version';
import { libraryAssets } from '../retouch/bake';

/*
 * A library shared between photos (Illustrator's and Photoshop's
 * Libraries): swatches, named styles, brushes and custom shapes kept apart from any one document,
 * to save from one photo and use in another. It has the shape of a
 * document's library, so the same reading keeps it sound. Saving one by a
 * name it has again updates it; using one in a photo copies it there under
 * a new id, with the files its styles name (a pattern's picture, a font
 * file), so the photo stays whole without the shared library.
 */

/** What a library holds, by kind. */
export const LIBRARY_KINDS = [
  'swatches',
  'characterStyles',
  'paragraphStyles',
  'graphicStyles',
  'brushes',
  'shapes',
] as const;

export type LibraryKind = (typeof LIBRARY_KINDS)[number];

type Item = Swatch | NamedStyle<Record<string, unknown>>;

const itemsOf = (library: DocumentLibrary, kind: LibraryKind): Item[] =>
  (library[kind] as Item[] | undefined) ?? [];

/** What an item is, past its id: its name and its color or settings. */
const contentOf = (item: Item) =>
  JSON.stringify(
    'color' in item
      ? [item.name, item.color, item.global]
      : [item.name, (item as NamedStyle<unknown>).style],
  );

const built = (lists: Partial<Record<LibraryKind, Item[]>>): DocumentLibrary =>
  Object.fromEntries(
    LIBRARY_KINDS.flatMap((kind) =>
      lists[kind]?.length ? [[kind, lists[kind]]] : [],
    ),
  ) as DocumentLibrary;

/**
 * An item in short, as a library lists it without reading it whole: its
 * kind, name, a swatch's color, and the assets it names.
 */
export type LibraryEntry = {
  id: string;
  kind: LibraryKind;
  name: string;
  color?: string;
  assets?: string[];
};

/** Each item of a library in short, kind by kind. */
export const libraryEntries = (library: DocumentLibrary): LibraryEntry[] =>
  LIBRARY_KINDS.flatMap((kind) =>
    itemsOf(library, kind).map((item): LibraryEntry => {
      const assets = 'color' in item ? [] : libraryAssets({ [kind]: [item] });
      return {
        id: item.id,
        kind,
        name: item.name,
        ...('color' in item ? { color: item.color } : {}),
        ...(assets.length ? { assets } : {}),
      };
    }),
  );

/**
 * The files a library keeps for its items' styles, to put into a photo
 * with them: assets by id, and what the font files among them are.
 */
export type LibraryFiles = {
  assets?: Record<string, Blob>;
  fonts?: readonly FontFile[];
};

/** A shared library as kept: what reads, as a document's library would. */
export const readLibrary = (kept: unknown): DocumentLibrary => libraryOf(kept);

/**
 * Part of a library: the items with these ids (every one when `ids` is
 * null), of these kinds (every kind when `kinds` is null).
 */
export function libraryPart(
  library: DocumentLibrary,
  ids: readonly string[] | null = null,
  kinds: readonly LibraryKind[] | null = null,
): DocumentLibrary {
  const wanted = ids ? new Set(ids) : null;
  return built(
    Object.fromEntries(
      LIBRARY_KINDS.filter((kind) => !kinds || kinds.includes(kind)).map(
        (kind) => [
          kind,
          itemsOf(library, kind).filter(
            (item) => !wanted || wanted.has(item.id),
          ),
        ],
      ),
    ),
  );
}

/**
 * `items` saved into a shared library: one by a name the library has for
 * that kind takes its place (keeping its id), the rest come after under
 * new ids. Null when nothing changes.
 */
export function saveToLibrary(
  library: DocumentLibrary,
  items: DocumentLibrary,
): { library: DocumentLibrary; ids: string[] } | null {
  const ids: string[] = [];
  let changed = false;
  const lists = Object.fromEntries(
    LIBRARY_KINDS.map((kind) => {
      const kept = [...itemsOf(library, kind)];
      // Found by name once, not by a scan for every item saved.
      const named = new Map<string, number>();
      for (const [at, each] of kept.entries()) {
        if (!named.has(each.name)) named.set(each.name, at);
      }
      for (const item of itemsOf(items, kind)) {
        const at = named.get(item.name) ?? -1;
        if (at >= 0) {
          const same = contentOf(kept[at]) === contentOf(item);
          if (!same) {
            kept[at] = { ...item, id: kept[at].id } as Item;
            changed = true;
          }
          ids.push(kept[at].id);
          continue;
        }
        const id = crypto.randomUUID();
        named.set(item.name, kept.length);
        kept.push({ ...item, id } as Item);
        ids.push(id);
        changed = true;
      }
      return [kind, kept];
    }),
  );
  return changed ? { library: built(lists), ids } : null;
}

/** A shared library without the items with these ids; null when it has none of them. */
export function removeFromLibrary(
  library: DocumentLibrary,
  ids: readonly string[],
): DocumentLibrary | null {
  const gone = new Set(ids);
  if (
    !LIBRARY_KINDS.some((kind) =>
      itemsOf(library, kind).some((item) => gone.has(item.id)),
    )
  ) {
    return null;
  }
  return built(
    Object.fromEntries(
      LIBRARY_KINDS.map((kind) => [
        kind,
        itemsOf(library, kind).filter((item) => !gone.has(item.id)),
      ]),
    ),
  );
}

/**
 * Items of a shared library put into a photo's library, as one undo: each
 * under a new id, after those the photo has; one it has already (the same
 * name and color or settings) is not added twice. The files their styles
 * name (`files`) come with them as the edit's assets, under the ids they
 * have (an asset's id always means the same file), and a font file among
 * them is held by the photo. The result is the new ones' ids; null when it
 * has them all.
 */
export function takeFromLibrary(
  photo: PhotoDocument,
  items: DocumentLibrary,
  files: LibraryFiles = {},
): Edit<string[]> | null {
  const own = photo.library ?? {};
  const ids: string[] = [];
  const added: Partial<Record<LibraryKind, Item[]>> = {};
  const lists = Object.fromEntries(
    LIBRARY_KINDS.map((kind) => {
      const kept = [...itemsOf(own, kind)];
      for (const item of itemsOf(items, kind)) {
        const content = contentOf(item);
        if (kept.some((each) => contentOf(each) === content)) continue;
        const id = crypto.randomUUID();
        const copy = { ...structuredClone(item), id } as Item;
        kept.push(copy);
        added[kind] = [...(added[kind] ?? []), copy];
        ids.push(id);
      }
      return [kind, kept];
    }),
  );
  if (!ids.length) return null;
  const named = libraryAssets(built(added));
  const assets = Object.fromEntries(
    named.flatMap((id) => {
      const blob = files.assets?.[id];
      return blob ? [[id, blob]] : [];
    }),
  );
  const held = new Set((own.fonts ?? []).map((font) => font.id));
  const fonts = (files.fonts ?? []).filter(
    (font) => named.includes(font.id) && !held.has(font.id),
  );
  return {
    label: 'Use from library',
    steps: photo.steps,
    selection: photo.selection,
    // What the photo keeps that a shared library doesn't (its fonts) stays.
    library: {
      ...own,
      ...built(lists),
      ...(fonts.length
        ? { fonts: [...(own.fonts ?? []), ...structuredClone(fonts)] }
        : {}),
    },
    ...(Object.keys(assets).length ? { assets } : {}),
    result: ids,
  };
}
