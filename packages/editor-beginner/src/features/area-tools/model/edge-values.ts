import { edgeNow } from '@photo/doc';
import {
  handOnEdge,
  layerFrame,
  type Photo,
  refineEdge,
  usePhotoStore,
} from '@photo/editor';
import { edgeLimits, type Size } from '@photo/engine';

import { pressName } from '../../../shared/model/value-press';

/*
 * The values of a selection's edge as a hand sets them: in pixels of the
 * photo, where the document has shares of its shorter side. A slider goes
 * as far as a hand usually does, finer near nothing; past that it is typed.
 */

export const LENGTHS = ['feather', 'radius', 'move', 'even', 'specks'] as const;
export type Length = (typeof LENGTHS)[number];

/** How far each slider goes, in pixels. */
const REACH: Record<Length, number> = {
  feather: 250,
  radius: 250,
  move: 100,
  even: 100,
  specks: 100,
};

/** The most of a length on a picture: what can be typed, and where its slider ends, in pixels. */
export function reachOf(of: Length, { width, height }: Size) {
  const short = Math.min(width, height);
  const most = Math.floor((edgeLimits(short)[of] * short) / 100);
  return { most, slider: Math.min(REACH[of], most) };
}

/** A value's place on its slider, 0–1 (both ways where it goes both): finer the nearer it is to nothing. */
export const toPlace = (value: number, end: number) =>
  Math.sign(value) * Math.sqrt(Math.abs(value) / end);
export const fromPlace = (at: number, end: number) => {
  const value = Math.round(end * at * at);
  return value ? Math.sign(at) * value : 0;
};

const shortOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return Math.min(width, height);
};

/** What the edge of what is selected is given; null with nothing selected. */
export const edgeOf = ({ area }: Photo) => (area ? edgeNow(area) : null);

/** Pixels as they are read: whole ones, or to a tenth. */
const shown = (pixels: number) => {
  const value = Math.round(pixels * 10) / 10;
  return value || 0;
};

/** The lengths of the edge of what is selected, in pixels; all 0 with nothing selected. */
export function edgePixels(photo: Photo): Record<Length, number> {
  const now = edgeOf(photo);
  const short = shortOf(photo);
  return Object.fromEntries(
    LENGTHS.map((key) => [key, now ? shown((now[key] * short) / 100) : 0]),
  ) as Record<Length, number>;
}

/** Sets a length in pixels: a drag of its slider is one undo. */
export function setEdgePixels(photoId: string, of: Length, pixels: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo?.area) return;
  refineEdge(photoId, { [of]: (100 * pixels) / shortOf(photo) }, pressName());
}

/** A value of the edge is held, or let go of: its whole mask waits for that. */
export const holdEdge = (photoId: string) => (down: boolean) =>
  handOnEdge(down ? photoId : null);
