// What an edit changed in a photo's document, step by step and group by
// group: to say back only that (docs/desktop-strategy.md §1, C0 item 5),
// not the whole photo.

import type { PhotoDocument, Step, StepGroup } from './document';

/** A step that stayed, and what about it changed. */
export type EditedStep = {
  step: Step;
  /** The form's fields whose value changed. */
  fields: string[];
  /** Props set by hand (`<layerId>.<prop>`) whose value changed. */
  overrides: string[];
  /** Hidden or shown, locked or unlocked, put on another group. */
  hidden?: boolean;
  locked?: boolean;
  regrouped?: boolean;
};

export type DocumentDiff = {
  added: Step[];
  edited: EditedStep[];
  removed: Step[];
  /** Steps that kept everything but their place among the others. */
  moved: Step[];
  addedGroups: StepGroup[];
  editedGroups: StepGroup[];
  removedGroups: StepGroup[];
};

/**
 * Whether two parts of a document hold the same data, as they would be
 * kept (JSON): a field set to undefined is no field. Parts that are the
 * same object are not looked into, so a copy that shares what did not
 * change compares quickly.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  let count = 0;
  for (const key in x) {
    if (!Object.hasOwn(x, key) || x[key] === undefined) continue;
    if (!Object.hasOwn(y, key) || !sameData(x[key], y[key])) return false;
    count += 1;
  }
  for (const key in y) {
    if (Object.hasOwn(y, key) && y[key] !== undefined) count -= 1;
  }
  return count === 0;
}

const same = sameData;

const changedKeys = (
  before: Record<string, unknown> = {},
  after: Record<string, unknown> = {},
) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => !same(before[key], after[key]),
  );

/**
 * The fewest steps to call moved: those outside the longest run that kept
 * its order (a step dragged past two others moved; they did not).
 */
function movedOf(before: Step[], after: Step[]): Step[] {
  const rank = new Map(before.map((step, index) => [step.id, index]));
  const kept = after.filter((step) => rank.has(step.id));
  const ranks = kept.map((step) => rank.get(step.id) ?? 0);
  const length = ranks.map(() => 1);
  const previous = ranks.map(() => -1);
  for (let i = 0; i < ranks.length; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (ranks[j] < ranks[i] && length[j] + 1 > length[i]) {
        length[i] = length[j] + 1;
        previous[i] = j;
      }
    }
  }
  let end = length.indexOf(Math.max(0, ...length));
  const inOrder = new Set<number>();
  while (end >= 0) {
    inOrder.add(end);
    end = previous[end];
  }
  return kept.filter((_, index) => !inOrder.has(index));
}

/** What changed from `before` to `after`, by ids. */
export function diffDocuments(
  before: Pick<PhotoDocument, 'steps' | 'groups'>,
  after: Pick<PhotoDocument, 'steps' | 'groups'>,
): DocumentDiff {
  const was = new Map(before.steps.map((step) => [step.id, step]));
  const now = new Set(after.steps.map((step) => step.id));
  const edited: EditedStep[] = [];
  for (const step of after.steps) {
    const old = was.get(step.id);
    if (!old) continue;
    const change: EditedStep = {
      step,
      fields: changedKeys(old.values, step.values),
      overrides: changedKeys(old.overrides, step.overrides),
      ...(old.enabled !== step.enabled ? { hidden: !step.enabled } : {}),
      ...(Boolean(old.locked) !== Boolean(step.locked)
        ? { locked: step.locked === true }
        : {}),
      ...(old.groupId !== step.groupId ? { regrouped: true } : {}),
    };
    if (
      change.fields.length ||
      change.overrides.length ||
      'hidden' in change ||
      'locked' in change ||
      change.regrouped
    ) {
      edited.push(change);
    }
  }
  const groupsBefore = Object.values(before.groups);
  const groupsAfter = Object.values(after.groups);
  return {
    added: after.steps.filter((step) => !was.has(step.id)),
    edited,
    removed: before.steps.filter((step) => !now.has(step.id)),
    moved: movedOf(before.steps, after.steps),
    addedGroups: groupsAfter.filter((group) => !before.groups[group.id]),
    editedGroups: groupsAfter.filter(
      (group) =>
        before.groups[group.id] && !same(before.groups[group.id], group),
    ),
    removedGroups: groupsBefore.filter((group) => !after.groups[group.id]),
  };
}
