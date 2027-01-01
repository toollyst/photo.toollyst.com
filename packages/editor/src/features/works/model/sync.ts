import {
  answerKeys,
  answersOn,
  asBefore,
  documentAssets,
  type History,
  type HistoryEntry,
  layersDigest,
  NO_HISTORY,
  NO_INFO,
  type PhotoAnswers,
  type PhotoDocument,
  readDocument,
  type Snapshot,
  type StepAnswers,
  savedDocument,
  savedSnapshots,
  snapshotAssets,
  snapshotLayers,
  stepAssets,
  withEdit,
  withoutEdits,
} from '@photo/doc';
import { sameData } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  type AssetOrigin,
  answersOf,
  assetBlob,
  assetOrigin,
  caughtUp,
  documentNow,
  drawnWith,
  factsOf,
  forgetAnswers,
  historyAnswers,
  historyAssets,
  historyOf,
  isProjectFile,
  layerNameOf,
  noteDrawnWith,
  onAnswers,
  outputOf,
  type Photo,
  type PhotoOrigin,
  pastAssets,
  photoAssets,
  photoOrigin,
  refOf,
  share,
  stampOf,
  usePhotoStore,
} from '../../../entities/photo';
import {
  type AssetLink,
  changeSmall,
  forgetHistoryLog,
  forgetHistoryLogs,
  inWorkTurn as inTurn,
  loadSmall,
  logHistory,
  madeAsset,
  putWork,
  readWorkDocument,
  readWorkHistory,
  readWorkRecordOf,
  readWorkSnapshots,
  removeWorkAnswer,
  removeWorkAsset,
  WORK_VERSION,
  type WorkHistory,
  type WorkRecord,
  type WorkSource,
  workAssets,
  workRefs,
  worksBusy,
  worksKept,
  workThumbnail,
  writeWholeWork,
  writeWork,
} from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import type { ImageAsset } from '../../../shared/lib/image';
import { inSlices } from '../../../shared/lib/in-slices';
import { answersPending, forgetAnswersSeen, keepAnswers } from './answers';
import { endClearing, historyToKeep } from './history';
import { forgetUnusedRefs, photoRefs } from './refs';
import { clearWorkSaving, setWorkSaving, useWorkSaving } from './save-state';

/*
 * Keeps each open photo's work saved as it changes (docs/release-plan.md
 * §5a): its document, where its photo is and the files its layers read
 * (never copies of them), the assets no file has, and a thumbnail of the
 * result. Writes wait until edits
 * pause and the result is computed; a photo that closes is saved once more
 * as it was.
 */

const FLUSH_DELAY_MS = 600;
/** How long edits wait for the picture they make, before they are kept with the last one: a model may work on it for minutes. */
const PICTURE_WAIT_MS = 3000;

/** What a work was last written from. */
type Written = {
  record: WorkRecord;
  updatedAt: number;
  name: string;
  selection: string;
  /** The picture its thumbnail was made from. */
  thumbOf: Blob | null;
  /** The snapshots written last; unset when none were written here. */
  snapshots?: Snapshot[];
};

/** A photo that closed, kept to be saved once more as it was. */
type Closed = {
  photo: Photo;
  output: ImageAsset;
  origin: PhotoOrigin | null;
  /** What models answered for it, as told while it and those it reads were open. */
  answers: PhotoAnswers;
  /** What was done to it. */
  history: History<HistoryEntry>;
};

const written = new Map<string, Written>();
const dirty = new Set<string>();
/** Since when each of them waits for its picture. */
const awaiting = new Map<string, number>();
/** Those kept without the picture they are making. */
const unseen = new Set<string>();
const closed = new Map<string, Closed>();
/** Pixels a layer draws, kept from when they first appeared until written. */
const pendingAssets = new Map<string, Blob>();
/** The person's files those came from: closing a photo forgets them, and its work refers to them. */
const pendingOrigins = new Map<string, AssetOrigin>();
/** Pixels whose file no longer has them (a project was saved over it): kept with whoever draws them. */
const unlinked = new Set<string>();
/** Works being forgotten: never saved again. */
const forgotten = new Set<string>();
/** The agent whose edits came last on a photo, by photo id. */
const editors = new Map<string, string>();

let timer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let toldError = false;

/** Whether a work's source is the same file it was. */
const sameSource = (a: WorkSource, b: WorkSource) =>
  a.kind === 'file' &&
  b.kind === 'file' &&
  a.name === b.name &&
  a.size === b.size &&
  a.modified === b.modified;

/** Where an asset's pixels are found again; null when no file of the person's has them. */
export async function linkOf(id: string): Promise<AssetLink | null> {
  const origin = assetOrigin(id) ?? pendingOrigins.get(id);
  if (!origin) return null;
  const ref = await refOf(origin);
  if (!ref) return null;
  const { file } = origin;
  return {
    ref,
    name: file.name,
    type: file.type,
    ...stampOf(origin),
    part: origin.part,
  };
}

function schedule(delay = FLUSH_DELAY_MS, now = false) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(now), delay);
}

/** The assets a photo's layers, channels and snapshots draw. */
const drawnBy = (photo: Photo) => [
  ...new Set([
    ...documentAssets(photo),
    ...snapshotAssets(photo.snapshots ?? []),
  ]),
];

/** Keeps the pixels a photo's layers draw, before closing can let them go; `drawn`: its history's too. */
function captureAssets(photo: Photo, drawn: Iterable<string> = drawnBy(photo)) {
  const record = written.get(photo.id)?.record;
  for (const id of drawn) {
    if (record?.assets.includes(id) || record?.linked[id]) continue;
    const origin = assetOrigin(id);
    if (origin) pendingOrigins.set(id, origin);
    if (pendingAssets.has(id)) continue;
    const blob = assetBlob(id);
    if (blob) pendingAssets.set(id, blob);
  }
}

/** Where the work's photo is, from where the open photo came from. */
async function sourceOf(
  photo: Photo,
  origin: PhotoOrigin | null,
  before: WorkRecord | null,
): Promise<WorkSource> {
  if (origin?.kind === 'canvas') {
    return { kind: 'canvas', background: origin.background };
  }
  if (origin?.kind === 'made') {
    const { kind, asset, merged } = origin;
    return { kind, asset, merged };
  }
  if (origin?.kind === 'file') {
    const { file } = origin;
    return {
      kind: 'file',
      ref: await refOf(origin),
      name: file.name || photo.name,
      type: file.type,
      ...stampOf(origin),
      ...(isProjectFile(file) ? { project: true } : {}),
      ...(isProjectFile(file) && origin.inProject
        ? { inProject: origin.inProject }
        : {}),
    };
  }
  // Nobody said: as before, or picked again.
  return (
    before?.source ?? {
      kind: 'file',
      ref: null,
      name: photo.name,
      type: photo.source.type,
      size: null,
      modified: null,
    }
  );
}

/** How a work is saved that no photo is open of (`keepNewWork`). */
type NewWork = {
  /** `output` is its thumbnail already. */
  small?: boolean;
  /** Puts it in Recent's list; `putWork` when not given. */
  put?: (record: WorkRecord, thumb?: Blob) => void;
  /** Its photo was looked at, never opened. */
  unopened?: boolean;
  /** The device had no room for it a moment ago: what could go did. */
  again?: boolean;
};

/** Notes whether a work with a small copy was last saved on it, or on the photo itself. */
async function noteSmall(id: string, origin: PhotoOrigin | null) {
  const used = origin?.kind === 'file' && !!origin.small;
  const small = await loadSmall().catch(() => null);
  if (!small?.[id] || !!small[id].used === used) return;
  await changeSmall((all) => {
    if (!all[id]) return null;
    const { used: _, ...rest } = all[id];
    return { ...all, [id]: used ? { ...rest, used: true } : rest };
  }).catch(() => {});
}

async function saveWork(
  photo: Photo,
  output: Pick<ImageAsset, 'blob' | 'width' | 'height'>,
  origin: PhotoOrigin | null,
  answers = answersOf(photo),
  history = historyToKeep(
    photo.id,
    historyOf(usePhotoStore.getState(), photo.id),
  ),
  {
    small = false,
    put = putWork,
    unopened = false,
    again = false,
  }: NewWork = {},
) {
  const last: Written | undefined =
    written.get(photo.id) ??
    // One that comes in now has nothing kept yet.
    (await (unopened ? Promise.resolve(null) : readWorkRecordOf(photo.id)).then(
      (record) =>
        record
          ? {
              record,
              updatedAt: record.updatedAt,
              name: record.name,
              selection: '',
              thumbOf: null,
            }
          : undefined,
    ));
  const before = last?.record ?? null;
  const source = await sourceOf(photo, origin, before);

  let thumb: Pick<ImageAsset, 'blob' | 'width' | 'height'> | null = null;
  if (last?.thumbOf !== output.blob || !before?.thumb) {
    thumb = small
      ? output
      : await workThumbnail(output.blob, output).catch(() => null);
  }

  const kept = before?.assets ?? [];
  const own = madeAsset(source);
  const shown = new Set([...own, ...drawnBy(photo)]);
  const drawn = [
    ...new Set([...shown, ...(await inSlices(historyAssets(history)))]),
  ];
  const links = new Map<string, AssetLink | null>();
  for (const id of drawn) links.set(id, await linkOf(id));
  const blobOf = (id: string) =>
    own.includes(id)
      ? photo.source.blob
      : (pendingAssets.get(id) ?? assetBlob(id));
  const { assets: used, linked } = workAssets({
    used: drawn,
    // The app's own pixels are in no file.
    linkOf: (id) => (own.includes(id) ? null : (links.get(id) ?? null)),
    has: (id) => blobOf(id) !== null,
    before: before && {
      ...before,
      linked: Object.fromEntries(
        Object.entries(before.linked).filter(([id]) => !unlinked.has(id)),
      ),
    },
  });
  const assets = new Map<string, Blob>();
  for (const id of used) {
    const blob = blobOf(id);
    if (blob && !kept.includes(id)) assets.set(id, blob);
  }

  // What the file says, read once: kept while it is the same file.
  const file =
    before?.file && sameSource(before.source, source)
      ? before.file
      : await (factsOf(origin) ?? Promise.resolve(before?.file ?? null));
  const snapshotsChanged =
    photo.snapshots !== undefined && last?.snapshots !== photo.snapshots;

  const logged = await logHistory(photo.id, history, drawnWith);
  const now = new Set(answerKeys(answers));
  const past: WorkHistory['past'] = {
    assets: [...used, ...Object.keys(linked)].filter((id) => !shown.has(id)),
    answers: [...historyAnswers(history)].filter((key) => !now.has(key)),
  };
  // How it is looked at is kept with it: what is selected, and what is folded.
  const selection = JSON.stringify([
    photo.selection,
    Object.values(photo.groups).flatMap(({ id, folded }) =>
      folded ? [id] : [],
    ),
  ]);
  const documentChanged =
    !last ||
    last.updatedAt !== photo.updatedAt ||
    last.selection !== selection ||
    !written.has(photo.id);
  const record: WorkRecord = {
    version: WORK_VERSION,
    id: photo.id,
    name: photo.name,
    createdAt: before?.createdAt ?? photo.createdAt,
    updatedAt: photo.updatedAt,
    width: photo.source.width,
    height: photo.source.height,
    source,
    editedBy: editors.get(photo.id) ?? before?.editedBy ?? null,
    thumb: thumb
      ? { type: thumb.blob.type, width: thumb.width, height: thumb.height }
      : (before?.thumb ?? null),
    assets: used,
    linked,
    edited: photo.steps.length > 0,
    info: photo.info ?? before?.info ?? NO_INFO,
    file,
    ...(photo.sourceBits ? { bits: photo.sourceBits } : {}),
    ...(photo.otherSince ? { otherSince: photo.otherSince } : {}),
    ...(unopened ? { unopened } : {}),
    ...keptAnswers(photo, answers, past.answers, before),
    ...(logged
      ? {
          history: {
            files: logged.files,
            past,
            ...(history.cut ? { cut: true as const } : {}),
          },
        }
      : {}),
  };
  const write = () =>
    writeWork({
      record,
      document: documentChanged ? savedDocument(photo) : undefined,
      snapshots:
        snapshotsChanged && photo.snapshots
          ? savedSnapshots(photo.snapshots)
          : undefined,
      thumb: thumb?.blob,
      assets,
      kept,
      log: logged?.log,
      keptLog: before?.history?.files,
    });
  try {
    await write();
  } catch (error) {
    const shorter =
      isFull(error) && !again ? await makeRoom(photo.id, history, past) : null;
    if (!shorter) throw error;
    return saveWork(photo, output, origin, answers, shorter, {
      small,
      put,
      unopened,
      again: true,
    });
  }
  logged?.done();
  // Written, or read from its file from now on: nothing more to hold.
  for (const id of [...assets.keys(), ...Object.keys(linked)]) {
    pendingAssets.delete(id);
    pendingOrigins.delete(id);
  }
  // The photo picked anew, a picture gone: what nothing refers to any more.
  if (before) {
    const now = new Set(workRefs(record));
    void forgetUnusedRefs(workRefs(before).filter((ref) => !now.has(ref)));
  }
  written.set(photo.id, {
    record,
    updatedAt: photo.updatedAt,
    name: photo.name,
    selection,
    thumbOf: thumb ? output.blob : (last?.thumbOf ?? null),
    snapshots: photo.snapshots ?? last?.snapshots,
  });
  put(record, thumb?.blob);
  void noteSmall(photo.id, origin);
  if (record.answers) {
    keepAnswers(photo.id, {
      record: () =>
        forgotten.has(photo.id)
          ? null
          : (written.get(photo.id)?.record ?? null),
      without: (gone) => answersGone(photo.id, gone),
      layers: (keys) => layersOf(photo, answers, keys),
    });
  }
}

/** Whether a write failed for want of room, as the browser or the system says it. */
const isFull = (error: unknown) =>
  error instanceof Error &&
  (error.name === 'QuotaExceededError' || /ENOSPC/.test(error.message));

/**
 * The device took no more: what only the photo's history has goes, and the
 * edits that can't be gone back to without it, the oldest. The history as
 * it is then; null when it has nothing that would make room.
 */
async function makeRoom(
  id: string,
  history: History<HistoryEntry>,
  { assets, answers }: WorkHistory['past'],
): Promise<History<HistoryEntry> | null> {
  if (!assets.length && !answers.length) return null;
  for (const key of answers) await removeWorkAnswer(id, key);
  for (const asset of assets) await removeWorkAsset(id, asset);
  const gone = new Set(assets);
  const uses = (document: PhotoDocument) =>
    pastAssets(document).some((asset) => gone.has(asset));
  const without = (all: History<HistoryEntry>) =>
    withoutEdits(all, ({ before, after }) => uses(before) || uses(after));
  const store = usePhotoStore.getState();
  if (store.photos[id]) store.putHistory(id, without(historyOf(store, id)));
  tellShorter();
  return without(history);
}

let toldShorter = false;

/** Said once a visit. */
function tellShorter() {
  if (toldShorter) return;
  toldShorter = true;
  toast.add({
    type: 'warning',
    title: translate('The oldest edits left the history'),
    description: translate(
      '{device} is out of space. Your photo is saved as it is; its oldest edits can’t be undone any more.',
      { device: translate(deviceTitle()) },
    ),
  });
}

/** The names of the layers those answers are for, on the photo or in a snapshot of it, each once. */
function layersOf(
  photo: Photo,
  { document, snapshots }: PhotoAnswers,
  keys: readonly string[],
): string[] {
  const named = (list: StepAnswers, of: Pick<Photo, 'steps' | 'groups'>) =>
    answersOn(list)
      .filter(({ key }) => keys.includes(key))
      .flatMap(({ step }) => of.steps.find(({ id }) => id === step) ?? [])
      .map((step) => layerNameOf(of, step));
  const names = Object.entries(snapshots).flatMap(([id, list]) => {
    const of = snapshotLayers(photo.snapshots ?? [], id);
    return of ? named(list, of) : [];
  });
  return [...new Set([...named(document, photo), ...names])];
}

/** What models answered for the photo's layers, as its record names it: with the files that may be there from before. */
function keptAnswers(
  photo: Photo,
  answers: PhotoAnswers,
  past: readonly string[],
  before: WorkRecord | null,
): Pick<WorkRecord, 'answers'> {
  const files = [
    ...new Set([
      ...(before?.answers?.files ?? []),
      ...answerKeys(answers),
      ...past,
    ]),
  ];
  return files.length
    ? { answers: { ...answers, files, of: layersDigest(photo) } }
    : {};
}

/** Files of a work's that went are no longer named, but those named again since. */
const answersGone = (id: string, gone: readonly string[]) =>
  inTurn(id, async () => {
    const last = written.get(id);
    if (!last?.record.answers || forgotten.has(id)) return;
    const { answers } = last.record;
    const used = [
      ...answerKeys(answers),
      ...(last.record.history?.past.answers ?? []),
    ];
    const files = answers.files.filter(
      (key) => !gone.includes(key) || used.includes(key),
    );
    const record = { ...last.record, answers: { ...answers, files } };
    await writeWork({ record, assets: new Map(), kept: record.assets });
    written.set(id, { ...last, record });
  });

/** Says once (until a save works again) that a work couldn't be saved. */
function tellNotSaved() {
  if (toldError) return;
  toldError = true;
  toast.add({
    type: 'error',
    title: translate('Couldn’t save your work'),
    description: translate(
      '{device} may be out of space. Your photo is still open.',
      { device: translate(deviceTitle()) },
    ),
  });
}

/**
 * A photo that closed is written in its work's turn at once, so whoever
 * reads the work next (opening it again, settings synced into it) reads
 * what it was when it closed.
 */
function saveClosed(id: string) {
  void inTurn(id, () => writeClosed(id)).then(() => {
    toldError = false;
  }, tellNotSaved);
}

/** Writes what waits; `now`: without the pictures being made. */
async function flush(now = false) {
  if (flushing) return schedule(now ? 0 : undefined, now);
  flushing = true;
  let waiting = false;
  try {
    for (const id of [...dirty]) {
      if (forgotten.has(id)) {
        dirty.delete(id);
        closed.delete(id);
        continue;
      }
      const { photos, results, computing, progress } = usePhotoStore.getState();
      const gone = closed.get(id);
      const photo = gone?.photo ?? photos[id];
      if (!photo) {
        dirty.delete(id);
        continue;
      }
      // The result comes first: the thumbnail shows it. A long layer at work
      // is not waited for: the edits are kept now, with the last picture.
      if (!gone && !now && computing[id] && !progress[id]) {
        const since = awaiting.get(id) ?? Date.now();
        awaiting.set(id, since);
        if (Date.now() - since < PICTURE_WAIT_MS) {
          waiting = true;
          continue;
        }
      }
      awaiting.delete(id);
      if (!gone && computing[id]) unseen.add(id);
      else unseen.delete(id);
      dirty.delete(id);
      if (!gone) setWorkSaving(id, 'saving');
      try {
        await inTurn(id, async () => {
          // Written in the meantime (settings synced into it): nothing waits.
          if (gone && !closed.has(id)) return;
          await saveWork(
            // As it is when its turn comes: what was said about it since.
            closed.get(id)?.photo ?? photo,
            gone?.output ?? outputOf(photo, results[id]),
            gone ? gone.origin : photoOrigin(id),
            gone?.answers,
            gone?.history,
          );
        });
        if (gone) {
          if (closed.delete(id)) forgetClosed(id);
          clearWorkSaving(id);
        } else {
          setWorkSaving(id, 'saved');
        }
        toldError = false;
      } catch {
        if (!gone) setWorkSaving(id, 'error');
        tellNotSaved();
      }
    }
  } finally {
    flushing = false;
  }
  if (waiting) schedule();
}

/**
 * Starts keeping the open photos' works while works are kept (the
 * setting). Returns how to stop.
 */
export function startWorkSync(): () => void {
  const stop = usePhotoStore.subscribe((state, prev) => {
    if (!worksKept()) {
      // No work names what a photo closed held: let it go (RT-176), read
      // now, before closing forgets where its photo and assets came from.
      const gone = Object.values(prev.photos).filter(
        (photo) => !state.photos[photo.id],
      );
      if (gone.length) void forgetUnusedRefs(gone.flatMap(photoRefs));
      for (const { id } of gone) forgetAnswers(id);
      return;
    }
    let changed = false;
    for (const photo of Object.values(state.photos)) {
      const before = prev.photos[photo.id];
      if (
        !before ||
        before.channels !== photo.channels ||
        before.library !== photo.library ||
        before.comps !== photo.comps ||
        before.area !== photo.area ||
        before.snapshots !== photo.snapshots
      ) {
        captureAssets(photo);
      } else if (before.steps !== photo.steps) {
        // A drag changes a few of thousands, many times a second.
        const had = new Set(before.steps);
        captureAssets(
          photo,
          stepAssets(photo.steps.filter((step) => !had.has(step))),
        );
      }
      if (
        !before ||
        before.updatedAt !== photo.updatedAt ||
        before.name !== photo.name ||
        before.selection !== photo.selection ||
        before.groups !== photo.groups ||
        before.info !== photo.info ||
        before.snapshots !== photo.snapshots ||
        // Only its history: a word of an agent's, or it was let go.
        prev.undoStack[photo.id] !== state.undoStack[photo.id] ||
        prev.leftStack[photo.id] !== state.leftStack[photo.id] ||
        // Its result is ready: the thumbnail can show it.
        (prev.computing[photo.id] && !state.computing[photo.id])
      ) {
        dirty.add(photo.id);
        changed = true;
      }
    }
    for (const [id, photo] of Object.entries(prev.photos)) {
      if (state.photos[id] || forgotten.has(id)) continue;
      // Its pixels, before closing lets them go.
      captureAssets(photo, photoAssets(prev, id));
      endClearing(id);
      closed.set(id, {
        photo,
        output: outputOf(photo, prev.results[id]),
        origin: photoOrigin(id),
        // The photos it reads may close with it.
        answers: answersOf(photo, prev.photos),
        history: historyOf(prev, id),
      });
      dirty.add(id);
      saveClosed(id);
    }
    if (changed) schedule();
  });
  // What a model drew is there: kept, or no longer.
  const heard = onAnswers((id) => {
    if (!worksKept() || !usePhotoStore.getState().photos[id]) return;
    dirty.add(id);
    schedule();
  });
  // Leaving: what waits is written now.
  const leave = () => {
    if (document.visibilityState === 'hidden' && dirty.size) schedule(0, true);
  };
  document.addEventListener('visibilitychange', leave);
  // Photos already open count too.
  if (worksKept()) {
    for (const id of Object.keys(usePhotoStore.getState().photos)) {
      dirty.add(id);
    }
    if (dirty.size) schedule();
  }
  return () => {
    stop();
    heard();
    document.removeEventListener('visibilitychange', leave);
    if (timer) clearTimeout(timer);
  };
}

/**
 * Keeps the work of a photo never opened here (an import): its document and
 * what is said of it, where `file` is, and `thumb` (how it looks). The
 * photo is none of the store's: `source` need only say how large it is.
 */
export function keepNewWork(
  photo: Photo,
  file: File,
  thumb: Pick<ImageAsset, 'blob' | 'width' | 'height'>,
  put?: NewWork['put'],
): Promise<void> {
  return inTurn(photo.id, async () => {
    await saveWork(photo, thumb, { kind: 'file', file }, undefined, undefined, {
      small: true,
      unopened: true,
      put,
    });
    // Thousands may come in: what they were written from isn't held.
    if (!usePhotoStore.getState().photos[photo.id]) written.delete(photo.id);
  });
}

/** Keeps the work of a photo the app made (shots merged) that is never opened here. */
export function keepMadeWork(
  photo: Photo,
  origin: PhotoOrigin & { kind: 'made' },
): Promise<void> {
  return inTurn(photo.id, async () => {
    await saveWork(photo, photo.source, origin);
    if (!usePhotoStore.getState().photos[photo.id]) written.delete(photo.id);
  });
}

/** Saves every open photo's work again now (works turned on). */
export function saveOpenWorks() {
  for (const id of Object.keys(usePhotoStore.getState().photos)) dirty.add(id);
  schedule(0);
}

/**
 * Notes that an agent edited the photo: Recent says "Edited with Claude".
 * The work keeps the name until another agent edits it.
 */
export function noteEditedBy(photoId: string, agent: string) {
  if (editors.get(photoId) === agent) return;
  editors.set(photoId, agent);
  dirty.add(photoId);
  schedule();
}

/** A work goes: never saved again in this window. */
export function markForgotten(id: string) {
  forgotten.add(id);
  dirty.delete(id);
  closed.delete(id);
  written.delete(id);
  forgetHistoryLog(id);
  clearWorkSaving(id);
}

/**
 * Whether the photo's work has changes not written yet: waiting for edits
 * to pause or for its result, or being written now.
 */
export function workPending(photoId: string): boolean {
  return (
    dirty.has(photoId) ||
    closed.has(photoId) ||
    answersPending(photoId) ||
    useWorkSaving.getState().state[photoId] === 'saving'
  );
}

/** Writes what waits now, as when the window is about to go. */
export function flushWorks() {
  if (dirty.size) schedule(0, true);
}

/**
 * Writes what waits now and waits until every work is written, or until
 * `within` ms have gone by. True when nothing waits any more.
 */
export async function worksWritten(within = 10_000): Promise<boolean> {
  flushWorks();
  const until = Date.now() + within;
  const pictures = Date.now() + Math.min(within, PICTURE_WAIT_MS);
  /** Whether a picture may still come for a thumbnail: then its work is written again. */
  const isMaking = () => {
    const { computing, progress } = usePhotoStore.getState();
    return [...unseen].some((id) => computing[id] && !progress[id]);
  };
  const waiting = () =>
    (Date.now() < pictures && isMaking()) ||
    Object.keys(usePhotoStore.getState().photos).some(workPending) ||
    closed.size > 0 ||
    // What was said of a photo on Home, an import's last.
    worksBusy() ||
    answersPending();
  while (waiting()) {
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

/** Works turned off: what was written is no longer known here. */
export function resetWorkSync() {
  written.clear();
  dirty.clear();
  closed.clear();
  pendingAssets.clear();
  pendingOrigins.clear();
  awaiting.clear();
  unseen.clear();
  forgetHistoryLogs();
}

/**
 * Changes a kept work's record in its turn (what is said about a work that
 * isn't open), and what is about to be saved of it when it just closed.
 * When its photo opened by the time the turn comes, `ifOpen` changes the
 * open photo instead (its next save writes it). Returns whether it
 * changed; false when there is no such work.
 */
export function rewriteWork(
  id: string,
  change: (record: WorkRecord) => WorkRecord,
  ifOpen: () => void,
): Promise<boolean> {
  return inTurn(id, async () => {
    if (usePhotoStore.getState().photos[id]) {
      ifOpen();
      return true;
    }
    const last = written.get(id);
    const before = last?.record ?? (await readWorkRecordOf(id));
    if (!before || forgotten.has(id)) return false;
    const record = change(before);
    await writeWork({ record, assets: new Map(), kept: before.assets });
    if (last) written.set(id, { ...last, record });
    const gone = closed.get(id);
    if (gone) {
      const { info, name } = record;
      closed.set(id, { ...gone, photo: { ...gone.photo, info, name } });
    }
    putWork(record);
    return true;
  });
}

/** Pixels of open photos that no file has any more: their works keep them. */
export function keepUnlinked(ids: readonly string[]) {
  for (const id of ids) unlinked.add(id);
  saveOpenWorks();
}

/**
 * Changes a kept work's record in its turn, with pixels it is to keep from
 * now on; null leaves it. One that is open is left to its own saving.
 */
export const rewriteClosedRecord = (
  id: string,
  change: (
    record: WorkRecord,
  ) => Promise<{ record: WorkRecord; assets?: Map<string, Blob> } | null>,
): Promise<void> =>
  inTurn(id, async () => {
    if (usePhotoStore.getState().photos[id]) return;
    await writeClosed(id);
    const last = written.get(id);
    const before = last?.record ?? (await readWorkRecordOf(id));
    if (!before || forgotten.has(id)) return;
    const made = await change(before);
    if (!made) return;
    const { record, assets = new Map() } = made;
    await writeWork({
      record,
      assets,
      kept: before.assets,
      keptLog: before.history?.files,
    });
    if (last) written.set(id, { ...last, record });
    putWork(record);
  });

/**
 * Keeps a work with every file of it, from another device or a copy of one
 * here, in place of the one of its id. False when its photo is open:
 * nothing is written then. Whoever asks puts it in the list (`putWorks`).
 */
export const keepWholeWork = (
  record: WorkRecord,
  files: ReadonlyMap<string, Blob>,
): Promise<boolean> =>
  inTurn(record.id, async () => {
    const { id } = record;
    const isOpen = () => !!usePhotoStore.getState().photos[id];
    if (isOpen()) return false;
    await writeClosed(id);
    await writeWholeWork(record, files);
    written.delete(id);
    forgotten.delete(id);
    forgetClosed(id);
    return true;
  });

/** The work of a photo that closed is written: nothing more is held for it. */
function forgetClosed(id: string) {
  forgetAnswers(id);
  forgetAnswersSeen(id);
  forgetHistoryLog(id);
}

/** A photo that closed and isn't written yet: written now, as it was. */
async function writeClosed(id: string) {
  const gone = closed.get(id);
  if (!gone) return;
  closed.delete(id);
  dirty.delete(id);
  clearWorkSaving(id);
  await saveWork(
    gone.photo,
    gone.output,
    gone.origin,
    gone.answers,
    gone.history,
  );
  forgetClosed(id);
}

/** A kept work as written: its record and its document. */
export type KeptWork = { record: WorkRecord; document: PhotoDocument };

/** Reads a kept work in its turn; null when there is none. Throws when its document is damaged or of another version. */
async function readKept(id: string): Promise<KeptWork | null> {
  await writeClosed(id);
  const record = written.get(id)?.record ?? (await readWorkRecordOf(id));
  if (!record || forgotten.has(id)) return null;
  return { record, document: readDocument(await readWorkDocument(id)) };
}

/**
 * A kept work that isn't open, as written (one that just closed is written
 * first); null when there is no such work.
 */
export const readKeptWork = (id: string): Promise<KeptWork | null> =>
  inTurn(id, () => readKept(id));

/** A kept work's history with what is done to it now, or with that taken back. */
async function historyWith(
  { record, document }: KeptWork,
  { document: next, edit, back }: Rewritten,
): Promise<History<HistoryEntry>> {
  const kept = await readWorkHistory(record);
  for (const [of, drawn] of kept?.drawn ?? []) noteDrawnWith(of, drawn);
  const history = caughtUp(kept?.history ?? NO_HISTORY, document);
  const last = history.undo.at(-1);
  if (back) {
    return last?.key === edit.key
      ? asBefore(
          { ...history, undo: history.undo.slice(0, -1) },
          last?.id ?? '',
        )
      : history;
  }
  const before = share(document, documentNow(history));
  if (record.answers) {
    noteDrawnWith(
      before,
      answersOn(record.answers.document).map(({ step, key }) => [step, key]),
    );
  }
  return withEdit(history, {
    id: crypto.randomUUID(),
    ...edit,
    before,
    after: share(next, before),
    at: Date.now(),
  });
}

/** What a kept work's document is changed to. */
export type Rewritten = {
  document: PhotoDocument;
  /** The assets it newly draws: links to the person's files, or pixels no file has. */
  linked: Record<string, AssetLink>;
  assets: Map<string, Blob>;
  /** What it is called in the history; `key`: the same for what is done as one. */
  edit: Pick<HistoryEntry, 'label' | 'key'>;
  /** That edit taken back: the record as it was, and its thumbnail. */
  back?: { record: WorkRecord; thumb: Blob | null };
};

/**
 * Changes a kept work's document that isn't open, in its turn (settings
 * synced into it): `change` gives the document to keep;
 * null leaves the work as it was. It is one more edit of its history, to be
 * undone once it is open; whoever asks keeps what is needed to take it back
 * before then (`Rewritten.back`). Its thumbnail stays
 * until it opens again or is drawn anew (`keepWorkThumb`). When its photo
 * opened by the time the turn comes, `ifOpen` changes the open photo
 * instead (as an edit). Returns whether it changed; null when there is no
 * such work.
 */
export function rewriteKeptDocument(
  id: string,
  change: (kept: KeptWork) => Promise<Rewritten | null>,
  ifOpen: () => boolean,
): Promise<boolean | null> {
  return inTurn(id, async () => {
    if (usePhotoStore.getState().photos[id]) return ifOpen();
    const kept = await readKept(id);
    if (!kept) return null;
    const made = await change(kept);
    if (!made) return false;
    const before = kept.record;
    // What the document and its snapshots draw now, as saving does: what
    // they no longer draw goes. Snapshots that don't read keep all.
    const snapshots = await readWorkSnapshots(id).catch(() => null);
    const shown = new Set([
      ...madeAsset(before.source),
      ...documentAssets(made.document),
      ...(snapshots
        ? snapshotAssets(snapshots)
        : [...before.assets, ...Object.keys(before.linked)]),
    ]);
    const history = await historyWith(kept, made);
    const past = await inSlices(historyAssets(history));
    const { assets, linked } = workAssets({
      used: [...new Set([...shown, ...past])],
      linkOf: (asset) => made.linked[asset] ?? null,
      has: (asset) => made.assets.has(asset),
      before,
    });
    const logged = await logHistory(id, history, drawnWith);
    const { back } = made;
    const { history: _, ...rest } = before;
    const answers = new Set(before.answers && answerKeys(before.answers));
    const record: WorkRecord = {
      ...rest,
      updatedAt: back?.record.updatedAt ?? Date.now(),
      ...(back ? { thumb: back.record.thumb } : {}),
      assets,
      linked,
      edited: made.document.steps.length > 0,
      ...(logged
        ? {
            history: {
              files: logged.files,
              past: {
                assets: [...assets, ...Object.keys(linked)].filter(
                  (asset) => !shown.has(asset),
                ),
                answers: [...historyAnswers(history)].filter(
                  (key) => !answers.has(key),
                ),
              },
              ...(history.cut ? { cut: true as const } : {}),
            },
          }
        : {}),
    };
    const thumb = back?.thumb ?? undefined;
    await writeWork({
      record,
      document: savedDocument(made.document),
      thumb,
      assets: made.assets,
      kept: before.assets,
      log: logged?.log,
      keptLog: before.history?.files,
    });
    forgetHistoryLog(id);
    const now = new Set(workRefs(record));
    void forgetUnusedRefs(workRefs(before).filter((ref) => !now.has(ref)));
    const last = written.get(id);
    if (last) written.set(id, { ...last, record, updatedAt: record.updatedAt });
    putWork(record, thumb);
    return true;
  });
}

/**
 * Gives a kept work that isn't open a thumbnail drawn anew of `document`:
 * not when it opened, or changed again, meanwhile.
 */
export const keepWorkThumb = (
  id: string,
  document: PhotoDocument,
  thumb: { blob: Blob; width: number; height: number },
): Promise<void> =>
  inTurn(id, async () => {
    if (usePhotoStore.getState().photos[id]) return;
    const kept = await readKept(id);
    if (!kept || !sameData(kept.document, document)) return;
    const { blob, width, height } = thumb;
    const record: WorkRecord = {
      ...kept.record,
      thumb: { type: blob.type, width, height },
    };
    await writeWork({
      record,
      thumb: blob,
      assets: new Map(),
      kept: record.assets,
    });
    const last = written.get(id);
    if (last) written.set(id, { ...last, record });
    putWork(record, blob);
  });
