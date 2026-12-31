import { asKept } from '@photo/doc';
import {
  isAreaKept,
  type LevelCounts,
  renderEngine,
  type Size,
  type Within,
} from '@photo/engine';

import { usePhotoStore } from '../model/store';
import { layerFrame } from './frame';
import { shownPhoto } from './measure';
import { areaBytes } from './ports';

/*
 * A photo's levels counted from the picture the render worker has of it,
 * all of it or where its selection is.
 */

/**
 * Where the photo's selection is, as a mask about `side` large, for what is
 * counted only there; null with none. Small where it can be drawn small:
 * one a model or the picture's colors found is drawn whole, once.
 */
export async function selectedWithin(
  photoId: string,
  side: number,
): Promise<Within | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo?.area) return null;
  const { width, height } = layerFrame(photo);
  const by = Math.min(1, side / Math.max(width, height));
  const small = {
    width: Math.max(1, Math.round(width * by)),
    height: Math.max(1, Math.round(height * by)),
    step: '',
  };
  return isAreaKept(asKept(photo.area, photo.drawn)) && by < 1
    ? areaBytes(photoId, photo, { of: 'counted', small })
    : areaBytes(photoId, photo, { of: 'counted' });
}

/**
 * The levels of an open photo's picture as step `after` leaves it (its id;
 * `source`: the photo as opened), counted from the one the worker has:
 * what the histogram shows once the photo is at rest. What was edited is
 * calculated first, and a preview isn't counted. `selected`: only where
 * its selection is.
 */
export async function levelsOf(
  photoId: string,
  after: string,
  longestSide: number,
  { selected = false }: { selected?: boolean } = {},
): Promise<{ frame: Size; levels: LevelCounts }> {
  await shownPhoto(photoId);
  const within = selected ? await selectedWithin(photoId, longestSide) : null;
  if (selected && !within) throw new Error('Nothing is selected.');
  const { levels, width, height } = await renderEngine.count(photoId, {
    key: after,
    side: longestSide,
    ...(within ? { within } : {}),
    whole: true,
  });
  if (!levels) throw new Error('The photo could not be counted.');
  return { frame: { width, height }, levels };
}
