import type { PhotoDocument, Step, StepGroup } from '../document';
import type { Edit } from '../edit';
import { stepAssets } from '../retouch/bake';
import { stepZone } from '../zone';
import { sameData } from './diff';
import {
  isGroup,
  isOtherVersion,
  isStep,
  readDocument,
  type SavedDocument,
  savedDocument,
} from './version';

/*
 * Snapshots, as Lightroom's: a named moment of a photo's document (its
 * layers and their values) the person can go back to. Going back is one
 * edit, so one undo takes it back again. As many as the person takes: the
 * newest holds its layers whole, and each other only how its layers differ
 * from the next one's (steps new, changed by field, gone or moved, layers
 * changed or gone), so thousands of them hold about what changed between
 * them, not the document again each time. Kept so with the photo's work
 * and in its project file, with the newest's document version.
 */

/** A snapshot's layers: the steps and the groups they are in. */
export type SnapshotLayers = Pick<PhotoDocument, 'steps' | 'groups'>;

/** How a step that stayed differs: its fields and its values set anew or gone. */
export type StepPatch = {
  set?: Record<string, unknown>;
  unset?: string[];
  values?: Record<string, unknown>;
  unsetValues?: string[];
};

/**
 * How one set of layers becomes another, by id: steps that are new (or put
 * back), steps that stayed but differ, steps gone, the step each comes
 * after where that changed (null: first), and layers (groups) changed or
 * gone (null).
 */
export type LayersChange = {
  steps?: Record<string, Step>;
  edits?: Record<string, StepPatch>;
  gone?: string[];
  after?: Record<string, string | null>;
  groups?: Record<string, StepGroup | null>;
};

export type Snapshot = {
  id: string;
  name: string;
  /** When it was taken, in ms since 1970. */
  at: number;
  /** A small picture of the photo as it was then, as a data URL. */
  picture?: string;
  /**
   * The layers the photo's file came with (a Photoshop file's), put here as
   * it opened: what "as it was opened" shows. Not among those taken by
   * name, and never taken away.
   */
  opened?: true;
  /**
   * The newest's layers, whole; the selection and area are not part of
   * them.
   */
  layers?: SnapshotLayers;
  /** Every other's: how the next snapshot's layers become its own. */
  change?: LayersChange;
};

/** A snapshot as kept: the newest's layers as a document with its version. */
export type SavedSnapshot = Omit<Snapshot, 'layers'> & {
  layers?: SavedDocument;
};

/** A snapshot's name, as long as given (Lightroom has no limit; RT-139, was 80). */
const nameOf = (name: string) => name.replace(/\s+/g, ' ').trim() || 'Snapshot';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((each) => typeof each === 'string');

/** A record's own entries; none when there is no record. */
const entriesOf = <T>(record: Record<string, T> | undefined): [string, T][] =>
  record ? Object.entries(record) : [];

const ownOf = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** Layers as a change works on them: steps, the step each comes after, groups. */
type State = {
  steps: Map<string, Step>;
  after: Map<string, string | null>;
  groups: Map<string, StepGroup>;
};

function stateOf({ steps, groups }: SnapshotLayers): State {
  return {
    steps: new Map(steps.map((step) => [step.id, step])),
    after: new Map(
      steps.map((step, i) => [step.id, i ? steps[i - 1].id : null]),
    ),
    groups: new Map(Object.entries(groups)),
  };
}

/** The layers a state holds, in order; null when it doesn't hold together. */
function layersOf(state: State): SnapshotLayers | null {
  const next = new Map<string | null, string>();
  for (const [id, after] of state.after) {
    if (next.has(after)) return null;
    next.set(after, id);
  }
  const steps: Step[] = [];
  for (let at = next.get(null); at !== undefined; at = next.get(at)) {
    const step = state.steps.get(at);
    if (!step || steps.length >= state.steps.size) return null;
    steps.push(step);
  }
  if (steps.length !== state.steps.size) return null;
  return { steps, groups: Object.fromEntries(state.groups) };
}

/** A record's fields that `to` sets anew or has no more, against `from`. */
function fieldChanges(
  from: Record<string, unknown>,
  to: Record<string, unknown>,
  skip?: string,
): { set?: Record<string, unknown>; unset?: string[] } {
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  for (const [key, value] of Object.entries(to)) {
    if (key === skip || value === undefined) continue;
    if (!sameData(ownOf(from, key), value)) set[key] = value;
  }
  for (const [key, value] of Object.entries(from)) {
    if (key === skip || value === undefined) continue;
    if (ownOf(to, key) === undefined) unset.push(key);
  }
  return {
    ...(Object.keys(set).length ? { set } : {}),
    ...(unset.length ? { unset } : {}),
  };
}

function patchOf(from: Step, to: Step): StepPatch | null {
  const fields = fieldChanges(from, to, 'values');
  const { set: values, unset: unsetValues } = fieldChanges(
    from.values,
    to.values,
  );
  const patch: StepPatch = {
    ...fields,
    ...(values ? { values } : {}),
    ...(unsetValues ? { unsetValues } : {}),
  };
  return Object.keys(patch).length ? patch : null;
}

function patched(step: Step, patch: StepPatch): Step {
  let next = step;
  if (patch.set || patch.unset) {
    const fields: Record<string, unknown> = { ...step, ...patch.set };
    for (const key of patch.unset ?? []) delete fields[key];
    next = { ...(fields as Step), id: step.id, values: step.values };
  }
  if (patch.values || patch.unsetValues) {
    const values = { ...step.values, ...patch.values };
    for (const key of patch.unsetValues ?? []) delete values[key];
    next = { ...next, values };
  }
  return next;
}

/** Two field changes one after the other, as one. */
function composeFields(
  set1: Record<string, unknown> | undefined,
  unset1: string[] | undefined,
  set2: Record<string, unknown> | undefined,
  unset2: string[] | undefined,
): { set?: Record<string, unknown>; unset?: string[] } {
  const set = { ...set1 };
  for (const key of unset2 ?? []) delete set[key];
  Object.assign(set, set2);
  const unset = new Set(unset1);
  for (const key of Object.keys(set2 ?? {})) unset.delete(key);
  for (const key of unset2 ?? []) unset.add(key);
  return {
    ...(Object.keys(set).length ? { set } : {}),
    ...(unset.size ? { unset: [...unset] } : {}),
  };
}

function composePatches(first: StepPatch, then: StepPatch): StepPatch {
  const fields = composeFields(first.set, first.unset, then.set, then.unset);
  const { set: values, unset: unsetValues } = composeFields(
    first.values,
    first.unsetValues,
    then.values,
    then.unsetValues,
  );
  return {
    ...fields,
    ...(values ? { values } : {}),
    ...(unsetValues ? { unsetValues } : {}),
  };
}

/** A change without its empty parts. */
function compact(change: Required<LayersChange>): LayersChange {
  return Object.fromEntries(
    Object.entries(change).filter(([, part]) =>
      Array.isArray(part) ? part.length : Object.keys(part).length,
    ),
  );
}

/** How `from`'s layers become `to`'s. */
function changeOf(from: SnapshotLayers, to: SnapshotLayers): LayersChange {
  const steps: Record<string, Step> = {};
  const edits: Record<string, StepPatch> = {};
  const after: Record<string, string | null> = {};
  const edit = (old: Step, step: Step) => {
    const patch = old === step ? null : patchOf(old, step);
    if (patch) edits[step.id] = patch;
  };
  if (
    from.steps.length === to.steps.length &&
    from.steps.every((step, i) => step.id === to.steps[i].id)
  ) {
    // The same steps in the same order, most often: only values differ.
    to.steps.forEach((step, i) => {
      edit(from.steps[i], step);
    });
  } else {
    const was = new Map(
      from.steps.map((step, i) => [
        step.id,
        { step, after: i ? from.steps[i - 1].id : null },
      ]),
    );
    to.steps.forEach((step, i) => {
      const before = i ? to.steps[i - 1].id : null;
      const old = was.get(step.id);
      if (!old) {
        steps[step.id] = step;
        after[step.id] = before;
        return;
      }
      if (old.after !== before) after[step.id] = before;
      edit(old.step, step);
    });
  }
  const now = new Set(to.steps.map((step) => step.id));
  const groups: Record<string, StepGroup | null> = {};
  for (const [id, group] of Object.entries(to.groups)) {
    if (!sameData(ownOf(from.groups, id), group)) groups[id] = group;
  }
  for (const id of Object.keys(from.groups)) {
    if (!Object.hasOwn(to.groups, id)) groups[id] = null;
  }
  return compact({
    steps,
    edits,
    gone: from.steps.filter((step) => !now.has(step.id)).map((step) => step.id),
    after,
    groups,
  });
}

/** Makes a change to the state; false when it doesn't fit (damaged). */
function apply(state: State, change: LayersChange): boolean {
  for (const id of change.gone ?? []) {
    state.steps.delete(id);
    state.after.delete(id);
  }
  for (const [id, step] of entriesOf(change.steps)) state.steps.set(id, step);
  for (const [id, patch] of entriesOf(change.edits)) {
    const step = state.steps.get(id);
    if (!step) return false;
    state.steps.set(id, patched(step, patch));
  }
  for (const [id, after] of entriesOf(change.after)) state.after.set(id, after);
  for (const [id, group] of entriesOf(change.groups)) {
    if (group) state.groups.set(id, group);
    else state.groups.delete(id);
  }
  return true;
}

/** `first`, then `then`, as one change: what is between them is not kept. */
function composeChanges(first: LayersChange, then: LayersChange): LayersChange {
  const gone = new Set(then.gone);
  const replaced = then.steps ?? {};
  const later = then.edits ?? {};
  const steps: Record<string, Step> = {};
  const edits: Record<string, StepPatch> = {};
  for (const [id, step] of entriesOf(first.steps)) {
    if (gone.has(id) || Object.hasOwn(replaced, id)) continue;
    const patch = ownOf(later, id);
    steps[id] = patch ? patched(step, patch) : step;
  }
  for (const [id, patch] of entriesOf(first.edits)) {
    if (gone.has(id) || Object.hasOwn(replaced, id)) continue;
    const next = ownOf(later, id);
    edits[id] = next ? composePatches(patch, next) : patch;
  }
  Object.assign(steps, replaced);
  for (const [id, patch] of Object.entries(later)) {
    if (!Object.hasOwn(steps, id) && !Object.hasOwn(edits, id)) {
      edits[id] = patch;
    }
  }
  const after: Record<string, string | null> = {};
  for (const [id, before] of entriesOf(first.after)) {
    if (!gone.has(id)) after[id] = before;
  }
  Object.assign(after, then.after);
  return compact({
    steps,
    edits,
    gone: [
      ...new Set([
        ...(first.gone ?? []).filter((id) => !Object.hasOwn(replaced, id)),
        ...gone,
      ]),
    ],
    after,
    groups: { ...first.groups, ...then.groups },
  });
}

/**
 * The state of snapshot `index`: the newest's layers, then each change
 * back to it. Null when one doesn't fit.
 */
function stateAt(snapshots: readonly Snapshot[], index: number): State | null {
  const newest = snapshots.at(-1)?.layers;
  if (!newest || index < 0) return null;
  const state = stateOf(newest);
  for (let i = snapshots.length - 2; i >= index; i--) {
    const change = snapshots[i].change;
    if (!change || !apply(state, change)) return null;
  }
  return state;
}

/** A snapshot's layers, whole; null when there is no such one. */
export function snapshotLayers(
  snapshots: readonly Snapshot[],
  id: string,
): SnapshotLayers | null {
  const index = snapshots.findIndex((each) => each.id === id);
  if (index === -1) return null;
  if (index === snapshots.length - 1) return snapshots[index].layers ?? null;
  const state = stateAt(snapshots, index);
  return state && layersOf(state);
}

/** How many steps each snapshot's layers have, oldest first. */
export function snapshotLayerCounts(snapshots: readonly Snapshot[]): number[] {
  const counts = snapshots.map(() => 0);
  const newest = snapshots.at(-1)?.layers;
  if (!newest) return counts;
  const ids = new Set(newest.steps.map((step) => step.id));
  counts[counts.length - 1] = ids.size;
  for (let i = snapshots.length - 2; i >= 0; i--) {
    const change = snapshots[i].change;
    if (!change) break;
    for (const id of change.gone ?? []) ids.delete(id);
    for (const id of Object.keys(change.steps ?? {})) ids.add(id);
    counts[i] = ids.size;
  }
  return counts;
}

/** The snapshots people took, by name: without what the file came with. */
export const namedSnapshots = (snapshots: readonly Snapshot[]): Snapshot[] =>
  snapshots.filter((each) => !each.opened);

/** The layers the photo's file came with; null when it opened as a picture alone. */
export function openedLayers(
  snapshots: readonly Snapshot[],
): SnapshotLayers | null {
  const opened = snapshots.find((each) => each.opened);
  return opened ? snapshotLayers(snapshots, opened.id) : null;
}

/** The photo's layers as those its file came with, before any is taken; none for one with no layers (pages alone). */
export const keepOpened = (document: SnapshotLayers, at: number): Snapshot[] =>
  document.steps.some((step) => stepZone(step) === 'layer')
    ? [
        {
          id: crypto.randomUUID(),
          name: 'Opened',
          at,
          opened: true,
          layers: keptCopy(document, undefined),
        },
      ]
    : [];

/** What another photo on the same file has of these: what it came with alone. */
export function openedAlone(snapshots: readonly Snapshot[]): Snapshot[] {
  const opened = snapshots.find((each) => each.opened);
  const layers = opened && snapshotLayers(snapshots, opened.id);
  if (!opened || !layers) return [];
  const { change: _, ...info } = opened;
  return [{ ...info, layers }];
}

/** "Snapshot 3": the first name not taken. */
export function nextSnapshotName(snapshots: readonly Snapshot[]): string {
  const named = namedSnapshots(snapshots);
  const taken = new Set(named.map((each) => each.name));
  let n = named.length + 1;
  while (taken.has(`Snapshot ${n}`)) n += 1;
  return `Snapshot ${n}`;
}

/**
 * The layers of `document` to keep: a copy that is the newest snapshot's
 * own step or layer wherever it is the same, so they are held once.
 */
function keptCopy(
  { steps, groups }: SnapshotLayers,
  newest: SnapshotLayers | undefined,
): SnapshotLayers {
  const kept = newest?.steps ?? [];
  let byId: Map<string, Step> | undefined;
  return {
    steps: steps.map((step, i) => {
      // Where it was, most often; else found by its id.
      let old: Step | undefined = kept[i];
      if (old?.id !== step.id) {
        byId ??= new Map(kept.map((each) => [each.id, each]));
        old = byId.get(step.id);
      }
      return old && sameData(old, step) ? old : structuredClone(step);
    }),
    groups: Object.fromEntries(
      Object.entries(groups).map(([id, group]) => {
        const old = newest && ownOf(newest.groups, id);
        return [id, old && sameData(old, group) ? old : structuredClone(group)];
      }),
    ),
  };
}

/**
 * The document's layers as they are now, kept under a name as the newest
 * snapshot: the one before it keeps only how they differ. The snapshots
 * with it last.
 */
export function takeSnapshot(
  snapshots: readonly Snapshot[],
  document: PhotoDocument,
  name: string,
  at: number,
  id: string = crypto.randomUUID(),
): Snapshot[] {
  const newest = snapshots.at(-1);
  const layers = keptCopy(document, newest?.layers);
  const taken: Snapshot = { id, name: nameOf(name), at, layers };
  if (!newest?.layers) return [...snapshots, taken];
  const { layers: whole, ...info } = newest;
  const next = snapshots.slice(0, -1);
  next.push({ ...info, change: changeOf(layers, whole) }, taken);
  return next;
}

/** One of them with its small picture (`Snapshot.picture`). */
export const pictureSnapshot = (
  snapshots: readonly Snapshot[],
  id: string,
  picture: string,
): Snapshot[] =>
  snapshots.map((each) => (each.id === id ? { ...each, picture } : each));

/** Puts one taken away back where it was: `was` the snapshots as they were with it. Null when it can't be. */
export function putBackSnapshot(
  snapshots: readonly Snapshot[],
  was: readonly Snapshot[],
  id: string,
): Snapshot[] | null {
  const index = was.findIndex((each) => each.id === id);
  const layers = snapshotLayers(was, id);
  if (index < 0 || !layers || snapshots.some((each) => each.id === id)) {
    return null;
  }
  // Over the last of those before it that is still there.
  const before = new Set(was.slice(0, index).map((each) => each.id));
  const at = snapshots.findLastIndex((each) => before.has(each.id)) + 1;
  const { change: _change, layers: _layers, ...info } = was[index];
  const under = at > 0 ? snapshotLayers(snapshots, snapshots[at - 1].id) : null;
  const next = snapshots[at]
    ? snapshotLayers(snapshots, snapshots[at].id)
    : null;
  if ((at > 0 && !under) || (snapshots[at] && !next)) return null;
  const out = [...snapshots];
  if (under) {
    const { change: _c, layers: _l, ...older } = snapshots[at - 1];
    out[at - 1] = { ...older, change: changeOf(layers, under) };
  }
  out.splice(
    at,
    0,
    next ? { ...info, change: changeOf(next, layers) } : { ...info, layers },
  );
  return out;
}

/** Renames one; null when there is no such snapshot. */
export function renameSnapshot(
  snapshots: readonly Snapshot[],
  id: string,
  name: string,
): Snapshot[] | null {
  if (!namedSnapshots(snapshots).some((each) => each.id === id)) return null;
  return snapshots.map((each) =>
    each.id === id ? { ...each, name: nameOf(name) } : each,
  );
}

/**
 * Takes one away; null when there is no such snapshot. The one before it
 * then keeps how the one after becomes it, both changes as one.
 */
export function removeSnapshot(
  snapshots: readonly Snapshot[],
  id: string,
): Snapshot[] | null {
  const index = snapshots.findIndex((each) => each.id === id);
  if (index === -1 || snapshots[index].opened) return null;
  const last = snapshots.length - 1;
  if (index === 0 && index < last) return snapshots.slice(1);
  if (index === last) {
    if (index === 0) return [];
    const state = stateAt(snapshots, last - 1);
    const layers = state && layersOf(state);
    if (!layers) return [];
    const { change: _, ...info } = snapshots[last - 1];
    return [...snapshots.slice(0, last - 1), { ...info, layers }];
  }
  const older = snapshots[index - 1];
  const change = composeChanges(
    snapshots[index].change ?? {},
    older.change ?? {},
  );
  return [
    ...snapshots.slice(0, index - 1),
    { ...older, change },
    ...snapshots.slice(index + 1),
  ];
}

/**
 * Goes back to a snapshot: the photo's layers become the snapshot's, as one
 * edit (one undo). What is selected stays when it is still there. Null when
 * there is no such snapshot or the layers are the snapshot's already.
 */
export function restoreSnapshot(
  photo: PhotoDocument,
  snapshots: readonly Snapshot[],
  id: string,
): Edit | null {
  const snapshot = snapshots.find((each) => each.id === id);
  const layers = snapshot && snapshotLayers(snapshots, id);
  if (
    !snapshot ||
    !layers ||
    (sameData(layers.steps, photo.steps) &&
      sameData(layers.groups, photo.groups))
  ) {
    return null;
  }
  const { steps, groups } = structuredClone(layers);
  return {
    label: `Go back to ${snapshot.name}`,
    steps,
    groups,
    selection: photo.selection,
    result: undefined,
    // Its layers sit on its own crop, not the one there is now.
    placed: true,
  };
}

/** The newest snapshot whose layers are the photo's as they are; null when none is. */
export function snapshotNow(
  { steps, groups }: SnapshotLayers,
  snapshots: readonly Snapshot[],
): string | null {
  const newest = snapshots.at(-1)?.layers;
  if (!newest) return null;
  const state = stateOf(newest);
  for (let i = snapshots.length - 1; i >= 0; i--) {
    const { id, opened, change } = snapshots[i];
    if (i < snapshots.length - 1 && (!change || !apply(state, change))) {
      return null;
    }
    if (
      !opened &&
      state.steps.size === steps.length &&
      // The last changed first: most often what differs.
      steps.every((_, at) => {
        const step = steps[steps.length - 1 - at];
        return sameData(state.steps.get(step.id), step);
      }) &&
      sameData(Object.fromEntries(state.groups), groups) &&
      layersOf(state)?.steps.every((step, at) => step.id === steps[at].id)
    ) {
      return id;
    }
  }
  return null;
}

/**
 * Every step any snapshot's layers hold, each as it is there, once: the
 * newest's, and those each change makes (the rest are a newer one's).
 */
export function snapshotSteps(snapshots: readonly Snapshot[]): Step[] {
  const newest = snapshots.at(-1)?.layers;
  if (!newest) return [];
  const steps = [...newest.steps];
  const state = stateOf(newest);
  for (let i = snapshots.length - 2; i >= 0; i--) {
    const change = snapshots[i].change;
    if (!change || !apply(state, change)) break;
    for (const id of [
      ...Object.keys(change.steps ?? {}),
      ...Object.keys(change.edits ?? {}),
    ]) {
      const step = state.steps.get(id);
      if (step) steps.push(step);
    }
  }
  return steps;
}

/** The assets the snapshots' layers draw: kept with the work while they are. */
export const snapshotAssets = (snapshots: readonly Snapshot[]): string[] =>
  stepAssets(snapshotSteps(snapshots));

/**
 * The snapshots with `map` made to every step of every one's layers (a
 * step it leaves as it is stays): what each keeps stays only what differs.
 */
export function mapSnapshotSteps(
  snapshots: readonly Snapshot[],
  map: (step: Step) => Step,
): Snapshot[] {
  const last = snapshots.length - 1;
  const newest = snapshots[last]?.layers;
  if (!newest) return [...snapshots];
  const out = [...snapshots];
  out[last] = {
    ...snapshots[last],
    layers: { ...newest, steps: newest.steps.map(map) },
  };
  const state = stateOf(newest);
  for (let i = last - 1; i >= 0; i--) {
    const change = snapshots[i].change;
    if (!change) break;
    const bases = new Map(
      Object.keys(change.edits ?? {}).map((id) => [id, state.steps.get(id)]),
    );
    if (!apply(state, change)) break;
    const edits: Record<string, StepPatch> = {};
    for (const [id, patch] of entriesOf(change.edits)) {
      const base = bases.get(id);
      const step = state.steps.get(id);
      if (!base || !step) continue;
      const [from, to] = [map(base), map(step)];
      const next = from === base && to === step ? patch : patchOf(from, to);
      if (next) edits[id] = next;
    }
    out[i] = {
      ...snapshots[i],
      change: compact({
        steps: Object.fromEntries(
          entriesOf(change.steps).map(([id, step]) => [id, map(step)]),
        ),
        edits,
        gone: change.gone ?? [],
        after: change.after ?? {},
        groups: change.groups ?? {},
      }),
    };
  }
  return out;
}

/** Snapshots as kept: the newest's layers as a document with this version. */
export const savedSnapshots = (
  snapshots: readonly Snapshot[],
): SavedSnapshot[] =>
  snapshots.map(({ layers, ...each }) =>
    layers
      ? {
          ...each,
          layers: savedDocument({ ...layers, selection: { kind: 'output' } }),
        }
      : each,
  );

const isPatch = (value: unknown): value is StepPatch =>
  isObject(value) &&
  (value.set === undefined ||
    (isObject(value.set) && !Object.hasOwn(value.set, 'id'))) &&
  (value.unset === undefined || isStrings(value.unset)) &&
  (value.values === undefined || isObject(value.values)) &&
  (value.unsetValues === undefined || isStrings(value.unsetValues));

/** A kept change, checked; null when it is damaged. */
function readChange(value: unknown): LayersChange | null {
  if (!isObject(value)) return null;
  const { steps, edits, gone, after, groups } = value;
  const change: LayersChange = {};
  if (steps !== undefined) {
    if (
      !isObject(steps) ||
      !Object.entries(steps).every(
        ([id, step]) => isStep(step) && (step as { id?: unknown }).id === id,
      )
    ) {
      return null;
    }
    change.steps = steps as Record<string, Step>;
  }
  if (edits !== undefined) {
    if (!isObject(edits) || !Object.values(edits).every(isPatch)) return null;
    change.edits = edits as Record<string, StepPatch>;
  }
  if (gone !== undefined) {
    if (!isStrings(gone)) return null;
    change.gone = gone;
  }
  if (after !== undefined) {
    if (
      !isObject(after) ||
      !Object.values(after).every(
        (each) => each === null || typeof each === 'string',
      )
    ) {
      return null;
    }
    change.after = after as Record<string, string | null>;
  }
  if (groups !== undefined) {
    if (
      !isObject(groups) ||
      !Object.entries(groups).every(
        ([id, group]) =>
          group === null ||
          (isGroup(group) && (group as { id?: unknown }).id === id),
      )
    ) {
      return null;
    }
    change.groups = groups as Record<string, StepGroup | null>;
  }
  return change;
}

const infoOf = (entry: Record<string, unknown>) => ({
  id: entry.id as string,
  name: nameOf(typeof entry.name === 'string' ? entry.name : ''),
  at: typeof entry.at === 'number' ? entry.at : 0,
  ...(isPicture(entry.picture) ? { picture: entry.picture } : {}),
  ...(entry.opened === true ? { opened: true as const } : {}),
});

const isPicture = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:image/');

const isEntry = (value: unknown): value is Record<string, unknown> =>
  isObject(value) && typeof value.id === 'string' && value.id !== '';

/**
 * Kept snapshots read back. One whose change is damaged (or makes layers a
 * document would refuse) is left out with
 * every older one (they are reached through it); the newest's document
 * from another version of the app throws, as a document would. Snapshots
 * kept whole each (before they kept what differs) are not read.
 */
export function readSnapshots(raw: unknown): Snapshot[] {
  if (!Array.isArray(raw)) return [];
  const last = raw.at(-1);
  if (!isEntry(last) || !isObject(last.layers)) return [];
  let newest: PhotoDocument;
  try {
    newest = readDocument(last.layers);
  } catch (error) {
    if (isOtherVersion(error)) throw error;
    return [];
  }
  const layers = { steps: newest.steps, groups: newest.groups };
  // Newest first, while they read.
  const read: Snapshot[] = [{ ...infoOf(last), layers }];
  const state = stateOf(layers);
  for (let i = raw.length - 2; i >= 0; i--) {
    const entry = raw[i];
    const change = isEntry(entry) ? readChange(entry.change) : null;
    if (!change || !apply(state, change)) break;
    // What it makes is checked as a document's layers are: each step it
    // patched still a step, and the layers still in one order.
    const edited = Object.keys(change.edits ?? {});
    if (
      !edited.every((id) => isStep(state.steps.get(id))) ||
      !layersOf(state)
    ) {
      break;
    }
    read.push({ ...infoOf(entry), change });
  }
  return read.reverse();
}
