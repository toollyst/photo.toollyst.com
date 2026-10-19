import {
  type AppearanceEntry,
  type AppearanceType,
  editRequest,
  getLayerSpec,
  MAX_APPEARANCE,
  materialize,
  normalizeAppearance,
  resolveEntry,
  type StoredEntry,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';

/*
 * Illustrator's Appearance panel as edits: more fills and strokes on a
 * shape, a path or text (any layer whose kind takes an `appearance`), each
 * added, changed, duplicated, moved up or down the list, or taken away.
 * The list is top first: the top one is drawn last. The object's own fill
 * and outline stay where they are (its base); an entry `behind` them is
 * drawn under them.
 */

/** What changes in an object's appearance; places are from 0, the top. */
export type AppearanceChange =
  /** A new fill or stroke, at `at` (the top when left out). */
  | {
      action: 'add';
      entry: Partial<AppearanceEntry> & { type: AppearanceType };
      at?: number;
    }
  /** Some of an entry's values. */
  | { action: 'change'; index: number; entry: Partial<AppearanceEntry> }
  /** A copy right above it. */
  | { action: 'duplicate'; index: number }
  | { action: 'move'; from: number; to: number }
  | { action: 'remove'; index: number }
  /** None left: the object's own fill and outline only. */
  | { action: 'clear' };

/** The step's layer that takes an appearance, and its props. */
function appearanceLayer(step: Step | undefined) {
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  for (const layer of materialize(tool, step)) {
    if (getLayerSpec(layer.kind)?.props.appearance?.type === 'appearance') {
      return { tool, layer };
    }
  }
  return null;
}

/** Whether a step draws something that takes an appearance (a shape, a path, text). */
export const takesAppearance = (step: Step | undefined) =>
  appearanceLayer(step) !== null;

/**
 * A step's appearance, top first, every value said. Null when it takes
 * none; empty when it has only its own fill and outline.
 */
export function appearanceOf(
  photo: PhotoDocument,
  stepId: string,
): AppearanceEntry[] | null {
  const found = appearanceLayer(photo.steps.find((step) => step.id === stepId));
  if (!found) return null;
  return normalizeAppearance(found.layer.props.appearance).map(
    (entry) => resolveEntry(entry) as AppearanceEntry,
  );
}

const LABELS: Record<AppearanceChange['action'], string> = {
  add: 'Add to appearance',
  change: 'Change appearance',
  duplicate: 'Duplicate in appearance',
  move: 'Move in appearance',
  remove: 'Remove from appearance',
  clear: 'Clear appearance',
};

/** An entry as kept, from some of its values over another's (or the defaults). */
const kept = (values: Partial<AppearanceEntry>, over?: AppearanceEntry) =>
  normalizeAppearance([{ ...over, ...values }])[0] ?? null;

const within = (index: number, length: number) =>
  Number.isInteger(index) && index >= 0 && index < length;

/** The list after `change`, and the place of the entry it touched. */
function changed(
  list: StoredEntry[],
  change: AppearanceChange,
): { list: StoredEntry[]; index: number } | null {
  const next = [...list];
  switch (change.action) {
    case 'add': {
      if (list.length >= MAX_APPEARANCE) return null;
      const entry = kept(change.entry);
      if (!entry) return null;
      const at = Math.max(0, Math.min(list.length, Math.round(change.at ?? 0)));
      next.splice(at, 0, entry);
      return { list: next, index: at };
    }
    case 'change': {
      if (!within(change.index, list.length)) return null;
      const was = resolveEntry(list[change.index]) as AppearanceEntry;
      // A fill stays a fill: changing its type would mean other values.
      const entry = kept({ ...change.entry, type: was.type }, was);
      if (!entry) return null;
      next[change.index] = entry;
      return { list: next, index: change.index };
    }
    case 'duplicate': {
      if (!within(change.index, list.length)) return null;
      if (list.length >= MAX_APPEARANCE) return null;
      next.splice(change.index, 0, structuredClone(list[change.index]));
      return { list: next, index: change.index };
    }
    case 'move': {
      const { from, to } = change;
      if (!within(from, list.length) || !within(to, list.length)) return null;
      if (from === to) return null;
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { list: next, index: to };
    }
    case 'remove': {
      if (!within(change.index, list.length)) return null;
      next.splice(change.index, 1);
      return { list: next, index: change.index };
    }
    case 'clear':
      return list.length ? { list: [], index: -1 } : null;
  }
}

/**
 * Changes a shape's, path's or text's appearance (`change`). One undo,
 * except changes to one entry close together (a value dragged), which
 * merge into one. The result is the place of the entry it touched (−1
 * when cleared). Null when the step takes no appearance, the place is not
 * there, the list is full, or nothing would change.
 */
export function editAppearance(
  photo: PhotoDocument,
  stepId: string,
  change: AppearanceChange,
): Edit<number> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = appearanceLayer(step);
  if (!step || !found) return null;
  const list = normalizeAppearance(found.layer.props.appearance);
  const made = changed(list, change);
  if (!made || JSON.stringify(made.list) === JSON.stringify(list)) return null;
  const { tool, layer } = found;
  const next = {
    ...step,
    ...editRequest(tool, step, `${layer.id}.appearance`, made.list),
  };
  return {
    label: LABELS[change.action],
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    ...(change.action === 'change'
      ? { key: `appearance:${stepId}:${change.index}`, live: true }
      : {}),
    result: made.index,
  };
}

/**
 * An appearance with what a Pathfinder piece keeps: its fills only, when
 * the strokes go (Trim, Merge, Crop take outlines away).
 */
export const fillsOnly = (value: unknown): StoredEntry[] =>
  normalizeAppearance(value).filter((entry) => entry.type === 'fill');
