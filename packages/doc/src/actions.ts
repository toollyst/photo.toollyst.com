import { type Area, areaAssets, stableStringify } from '@photo/engine';

import { stepAssets } from './bake';
import type {
  DocumentLayout,
  PhotoDocument,
  Step,
  StepGroup,
} from './document';
import type { Edit } from './edit';
import { ownKeys, sentStep } from './mask-sent';
import { groupChain } from './read';
import { mapped } from './relinked';

/*
 * Photoshop's Actions: edits a person made, recorded by name and played
 * again on other photos (Batch). An action is a list of commands, one for
 * each undo step of the recording: the steps and layers it added (with
 * where they went), the values it changed, what it moved, hid, took away,
 * and the area and guides it set. A step the photo had already is found
 * on another photo by its kind and its place among those of its kind (in
 * a layer of the same name when it has one), as Lightroom's Sync finds
 * its settings; one the action made is followed by its own reference, so
 * a later command changes what an earlier one added. Pixels made from the
 * recorded photo (a merge, a stamp, a pasted picture) can't be played on
 * another: those commands are kept, marked, and skipped.
 */

/** A step: one the action made (its `ref`), or one the photo had. */
export type StepTarget =
  | { ref: string }
  | { toolId: string; nth: number; layer?: string };

/** A layer (board): one the action made, or one the photo had, by name. */
export type LayerTarget = { ref: string } | { name: string; nth: number };

export type RecordedStep = Omit<Step, 'id' | 'groupId'>;
export type RecordedGroup = Omit<StepGroup, 'id' | 'parent'>;

export type ActionCommand = {
  /** What undo called the edit: "Add Curves". */
  label: string;
  /** Off, playing passes it by (Photoshop's check box). */
  on: boolean;
  /** It holds pixels of the photo it was recorded on: never played. */
  pixels?: true;
  removed?: StepTarget[];
  groupsAdded?: {
    ref: string;
    group: RecordedGroup;
    parent: LayerTarget | null;
  }[];
  added?: {
    ref: string;
    step: RecordedStep;
    layer: LayerTarget | null;
    /** The step it went above; null at the bottom. */
    below: StepTarget | null;
  }[];
  changed?: {
    target: StepTarget;
    values?: Record<string, unknown>;
    overrides?: Record<string, unknown>;
    enabled?: boolean;
    locked?: boolean;
    /** Moved onto another layer, or off every layer (null). */
    layer?: LayerTarget | null;
  }[];
  moved?: { target: StepTarget; below: StepTarget | null }[];
  groupsChanged?: {
    target: LayerTarget;
    change: Partial<RecordedGroup>;
    parent?: LayerTarget | null;
  }[];
  groupsRemoved?: LayerTarget[];
  /** The area selected after it; null when none. */
  area?: Area | null;
  /** The guides, grid, units and resolution after it. */
  layout?: DocumentLayout;
};

export type PhotoAction = {
  id: string;
  name: string;
  commands: ActionCommand[];
};

/** An action in short, to list it: its commands' labels, never their values. */
export type ActionSummary = {
  id: string;
  name: string;
  commands: Pick<ActionCommand, 'label' | 'on' | 'pixels'>[];
};

export const actionSummary = (action: PhotoAction): ActionSummary => ({
  id: action.id,
  name: action.name,
  commands: action.commands.map(({ label, on, pixels }) => ({
    label,
    on,
    ...(pixels ? { pixels } : {}),
  })),
});

const same = (a: unknown, b: unknown) =>
  stableStringify(a ?? null) === stableStringify(b ?? null);

const GROUP_FIELDS = [
  'name',
  'enabled',
  'board',
  'adjusts',
  'locked',
  'passThrough',
] as const;

/* Finding steps and layers */

/** The name of the layer a step is on, when it is on one. */
const layerOf = (photo: PhotoDocument, step: Step) =>
  step.groupId ? photo.groups[step.groupId]?.name : undefined;

/** Steps of a kind on a layer of that name (or on none), in order. */
const kin = (
  photo: PhotoDocument,
  toolId: string,
  layer: string | undefined,
  skip: ReadonlySet<string>,
) =>
  photo.steps.filter(
    (step) =>
      step.toolId === toolId &&
      !skip.has(step.id) &&
      layerOf(photo, step) === layer,
  );

/** Layers of a name, in the order their steps come. */
const namesake = (
  photo: PhotoDocument,
  name: string,
  skip: ReadonlySet<string>,
) => {
  const first = (id: string) => {
    const at = photo.steps.findIndex((step) =>
      groupChain(photo.groups, step.groupId).includes(id),
    );
    return at < 0 ? Number.POSITIVE_INFINITY : at;
  };
  return Object.keys(photo.groups)
    .filter((id) => !skip.has(id) && photo.groups[id].name === name)
    .sort((a, b) => first(a) - first(b));
};

/**
 * How a recording finds each step of `photo` again: by its id when the
 * recording made it (`known`), else the nth step of its kind on a layer of
 * that name. All at once, in one walk (RT-149: looking each up apart was
 * slow on a 30,000-layer design). The nth counts only the steps before it.
 */
function stepTargets(photo: PhotoDocument, known: ReadonlySet<string>) {
  const targets = new Map<string, StepTarget>();
  const counts = new Map<string, number>();
  for (const step of photo.steps) {
    if (known.has(step.id)) {
      targets.set(step.id, { ref: step.id });
      continue;
    }
    const layer = layerOf(photo, step);
    const kind = `${step.toolId}\u0000${layer ?? '\u0001'}`;
    const nth = counts.get(kind) ?? 0;
    counts.set(kind, nth + 1);
    targets.set(
      step.id,
      layer === undefined
        ? { toolId: step.toolId, nth }
        : { toolId: step.toolId, nth, layer },
    );
  }
  return (id: string): StepTarget | null => targets.get(id) ?? null;
}

function layerTarget(
  photo: PhotoDocument,
  id: string | undefined,
  known: ReadonlySet<string>,
): LayerTarget | null {
  if (!id) return null;
  if (known.has(id)) return { ref: id };
  const group = photo.groups[id];
  if (!group) return null;
  return {
    name: group.name,
    nth: namesake(photo, group.name, known).indexOf(id),
  };
}

/* Recording */

const strip = <T extends { id: string }>(item: T) => {
  const { id: _id, ...rest } = item;
  return rest;
};

/** A photo's steps as another is to have them (`sentStep`); one that doesn't go to others is recorded as it is, with its pixels. */
function played(photo: PhotoDocument): PhotoDocument {
  let same = true;
  const steps = photo.steps.map((step) => {
    const sent = sentStep(photo, step) ?? step;
    if (sent !== step) same = false;
    return sent;
  });
  return same ? photo : { ...photo, steps };
}

/**
 * One undo step of a recording as a command: what `to` has that
 * `from` hadn't, and what changed. `known` holds the ids of the steps
 * and layers made earlier in the recording (it is added to). Null when
 * nothing it records changed.
 */
export function recordCommand(
  from: PhotoDocument,
  to: PhotoDocument,
  label: string,
  known: Set<string>,
): ActionCommand | null {
  const [before, after] = [played(from), played(to)];
  const had = new Map(before.steps.map((step) => [step.id, step]));
  const has = new Set(after.steps.map((step) => step.id));
  const command: ActionCommand = { label, on: true };
  let pixels = false;

  const gone = before.steps.filter((step) => !has.has(step.id));
  const targetBefore = gone.length ? stepTargets(before, known) : null;
  const removed = gone.flatMap((step) => targetBefore?.(step.id) ?? []);
  const groupsRemoved = Object.keys(before.groups)
    .filter((id) => !after.groups[id])
    .flatMap((id) => layerTarget(before, id, known) ?? []);

  const newGroups = Object.keys(after.groups).filter(
    (id) => !before.groups[id],
  );
  for (const id of newGroups) known.add(id);
  const groupsAdded = newGroups.map((id) => {
    const { parent, ...group } = after.groups[id];
    return {
      ref: id,
      group: strip(group),
      parent: layerTarget(after, parent, known),
    };
  });

  // Known before any target is read: a step's target counts only the
  // steps before it, which the walk below has made known by then anyway.
  for (const step of after.steps) if (!had.has(step.id)) known.add(step.id);
  const target = stepTargets(after, known);

  const added: NonNullable<ActionCommand['added']> = [];
  for (const [index, step] of after.steps.entries()) {
    if (had.has(step.id)) continue;
    const below = after.steps[index - 1];
    const { groupId, ...rest } = step;
    if (stepAssets([step]).length) pixels = true;
    added.push({
      ref: step.id,
      step: structuredClone(strip(rest as Step)),
      layer: layerTarget(after, groupId, known),
      below: below ? target(below.id) : null,
    });
  }

  const changed: NonNullable<ActionCommand['changed']> = [];
  for (const step of after.steps) {
    const was = had.get(step.id);
    if (!was) continue;
    const change: Omit<
      NonNullable<ActionCommand['changed']>[number],
      'target'
    > = {};
    // What is of its photo alone stays with it.
    const own = ownKeys(step);
    const keys = [
      ...new Set([...Object.keys(was.values), ...Object.keys(step.values)]),
    ].filter(
      (key) => !own.includes(key) && !same(was.values[key], step.values[key]),
    );
    if (keys.length) {
      change.values = Object.fromEntries(
        keys.map((key) => [key, structuredClone(step.values[key])]),
      );
      const assets = new Set(stepAssets([step]));
      if (keys.some((key) => assets.has(step.values[key] as string))) {
        pixels = true;
      }
    }
    if (!same(was.overrides, step.overrides)) {
      change.overrides = structuredClone(step.overrides ?? {});
    }
    if (was.enabled !== step.enabled) change.enabled = step.enabled;
    if (Boolean(was.locked) !== Boolean(step.locked)) {
      change.locked = Boolean(step.locked);
    }
    if (was.groupId !== step.groupId) {
      change.layer = layerTarget(after, step.groupId, known);
    }
    // Its target is looked up only once something changed.
    if (Object.keys(change).length) {
      changed.push({ target: target(step.id) as StepTarget, ...change });
    }
  }

  // Moved: the steps both have, in another order among themselves.
  const common = (photo: PhotoDocument) =>
    photo.steps.filter(
      (step) => had.has(step.id) && has.has(step.id) && !known.has(step.id),
    );
  const was = common(before).map((step) => step.id);
  const now = common(after).map((step) => step.id);
  const moved: NonNullable<ActionCommand['moved']> = [];
  if (!same(was, now)) {
    const wasAt = new Map(was.map((id, at) => [id, at]));
    const at = new Map(after.steps.map((step, index) => [step.id, index]));
    for (const [index, id] of now.entries()) {
      if (was[(wasAt.get(id) ?? 0) - 1] === now[index - 1]) continue;
      const below = after.steps[(at.get(id) ?? 0) - 1];
      moved.push({
        target: target(id) as StepTarget,
        below: below ? target(below.id) : null,
      });
    }
  }

  const groupsChanged: NonNullable<ActionCommand['groupsChanged']> = [];
  for (const [id, group] of Object.entries(after.groups)) {
    const old = before.groups[id];
    if (!old) continue;
    const change = Object.fromEntries(
      GROUP_FIELDS.filter((key) => !same(old[key], group[key])).map((key) => [
        key,
        group[key],
      ]),
    ) as Partial<RecordedGroup>;
    const parent = old.parent !== group.parent;
    if (!Object.keys(change).length && !parent) continue;
    groupsChanged.push({
      target: layerTarget(before, id, known) as LayerTarget,
      change,
      ...(parent ? { parent: layerTarget(after, group.parent, known) } : {}),
    });
  }

  if (removed.length) command.removed = removed;
  if (groupsAdded.length) command.groupsAdded = groupsAdded;
  if (added.length) command.added = added;
  if (changed.length) command.changed = changed;
  if (moved.length) command.moved = moved;
  if (groupsChanged.length) command.groupsChanged = groupsChanged;
  if (groupsRemoved.length) command.groupsRemoved = groupsRemoved;
  if (!same(before.area, after.area)) {
    command.area = after.area ? structuredClone(after.area) : null;
    if (areaAssets(after.area).length) pixels = true;
  }
  if (!same(before.layout, after.layout)) {
    command.layout = structuredClone(after.layout ?? {});
  }
  if (Object.keys(command).length === 2) return null;
  if (pixels) command.pixels = true;
  return command;
}

/** Undo steps in order (each `before` → `after`) as an action's commands. */
export function recordCommands(
  entries: readonly {
    label: string;
    before: PhotoDocument;
    after: PhotoDocument;
  }[],
): ActionCommand[] {
  const known = new Set<string>();
  return entries.flatMap(
    (entry) =>
      recordCommand(entry.before, entry.after, entry.label, known) ?? [],
  );
}

/* Playing */

/**
 * An action played on a photo, as one undo: each command that is on, in
 * order. One that finds nothing it changes there, or holds pixels of the
 * photo it was recorded on, is passed by and named in `skipped`. Null when
 * none plays.
 */
export function playAction(
  photo: PhotoDocument,
  action: Pick<PhotoAction, 'commands'>,
): Edit<{ played: number; skipped: string[] }> | null {
  let now: PhotoDocument = {
    ...photo,
    steps: [...photo.steps],
    groups: { ...photo.groups },
  };
  const ids = new Map<string, string>();
  const skipped: string[] = [];
  let played = 0;

  for (const command of action.commands) {
    if (!command.on) continue;
    if (command.pixels) {
      skipped.push(command.label);
      continue;
    }
    const made = new Map(ids);
    const done = playCommand(now, command, made);
    if (!done) {
      skipped.push(command.label);
      continue;
    }
    now = done;
    for (const [ref, id] of made) ids.set(ref, id);
    played++;
  }
  if (!played) return null;

  // Swatches and graphic styles of the recorded photo this one hasn't.
  const swatches = new Set((now.library?.swatches ?? []).map((s) => s.id));
  const looks = new Set((now.library?.graphicStyles ?? []).map((s) => s.id));
  const steps = now.steps.map((step) => {
    const links = Object.fromEntries(
      Object.entries(step.links ?? {}).filter(([, id]) => swatches.has(id)),
    );
    const next: Step = { ...step };
    if (Object.keys(links).length) next.links = links;
    else delete next.links;
    if (next.graphicStyle && !looks.has(next.graphicStyle)) {
      delete next.graphicStyle;
    }
    return next;
  });
  return {
    label: 'Play action',
    steps,
    groups: now.groups,
    selection: now.selection,
    area: now.area ?? null,
    ...(now.layout ? { layout: now.layout } : {}),
    result: { played, skipped },
  };
}

/** One command played; null when something it changes isn't there. */
function playCommand(
  photo: PhotoDocument,
  command: ActionCommand,
  ids: Map<string, string>,
): PhotoDocument | null {
  let steps = [...photo.steps];
  const groups = { ...photo.groups };
  const view = (): PhotoDocument => ({ ...photo, steps, groups });
  const made = () => new Set(ids.values());

  const findStep = (target: StepTarget | null): string | null | undefined => {
    if (!target) return null;
    if ('ref' in target) {
      const id = ids.get(target.ref);
      return id && steps.some((step) => step.id === id) ? id : undefined;
    }
    const skip = made();
    const doc = view();
    const named = kin(doc, target.toolId, target.layer, skip)[target.nth];
    const any = steps.filter(
      (step) => step.toolId === target.toolId && !skip.has(step.id),
    )[target.nth];
    return (named ?? (target.layer === undefined ? undefined : any))?.id;
  };
  const findLayer = (target: LayerTarget | null): string | null | undefined => {
    if (!target) return null;
    if ('ref' in target) {
      const id = ids.get(target.ref);
      return id && groups[id] ? id : undefined;
    }
    return namesake(view(), target.name, made())[target.nth];
  };
  const put = (step: Step, below: string | null | undefined) => {
    steps = steps.filter((each) => each.id !== step.id);
    let at: number;
    if (below === undefined) {
      at = steps.length;
    } else if (below === null) {
      const first = step.groupId
        ? steps.findIndex((each) => each.groupId === step.groupId)
        : -1;
      at = Math.max(0, first);
    } else {
      at = steps.findIndex((each) => each.id === below) + 1;
    }
    steps.splice(at, 0, step);
  };

  for (const target of command.removed ?? []) {
    const id = findStep(target);
    if (!id) return null;
    steps = steps.filter((step) => step.id !== id);
  }
  for (const each of command.groupsAdded ?? []) {
    ids.set(each.ref, crypto.randomUUID());
  }
  for (const each of command.groupsAdded ?? []) {
    const id = ids.get(each.ref) as string;
    const parent = findLayer(each.parent);
    if (parent === undefined) return null;
    groups[id] = {
      ...structuredClone(each.group),
      id,
      ...(parent ? { parent } : {}),
    };
  }
  for (const each of command.added ?? []) {
    ids.set(each.ref, crypto.randomUUID());
  }
  for (const each of command.added ?? []) {
    const layer = findLayer(each.layer);
    if (layer === undefined) return null;
    const step: Step = {
      ...mapped(structuredClone(each.step), ids),
      id: ids.get(each.ref) as string,
      ...(layer ? { groupId: layer } : {}),
    };
    put(step, findStep(each.below));
  }
  for (const change of command.changed ?? []) {
    const id = findStep(change.target);
    if (!id) return null;
    let layer: string | null | undefined;
    if (change.layer !== undefined) {
      layer = findLayer(change.layer);
      if (layer === undefined) return null;
    }
    steps = steps.map((step) => {
      if (step.id !== id) return step;
      const next: Step = {
        ...step,
        values: {
          ...step.values,
          ...mapped(structuredClone(change.values ?? {}), ids),
        },
      };
      if (change.overrides) next.overrides = mapped(change.overrides, ids);
      if (change.enabled !== undefined) next.enabled = change.enabled;
      if (change.locked !== undefined) {
        if (change.locked) next.locked = true;
        else delete next.locked;
      }
      if (layer !== undefined) {
        if (layer) next.groupId = layer;
        else delete next.groupId;
      }
      return next;
    });
  }
  for (const move of command.moved ?? []) {
    const id = findStep(move.target);
    const step = steps.find((each) => each.id === id);
    if (!step) return null;
    put(step, findStep(move.below));
  }
  for (const each of command.groupsChanged ?? []) {
    const id = findLayer(each.target);
    if (!id) return null;
    const next: StepGroup = { ...groups[id], ...structuredClone(each.change) };
    if (each.parent !== undefined) {
      const parent = findLayer(each.parent);
      if (parent === undefined) return null;
      if (parent) next.parent = parent;
      else delete next.parent;
    }
    groups[id] = next;
  }
  for (const target of command.groupsRemoved ?? []) {
    const id = findLayer(target);
    if (!id) return null;
    delete groups[id];
  }
  return {
    ...photo,
    steps,
    groups,
    ...(command.area === undefined
      ? {}
      : {
          area:
            command.area === null ? undefined : structuredClone(command.area),
        }),
    ...(command.layout === undefined
      ? {}
      : { layout: structuredClone(command.layout) }),
  };
}

/* Keeping */

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Actions as kept: those with an id, a name and commands that read. */
export function readActions(kept: unknown): PhotoAction[] {
  if (!Array.isArray(kept)) return [];
  const seen = new Set<string>();
  return kept.flatMap((item) => {
    if (!isObject(item) || typeof item.id !== 'string' || seen.has(item.id)) {
      return [];
    }
    if (typeof item.name !== 'string' || !Array.isArray(item.commands)) {
      return [];
    }
    seen.add(item.id);
    const commands = item.commands
      .filter(
        (command): command is ActionCommand =>
          isObject(command) && typeof command.label === 'string',
      )
      .map((command) => ({ ...command, on: command.on !== false }));
    return [{ id: item.id, name: item.name, commands }];
  });
}

/**
 * A command of an action turned on or off, or its values changed: those
 * of the last step it adds that isn't a layer's own, else of the first
 * step it changes. Null when there is no such command or nothing changes.
 */
export function changeActionCommand(
  action: PhotoAction,
  index: number,
  change: { on?: boolean; values?: Record<string, unknown> },
): PhotoAction | null {
  const command = action.commands[index];
  if (!command) return null;
  const next: ActionCommand = structuredClone(command);
  if (change.on !== undefined) next.on = change.on;
  if (change.values) {
    const added = [...(next.added ?? [])]
      .reverse()
      .find((each) => each.step.toolId !== 'layer:board');
    const target = added?.step ?? next.changed?.[0];
    if (!target) return null;
    target.values = { ...target.values, ...structuredClone(change.values) };
  }
  if (same(next, command)) return null;
  return {
    ...action,
    commands: action.commands.map((each, i) => (i === index ? next : each)),
  };
}
