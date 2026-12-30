import {
  type AbrFile,
  type AbrLeft,
  type BrushGiven,
  type BrushPreset,
  brushAssets,
  brushesOfAbr,
  type LibraryEntry,
  oldAbr,
  tipsOfAbr,
} from '@photo/doc';
import { type Brush, type Tip, tipFile, tipOfAsset } from '@photo/engine';
import { create } from 'zustand';

import {
  addAsset,
  assetBlob,
  forgetAssets,
  photoAssets,
  usePhotoStore,
} from '../../../entities/photo';
import {
  keepInSharedLibrary,
  removeFromSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
} from '../../../features/libraries';
import { loadAgPsd } from '../../../shared/lib/ag-psd';

/*
 * The person's own brushes, on this device and the same for every photo
 * (`features/libraries`): made here, or brought from a Photoshop file. One
 * is read when it is picked, or its picture is to be seen.
 */

type State = {
  /** What there is, each in short, in the order kept; null until it is read. */
  brushes: readonly LibraryEntry[] | null;
};

export const useOwnBrushes = create<State>(() => ({ brushes: null }));

/** Reads what brushes there are, again when they changed. */
export async function readOwnBrushes() {
  const all = await sharedLibrary();
  useOwnBrushes.setState({
    brushes: all.filter(({ kind }) => kind === 'brushes'),
  });
}

/** Files by the asset each is. */
type Files = Readonly<Record<string, Blob>>;

/** A brush, with the files its tips and texture are. */
export type BrushWhole = {
  id: string;
  name: string;
  brush: Brush;
  files: Files;
};

/** One of them whole; null when it is there no more, or can't be read. */
export async function ownBrush(id: string): Promise<BrushWhole | null> {
  const { items, assets = {} } = await sharedLibraryItems([id]);
  const kept = items.brushes?.[0];
  return kept
    ? { id, name: kept.name, brush: kept.style, files: assets }
    : null;
}

/** What a tip is kept by: the same pixels are the same file, however often they are brought. */
async function tipId({ width, height, data }: Tip): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    data as Uint8Array<ArrayBuffer>,
  );
  const text = [...new Uint8Array(hash, 0, 16)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `tip-${width}x${height}-${text}`;
}

/** A picture as a tip or a texture says it, and its file. */
export async function pictureAsTip(picture: Tip) {
  const id = await tipId(picture);
  return {
    tip: tipOfAsset(id) as `asset:${string}`,
    files: { [id]: await tipFile(picture) },
  };
}

/** Files put among the photos' while the library reads them there. */
async function lent<R>(files: Files, work: () => Promise<R>): Promise<R> {
  const fresh = Object.keys(files).filter((id) => !assetBlob(id));
  for (const id of fresh) addAsset(files[id], id);
  try {
    return await work();
  } finally {
    const state = usePhotoStore.getState();
    const used = new Set(
      state.order.flatMap((photoId) => [...photoAssets(state, photoId)]),
    );
    forgetAssets(fresh.filter((id) => !used.has(id)));
  }
}

/** Another name where one is taken: "Chalk 2". */
function freeName(name: string, taken: Set<string>): string {
  let free = name;
  for (let n = 2; taken.has(free); n++) free = `${name} ${n}`;
  taken.add(free);
  return free;
}

/** A brush of a file with its pictures as files of their own. */
async function withFiles({ brush, tip, dualTip, grain, size }: BrushGiven) {
  const files: Record<string, Blob> = {};
  const kept = async (picture: Tip) => {
    const made = await pictureAsTip(picture);
    Object.assign(files, made.files);
    return made.tip;
  };
  const style: Brush = {
    ...brush,
    madeSize: size,
    ...(tip ? { tip: await kept(tip) } : {}),
    ...(dualTip ? { dualTip: await kept(dualTip) } : {}),
    ...(grain
      ? { texture: await kept(grain.picture), grainWide: grain.wide }
      : {}),
  };
  return { style, files };
}

/** Keeps brushes on this device, each by a name of its own; their ids. */
async function keepAll(
  given: readonly { name: string; brush: Brush }[],
  files: Files,
): Promise<string[]> {
  const taken = new Set(
    (await sharedLibrary())
      .filter(({ kind }) => kind === 'brushes')
      .map(({ name }) => name),
  );
  const brushes: BrushPreset[] = given.map(({ name, brush }) => ({
    id: crypto.randomUUID(),
    name: freeName(name, taken),
    style: brush,
  }));
  const ids = await lent(files, () => keepInSharedLibrary({ brushes }));
  await readOwnBrushes();
  return ids ?? [];
}

/** Only those a brush is made of: given, or a photo's. */
const filesOf = (brush: Brush, files: Files) =>
  Object.fromEntries(
    brushAssets(brush).flatMap((id) => {
      const file = files[id] ?? assetBlob(id);
      return file ? [[id, file]] : [];
    }),
  );

/** Keeps a brush on this device by a name; its id. */
export async function keepOwnBrush(
  name: string,
  brush: Brush,
  files: Files = {},
): Promise<string | null> {
  const [id] = await keepAll([{ name, brush }], filesOf(brush, files));
  return id ?? null;
}

/** A brush kept is another now, by the name it has or a new one; its id then. */
export async function changeOwnBrush(
  { id, name, brush, files }: BrushWhole,
  to: string = name,
): Promise<string | null> {
  if (to === name) {
    await lent(filesOf(brush, files), () =>
      keepInSharedLibrary({ brushes: [{ id, name, style: brush }] }),
    );
    await readOwnBrushes();
    return id;
  }
  // They are kept by their names: one of another name comes, the one before goes.
  const next = await keepOwnBrush(to, brush, files);
  if (next) await removeOwnBrush(id);
  return next;
}

export async function removeOwnBrush(id: string) {
  await removeFromSharedLibrary([id]);
  await readOwnBrushes();
}

/** What became of brush files: the brushes kept, what of them couldn't be brought, and the files that aren't any. */
export type BroughtBrushes = {
  ids: string[];
  left: Partial<Record<AbrLeft, number>>;
  unread: string[];
};

async function brushesIn(file: File): Promise<BrushGiven[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const old = oldAbr(bytes);
  if (old) return old;
  try {
    const { readAbr } = await loadAgPsd();
    return brushesOfAbr(readAbr(bytes));
  } catch (error) {
    // What a newer Photoshop says of them can't be read: their pictures can.
    console.warn(error);
    return tipsOfAbr(bytes);
  }
}

/** Brings the brushes of Photoshop files among the person's own. */
export async function bringBrushFiles(
  files: readonly File[],
): Promise<BroughtBrushes> {
  const out: BroughtBrushes = { ids: [], left: {}, unread: [] };
  const given: { name: string; brush: Brush }[] = [];
  const pictures: Record<string, Blob> = {};
  for (const file of files) {
    const brushes = await brushesIn(file).catch(() => []);
    if (!brushes.length) out.unread.push(file.name);
    for (const each of brushes) {
      const { style, files } = await withFiles(each);
      Object.assign(pictures, files);
      given.push({ name: each.name, brush: style });
      for (const what of each.left) out.left[what] = (out.left[what] ?? 0) + 1;
    }
  }
  if (given.length) out.ids = await keepAll(given, pictures);
  return out;
}
