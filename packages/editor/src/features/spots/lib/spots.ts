import { findSpots, type Pixels, type Spot, spotMap } from '@photo/engine';

import { photoPorts, usePhotoStore } from '../../../entities/photo';

/*
 * Lightroom's Visualize Spots over a photo as it comes out: the dust and
 * specks in its even parts, to heal (a spot layer at each), and the view
 * that shows them. Measured on a copy 2048 pixels on its long side, so a
 * speck of a few pixels in the photo still shows. No screen offers it yet.
 */

/** The long side the photo is looked at in, in pixels. */
const SIDE = 2048;

async function pictureOf(photoId: string): Promise<Pixels | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  return photoPorts(photoId).pixels(photo, SIDE);
}

/**
 * The spots of a photo as it comes out, the most standing out first, at a
 * sensitivity 0–100 (50); none when it isn't open.
 */
export async function photoSpots(
  photoId: string,
  { sensitivity = 50, most = 20 }: { sensitivity?: number; most?: number } = {},
): Promise<Spot[]> {
  const picture = await pictureOf(photoId);
  return picture ? findSpots(picture, { sensitivity, most }) : [];
}

/**
 * The Visualize Spots view of a photo as it comes out: white where it is
 * even, dark where it stands out. Null when it isn't open.
 */
export async function spotView(
  photoId: string,
  sensitivity = 50,
): Promise<Pixels | null> {
  const picture = await pictureOf(photoId);
  return picture ? spotMap(picture, sensitivity) : null;
}
