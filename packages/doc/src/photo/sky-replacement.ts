import {
  type Area,
  autoEdge,
  FULL_PLACEMENT,
  type Placement,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { BOARD_TOOL } from '../read';
import { BITMAP_TOOL } from '../retouch/bake';

/*
 * Photoshop's Edit › Sky Replacement, of layers there are: a group that
 * passes through, and in it one sky mask every part is cut by (a hidden
 * layer whose live mask the sky model draws from what is under it, its
 * edge found again branch by branch, moved and softened). Under the sky, the rest's edge loses the old
 * sky's color (Decontaminate colors), so no halo of it shows where the
 * edge is soft; then the sky (another open photo filling the picture,
 * scaled, flipped, its brightness and temperature on its layer). The rest
 * is lit as it would be under it: by how much lighter, and of what color,
 * the new sky is than the one that was there (Match Color's way "light").
 * Or, as Photoshop does it, it takes the sky's colors and the sky blurred
 * is laid over it, multiplied or screened. Every part stays a layer to
 * change by hand, and all of it together is read back and changed
 * (`skyOf`, `changeSky`).
 *
 * One mask cuts every part, and no gray copy of the new sky is laid along
 * the edge: that way is patented (docs/build/items/S-33.md).
 */

export const SKY_TOOL = 'layer:image';

/** The kinds of layer that draw its picture. */
export const SKY_PICTURES: ReadonlySet<string> = new Set([
  SKY_TOOL,
  BITMAP_TOOL,
]);

/** A sky from a file: its pixels, an asset of the photo, and its size. */
export type SkyPixels = { asset: string; width: number; height: number };

/** How the sky goes in: all but `sky` optional, as Photoshop's dialog has them. */
export type SkyReplacement = {
  /** The open photo whose sky goes in, or a picture's pixels. */
  sky: string | SkyPixels;
  /** Shift Edge: the sky's edge moved out (above 0) or in, % of the shorter side, −10–10. */
  shift?: number;
  /** Fade Edge: how much softer the edge is than it was found, % of the shorter side, 0–25 (default 0). */
  fade?: number;
  /** The sky's brightness and temperature, −100–100. */
  brightness?: number;
  temperature?: number;
  /** Scale: the sky photo's size, % of the picture's, 100–400 (default 100), about the middle. */
  scale?: number;
  /** Flip: the sky photo mirrored side to side. */
  flip?: boolean;
  /** How its light reaches the rest: `relight` (the default) lights it by how the new sky differs from the old; the sky blurred over it darkens it (multiply) or brightens it (screen), Photoshop's Lighting Mode. */
  mode?: 'relight' | 'multiply' | 'screen';
  /** Lighting Adjustment: how strongly the sky's light changes the rest's, or lies over it, 0–100 (default 50). */
  lighting?: number;
  /** Edge Lighting: how much the rest's edge loses the old sky's color for the new, 0–100 (default 100). */
  edge?: number;
  /** Color Adjustment: how much the rest takes the color of its light, or its colors, 0–100 (default 50). */
  color?: number;
  /** Where the sky photo is: the whole picture by default, filled; over `scale` and `flip`. */
  placement?: Placement;
};

/** How blurred the sky is as the rest's light, % of the shorter side. */
const LIGHT_BLUR = 10;

const clamp = (
  value: number | undefined,
  min: number,
  max: number,
  or: number,
) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : or;

/**
 * The sky, its edge found again from the photo between the branches the
 * model is too coarse for, then moved and softened.
 */
function skyArea(shift: number, fade: number, frame: Size): Area {
  const found: Area = {
    parts: [{ op: 'add', shape: { kind: 'sky' } }],
    feather: fade,
    invert: false,
  };
  const edge = { kind: 'edge', even: 0, contrast: 0, soft: true } as const;
  return {
    ...found,
    modify: [{ ...edge, move: shift, ...autoEdge(found, frame) }],
  };
}

/** What its picture's step has: another open photo, or pixels of its own. */
export const pictureValues = (sky: string | SkyPixels, placement: Placement) =>
  typeof sky === 'string'
    ? { photos: [sky], placement, fit: 'cover' }
    : { asset: sky.asset, placement };

/** The sky photo's box: the whole picture `scale` times, about the middle. */
function skyPlacement(settings: SkyReplacement): Placement {
  if (settings.placement) return settings.placement;
  const size = clamp(settings.scale, 100, 400, 100) / 100;
  return {
    ...FULL_PLACEMENT,
    x: (1 - size) / 2,
    y: (1 - size) / 2,
    width: size,
    height: size,
    ...(settings.flip ? { flipX: true } : {}),
  };
}

/**
 * Replaces the photo's sky: the group on top. One undo; the ids of the
 * group, the sky layer (the board its photo is on) and the sky mask. Null
 * when `sky` is empty or a layer it needs is missing. `frame`: the photo's
 * size, which says how far off its edge can be.
 */
export function replaceSky(
  photo: PhotoDocument,
  settings: SkyReplacement,
  frame: Size,
): Edit<{
  groupId: string;
  skyId: string;
  maskId: string;
  pictureId: string;
}> | null {
  const board = getTool(BOARD_TOOL);
  const fill = getTool('layer:fill');
  const { sky } = settings;
  const image = getTool(typeof sky === 'string' ? SKY_TOOL : BITMAP_TOOL);
  const adjust = getTool('layer:adjust');
  const match = getTool('layer:match');
  const clean = getTool('layer:decontaminate');
  const blur = getTool('layer:blur');
  if (
    !sky ||
    !board ||
    !fill ||
    !image ||
    !adjust ||
    !match ||
    !clean ||
    !blur
  ) {
    return null;
  }
  const shift = clamp(settings.shift, -10, 10, 0);
  const fade = clamp(settings.fade, 0, 25, 0);
  const brightness = clamp(settings.brightness, -100, 100, 0);
  const temperature = clamp(settings.temperature, -100, 100, 0);
  const lighting = clamp(settings.lighting, 0, 100, 50);
  const edge = clamp(settings.edge, 0, 100, 100);
  const color = clamp(settings.color, 0, 100, 50);
  const placement = skyPlacement(settings);
  const groupId = crypto.randomUUID();
  const maskId = crypto.randomUUID();
  const skyId = crypto.randomUUID();
  const lightId = crypto.randomUUID();
  const skyMask = skyArea(shift, fade, frame);
  // Every part is cut by the one mask, its edge no softer than `fade`.
  const bySky = { mask: 'layer', maskLayer: maskId, maskFeather: 0 };
  const byRest = { ...bySky, maskInvert: true };
  const picture = pictureValues(sky, placement);
  const relit = (settings.mode ?? 'relight') === 'relight';
  const pictureStep = toolStep(image, picture, [], skyId);
  const steps: Step[] = [
    toolStep(board, {}, [], groupId),
    toolStep(
      board,
      { mask: 'area', maskSelection: skyMask, maskFeather: 0 },
      [],
      maskId,
    ),
    toolStep(fill, { color: '#ffffff' }, [], maskId),
    ...(edge > 0
      ? [toolStep(clean, { ...byRest, amount: edge }, [], groupId)]
      : []),
    ...(relit && (color > 0 || lighting > 0)
      ? [
          toolStep(
            match,
            {
              ...byRest,
              layer: skyId,
              within: maskId,
              how: 'light',
              light: lighting,
              color,
            },
            [],
            groupId,
          ),
        ]
      : []),
    toolStep(board, bySky, [], skyId),
    pictureStep,
    ...(brightness || temperature
      ? [toolStep(adjust, { brightness, temperature }, [], skyId)]
      : []),
    ...(color > 0 && !relit && typeof sky === 'string'
      ? [
          toolStep(
            match,
            {
              ...byRest,
              photos: [sky],
              color,
              light: color / 2,
              keepWhites: true,
            },
            [],
            groupId,
          ),
        ]
      : []),
    ...(lighting > 0 && !relit
      ? [
          toolStep(
            board,
            {
              ...byRest,
              blend: settings.mode === 'screen' ? 'screen' : 'multiply',
              opacity: lighting / 2,
            },
            [],
            lightId,
          ),
          toolStep(image, picture, [], lightId),
          toolStep(
            blur,
            { method: 'gaussian', radius: LIGHT_BLUR },
            [],
            lightId,
          ),
        ]
      : []),
  ];
  return {
    label: 'Sky replacement',
    steps: [...photo.steps, ...steps],
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        name: 'Sky replacement',
        enabled: true,
        board: true,
        passThrough: true,
      },
      // Hidden: it only cuts the others.
      [maskId]: {
        id: maskId,
        name: 'Sky mask',
        enabled: false,
        board: true,
        parent: groupId,
      },
      [skyId]: {
        id: skyId,
        name: 'Sky',
        enabled: true,
        board: true,
        parent: groupId,
      },
      ...(lighting > 0 && !relit
        ? {
            [lightId]: {
              id: lightId,
              name: 'Foreground lighting',
              enabled: true,
              board: true,
              parent: groupId,
            },
          }
        : {}),
    },
    selection: { kind: 'step', stepId: pictureStep.id },
    result: { groupId, skyId, maskId, pictureId: pictureStep.id },
  };
}
