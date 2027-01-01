import {
  type AreaJob,
  areaAssets,
  assetRefs,
  type Brush,
  type EffectPart,
  type FormValues,
  getLayerSpec,
  layerKindOf,
  layerSpecs,
  materialize,
  type Placement,
  type StepJob,
  stableStringify,
  tipAssets,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type {
  DocumentLibrary,
  PhotoDocument,
  Step,
  StepGroup,
} from '../document';
import { type Edit, mixValues, toolName, toolStep } from '../edit';
import { aloneJobs, jobOf, loose } from '../jobs';
import { boardMove } from '../layers/board-move';
import { laidBlends, NORMAL } from '../layers/laid-blend';
import { nextLayerName } from '../layers/layers';
import {
  BOARD_TOOL,
  boardOf,
  groupSpan,
  groupSteps,
  inGroup,
  levelOf,
  listedAs,
  parentOf,
  rowKey,
  stepIndex,
  stepOf,
  stepZone,
  zoneSpans,
} from '../read';
import { stepLayers } from '../step-layers';

/*
 * Baking: layers drawn into pixels of their own (an asset), as Photoshop's
 * Merge Layers (⌘E), Rasterize and Stamp Visible (⌥⇧⌘E) do. Each bake is
 * two pure steps around the render worker: `bakePlan` says what to draw,
 * the worker draws it and the editor keeps the pixels as an asset, then
 * `bakeLayers` puts a Pixels layer (`layer:bitmap`) with that asset's id in
 * place of what was drawn. One undo takes it back; the asset stays.
 */

/** The tool of a layer of kept pixels, drawn from an asset. */
export const BITMAP_TOOL = 'layer:bitmap';

/**
 * What to bake. Ids are step ids (a layer's own step stands for the layer)
 * or group ids.
 */
export type Bake =
  /** Two or more into one, where the topmost was; one id merges it down. */
  | {
      kind: 'merge';
      ids: string[];
      /**
       * As they look on what is under them, that in the pixels too: for
       * layers whose blend reaches under them, which merging alone changes
       * (`mergeReachesUnder`).
       */
      seen?: boolean;
    }
  /** Text, shapes or a whole layer into pixels, in its place. */
  | { kind: 'rasterize'; id: string }
  /** Everything visible into a new layer on top. */
  | { kind: 'stamp' };

/** What the render worker draws for a bake (see `renderEngine.bake`). */
export type BakePlan = {
  /** The steps below: their result is drawn on, or gives the size. */
  under: StepJob[];
  draw: StepJob[];
  /** Draw on a clear picture the size of `under`'s result. */
  clear: boolean;
  /** Keep only what is inside this area (a copy of an area selection). */
  area?: AreaJob;
  /** With `clear`: in the colors it has over these there, or over the result of `under` when there are none, so what its blends make stays laid normally. */
  over?: StepJob[];
  /**
   * A look back at the layers these are: what a model drew of them is taken
   * from what it answered before, and no model is asked again (`NotKept`).
   */
  kept?: Pick<PhotoDocument, 'steps' | 'groups'>;
};

/** One of the pictures a layer's style is made of, kept as an asset, and how it is laid. */
export type BakedEffect = EffectPart & { baked: Baked };

/** A picture can't be drawn again without a model, whose answer isn't kept. */
export class NotKept extends Error {
  constructor() {
    super('What a model drew of it isn’t kept.');
  }
}

/** The pixels a bake made: the asset, its box on the frame, and the plan drawn. */
export type Baked = {
  assetId: string;
  placement: Placement;
  plan: BakePlan;
  /** With `kept`: a model's enlarging that wasn't kept was drawn smoothly instead. */
  smoothed?: boolean;
};

/** The assets of layers, by the layers a step is made of (`stepLayers` keeps them). */
const ownAssets = new WeakMap<object, readonly string[]>();

/** Asset ids the steps draw, hidden ones too: what the document needs kept. */
export function stepAssets(steps: Step[]): string[] {
  const ids = new Set<string>();
  for (const step of steps) {
    const layers = stepLayers(step);
    if (!layers) continue;
    // Asked at every edit, of all there are: each step's own are the same
    // for as long as its layers are.
    const own = ownAssets.get(layers) ?? assetRefs(layers);
    ownAssets.set(layers, own);
    for (const id of own) ids.add(id);
  }
  return [...ids];
}

/**
 * The assets a look's values use (a font file, a pattern's picture),
 * whichever layer it goes on: every kind's settings read them.
 */
const lookAssets = (values: Record<string, unknown>): string[] =>
  assetRefs(
    Object.values(layerSpecs).map((spec) => ({
      id: 'look',
      kind: spec.kind,
      props: values,
    })),
  );

/** The assets a brush is made of: its tips and its texture, those that are pictures. */
export const brushAssets = (brush: Brush): string[] =>
  tipAssets([{ erase: false, size: 1, points: [], brush }]);

/**
 * The assets a library's named styles use (a pattern's picture, a font
 * file a text style sets): what goes with them from one photo to another.
 */
export function libraryAssets(library: DocumentLibrary): string[] {
  return [
    ...new Set(
      [
        ...(library.characterStyles ?? []),
        ...(library.paragraphStyles ?? []),
        ...(library.graphicStyles ?? []),
      ]
        .flatMap((named) => lookAssets(named.style))
        .concat(
          (library.brushes ?? []).flatMap(({ style }) => brushAssets(style)),
        ),
    ),
  ];
}

/**
 * Every asset a document uses: its steps', the pixels its selection and
 * saved channels hold, the font files it holds, those its named styles and
 * layer comps set, and its printer's tables.
 */
export function documentAssets(
  photo: Pick<PhotoDocument, 'steps'> &
    Partial<
      Pick<
        PhotoDocument,
        | 'area'
        | 'channels'
        | 'drawn'
        | 'library'
        | 'comps'
        | 'layout'
        | 'groups'
      >
    >,
): string[] {
  const { library, comps, drawn = [], layout, groups = {} } = photo;
  const press = layout?.color?.press;
  return [
    ...new Set([
      ...(press && 'asset' in press ? [press.asset] : []),
      ...stepAssets(photo.steps),
      // What a layer from the library was, to tell what became of it.
      ...Object.values(groups).flatMap(({ from }) => from?.was ?? []),
      ...areaAssets(photo.area),
      ...(photo.channels ?? []).flatMap((channel) => areaAssets(channel.area)),
      ...drawn.flatMap(({ shape }) =>
        areaAssets({
          parts: [{ op: 'add', shape }],
          feather: 0,
          invert: false,
        }),
      ),
      ...(library?.fonts ?? []).map((font) => font.id),
      ...libraryAssets(library ?? {}),
      ...(comps ?? []).flatMap((comp) =>
        Object.values(comp.appearance).flatMap(lookAssets),
      ),
    ]),
  ];
}

/** A layer as the layer stack shows it: a group's layer steps (the layers in it too), or one step. */
export type Unit =
  | { kind: 'group'; group: StepGroup; steps: Step[] }
  | { kind: 'step'; step: Step };

export const unitSteps = (unit: Unit) =>
  unit.kind === 'group' ? unit.steps : [unit.step];

function groupUnit(photo: PhotoDocument, group: StepGroup): Unit | null {
  const steps = groupSteps(photo, group.id).filter(
    (step) => stepZone(step) === 'layer',
  );
  return steps.length ? { kind: 'group', group, steps } : null;
}

export function unitOf(photo: PhotoDocument, id: string): Unit | null {
  const step = stepOf(photo, id);
  if (step) {
    const board = boardOf(photo, step);
    if (step.toolId === BOARD_TOOL && board) return groupUnit(photo, board);
    return stepZone(step) === 'layer' ? { kind: 'step', step } : null;
  }
  const group = photo.groups[id];
  return group ? groupUnit(photo, group) : null;
}

/** Whether the first layer of a step draws on top (text, shapes, images…). */
export function drawsOnTop(step: Step): boolean {
  const tool = getTool(step.toolId);
  if (!tool) return false;
  const [first] = materialize(tool, step);
  return !!first && getLayerSpec(first.kind)?.overlay === true;
}

/** Whether a layer draws something of its own, rather than changing what is under it. */
function draws(unit: Unit): boolean {
  if (unit.kind === 'step') return drawsOnTop(unit.step);
  if (unit.group.board) return !unit.group.adjusts;
  return unit.steps.some(drawsOnTop);
}

/** The layer a unit is in: the board it is on, or none in the stack. */
export const unitLevel = (photo: PhotoDocument, unit: Unit) =>
  unit.kind === 'group'
    ? parentOf(photo.groups, unit.group.id)
    : levelOf(photo, { step: unit.step });

/**
 * The layer right under one, in the layer stack: on the layer it is in
 * (a thing, or a layer in it), or in the stack.
 */
export function unitBelow(photo: PhotoDocument, unit: Unit): Unit | null {
  const first = unitSteps(unit)[0];
  const at = stepIndex(photo, first.id);
  const level = unitLevel(photo, unit);
  const span = level ? groupSpan(photo, level) : null;
  // A layer's things start after its own step.
  const start = span ? span.start + 1 : zoneSpans(photo).layer[0];
  const step = at > start ? photo.steps[at - 1] : undefined;
  if (!step) return null;
  const group = photo.groups[rowKey(photo, step, level) ?? ''];
  return group ? groupUnit(photo, group) : { kind: 'step', step };
}

/** The layers a merge takes, bottom first; null when it can't. */
function mergeUnits(photo: PhotoDocument, ids: string[]): Unit[] | null {
  const found: Unit[] = [];
  for (const id of ids) {
    // A thing alone on its layer goes as that layer: none is left empty.
    const unit = unitOf(photo, listedAs(photo, id));
    if (unit) found.push(unit);
  }
  // A layer also picked with what is on it is taken whole.
  const groups = new Set(
    found.flatMap((unit) => (unit.kind === 'group' ? [unit.group.id] : [])),
  );
  const seen = new Set<string>();
  const units = found.filter((unit) => {
    const key = unit.kind === 'group' ? unit.group.id : unit.step.id;
    if (seen.has(key)) return false;
    seen.add(key);
    const within = (id: string) =>
      unit.kind === 'group'
        ? id !== unit.group.id && inGroup(photo, { groupId: unit.group.id }, id)
        : inGroup(photo, unit.step, id);
    return ![...groups].some(within);
  });
  if (units.length === 1) {
    const below = unitBelow(photo, units[0]);
    if (!below) return null;
    units.unshift(below);
  }
  if (units.length < 2) return null;
  units.sort(
    (a, b) =>
      stepIndex(photo, unitSteps(a)[0].id) -
      stepIndex(photo, unitSteps(b)[0].id),
  );
  // Merged onto an adjustment, the pixels would lose what it did below.
  return draws(units[0]) ? units : null;
}

/** Whether a unit changes with what is under it: its blend, or a correction. */
export function reachesUnder(photo: PhotoDocument, unit: Unit): boolean {
  if (!draws(unit)) return true;
  const laid = laidBlends(photo);
  const [own] = unitSteps(unit);
  if (unit.kind === 'group' && unit.group.passThrough) {
    return unit.steps.some(
      (step) => !drawsOnTop(step) || (step.values.blend ?? NORMAL) !== NORMAL,
    );
  }
  return (
    (own.values.blend ?? NORMAL) !== NORMAL ||
    (unit.kind === 'group' && laid.has(unit.group.id))
  );
}

/**
 * Whether merging layers can change the picture: one of them mixes with
 * what is under them all, which isn't there where they are drawn together.
 * `seen` keeps it as it looks, where they are in no layer.
 */
export function mergeReachesUnder(
  photo: PhotoDocument,
  ids: string[],
): { seen: boolean } | null {
  const units = mergeUnits(photo, ids);
  if (!units?.some((unit) => reachesUnder(photo, unit))) return null;
  return { seen: units.every((unit) => !unitLevel(photo, unit)) };
}

/** The layer to rasterize; null when it holds no drawing of its own. */
function rasterizeUnit(photo: PhotoDocument, id: string): Unit | null {
  const unit = unitOf(photo, id);
  if (!unit || !draws(unit)) return null;
  if (unit.kind === 'group') {
    if (!unit.group.board) return null;
    if (unit.steps.every((step) => step.toolId === BOARD_TOOL)) return null;
  }
  if (unit.kind === 'step' && unit.step.toolId === BITMAP_TOOL) return null;
  return unit;
}

/** What a bake draws, as the render worker takes it; null when it can't be done. */
export function bakePlan(photo: PhotoDocument, bake: Bake): BakePlan | null {
  const under = (end: number) =>
    photo.steps.slice(0, end).map((step) => jobOf(photo, step));
  if (bake.kind === 'stamp') {
    const [, end] = zoneSpans(photo).layer;
    return { under: under(end), draw: [], clear: false };
  }
  if (bake.kind === 'merge') {
    const units = mergeUnits(photo, bake.ids);
    if (!units) return null;
    if (bake.seen) {
      // Only in the stack: in a layer, what is under that isn't in it.
      if (units.some((unit) => unitLevel(photo, unit))) return null;
      const last = unitSteps(units[units.length - 1]).at(-1) as Step;
      return {
        under: under(stepIndex(photo, last.id) + 1),
        draw: [],
        clear: false,
      };
    }
    const first = unitSteps(units[0])[0];
    return {
      under: under(stepIndex(photo, first.id)),
      // A layer goes as a layer (with the layers in it); a thing taken off
      // its layer goes alone.
      draw: units.flatMap((unit) =>
        unit.kind === 'group'
          ? unit.steps.map((step) =>
              jobOf(
                photo,
                step,
                undefined,
                parentOf(photo.groups, unit.group.id),
              ),
            )
          : [loose(jobOf(photo, unit.step))],
      ),
      clear: true,
    };
  }
  const unit = rasterizeUnit(photo, bake.id);
  if (!unit) return null;
  const id = unit.kind === 'group' ? unit.group.id : unit.step.id;
  return {
    under: under(stepIndex(photo, unitSteps(unit)[0].id)),
    // How it mixes stays on the Pixels layer it becomes, not in its pixels.
    draw: aloneJobs(photo, id, { unmixed: true }),
    clear: true,
  };
}

/** A Pixels step drawing the asset in its box, in `groupId`. */
export function bitmapStep(
  baked: Pick<Baked, 'assetId' | 'placement'>,
  groupId?: string,
  mix: FormValues = {},
) {
  const tool = getTool(BITMAP_TOOL);
  if (!tool) return null;
  return toolStep(
    tool,
    { ...mix, asset: baked.assetId, placement: baked.placement },
    [],
    groupId,
  );
}

/** A group's or a step's name, as its row reads. */
function unitName(photo: PhotoDocument, unit: Unit): string {
  if (unit.kind === 'group') return unit.group.name;
  return boardOf(photo, unit.step)?.name ?? toolName(unit.step.toolId);
}

/**
 * Replaces what a bake drew with a Pixels layer drawing `baked`: merged
 * layers become one layer where the topmost was, a rasterized one stays in
 * its place (keeping how it mixes), a stamp goes on top of the layers. Null
 * when the layers changed since the plan was drawn. The result is the Pixels
 * step's id.
 */
export function bakeLayers(
  photo: PhotoDocument,
  bake: Bake,
  baked: Baked,
): Edit<string> | null {
  const plan = bakePlan(photo, bake);
  if (!plan || stableStringify(plan) !== stableStringify(baked.plan)) {
    return null;
  }
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  /**
   * A new layer holding the pixels, right after step `after` (−1: first),
   * in layer `parent` when given.
   */
  const newLayer = (
    name: string,
    replaced: Set<string>,
    after: number,
    parent?: string,
  ): Edit<string> | null => {
    const groupId = crypto.randomUUID();
    const pixels = bitmapStep(baked, groupId);
    if (!pixels) return null;
    const own = toolStep(board, undefined, [], groupId);
    const steps = photo.steps.flatMap((step, index) => {
      const kept = replaced.has(step.id) ? [] : [step];
      return index === after ? [...kept, own, pixels] : kept;
    });
    if (after < 0) steps.unshift(own, pixels);
    return {
      label: '',
      steps,
      groups: {
        ...photo.groups,
        [groupId]: {
          id: groupId,
          name,
          enabled: true,
          board: true,
          ...(parent ? { parent } : {}),
        },
      },
      selection: { kind: 'step', stepId: pixels.id },
      result: pixels.id,
    };
  };

  if (bake.kind === 'stamp') {
    const [, end] = zoneSpans(photo).layer;
    const made = newLayer(nextLayerName(photo), new Set(), end - 1);
    return made && { ...made, label: 'Stamp visible' };
  }

  if (bake.kind === 'merge') {
    const units = mergeUnits(photo, bake.ids);
    if (!units) return null;
    const steps = units.flatMap(unitSteps);
    const replaced = new Set(steps.map((step) => step.id));
    const top = units[units.length - 1];
    const last = stepIndex(photo, (unitSteps(top).at(-1) as Step).id);
    const label = bake.seen
      ? 'Merge as seen'
      : bake.ids.length === 1
        ? 'Merge down'
        : 'Merge layers';
    // Things on one layer merge into one thing on it.
    const boards = new Set(
      units.map((unit) =>
        unit.kind === 'step' ? boardOf(photo, unit.step)?.id : undefined,
      ),
    );
    const [onBoard] = boards.size === 1 ? [...boards] : [undefined];
    if (onBoard) {
      const pixels = bitmapStep(baked, onBoard);
      if (!pixels) return null;
      return {
        label,
        steps: photo.steps.flatMap((step, index) =>
          index === last ? [pixels] : replaced.has(step.id) ? [] : [step],
        ),
        selection: { kind: 'step', stepId: pixels.id },
        result: pixels.id,
      };
    }
    // In the layer the topmost was in.
    const made = newLayer(
      unitName(photo, top),
      replaced,
      last,
      unitLevel(photo, top),
    );
    return made && { ...made, label };
  }

  const unit = rasterizeUnit(photo, bake.id);
  if (!unit) return null;
  const label = `Rasterize ${unitName(photo, unit)}`;
  if (unit.kind === 'group') {
    // What is on it, and the layers in it, become its pixels.
    const contents = unit.steps.filter(
      (step) => !(step.toolId === BOARD_TOOL && step.groupId === unit.group.id),
    );
    // The only thing on it said how it is laid: its pixels say it now.
    const blend = laidBlends(photo).get(unit.group.id);
    const pixels = bitmapStep(baked, unit.group.id, blend ? { blend } : {});
    if (!pixels) return null;
    const replaced = new Set(contents.map((step) => step.id));
    const last = stepIndex(photo, (contents.at(-1) as Step).id);
    // Drawn where the layer had moved it: there is nothing left to move.
    const stays = (step: Step): Step => {
      if (step.toolId !== BOARD_TOOL || step.groupId !== unit.group.id) {
        return step;
      }
      const { placement: _box, source: _part, ...values } = step.values;
      return boardMove(step) ? { ...step, values } : step;
    };
    return {
      label,
      steps: photo.steps.flatMap((step, index) =>
        index === last ? [pixels] : replaced.has(step.id) ? [] : [stays(step)],
      ),
      selection: { kind: 'step', stepId: pixels.id },
      result: pixels.id,
    };
  }
  const { step } = unit;
  // A manual layer's opacity, blend and mask stay on its pixels.
  const mix = layerKindOf(step.toolId) ? mixValues(step.values) : {};
  const made = bitmapStep(baked, step.groupId, mix);
  if (!made) return null;
  const pixels: Step = {
    ...made,
    enabled: step.enabled,
    ...(step.locked ? { locked: true } : {}),
  };
  return {
    label,
    steps: photo.steps.map((each) => (each.id === step.id ? pixels : each)),
    selection: { kind: 'step', stepId: pixels.id },
    result: pixels.id,
  };
}

/** Whether a bake can be done on the photo as it is, e.g. to offer it in a menu. */
export const canBake = (photo: PhotoDocument, bake: Bake) =>
  bakePlan(photo, bake) !== null;
