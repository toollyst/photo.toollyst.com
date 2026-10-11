import type {
  DocumentReport,
  FormValues,
  Knobs,
  PresetStep,
} from '@photo/engine';
import {
  addBoard,
  appendTool,
  applySteps,
  cloneGroup,
  copySteps,
  duplicate,
  type Edit,
  editStepProp,
  editStepProps,
  groupIntoBoard,
  insertStep,
  type Making,
  makingAssets,
  moveGroup,
  moveGroupTo,
  moveStep,
  photoFields,
  removeGroup,
  removeStep,
  renameGroup,
  sameArea,
  sameSteps,
  setGroupStrength,
  setStepKnobs,
  settle,
  stepAssets,
  stepRefs,
  toggleGroup,
  toggleLock,
  toggleStep,
  ungroup,
  updateStepValues,
  validSelection,
} from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { create } from 'zustand';
import { type ImageAsset, releaseImageAsset } from '../../../shared/lib/image';

import { forgetAssets } from './assets';
import { forgetOpened, noteOpened } from './opened';
import { forgetPhotoOrigin } from './origins';
import { cancelPipeline, flushPipeline, schedulePipeline } from './pipeline';
import type {
  EditNote,
  HistoryEntry,
  Photo,
  PhotoResults,
  PipelineSnapshot,
  Selection,
  Step,
  StepGroup,
  StepPreview,
  StepResult,
} from './types';

const UNDO_LIMIT = 100;
/** Slider drags and typing on the same step merge into one undo entry. */
const MERGE_WINDOW_MS = 1500;
/** Edits are shown on the next frame, as a preview on large photos. */
const EDIT_DELAY_MS = 16;
/** After an edit stops for this long, the photo is computed at full size. */
const EDIT_SETTLE_MS = 250;

/** A tool to add to every photo opened while it is set, e.g. from a tool page. */
export type PendingTool = {
  toolId: string;
  values?: FormValues;
  /** Pins for the step, e.g. when it goes in as a one-step Quick recipe. */
  knobs?: Knobs;
  /** Puts the step in a group of its own, e.g. a Quick recipe. */
  group?: Pick<StepGroup, 'name' | 'presetId' | 'quick'>;
  /** Runs right after the step is added, with the photos that got it. */
  onApplied?: (photoIds: string[]) => void;
};

type PhotoState = {
  photos: Record<string, Photo>;
  /** Order in the Photos panel. */
  order: string[];
  /** Photos open as editor tabs. */
  tabs: string[];
  /** Active tab. `null` is the Start tab. */
  activeId: string | null;
  results: Record<string, PhotoResults>;
  computing: Record<string, boolean>;
  /** What a slow step is doing while the photo is computing, e.g. loading a model. */
  status: Record<string, string>;
  undoStack: Record<string, HistoryEntry[]>;
  redoStack: Record<string, HistoryEntry[]>;
  /** How a photo opened from a sample was made, for its replay. */
  makings: Record<string, Making>;
  pendingTool: PendingTool | null;
};

type PhotoActions = {
  /**
   * Applies an edit of the photo's document (an `Edit` from
   * `@photo/engine-director`), worked out from the photo as it is now and the
   * other open photos: settles it, records it for undo and recalculates.
   * Returns the edit's result; undefined when there was nothing to do. The
   * actions below are edits by name.
   */
  edit: <Result>(
    photoId: string,
    make: (photo: Photo, others: string[]) => Edit<Result> | null,
  ) => Result | undefined;
  /** Opened photos (`open`, the default) also get the pending tool, if any. */
  addPhotos: (photos: Photo[], options?: { open?: boolean }) => void;
  /** Sets or clears (`null`) the tool added to photos as they are opened. */
  setPendingTool: (
    toolId: string | null,
    options?: Omit<PendingTool, 'toolId'>,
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
   * mask, style). Selects the first content, or the board.
   */
  addBoard: (
    photoId: string,
    name: string,
    contents?: { toolId: string; values?: FormValues }[],
    values?: FormValues,
  ) => string | null;
  /**
   * Adds several steps at once, e.g. a preset, after the selected step (or at
   * the end). One undo removes them all. Unknown tools are skipped. A Quick
   * group (`group.quick`) replaces the photo's last one, in its place, or goes
   * last, and leaves the output selected. `under` puts them right on the
   * photo, under every layer (engine-director's `applySteps`).
   */
  applySteps: (
    photoId: string,
    steps: PresetStep[],
    label: string,
    options?: {
      group?: Pick<StepGroup, 'name' | 'presetId' | 'quick' | 'strength'>;
      under?: boolean;
    },
  ) => void;
  /**
   * Gives other photos a copy of this photo's steps, replacing theirs. Each
   * photo can undo it. Steps that combine photos (collages) stay put. Returns
   * the ids of the photos that got the steps.
   */
  copySteps: (fromId: string, toIds: string[]) => string[];
  /** Resolves once the photo's output is up to date, running its steps if needed. */
  computePhoto: (photoId: string) => Promise<void>;
  /** How much of its look a group gives, 0–100, e.g. Quick's Strength. */
  setGroupStrength: (
    photoId: string,
    groupId: string,
    strength: number,
  ) => void;
  /** Bypasses or turns on every step of a group. */
  toggleGroup: (photoId: string, groupId: string) => void;
  /** Names a group, e.g. a layer. Typing in a row merges into one undo. */
  renameGroup: (photoId: string, groupId: string, name: string) => void;
  /** Removes a group and all its steps. */
  removeGroup: (photoId: string, groupId: string) => void;
  /**
   * Keeps the steps and drops the group around them. A layer's things go
   * where the layer was (in its recipe, if it was in one); its own step goes.
   */
  ungroup: (photoId: string, groupId: string) => void;
  /**
   * Puts steps together on a new layer, where the topmost of them was (⌘G),
   * in their order. Steps already on a layer leave it.
   */
  groupIntoBoard: (photoId: string, stepIds: string[], name: string) => void;
  /**
   * Gives another photo a copy of a group as it is now, its layers and
   * settings included. A Quick group replaces that photo's own.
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
  /** Sets the settings of a step pinned for Quick view; none unpins them all. */
  setStepKnobs: (photoId: string, stepId: string, knobs: Knobs) => void;
  /** Sets one layer prop (`<layerId>.<prop>`), from canvas handles or the lab inspector. */
  /**
   * Quick edits of the same prop merge into one undo; `separate` keeps this
   * one on its own, e.g. a brush stroke.
   */
  editStepProp: (
    photoId: string,
    stepId: string,
    path: string,
    value: unknown,
    options?: { separate?: boolean },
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
  /** Locks or unlocks a step, or a whole group (a layer, a recipe). */
  toggleLock: (
    photoId: string,
    target: { stepId: string } | { groupId: string },
  ) => void;
  /** Notes who made the photo's last edit (an agent's tool and words). */
  noteLastEdit: (photoId: string, note: EditNote) => void;
  /** Keeps how the photo was made (a sample's); its assets stay while it is open. */
  keepMaking: (photoId: string, making: Making) => void;
  /** Returns the label of what was undone. */
  undo: (photoId: string) => string | null;
  redo: (photoId: string) => string | null;
  setStepResult: (photoId: string, stepId: string, result: StepResult) => void;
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
    tiles: ImageAsset[],
    document?: DocumentReport,
  ) => void;
  setOutputNote: (photoId: string, note: string) => void;
  setComputing: (photoId: string, computing: boolean) => void;
  /** Cleared when computing ends. */
  setStatus: (photoId: string, message: string) => void;
};

export type PhotoStore = PhotoState & PhotoActions;

const cloneSteps = (steps: Step[]): Step[] => structuredClone(steps);

const snapshotOf = (photo: Photo): PipelineSnapshot => ({
  steps: cloneSteps(photo.steps),
  groups: structuredClone(photo.groups),
  selection: photo.selection,
  ...(photo.area ? { area: structuredClone(photo.area) } : {}),
});

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

const EMPTY_RESULTS: PhotoResults = { steps: {} };

/** Assets a photo uses: in its steps, and in what undo and redo bring back. */
function assetsOf(state: PhotoState, photoId: string): Set<string> {
  const photo = state.photos[photoId];
  const entries = [
    ...(state.undoStack[photoId] ?? []),
    ...(state.redoStack[photoId] ?? []),
  ];
  const making = state.makings[photoId];
  return new Set([
    ...stepAssets([
      ...(photo?.steps ?? []),
      ...entries.flatMap((entry) => [
        ...entry.before.steps,
        ...entry.after.steps,
      ]),
    ]),
    ...(making ? makingAssets(making) : []),
  ]);
}

function releaseResults(results: PhotoResults | undefined, keep?: Set<string>) {
  if (!results) return;
  for (const [stepId, result] of Object.entries(results.steps)) {
    if (!keep?.has(stepId)) URL.revokeObjectURL(result.thumbUrl);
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

  /** The other open photos, in order: what a tool that combines photos starts with. */
  const othersOf = (photoId: string) =>
    get().order.filter((id) => id !== photoId);

  /**
   * Applies an edit (engine-director) to a photo: settles it, records it for
   * undo and recalculates. Returns the edit's result; undefined when there
   * was nothing to do.
   */
  const commit = <Result>(
    photoId: string,
    edit: Edit<Result> | null,
  ): Result | undefined => {
    const photo = get().photos[photoId];
    if (!photo || !edit) return undefined;
    const before = snapshotOf(photo);
    const { area, ...settled } = settle(photo, edit);
    const updated: Photo = {
      ...photo,
      ...settled,
      area,
      updatedAt: Date.now(),
    };
    const after = snapshotOf(updated);
    const stepsSame = sameSteps(after, before);
    // Nothing changed (a field re-sending its value on blur): no undo entry,
    // no recalculation.
    if (stepsSame && sameArea(after, before)) {
      if (after.selection !== before.selection) {
        set((state) => ({
          photos: {
            ...state.photos,
            [photoId]: { ...photo, selection: updated.selection },
          },
        }));
      }
      return edit.result;
    }
    const now = Date.now();
    set((state) => {
      const stack = state.undoStack[photoId] ?? [];
      const last = stack.at(-1);
      const merge =
        edit.key !== undefined &&
        last?.key === edit.key &&
        now - last.at < MERGE_WINDOW_MS;
      const undoStack = merge
        ? [...stack.slice(0, -1), { ...last, after, at: now }]
        : [
            ...stack,
            { label: edit.label, before, after, key: edit.key, at: now },
          ].slice(-UNDO_LIMIT);
      return {
        photos: { ...state.photos, [photoId]: updated },
        undoStack: { ...state.undoStack, [photoId]: undoStack },
        redoStack: { ...state.redoStack, [photoId]: [] },
      };
    });
    // Only the area changed: the picture is the same.
    if (stepsSame) return edit.result;
    pruneResults(photoId, updated.steps);
    schedulePipeline(
      photoId,
      edit.live ? { delay: EDIT_DELAY_MS, settle: EDIT_SETTLE_MS } : {},
    );
    return edit.result;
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
    const steps = cloneSteps(snapshot.steps);
    const groups = structuredClone(snapshot.groups ?? {});
    set((state) => ({
      photos: {
        ...state.photos,
        [photoId]: {
          ...photo,
          steps,
          groups,
          selection: validSelection(snapshot.selection, steps, groups),
          area: snapshot.area && structuredClone(snapshot.area),
          updatedAt: Date.now(),
        },
      },
    }));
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

  const travel = (photoId: string, direction: 'undo' | 'redo') => {
    const state = get();
    const from = direction === 'undo' ? state.undoStack : state.redoStack;
    const to = direction === 'undo' ? state.redoStack : state.undoStack;
    const stack = from[photoId] ?? [];
    const entry = stack.at(-1);
    if (!entry) return null;
    const fromKey = direction === 'undo' ? 'undoStack' : 'redoStack';
    const toKey = direction === 'undo' ? 'redoStack' : 'undoStack';
    set({
      [fromKey]: { ...from, [photoId]: stack.slice(0, -1) },
      [toKey]: { ...to, [photoId]: [...(to[photoId] ?? []), entry] },
    } as Partial<PhotoState>);
    restore(photoId, direction === 'undo' ? entry.before : entry.after);
    return entry.label;
  };

  return {
    photos: {},
    order: [],
    tabs: [],
    activeId: null,
    results: {},
    computing: {},
    status: {},
    undoStack: {},
    redoStack: {},
    makings: {},
    pendingTool: null,

    edit,

    addPhotos: (list, { open = true } = {}) => {
      if (!list.length) return;
      const ids = list.map((photo) => photo.id);
      // Read in the same tick as the photos arrive: the page that set it may
      // unmount as soon as a photo opens.
      const pending = open ? get().pendingTool : null;
      const tool = pending ? getTool(pending.toolId) : undefined;
      // A tool that combines photos goes on the first one only, with the rest
      // of the batch (then other open photos) filled in, in the order they
      // came: the pages of a PDF, the spots of a collage.
      const combines = tool ? photoFields(tool).length > 0 : false;
      const target = combines ? ids[0] : ids[ids.length - 1];
      const others = [
        ...ids.filter((id) => id !== target),
        ...get().order.filter((id) => !ids.includes(id)),
      ];
      const now = Date.now();
      for (const photo of list) {
        if (!get().photos[photo.id]) noteOpened(photo.id, photo.updatedAt);
      }
      const entries: Record<string, HistoryEntry> = {};
      const added = list.map((photo) => {
        if (!pending || !tool || (combines && photo.id !== target)) {
          return photo;
        }
        // A tool with companions comes as a group, if not in one already.
        const made = appendTool(photo, {
          toolId: tool.id,
          values: pending.values,
          knobs: pending.knobs,
          group: pending.group,
          others,
        });
        if (!made) return photo;
        const updated: Photo = {
          ...photo,
          steps: made.steps,
          ...(made.groups ? { groups: made.groups } : {}),
          selection: made.selection,
        };
        entries[photo.id] = {
          label: made.label,
          before: snapshotOf(photo),
          after: snapshotOf(updated),
          at: now,
        };
        return updated;
      });
      set((state) => {
        const photos = { ...state.photos };
        const undoStack = { ...state.undoStack };
        for (const photo of added) {
          photos[photo.id] = photo;
          const entry = entries[photo.id];
          if (entry)
            undoStack[photo.id] = [...(undoStack[photo.id] ?? []), entry];
        }
        return {
          undoStack,
          photos,
          order: [
            ...state.order,
            ...ids.filter((id) => !state.order.includes(id)),
          ],
          tabs: open
            ? [...state.tabs, ...ids.filter((id) => !state.tabs.includes(id))]
            : state.tabs,
          activeId: open ? target : state.activeId,
        };
      });
      if (tool) pending?.onApplied?.(combines ? [target] : ids);
      if (open) ensureComputed(target);
    },

    setPendingTool: (toolId, options) =>
      set({ pendingTool: toolId ? { toolId, ...options } : null }),

    removePhoto: (photoId) => {
      const { photos, results } = get();
      const photo = photos[photoId];
      if (!photo) return;
      cancelPipeline(photoId);
      releaseImageAsset(photo.source);
      if (photo.savedOutput) releaseImageAsset(photo.savedOutput);
      if (photo.firstLook?.owned) URL.revokeObjectURL(photo.firstLook.url);
      releaseResults(results[photoId]);
      const used = assetsOf(get(), photoId);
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
          undoStack: omit(state.undoStack, photoId),
          redoStack: omit(state.redoStack, photoId),
          makings: omit(state.makings, photoId),
        };
      });
      // Its assets go, unless another photo uses them too (a copy of it).
      if (used.size) {
        for (const other of get().order) {
          for (const id of assetsOf(get(), other)) used.delete(id);
        }
        forgetAssets(used);
      }
      // Photos that combined this one redraw without it.
      for (const other of Object.values(get().photos)) {
        if (stepRefs(other.steps).includes(photoId)) schedulePipeline(other.id);
      }
      forgetPhotoOrigin(photoId);
      forgetOpened(photoId);
    },

    renamePhoto: (photoId, name) => {
      const clean = name.trim().slice(0, 120);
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

    addBoard: (photoId, name, contents, values) =>
      edit(photoId, (photo) =>
        addBoard(photo, { name, values, contents, others: othersOf(photoId) }),
      ) ?? null,

    applySteps: (photoId, steps, label, options = {}) => {
      edit(photoId, (photo) =>
        applySteps(photo, {
          steps,
          label,
          group: options.group,
          under: options.under,
          others: othersOf(photoId),
        }),
      );
    },

    copySteps: (fromId, toIds) => {
      const from = get().photos[fromId];
      if (!from) return [];
      const copied: string[] = [];
      for (const photoId of toIds) {
        if (photoId === fromId || !get().photos[photoId]) continue;
        commit(photoId, copySteps(from, from.name));
        copied.push(photoId);
      }
      return copied;
    },

    computePhoto: (photoId) => computeWithRefs(photoId, new Set()),

    setGroupStrength: (photoId, groupId, strength) => {
      edit(photoId, (photo) => setGroupStrength(photo, groupId, strength));
    },

    renameGroup: (photoId, groupId, name) => {
      edit(photoId, (photo) => renameGroup(photo, groupId, name));
    },

    groupIntoBoard: (photoId, stepIds, name) => {
      edit(photoId, (photo) => groupIntoBoard(photo, stepIds, name));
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

    setStepKnobs: (photoId, stepId, knobs) => {
      edit(photoId, (photo) => setStepKnobs(photo, stepId, knobs));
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
              { ...last, note: { ...last.note, ...note } },
            ],
          },
        };
      }),
    keepMaking: (photoId, making) =>
      set((state) => ({ makings: { ...state.makings, [photoId]: making } })),
    undo: (photoId) => travel(photoId, 'undo'),
    redo: (photoId) => travel(photoId, 'redo'),

    setStepResult: (photoId, stepId, result) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        const previous = results.steps[stepId];
        if (previous) URL.revokeObjectURL(previous.thumbUrl);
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
        if (look?.owned) URL.revokeObjectURL(look.url);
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
            [photoId]: { ...results, output, note, tiles, document },
          },
        };
      }),

    setOutputNote: (photoId, note) =>
      set((state) => ({
        results: {
          ...state.results,
          [photoId]: { ...(state.results[photoId] ?? EMPTY_RESULTS), note },
        },
      })),

    setComputing: (photoId, computing) =>
      set((state) => ({
        computing: { ...state.computing, [photoId]: computing },
        status: computing ? state.status : omit(state.status, photoId),
      })),

    setStatus: (photoId, message) =>
      set((state) => ({ status: { ...state.status, [photoId]: message } })),
  };
});
