import type { Area, AreaShape, Placement, Rect, Size } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { areaJob } from '../area/area';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { BOARD_TOOL, groupChain, isStepLocked, isStepOn } from '../read';
import { stepLayers } from '../step-layers';
import {
  pictureValues,
  replaceSky,
  SKY_PICTURES,
  type SkyPixels,
  type SkyReplacement,
} from './sky-replacement';

/*
 * A sky that was put in (`replaceSky`), read back from its layers and
 * changed in them, whichever of them is selected and whatever it is called;
 * and where a new sky goes: over all the old one was, what is sky in it
 * down to where the photo's own ended.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The values of a sky that is in, as they are set. */
export type SkyValues = Required<
  Pick<
    SkyReplacement,
    | 'shift'
    | 'fade'
    | 'brightness'
    | 'temperature'
    | 'flip'
    | 'edge'
    | 'color'
    | 'lighting'
  >
>;

export type SkyIn = {
  groupId: string;
  skyId: string;
  maskId: string;
  /** The step that draws its picture. */
  pictureId: string;
  /** The open photo it is of; null when it is pixels of its own. */
  photo: string | null;
  asset: string | null;
  placement: Placement;
  /** Whether the rest is lit by it (`relight`), so `color` and `lighting` are to be set. */
  relit: boolean;
  /** The steps they are in; null where the sky went in without. */
  steps: Record<'clean' | 'light' | 'adjust', string | null>;
  values: SkyValues;
};

const shapeIn = (area: Area | null | undefined): AreaShape | undefined => {
  let shape = area?.parts[0]?.shape;
  while (shape?.kind === 'area' || shape?.kind === 'moved') {
    shape = shape.area.parts[0]?.shape;
  }
  return shape?.kind === 'pixels' ? (shape.found ?? shape) : shape;
};

const boardStep = ({ steps }: Steps, groupId: string) =>
  steps.find((step) => step.groupId === groupId && step.toolId === BOARD_TOOL);

const areaOf = (step: Step | undefined): Area | null =>
  step?.values.mask === 'area' ? (step.values.maskSelection as Area) : null;

const numberIn = (step: Step | undefined, key: string, or: number) => {
  const value = step && stepLayers(step)?.[0]?.props[key];
  return typeof value === 'number' ? value : or;
};

/** The sky that is in `groupId`, if what is in it is one. */
function skyInside(photo: Steps, groupId: string): SkyIn | null {
  const inside = Object.values(photo.groups).filter(
    ({ parent }) => parent === groupId,
  );
  for (const { id: skyId } of inside) {
    const board = boardStep(photo, skyId);
    const maskId = board?.values.mask === 'layer' && board.values.maskLayer;
    if (typeof maskId !== 'string' || board?.values.maskInvert) continue;
    if (!inside.some(({ id }) => id === maskId)) continue;
    const area = areaOf(boardStep(photo, maskId));
    if (shapeIn(area)?.kind !== 'sky') continue;
    const on = photo.steps.filter((step) => step.groupId === skyId);
    const picture = on.find(({ toolId }) => SKY_PICTURES.has(toolId));
    if (!picture) continue;
    const beside = photo.steps.filter((step) => step.groupId === groupId);
    const clean = beside.find((s) => s.toolId === 'layer:decontaminate');
    const light = beside.find(
      (s) => s.toolId === 'layer:match' && s.values.how === 'light',
    );
    const adjust = on.find((s) => s.toolId === 'layer:adjust');
    const moved = edgeOf(area)?.move ?? 0;
    const placement = picture.values.placement as Placement;
    return {
      groupId,
      skyId,
      maskId,
      pictureId: picture.id,
      photo: ((picture.values.photos ?? []) as string[])[0] ?? null,
      asset: (picture.values.asset as string | undefined) ?? null,
      placement,
      relit: !beside.some(
        (s) => s.toolId === 'layer:match' && s.values.how !== 'light',
      ),
      steps: {
        clean: clean?.id ?? null,
        light: light?.id ?? null,
        adjust: adjust?.id ?? null,
      },
      values: {
        shift: moved,
        fade: area?.feather ?? 0,
        brightness: numberIn(adjust, 'brightness', 0),
        temperature: numberIn(adjust, 'temperature', 0),
        flip: !!placement.flipX,
        edge: numberIn(clean, 'amount', 0),
        color: numberIn(light, 'color', 0),
        lighting: numberIn(light, 'light', 0),
      },
    };
  }
  return null;
}

/** An edge only to be moved: one put in before edges were found again has none. */
const STILL = {
  kind: 'edge',
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  soft: true,
} as const;

/** How the edge of a sky's mask was found again. */
const edgeOf = (area: Area | null | undefined) =>
  area?.modify?.find((change) => change.kind === 'edge');

/** The sky that was put in, by any of its layers (a step's id, or a group's); null when that is of none. */
export function skyOf(photo: Steps, id: string): SkyIn | null {
  const step = photo.steps.find((each) => each.id === id);
  const from = step ? step.groupId : id;
  if (!from) return null;
  for (const group of groupChain(photo.groups, from)) {
    const found = skyInside(photo, group);
    if (found) return found;
  }
  return null;
}

/** The sky the photo has, the topmost that shows; null for none. */
export function skyIn(photo: Steps): SkyIn | null {
  for (let i = photo.steps.length - 1; i >= 0; i--) {
    const step = photo.steps[i];
    if (!SKY_PICTURES.has(step.toolId) || !step.groupId) continue;
    const found = skyOf(photo, step.id);
    if (found && isStepOn(photo, step)) return found;
  }
  return null;
}

/** Whether a sky's layers can be changed: none of them is locked. */
export const isSkyHeld = (photo: Steps, sky: SkyIn): boolean =>
  photo.steps.some(
    (step) =>
      [sky.pictureId, ...Object.values(sky.steps)].includes(step.id) &&
      isStepLocked(photo, step),
  );

export type SkyChange = Partial<SkyValues> & {
  /** Another picture in its place, where it goes on the photo. */
  sky?: { of: string | SkyPixels; placement: Placement };
};

const clean = (n: number, least: number, most: number) =>
  Math.min(most, Math.max(least, n));

/**
 * Changes a sky that is in, in its own layers: only what is asked, the rest
 * as it was, also what was changed by hand. One undo for a value dragged.
 * Null when nothing changes, it is gone, or its layers are locked.
 */
export function changeSky(
  photo: PhotoDocument,
  groupId: string,
  change: SkyChange,
): Edit | null {
  const sky = skyInside(photo, groupId);
  if (!sky || isSkyHeld(photo, sky)) return null;
  const { values } = sky;
  const next = { ...values, ...change };
  const { sky: other, ...asked } = change;
  const keys = (Object.keys(asked) as (keyof SkyValues)[]).filter(
    (key) => asked[key] !== undefined && asked[key] !== values[key],
  );
  if (!keys.length && !other) return null;
  const has = (...any: (keyof SkyValues)[]) =>
    any.some((key) => keys.includes(key));
  let { steps } = photo;
  const set = (id: string, values: Record<string, unknown>) => {
    steps = steps.map((step) =>
      step.id === id
        ? { ...step, values: { ...step.values, ...values } as Step['values'] }
        : step,
    );
  };
  /** Its values set, on a new step after `after` (or before `before`) when it went in without one. */
  const put = (
    id: string | null,
    toolId: string,
    values: Record<string, unknown>,
    fresh: Record<string, unknown>,
    group: string,
    at: { after: string } | { before: string },
  ) => {
    if (id) return set(id, values);
    const tool = getTool(toolId);
    if (!tool) return;
    const index =
      'after' in at
        ? steps.findIndex((step) => step.id === at.after) + 1
        : steps.findIndex((step) => step.groupId === at.before);
    steps = [
      ...steps.slice(0, index),
      toolStep(tool, { ...fresh, ...values }, [], group),
      ...steps.slice(index),
    ];
  };
  const byRest = {
    mask: 'layer',
    maskLayer: sky.maskId,
    maskFeather: 0,
    maskInvert: true,
  };
  if (has('shift', 'fade')) {
    const board = boardStep(photo, sky.maskId);
    const area = areaOf(board);
    if (board && area) {
      const move = clean(next.shift, -10, 10);
      set(board.id, {
        maskSelection: {
          ...area,
          feather: clean(next.fade, 0, 25),
          modify: edgeOf(area)
            ? area.modify?.map((change) =>
                change.kind === 'edge' ? { ...change, move } : change,
              )
            : [...(area.modify ?? []), { ...STILL, move }],
        },
      });
    }
  }
  if (has('edge')) {
    const amount = clean(next.edge, 0, 100);
    put(sky.steps.clean, 'layer:decontaminate', { amount }, byRest, groupId, {
      before: sky.skyId,
    });
  }
  if (has('color', 'lighting') && sky.relit) {
    put(
      sky.steps.light,
      'layer:match',
      {
        light: clean(next.lighting, 0, 100),
        color: clean(next.color, 0, 100),
      },
      { ...byRest, layer: sky.skyId, within: sky.maskId, how: 'light' },
      groupId,
      { before: sky.skyId },
    );
  }
  if (has('brightness', 'temperature')) {
    put(
      sky.steps.adjust,
      'layer:adjust',
      {
        brightness: clean(next.brightness, -100, 100),
        temperature: clean(next.temperature, -100, 100),
      },
      {},
      sky.skyId,
      { after: sky.pictureId },
    );
  }
  const { flipX: _flipX, ...box } = other?.placement ?? sky.placement;
  const placement: Placement = next.flip ? { ...box, flipX: true } : box;
  if (other) {
    const toolId =
      typeof other.of === 'string' ? 'layer:image' : 'layer:bitmap';
    steps = steps.map((step) => {
      if (step.id !== sky.pictureId) return step;
      const { photos: _p, asset: _a, fit: _f, ...own } = step.values;
      return {
        ...step,
        toolId,
        values: {
          ...own,
          ...pictureValues(other.of, placement),
        } as Step['values'],
      };
    });
  } else if (has('flip')) set(sky.pictureId, { placement });
  return {
    label: other ? 'Another sky' : 'Sky replacement',
    steps,
    selection: photo.selection,
    ...(other || has('flip')
      ? {}
      : { key: `sky:${groupId}:${keys.join(' ')}`, live: true }),
    result: undefined,
  };
}

/** What its picture is, to put it in anew: its pixels are only known by their shape. */
export const skyPicture = (
  { photo, asset, placement }: SkyIn,
  frame: Size,
): string | SkyPixels =>
  photo ?? {
    asset: asset ?? '',
    width: placement.width * frame.width,
    height: placement.height * frame.height,
  };

/* ---------- where it goes ---------- */

/** How far past where the photo's sky ends the new one goes, as a share of the picture: under its soft edge there is sky too. */
const PAST = 0.01;

/**
 * Where a new sky's picture goes on a `frame`, so what is sky in it (its
 * top `reach`, 0–1 of its height, all of its width) covers the photo's own
 * sky (`region`, 0–1) and ends where that ends: at its horizon. In its own
 * shape, `scale` times as large (1 at least) about there.
 */
export function skyPlace(
  frame: Size,
  region: Rect,
  picture: Size,
  reach: number,
  { scale = 100, flip = false }: { scale?: number; flip?: boolean } = {},
): Placement {
  const bottom = Math.min(1, region.y + region.height + PAST);
  const part = Math.max(0.05, Math.min(1, reach));
  const by =
    Math.max(
      ((region.width + 2 * PAST) * frame.width) / picture.width,
      ((bottom - Math.max(-PAST, region.y - PAST)) * frame.height) /
        (part * picture.height),
    ) * Math.max(1, scale / 100);
  const width = (picture.width * by) / frame.width;
  const height = (picture.height * by) / frame.height;
  return {
    x: region.x + region.width / 2 - width / 2,
    y: bottom - height * part,
    width,
    height,
    rotation: 0,
    ...(flip ? { flipX: true } : {}),
  };
}

/** How many lines a picture is looked at in for its sky. */
export const SKY_LINES = 100;
/** How much of one is sky, for it to be of the sky: a hill or a roof on it is not. */
const ALMOST = 0.94;

/**
 * How far down from its top a picture is nothing but sky, 0–1, by how much
 * of each line across it is: 1 for one that has none, which is a sky as it
 * is (clouds alone are not always seen as one).
 */
export function skyReach(lines: readonly number[]): number {
  const end = lines.findIndex((share) => share < ALMOST);
  // A line back from it: what finds a sky is no finer.
  return end < 0 || end <= lines.length * 0.05 ? 1 : (end - 1) / lines.length;
}

export type SkyPorts = Pick<PhotoPorts, 'frame' | 'areaBounds' | 'skyPicture'>;

/** All the sky there is in a picture. */
export const ALL_SKY: Area = {
  parts: [{ op: 'add', shape: { kind: 'sky' } }],
  feather: 0,
  invert: false,
};

/** A sky smaller than this share of the picture, across or down, is a gap between leaves. */
const LEAST = 0.02;

/**
 * Puts a sky in where it belongs (`skyPlace`), or `instead` in place of the
 * one a group has. `no-sky` when the photo has none.
 */
export async function skyFlow(
  photo: PhotoDocument,
  settings: SkyReplacement,
  ports: SkyPorts,
  instead?: string,
): Promise<
  Flow<{ groupId: string; skyId: string; maskId: string; pictureId: string }>
> {
  const was = instead === undefined ? null : skyInside(photo, instead);
  if (instead !== undefined && !was) return { problem: 'nothing' };
  // What stands under the sky it has: that one is no part of the photo.
  const under = was
    ? {
        ...photo,
        steps: photo.steps.slice(
          0,
          photo.steps.findIndex((step) =>
            step.groupId
              ? groupChain(photo.groups, step.groupId).includes(was.groupId)
              : false,
          ),
        ),
      }
    : photo;
  const job = areaJob(under, ALL_SKY);
  const region = job && (await ports.areaBounds(job));
  if (!region || region.width < LEAST || region.height < LEAST) {
    return { problem: 'no-sky' };
  }
  const picture = await ports.skyPicture(settings.sky);
  const reach = skyReach(picture.lines);
  const flip = settings.flip ?? was?.values.flip ?? false;
  const placement =
    settings.placement ??
    skyPlace(ports.frame, region, picture.size, reach, {
      scale: settings.scale,
      flip,
    });
  return guarded(photo, {}, (now) => {
    if (!was) return replaceSky(now, { ...settings, placement }, ports.frame);
    const { groupId, skyId, maskId, pictureId } = was;
    const made = changeSky(now, groupId, {
      sky: { of: settings.sky, placement },
      flip,
    });
    return made && { ...made, result: { groupId, skyId, maskId, pictureId } };
  });
}

/** Takes a sky that was put in out again: the photo's own is back. */
export function removeSky(photo: PhotoDocument, groupId: string): Edit | null {
  if (!skyInside(photo, groupId)) return null;
  const inside = (id: string | undefined) =>
    !!id && groupChain(photo.groups, id).includes(groupId);
  return {
    label: 'Remove the sky',
    steps: photo.steps.filter((step) => !inside(step.groupId)),
    groups: Object.fromEntries(
      Object.entries(photo.groups).filter(([id]) => !inside(id)),
    ),
    selection: { kind: 'output' },
    result: undefined,
  };
}
