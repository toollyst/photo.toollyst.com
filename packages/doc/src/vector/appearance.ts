import {
  type AppearanceEntry,
  type AppearanceType,
  editRequest,
  getLayerSpec,
  materialize,
  normalizeAppearance,
  resolveEntry,
  type StoredEntry,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { changeList, type ListChange } from '../layers/list-change';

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

/** A row of an appearance as it is shown: an entry, by its place in the list, or the object's own fill and outline. */
export type AppearanceRow = number | 'own';

/** The rows of an appearance as they are drawn, the top one first: the object's own look lies among its entries, over those `behind`. */
export function appearanceRows(
  entries: readonly Pick<AppearanceEntry, 'behind'>[],
): AppearanceRow[] {
  const places = entries.map((_, index) => index);
  return [
    ...places.filter((index) => !entries[index].behind),
    'own',
    ...places.filter((index) => entries[index].behind),
  ];
}

/**
 * Moves a row of an appearance to another's place among them
 * (`appearanceRows`), an entry over or under the object's own look, or
 * that look itself over or under entries: what is drawn is in the order of
 * the rows. The result is the place in the list of the entry moved (−1 for
 * the look's own).
 */
export function moveAppearanceRow(
  photo: PhotoDocument,
  stepId: string,
  from: number,
  to: number,
): Edit<number> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = appearanceLayer(step);
  const entries = appearanceOf(photo, stepId);
  if (!step || !found || !entries) return null;
  const rows = appearanceRows(entries);
  if (from === to || !(from in rows) || !(to in rows)) return null;
  const [moved] = rows.splice(from, 1);
  rows.splice(to, 0, moved);
  const own = rows.indexOf('own');
  const list = rows.flatMap((row, at) =>
    row === 'own' ? [] : (kept({ ...entries[row], behind: at > own }) ?? []),
  );
  const { tool, layer } = found;
  const next = {
    ...step,
    ...editRequest(tool, step, `${layer.id}.appearance`, list),
  };
  return {
    label: LABELS.move,
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    result: moved === 'own' ? -1 : to - (to > own ? 1 : 0),
  };
}

/**
 * An appearance with what a Pathfinder piece keeps: its fills only, when
 * the strokes go (Trim, Merge, Crop take outlines away).
 */
export const fillsOnly = (value: unknown): StoredEntry[] =>
  normalizeAppearance(value).filter((entry) => entry.type === 'fill');
