// What an edit changed in a photo's document, step by step and group by
// group: to say back only that (docs/desktop-strategy.md §1, C0 item 5),
// not the whole photo.

import type { PhotoDocument, Step, StepGroup } from '../document';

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
  /** Named, or marked with a color, in the list. */
  said?: boolean;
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
  for (const key of Object.keys(x)) {
    const value = x[key];
    if (value === undefined) continue;
    if (!sameData(value, y[key]) || !Object.hasOwn(y, key)) return false;
    count += 1;
  }
  for (const key of Object.keys(y)) if (y[key] !== undefined) count -= 1;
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
 * its order (a step dragged past two others moved; they did not). Of runs
 * as long, the one that ends first, each step after the first one before
 * it that it can follow. In n log n (patience sorting), so a document of
 * tens of thousands of layers diffs at once.
 */
function movedOf(before: Step[], after: Step[]): Step[] {
  const rank = new Map(before.map((step, index) => [step.id, index]));
  const kept = after.filter((step) => rank.has(step.id));
  const ranks = kept.map((step) => rank.get(step.id) ?? 0);
  const previous = ranks.map(() => -1);
  // `piles[k]`: the steps whose longest run ending at them is k + 1 long,
  // in order; their ranks only go down, so a pile's last is its lowest.
  const piles: number[][] = [];
  let end = -1;
  for (let i = 0; i < ranks.length; i += 1) {
    const rank = ranks[i];
    let low = 0;
    let high = piles.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (ranks[piles[mid][piles[mid].length - 1]] < rank) low = mid + 1;
      else high = mid;
    }
    if (low > 0) {
      // The first step of the pile below that this one can follow.
      const pile = piles[low - 1];
      let a = 0;
      let b = pile.length - 1;
      while (a < b) {
        const mid = (a + b) >> 1;
        if (ranks[pile[mid]] < rank) b = mid;
        else a = mid + 1;
      }
      previous[i] = pile[a];
    }
    if (low === piles.length) {
      piles.push([i]);
      end = i;
    } else piles[low].push(i);
  }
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
    // The very same: most of a document's, as an edit leaves them.
    if (!old || old === step) continue;
    const change: EditedStep = {
      step,
      fields: changedKeys(old.values, step.values),
      overrides: changedKeys(old.overrides, step.overrides),
      ...(old.enabled !== step.enabled ? { hidden: !step.enabled } : {}),
      ...(Boolean(old.locked) !== Boolean(step.locked)
        ? { locked: step.locked === true }
        : {}),
      ...(old.groupId !== step.groupId ? { regrouped: true } : {}),
      ...(old.name !== step.name ||
      old.mark !== step.mark ||
      old.tie !== step.tie ||
      old.overprint !== step.overprint ||
      !sameData(old.holds, step.holds)
        ? { said: true }
        : {}),
    };
    if (
      change.fields.length ||
      change.overrides.length ||
      'hidden' in change ||
      'locked' in change ||
      change.regrouped ||
      change.said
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
