import { FULL_PLACEMENT, type Placement } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, toolStep } from './edit';
import { BOARD_TOOL } from './read';

/*
 * Photoshop's Edit › Sky Replacement, of layers there are: a group that
 * passes through, with the sky (another open photo filling the picture) on
 * a layer of its own masked to where the picture's sky is (a live mask the
 * sky model draws from what is under it, its edge moved and softened),
 * the sky's own brightness and temperature on that layer, and the
 * foreground lit as the new sky lights it (Match Color to the sky photo,
 * where the sky layer is not). Every part stays a layer to change by hand.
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
  /** Foreground lighting: how much of the sky's color and light the rest takes, 0–100 (default 50). */
  lighting?: number;
  /** Where the sky photo is: the whole picture by default, filled. */
  placement?: Placement;
};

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
 * Replaces the photo's sky: the group on top. One undo; the group's id and
 * the sky layer's (the board its photo is on). Null when `sky` is empty or
 * a layer it needs is missing.
 */
export function replaceSky(
  photo: PhotoDocument,
  settings: SkyReplacement,
): Edit<{ groupId: string; skyId: string }> | null {
  const board = getTool(BOARD_TOOL);
  const image = getTool(SKY_TOOL);
  const adjust = getTool('layer:adjust');
  const match = getTool('layer:match');
  if (!settings.sky || !board || !image || !adjust || !match) return null;
  const shift = clamp(settings.shift, -10, 10, 0);
  const fade = clamp(settings.fade, 0, 25, 1);
  const brightness = clamp(settings.brightness, -100, 100, 0);
  const temperature = clamp(settings.temperature, -100, 100, 0);
  const lighting = clamp(settings.lighting, 0, 100, 50);
  const groupId = crypto.randomUUID();
  const skyId = crypto.randomUUID();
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
  const steps: Step[] = [
    toolStep(board, {}, [], groupId),
    // The edge is only as soft as `fade`: no mask softness on top of it.
    toolStep(
      board,
      { mask: 'area', maskSelection: skyMask, maskFeather: 0 },
      [],
      skyId,
    ),
    toolStep(
      image,
      {
        photos: [settings.sky],
        placement: settings.placement ?? FULL_PLACEMENT,
        fit: 'cover',
      },
      [],
      skyId,
    ),
    ...(brightness || temperature
      ? [toolStep(adjust, { brightness, temperature }, [], skyId)]
      : []),
    ...(lighting > 0
      ? [
          toolStep(
            match,
            {
              photos: [settings.sky],
              color: lighting,
              light: lighting / 2,
              keepWhites: true,
              mask: 'layer',
              maskLayer: skyId,
              maskInvert: true,
            },
            [],
            groupId,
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
      [skyId]: {
        id: skyId,
        name: 'Sky',
        enabled: true,
        board: true,
        parent: groupId,
      },
    },
    selection: { kind: 'group', groupId },
    result: { groupId, skyId },
  };
}
