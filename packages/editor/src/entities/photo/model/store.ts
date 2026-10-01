import {
  type AnyTool,
  type DocumentReport,
  defaultValues,
  editRequest,
  type FormValues,
  fieldSpec,
  type Knobs,
  type PresetStep,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { create } from 'zustand';
import { type ImageAsset, releaseImageAsset } from '../../../shared/lib/image';

import {
  cancelPipeline,
  flushPipeline,
  schedulePipeline,
  stepRefs,
} from './pipeline';
import {
  BOARD_TOOL,
  boardsFirst,
  groupSpan,
  inGroup,
  insertionIndex,
  inZoneOrder,
  outerGroupId,
  selectedBoard,
  stepRows,
  stepZone,
} from './selectors';
import type {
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
  pendingTool: PendingTool | null;
};

type PhotoActions = {
  /** Opened photos (`open`, the default) also get the pending tool, if any. */
  addPhotos: (photos: Photo[], options?: { open?: boolean }) => void;
  /** Sets or clears (`null`) the tool added to photos as they are opened. */
  setPendingTool: (
    toolId: string | null,
    options?: Omit<PendingTool, 'toolId'>,
  ) => void;
  removePhoto: (photoId: string) => void;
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
   * in, with `contents` drawn on it. Selects the first content, or the board.
   */
  addBoard: (
    photoId: string,
    name: string,
    contents?: { toolId: string; values?: FormValues }[],
  ) => string | null;
  /**
   * Adds several steps at once, e.g. a preset, after the selected step (or at
   * the end). One undo removes them all. Unknown tools are skipped. A Quick
   * group (`group.quick`) replaces the photo's last one, in its place, or goes
   * last, and leaves the output selected.
   */
  applySteps: (
    photoId: string,
    steps: PresetStep[],
    label: string,
    options?: {
      group?: Pick<StepGroup, 'name' | 'presetId' | 'quick' | 'strength'>;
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
});

/** Groups that still have steps, and the groups holding them; empty ones go. */
function liveGroups(
  groups: Record<string, StepGroup>,
  steps: Step[],
): Record<string, StepGroup> {
  const used = new Set(steps.map((step) => step.groupId));
  for (const id of [...used]) {
    const parent = id ? groups[id]?.parentId : undefined;
    if (parent) used.add(parent);
  }
  return Object.fromEntries(
    Object.entries(groups).filter(([id]) => used.has(id)),
  );
}

/**
 * Moves an insert position out of the middle of a group, to the group's end
 * when moving down or its start when moving up, so groups stay together.
 */
function landing(
  steps: Step[],
  at: number,
  down: boolean,
  groups: Record<string, StepGroup> = {},
): number {
  // A layer inside a recipe counts as the recipe: never split it either.
  const outer = (step: Step | undefined) => outerGroupId(groups, step);
  const groupId = outer(steps[at - 1]);
  if (!groupId || outer(steps[at]) !== groupId) return at;
  let edge = at;
  if (down) while (outer(steps[edge]) === groupId) edge++;
  else while (outer(steps[edge - 1]) === groupId) edge--;
  return edge;
}

const toolName = (toolId: string) => getTool(toolId)?.name ?? 'step';

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

const EMPTY_RESULTS: PhotoResults = { steps: {} };

/** Keys of a tool's fields that pick other photos, e.g. a collage's photos. */
const photoFields = (tool: AnyTool) =>
  Object.keys(tool.fields).filter(
    (key) => fieldSpec(tool, key).type === 'photos',
  );

/** A new step's form, with empty photo pickers filled from `candidates` in order. */
function initialValues(
  tool: AnyTool,
  values: FormValues | undefined,
  candidates: string[],
): FormValues {
  const form = { ...defaultValues(tool), ...values };
  for (const key of photoFields(tool)) {
    const spec = fieldSpec(tool, key);
    const current = form[key];
    if (spec.type === 'photos' && Array.isArray(current) && !current.length) {
      form[key] = candidates.slice(0, spec.max);
    }
  }
  return form;
}

/**
 * A tool's step, then a step for each of its companions (layers it adds as
 * steps of their own, e.g. a date stamp), ready to add. The first is the tool's.
 */
function toolSteps(
  tool: AnyTool,
  values: FormValues | undefined,
  knobs: Knobs | undefined,
  others: string[],
  groupId?: string,
): Step[] {
  const make = (
    of: AnyTool,
    given: FormValues | undefined,
    pins: Knobs | undefined,
  ): Step => ({
    id: crypto.randomUUID(),
    toolId: of.id,
    values: initialValues(of, given, others),
    enabled: true,
    ...(groupId ? { groupId } : {}),
    ...(pins ? { knobs: structuredClone(pins) } : {}),
  });
  const companions = (tool.companions?.() ?? []).flatMap((companion) => {
    const of = getTool(companion.toolId);
    return of ? [make(of, companion.values, companion.knobs)] : [];
  });
  return [make(tool, values, knobs), ...companions];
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

function validSelection(
  selection: Selection,
  steps: Step[],
  groups: Record<string, StepGroup>,
): Selection {
  if (
    selection.kind === 'step' &&
    !steps.some((step) => step.id === selection.stepId)
  ) {
    return { kind: 'output' };
  }
  if (
    selection.kind === 'group' &&
    !(
      groups[selection.groupId] &&
      steps.some((step) => step.groupId === selection.groupId)
    )
  ) {
    return { kind: 'output' };
  }
  return selection;
}

type Recipe = (photo: Photo) => {
  steps: Step[];
  selection: Selection;
  /** Leave out to keep the photo's groups. */
  groups?: Record<string, StepGroup>;
};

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

  /** Applies a pipeline change, records it for undo and recalculates. */
  const change = (
    photoId: string,
    label: string,
    recipe: Recipe,
    options: { key?: string; delay?: number; settle?: number } = {},
  ) => {
    const photo = get().photos[photoId];
    if (!photo) return;
    const before = snapshotOf(photo);
    const made = recipe(photo);
    const { selection, groups: next } = made;
    // Canvas operations first, export settings last, wherever a step was put.
    const steps = boardsFirst(inZoneOrder(made.steps), next ?? photo.groups);
    const groups = liveGroups(next ?? photo.groups, steps);
    const updated: Photo = {
      ...photo,
      steps,
      groups,
      selection: validSelection(selection, steps, groups),
      updatedAt: Date.now(),
    };
    const after = snapshotOf(updated);
    // Nothing changed (a field re-sending its value on blur): no undo entry,
    // no recalculation.
    if (
      stableStringify(after.steps) === stableStringify(before.steps) &&
      stableStringify(after.groups) === stableStringify(before.groups)
    ) {
      if (after.selection !== before.selection) {
        set((state) => ({
          photos: {
            ...state.photos,
            [photoId]: { ...photo, selection: updated.selection },
          },
        }));
      }
      return;
    }
    const now = Date.now();
    set((state) => {
      const stack = state.undoStack[photoId] ?? [];
      const last = stack.at(-1);
      const merge =
        options.key !== undefined &&
        last?.key === options.key &&
        now - last.at < MERGE_WINDOW_MS;
      const undoStack = merge
        ? [...stack.slice(0, -1), { ...last, after, at: now }]
        : [...stack, { label, before, after, key: options.key, at: now }].slice(
            -UNDO_LIMIT,
          );
      return {
        photos: { ...state.photos, [photoId]: updated },
        undoStack: { ...state.undoStack, [photoId]: undoStack },
        redoStack: { ...state.redoStack, [photoId]: [] },
      };
    });
    pruneResults(photoId, steps);
    schedulePipeline(photoId, {
      delay: options.delay,
      settle: options.settle,
    });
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
    pendingTool: null,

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
      const entries: Record<string, HistoryEntry> = {};
      const added = list.map((photo) => {
        if (!tool || (combines && photo.id !== target)) return photo;
        // A tool with companions comes as a group, if not in one already.
        const group: StepGroup | undefined = pending?.group
          ? { id: crypto.randomUUID(), enabled: true, ...pending.group }
          : tool.companions
            ? {
                id: crypto.randomUUID(),
                enabled: true,
                name: tool.name,
                toolId: tool.id,
              }
            : undefined;
        const steps = toolSteps(
          tool,
          pending?.values,
          pending?.knobs,
          others,
          group?.id,
        );
        const step = steps[0];
        const updated: Photo = {
          ...photo,
          steps: [...photo.steps, ...steps],
          ...(group ? { groups: { ...photo.groups, [group.id]: group } } : {}),
          // A Quick recipe shows its result, like one picked in Quick.
          selection: group?.quick
            ? { kind: 'output' }
            : { kind: 'step', stepId: step.id },
        };
        entries[photo.id] = {
          label: `Add ${tool.name}`,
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
      releaseResults(results[photoId]);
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
        };
      });
      // Photos that combined this one redraw without it.
      for (const other of Object.values(get().photos)) {
        if (stepRefs(other.steps).includes(photoId)) schedulePipeline(other.id);
      }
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

    insertStep: (photoId, toolId, index, values, into) => {
      const tool = getTool(toolId);
      if (!tool || !get().photos[photoId]) return null;
      const others = get().order.filter((id) => id !== photoId);
      let added: Step[] = [];
      change(photoId, `Add ${tool.name}`, (photo) => {
        const at = Math.max(0, Math.min(index, photo.steps.length));
        const steps = [...photo.steps];
        // Inside a group, or right after a selected step of one, it joins that group.
        const previous = steps[at - 1];
        const selected =
          photo.selection.kind === 'step' &&
          photo.selection.stepId === previous?.id;
        // Only a layer joins: canvas and export steps go to their own zone.
        const joined =
          into && stepZone({ toolId }) === 'layer'
            ? into
            : previous?.groupId &&
                stepZone(previous) === 'layer' &&
                stepZone({ toolId }) === 'layer' &&
                (steps[at]?.groupId === previous.groupId || selected)
              ? previous.groupId
              : undefined;
        // A selected tool on its own is a layer too (an adjustment layer):
        // another tool goes on it, so both become one layer of tools.
        const host = previous?.groupId
          ? photo.groups[previous.groupId]
          : undefined;
        const board = getTool(BOARD_TOOL);
        const wrap =
          selected &&
          !into &&
          board &&
          previous.toolId !== BOARD_TOOL &&
          stepZone(previous) === 'layer' &&
          stepZone({ toolId }) === 'layer' &&
          !host?.board &&
          !host?.toolId
            ? crypto.randomUUID()
            : undefined;
        if (wrap && board) {
          const own = toolSteps(board, undefined, undefined, others, wrap);
          steps.splice(at - 1, 1, ...own, { ...previous, groupId: wrap });
          added = toolSteps(tool, values, undefined, others, wrap);
          steps.splice(at + own.length, 0, ...added);
          return {
            steps,
            selection: { kind: 'step', stepId: added[0].id },
            groups: {
              ...photo.groups,
              [wrap]: {
                id: wrap,
                enabled: true,
                name: getTool(previous.toolId)?.name ?? tool.name,
                board: true,
                adjusts: true,
                ...(host ? { parentId: host.id } : {}),
              },
            },
          };
        }
        // A tool with companions comes as a group of its own, named for it.
        const own =
          !joined && tool.companions ? crypto.randomUUID() : undefined;
        added = toolSteps(tool, values, undefined, others, joined ?? own);
        steps.splice(at, 0, ...added);
        return {
          steps,
          selection: { kind: 'step', stepId: added[0].id },
          ...(own
            ? {
                groups: {
                  ...photo.groups,
                  [own]: {
                    id: own,
                    enabled: true,
                    name: tool.name,
                    toolId: tool.id,
                  },
                },
              }
            : {}),
        };
      });
      return added[0]?.id ?? null;
    },

    addBoard: (photoId, name, contents = []) => {
      const board = getTool(BOARD_TOOL);
      if (!board || !get().photos[photoId]) return null;
      const others = get().order.filter((id) => id !== photoId);
      const groupId = crypto.randomUUID();
      let selected: string | null = null;
      change(photoId, `Add ${name}`, (photo) => {
        const steps = [...photo.steps];
        // Above the selection; above the whole board when it is on one.
        const around = selectedBoard(photo);
        const span = around ? groupSpan(photo, around.id) : null;
        const at = span
          ? span.end + 1
          : landing(steps, insertionIndex(photo), true, photo.groups);
        const added = [
          ...toolSteps(board, undefined, undefined, others, groupId),
          ...contents.flatMap(({ toolId, values }) => {
            const tool = getTool(toolId);
            return tool
              ? toolSteps(tool, values, undefined, others, groupId)
              : [];
          }),
        ];
        steps.splice(at, 0, ...added);
        selected = (added[1] ?? added[0]).id;
        return {
          steps,
          groups: {
            ...photo.groups,
            [groupId]: { id: groupId, name, enabled: true, board: true },
          },
          selection: { kind: 'step', stepId: selected },
        };
      });
      return selected;
    },

    applySteps: (photoId, list, label, options = {}) => {
      if (!get().photos[photoId]) return;
      const others = get().order.filter((id) => id !== photoId);
      const groupId = options.group ? crypto.randomUUID() : undefined;
      // Layers (boards) the steps name, inside the recipe's group.
      const boards = new Map<string, string>();
      const added: Step[] = list.flatMap(({ toolId, values, knobs, board }) => {
        const tool = getTool(toolId);
        if (!tool) return [];
        let target: string | undefined = groupId;
        if (board) {
          target = boards.get(board) ?? crypto.randomUUID();
          boards.set(board, target);
        }
        return toolSteps(tool, values, knobs, others, target);
      });
      if (!added.length) return;
      // Every layer has its own step first, holding its settings.
      const own = getTool(BOARD_TOOL);
      for (const id of boards.values()) {
        const first = added.findIndex((step) => step.groupId === id);
        if (own && added[first]?.toolId !== BOARD_TOOL) {
          added.splice(
            first,
            0,
            ...toolSteps(own, undefined, undefined, others, id),
          );
        }
      }
      const boardGroups: Record<string, StepGroup> = Object.fromEntries(
        [...boards].map(([name, id]) => [
          id,
          {
            id,
            name,
            enabled: true,
            board: true,
            ...(groupId ? { parentId: groupId } : {}),
          },
        ]),
      );
      change(photoId, label, (photo) => {
        const steps = [...photo.steps];
        // A Quick group takes the place of the one before it, or goes last.
        const quick = options.group?.quick
          ? Object.values(photo.groups).find((group) => group.quick)
          : undefined;
        let at = landing(steps, insertionIndex(photo), true, photo.groups);
        let kept = steps;
        if (options.group?.quick) {
          // Its layers may sit apart from its canvas and export steps.
          // With the layers on it.
          const member = (s: Step) =>
            !!quick && inGroup(photo.groups, s, quick.id);
          const first = steps.findIndex(
            (s) => member(s) && stepZone(s) === 'layer',
          );
          kept = steps.filter((s) => !member(s));
          at =
            first >= 0
              ? first - steps.slice(0, first).filter(member).length
              : kept.length;
        }
        kept.splice(at, 0, ...added);
        if (!groupId || !options.group) {
          return {
            steps: kept,
            groups: { ...photo.groups, ...boardGroups },
            selection: { kind: 'output' },
          };
        }
        return {
          steps: kept,
          groups: {
            ...photo.groups,
            ...boardGroups,
            [groupId]: { id: groupId, enabled: true, ...options.group },
          },
          selection: options.group.quick
            ? { kind: 'output' }
            : { kind: 'group', groupId },
        };
      });
    },

    copySteps: (fromId, toIds) => {
      const from = get().photos[fromId];
      if (!from) return [];
      const copied: string[] = [];
      for (const photoId of toIds) {
        if (photoId === fromId || !get().photos[photoId]) continue;
        const groupIds = new Map<string, string>();
        const steps = from.steps.flatMap((step): Step[] => {
          const tool = getTool(step.toolId);
          if (tool && photoFields(tool).length) return [];
          const { groupId: oldGroup, ...rest } = structuredClone(step);
          const copy: Step = { ...rest, id: crypto.randomUUID() };
          if (oldGroup && from.groups[oldGroup]) {
            if (!groupIds.has(oldGroup)) {
              groupIds.set(oldGroup, crypto.randomUUID());
            }
            copy.groupId = groupIds.get(oldGroup);
          }
          return [copy];
        });
        // The groups holding those groups too, e.g. the recipe of a layer.
        for (const oldGroup of [...groupIds.keys()]) {
          const parent = from.groups[oldGroup]?.parentId;
          if (parent && !groupIds.has(parent)) {
            groupIds.set(parent, crypto.randomUUID());
          }
        }
        const groups = Object.fromEntries(
          [...groupIds].map(([oldGroup, id]) => {
            const group = { ...from.groups[oldGroup], id };
            if (group.parentId) group.parentId = groupIds.get(group.parentId);
            return [id, group];
          }),
        );
        change(photoId, `Copy steps from ${from.name}`, () => ({
          steps,
          groups,
          selection: { kind: 'output' },
        }));
        copied.push(photoId);
      }
      return copied;
    },

    computePhoto: (photoId) => {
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
    },

    setGroupStrength: (photoId, groupId, strength) => {
      const group = get().photos[photoId]?.groups[groupId];
      if (!group) return;
      const value = Math.max(0, Math.min(100, Math.round(strength)));
      change(
        photoId,
        `${group.name} strength`,
        (photo) => ({
          steps: photo.steps,
          selection: photo.selection,
          groups: {
            ...photo.groups,
            [groupId]: { ...group, strength: value },
          },
        }),
        {
          key: `strength:${groupId}`,
          delay: EDIT_DELAY_MS,
          settle: EDIT_SETTLE_MS,
        },
      );
    },

    renameGroup: (photoId, groupId, name) => {
      const group = get().photos[photoId]?.groups[groupId];
      const clean = name.slice(0, 80);
      if (!group || group.name === clean) return;
      change(
        photoId,
        `Rename ${group.name}`,
        (photo) => ({
          steps: photo.steps,
          groups: { ...photo.groups, [groupId]: { ...group, name: clean } },
          selection: photo.selection,
        }),
        { key: `name:${groupId}` },
      );
    },

    groupIntoBoard: (photoId, stepIds, name) => {
      const board = getTool(BOARD_TOOL);
      const photo = get().photos[photoId];
      if (!board || !photo) return;
      const picked = new Set(
        photo.steps
          .filter(
            (step) =>
              stepIds.includes(step.id) &&
              step.toolId !== BOARD_TOOL &&
              stepZone(step) === 'layer',
          )
          .map((step) => step.id),
      );
      if (!picked.size) return;
      const first = photo.steps.find((step) => picked.has(step.id));
      // One step already alone on a layer: that layer is the group.
      if (
        picked.size === 1 &&
        first?.groupId &&
        photo.groups[first.groupId]?.board
      ) {
        return;
      }
      const groupId = crypto.randomUUID();
      // Inside a recipe when they all were.
      const parents = new Set(
        photo.steps
          .filter((step) => picked.has(step.id))
          .map((step) => outerGroupId(photo.groups, step)),
      );
      const [parentId] = parents.size === 1 ? [...parents] : [undefined];
      change(photoId, `Group into ${name}`, (p) => {
        const moving = p.steps.filter((step) => picked.has(step.id));
        const last = p.steps.findLastIndex((step) => picked.has(step.id));
        const own = toolSteps(board, undefined, undefined, [], groupId);
        const steps = p.steps.flatMap((step, index) => {
          if (index === last) {
            return [...own, ...moving.map((s) => ({ ...s, groupId }))];
          }
          return picked.has(step.id) ? [] : [step];
        });
        return {
          steps,
          groups: {
            ...p.groups,
            [groupId]: {
              id: groupId,
              name,
              enabled: true,
              board: true,
              ...(parentId && parentId !== groupId ? { parentId } : {}),
            },
          },
          selection: { kind: 'step', stepId: own[0].id },
        };
      });
    },

    cloneGroup: (fromId, groupId, toId) => {
      const from = get().photos[fromId];
      const group = from?.groups[groupId];
      if (!from || !group || !get().photos[toId]) return;
      const ids = new Map<string, string>([[groupId, crypto.randomUUID()]]);
      for (const inner of Object.values(from.groups)) {
        if (inner.parentId === groupId) ids.set(inner.id, crypto.randomUUID());
      }
      const copies: Step[] = from.steps
        .filter((step) => inGroup(from.groups, step, groupId))
        .map((step) => ({
          ...structuredClone(step),
          id: crypto.randomUUID(),
          groupId: ids.get(step.groupId ?? ''),
        }));
      const groups: Record<string, StepGroup> = {};
      for (const [oldId, id] of ids) {
        const source = from.groups[oldId];
        groups[id] = {
          ...source,
          id,
          ...(source.parentId ? { parentId: ids.get(source.parentId) } : {}),
        };
      }
      change(toId, `Apply ${group.name}`, (photo) => {
        const quick = group.quick
          ? Object.values(photo.groups).find((g) => g.quick)
          : undefined;
        const steps = photo.steps.filter(
          (step) => !quick || !inGroup(photo.groups, step, quick.id),
        );
        return {
          steps: [...steps, ...copies],
          groups: { ...photo.groups, ...groups },
          selection: { kind: 'output' },
        };
      });
    },

    duplicate: (photoId, selection) => {
      const photo = get().photos[photoId];
      if (!photo) return;
      const fresh = (step: Step, groupId?: string): Step => {
        const { groupId: _, ...rest } = structuredClone(step);
        return {
          ...rest,
          id: crypto.randomUUID(),
          ...(groupId ? { groupId } : {}),
        };
      };
      if (selection.kind === 'step') {
        const index = photo.steps.findIndex((s) => s.id === selection.stepId);
        const step = photo.steps[index];
        if (!step) return;
        // A layer's own step stands for the layer: copy the whole layer.
        if (step.toolId === BOARD_TOOL && step.groupId) {
          get().duplicate(photoId, { kind: 'group', groupId: step.groupId });
          return;
        }
        change(photoId, `Duplicate ${toolName(step.toolId)}`, (p) => {
          const copy = fresh(step, step.groupId);
          const steps = [...p.steps];
          steps.splice(index + 1, 0, copy);
          return { steps, selection: { kind: 'step', stepId: copy.id } };
        });
        return;
      }
      if (selection.kind !== 'group') return;
      const group = photo.groups[selection.groupId];
      if (!group) return;
      change(photoId, `Duplicate ${group.name}`, (p) => {
        // New ids for the group and any layers inside it.
        const ids = new Map<string, string>([[group.id, crypto.randomUUID()]]);
        for (const inner of Object.values(p.groups)) {
          if (inner.parentId === group.id)
            ids.set(inner.id, crypto.randomUUID());
        }
        const members = p.steps.filter((s) => inGroup(p.groups, s, group.id));
        const copies = members.map((s) => fresh(s, ids.get(s.groupId ?? '')));
        const last = p.steps.findLastIndex((s) =>
          inGroup(p.groups, s, group.id),
        );
        const steps = [...p.steps];
        steps.splice(last + 1, 0, ...copies);
        const groups = { ...p.groups };
        for (const [oldId, id] of ids) {
          const source = p.groups[oldId];
          groups[id] = {
            ...source,
            id,
            name: oldId === group.id ? `${source.name} copy` : source.name,
            ...(source.parentId
              ? { parentId: ids.get(source.parentId) ?? source.parentId }
              : {}),
          };
        }
        const own = copies.find((s) => s.toolId === BOARD_TOOL);
        return {
          steps,
          groups,
          selection:
            group.board && own
              ? { kind: 'step', stepId: own.id }
              : { kind: 'group', groupId: ids.get(group.id) as string },
        };
      });
    },

    toggleGroup: (photoId, groupId) => {
      const group = get().photos[photoId]?.groups[groupId];
      if (!group) return;
      change(
        photoId,
        `${group.enabled ? 'Hide' : 'Show'} ${group.name}`,
        (photo) => ({
          steps: photo.steps,
          selection: photo.selection,
          groups: {
            ...photo.groups,
            [groupId]: { ...group, enabled: !group.enabled },
          },
        }),
      );
    },

    removeGroup: (photoId, groupId) => {
      const group = get().photos[photoId]?.groups[groupId];
      if (!group) return;
      change(photoId, `Remove ${group.name}`, (photo) => ({
        // With the layers on it.
        steps: photo.steps.filter(
          (step) => !inGroup(photo.groups, step, groupId),
        ),
        selection: photo.selection,
      }));
    },

    ungroup: (photoId, groupId) => {
      const group = get().photos[photoId]?.groups[groupId];
      if (!group) return;
      if (group.board) {
        change(photoId, `Ungroup ${group.name}`, (photo) => {
          const items = photo.steps.filter(
            (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
          );
          return {
            steps: photo.steps.flatMap((step): Step[] => {
              if (step.groupId !== groupId) return [step];
              if (step.toolId === BOARD_TOOL) return [];
              const { groupId: _, ...rest } = step;
              return [
                group.parentId ? { ...rest, groupId: group.parentId } : rest,
              ];
            }),
            selection: items[0]
              ? { kind: 'step', stepId: items.at(-1)?.id ?? items[0].id }
              : { kind: 'output' },
          };
        });
        return;
      }
      change(photoId, `Ungroup ${group.name}`, (photo) => {
        const first = photo.steps.find((step) => step.groupId === groupId);
        return {
          steps: photo.steps.map((step) => {
            if (step.groupId !== groupId) return step;
            const { groupId: _, ...rest } = step;
            return rest;
          }),
          // Its layers stay layers, no longer in it.
          groups: Object.fromEntries(
            Object.entries(photo.groups).map(([id, inner]) => {
              if (inner.parentId !== groupId) return [id, inner];
              const { parentId: _, ...rest } = inner;
              return [id, rest];
            }),
          ),
          selection:
            photo.selection.kind === 'group' && first
              ? { kind: 'step', stepId: first.id }
              : photo.selection,
        };
      });
    },

    moveGroup: (photoId, groupId, direction) => {
      const photo = get().photos[photoId];
      const group = photo?.groups[groupId];
      if (!photo || !group) return;
      const rows = stepRows(photo);
      const from = rows.findIndex(
        (row) => row.kind === 'group' && row.group.id === groupId,
      );
      const to = from + direction;
      if (from < 0 || to < 0 || to >= rows.length) return;
      change(photoId, `Move ${group.name}`, (p) => {
        const next = [...rows];
        [next[from], next[to]] = [next[to], next[from]];
        return {
          steps: next.flatMap((row) =>
            row.kind === 'step'
              ? [row.step]
              : p.steps.slice(row.start, row.end + 1),
          ),
          selection: p.selection,
        };
      });
    },

    moveGroupTo: (photoId, groupId, at) => {
      const photo = get().photos[photoId];
      const group = photo?.groups[groupId];
      const span = photo ? groupSpan(photo, groupId) : null;
      if (!photo || !group || !span) return;
      if (at >= span.start && at <= span.end + 1) return;
      change(photoId, `Move ${group.name}`, (p) => {
        // Every member moves; canvas and export ones go back to their zones.
        const block = p.steps.filter((step) =>
          inGroup(p.groups, step, groupId),
        );
        const rest = p.steps.filter(
          (step) => !inGroup(p.groups, step, groupId),
        );
        const down = at > span.end;
        const before = p.steps
          .slice(0, at)
          .filter((step) => inGroup(p.groups, step, groupId)).length;
        const target = landing(rest, at - before, down, p.groups);
        rest.splice(target, 0, ...block);
        return { steps: rest, selection: p.selection };
      });
    },

    updateStepValues: (photoId, stepId, values) => {
      const step = get().photos[photoId]?.steps.find((s) => s.id === stepId);
      if (!step) return;
      change(
        photoId,
        `${toolName(step.toolId)} settings`,
        (photo) => ({
          steps: photo.steps.map((s) =>
            s.id === stepId ? { ...s, values } : s,
          ),
          selection: photo.selection,
        }),
        {
          key: `values:${stepId}`,
          delay: EDIT_DELAY_MS,
          settle: EDIT_SETTLE_MS,
        },
      );
    },

    setStepKnobs: (photoId, stepId, knobs) => {
      const step = get().photos[photoId]?.steps.find((s) => s.id === stepId);
      if (!step) return;
      change(
        photoId,
        `Pins on ${toolName(step.toolId)}`,
        (photo) => ({
          steps: photo.steps.map((s) => {
            if (s.id !== stepId) return s;
            const { knobs: _old, ...rest } = s;
            return Object.keys(knobs).length ? { ...rest, knobs } : rest;
          }),
          selection: photo.selection,
        }),
        { key: `knobs:${stepId}` },
      );
    },

    editStepProp: (photoId, stepId, path, value, options) => {
      const step = get().photos[photoId]?.steps.find((s) => s.id === stepId);
      const tool = step ? getTool(step.toolId) : undefined;
      if (!step || !tool) return;
      change(
        photoId,
        `${tool.name} settings`,
        (photo) => ({
          steps: photo.steps.map((s) =>
            s.id === stepId
              ? { ...s, ...editRequest(tool, s, path, value) }
              : s,
          ),
          selection: photo.selection,
        }),
        {
          key: options?.separate ? undefined : `prop:${stepId}:${path}`,
          delay: EDIT_DELAY_MS,
          settle: EDIT_SETTLE_MS,
        },
      );
    },

    editStepProps: (photoId, stepId, edits) => {
      const step = get().photos[photoId]?.steps.find((s) => s.id === stepId);
      const tool = step ? getTool(step.toolId) : undefined;
      if (!step || !tool || !edits.length) return;
      change(
        photoId,
        `${tool.name} settings`,
        (photo) => ({
          steps: photo.steps.map((s) => {
            if (s.id !== stepId) return s;
            let next = s;
            for (const [path, value] of edits) {
              next = { ...next, ...editRequest(tool, next, path, value) };
            }
            return next;
          }),
          selection: photo.selection,
        }),
        {
          key: `props:${stepId}:${edits.map(([path]) => path).join(',')}`,
          delay: EDIT_DELAY_MS,
          settle: EDIT_SETTLE_MS,
        },
      );
    },

    moveStep: (photoId, from, to) => {
      const photo = get().photos[photoId];
      if (!photo || from === to || to < 0 || to >= photo.steps.length) return;
      change(photoId, `Move ${toolName(photo.steps[from].toolId)}`, (p) => {
        const steps = [...p.steps];
        const [moved] = steps.splice(from, 1);
        let at = to;
        const onBoard = (step: Step | undefined) =>
          step?.groupId && p.groups[step.groupId]?.board
            ? step.groupId
            : undefined;
        if (onBoard(moved) && moved.toolId !== BOARD_TOOL) {
          // As in Photoshop, what is on a layer moves to the layer it is
          // dropped on: over that layer's items, or off any layer.
          const below = onBoard(steps[at - 1]);
          const above =
            steps[at]?.toolId === BOARD_TOOL ? undefined : onBoard(steps[at]);
          const groupId = below ?? above;
          const next: Step = { ...moved, groupId };
          if (!groupId) {
            delete next.groupId;
            // Not into the middle of another group, e.g. a recipe.
            at = landing(steps, at, to > from, p.groups);
          }
          steps.splice(at, 0, next);
          return { steps, selection: p.selection };
        }
        if (moved.groupId) {
          // A step in a group stays in its group.
          const first = steps.findIndex((s) => s.groupId === moved.groupId);
          if (first >= 0) {
            let last = first;
            while (steps[last + 1]?.groupId === moved.groupId) last++;
            at = Math.min(Math.max(at, first), last + 1);
          }
        } else {
          at = landing(steps, at, to > from, p.groups);
        }
        steps.splice(at, 0, moved);
        return { steps, selection: p.selection };
      });
    },

    removeStep: (photoId, index) => {
      const step = get().photos[photoId]?.steps[index];
      if (!step) return;
      change(photoId, `Remove ${toolName(step.toolId)}`, (photo) => {
        const steps = photo.steps.filter((_, i) => i !== index);
        const previous = steps[index - 1];
        const wasSelected =
          photo.selection.kind === 'step' && photo.selection.stepId === step.id;
        const selection: Selection = !wasSelected
          ? photo.selection
          : previous
            ? { kind: 'step', stepId: previous.id }
            : { kind: 'output' };
        return { steps, selection };
      });
    },

    toggleStep: (photoId, index) => {
      const step = get().photos[photoId]?.steps[index];
      if (!step) return;
      const label = `${step.enabled ? 'Hide' : 'Show'} ${toolName(step.toolId)}`;
      change(photoId, label, (photo) => ({
        steps: photo.steps.map((s, i) =>
          i === index ? { ...s, enabled: !s.enabled } : s,
        ),
        selection: photo.selection,
      }));
    },

    toggleLock: (photoId, target) => {
      const photo = get().photos[photoId];
      if (!photo) return;
      if ('groupId' in target) {
        const group = photo.groups[target.groupId];
        if (!group) return;
        change(
          photoId,
          `${group.locked ? 'Unlock' : 'Lock'} ${group.name}`,
          (p) => ({
            steps: p.steps,
            groups: {
              ...p.groups,
              [group.id]: { ...group, locked: !group.locked },
            },
            selection: p.selection,
          }),
        );
        return;
      }
      const step = photo.steps.find((s) => s.id === target.stepId);
      if (!step) return;
      change(
        photoId,
        `${step.locked ? 'Unlock' : 'Lock'} ${toolName(step.toolId)}`,
        (p) => ({
          steps: p.steps.map((s) =>
            s.id === step.id ? { ...s, locked: !s.locked } : s,
          ),
          selection: p.selection,
        }),
      );
    },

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
        return {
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
