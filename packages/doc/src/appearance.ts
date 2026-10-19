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
import { changeList, type ListChange } from './list-change';

/*
 * Illustrator's Appearance panel as edits: more fills and strokes on a
 * shape, a path or text (any layer whose kind takes an `appearance`), each
 * added, changed, duplicated, moved up or down the list, or taken away.
 * The list is top first: the top one is drawn last. The object's own fill
 * and outline stay where they are (its base); an entry `behind` them is
 * drawn under them.
 */

/** What changes in an object's appearance; places are from 0, the top. */
export type AppearanceChange = ListChange<
  Partial<AppearanceEntry> & { type: AppearanceType },
  Partial<AppearanceEntry>
>;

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
  const made = changeList(list, change, {
    max: MAX_APPEARANCE,
    make: kept,
    full: (entry) => resolveEntry(entry) as AppearanceEntry,
  });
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
