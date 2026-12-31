import { lensPlaces, type Size } from '@photo/engine';

import type { PhotoDocument } from '../document';
import { groundOf, toSeen } from '../photo/lens-stand';

/*
 * Where the camera focused, as its file says it, and where that is in the
 * photo as it is now: cropped, turned, mirrored and straightened with it. Pure.
 */

/** A place in shares of a picture: its middle, and its size where the camera says one. */
export type FocusPlace = {
  x: number;
  y: number;
  width?: number;
  height?: number;
};

/** What a photo's file says of its focus, the photo upright. */
export type FileFocus = {
  places: FocusPlace[];
  /** The camera says it is sharp there; else only that it was told to look there. */
  sure: boolean;
  /** How large the camera's picture was, when it says so. */
  size?: Size;
};

/** Two pictures of one shape: a raw file's edges come out a few pixels off its camera's own. */
const sameShape = (a: Size, b: Size) =>
  Math.abs((a.width * b.height) / (a.height * b.width) - 1) < 0.03;

/**
 * Where a file's focus is in a photo as it is edited, `source` the size its
 * file opened at (as the camera says it when that isn't known); none when it
 * can't be told: another program cropped the file since, or only drawing it
 * tells where the picture went.
 */
export function focusNow(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  { places, size }: FileFocus,
  source: Size | undefined = size,
): FocusPlace[] {
  if (size && source && !sameShape(size, source)) return [];
  if (!photo.steps.length) return places;
  if (!source) return [];
  const ground = groundOf(photo, source);
  // Lines it finds itself as it is drawn.
  const { upright = 'off' } = ground?.step?.values ?? {};
  if (!ground || (ground.step?.enabled && upright !== 'off')) return [];
  const { seen } = ground;
  const lens = lensPlaces(ground.size, ground.settings);
  const onto = toSeen(ground);
  const now = (x: number, y: number) => {
    const at = onto(lens.to({ x, y }));
    return { x: at.x / seen.width, y: at.y / seen.height };
  };
  return places.flatMap(({ x, y, width, height }) => {
    const at = now(x, y);
    if (!(at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1)) return [];
    if (width === undefined || height === undefined) return [at];
    // As wide and as high as its sides lie now.
    const sides = [
      now(x - width / 2, y),
      now(x + width / 2, y),
      now(x, y - height / 2),
      now(x, y + height / 2),
    ];
    const across = sides.map((side) => side.x);
    const down = sides.map((side) => side.y);
    return [
      {
        ...at,
        width: Math.max(...across) - Math.min(...across),
        height: Math.max(...down) - Math.min(...down),
      },
    ];
  });
}
