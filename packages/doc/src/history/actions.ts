import {
  type Area,
  areaAssets,
  defaultValues,
  type Gathered,
  isLutAsset,
  type LensProfile,
  type Size,
  stableStringify,
  turnedField,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { settleOn } from '../canvas/reframe';
import type {
  DocumentLayout,
  PhotoDocument,
  Step,
  StepGroup,
} from '../document';
import { type Edit, settle } from '../edit';
import { bakeFlow, type Flow, isFlowProblem, type PhotoPorts } from '../flows';
import { mapped } from '../layers/relinked';
import { isThingStep } from '../layers/thing-step';
import { ownKeys, sentArea, sentStep } from '../mask/mask-sent';
import { autoSettingsFlow } from '../photo/auto-settings';
import { depthFocusFlow, isUnfocused } from '../photo/depth-focus';
import { ADJUST_TOOL, type DevelopOn } from '../photo/develop-values';
import { type EdgesPorts, findEdges, setEdges } from '../photo/edge-stretch';
import { setFlatField } from '../photo/flat-field';
import {
  levelByLens,
  type Stood,
  standByGathered,
} from '../photo/lens-gathered';
import { setLensProfile } from '../photo/lens-profile';
import {
  canStand,
  lensLevelDocument,
  levelBy,
  levelDocument,
  setPerspective,
  wallsDocument,
} from '../photo/lens-stand';
import { ownIndex } from '../photo/own';
import { hasMany, ownStep } from '../photo/own-steps';
import { rawStep } from '../photo/raw';
import {
  bothOnAdjust,
  LIGHT_KEYS,
  onAdjust,
  onCamera,
} from '../photo/sync-light';
import { BOARD_TOOL, groupChain, RAW_TOOL, stepZone, zoneSpans } from '../read';
import { type Bake, stepAssets } from '../retouch/bake';
import { dustFlow } from '../retouch/dust';
import type { Again } from './again';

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

/**
 * A step: one the action made (its `ref`), the photo's own of a kind (its
 * exposure, its crop: made where there is none), or another it had.
 */
export type StepTarget =
  | { ref: string }
  | { toolId: string; own: true }
  | { toolId: string; nth: number; layer?: string };

/** A layer (board): one the action made, or one the photo had, by name. */
export type LayerTarget = { ref: string } | { name: string; nth: number };

export type RecordedStep = Omit<Step, 'id' | 'groupId'>;
export type RecordedGroup = Omit<StepGroup, 'id' | 'parent'>;

/** What an edit did, as an action keeps it. */
export type Changes = {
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
    /** It went over all there was, or all of its layer: so it goes, whatever is there. */
    onTop?: true;
  }[];
  changed?: {
    target: StepTarget;
    /** The kind of one the action made. */
    toolId?: string;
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

/** What is asked of each photo anew (`Again`), the layers of a bake found as a command's are. */
export type AskedAgain = (
  | Exclude<Again, { find: 'bake' }>
  | {
      find: 'bake';
      kind: Bake['kind'];
      of: ({ step: StepTarget } | { layer: LayerTarget })[];
    }
) & {
  /** What it was on the photo recorded is set as it is instead. */
  off?: true;
};

export type ActionCommand = Changes & {
  /** What undo called the edit: "Add Curves". */
  label: string;
  /** Off, playing passes it by (Photoshop's check box). */
  on: boolean;
  /** It holds pixels of the photo it was recorded on: never played. */
  pixels?: true;
  /**
   * What it did to the crop, the size and the turn: done first, and the
   * layers a photo has go along as they do by hand.
   */
  canvas?: Changes;
  /** It was worked out from the photo: asked of each it plays on. */
  again?: AskedAgain;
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

/** A command that was passed by, and why: it holds the first photo's pixels, what it changes isn't there, or what it looks for isn't in the photo. */
export type SkippedCommand = {
  label: string;
  why: 'pixels' | 'missing' | 'unfound';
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
  'mark',
] as const;

/* Finding steps and layers */

/** The photo's own step of a kind: its develop settings, its crop, its lens. What is laid over it (a title, a fill) is none. */
const ownOf = (photo: PhotoDocument, toolId: string): Step | undefined => {
  const own = ownStep(photo, toolId);
  return own && !isThingStep(own)
    ? own
    : photo.steps.find(
        (step) => step.toolId === toolId && stepZone(step) === 'canvas',
      );
};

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
  const own = new Set(
    [...new Set(photo.steps.map((step) => step.toolId))].flatMap(
      (toolId) => ownOf(photo, toolId)?.id ?? [],
    ),
  );
  for (const step of photo.steps) {
    if (known.has(step.id)) {
      targets.set(step.id, { ref: step.id });
      continue;
    }
    if (own.has(step.id)) {
      targets.set(step.id, { toolId: step.toolId, own: true });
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

/** A photo's steps as another is to have them (`sentStep`), what is of its camera data left out; one that doesn't go to others is recorded as it is, with its pixels. */
function played(photo: PhotoDocument): PhotoDocument {
  return {
    ...photo,
    steps: photo.steps.flatMap((step) =>
      step.toolId === RAW_TOOL ? [] : (sentStep(photo, step) ?? step),
    ),
    ...(photo.area ? { area: sentArea(photo.area) } : {}),
  };
}

/** The ids of steps and layers made earlier in a recording. */
type Known = Set<string>;

export type RecordHow = {
  /** The photo's own size: what a crop moves is told apart from what the edit did. */
  size?: Size;
  /** Whether an asset came from outside the photo (a logo put on it): it goes along. */
  isBrought?: (asset: string) => boolean;
};

/** An edit of a recording: how it was before and after, and what it asked of the photo. */
export type RecordedEdit = {
  label: string;
  before: PhotoDocument;
  after: PhotoDocument;
  again?: Again;
};

const isCanvas = (step: Step) => stepZone(step) === 'canvas';

/** A document with another's crop, size and turn, its layers gone along (`settleOn`); null when they are the same. */
function withCanvasOf(
  photo: PhotoDocument,
  other: PhotoDocument,
  size: Size | undefined,
): { bare: PhotoDocument; along: PhotoDocument } | null {
  const canvas = other.steps.filter(isCanvas);
  if (!size || same(photo.steps.filter(isCanvas), canvas)) return null;
  const bare = {
    ...photo,
    steps: [...canvas, ...photo.steps.filter((step) => !isCanvas(step))],
  };
  const { steps, groups, selection } = bare;
  const edit = { label: '', steps, groups, selection, result: undefined };
  return { bare, along: settleOn(photo, edit, size) };
}

/**
 * One undo step of a recording as a command: what `after` has that
 * `before` hadn't, and what changed. `known` holds the ids of the steps
 * and layers made earlier in the recording (it is added to). Null when
 * nothing it records changed.
 */
export function recordCommand(
  { label, before: from, after: to, again }: RecordedEdit,
  known: Known,
  { size, isBrought = () => false }: RecordHow = {},
): ActionCommand | null {
  // What a RAW has on its camera's data is any photo's exposure to another.
  const [had, has] = bothOnAdjust(from, to);
  const [before, after] = [played(had), played(has)];
  const asked = again && askedAgain(before, again, known);
  const cut = withCanvasOf(before, after, size);
  const canvas = cut && changesIn(before, cut.bare, known);
  const rest = changesIn(cut?.along ?? before, after, known);
  if (!canvas && !rest) return null;
  const isBaked = asked?.find === 'bake';
  const pixels =
    !isBaked &&
    changesAssets(rest ?? {}).some(
      (asset) => !isLutAsset(asset) && !isBrought(asset),
    );
  return {
    label,
    on: true,
    ...(canvas ? { canvas } : {}),
    ...(isBaked ? withoutPixels(rest ?? {}) : rest),
    ...(asked ? { again: asked } : {}),
    ...(pixels ? { pixels } : {}),
  };
}

/** What a command's own steps draw is baked on each photo: none of the first's is kept. */
const withoutPixels = (changes: Changes): Changes => ({
  ...changes,
  ...(changes.added
    ? {
        added: changes.added.map((each) => ({
          ...each,
          step: { toolId: each.step.toolId, values: {}, enabled: true },
        })),
      }
    : {}),
});

/** What was asked of the photo, told so that another's layers answer it. */
function askedAgain(
  photo: PhotoDocument,
  again: Again,
  known: Known,
): AskedAgain | null {
  if (again.find !== 'bake') return again;
  const { bake } = again;
  if (bake.kind === 'stamp') return { find: 'bake', kind: 'stamp', of: [] };
  const target = stepTargets(photo, known);
  type Of = { step: StepTarget } | { layer: LayerTarget };
  const ids = bake.kind === 'merge' ? bake.ids : [bake.id];
  const of = ids.flatMap((id): Of[] => {
    const step = target(id);
    if (step) return [{ step }];
    const layer = layerTarget(photo, id, known);
    return layer ? [{ layer }] : [];
  });
  return of.length ? { find: 'bake', kind: bake.kind, of } : null;
}

/** The assets a command's steps name: a color table, a logo, pixels of the photo. */
const changesAssets = ({ added, changed, area }: Changes): string[] => [
  ...stepAssets(
    (added ?? []).map(({ step }): Step => ({ ...step, id: 'added' })),
  ),
  ...stepAssets(
    (changed ?? []).flatMap(({ target, values, toolId }): Step[] =>
      values
        ? [
            {
              id: 'changed',
              toolId: 'toolId' in target ? target.toolId : (toolId ?? ''),
              values: values as Step['values'],
              enabled: true,
            },
          ]
        : [],
    ),
  ),
  ...areaAssets(area ?? undefined),
];

/** The files an action's commands draw: kept with it, as its photo lets them go. */
export const actionAssets = ({
  commands,
}: Pick<PhotoAction, 'commands'>): string[] => [
  ...new Set(
    commands.flatMap((command) =>
      command.pixels ? [] : changesAssets(command),
    ),
  ),
];

/** What `after` has that `before` hadn't, and what changed; null when nothing did. */
function changesIn(
  before: PhotoDocument,
  after: PhotoDocument,
  known: Known,
): Changes | null {
  const had = new Map(before.steps.map((step) => [step.id, step]));
  const has = new Set(after.steps.map((step) => step.id));
  const changes: Changes = {};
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
  // The photo's own of a kind is no layer the action makes: it is set.
  const isOwn = ({ id, toolId }: Step) =>
    !hasMany(toolId) && ownOf(after, toolId)?.id === id;
  for (const step of after.steps) {
    if (!had.has(step.id) && !isOwn(step)) known.add(step.id);
  }
  const target = stepTargets(after, known);

  const added: NonNullable<Changes['added']> = [];
  const changed: NonNullable<Changes['changed']> = [];
  for (const [index, step] of after.steps.entries()) {
    if (had.has(step.id)) continue;
    if (isOwn(step)) {
      const tool = getTool(step.toolId);
      const start = tool ? defaultValues(tool) : {};
      changed.push({
        target: { toolId: step.toolId, own: true },
        values: Object.fromEntries(
          Object.entries(structuredClone(step.values)).filter(
            ([key, value]) => !same(value, start[key]),
          ),
        ),
        ...(step.enabled ? {} : { enabled: false }),
      });
      continue;
    }
    const below = after.steps[index - 1];
    const { groupId, ...rest } = step;
    const inLayer = !!groupId && !!before.groups[groupId];
    const isUnder = after.steps
      .slice(index + 1)
      .some(
        (each) =>
          had.has(each.id) &&
          stepZone(each) === 'layer' &&
          (!inLayer || each.groupId === groupId),
      );
    added.push({
      ref: step.id,
      step: structuredClone(strip(rest as Step)),
      layer: layerTarget(after, groupId, known),
      below: below ? target(below.id) : null,
      ...(isUnder || stepZone(step) !== 'layer' ? {} : { onTop: true }),
    });
  }

  for (const step of after.steps) {
    const was = had.get(step.id);
    if (!was) continue;
    const change: Omit<
      NonNullable<Changes['changed']>[number],
      'target' | 'toolId'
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
      const to = target(step.id) as StepTarget;
      changed.push({
        target: to,
        ...('ref' in to ? { toolId: step.toolId } : {}),
        ...change,
      });
    }
  }

  // Moved: the steps both have, in another order among themselves.
  const common = (photo: PhotoDocument) =>
    photo.steps.filter(
      (step) => had.has(step.id) && has.has(step.id) && !known.has(step.id),
    );
  const was = common(before).map((step) => step.id);
  const now = common(after).map((step) => step.id);
  const moved: NonNullable<Changes['moved']> = [];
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

  const groupsChanged: NonNullable<Changes['groupsChanged']> = [];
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

  if (removed.length) changes.removed = removed;
  if (groupsAdded.length) changes.groupsAdded = groupsAdded;
  if (added.length) changes.added = added;
  if (changed.length) changes.changed = changed;
  if (moved.length) changes.moved = moved;
  if (groupsChanged.length) changes.groupsChanged = groupsChanged;
  if (groupsRemoved.length) changes.groupsRemoved = groupsRemoved;
  if (!same(before.area, after.area)) {
    changes.area = after.area ? structuredClone(after.area) : null;
  }
  if (!same(before.layout, after.layout)) {
    changes.layout = structuredClone(after.layout ?? {});
  }
  return Object.keys(changes).length ? changes : null;
}

/** Undo steps in order (each `before` → `after`) as an action's commands. */
export function recordCommands(
  entries: readonly RecordedEdit[],
  how?: RecordHow,
): ActionCommand[] {
  const known: Known = new Set();
  return entries.flatMap((entry) => recordCommand(entry, known, how) ?? []);
}

/* Playing */

/** What an action plays on, beside the document. */
export type PlayOn = {
  /** What its light is set on: a RAW's camera data. */
  on?: DevelopOn;
  /** The photo's own size, for the layers it has to go along with a crop. */
  size?: Size;
  others?: string[];
};

/** What has to look at the photo to be asked again: drawn, measured, read. */
export type FindPorts = Pick<
  PhotoPorts,
  'measure' | 'cameraData' | 'answer' | 'bake' | 'pixels' | 'dust'
> &
  EdgesPorts & {
    /** How far the clearest lines of a document's picture lean; null: there are none. */
    lean: (
      document: Pick<PhotoDocument, 'steps' | 'groups'>,
    ) => Promise<number | null>;
    /** What gathers in it (`Gathered`). */
    gathered: (
      document: Pick<PhotoDocument, 'steps' | 'groups'>,
    ) => Promise<Gathered>;
    /** The profile of the lens its file names; null: none is known. */
    profile: () => Promise<LensProfile | null>;
    /** Which way its camera lay (EXIF's orientation, 1–8), and whether it is a RAW. */
    lies: () => Promise<{ lies: number; raw: boolean }>;
  };

export type Played = { played: number; skipped: SkippedCommand[] };

/** An action as it goes over one photo: the document so far, and which step each of the action's own is there. */
class Playing {
  readonly ids = new Map<string, string>();
  readonly skipped: SkippedCommand[] = [];
  played = 0;

  constructor(
    public now: PhotoDocument,
    private readonly how: PlayOn,
  ) {}

  private get on(): DevelopOn {
    return this.how.on ?? { raw: !!rawStep(this.now), linear: null };
  }

  /** A command as it was recorded; whether what it changes is there. */
  asRecorded(command: ActionCommand): boolean {
    const ids = new Map(this.ids);
    let made: PhotoDocument | null = this.now;
    if (command.canvas) {
      const cut = withChanges(this.now, command.canvas, ids);
      if (!cut) return false;
      const { steps, groups, selection } = cut;
      const edit = { label: '', steps, groups, selection, result: undefined };
      made = this.how.size
        ? settleOn(this.now, edit, this.how.size)
        : settle(this.now, edit);
    }
    // Exposure and white balance are Adjust's there, wherever a RAW has them.
    const read = onAdjust(made, LIGHT_KEYS);
    const next = withChanges(read, command, ids);
    if (!next) return false;
    this.now = this.on.raw ? onCamera(made, next, LIGHT_KEYS, this.on) : next;
    for (const [ref, id] of ids) this.ids.set(ref, id);
    return true;
  }

  /** What a command looks for, looked for in this photo; false when it isn't there. */
  async asked(
    { again, added, groupsAdded }: ActionCommand,
    ports: FindPorts,
  ): Promise<boolean> {
    if (!again) return false;
    const { now } = this;
    const { others = [], size } = this.how;
    const flowed = (flow: Flow<unknown>): boolean => {
      if (isFlowProblem(flow)) return false;
      const edit = flow.make(now, others);
      if (edit) this.settled(edit, size);
      return true;
    };
    switch (again.find) {
      case 'auto':
        return flowed(await autoSettingsFlow(now, ports, again.parts));
      case 'level': {
        const lean = await ports.lean(levelDocument(now));
        if (lean === null) return false;
        const edit = levelBy(now, lean, others);
        if (edit) this.settled(edit, size);
        return true;
      }
      case 'perspective': {
        if (!size || !canStand(now, size)) return false;
        let found: Stood | null;
        if (again.by === 'level') {
          const lean = await ports.lean(lensLevelDocument(now));
          found = lean === null ? null : levelByLens(now, lean, size);
        } else {
          const lines = await ports.gathered(wallsDocument(now));
          found =
            'why' in lines ? null : standByGathered(now, lines, again.by, size);
        }
        if (!found) return false;
        const edit =
          found.changes && setPerspective(now, found.perspective, others);
        if (edit) this.settled(edit, size);
        return true;
      }
      case 'edges': {
        if (!size) return false;
        const { projection } = await findEdges(size, again.keeps, ports);
        const edit =
          projection !== null && setEdges(now, projection, others, again.keeps);
        if (edit) this.settled(edit, size);
        return true;
      }
      case 'lens': {
        const profile = await ports.profile();
        if (!profile) return false;
        const { distortion, vignetting } = again;
        const edit = setLensProfile(
          now,
          profile,
          { distortion, vignetting },
          others,
        );
        if (edit) this.settled(edit, size);
        return true;
      }
      case 'dust':
        return flowed(await dustFlow(now, ports, again.sensitivity));
      case 'flat': {
        const { lies, raw } = await ports.lies();
        const { field, light, color } = again;
        const edit = setFlatField(
          now,
          turnedField(field, lies),
          { light, color },
          { others, raw },
        );
        if (edit) this.settled(edit, size);
        return true;
      }
      case 'bake': {
        const of = again.of.flatMap((each) => {
          const id =
            'step' in each
              ? findStep(now, each.step, this.ids)
              : findLayer(now, each.layer, this.ids);
          return id ? [id] : [];
        });
        if (of.length < again.of.length) return false;
        const bake: Bake =
          again.kind === 'stamp'
            ? { kind: 'stamp' }
            : again.kind === 'merge'
              ? { kind: 'merge', ids: of }
              : { kind: 'rasterize', id: of[0] };
        if (!flowed(await bakeFlow(now, bake, ports))) return false;
        // What later commands change of it is what was made here.
        const steps = new Set(now.steps.map((step) => step.id));
        const made = this.now.steps.filter((step) => !steps.has(step.id));
        for (const { ref, step } of added ?? []) {
          const at = made.findIndex((each) => each.toolId === step.toolId);
          if (at >= 0) this.ids.set(ref, made.splice(at, 1)[0].id);
        }
        const groups = Object.keys(this.now.groups).filter(
          (id) => !now.groups[id],
        );
        for (const [n, { ref }] of (groupsAdded ?? []).entries()) {
          if (groups[n]) this.ids.set(ref, groups[n]);
        }
        return true;
      }
    }
  }

  /** What each blur by depth that came has in focus: its own photo's. */
  async focused(before: PhotoDocument, ports: FindPorts) {
    const was = new Set(
      before.steps.filter(isUnfocused).map((step) => step.id),
    );
    for (const { id } of this.now.steps.filter(isUnfocused)) {
      if (was.has(id)) continue;
      const flow = await depthFocusFlow(this.now, id, null, ports);
      const edit = isFlowProblem(flow) ? null : flow.make(this.now, []);
      if (edit) this.settled(edit, this.how.size);
    }
  }

  private settled(edit: Edit<unknown>, size: Size | undefined) {
    this.now = size ? settleOn(this.now, edit, size) : settle(this.now, edit);
  }

  skip(command: ActionCommand, why: SkippedCommand['why']) {
    this.skipped.push({ label: command.label, why });
  }

  /** The document it leaves, as one edit; null when none of it played. */
  edit(photo: PhotoDocument): Edit<Played> | null {
    const { played, skipped, now } = this;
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
      ...(now.layout && now.layout !== photo.layout
        ? { layout: now.layout }
        : {}),
      // Every command left its layers where they go.
      placed: true,
      result: { played, skipped },
    };
  }
}

/**
 * An action played on a photo, as one undo: each command that is on, in
 * order. One that finds nothing it changes there, or holds pixels of the
 * photo it was recorded on, is passed by and told in `skipped`. Null when
 * none plays. What was worked out from the first photo is as it was there:
 * `playFlow` looks at this one.
 */
export function playAction(
  photo: PhotoDocument,
  action: Pick<PhotoAction, 'commands'>,
  how: PlayOn = {},
): Edit<Played> | null {
  const playing = new Playing(photo, how);
  for (const command of action.commands) {
    if (!command.on) continue;
    if (command.pixels || command.again?.find === 'bake') {
      playing.skip(command, 'pixels');
    } else if (playing.asRecorded(command)) playing.played++;
    else playing.skip(command, 'missing');
  }
  return playing.edit(photo);
}

/**
 * The same with a look at the photo (`ports`): Auto, a horizon, a
 * perspective, its lens and what is in focus are found in this one, and
 * layers are made pixels of its own.
 */
export async function playFlow(
  photo: PhotoDocument,
  action: Pick<PhotoAction, 'commands'>,
  ports: FindPorts,
  how: PlayOn = {},
): Promise<Edit<Played> | null> {
  const playing = new Playing(photo, how);
  for (const command of action.commands) {
    if (!command.on) continue;
    if (command.pixels) {
      playing.skip(command, 'pixels');
      continue;
    }
    const before = playing.now;
    if (command.again && !command.again.off) {
      if (await playing.asked(command, ports)) playing.played++;
      else playing.skip(command, 'unfound');
      continue;
    }
    if (!playing.asRecorded(command)) {
      playing.skip(command, 'missing');
      continue;
    }
    playing.played++;
    await playing.focused(before, ports);
  }
  return playing.edit(photo);
}

/** Whether an action has to look at a photo to play on it as it should. */
export const actionLooks = ({ commands }: Pick<PhotoAction, 'commands'>) =>
  commands.some(
    ({ on, pixels, again, added, changed }) =>
      on &&
      !pixels &&
      ((again && !again.off) ||
        [...(added ?? []).map(({ step }) => step), ...(changed ?? [])].some(
          ({ values }) => values?.method === 'depth',
        )),
  );

/** Whether it sets what a RAW has on its camera's data. */
export const actionSetsLight = ({ commands }: Pick<PhotoAction, 'commands'>) =>
  commands.some(
    ({ on, pixels, again, changed }) =>
      on &&
      !pixels &&
      ((again?.find === 'auto' && !again.off) ||
        (changed ?? []).some(
          ({ target, values }) =>
            'own' in target &&
            target.toolId === ADJUST_TOOL &&
            LIGHT_KEYS.some((key) => values && key in values),
        )),
  );

function findStep(
  photo: PhotoDocument,
  target: StepTarget | null,
  ids: ReadonlyMap<string, string>,
): string | null | undefined {
  if (!target) return null;
  if ('ref' in target) {
    const id = ids.get(target.ref);
    return id && photo.steps.some((step) => step.id === id) ? id : undefined;
  }
  if ('own' in target) return ownOf(photo, target.toolId)?.id;
  const skip = new Set(ids.values());
  const named = kin(photo, target.toolId, target.layer, skip)[target.nth];
  const any = photo.steps.filter(
    (step) => step.toolId === target.toolId && !skip.has(step.id),
  )[target.nth];
  return (named ?? (target.layer === undefined ? undefined : any))?.id;
}

function findLayer(
  photo: PhotoDocument,
  target: LayerTarget | null,
  ids: ReadonlyMap<string, string>,
): string | null | undefined {
  if (!target) return null;
  if ('ref' in target) {
    const id = ids.get(target.ref);
    return id && photo.groups[id] ? id : undefined;
  }
  return namesake(photo, target.name, new Set(ids.values()))[target.nth];
}

/** A photo with its own step of a kind it hadn't, as it starts. */
function withOwnStep(photo: PhotoDocument, toolId: string) {
  const tool = getTool(toolId);
  if (!tool) return null;
  const id = crypto.randomUUID();
  const step: Step = {
    id,
    toolId,
    values: { ...defaultValues(tool) },
    enabled: true,
  };
  const at = isCanvas(step)
    ? zoneSpans(photo).canvas[1]
    : ownIndex(photo, toolId);
  return { id, steps: photo.steps.toSpliced(at, 0, step) };
}

/** What a command changed, changed here; null when something it changes isn't there. */
function withChanges(
  photo: PhotoDocument,
  command: Changes,
  ids: Map<string, string>,
): PhotoDocument | null {
  let steps = [...photo.steps];
  const groups = { ...photo.groups };
  const view = (): PhotoDocument => ({ ...photo, steps, groups });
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
    const id = findStep(view(), target, ids);
    // The photo's own that it never had is as gone.
    if (!id && 'own' in target) continue;
    if (!id) return null;
    steps = steps.filter((step) => step.id !== id);
  }
  for (const each of command.groupsAdded ?? []) {
    ids.set(each.ref, crypto.randomUUID());
  }
  for (const each of command.groupsAdded ?? []) {
    const id = ids.get(each.ref) as string;
    const parent = findLayer(view(), each.parent, ids);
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
    const layer = findLayer(view(), each.layer, ids);
    if (layer === undefined) return null;
    const step: Step = {
      ...mapped(structuredClone(each.step), ids),
      id: ids.get(each.ref) as string,
      ...(layer ? { groupId: layer } : {}),
    };
    const top = each.onTop
      ? steps.findLast(({ groupId }) => layer && groupId === layer)?.id
      : findStep(view(), each.below, ids);
    put(step, top);
  }
  for (const change of command.changed ?? []) {
    let id = findStep(view(), change.target, ids);
    if (!id && 'own' in change.target) {
      if (!change.values) continue;
      const made = withOwnStep(view(), change.target.toolId);
      if (!made) return null;
      steps = made.steps;
      id = made.id;
    }
    if (!id) return null;
    let layer: string | null | undefined;
    if (change.layer !== undefined) {
      layer = findLayer(view(), change.layer, ids);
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
    const id = findStep(view(), move.target, ids);
    const step = steps.find((each) => each.id === id);
    if (!step) return null;
    put(step, findStep(view(), move.below, ids));
  }
  for (const each of command.groupsChanged ?? []) {
    const id = findLayer(view(), each.target, ids);
    if (!id) return null;
    const next: StepGroup = { ...groups[id], ...structuredClone(each.change) };
    if (each.parent !== undefined) {
      const parent = findLayer(view(), each.parent, ids);
      if (parent === undefined) return null;
      if (parent) next.parent = parent;
      else delete next.parent;
    }
    groups[id] = next;
  }
  for (const target of command.groupsRemoved ?? []) {
    const id = findLayer(view(), target, ids);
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

/** What of a command has values to change: the last step it adds that isn't a layer's own, else the first it changes. */
const valued = (command: Changes) =>
  [...(command.added ?? [])]
    .reverse()
    .find((each) => each.step.toolId !== BOARD_TOOL)?.step ??
  command.changed?.find(({ values }) => values);

/**
 * The values a command sets, to be changed by hand: of the step it adds all
 * of them, of one it changes those it changes. Null when it sets none, or
 * holds pixels.
 */
export function commandValues(
  command: ActionCommand,
): { toolId: string; values: Record<string, unknown>; all: boolean } | null {
  if (command.pixels || command.again?.find === 'bake') return null;
  const of = command.canvas ? valued(command.canvas) : undefined;
  const step = of ?? valued(command);
  if (!step?.values) return null;
  if ('target' in step) {
    const { target, toolId, values } = step;
    const kind = 'toolId' in target ? target.toolId : toolId;
    return kind ? { toolId: kind, values, all: false } : null;
  }
  return { toolId: step.toolId, values: step.values, all: true };
}

/**
 * A command of an action turned on or off, its values changed
 * (`commandValues`), or what it looked for in the photo (`again`) looked for
 * in each or not. Null when there is no such command or nothing changes.
 */
export function changeActionCommand(
  action: PhotoAction,
  index: number,
  change: {
    on?: boolean;
    values?: Record<string, unknown>;
    anew?: boolean;
  },
): PhotoAction | null {
  const command = action.commands[index];
  if (!command) return null;
  const next: ActionCommand = structuredClone(command);
  if (change.on !== undefined) next.on = change.on;
  if (change.anew !== undefined && next.again) {
    // Pixels are always each photo's own.
    if (next.again.find === 'bake') return null;
    const { off: _off, ...again } = next.again;
    next.again = change.anew ? again : { ...again, off: true };
  }
  if (change.values) {
    const target =
      (next.canvas ? valued(next.canvas) : undefined) ?? valued(next);
    if (!target) return null;
    target.values = {
      ...target.values,
      ...(structuredClone(change.values) as Step['values']),
    };
  }
  if (same(next, command)) return null;
  return withCommands(
    action,
    action.commands.map((each, i) => (i === index ? next : each)),
  );
}

const withCommands = (
  action: PhotoAction,
  commands: ActionCommand[],
): PhotoAction => ({ ...action, commands });

/** A command moved to another place among them; null when it is there. */
export function moveActionCommand(
  action: PhotoAction,
  from: number,
  to: number,
): PhotoAction | null {
  const command = action.commands[from];
  if (!command || from === to || !action.commands[to]) return null;
  const rest = action.commands.toSpliced(from, 1);
  return withCommands(action, rest.toSpliced(to, 0, command));
}

/** An action without a command; null when it is its last. */
export const removeActionCommand = (
  action: PhotoAction,
  index: number,
): PhotoAction | null =>
  action.commands[index] && action.commands.length > 1
    ? withCommands(action, action.commands.toSpliced(index, 1))
    : null;

/** The refs a command makes, and those of others it changes. */
function refsOf(command: ActionCommand) {
  const all = [command, ...(command.canvas ? [command.canvas] : [])];
  const makes = all.flatMap(({ added, groupsAdded }) => [
    ...(added ?? []).map(({ ref }) => ref),
    ...(groupsAdded ?? []).map(({ ref }) => ref),
  ]);
  const needs: string[] = [];
  const read = (target: unknown) => {
    if (target && typeof target === 'object' && 'ref' in target) {
      needs.push(String(target.ref));
    }
  };
  for (const each of all) {
    for (const { layer } of each.added ?? []) read(layer);
    for (const { parent } of each.groupsAdded ?? []) read(parent);
    for (const { target, layer } of each.changed ?? []) {
      read(target);
      read(layer);
    }
    for (const { target } of each.moved ?? []) read(target);
    for (const { target, parent } of each.groupsChanged ?? []) {
      read(target);
      read(parent);
    }
    for (const target of [
      ...(each.removed ?? []),
      ...(each.groupsRemoved ?? []),
    ]) {
      read(target);
    }
  }
  if (command.again?.find === 'bake') {
    for (const each of command.again.of) {
      read('step' in each ? each.step : each.layer);
    }
  }
  return { makes, needs };
}

/**
 * The commands that change what a command before them makes, where that one
 * is off, moved after them or gone: they have nothing to change.
 */
export function lostCommands({
  commands,
}: Pick<PhotoAction, 'commands'>): ReadonlySet<number> {
  const made = new Set<string>();
  const lost = new Set<number>();
  for (const [index, command] of commands.entries()) {
    if (!command.on || command.pixels) continue;
    const { makes, needs } = refsOf(command);
    const own = new Set(makes);
    if (needs.some((ref) => !made.has(ref) && !own.has(ref))) lost.add(index);
    else for (const ref of makes) made.add(ref);
  }
  return lost;
}

/** A change to an action: its name, or one of its commands turned on or off, given values, looked for anew, moved or taken out. */
export type ActionChange = {
  name?: string;
  command?: {
    index: number;
    on?: boolean;
    values?: Record<string, unknown>;
    anew?: boolean;
    /** Its place among them from now on. */
    to?: number;
    remove?: boolean;
  };
};

/** An action changed; null when nothing is. */
export function changedAction(
  action: PhotoAction,
  { name, command }: ActionChange,
): PhotoAction | null {
  let next = action;
  if (command) {
    const { index, to, remove, ...change } = command;
    next =
      (remove
        ? removeActionCommand(action, index)
        : changeActionCommand(action, index, change)) ?? action;
    if (!remove && to !== undefined) {
      next = moveActionCommand(next, index, to) ?? next;
    }
  }
  const called = name?.trim();
  if (called && called !== next.name) next = { ...next, name: called };
  return next === action ? null : next;
}
