import {
  getLayerSpec,
  LEAST_CELL,
  layerKindOf,
  patternTilingOf,
  type Rect,
  type Size,
  tilingRepeat,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, settle, toolStep } from '../edit';
import { duplicate, groupIntoBoard } from '../edits';
import { changeLayerEffects, layerEffects } from '../layers/layer-effects';
import { BOARD_TOOL, groupSteps, isStepLocked, zoneSpans } from '../read';

/*
 * Illustrator's Object › Pattern › Make: the chosen artwork copied into a
 * layer of its own, hidden, which is the pattern swatch (the artwork stays
 * where it was); and a pattern put on shapes and paths as their fill, by
 * that layer's id, how it tiles, its size, angle and background (the
 * `fillPattern…` values). Change the swatch's layer and every fill made
 * of it changes. One undo each.
 */

/** How a fill repeats its pattern, as the `fillPattern…` values take it. */
export type PatternFill = {
  tile?: 'grid' | 'brick-row' | 'brick-column' | 'hex-column' | 'hex-row';
  /** Bricks: "1/2", "1/3", "1/4" or "1/5" of a repeat. */
  offset?: string;
  /** Between copies, % of the artwork's size (negative: overlapping). */
  gapX?: number;
  gapY?: number;
  /** The artwork's width, % of the picture's shorter side. */
  size?: number;
  angle?: number;
  /** How far it is moved, % of one repeat. */
  x?: number;
  y?: number;
  background?: string;
  /** What of the layers repeats it: their fill, or (a picture only) the stroke or the overlay of their style. */
  on?: 'fill' | 'stroke' | 'overlay';
};

/** Whether a layer alone holds the step (it and its own step, nothing else). */
const aloneOnItsLayer = (photo: PhotoDocument, step: Step) =>
  !!step.groupId &&
  !!photo.groups[step.groupId]?.board &&
  groupSteps(photo, step.groupId).every(
    (each) => each.id === step.id || each.toolId === BOARD_TOOL,
  );

/** How many patterns the document has: layers named "Pattern n". */
const patternCount = (photo: PhotoDocument) =>
  Object.values(photo.groups).filter((group) =>
    /^Pattern \d+$/.test(group.name),
  ).length;

/**
 * The patterns made in this document: the hidden layers that `makePattern`
 * named, and those a layer is filled with already, whatever their name; in
 * the order of the layers.
 */
export function patternsMade(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): { id: string; name: string }[] {
  const used = new Set(photo.steps.map(({ values }) => values.fillPatternArt));
  const boards = new Set(photo.steps.map(({ groupId }) => groupId));
  return [...boards].flatMap((id) => {
    const group = id ? photo.groups[id] : undefined;
    if (!group?.board || !group.name) return [];
    const isSwatch =
      used.has(group.id) ||
      (!group.enabled && /^Pattern \d+$/.test(group.name));
    return isSwatch ? [{ id: group.id, name: group.name }] : [];
  });
}

/**
 * A pattern swatch made of the artwork `ids` (steps, or layers by group
 * id): a copy of them on a new hidden layer, named. The swatch layer's id;
 * null when nothing could be copied.
 */
export function makePattern(
  photo: PhotoDocument,
  ids: readonly string[],
  { name }: { name?: string | null } = {},
): Edit<string> | null {
  const title = name?.trim() || `Pattern ${patternCount(photo) + 1}`;
  let now = photo;
  const copies: string[] = [];
  for (const id of ids) {
    const step = now.steps.find((each) => each.id === id);
    const layer = now.groups[id]?.board
      ? id
      : step?.toolId === BOARD_TOOL
        ? step.groupId
        : step && aloneOnItsLayer(now, step)
          ? step.groupId
          : null;
    const made = duplicate(
      now,
      layer ? { kind: 'group', groupId: layer } : { kind: 'step', stepId: id },
    );
    if (!made) continue;
    now = settle(now, made);
    const picked = made.selection;
    const copied =
      picked.kind === 'group'
        ? picked.groupId
        : picked.kind === 'step'
          ? (() => {
              const copy = now.steps.find((each) => each.id === picked.stepId);
              return copy?.toolId === BOARD_TOOL ? copy.groupId : copy?.id;
            })()
          : undefined;
    if (copied) copies.push(copied);
  }
  if (!copies.length) return null;
  // One layer copied is the swatch; more go together on one.
  let swatch =
    copies.length === 1 && now.groups[copies[0]]?.board ? copies[0] : null;
  if (!swatch) {
    const grouped = groupIntoBoard(now, copies, title);
    if (grouped) {
      now = settle(now, grouped);
      swatch =
        Object.keys(now.groups).find(
          (id) =>
            !(id in photo.groups) &&
            !copies.includes(id) &&
            now.groups[id].name === title,
        ) ?? null;
    } else {
      // A step alone: its copy's layer.
      swatch = now.steps.find((each) => each.id === copies[0])?.groupId ?? null;
    }
  }
  const group = swatch ? now.groups[swatch] : undefined;
  if (!swatch || !group) return null;
  return {
    label: 'Make pattern',
    steps: now.steps,
    groups: {
      ...now.groups,
      [swatch]: { ...group, name: title, enabled: false },
    },
    selection: photo.selection,
    result: swatch,
  };
}

/** Whether a step's layer can be filled with a pattern of artwork. */
const takesPattern = (step: Step) => {
  const kind = layerKindOf(step.toolId);
  return !!kind && !!getLayerSpec(kind)?.props.fillPatternArt;
};

/** A picture's pattern as the stroke of layers, or over what is on them: their layer style's. */
function styleWithPattern(
  photo: PhotoDocument,
  ids: readonly string[],
  picture: string,
  on: 'stroke' | 'overlay',
  { size, angle, x, y, background }: PatternFill,
): Edit<string[]> | null {
  const effect = on === 'stroke' ? 'styleStroke' : 'stylePattern';
  const of = on === 'stroke' ? 'styleStrokePattern' : 'stylePattern';
  const laid = { Size: size, Angle: angle, X: x, Y: y, Background: background };
  const values = {
    ...(on === 'stroke'
      ? { styleStrokeFill: 'pattern', styleStrokePattern: 'image' }
      : { stylePatternName: 'image' }),
    [`${of}Image`]: picture,
    ...Object.fromEntries(
      Object.entries(laid).flatMap(([key, value]) =>
        value === undefined ? [] : [[of + key, value]],
      ),
    ),
  };
  let now = photo;
  const changed: string[] = [];
  for (const id of ids) {
    const has = layerEffects(now, id)?.list.some(
      (each) => each.effect === effect,
    );
    const edit = changeLayerEffects(
      now,
      [id],
      has
        ? { do: 'set', effect, at: 0, values }
        : { do: 'add', effect, values },
    );
    if (!edit) continue;
    now = settle(now, edit);
    changed.push(id);
  }
  return changed.length
    ? {
        label: 'Fill with pattern',
        steps: now.steps,
        groups: now.groups,
        selection: photo.selection,
        result: changed,
      }
    : null;
}

/**
 * Shapes and paths (steps, or what is on layers by group id) filled with
 * the pattern of the layer `art`, or of a picture (`{ picture }`, an asset
 * by id: no layer needed), tiled as `fill` says (what it leaves out stays
 * as each has it). Locked ones, and the swatch's own artwork, are left.
 * The steps changed.
 */
export function fillWithPattern(
  photo: PhotoDocument,
  ids: readonly string[],
  art: string | { picture: string },
  fill: PatternFill = {},
): Edit<string[]> | null {
  const layer = typeof art === 'string' ? art : null;
  if (
    layer !== null &&
    !photo.groups[layer] &&
    !photo.steps.some((step) => step.id === layer)
  )
    return null;
  if (typeof art !== 'string' && !art.picture) return null;
  if (fill.on && fill.on !== 'fill') {
    return typeof art === 'string'
      ? null
      : styleWithPattern(photo, ids, art.picture, fill.on, fill);
  }
  const wanted = new Set(ids);
  const inSwatch = (step: Step) =>
    layer !== null &&
    (step.id === layer ||
      groupSteps(photo, layer).some((each) => each.id === step.id));
  const targets = photo.steps.filter(
    (step) =>
      (wanted.has(step.id) || (step.groupId && wanted.has(step.groupId))) &&
      takesPattern(step) &&
      !isStepLocked(photo, step) &&
      !inSwatch(step),
  );
  if (!targets.length) return null;
  const set = new Set(targets.map((step) => step.id));
  const values = {
    fillStyle: 'pattern',
    ...(typeof art === 'string'
      ? { fillPattern: 'art', fillPatternArt: art }
      : { fillPattern: 'image', fillPatternImage: art.picture }),
    ...(fill.tile ? { fillPatternTile: fill.tile } : {}),
    ...(fill.offset ? { fillPatternOffset: fill.offset } : {}),
    ...(fill.gapX !== undefined ? { fillPatternGapX: fill.gapX } : {}),
    ...(fill.gapY !== undefined ? { fillPatternGapY: fill.gapY } : {}),
    ...(fill.size !== undefined ? { fillPatternSize: fill.size } : {}),
    ...(fill.angle !== undefined ? { fillPatternAngle: fill.angle } : {}),
    ...(fill.x !== undefined ? { fillPatternX: fill.x } : {}),
    ...(fill.y !== undefined ? { fillPatternY: fill.y } : {}),
    ...(fill.background ? { fillPatternBackground: fill.background } : {}),
  };
  return {
    label: 'Fill with pattern',
    steps: photo.steps.map((step) =>
      set.has(step.id)
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    ),
    selection: photo.selection,
    result: [...set],
  };
}

/**
 * A pattern's own layer shown, to be changed where it is, or hidden again,
 * with `then` selected. One undo; null when it is no pattern, or is so
 * already.
 */
export function showPattern(
  photo: PhotoDocument,
  id: string,
  shown: boolean,
  then: PhotoDocument['selection'] = photo.selection,
): Edit | null {
  const group = photo.groups[id];
  if (!group?.board || group.enabled === shown) return null;
  return {
    label: shown ? 'Edit pattern' : 'Done with pattern',
    steps: photo.steps,
    groups: { ...photo.groups, [id]: { ...group, enabled: shown } },
    selection: then,
    result: undefined,
  };
}

/** The values that say how a fill repeats its pattern. */
const LAID = [
  'fillPatternTile',
  'fillPatternOffset',
  'fillPatternGapX',
  'fillPatternGapY',
] as const;

/**
 * The photo while its pattern `swatch` is changed: nothing but the pattern,
 * over all of it, one of its copies where its own layer draws (`bounds`, in
 * pixels of `frame`). `laid` repeats it as that layer's fill does; a plain
 * grid when left out. Drawn at `scale` its repeat is whole pixels there, so
 * the copies stay in line across the picture, with no line between them.
 * One layer, so it follows a hand. Another picture to look at, no edit.
 */
export function patternSurround(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  swatch: string,
  {
    bounds,
    frame,
    laid = {},
    scale = 1,
  }: {
    bounds: Rect;
    frame: Size;
    laid?: Readonly<Record<string, unknown>>;
    scale?: number;
  },
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const tiling = patternTilingOf(laid);
  const repeat = tilingRepeat(tiling, bounds.width, bounds.height);
  const whole = (side: number) => Math.max(1, Math.round(side * scale)) / scale;
  const [width, height] = [whole(repeat.width), whole(repeat.height)];
  // The artwork, in the middle of the first cell of a repeat.
  const share = (gap: number) => Math.max(LEAST_CELL, 1 + gap) - 1;
  const x =
    bounds.x -
    ((share(tiling.gapX) * bounds.width) / 2) * (width / repeat.width);
  const y =
    bounds.y -
    ((share(tiling.gapY) * bounds.height) / 2) * (height / repeat.height);
  const left = x - Math.max(0, Math.ceil(x / width)) * width;
  const top = y - Math.max(0, Math.ceil(y / height)) * height;
  const placement = {
    x: left / frame.width,
    y: top / frame.height,
    width: 1 - left / frame.width,
    height: 1 - top / frame.height,
    rotation: 0,
  };
  const tool = getTool('layer:shape');
  const over = (fill: Record<string, unknown>): Step[] =>
    tool
      ? [
          toolStep(
            tool,
            { shape: 'rect', strokeWidth: 0, placement, ...fill },
            [],
          ),
        ]
      : [];
  const paper = String(laid.fillPatternBackground ?? 'transparent');
  const isClear = paper === 'transparent';
  const all = [
    // What a see-through ground shows.
    ...(isClear || paper.length === 7
      ? []
      : over({ fillStyle: 'solid', fill: WHITE })),
    ...over({
      fillStyle: 'pattern',
      fillPattern: 'art',
      fillPatternArt: swatch,
      fillPatternSize:
        (100 * bounds.width) / Math.min(frame.width, frame.height),
      ...Object.fromEntries(
        LAID.flatMap((key) =>
          laid[key] === undefined ? [] : [[key, laid[key]]],
        ),
      ),
      fillPatternBackground: isClear ? WHITE : paper,
    }),
  ];
  // Its own layer is hidden, not what is on it: the copies draw that.
  const own = new Set(groupSteps(photo, swatch).map(({ id }) => id));
  const steps = photo.steps.map((step) =>
    own.has(step.id) || isCanvasStep(step) ? step : { ...step, enabled: false },
  );
  steps.splice(zoneSpans(photo).layer[1], 0, ...all);
  const group = photo.groups[swatch];
  return {
    steps,
    groups: { ...photo.groups, [swatch]: { ...group, enabled: false } },
  };
}

const WHITE = '#ffffff';

/** Whether a step says what the canvas is, not what is on it. */
const isCanvasStep = ({ toolId }: Step) => {
  const kind = layerKindOf(toolId);
  return !!kind && getLayerSpec(kind)?.role === 'geometry';
};
