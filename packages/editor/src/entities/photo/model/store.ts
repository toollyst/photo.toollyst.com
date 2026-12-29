import {
  addBoard,
  asBefore,
  broughtBack,
  canvasChange,
  carriedChanges,
  carryChanges,
  changesBy,
  cloneGroup,
  copyAll,
  documentAssets,
  drawnOf,
  duplicate,
  type Edit,
  editStepProp,
  editStepProps,
  goneTo,
  groupIntoBoard,
  type History,
  insertStep,
  KEPT,
  keepOpened,
  keptOf,
  type LeftEdits,
  moveGroup,
  moveGroupTo,
  moveIntoBoard,
  moveStep,
  picturesStill,
  removeGroup,
  removeStep,
  renameGroup,
  replayChange,
  sameArea,
  sameKept,
  samePicture,
  settleOn,
  snapshotAssets,
  stepRefs,
  toggleGroup,
  toggleLock,
  toggleStep,
  ungroup,
  updateStepValues,
  validSelection,
  waitsForModel,
  withEdit,
} from '@photo/doc';
import {
  type DocumentReport,
  type FormValues,
  type Size,
  type StepProgress,
  sameData,
} from '@photo/engine';
import { create } from 'zustand';
import {
  type ImageAsset,
  letGoOfUrl,
  releaseImageAsset,
} from '../../../shared/lib/image';
import { forgetHand } from '../../../shared/tools';
import { share } from '../lib/share';
import { forgetAssets, isAssetHeld, keepEditAssets } from './assets';
import { autoSync, setAutoSync } from './auto-sync';
import { forgetCameraData } from './camera-data';
import { type Drag, dragOn } from './drag';
import { forgetDrawn, noteAdded, noteDrawn } from './first-drawing';
import { editedSinceOpen, forgetOpened, noteOpened } from './opened';
import { forgetPhotoOrigin } from './origins';
import {
  bringPast,
  drawnWith,
  forgetDrawnNow,
  forgetPast,
  noteDrawnAsNow,
  noteDrawnWith,
  pastAssets,
} from './past';
import { cancelPipeline, flushPipeline, schedulePipeline } from './pipeline';
import type {
  EditNote,
  HistoryEntry,
  Photo,
  PhotoResults,
  PipelineSnapshot,
  Selection,
  Step,
  StepPreview,
  StepResult,
  TileAsset,
} from './types';

/** Slider drags and typing on the same step merge into one undo entry. */
const MERGE_WINDOW_MS = 1500;
/** Edits are shown on the next frame, as a preview on large photos. */
const EDIT_DELAY_MS = 16;
/** After an edit stops for this long, the photo is computed at full size. */
const EDIT_SETTLE_MS = 250;

type PhotoState = {
  photos: Record<string, Photo>;
  /** Every open photo, in the order they came. */
  order: string[];
  /** Photos open in this window. */
  tabs: string[];
  /** The photo shown. `null` is Home. */
  activeId: string | null;
  results: Record<string, PhotoResults>;
  computing: Record<string, boolean>;
  /** What a slow step is doing while the photo is computing, e.g. loading a model. */
  status: Record<string, string>;
  /**
   * How far a long step is while the photo is computing: a model's tiles
   * done of all of them (denoise at full size, docs/features/models.md).
   */
  progress: Record<string, StepProgress>;
  undoStack: Record<string, readonly HistoryEntry[]>;
  redoStack: Record<string, readonly HistoryEntry[]>;
  /**
   * What was undone and left as something else was done there, by photo
   * (`History.left`), and the photos whose history lost its first edits.
   */
  leftStack: Record<string, readonly LeftEdits<HistoryEntry>[]>;
  historyCut: Record<string, boolean>;
};

/** A photo's history, as one. */
export const historyOf = (
  state: Pick<
    PhotoState,
    'undoStack' | 'redoStack' | 'leftStack' | 'historyCut'
  >,
  photoId: string,
): History<HistoryEntry> => ({
  undo: state.undoStack[photoId] ?? [],
  redo: state.redoStack[photoId] ?? [],
  left: state.leftStack[photoId] ?? [],
  cut: state.historyCut[photoId] ?? false,
});

/** The store with a photo's history so. */
const withHistory = (
  state: PhotoState,
  photoId: string,
  { undo, redo, left, cut }: History<HistoryEntry>,
) => ({
  undoStack: { ...state.undoStack, [photoId]: undo },
  redoStack: { ...state.redoStack, [photoId]: redo },
  leftStack: { ...state.leftStack, [photoId]: left },
  ...(cut !== (state.historyCut[photoId] ?? false)
    ? { historyCut: { ...state.historyCut, [photoId]: cut } }
    : {}),
});

type PhotoActions = {
  /**
   * Applies an edit of the photo's document (an `Edit` from
   * `@photo/doc`), worked out from the photo as it is now and the
   * other open photos: settles it, records it for undo and recalculates.
   * Returns the edit's result; undefined when there was nothing to do. The
   * actions below are edits by name.
   */
  edit: <Result>(
    photoId: string,
    make: (photo: Photo, others: string[]) => Edit<Result> | null,
  ) => Result | undefined;
  /**
   * Puts in what was worked out of the photo as it is (what a selection
   * came to, a mask found on what a crop let out): part of the last edit,
   * or of the photo as it opened, whatever that was. No undo of its own,
   * and nothing edited; what can be done again still can.
   */
  keep: (
    photoId: string,
    make: (photo: Photo, others: string[]) => Edit<unknown> | null,
  ) => void;
  /**
   * The edit that puts on a photo just added what its file came with (its
   * layers, its pages): part of opening it, so no undo and nothing edited,
   * and its layers are kept as those it opened with.
   */
  openWith: <Result>(
    photoId: string,
    make: (photo: Photo, others: string[]) => Edit<Result> | null,
  ) => Result | undefined;
  /**
   * Adds photos; `open` (the default) shows the last one. `'behind'`: they
   * are among the open photos, and the one shown stays in front.
   * `histories`: what was done to them before, by id, to go on from.
   */
  addPhotos: (
    photos: Photo[],
    options?: {
      open?: boolean | 'behind';
      histories?: ReadonlyMap<string, History<HistoryEntry>>;
    },
  ) => void;
  removePhoto: (photoId: string) => void;
  /** Names a photo: its tab, its row and the files it saves. */
  renamePhoto: (photoId: string, name: string) => void;
  openPhoto: (photoId: string) => void;
  closeTab: (photoId: string) => void;
  showStart: () => void;
  select: (photoId: string, selection: Selection) => void;
  /** `into` puts it on that group (a board) wherever `index` is. */
  insertStep: (
    photoId: string,
    toolId: string,
    index: number,
    values?: FormValues,
    into?: string,
  ) => string | null;
  /**
   * Adds a layer (a board) above the selection, or above the board it is
   * in, with `contents` drawn on it and its own `values` (opacity, blend,
   * mask, style); `parent` puts it on top of that layer, a layer in it.
   * Selects the first content, or the board.
   */
  addBoard: (
    photoId: string,
    name: string,
    contents?: { toolId: string; values?: FormValues }[],
    values?: FormValues,
    parent?: string,
  ) => string | null;
  /**
   * Gives other photos a copy of this photo's steps, replacing theirs. Each
   * photo can undo it. Steps that combine photos (collages) stay put, and a
   * RAW's camera data with its photo. Returns the ids of the photos that got
   * the steps.
   */
  copySteps: (fromId: string, toIds: string[]) => string[];
  /** Resolves once the photo's output is up to date, running its steps if needed. */
  computePhoto: (photoId: string) => Promise<void>;
  /** Bypasses or turns on every step of a group. */
  toggleGroup: (photoId: string, groupId: string) => void;
  /** Names a group, e.g. a layer. Typing in a row merges into one undo. */
  renameGroup: (photoId: string, groupId: string, name: string) => void;
  /** Removes a group and all its steps. */
  removeGroup: (photoId: string, groupId: string) => void;
  /**
   * Keeps the steps and drops the group around them, one level. A layer's
   * things, and the layers in it, go where the layer was, in the layer it
   * was in; its own step goes.
   */
  ungroup: (photoId: string, groupId: string) => void;
  /**
   * Puts steps and layers (group ids) together on a new layer, where the
   * topmost of them was, in the layer that one was in (⌘G), in their order.
   * Steps already on a layer leave it; a layer goes in as a layer in it.
   */
  groupIntoBoard: (photoId: string, ids: string[], name: string) => void;
  /**
   * Moves a step or a whole layer into layer `into`, on top of what is on
   * it, or out of every layer onto the top of the stack (`into` null).
   */
  moveIntoBoard: (photoId: string, id: string, into: string | null) => void;
  /**
   * Gives another photo a copy of a group as it is now, its layers and
   * settings included.
   */
  cloneGroup: (fromId: string, groupId: string, toId: string) => void;
  /** A copy of a step, or of a whole group, right above it (⌘J). */
  duplicate: (photoId: string, selection: Selection) => void;
  /** Moves a whole group one row up (-1) or down (1). */
  moveGroup: (photoId: string, groupId: string, direction: -1 | 1) => void;
  /** Moves a whole group so it starts at step index `at` (as before the move). */
  moveGroupTo: (photoId: string, groupId: string, at: number) => void;
  /** Replaces a step's form values, as the tool form edits them. */
  updateStepValues: (
    photoId: string,
    stepId: string,
    values: FormValues,
  ) => void;
  /**
   * Sets one layer prop (`<layerId>.<prop>`), e.g. from the stage's handles.
   * Edits of the same prop one after another merge into one undo;
   * `separate` keeps this one on its own, e.g. a brush stroke. A box
   * moved takes its layer's mask over the whole picture with it; `frame`
   * (the picture the layers draw on, in pixels) turns that mask true.
   */
  editStepProp: (
    photoId: string,
    stepId: string,
    path: string,
    value: unknown,
    options?: { separate?: boolean; frame?: Size },
  ) => void;
  /** Sets several layer props as one edit, e.g. text becoming free where it was. */
  editStepProps: (
    photoId: string,
    stepId: string,
    edits: [path: string, value: unknown][],
  ) => void;
  moveStep: (photoId: string, from: number, to: number) => void;
  removeStep: (photoId: string, index: number) => void;
  toggleStep: (photoId: string, index: number) => void;
  /** Locks or unlocks a step, or a whole group (a layer). */
  toggleLock: (
    photoId: string,
    target: { stepId: string } | { groupId: string },
  ) => void;
  /** Notes who made the photo's last edit (an agent's tool and words). */
  noteLastEdit: (photoId: string, note: EditNote) => void;
  /** Returns the label of what was undone. */
  undo: (photoId: string) => string | null;
  redo: (photoId: string) => string | null;
  /** Goes to where an entry of its history is the last edit done (null: to before all of them), at once. */
  goTo: (photoId: string, entryId: string | null) => boolean;
  /** Brings back what was undone and left (`leftStack`), and goes to its end. */
  bringBack: (photoId: string, leftId: string) => boolean;
  /** Puts a photo's history in place of the one it has: let go of, or there again. Its picture is as it is. */
  putHistory: (photoId: string, history: History<HistoryEntry>) => void;
  /** A drag on the photo begins (`inDrag` makes its changes). */
  startDrag: (photoId: string) => Drag;
  /** A drag's changes undone without a trace; what others changed stays. */
  takeBack: (drag: Drag) => void;
  /** The edit of `key` (one no other edit has) undone without a trace: it came to nothing. */
  forgetEdit: (photoId: string, key: string) => void;
  setStepResult: (photoId: string, stepId: string, result: StepResult) => void;
  /**
   * Several steps' results at once, and their previews gone: a run of a
   * document of thousands of layers reports each, and one change of the
   * store for each would copy the results that many times.
   */
  setStepResults: (
    photoId: string,
    results: Record<string, StepResult>,
    donePreviews: string[],
  ) => void;
  /** `null` once the step's full-size result is in. */
  setStepPreview: (
    photoId: string,
    stepId: string,
    preview: StepPreview | null,
  ) => void;
  setOutput: (
    photoId: string,
    output: ImageAsset | null,
    note: string | undefined,
    tiles: TileAsset[],
    document?: DocumentReport,
  ) => void;
  /** The steps the run couldn't draw, and why; undefined when it drew every one. */
  setUndrawn: (photoId: string, undrawn: PhotoResults['undrawn']) => void;
  /** The run failed as a whole, and why: what it made before is out of date. */
  setFailed: (photoId: string, why: string) => void;
  setComputing: (photoId: string, computing: boolean) => void;
  /** Cleared when computing ends. */
  setStatus: (photoId: string, message: string) => void;
  /** How far a long step is (`progress`). */
  setProgress: (photoId: string, progress: StepProgress) => void;
  /** Nothing takes long any more. */
  clearProgress: (photoId: string) => void;
};

export type PhotoStore = PhotoState & PhotoActions;

/**
 * A copy of a photo's document for the undo history, sharing every part
 * that equals the same part of `base` (the copy before it).
 */
const snapshotOf = (
  photo: Photo,
  base?: PipelineSnapshot,
  checked?: WeakSet<object>,
): PipelineSnapshot => ({
  steps: share(photo.steps, base?.steps, checked),
  groups: share(photo.groups, base?.groups, checked),
  selection: photo.selection,
  ...(photo.area ? { area: share(photo.area, base?.area, checked) } : {}),
  ...share(keptOf(photo), keptOf(base ?? {}), checked),
});

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

/** The undo entry of what Auto Sync carried from an entry of a photo's. */
const syncedKey = (from: string, key: string) => `auto-sync:${from}:${key}`;

/** The same for a change wherever it is: on the photo it was made on, and those it was carried to. */
const changeOf = (photoId: string, { id, key }: HistoryEntry) =>
  key?.startsWith('auto-sync:') ? key : syncedKey(photoId, key ?? id);

const EMPTY_RESULTS: PhotoResults = { steps: {} };

/** Assets a photo uses: in its steps and channels, and in what its history and its snapshots bring back. */
export function photoAssets(state: PhotoState, photoId: string): Set<string> {
  const photo = state.photos[photoId];
  const { undo, redo, left } = historyOf(state, photoId);
  const entries = [...undo, ...redo, ...left.flatMap((each) => each.entries)];
  const all = new Set([
    ...(photo ? documentAssets(photo) : []),
    ...snapshotAssets(photo?.snapshots ?? []),
  ]);
  for (const { before, after } of entries) {
    for (const id of pastAssets(before)) all.add(id);
    for (const id of pastAssets(after)) all.add(id);
  }
  return all;
}

function releaseResults(results: PhotoResults | undefined, keep?: Set<string>) {
  if (!results) return;
  for (const [stepId, result] of Object.entries(results.steps)) {
    if (!keep?.has(stepId)) letGoOfUrl(result.thumbUrl);
  }
  if (keep) return;
  if (results.output) releaseImageAsset(results.output);
  for (const tile of results.tiles ?? []) releaseImageAsset(tile);
}

export const usePhotoStore = create<PhotoStore>()((set, get) => {
  /** Keeps only the results of steps that still exist. */
  const pruneResults = (photoId: string, steps: Step[]) => {
    const results = get().results[photoId];
    if (!results) return;
    const keep = new Set(steps.map((step) => step.id));
    if (Object.keys(results.steps).every((id) => keep.has(id))) return;
    releaseResults(results, keep);
    const kept: Record<string, StepResult> = {};
    for (const [id, result] of Object.entries(results.steps)) {
      if (keep.has(id)) kept[id] = result;
    }
    set((state) => ({
      results: { ...state.results, [photoId]: { ...results, steps: kept } },
    }));
  };

  /**
   * The other photos open in the window, in order: what a layer that
   * combines photos starts with, and who Auto Sync carries to. Not one
   * closed there, or here only because another reads it: nothing in sight
   * would say where its picture came from.
   */
  const othersOf = (photoId: string) =>
    get().tabs.filter((id) => id !== photoId);

  /**
   * Applies an edit (doc) to a photo: settles it, records it for
   * undo and recalculates. Returns the edit's result; undefined when there
   * was nothing to do.
   */
  const commit = <Result>(
    photoId: string,
    edit: Edit<Result> | null,
    /** Part of opening the photo (`openWith`), of the last edit (`keep`), or what Auto Sync carries here: it goes no further. */
    as: 'edit' | 'opening' | 'kept' | 'carried' = 'edit',
  ): Result | undefined => {
    const { photos, undoStack, redoStack } = get();
    const photo = photos[photoId];
    if (!photo || !edit) return undefined;
    keepEditAssets(edit.assets);
    // The latest copy in the history: the photo as it was, most often.
    // The copy after it finds the parts the edit kept already copied.
    const checked = new WeakSet<object>();
    const before = snapshotOf(
      photo,
      undoStack[photoId]?.at(-1)?.after ?? redoStack[photoId]?.at(-1)?.before,
      checked,
    );
    const updated: Photo = {
      ...photo,
      // What the edit leaves holds them, or they go.
      area: undefined,
      ...Object.fromEntries(KEPT.map((key) => [key, undefined])),
      // A crop that changes leaves the layers on their pixels.
      ...settleOn(photo, edit, photo.source),
      updatedAt: Date.now(),
    };
    const after = snapshotOf(updated, before, checked);
    // The resolution sizes a PDF output's pages, so it draws again too.
    const stepsSame = samePicture(after, before);
    // Nothing changed (a field re-sending its value on blur): no undo entry,
    // no recalculation.
    const drawnSame = sameData(after.drawn ?? [], before.drawn ?? []);
    if (
      stepsSame &&
      sameArea(after, before) &&
      sameKept(after, before) &&
      (as !== 'kept' || drawnSame)
    ) {
      if (after.selection !== before.selection || !drawnSame) {
        set((state) => ({
          photos: {
            ...state.photos,
            [photoId]: {
              ...photo,
              selection: updated.selection,
              // Asked for again on another picture: it is found there anew.
              drawn: updated.drawn,
            },
          },
        }));
      }
      return edit.result;
    }
    noteDrawnAsNow(photoId, before);
    // Drawn as it was: only the area, a guide or a swatch is another.
    if (stepsSame) noteDrawnWith(after, drawnWith(before) ?? []);
    const now = Date.now();
    if (as === 'opening') {
      const came = keepOpened(after, updated.createdAt);
      const opened: Photo = came.length
        ? { ...updated, snapshots: came }
        : updated;
      noteOpened(photoId, opened.updatedAt, true);
      set((state) => ({ photos: { ...state.photos, [photoId]: opened } }));
      if (!stepsSame) schedulePipeline(photoId);
      return edit.result;
    }
    if (as === 'kept') {
      // Another photo to whoever keeps it, edited no later than it was.
      const kept: Photo = { ...updated, updatedAt: photo.updatedAt + 1 };
      if (!editedSinceOpen(photoId)) {
        noteOpened(photoId, kept.updatedAt, true);
      }
      set((state) => {
        const { undo, redo, ...rest } = historyOf(state, photoId);
        const [last, next] = [undo.at(-1), redo.at(-1)];
        return {
          photos: { ...state.photos, [photoId]: kept },
          ...withHistory(state, photoId, {
            ...rest,
            undo: last ? [...undo.slice(0, -1), { ...last, after }] : undo,
            redo: next
              ? [...redo.slice(0, -1), { ...next, before: after }]
              : redo,
          }),
        };
      });
      if (stepsSame) return edit.result;
      noteAdded(photoId, photo.steps, kept.steps);
      schedulePipeline(photoId);
      return edit.result;
    }
    // A drag's edits are its own entry, whatever each is.
    const drag = dragOn(photoId);
    const key = drag?.key ?? edit.key;
    const mergeAnyTime = edit.mergeAnyTime || !!drag;
    const entryId = crypto.randomUUID();
    set((state) => {
      const history = historyOf(state, photoId);
      const last = history.undo.at(-1);
      const merge =
        key !== undefined &&
        last?.key === key &&
        // What was undone stands on it as it is.
        !history.redo.length &&
        (mergeAnyTime || now - last.at < MERGE_WINDOW_MS);
      return {
        photos: { ...state.photos, [photoId]: updated },
        ...withHistory(
          state,
          photoId,
          merge
            ? {
                ...history,
                undo: [
                  ...history.undo.slice(0, -1),
                  // More was done to it than what it asked.
                  { ...last, after, at: now, again: undefined },
                ],
              }
            : withEdit(history, {
                id: entryId,
                label: edit.label,
                before,
                after,
                key,
                at: now,
                ...(edit.again ? { again: edit.again } : {}),
              }),
        ),
      };
    });
    // Only the area changed: the picture is the same.
    if (stepsSame) return edit.result;
    noteAdded(photoId, photo.steps, updated.steps);
    pruneResults(photoId, updated.steps);
    schedulePipeline(
      photoId,
      !edit.live
        ? {}
        : waitsForModel(photo, updated)
          ? // A model over it runs anew for each picture: once, when it stops.
            { delay: EDIT_SETTLE_MS }
          : { delay: EDIT_DELAY_MS, settle: EDIT_SETTLE_MS },
    );
    if (as === 'edit') {
      carryOnto(photoId, photo, updated, {
        ...edit,
        // Undone here, it is found there by it.
        key: key ?? entryId,
        ...(mergeAnyTime ? { mergeAnyTime } : {}),
      });
    }
    return edit.result;
  };

  /**
   * The photos Auto Sync carries a change of this one to; none when it is
   * off, or of another photo.
   */
  const syncedWith = (photoId: string): string[] => {
    const sync = autoSync();
    if (!sync || (sync.from !== null && sync.from !== photoId)) return [];
    return [...new Set(sync.to ?? othersOf(photoId))].filter(
      (id) => id !== photoId,
    );
  };

  /**
   * Auto Sync: what an edit of its photo changed in the settings, made on
   * the others as each one's own edit (one undo; a slider drag merges
   * there as here), which goes no further.
   */
  const carryOnto = (
    photoId: string,
    before: Photo,
    after: Photo,
    edit: Edit<unknown>,
  ) => {
    const others = syncedWith(photoId);
    if (!others.length) return;
    const changes = carriedChanges(before, after, autoSync()?.parts);
    if (!changes.length) return;
    for (const id of others) {
      const target = get().photos[id];
      if (!target) continue;
      const made = carryChanges(target, changes, after.name);
      commit(
        id,
        made && {
          ...made,
          key:
            edit.key === undefined ? undefined : syncedKey(photoId, edit.key),
          mergeAnyTime: edit.mergeAnyTime,
          live: edit.live,
        },
        'carried',
      );
    }
  };

  /** Edits the photo as it is now. */
  const edit = <Result>(
    photoId: string,
    make: (photo: Photo, others: string[]) => Edit<Result> | null,
  ): Result | undefined => {
    const photo = get().photos[photoId];
    return photo ? commit(photoId, make(photo, othersOf(photoId))) : undefined;
  };

  const restore = (photoId: string, snapshot: PipelineSnapshot) => {
    const photo = get().photos[photoId];
    if (!photo) return;
    // Copies, so nothing done to the photo reaches the history; what is as
    // the photo has it stays the photo's own, and what was worked out of it
    // (a step's layers) is known still.
    const steps = share(snapshot.steps, photo.steps);
    const groups = share(snapshot.groups ?? {}, photo.groups);
    // What the same selection came to since goes on being that, on the same crops.
    const drawn =
      photo.drawn && !canvasChange(photo, snapshot, photo.source)
        ? drawnOf(snapshot, [
            ...(snapshot.drawn ?? []),
            ...picturesStill(photo, snapshot),
          ])
        : snapshot.drawn;
    set((state) => ({
      photos: {
        ...state.photos,
        [photoId]: {
          ...photo,
          steps,
          groups,
          selection: validSelection(snapshot.selection, steps, groups),
          area: snapshot.area && share(snapshot.area, photo.area),
          ...Object.fromEntries(KEPT.map((key) => [key, undefined])),
          ...share(keptOf({ ...snapshot, drawn }), keptOf(photo)),
          updatedAt: Date.now(),
        },
      },
    }));
    // Only what is selected on the picture goes back: the picture is the same.
    if (samePicture(photo, snapshot)) return;
    // What only the history had of it is the photo's again.
    void bringPast(photoId, pastAssets(snapshot));
    pruneResults(photoId, steps);
    schedulePipeline(photoId);
  };

  /** Photos restored from storage run their steps the first time they are opened. */
  const ensureComputed = (photoId: string) => {
    const { photos, results } = get();
    const photo = photos[photoId];
    if (!photo) return;
    const done = results[photoId];
    const missing =
      done?.output === undefined ||
      photo.steps.some((step) => !done.steps[step.id]);
    if (missing) schedulePipeline(photoId);
  };

  /** Waits until the photo's queued and running calculations are done. */
  const computed = (photoId: string) => {
    ensureComputed(photoId);
    flushPipeline(photoId);
    return new Promise<void>((resolve) => {
      const settled = (state: PhotoStore) =>
        !state.photos[photoId] || !state.computing[photoId];
      if (settled(get())) return resolve();
      const stop = usePhotoStore.subscribe((state) => {
        if (!settled(state)) return;
        stop();
        resolve();
      });
    });
  };

  /**
   * The photos it reads first (a merge, a collage): a change to one of them
   * recalculates this one only once its new result is in.
   */
  const computeWithRefs = async (
    photoId: string,
    seen: Set<string>,
  ): Promise<void> => {
    seen.add(photoId);
    const photo = get().photos[photoId];
    for (const refId of photo ? stepRefs(photo.steps) : []) {
      if (!seen.has(refId)) await computeWithRefs(refId, seen);
    }
    await computed(photoId);
  };

  /** Walks the history to `next`, however far, the picture drawn once: that of where it stops. */
  const walk = (photoId: string, next: History<HistoryEntry> | null) => {
    if (!next) return false;
    const undone = next.redo.at(-1);
    const back = next.undo.length < historyOf(get(), photoId).undo.length;
    // As one Undo after another would leave it, what was selected too.
    const at = (back && undone?.before) || next.undo.at(-1)?.after;
    if (!at) return false;
    set((state) => withHistory(state, photoId, next));
    restore(photoId, at);
    return true;
  };

  /** One step of the history: what it was called. */
  const travel = (photoId: string, direction: 'undo' | 'redo') => {
    const history = historyOf(get(), photoId);
    const entry = history[direction].at(-1);
    if (!entry) return null;
    const to = direction === 'undo' ? history.undo.at(-2)?.id : entry.id;
    walk(photoId, goneTo(history, to ?? null));
    // The same change on the others goes, or comes back, with it: one Undo.
    const change = changeOf(photoId, entry);
    for (const id of syncedWith(photoId)) {
      const theirs = historyOf(get(), id);
      const last = theirs[direction].at(-1);
      if (!last || changeOf(id, last) !== change) continue;
      const there = direction === 'undo' ? theirs.undo.at(-2)?.id : last.id;
      walk(id, goneTo(theirs, there ?? null));
    }
    return entry.label;
  };

  /** One photo's part of a drag undone: its own, or what Auto Sync carried. */
  const takeBackOn = (photoId: string, key: string, drag: Drag | null) => {
    const { photos } = get();
    const photo = photos[photoId];
    const history = historyOf(get(), photoId);
    const stack = history.undo;
    const first = stack.findIndex((entry) => entry.key === key);
    if (!photo || first < 0) return;
    const since = stack.slice(first);
    const mine = since.filter((entry) => entry.key === key);
    const others = since.filter((entry) => entry.key !== key);
    /** A document without what the drag changed in it, the last first. */
    const without = <Document extends PipelineSnapshot>(from: Document) => {
      let left = from;
      for (const { before, after } of [...mine].reverse()) {
        left = { ...left, ...replayChange(after, before, left) };
      }
      return left;
    };
    // Nothing else since: the history is as it was, what could be redone too.
    const asItWas =
      drag && !others.length && drag.undo.at(-1) === stack[first - 1];
    const left = others.length ? without(photo) : mine[0].before;
    const undo = [
      ...stack.slice(0, first),
      ...others.map((entry) => ({
        ...entry,
        before: without(entry.before),
        after: without(entry.after),
      })),
    ];
    set((state) =>
      withHistory(
        state,
        photoId,
        asItWas
          ? { ...history, undo: drag.undo, redo: drag.redo, left: drag.left }
          : asBefore({ ...history, undo }, mine[0].id),
      ),
    );
    restore(photoId, left);
  };

  return {
    photos: {},
    order: [],
    tabs: [],
    activeId: null,
    results: {},
    computing: {},
    status: {},
    progress: {},
    undoStack: {},
    redoStack: {},
    leftStack: {},
    historyCut: {},

    edit,

    keep: (photoId, make) => {
      const photo = get().photos[photoId];
      const made = photo && make(photo, othersOf(photoId));
      // A mask found further is no other picture to what is selected on it.
      if (made) commit(photoId, { drawn: photo.drawn, ...made }, 'kept');
    },
    openWith: (photoId, make) => {
      const photo = get().photos[photoId];
      return photo
        ? commit(photoId, make(photo, othersOf(photoId)), 'opening')
        : undefined;
    },

    addPhotos: (list, { open = true, histories } = {}) => {
      if (!list.length) return;
      const ids = list.map((photo) => photo.id);
      const target = ids[ids.length - 1];
      for (const photo of list) {
        if (!get().photos[photo.id]) noteOpened(photo.id, photo.updatedAt);
      }
      set((state) => {
        const photos = { ...state.photos };
        for (const photo of list) photos[photo.id] = photo;
        let past = state;
        for (const id of ids) {
          const history = histories?.get(id);
          if (history) past = { ...past, ...withHistory(past, id, history) };
        }
        return {
          ...(histories
            ? {
                undoStack: past.undoStack,
                redoStack: past.redoStack,
                leftStack: past.leftStack,
                historyCut: past.historyCut,
              }
            : {}),
          photos,
          order: [
            ...state.order,
            ...ids.filter((id) => !state.order.includes(id)),
          ],
          tabs: open
            ? [...state.tabs, ...ids.filter((id) => !state.tabs.includes(id))]
            : state.tabs,
          activeId: open === true ? target : state.activeId,
        };
      });
      if (open === true) ensureComputed(target);
    },

    removePhoto: (photoId) => {
      const { photos, results } = get();
      const photo = photos[photoId];
      if (!photo) return;
      // Auto Sync from a photo closed is off.
      if (autoSync()?.from === photoId) setAutoSync(null);
      cancelPipeline(photoId);
      releaseImageAsset(photo.source);
      if (photo.savedOutput) releaseImageAsset(photo.savedOutput);
      if (photo.firstLook?.owned) letGoOfUrl(photo.firstLook.url);
      releaseResults(results[photoId]);
      const used = photoAssets(get(), photoId);
      set((state) => {
        const tabs = state.tabs.filter((id) => id !== photoId);
        return {
          photos: omit(state.photos, photoId),
          order: state.order.filter((id) => id !== photoId),
          tabs,
          activeId:
            state.activeId === photoId ? (tabs.at(-1) ?? null) : state.activeId,
          results: omit(state.results, photoId),
          computing: omit(state.computing, photoId),
          status: omit(state.status, photoId),
          progress: omit(state.progress, photoId),
          undoStack: omit(state.undoStack, photoId),
          redoStack: omit(state.redoStack, photoId),
          leftStack: omit(state.leftStack, photoId),
          historyCut: omit(state.historyCut, photoId),
        };
      });
      // The last one left has none to go with.
      if (get().tabs.length < 2) setAutoSync(null);
      // Its assets go, unless another photo uses them too (a copy of it).
      letAssetsGo(used);
      // Photos that combined this one redraw without it.
      for (const other of Object.values(get().photos)) {
        if (stepRefs(other.steps).includes(photoId)) schedulePipeline(other.id);
      }
      forgetCameraData(photoId);
      forgetPhotoOrigin(photoId);
      forgetPast(photoId);
      forgetDrawnNow(photoId);
      forgetOpened(photoId);
      forgetDrawn(photoId);
      forgetHand(photoId);
    },

    renamePhoto: (photoId, name) => {
      // As long as given (RT-139; was cut at 120).
      const clean = name.trim();
      const photo = get().photos[photoId];
      if (!photo || !clean || clean === photo.name) return;
      set((state) => ({
        photos: {
          ...state.photos,
          [photoId]: { ...photo, name: clean, updatedAt: Date.now() },
        },
      }));
    },

    openPhoto: (photoId) => {
      set((state) => ({
        tabs: state.tabs.includes(photoId)
          ? state.tabs
          : [...state.tabs, photoId],
        activeId: photoId,
      }));
      ensureComputed(photoId);
    },

    closeTab: (photoId) =>
      set((state) => {
        const tabs = state.tabs.filter((id) => id !== photoId);
        return {
          tabs,
          activeId:
            state.activeId === photoId ? (tabs.at(-1) ?? null) : state.activeId,
        };
      }),

    showStart: () => set({ activeId: null }),

    select: (photoId, selection) =>
      set((state) => {
        const photo = state.photos[photoId];
        if (!photo) return {};
        return {
          photos: {
            ...state.photos,
            [photoId]: {
              ...photo,
              selection: validSelection(selection, photo.steps, photo.groups),
            },
          },
        };
      }),

    insertStep: (photoId, toolId, index, values, into) =>
      edit(photoId, (photo) =>
        insertStep(photo, {
          toolId,
          index,
          values,
          into,
          others: othersOf(photoId),
        }),
      ) ?? null,

    addBoard: (photoId, name, contents, values, parent) =>
      edit(photoId, (photo) =>
        addBoard(photo, {
          name,
          values,
          contents,
          others: othersOf(photoId),
          parent,
        }),
      ) ?? null,

    copySteps: (fromId, toIds) => {
      const from = get().photos[fromId];
      if (!from) return [];
      const copied: string[] = [];
      for (const photoId of toIds) {
        const onto = get().photos[photoId];
        if (photoId === fromId || !onto) continue;
        commit(photoId, copyAll(onto, from, from.name));
        copied.push(photoId);
      }
      return copied;
    },

    computePhoto: (photoId) => computeWithRefs(photoId, new Set()),

    renameGroup: (photoId, groupId, name) => {
      edit(photoId, (photo) => renameGroup(photo, groupId, name));
    },

    groupIntoBoard: (photoId, ids, name) => {
      edit(photoId, (photo) => groupIntoBoard(photo, ids, name));
    },

    moveIntoBoard: (photoId, id, into) => {
      edit(photoId, (photo) => moveIntoBoard(photo, id, into));
    },

    cloneGroup: (fromId, groupId, toId) => {
      const from = get().photos[fromId];
      if (!from) return;
      edit(toId, (photo) => cloneGroup(from, groupId, photo));
    },

    duplicate: (photoId, selection) => {
      edit(photoId, (photo) => duplicate(photo, selection));
    },

    toggleGroup: (photoId, groupId) => {
      edit(photoId, (photo) => toggleGroup(photo, groupId));
    },

    removeGroup: (photoId, groupId) => {
      edit(photoId, (photo) => removeGroup(photo, groupId));
    },

    ungroup: (photoId, groupId) => {
      edit(photoId, (photo) => ungroup(photo, groupId));
    },

    moveGroup: (photoId, groupId, direction) => {
      edit(photoId, (photo) => moveGroup(photo, groupId, direction));
    },

    moveGroupTo: (photoId, groupId, at) => {
      edit(photoId, (photo) => moveGroupTo(photo, groupId, at));
    },

    updateStepValues: (photoId, stepId, values) => {
      edit(photoId, (photo) => updateStepValues(photo, stepId, values));
    },

    editStepProp: (photoId, stepId, path, value, options) => {
      edit(photoId, (photo) =>
        editStepProp(photo, stepId, path, value, options),
      );
    },

    editStepProps: (photoId, stepId, edits) => {
      edit(photoId, (photo) => editStepProps(photo, stepId, edits));
    },

    moveStep: (photoId, from, to) => {
      edit(photoId, (photo) => moveStep(photo, from, to));
    },

    removeStep: (photoId, index) => {
      edit(photoId, (photo) => removeStep(photo, index));
    },

    toggleStep: (photoId, index) => {
      edit(photoId, (photo) => toggleStep(photo, index));
    },

    toggleLock: (photoId, target) => {
      edit(photoId, (photo) => toggleLock(photo, target));
    },

    noteLastEdit: (photoId, note) =>
      set((state) => {
        const stack = state.undoStack[photoId];
        const last = stack?.at(-1);
        if (!stack || !last) return {};
        return {
          undoStack: {
            ...state.undoStack,
            [photoId]: [
              ...stack.slice(0, -1),
              {
                ...last,
                // One alone is what it is; several, how many and whose.
                ...(note.by && (note.edits ?? 1) > 1
                  ? { label: changesBy(note.edits ?? 1, note.by) }
                  : {}),
                note: { ...last.note, ...note },
              },
            ],
          },
        };
      }),
    undo: (photoId) => travel(photoId, 'undo'),
    redo: (photoId) => travel(photoId, 'redo'),
    goTo: (photoId, entryId) =>
      walk(photoId, goneTo(historyOf(get(), photoId), entryId)),
    bringBack: (photoId, leftId) =>
      walk(photoId, broughtBack(historyOf(get(), photoId), leftId)),

    putHistory: (photoId, history) =>
      set((state) =>
        state.photos[photoId] ? withHistory(state, photoId, history) : state,
      ),

    startDrag: (photoId) => {
      const { undo, redo, left } = historyOf(get(), photoId);
      return { photoId, key: `drag:${crypto.randomUUID()}`, undo, redo, left };
    },

    takeBack: (drag) => {
      for (const id of Object.keys(get().undoStack)) {
        if (id === drag.photoId) takeBackOn(id, drag.key, drag);
        else takeBackOn(id, syncedKey(drag.photoId, drag.key), null);
      }
    },

    forgetEdit: (photoId, key) => takeBackOn(photoId, key, null),

    setStepResult: (photoId, stepId, result) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        const previous = results.steps[stepId];
        if (previous) letGoOfUrl(previous.thumbUrl);
        return {
          results: {
            ...state.results,
            [photoId]: {
              ...results,
              steps: { ...results.steps, [stepId]: result },
            },
          },
        };
      }),

    setStepResults: (photoId, steps, donePreviews) => {
      noteDrawn(photoId, Object.keys(steps));
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        for (const stepId of Object.keys(steps)) {
          const previous = results.steps[stepId];
          if (previous) letGoOfUrl(previous.thumbUrl);
        }
        let previews = results.previews;
        if (previews && donePreviews.some((id) => previews?.[id])) {
          previews = { ...previews };
          for (const id of donePreviews) delete previews[id];
        }
        return {
          results: {
            ...state.results,
            [photoId]: {
              ...results,
              steps: { ...results.steps, ...steps },
              ...(previews ? { previews } : {}),
            },
          },
        };
      });
    },

    setStepPreview: (photoId, stepId, preview) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        const previews = { ...results.previews };
        if (preview) previews[stepId] = preview;
        else delete previews[stepId];
        return {
          results: { ...state.results, [photoId]: { ...results, previews } },
        };
      }),

    setOutput: (photoId, output, note, tiles, document) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        if (results.output) releaseImageAsset(results.output);
        for (const tile of results.tiles ?? []) releaseImageAsset(tile);
        // Its own result is in: the first look has done its job.
        const photo = state.photos[photoId];
        const look = photo?.firstLook;
        if (look?.owned) letGoOfUrl(look.url);
        return {
          ...(photo && look
            ? {
                photos: {
                  ...state.photos,
                  [photoId]: { ...photo, firstLook: undefined },
                },
              }
            : {}),
          results: {
            ...state.results,
            [photoId]: {
              ...results,
              output,
              note,
              tiles,
              document,
              failed: undefined,
            },
          },
        };
      }),

    setUndrawn: (photoId, undrawn) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        // None before, none now, as most often: nothing to show again.
        if (!undrawn && !results.undrawn) return state;
        return {
          results: { ...state.results, [photoId]: { ...results, undrawn } },
        };
      }),

    setFailed: (photoId, failed) =>
      set((state) => ({
        results: {
          ...state.results,
          [photoId]: { ...(state.results[photoId] ?? EMPTY_RESULTS), failed },
        },
      })),

    setComputing: (photoId, computing) =>
      set((state) => ({
        computing: { ...state.computing, [photoId]: computing },
        status: computing ? state.status : omit(state.status, photoId),
        progress: computing ? state.progress : omit(state.progress, photoId),
      })),

    setStatus: (photoId, message) =>
      set((state) =>
        state.status[photoId] === message
          ? state
          : {
              status: { ...state.status, [photoId]: message },
              // A new thing said starts without the last one's count.
              progress: omit(state.progress, photoId),
            },
      ),

    clearProgress: (photoId) => {
      if (!get().progress[photoId]) return;
      set((state) => ({ progress: omit(state.progress, photoId) }));
    },

    setProgress: (photoId, progress) =>
      set((state) => {
        const { done, total, left, step } = state.progress[photoId] ?? {};
        const same =
          done === progress.done &&
          total === progress.total &&
          left === progress.left &&
          step === progress.step;
        return same
          ? state
          : { progress: { ...state.progress, [photoId]: progress } };
      }),
  };
});

/** Lets assets go that no open photo uses, and nothing holds. */
export function letAssetsGo(ids: Iterable<string>) {
  const left = new Set([...ids].filter((id) => !isAssetHeld(id)));
  if (!left.size) return;
  const state = usePhotoStore.getState();
  for (const photoId of state.order) {
    for (const id of photoAssets(state, photoId)) left.delete(id);
  }
  forgetAssets(left);
}
