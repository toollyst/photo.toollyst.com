import { sameData } from '@photo/engine';

import type { Hold, PhotoDocument, Step, StepGroup } from '../document';
import type { Edit } from '../edit';
import { groupChain, isStepLocked } from '../read';
import { stepLayers } from '../step-layers';

/*
 * Photoshop's locks: all of a layer, or only where it is, what is drawn on
 * it, or what is clear on it. Every edit goes through `withinLocks`
 * (`settle`), a hand's and an agent's alike: what a lock keeps is as it
 * was, whatever made the edit. Putting it in another order, hiding,
 * naming and marking it stay free, as in Photoshop.
 *
 * What follows the photo itself goes on doing so (`Edit.overLocks`): a
 * crop, a page moved with its art, a global color.
 */

/** What says where a layer is. */
export const PLACE = new Set([
  'placement',
  'source',
  'position',
  'frames',
  'line',
  'arm',
  'x',
  'y',
  'moveX',
  'moveY',
  'offsetX',
  'offsetY',
]);
/** How it is laid on what is under it: no part of its place, nor of what is drawn on it. */
const isLaid = (key: string) =>
  key === 'opacity' ||
  key === 'blend' ||
  key.startsWith('mask') ||
  key.startsWith('textWrap') ||
  key.startsWith('style');

type Parts = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Why an edit left something as it was: what is locked, and of which. */
export type Kept = { ids: string[]; what: Hold | 'all' };

/** Whether that of a step is locked: by itself, or by a layer it is in. */
export const isHeld = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step | undefined,
  hold: Hold,
): boolean =>
  !!step &&
  (isStepLocked(photo, step) ||
    !!step.holds?.includes(hold) ||
    groupChain(photo.groups, step.groupId).some((id) =>
      photo.groups[id]?.holds?.includes(hold),
    ));

const hasLock = (of: Step | StepGroup) => !!of.locked || !!of.holds?.length;
const locking = new WeakMap<object, boolean>();
/** Whether anything is locked at all: asked at every move of a drag. */
function anyLocks({ steps, groups }: Parts): boolean {
  const some = (key: object, all: readonly (Step | StepGroup)[]) => {
    let known = locking.get(key);
    if (known === undefined) {
      known = all.some(hasLock);
      locking.set(key, known);
    }
    return known;
  };
  return some(steps, steps) || some(groups, Object.values(groups));
}

/** The values of a step's layer that aren't the same in another. */
function changedOf(was: Step, now: Step): string[] {
  if (was.values === now.values && was.overrides === now.overrides) return [];
  const [a] = stepLayers(was) ?? [];
  const [b] = stepLayers(now) ?? [];
  if (!a || !b) return ['?'];
  const [from, to] = [a.props, b.props] as Record<string, unknown>[];
  return Object.keys(to).filter((key) => !sameData(from[key], to[key]));
}

const asWas = ({ values, overrides }: Step, now: Step): Step => {
  const { overrides: _, ...rest } = now;
  return { ...rest, values, ...(overrides ? { overrides } : {}) };
};

/** The layers a step is on that are locked so, itself first. */
const holding = (photo: Parts, step: Step, hold: Hold): string[] =>
  [
    ...(step.holds?.includes(hold) ? [step.id] : []),
    ...groupChain(photo.groups, step.groupId).filter((id) =>
      photo.groups[id]?.holds?.includes(hold),
    ),
  ] as string[];

/**
 * The steps and groups an edit leaves with what is locked as it was, and
 * what was kept so (null: nothing was locked that it changed). A lock
 * counts that is there before the edit and after it: one that unlocks may
 * change what it unlocks.
 */
export function withinLocks(
  photo: Parts,
  edit: Pick<Edit<unknown>, 'steps' | 'groups' | 'overLocks'>,
): Parts & { kept: Kept | null } {
  const next = { steps: edit.steps, groups: edit.groups ?? photo.groups };
  if (edit.overLocks || edit.steps === photo.steps || !anyLocks(photo)) {
    return { ...next, kept: null };
  }
  const was = new Map(photo.steps.map((step) => [step.id, step]));
  const kept = new Map<string, Hold | 'all'>();
  /** Whole layers that stay where they are: a part of them would have moved. */
  const still = new Set<string>();
  const changes = new Map<string, string[]>();
  for (const step of next.steps) {
    const old = was.get(step.id);
    if (!old || old === step) continue;
    const changed = changedOf(old, step);
    if (!changed.length) continue;
    changes.set(step.id, changed);
    if (!changed.some((key) => PLACE.has(key))) continue;
    for (const id of holding(photo, old, 'place')) {
      if (id === step.id || next.groups[id]?.holds?.includes('place')) {
        still.add(id);
      }
    }
  }
  const steps = next.steps.map((step) => {
    const old = was.get(step.id);
    const changed = changes.get(step.id);
    if (!old || !changed) return step;
    const back = (what: Hold | 'all') => {
      kept.set(step.id, what);
      return asWas(old, step);
    };
    if (isStepLocked(photo, old) && isStepLocked(next, step)) {
      return back('all');
    }
    if (
      (step.holds?.includes('place') && still.has(step.id)) ||
      groupChain(next.groups, step.groupId).some((id) => still.has(id))
    ) {
      return back('place');
    }
    if (
      isHeld(photo, old, 'content') &&
      isHeld(next, step, 'content') &&
      changed.some((key) => !PLACE.has(key) && !isLaid(key))
    ) {
      return back('content');
    }
    return step;
  });
  // Nothing more is drawn on a layer whose content is locked, and nothing of it goes.
  const on = (parts: Parts, id: string) =>
    parts.steps.filter((step) =>
      groupChain(parts.groups, step.groupId).includes(id),
    );
  for (const [id, group] of Object.entries(photo.groups)) {
    const what = group.locked
      ? 'all'
      : group.holds?.includes('content')
        ? 'content'
        : null;
    const now = next.groups[id];
    if (!what || !now) continue;
    if (what === 'all' ? !now.locked : !now.holds?.includes('content')) {
      continue;
    }
    const ids = new Set(on(photo, id).map((step) => step.id));
    const left = on(next, id);
    if (left.length === ids.size && left.every((step) => ids.has(step.id))) {
      continue;
    }
    // It can't be made in part: all of it is left undone.
    return { ...photo, kept: { ids: [id], what } };
  }
  if (!kept.size) return { ...next, kept: null };
  const [[, what]] = kept;
  return { ...next, steps, kept: { ids: [...kept.keys()], what } };
}
