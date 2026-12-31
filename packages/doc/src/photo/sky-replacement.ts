import { FULL_PLACEMENT, type Placement } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { BOARD_TOOL } from '../read';

/*
 * Photoshop's Edit › Sky Replacement, of layers there are: a group that
 * passes through, and in it one sky mask every part is cut by (a hidden
 * layer whose live mask the sky model draws from what is under it, its
 * edge moved and softened). Under the sky, the rest's edge loses the old
 * sky's color (Decontaminate colors), so no halo of it shows where the
 * edge is soft; then the sky (another open photo filling the picture,
 * scaled, flipped, its brightness and temperature on its layer); then the
 * rest takes the sky's color (Match Color to the sky photo) and its light
 * (the sky blurred over it, multiplied or screened). Every part stays a
 * layer to change by hand.
 */

export const SKY_TOOL = 'layer:image';

/** How the sky goes in: all but `sky` optional, as Photoshop's dialog has them. */
export type SkyReplacement = {
  /** The open photo whose sky goes in. */
  sky: string;
  /** Shift Edge: the sky's edge moved out (above 0) or in, % of the shorter side, −10–10. */
  shift?: number;
  /** Fade Edge: how soft the edge is, % of the shorter side, 0–25 (default 1). */
  fade?: number;
  /** The sky's brightness and temperature, −100–100. */
  brightness?: number;
  temperature?: number;
  /** Scale: the sky photo's size, % of the picture's, 100–400 (default 100), about the middle. */
  scale?: number;
  /** Flip: the sky photo mirrored side to side. */
  flip?: boolean;
  /** Lighting Mode: the sky's light darkens the rest (multiply, the default) or brightens it (screen). */
  mode?: 'multiply' | 'screen';
  /** Lighting Adjustment: how strongly the sky's light lies over the rest, 0–100 (default 50). */
  lighting?: number;
  /** Edge Lighting: how much the rest's edge loses the old sky's color for the new, 0–100 (default 100). */
  edge?: number;
  /** Color Adjustment: how much the rest takes the sky's color, 0–100 (default 50). */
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
 * when `sky` is empty or a layer it needs is missing.
 */
export function replaceSky(
  photo: PhotoDocument,
  settings: SkyReplacement,
): Edit<{ groupId: string; skyId: string; maskId: string }> | null {
  const board = getTool(BOARD_TOOL);
  const fill = getTool('layer:fill');
  const image = getTool(SKY_TOOL);
  const adjust = getTool('layer:adjust');
  const match = getTool('layer:match');
  const clean = getTool('layer:decontaminate');
  const blur = getTool('layer:blur');
  if (
    !settings.sky ||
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
  const fade = clamp(settings.fade, 0, 25, 1);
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
  const skyMask = {
    parts: [{ op: 'add', shape: { kind: 'sky' } }],
    feather: fade,
    invert: false,
    ...(shift
      ? {
          modify: [
            {
              kind: shift > 0 ? 'expand' : 'contract',
              amount: Math.abs(shift),
            },
          ],
        }
      : {}),
  };
  // Every part is cut by the one mask, its edge no softer than `fade`.
  const bySky = { mask: 'layer', maskLayer: maskId, maskFeather: 0 };
  const byRest = { ...bySky, maskInvert: true };
  const skyPhoto = { photos: [settings.sky], placement, fit: 'cover' };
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
    toolStep(board, bySky, [], skyId),
    toolStep(image, skyPhoto, [], skyId),
    ...(brightness || temperature
      ? [toolStep(adjust, { brightness, temperature }, [], skyId)]
      : []),
    ...(color > 0
      ? [
          toolStep(
            match,
            {
              ...byRest,
              photos: [settings.sky],
              color,
              light: color / 2,
              keepWhites: true,
            },
            [],
            groupId,
          ),
        ]
      : []),
    ...(lighting > 0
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
          toolStep(image, skyPhoto, [], lightId),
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
      ...(lighting > 0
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
    selection: { kind: 'group', groupId },
    result: { groupId, skyId, maskId },
  };
}
