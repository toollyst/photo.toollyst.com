import { layerName, nameFor } from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { recolored, usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { saver } from '../../../shared/platform';
import { addLuts } from './library';

/** How many points a side a table of a photo's colors has: what other apps take, and twice as fine. */
export const LUT_POINTS = [33, 64] as const;
export type LutPoints = (typeof LUT_POINTS)[number];

/**
 * A photo's corrections as a LUT: kept among the person's, or saved as a
 * .cube file. Its result is what couldn't go in, by name; null when nothing
 * can.
 */
export async function lutFromPhoto(
  photoId: string,
  {
    name,
    points,
    to,
  }: { name: string; points: LutPoints; to: 'luts' | 'file' },
): Promise<string[] | null> {
  const { pixels, left } = await recolored(photoId);
  if (!pixels) return null;
  const title = name.trim() || translate('My LUT');
  const fileName = `${title.replace(/[\\/:*?"<>|]/g, '-')}.cube`;
  const cube = await renderEngine.fitLut({ pixels, size: points, title });
  if (to === 'file') await saver().save(cube, fileName);
  else await addLuts([new File([cube], fileName, { type: cube.type })]);
  return left.map(({ id }) => leftName(photoId, id));
}

/** What a layer that can't go in a LUT is called. */
export function leftName(photoId: string, id: string): string {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return id;
  const step = photo.steps.find((each) => each.id === id);
  return translate(step ? layerName(photo, step) : nameFor(photo, id));
}
