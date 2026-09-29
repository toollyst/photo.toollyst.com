import { create } from 'zustand';

import { getTool, type ToolParams } from '@/src/entities/tool/@x/photo';
import { releaseImageAsset } from '@/src/shared/lib/image';

import { cancelPipeline, schedulePipeline } from './pipeline';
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
const PARAMS_DELAY_MS = 120;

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
};

type PhotoActions = {
  addPhotos: (photos: Photo[], options?: { open?: boolean }) => void;
  removePhoto: (photoId: string) => void;
  openPhoto: (photoId: string) => void;
  closeTab: (photoId: string) => void;
  showStart: () => void;
  select: (photoId: string, selection: Selection) => void;
  insertStep: (
    photoId: string,
    toolId: string,
    index: number,
    params?: ToolParams,
  ) => string | null;
  updateStepParams: (
    photoId: string,
    stepId: string,
    params: ToolParams,
  ) => void;
  moveStep: (photoId: string, from: number, to: number) => void;
  removeStep: (photoId: string, index: number) => void;
  toggleStep: (photoId: string, index: number) => void;
  /** Returns the label of what was undone. */
  undo: (photoId: string) => string | null;
  redo: (photoId: string) => string | null;
  setStepResult: (photoId: string, stepId: string, result: StepResult) => void;
  setComputing: (photoId: string, computing: boolean) => void;
};

export type PhotoStore = PhotoState & PhotoActions;

const cloneSteps = (steps: Step[]): Step[] =>
  steps.map((step) => ({ ...step, params: structuredClone(step.params) }));

const snapshotOf = (photo: Photo): PipelineSnapshot => ({
  steps: cloneSteps(photo.steps),
  selection: photo.selection,
});

const sameStep = (a: Step, b: Step) =>
  a.id === b.id &&
  a.toolId === b.toolId &&
  a.enabled === b.enabled &&
  JSON.stringify(a.params) === JSON.stringify(b.params);

const toolName = (toolId: string) => getTool(toolId)?.name ?? 'step';

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

export function releaseResult(result: StepResult | undefined): void {
  if (result && !result.passthrough) releaseImageAsset(result.asset);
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

type Recipe = (photo: Photo) => {
  steps: Step[];
  selection: Selection;
  /** First step whose result is now stale. */
  from: number;
};

export const usePhotoStore = create<PhotoStore>()((set, get) => {
  /** Applies a pipeline change, records it for undo and recalculates what it affects. */
  const change = (
    photoId: string,
    label: string,
    recipe: Recipe,
    options: { key?: string; delay?: number } = {},
  ) => {
    const photo = get().photos[photoId];
    if (!photo) return;
    const before = snapshotOf(photo);
    const { steps, selection, from } = recipe(photo);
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
    schedulePipeline(photoId, from, options.delay ?? 0);
  };

  const restore = (photoId: string, snapshot: PipelineSnapshot) => {
    const { photos, results } = get();
    const photo = photos[photoId];
    if (!photo) return;
    let from = 0;
    while (
      from < photo.steps.length &&
      from < snapshot.steps.length &&
      sameStep(photo.steps[from], snapshot.steps[from])
    ) {
      from++;
    }
    const keep = new Set(snapshot.steps.map((step) => step.id));
    const kept: PhotoResults = {};
    for (const [stepId, result] of Object.entries(results[photoId] ?? {})) {
      if (keep.has(stepId)) kept[stepId] = result;
      else releaseResult(result);
    }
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
      results: { ...state.results, [photoId]: kept },
    }));
    schedulePipeline(photoId, from);
  };

  /** Photos restored from storage run their steps the first time they are opened. */
  const ensureComputed = (photoId: string) => {
    const { photos, results } = get();
    const photo = photos[photoId];
    if (!photo) return;
    const done = results[photoId] ?? {};
    const missing = photo.steps.findIndex((step) => !done[step.id]);
    if (missing >= 0) schedulePipeline(photoId, missing);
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

    addPhotos: (list, { open = true } = {}) => {
      if (!list.length) return;
      const ids = list.map((photo) => photo.id);
      set((state) => {
        const photos = { ...state.photos };
        for (const photo of list) photos[photo.id] = photo;
        return {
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
      if (open) ensureComputed(ids[ids.length - 1]);
    },

    removePhoto: (photoId) => {
      const { photos, results } = get();
      const photo = photos[photoId];
      if (!photo) return;
      cancelPipeline(photoId);
      releaseImageAsset(photo.source);
      if (photo.savedOutput) releaseImageAsset(photo.savedOutput);
      for (const result of Object.values(results[photoId] ?? {})) {
        releaseResult(result);
      }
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

    insertStep: (photoId, toolId, index, params) => {
      const tool = getTool(toolId);
      if (!tool || !get().photos[photoId]) return null;
      const step: Step = {
        id: crypto.randomUUID(),
        toolId,
        params: { ...structuredClone(tool.defaults), ...params },
        enabled: true,
      };
      change(photoId, `Add ${tool.name}`, (photo) => {
        const at = Math.max(0, Math.min(index, photo.steps.length));
        const steps = [...photo.steps];
        steps.splice(at, 0, step);
        return {
          steps,
          selection: { kind: 'step', stepId: step.id },
          from: at,
        };
      });
      return step.id;
    },

    updateStepParams: (photoId, stepId, params) => {
      const step = get().photos[photoId]?.steps.find((s) => s.id === stepId);
      if (!step) return;
      change(
        photoId,
        `${toolName(step.toolId)} settings`,
        (photo) => ({
          steps: photo.steps.map((s) =>
            s.id === stepId ? { ...s, params } : s,
          ),
          selection: photo.selection,
          from: photo.steps.findIndex((s) => s.id === stepId),
        }),
        { key: `params:${stepId}`, delay: PARAMS_DELAY_MS },
      );
    },

    moveStep: (photoId, from, to) => {
      const photo = get().photos[photoId];
      if (!photo || from === to || to < 0 || to >= photo.steps.length) return;
      change(photoId, `Move ${toolName(photo.steps[from].toolId)}`, (p) => {
        const steps = [...p.steps];
        const [moved] = steps.splice(from, 1);
        steps.splice(to, 0, moved);
        return { steps, selection: p.selection, from: Math.min(from, to) };
      });
    },

    removeStep: (photoId, index) => {
      const { photos, results } = get();
      const step = photos[photoId]?.steps[index];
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
        return { steps, selection, from: index };
      });
      releaseResult(results[photoId]?.[step.id]);
      set((state) => ({
        results: {
          ...state.results,
          [photoId]: omit(state.results[photoId] ?? {}, step.id),
        },
      }));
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
        from: index,
      }));
    },

    undo: (photoId) => travel(photoId, 'undo'),
    redo: (photoId) => travel(photoId, 'redo'),

    setStepResult: (photoId, stepId, result) =>
      set((state) => ({
        results: {
          ...state.results,
          [photoId]: { ...state.results[photoId], [stepId]: result },
        },
      })),

    setComputing: (photoId, computing) =>
      set((state) => ({
        computing: { ...state.computing, [photoId]: computing },
      })),
  };
});
