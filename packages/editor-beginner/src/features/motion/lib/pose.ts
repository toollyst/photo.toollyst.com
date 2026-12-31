import { type PhotoDocument, pieceAt, placedBounds } from '@photo/doc';
import {
  type Affine,
  applyAffine,
  multiplyAffine,
  type Rect,
  rotateAffine,
  type Size,
  scaleAffine,
  type TimelineTrack,
  translateAffine,
  viewAt,
} from '@photo/engine';

/** A point of the picture, 0–1 of its sides. */
export type At = { x: number; y: number };

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** Where the view of a moment puts a pixel of the picture. */
export function viewAffine(
  view: TimelineTrack | undefined,
  t: number,
  duration: number,
  { width, height }: Size,
): Affine {
  const state = viewAt(view, t, duration);
  const scale = state.scale / 100;
  return [
    translateAffine(width / 2, height / 2),
    rotateAffine(state.rotation),
    scaleAffine(scale, scale),
    translateAffine(-(0.5 + state.x) * width, -(0.5 + state.y) * height),
  ].reduce(multiplyAffine);
}

/** Where a layer's own track puts it at a moment, whether its clip is on then or not; null: where it is. */
export function trackAffine(
  box: Rect,
  track: TimelineTrack,
  t: number,
  duration: number,
  size: Size,
): Affine | null {
  const state = pieceAt(
    {
      id: track.id,
      track: { ...track, start: undefined, end: undefined },
      box,
      opacity: 100,
    },
    Math.min(t, duration - 1e-3),
    duration,
    size,
  );
  return state?.affine ?? null;
}

/** A point through maps of the picture's pixels, the last first. */
export const through = (
  { x, y }: At,
  { width, height }: Size,
  ...maps: (Affine | null)[]
): At => {
  let at: [number, number] = [x * width, y * height];
  for (const map of maps.reverse()) if (map) at = applyAffine(map, ...at);
  return { x: at[0] / width, y: at[1] / height };
};

/** A box's corners, from its top left round. */
export const cornersOf = ({ x, y, width, height }: Rect = WHOLE): At[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

export const middleOf = (corners: readonly At[]): At => ({
  x: (corners[0].x + corners[2].x) / 2,
  y: (corners[0].y + corners[2].y) / 2,
});

/** Whether a point is in a box. */
export const inBox = (at: At, box: Rect) =>
  at.x >= box.x &&
  at.x <= box.x + box.width &&
  at.y >= box.y &&
  at.y <= box.y + box.height;

/** The layers' box, 0–1 of the picture. */
export const boxOf = (
  photo: PhotoDocument,
  ids: readonly string[],
  size: Size,
) => placedBounds(photo, [...ids], size);
