import {
  type FormValues,
  FULL_RECT,
  fieldSpec,
  isBound,
  isFieldVisible,
  layerKindOf,
  materialize,
  type Placement,
  type PropSpec,
  type Rect,
  readPath,
  type Size,
  sameData,
  startValues,
  valuesOf,
} from '@photo/engine';
import { getTool, settingGroups } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, toolName } from './edit';
import { updateStepValues } from './edits';
import { frameOf } from './layers/frames';
import { BOARD_TOOL } from './read';

/*
 * Putting settings back to the layer's defaults, one, a group or all of
 * its own, and which of them differ. What a person made or chose (their
 * text, strokes, pictures, a path) is not a setting: it never shows as
 * changed and is never reset.
 */

/** Settings, by type: each goes back to its default. */
export const RESET_TYPES: ReadonlySet<PropSpec['type']> = new Set([
  'number',
  'select',
  'boolean',
  'color',
  'rect',
  'line',
  'transform',
  'curve',
  'stops',
]);

/** What a person made or picked, by type: kept. */
export const KEPT_TYPES: ReadonlySet<PropSpec['type']> = new Set([
  'photos',
  'asset',
  'lut',
  'strokes',
  'path',
  'area',
  'landmarks',
  'laid',
  'pins',
  'paints',
  'mesh',
  'colorMesh',
  'colorPoints',
  'widths',
  'colors',
  'symbols',
  'frames',
  'tracks',
  'runs',
  'placements',
  'artboards',
  'appearance',
  'effects',
  'sets',
  'lens',
  'flat',
  'pen',
  'overrides',
  'wraps',
]);

/** Texts that are settings, by name (`<kind>.<prop>`, or a prop of every kind). */
export const RESET_TEXTS: ReadonlySet<string> = new Set([
  'graph.colors',
  'prefix',
  'suffix',
  'text.mix',
  'text.variations',
  'text.tabStops',
]);

/** Kept by name: words and data, what names another thing, a measured place, and what the layer is. */
export const KEPT_NAMES: ReadonlySet<string> = new Set([
  'text.text',
  'graph.data',
  'graph.design',
  'custom.kernel',
  'svg-filter.filter',
  'instance.of',
  'instance.source',
  'instance.aspect',
  'maskLayer',
  'match.layer',
  'match.within',
  'brushArt',
  'fillPatternArt',
  'threeDArt',
  'threeDSideArt',
  'brushOuterCorner',
  'brushInnerCorner',
  'brushStartTile',
  'brushEndTile',
  'dimension.line',
  'dimension.arm',
  'board.source',
  'shape.shape',
  'levels.auto',
  'displace.from',
  'text.position',
  'patch.wholeOf',
  'photoSize',
  'photoLay',
]);

/**
 * Where a box starts, by kind. `default`: the layer is drawn anew to fit
 * it, so its default is where it was put. `turn`: the box is where what was
 * made is (pixels, a path), so there is no place or size to go back to,
 * only a turn to undo. `layer`: the whole picture, while nothing says the
 * layer's own place differs.
 */
export const BOX_STARTS: Readonly<
  Record<string, 'default' | 'turn' | 'layer'>
> = {
  shape: 'default',
  text: 'default',
  graph: 'default',
  image: 'default',
  symbols: 'default',
  tree: 'default',
  'picture-frame': 'default',
  instance: 'default',
  bitmap: 'turn',
  path: 'turn',
  'live-paint': 'turn',
  'gradient-mesh': 'turn',
  video: 'turn',
  board: 'layer',
};

/** A setting that differs: a value, or a box whose turn alone goes back. */
export type ChangedValue = 'value' | 'turn';

const named = (names: ReadonlySet<string>, kind: string | null, key: string) =>
  names.has(key) || names.has(`${kind}.${key}`);

/** Whether a setting goes back to a default at all. */
export function isResettable(toolId: string, key: string): boolean {
  const tool = getTool(toolId);
  if (!tool || !Object.hasOwn(tool.fields, key)) return false;
  const kind = layerKindOf(toolId);
  const { type } = fieldSpec(tool, key);
  if (named(KEPT_NAMES, kind, key)) return false;
  return type === 'text'
    ? named(RESET_TEXTS, kind, key)
    : RESET_TYPES.has(type);
}

/** A box within this of another is the same: a warp put on and taken off leaves 0.000002. */
const CLOSE = 0.0001;
/** Degrees: what the field shows. */
const CLOSE_TURN = 0.01;

const near = (a: number, b: number, by: number) => Math.abs(a - b) < by;
const sameRect = (a: Rect, b: Rect) =>
  near(a.x, b.x, CLOSE) &&
  near(a.y, b.y, CLOSE) &&
  near(a.width, b.width, CLOSE) &&
  near(a.height, b.height, CLOSE);

/** A smart object from a file: a layer with kept pixels alone on it, its box where they were. */
function holdsOnePicture(photo: PhotoDocument, step: Step): boolean {
  const on = photo.steps.filter(
    (each) =>
      each.groupId === step.groupId &&
      each.groupId &&
      each.toolId !== BOARD_TOOL,
  );
  return (
    on.length === 1 &&
    on[0].toolId === 'layer:bitmap' &&
    !Object.values(photo.groups).some((group) => group.parent === step.groupId)
  );
}

/** Whether only the turn of a step's box goes back (`BOX_STARTS`). */
function turnsOnly(
  photo: PhotoDocument,
  step: Step,
  box: Placement,
  source: unknown,
): boolean {
  // Grown to hold what is bent: its place and size say nothing.
  if (box.corners || box.warp) return true;
  // A linked copy of something in a box has no place of its own to go back to.
  if (Number(step.values.aspect) > 0) return true;
  const start = BOX_STARTS[layerKindOf(step.toolId) ?? ''] ?? 'turn';
  if (start === 'turn') return true;
  if (start === 'layer') {
    return (
      (!!source && !sameRect(source as Rect, FULL_RECT)) ||
      holdsOnePicture(photo, step)
    );
  }
  return (
    step.toolId === 'layer:image' &&
    !!frameOf(photo, step.id)?.fills.includes(step.id)
  );
}

/** How much of a step's box goes back: all of it, or its turn alone. Null for a step without one. */
export function boxResets(
  photo: PhotoDocument,
  step: Step,
): ChangedValue | null {
  const tool = getTool(step.toolId);
  const key =
    tool &&
    Object.keys(tool.fields).find((each) => {
      const spec = fieldSpec(tool, each);
      // Where the app laid its pixels is no box of a hand's.
      return spec.type === 'transform' && !spec.told;
    });
  if (!tool || !key) return null;
  const { props } = materialize(tool, step)[0];
  return turnsOnly(photo, step, props[key] as Placement, props.source)
    ? 'turn'
    : 'value';
}

/** What of a box differs from where it starts, and the box put back. */
function boxChange(
  photo: PhotoDocument,
  step: Step,
  box: Placement,
  start: Placement,
  source: unknown,
): { changed: ChangedValue; back: Placement } | null {
  const turned = !near(box.rotation, start.rotation, CLOSE_TURN);
  if (turnsOnly(photo, step, box, source)) {
    return turned
      ? { changed: 'turn', back: { ...box, rotation: start.rotation } }
      : null;
  }
  // Its mirror and slant stay: `reshape` and later screens set those.
  return turned || !sameRect(box, start)
    ? { changed: 'value', back: { ...box, ...start } }
    : null;
}

type Change = { changed: ChangedValue; back: unknown };

/** The settings of `keys` (all when left out) that differ, each with what it goes back to. */
function changesOf(
  photo: PhotoDocument,
  step: Step,
  keys?: readonly string[],
  hidden = false,
): Map<string, Change> {
  const out = new Map<string, Change>();
  const tool = getTool(step.toolId);
  if (!tool) return out;
  const values = valuesOf(tool, step);
  const layers = materialize(tool, step);
  const defaults = startValues(tool, step.values);
  for (const key of keys ?? Object.keys(tool.fields)) {
    if (!isResettable(step.toolId, key)) continue;
    if (!hidden && !isFieldVisible(tool, key, values, layers)) continue;
    const field = tool.fields[key];
    const value = isBound(field) ? readPath(layers, field.bind) : values[key];
    const start = defaults[key];
    if (fieldSpec(tool, key).type === 'transform') {
      const change = boxChange(
        photo,
        step,
        value as Placement,
        start as Placement,
        layers[0].props.source,
      );
      if (change) out.set(key, change);
    } else if (!sameData(value, start)) {
      out.set(key, { changed: 'value', back: start });
    }
  }
  return out;
}

/** The settings of a step that show and differ from its layer's defaults. */
export function changedValues(
  photo: PhotoDocument,
  step: Step,
): Map<string, ChangedValue> {
  return new Map(
    [...changesOf(photo, step)].map(([key, { changed }]) => [key, changed]),
  );
}

/** A layer's own settings: what "Reset values" and an agent's `reset: "all"` put back. */
export const ownValues = (toolId: string): string[] =>
  settingGroups(layerKindOf(toolId) ?? '')
    .filter((group) => group.own)
    .flatMap((group) => group.keys);

/** Overrides of fields, from old documents, as the values they stand for. */
function withoutOverrides(step: Step): Step {
  const tool = getTool(step.toolId);
  if (!tool || !step.overrides) return step;
  const values: FormValues = { ...step.values };
  const overrides = { ...step.overrides };
  for (const [key, field] of Object.entries(tool.fields)) {
    if (!isBound(field) || !Object.hasOwn(overrides, field.bind)) continue;
    values[key] = overrides[field.bind];
    delete overrides[field.bind];
  }
  const { overrides: _, ...rest } = step;
  return Object.keys(overrides).length
    ? { ...rest, values, overrides }
    : { ...rest, values };
}

/**
 * Puts settings of a step back to its layer's defaults, as one undo of its
 * own. `keys`: just these, shown or not. `within`: those of these that show
 * and differ, then those that show again because of it, until none does (a
 * blur's radius, hidden by the method it is put back from). The defaults
 * are written, not left out, so actions and synced settings carry them.
 * Null when nothing differs.
 */
export function resetStepValues(
  photo: PhotoDocument,
  stepId: string,
  what: { keys: readonly string[] } | { within: readonly string[] },
  frame?: Size,
): Edit | null {
  const found = photo.steps.find((each) => each.id === stepId);
  if (!found) return null;
  const from = withoutOverrides(found);
  let step = from;
  const put = (changes: Map<string, Change>) => {
    const values = { ...step.values };
    for (const [key, { back }] of changes) values[key] = back;
    step = { ...step, values };
  };
  if ('keys' in what) {
    put(changesOf(photo, step, what.keys, true));
  } else {
    for (;;) {
      const changes = changesOf(photo, step, what.within);
      if (!changes.size) break;
      put(changes);
    }
  }
  if (step === from || sameData(step.values, from.values)) return null;
  const edit = updateStepValues(
    {
      ...photo,
      steps: photo.steps.map((each) => (each.id === stepId ? from : each)),
    },
    stepId,
    step.values,
    frame,
  );
  if (!edit) return null;
  // Not a slider's edit: one undo of its own, drawn at full size at once.
  const { key: _key, live: _live, ...once } = edit;
  return { ...once, label: `Reset ${toolName(found.toolId)}` };
}
