import { hashString, type Size } from '@photo/engine';
import type {
  DocumentLibrary,
  FontFile,
  FromLibrary,
  NamedStyle,
  PhotoDocument,
  Swatch,
} from '../document';
import { chained, type Edit } from '../edit';
import { libraryOf } from '../history/version';
import { type Element, followElement } from '../layers/elements';
import { defineGraphicStyle } from '../layers/graphic-style';
import { libraryAssets } from '../retouch/bake';
import { defineTextStyle } from '../text/text-style';
import { changeSwatch } from '../vector/swatches';

/*
 * A library shared between photos (Illustrator's and Photoshop's
 * Libraries): layers whole (`elements.ts`), swatches, named styles, brushes
 * and custom shapes kept apart from any one document,
 * to save from one photo and use in another. It has the shape of a
 * document's library, so the same reading keeps it sound. Saving one by a
 * name it has again updates it; using one in a photo copies it there under
 * a new id, with the files its styles name (a pattern's picture, a font
 * file), so the photo stays whole without the shared library. The copy
 * remembers what it came from (`FromLibrary`), so when the library's is
 * made anew the photo can say so, and follow it when asked: never by
 * itself.
 */

/** What of a library a photo's own holds too, by kind. */
const PHOTO_KINDS = [
  'swatches',
  'characterStyles',
  'paragraphStyles',
  'graphicStyles',
  'brushes',
  'shapes',
] as const;

/** What a library holds, by kind: layers whole are its own. */
export const LIBRARY_KINDS = ['elements', ...PHOTO_KINDS] as const;

export type LibraryKind = (typeof LIBRARY_KINDS)[number];

/** A layer kept whole: its file (`elementFile`), how it looks, the files it draws, and its size (px). */
export type KeptElement = {
  file: string;
  picture?: string;
  assets?: string[];
  size: Size;
};

/** What the shared library holds. */
export type SharedItems = DocumentLibrary & {
  elements?: NamedStyle<KeptElement>[];
};

/** The kinds whose copies in a photo things follow: the others are copied once and for all. */
const FOLLOWING: ReadonlySet<LibraryKind> = new Set([
  'swatches',
  'characterStyles',
  'paragraphStyles',
  'graphicStyles',
]);

type Item = Swatch | NamedStyle<Record<string, unknown>>;

const itemsOf = (library: SharedItems, kind: LibraryKind): Item[] =>
  (library[kind] as Item[] | undefined) ?? [];

/** What an item is, past its id: its name and its color or settings. */
const contentOf = (item: Item) =>
  JSON.stringify(
    'color' in item
      ? [item.name, item.color, item.global]
      : [item.name, (item as NamedStyle<unknown>).style],
  );

/** What an item is now, in short: another once anything of it is. */
export function libraryMark(item: unknown): string {
  const text = contentOf(item as Item);
  return `${hashString(text)}${hashString(`${text}.`)}`;
}

/** An item apart from where it came from. */
const alone = ({ from: _, ...item }: Item) => item as Item;

const built = (lists: Partial<Record<LibraryKind, Item[]>>): SharedItems =>
  Object.fromEntries(
    LIBRARY_KINDS.flatMap((kind) =>
      lists[kind]?.length ? [[kind, lists[kind]]] : [],
    ),
  ) as SharedItems;

/** The files an item names. */
const assetsOf = (kind: LibraryKind, item: Item): string[] => {
  if ('color' in item) return [];
  if (kind !== 'elements') return libraryAssets({ [kind]: [item] });
  const { file, picture, assets = [] } = item.style as unknown as KeptElement;
  return [file, ...(picture ? [picture] : []), ...assets];
};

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
  /** What it is now (`libraryMark`). */
  mark?: string;
  /** How a layer looks: a picture among its assets. */
  picture?: string;
};

/** Each item of a library in short, kind by kind. */
export const libraryEntries = (library: SharedItems): LibraryEntry[] =>
  LIBRARY_KINDS.flatMap((kind) =>
    itemsOf(library, kind).map((item): LibraryEntry => {
      const assets = assetsOf(kind, item);
      const { picture } =
        'color' in item ? {} : (item.style as { picture?: string });
      return {
        id: item.id,
        kind,
        name: item.name,
        ...('color' in item ? { color: item.color } : {}),
        ...(assets.length ? { assets } : {}),
        mark: libraryMark(item),
        ...(kind === 'elements' && picture ? { picture } : {}),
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

const isText = (value: unknown): value is string =>
  typeof value === 'string' && !!value;

function elementsOf(kept: unknown): NamedStyle<KeptElement>[] {
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((each): NamedStyle<KeptElement>[] => {
    const { id, name, style } = (each ?? {}) as NamedStyle<KeptElement>;
    const { file, picture, assets, size } = style ?? {};
    if (!isText(id) || !isText(file)) return [];
    if (!(size?.width > 0 && size?.height > 0)) return [];
    return [
      {
        id,
        name: isText(name) ? name : 'Layer',
        style: {
          file,
          ...(isText(picture) ? { picture } : {}),
          ...(Array.isArray(assets) ? { assets: assets.filter(isText) } : {}),
          size: { width: size.width, height: size.height },
        },
      },
    ];
  });
}

/** A shared library as kept: what reads, as a document's library would. */
export function readLibrary(kept: unknown): SharedItems {
  const elements = elementsOf((kept as SharedItems | null)?.elements);
  return { ...libraryOf(kept), ...(elements.length ? { elements } : {}) };
}

/**
 * Part of a library: the items with these ids (every one when `ids` is
 * null), of these kinds (every kind when `kinds` is null).
 */
export function libraryPart(
  library: SharedItems,
  ids: readonly string[] | null = null,
  kinds: readonly LibraryKind[] | null = null,
): SharedItems {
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
 * new ids. With `over`, an item goes in the place of the one there by that
 * id, whatever either is called. Null when nothing changes.
 */
export function saveToLibrary(
  library: SharedItems,
  items: SharedItems,
  over: string | null = null,
): { library: SharedItems; ids: string[] } | null {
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
        const at = over
          ? kept.findIndex(({ id }) => id === over)
          : (named.get(item.name) ?? -1);
        if (at >= 0) {
          const same = contentOf(kept[at]) === contentOf(item);
          if (!same) {
            kept[at] = { ...alone(item), id: kept[at].id } as Item;
            changed = true;
          }
          ids.push(kept[at].id);
          continue;
        }
        const id = crypto.randomUUID();
        named.set(item.name, kept.length);
        kept.push({ ...alone(item), id } as Item);
        ids.push(id);
        changed = true;
      }
      return [kind, kept];
    }),
  );
  return changed ? { library: built(lists), ids } : null;
}

/**
 * A library's file read into another library: an item both have (by its
 * id) becomes the file's, the others come after under the ids they have,
 * so a photo that took one there finds it here too; one by a name that is
 * taken gets a number. Null when nothing changes.
 */
export function mergeLibrary(
  library: SharedItems,
  items: SharedItems,
): { library: SharedItems; ids: string[] } | null {
  const ids: string[] = [];
  const lists = Object.fromEntries(
    LIBRARY_KINDS.map((kind) => {
      const kept = [...itemsOf(library, kind)];
      for (const item of itemsOf(items, kind)) {
        const at = kept.findIndex(({ id }) => id === item.id);
        if (at >= 0) {
          if (contentOf(kept[at]) === contentOf(item)) continue;
          kept[at] = alone(item);
        } else {
          if (kept.some((each) => contentOf(each) === contentOf(item)))
            continue;
          const name = freeName(
            item.name,
            kept.map((each) => each.name),
          );
          kept.push({ ...alone(item), name } as Item);
        }
        ids.push(item.id);
      }
      return [kind, kept];
    }),
  );
  return ids.length ? { library: built(lists), ids } : null;
}

/** `name`, or with the first number none of `taken` has. */
export function freeName(name: string, taken: readonly string[]): string {
  const all = new Set(taken);
  let free = name;
  for (let n = 2; all.has(free); n++) free = `${name} ${n}`;
  return free;
}

/** What a photo has of a library's item as it is now: a copy it follows, or one just like it. */
export const ownCopyOf = (
  photo: PhotoDocument,
  kind: LibraryKind,
  item: { id: string },
): string | null => {
  const content = contentOf(item as Item);
  const all = itemsOf(photo.library ?? {}, kind).filter(
    (each) => contentOf(each) === content,
  );
  return (all.find(({ from }) => from?.id === item.id) ?? all[0])?.id ?? null;
};

/** A shared library without the items with these ids; null when it has none of them. */
export function removeFromLibrary(
  library: SharedItems,
  ids: readonly string[],
): SharedItems | null {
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
  items: SharedItems,
  files: LibraryFiles = {},
): Edit<string[]> | null {
  const own = photo.library ?? {};
  const ids: string[] = [];
  const added: Partial<Record<LibraryKind, Item[]>> = {};
  const lists = Object.fromEntries(
    PHOTO_KINDS.map((kind) => {
      const kept = [...itemsOf(own, kind)];
      for (const item of itemsOf(items, kind)) {
        const content = contentOf(item);
        if (kept.some((each) => contentOf(each) === content)) continue;
        const id = crypto.randomUUID();
        const from: FromLibrary = { id: item.id, was: libraryMark(item) };
        const copy = {
          ...structuredClone(item),
          id,
          ...(FOLLOWING.has(kind) ? { from } : {}),
        } as Item;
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

/** Something of a photo whose library's was made anew since. */
export type LibraryUpdate = {
  /** The library's item, and what it is now. */
  id: string;
  mark: string;
  kind: LibraryKind;
  name: string;
  /** The photo's: a swatch's or a style's id, or a layer's. */
  own: string;
  /** Changed on this photo since: following undoes that. Of a layer, told by its file (`elementEdited`). */
  edited?: boolean;
};

const following = (photo: PhotoDocument) => [
  ...[...FOLLOWING].flatMap((kind) =>
    itemsOf(photo.library ?? {}, kind).map((item) => ({
      kind,
      own: item.id,
      from: item.from,
      edited: !!item.from && libraryMark(item) !== item.from.was,
    })),
  ),
  ...Object.values(photo.groups).map((group) => ({
    kind: 'elements' as const,
    own: group.id,
    from: group.from,
    edited: undefined,
  })),
];

/** What of a photo came from the library and is made anew there, what was left as it is aside. */
export function libraryUpdates(
  photo: PhotoDocument,
  entries: readonly LibraryEntry[],
): LibraryUpdate[] {
  const now = new Map(entries.map((entry) => [entry.id, entry]));
  return following(photo).flatMap(({ kind, own, from, edited }) => {
    const entry = from && now.get(from.id);
    if (!entry || entry.kind !== kind) return [];
    // A layer is told by its file, which is what it is.
    const mark = kind === 'elements' ? entry.assets?.[0] : entry.mark;
    if (!mark || mark === from.was || mark === from.left) return [];
    return [
      {
        id: entry.id,
        mark,
        kind,
        name: entry.name,
        own,
        ...(edited ? { edited } : {}),
      },
    ];
  });
}

/** What a photo's own says of where it came from, changed: no edit of the picture. */
function withFrom(
  photo: PhotoDocument,
  own: string,
  change: (from: FromLibrary | undefined) => FromLibrary | undefined,
): PhotoDocument {
  const changed = <T extends { id: string; from?: FromLibrary }>(each: T): T =>
    each.id === own ? { ...each, from: change(each.from) } : each;
  if (photo.groups[own]) {
    return {
      ...photo,
      groups: { ...photo.groups, [own]: changed(photo.groups[own]) },
    };
  }
  const { library = {} } = photo;
  return {
    ...photo,
    library: {
      ...library,
      ...Object.fromEntries(
        [...FOLLOWING].flatMap((kind) => {
          const items = itemsOf(library, kind);
          return items.some(({ id }) => id === own)
            ? [[kind, items.map(changed)]]
            : [];
        }),
      ),
    },
  };
}

/** What was made anew left as it is on this photo: not asked again until it is made anew once more. */
export const leaveLibrary = (
  photo: PhotoDocument,
  updates: readonly Pick<LibraryUpdate, 'own' | 'mark'>[],
): PhotoDocument =>
  updates.reduce(
    (now, { own, mark }) =>
      withFrom(now, own, (from) => from && { ...from, left: mark }),
    photo,
  );

/** A photo's own kept in the library, or its library's changed by it: it comes from there now, as it is. */
export const linkedToLibrary = (
  photo: PhotoDocument,
  own: string,
  from: Pick<FromLibrary, 'id' | 'was'> & Partial<FromLibrary>,
): PhotoDocument => withFrom(photo, own, () => from);

/** What following needs of the library: its items whole, and a layer's as it was and is. */
export type LibraryNow = {
  items: SharedItems;
  files?: LibraryFiles;
  /** Layers by their files, those the photo has among them. */
  elements?: Readonly<Record<string, Element>>;
};

/**
 * What a photo has of the library made as it is there now (`updates`), as
 * one undo: a swatch's and a style's new look goes to what follows it, a
 * layer keeps its place, size, turn and opacity. Their ids that changed;
 * null when none did.
 */
export function followLibrary(
  photo: PhotoDocument,
  updates: readonly LibraryUpdate[],
  { items, files = {}, elements = {} }: LibraryNow,
  frame: Size,
): Edit<string[]> | null {
  const done: string[] = [];
  const assets: Record<string, Blob> = {};
  const makers = updates.map(
    (update) =>
      (now: PhotoDocument): Edit<unknown> | null => {
        const { kind, own, id, mark } = update;
        const item = itemsOf(items, kind).find((each) => each.id === id);
        if (!item) return null;
        const edit = followOne(now, update, item, elements, frame);
        if (!edit) return null;
        done.push(own);
        for (const asset of assetsOf(kind, item)) {
          const file = files.assets?.[asset];
          if (
            file &&
            asset !== (item as { style?: KeptElement }).style?.picture
          )
            assets[asset] = file;
        }
        if (kind === 'elements') return edit;
        // As it is there now.
        const after = linkedToLibrary(
          { ...now, library: edit.library ?? now.library },
          own,
          { id, was: mark },
        );
        return { ...edit, library: after.library };
      },
  );
  const made = chained(photo, makers);
  if (!made) return null;
  const { library = photo.library } = made;
  const held = new Set((library?.fonts ?? []).map((font) => font.id));
  const fonts = (files.fonts ?? []).filter(
    (font) => assets[font.id] && !held.has(font.id),
  );
  return {
    ...made,
    label: 'Update from library',
    ...(fonts.length
      ? {
          library: {
            ...library,
            fonts: [...(library?.fonts ?? []), ...structuredClone(fonts)],
          },
        }
      : {}),
    ...(Object.keys(assets).length ? { assets } : {}),
    result: done,
  };
}

function followOne(
  photo: PhotoDocument,
  { kind, own }: LibraryUpdate,
  item: Item,
  elements: Readonly<Record<string, Element>>,
  frame: Size,
): Edit<unknown> | null {
  if ('color' in item) {
    const { name, color, global } = item;
    return changeSwatch(photo, own, { name, color, global });
  }
  const { name, style } = item;
  switch (kind) {
    case 'elements': {
      const { file } = style as unknown as KeptElement;
      const next = elements[file];
      const old = elements[photo.groups[own]?.from?.was ?? ''];
      return next
        ? followElement(photo, own, old ?? null, next, file, frame)
        : null;
    }
    case 'graphicStyles':
      return defineGraphicStyle(photo, { id: own, name, style });
    case 'characterStyles':
    case 'paragraphStyles':
      return defineTextStyle(
        photo,
        kind === 'characterStyles' ? 'character' : 'paragraph',
        { id: own, name, style },
        { frame },
      );
    default:
      return null;
  }
}
