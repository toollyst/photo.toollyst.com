import {
  type CullRules,
  type CullVerdict,
  cullPhotos as cullVerdicts,
} from '@photo/doc';
import { CULL_SIDE, type CullReading, cullReading } from '@photo/engine';

import { findFaces } from '../../../shared/models';
import { flagPhotos, libraryPhotos } from './library';
import { pictureOf } from './picture';

/*
 * Lightroom's assisted culling over the library's photos: each read on this
 * device (its faces' eyes by the face model, its focus from its edges;
 * never sent anywhere), and those with closed eyes or out of focus set
 * aside, flagged as rejects when asked. No screen offers it yet.
 */

/** A picture's pixels, before it is handed to the face model. */
function pixelsOf(picture: ImageBitmap) {
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(picture, 0, 0);
  return context.getImageData(0, 0, picture.width, picture.height);
}

/**
 * Reads photos (`ids`, all with none) for culling: their faces (with
 * `faces`, the face model: downloaded once) and focus. The readings by
 * photo, and the photos that couldn't be read.
 */
export async function readForCulling({
  ids,
  faces = true,
}: {
  ids?: readonly string[];
  faces?: boolean;
} = {}): Promise<{
  readings: Record<string, CullReading>;
  failed: string[];
}> {
  const readings: Record<string, CullReading> = {};
  const failed: string[] = [];
  for (const item of await libraryPhotos()) {
    if (ids && !ids.includes(item.id)) continue;
    const picture = await pictureOf(item, CULL_SIDE).catch(() => null);
    const pixels = picture && pixelsOf(picture);
    if (!picture || !pixels) {
      picture?.close();
      failed.push(item.id);
      continue;
    }
    // The face model is handed the picture: its pixels are read first.
    if (!faces) picture.close();
    const found = faces ? await findFaces(picture) : [];
    readings[item.id] = cullReading(
      pixels.data,
      pixels.width,
      pixels.height,
      found,
    );
  }
  return { readings, failed };
}

/**
 * Culls photos (`ids`, all with none): which to keep and which to set
 * aside (closed eyes, out of focus, as `rules` asks), and with `flag`,
 * those flagged as rejects. Photos that couldn't be read are in `failed`.
 */
export async function cullLibraryPhotos({
  ids,
  rules = {},
  flag = false,
}: {
  ids?: readonly string[];
  rules?: CullRules;
  flag?: boolean;
} = {}): Promise<{
  keep: string[];
  reject: CullVerdict[];
  failed: string[];
}> {
  const { readings, failed } = await readForCulling({
    ids,
    faces: rules.eyes !== false,
  });
  const { keep, reject } = cullVerdicts(readings, rules);
  if (flag && reject.length) {
    await flagPhotos(
      reject.map((verdict) => verdict.id),
      'reject',
    );
  }
  return { keep, reject, failed };
}
