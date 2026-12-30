import {
  DOCUMENT_VERSION,
  type DrawnWith,
  documentAssets,
  type History,
  keptOf,
  type PhotoDocument,
  readDocument,
  stepAssets,
  withEdit,
} from '@photo/doc';
import { renderEngine, sameData } from '@photo/engine';

import { share } from '../lib/share';
import { assetBlob } from './assets';
import type { HistoryEntry } from './types';

/*
 * What a photo's history needs beside its documents: the pixels they draw,
 * and what models had answered for each of them. A photo opened again has
 * a history from before (`entities/work`'s log): most of it is never gone
 * back to, so what only it draws stays on the device until a layer asks
 * for it (the engine's `keepElsewhere`).
 */

/* ---------- what each document was drawn with ---------- */

const drawn = new WeakMap<PhotoDocument, DrawnWith>();
/** What each open photo is drawn with as it is now. */
const now = new Map<string, DrawnWith>();

export const drawnWith = (document: PhotoDocument) => drawn.get(document);

/** A document of the history was drawn with these. */
export function noteDrawnWith(document: PhotoDocument, answers: DrawnWith) {
  const known = drawn.get(document);
  if (known ? isSame(known, answers) : !answers.length) return;
  drawn.set(document, answers);
}

const isSame = (a: DrawnWith, b: DrawnWith) =>
  a.length === b.length &&
  a.every(([step, key], i) => step === b[i][0] && key === b[i][1]);

/** The photo is drawn with these now. */
export const noteDrawnNow = (photoId: string, answers: DrawnWith) =>
  now.set(photoId, answers);

/** A document came to the history that is the photo as it is drawn now, or was a moment ago. */
export function noteDrawnAsNow(photoId: string, document: PhotoDocument) {
  const answers = now.get(photoId);
  if (answers && !drawn.has(document)) noteDrawnWith(document, answers);
}

/** The document a history is at; undefined when there is no edit in it. */
export const documentNow = ({
  undo,
  redo,
}: Pick<History<HistoryEntry>, 'undo' | 'redo'>): PhotoDocument | undefined =>
  undo.at(-1)?.after ?? redo.at(-1)?.before;

/** A photo's document alone. */
const documentOf = (photo: PhotoDocument): PhotoDocument => {
  const { steps, groups, selection, area } = photo;
  return {
    steps,
    groups,
    selection,
    ...(area ? { area } : {}),
    ...keptOf(photo),
  };
};

/** The same whichever is selected, and whichever of the two is as it was read. */
const isAt = (a: PhotoDocument, b: PhotoDocument) => {
  const alone = (of: PhotoDocument) => ({ ...documentOf(of), selection: null });
  if (sameData(alone(a), alone(b))) return true;
  const [read, other] = [a, b].map((each) => ({
    ...readDocument({ ...documentOf(each), version: DOCUMENT_VERSION }),
    selection: null,
  }));
  return sameData(read, other);
};

/**
 * A history kept with `document`: when it is at another one (the app went
 * between writing the two), what came between is one more edit.
 */
export function caughtUp(
  history: History<HistoryEntry>,
  document: PhotoDocument,
): History<HistoryEntry> {
  const at = documentNow(history);
  if (!at || isAt(at, document)) return history;
  return withEdit(history, {
    id: crypto.randomUUID(),
    label: 'Edits',
    before: at,
    after: share(documentOf(document), at),
    at: Date.now(),
  });
}

/** Every document of a history. */
function* documentsOf({ undo, redo, left }: History<HistoryEntry>) {
  for (const list of [undo, redo, ...left.map(({ entries }) => entries)]) {
    for (const { before, after } of list) {
      yield before;
      yield after;
    }
  }
}

/** The keys of every answer the history's documents were drawn with. */
export function historyAnswers(history: History<HistoryEntry>): Set<string> {
  const keys = new Set<string>();
  for (const document of documentsOf(history)) {
    for (const [, key] of drawn.get(document) ?? []) keys.add(key);
  }
  return keys;
}

/* ---------- the pixels its documents draw ---------- */

/** By document and by step: a history's never change, and share most of them. */
const assets = new WeakMap<object, readonly string[]>();

function known(of: object, find: () => readonly string[]) {
  let ids = assets.get(of);
  if (!ids) {
    ids = find();
    assets.set(of, ids);
  }
  return ids;
}

const assetsOfStep = (step: PhotoDocument['steps'][number]) =>
  known(step, () => stepAssets([step]));

/** The assets a document of the history draws. */
export const pastAssets = (document: PhotoDocument): readonly string[] =>
  known(document, () => [
    ...new Set([
      ...document.steps.flatMap(assetsOfStep),
      ...documentAssets({ ...document, steps: [] }),
    ]),
  ]);

/** Documents, and layers never looked at before, gone through before the window may have its turn. */
const AT_ONCE = { documents: 50, steps: 10 };

/** The assets a history draws: gone through a little at a time, as it may be long (`inSlices`). */
export function* historyAssets(
  history: History<HistoryEntry>,
): Generator<void, Set<string>> {
  const all = new Set<string>();
  let documents = 0;
  let steps = 0;
  for (const document of documentsOf(history)) {
    // One document may have thousands of them.
    if (!assets.has(document)) {
      for (const step of document.steps) {
        if (assets.has(step)) continue;
        assetsOfStep(step);
        if (++steps % AT_ONCE.steps === 0) yield;
      }
    }
    for (const id of pastAssets(document)) all.add(id);
    if (++documents % AT_ONCE.documents === 0) yield;
  }
  return all;
}

/* ---------- what stays on the device until asked for ---------- */

/** How what only a photo's history has is read: an asset comes to be one of the window's; an answer, as its file. */
export type PastReader = {
  asset: (id: string) => Promise<unknown>;
  answer: (key: string) => Promise<Blob | null>;
};

type Past = { assets: Set<string>; answers: Set<string>; read: PastReader };

const past = new Map<string, Past>();
const coming = new Map<string, Promise<unknown>>();

function bringAsset(id: string, { read }: Past): Promise<unknown> {
  if (assetBlob(id)) return Promise.resolve();
  let on = coming.get(id);
  if (!on) {
    on = read
      .asset(id)
      .catch(() => {})
      .finally(() => coming.delete(id));
    coming.set(id, on);
  }
  return on;
}

/** An open photo's history has these on the device. */
export function openWithPast(
  photoId: string,
  names: { assets: readonly string[]; answers: readonly string[] },
  read: PastReader,
) {
  const its: Past = {
    assets: new Set(names.assets),
    answers: new Set(names.answers),
    read,
  };
  past.set(photoId, its);
  renderEngine.keepElsewhere('asset', names.assets, (id) =>
    bringAsset(id, its),
  );
  renderEngine.keepElsewhere('answer', names.answers, async (key) => {
    const file = await read.answer(key);
    if (file) renderEngine.givePictures(photoId, { [key]: file });
  });
}

/** Brings those of `ids` that only the photo's history had: it is there again, or about to be changed on the device. */
export async function bringPast(photoId: string, ids: readonly string[]) {
  const its = past.get(photoId);
  if (!its) return;
  await Promise.all(
    ids.flatMap((id) => (its.assets.has(id) ? [bringAsset(id, its)] : [])),
  );
}

/** The photo closed. */
export const forgetDrawnNow = (photoId: string) => now.delete(photoId);

/** The photo closed, or its history went: no layer finds them any more. */
export function forgetPast(photoId: string) {
  const its = past.get(photoId);
  if (!its) return;
  past.delete(photoId);
  for (const [kind, names] of [
    ['asset', its.assets],
    ['answer', its.answers],
  ] as const) {
    // Unless another open photo's (a copy of it) has them too.
    const gone = [...names].filter(
      (name) =>
        ![...past.values()].some((each) =>
          (kind === 'asset' ? each.assets : each.answers).has(name),
        ),
    );
    renderEngine.keepElsewhere(kind, gone, null);
  }
}
