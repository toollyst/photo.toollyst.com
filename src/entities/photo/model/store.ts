import {
  type AnyTool,
  defaultValues,
  editRequest,
  type FormValues,
  fieldSpec,
  type PresetStep,
} from '@photo/engine';
import { getTool } from '@photo/tools';
import { create } from 'zustand';
import { type ImageAsset, releaseImageAsset } from '@/src/shared/lib/image';

import { cancelPipeline, schedulePipeline, stepRefs } from './pipeline';
import { insertionIndex } from './selectors';
import type {
  HistoryEntry,
  Photo,
  PhotoResults,
  PipelineSnapshot,
  Selection,
  Step,
  StepResult,
} from './types';

const UNDO_LIMIT = 100;
/** Slider drags and typing on the same step merge into one undo entry. */
const MERGE_WINDOW_MS = 1500;
const EDIT_DELAY_MS = 120;

/** A tool to add to every photo opened while it is set, e.g. from a tool page. */
export type PendingTool = {
  toolId: string;
  values?: FormValues;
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
  insertStep: (
    photoId: string,
    toolId: string,
    index: number,
    values?: FormValues,
  ) => string | null;
  /**
   * Adds several steps at once, e.g. a preset, after the selected step (or at
   * the end). One undo removes them all. Unknown tools are skipped.
   */
  applySteps: (photoId: string, steps: PresetStep[], label: string) => void;
  /** Replaces a step's form values, as the tool form edits them. */
  updateStepValues: (
    photoId: string,
    stepId: string,
    values: FormValues,
  ) => void;
  /** Sets one layer prop (`<layerId>.<prop>`), from canvas handles or the lab inspector. */
  editStepProp: (
    photoId: string,
    stepId: string,
    path: string,
    value: unknown,
  ) => void;
  moveStep: (photoId: string, from: number, to: number) => void;
  removeStep: (photoId: string, index: number) => void;
  toggleStep: (photoId: string, index: number) => void;
  /** Returns the label of what was undone. */
  undo: (photoId: string) => string | null;
  redo: (photoId: string) => string | null;
  setStepResult: (photoId: string, stepId: string, result: StepResult) => void;
  setOutput: (
    photoId: string,
    output: ImageAsset | null,
    note: string | undefined,
    tiles: ImageAsset[],
  ) => void;
  setOutputNote: (photoId: string, note: string) => void;
  setComputing: (photoId: string, computing: boolean) => void;
};

export type PhotoStore = PhotoState & PhotoActions;

const cloneSteps = (steps: Step[]): Step[] => structuredClone(steps);

const snapshotOf = (photo: Photo): PipelineSnapshot => ({
  steps: cloneSteps(photo.steps),
  selection: photo.selection,
});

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

function releaseResults(results: PhotoResults | undefined, keep?: Set<string>) {
  if (!results) return;
  for (const [stepId, result] of Object.entries(results.steps)) {
    if (!keep?.has(stepId)) URL.revokeObjectURL(result.thumbUrl);
  }
  if (keep) return;
  if (results.output) releaseImageAsset(results.output);
  for (const tile of results.tiles ?? []) releaseImageAsset(tile);
}

function validSelection(selection: Selection, steps: Step[]): Selection {
  if (
    selection.kind === 'step' &&
    !steps.some((step) => step.id === selection.stepId)
  ) {
    return { kind: 'output' };
  }
  return selection;
}

type Recipe = (photo: Photo) => { steps: Step[]; selection: Selection };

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
    options: { key?: string; delay?: number } = {},
  ) => {
    const photo = get().photos[photoId];
    if (!photo) return;
    const before = snapshotOf(photo);
    const { steps, selection } = recipe(photo);
    const updated: Photo = {
      ...photo,
      steps,
      selection: validSelection(selection, steps),
      updatedAt: Date.now(),
    };
    const after = snapshotOf(updated);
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
    schedulePipeline(photoId, options.delay ?? 0);
  };

  const restore = (photoId: string, snapshot: PipelineSnapshot) => {
    const photo = get().photos[photoId];
    if (!photo) return;
    const steps = cloneSteps(snapshot.steps);
    set((state) => ({
      photos: {
        ...state.photos,
        [photoId]: {
          ...photo,
          steps,
          selection: validSelection(snapshot.selection, steps),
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
      // A tool that combines photos goes on the last one only, with the rest
      // of the batch (then other open photos) filled in.
      const combines = tool ? photoFields(tool).length > 0 : false;
      const last = ids[ids.length - 1];
      const others = [
        ...ids.filter((id) => id !== last),
        ...get().order.filter((id) => !ids.includes(id)),
      ];
      const now = Date.now();
      const entries: Record<string, HistoryEntry> = {};
      const added = list.map((photo) => {
        if (!tool || (combines && photo.id !== last)) return photo;
        const step: Step = {
          id: crypto.randomUUID(),
          toolId: tool.id,
          values: initialValues(tool, pending?.values, others),
          enabled: true,
        };
        const updated: Photo = {
          ...photo,
          steps: [...photo.steps, step],
          selection: { kind: 'step', stepId: step.id },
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
          activeId: open ? (ids.at(-1) ?? state.activeId) : state.activeId,
        };
      });
      if (tool) pending?.onApplied?.(combines ? [last] : ids);
      if (open) ensureComputed(ids[ids.length - 1]);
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
              selection: validSelection(selection, photo.steps),
            },
          },
        };
      }),

    insertStep: (photoId, toolId, index, values) => {
      const tool = getTool(toolId);
      if (!tool || !get().photos[photoId]) return null;
      const step: Step = {
        id: crypto.randomUUID(),
        toolId,
        values: initialValues(
          tool,
          values,
          get().order.filter((id) => id !== photoId),
        ),
        enabled: true,
      };
      change(photoId, `Add ${tool.name}`, (photo) => {
        const at = Math.max(0, Math.min(index, photo.steps.length));
        const steps = [...photo.steps];
        steps.splice(at, 0, step);
        return { steps, selection: { kind: 'step', stepId: step.id } };
      });
      return step.id;
    },

    applySteps: (photoId, list, label) => {
      if (!get().photos[photoId]) return;
      const others = get().order.filter((id) => id !== photoId);
      const added: Step[] = list.flatMap(({ toolId, values }) => {
        const tool = getTool(toolId);
        return tool
          ? [
              {
                id: crypto.randomUUID(),
                toolId,
                values: initialValues(tool, values, others),
                enabled: true,
              },
            ]
          : [];
      });
      if (!added.length) return;
      change(photoId, label, (photo) => {
        const at = insertionIndex(photo);
        const steps = [...photo.steps];
        steps.splice(at, 0, ...added);
        return { steps, selection: { kind: 'output' } };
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
        { key: `values:${stepId}`, delay: EDIT_DELAY_MS },
      );
    },

    editStepProp: (photoId, stepId, path, value) => {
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
        { key: `prop:${stepId}:${path}`, delay: EDIT_DELAY_MS },
      );
    },

    moveStep: (photoId, from, to) => {
      const photo = get().photos[photoId];
      if (!photo || from === to || to < 0 || to >= photo.steps.length) return;
      change(photoId, `Move ${toolName(photo.steps[from].toolId)}`, (p) => {
        const steps = [...p.steps];
        const [moved] = steps.splice(from, 1);
        steps.splice(to, 0, moved);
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
      const label = `${step.enabled ? 'Bypass' : 'Turn on'} ${toolName(step.toolId)}`;
      change(photoId, label, (photo) => ({
        steps: photo.steps.map((s, i) =>
          i === index ? { ...s, enabled: !s.enabled } : s,
        ),
        selection: photo.selection,
      }));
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

    setOutput: (photoId, output, note, tiles) =>
      set((state) => {
        const results = state.results[photoId] ?? EMPTY_RESULTS;
        if (results.output) releaseImageAsset(results.output);
        for (const tile of results.tiles ?? []) releaseImageAsset(tile);
        return {
          results: {
            ...state.results,
            [photoId]: { ...results, output, note, tiles },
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
      })),
  };
});
