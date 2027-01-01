import {
  type HistoryState,
  historyWords,
  type LeftEdits,
  nameWords,
  type OwnWords,
  type Snapshot,
  snapshotLayers,
  wayOf,
} from '@photo/doc';
import {
  type HistoryEntry,
  historyOf,
  type Photo,
  type Translate,
  usePhotoStore,
} from '@photo/editor';
import { sameData } from '@photo/engine';
import { create } from 'zustand';

/*
 * The moments a photo was at, by what they are called here: as it was
 * opened, a snapshot, an edit of its history. What the photo is compared
 * with is one of them, and what the history brush paints back; and what
 * each edit did, in words.
 */

export type Moment =
  | { kind: 'opened' }
  | { kind: 'snapshot'; id: string }
  | { kind: 'entry'; id: string };

export const OPENED: Moment = { kind: 'opened' };

/** A moment's own name, to tell it from the others. */
export const momentKey = (moment: Moment): string =>
  moment.kind === 'opened' ? 'opened' : `${moment.kind}:${moment.id}`;

type StoreState = ReturnType<typeof usePhotoStore.getState>;

/** An edit of the history, on the way walked or left beside it. */
function entryOf(state: StoreState, photoId: string, id: string) {
  const history = historyOf(state, photoId);
  return (
    wayOf(history).find((entry) => entry.id === id) ??
    history.left
      .flatMap(({ entries }: LeftEdits<HistoryEntry>) => entries)
      .find((entry) => entry.id === id)
  );
}

/** Snapshots' layers worked out, by the list they are in: the same are the same object. */
const taken = new WeakMap<readonly Snapshot[], Map<string, HistoryState>>();

function layersOf(snapshots: readonly Snapshot[], id: string): HistoryState {
  const all = taken.get(snapshots) ?? new Map<string, HistoryState>();
  taken.set(snapshots, all);
  let layers = all.get(id);
  if (layers === undefined) {
    layers = snapshotLayers(snapshots, id);
    all.set(id, layers);
  }
  return layers;
}

/** The layers a photo's file came with; null when it opened as a picture alone. */
export function cameWith({ snapshots = [] }: Pick<Photo, 'snapshots'>) {
  const opened = snapshots.find((each) => each.opened);
  return opened ? layersOf(snapshots, opened.id) : null;
}

/** The photo's layers at a moment, null as it was opened; undefined once the moment is gone. */
export function layersAt(
  photoId: string,
  moment: Moment,
  state: StoreState = usePhotoStore.getState(),
): HistoryState | undefined {
  if (moment.kind === 'opened') return null;
  if (moment.kind === 'entry') return entryOf(state, photoId, moment.id)?.after;
  const { snapshots = [] } = state.photos[photoId] ?? {};
  return layersOf(snapshots, moment.id) ?? undefined;
}

/** Whether a moment is still there, read from what the store has now. */
const isThere = (state: StoreState, photoId: string, moment: Moment) =>
  moment.kind === 'opened' ||
  (moment.kind === 'entry'
    ? !!entryOf(state, photoId, moment.id)
    : !!state.photos[photoId]?.snapshots?.some(({ id }) => id === moment.id));

/** What a moment is picked for: to compare the photo with, or to paint back. */
type For = 'compare' | 'paint';

/** The moment picked for each, by photo: for this visit. */
const usePickedMoments = create<Readonly<Record<string, Moment>>>(() => ({}));

export const pickMoment = (to: For, photoId: string, moment: Moment) =>
  usePickedMoments.setState({ [`${to} ${photoId}`]: moment });

/** The moment picked, as the photo was opened until one is, and again once that one is gone. */
export function momentFor(to: For, photoId: string): Moment {
  const moment = usePickedMoments.getState()[`${to} ${photoId}`] ?? OPENED;
  return isThere(usePhotoStore.getState(), photoId, moment) ? moment : OPENED;
}

/** `momentFor`, while rendering. */
export function useMoment(to: For, photoId: string): Moment {
  const moment = usePickedMoments((s) => s[`${to} ${photoId}`]) ?? OPENED;
  const there = usePhotoStore((s) => isThere(s, photoId, moment));
  return there ? moment : OPENED;
}

/** The photo as it is now, as a moment: after the last of its edits. */
export function nowMoment(photoId: string): Moment {
  const last = usePhotoStore.getState().undoStack[photoId]?.at(-1);
  return last ? { kind: 'entry', id: last.id } : OPENED;
}

/** The layers of a moment to go to; as it was opened, those it came with. */
function stepsAt(photoId: string, moment: Moment): HistoryState | undefined {
  const state = usePhotoStore.getState();
  const photo = state.photos[photoId];
  if (!photo) return undefined;
  const layers = layersAt(photoId, moment, state);
  if (layers !== null) return layers;
  return (
    cameWith(photo) ?? wayOf(historyOf(state, photoId)).at(0)?.before ?? photo
  );
}

/**
 * The photo and what it is compared with change places: it becomes what it
 * was at that moment, as one edit, and is compared with what it was until
 * now. Whether there was anything to change.
 */
export function swapWithMoment(photoId: string): boolean {
  const moment = momentFor('compare', photoId);
  const layers = stepsAt(photoId, moment);
  if (!layers) return false;
  const now = nowMoment(photoId);
  const { steps, groups } = structuredClone({
    steps: layers.steps,
    groups: layers.groups,
  });
  let did = false;
  usePhotoStore.getState().edit(photoId, (photo) => {
    did = !sameData(photo.steps, steps) || !sameData(photo.groups, groups);
    return did
      ? {
          label: 'Swapped with before',
          steps,
          groups,
          selection: photo.selection,
          // On its own crop, not the one there is now.
          placed: true,
          result: undefined,
        }
      : null;
  });
  if (did) pickMoment('compare', photoId, now);
  return did;
}

/** What the photo's develop panel calls its values: said by it, which isn't this layer's to ask. */
let own: ((toolId: string, key: string) => OwnWords | undefined) | undefined;
export const nameOwnValues = (words: typeof own) => {
  own = words;
};

const known = new WeakMap<HistoryEntry, { t: Translate; words: string }>();

/**
 * What an edit did, in the reader's words: worked out of the photo before
 * and after it as its line is shown, and once. An edit another merges into
 * (a drag goes on) is another entry.
 */
export function entryWords(entry: HistoryEntry, t: Translate): string {
  const last = known.get(entry);
  if (last?.t === t) return last.words;
  const words = historyWords(entry, { t, own });
  known.set(entry, { t, words });
  return words;
}

/** What a moment is called. */
export function momentWords(
  photo: Pick<Photo, 'id' | 'snapshots'>,
  moment: Moment,
  t: Translate,
): string {
  if (moment.kind === 'entry') {
    const entry = entryOf(usePhotoStore.getState(), photo.id, moment.id);
    if (entry) return entryWords(entry, t);
  }
  if (moment.kind === 'snapshot') {
    const taken = photo.snapshots?.find(({ id }) => id === moment.id);
    if (taken) return nameWords(taken.name, t);
  }
  return t('As opened');
}
