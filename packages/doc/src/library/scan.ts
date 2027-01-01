import {
  cornersOnImage,
  type Placement,
  type ScannedPhoto,
  type Size,
} from '@photo/engine';

import {
  type Corners,
  setPerspectiveCrop,
  underPerspective,
} from '../canvas/perspective-crop';
import { settleOn } from '../canvas/reframe';
import type { PhotoDocument } from '../document';
import { ENDING } from './rename';

/*
 * Photoshop's Crop and Straighten Photos: several photos lying on one scan,
 * each made a photo of its own. Every one of them draws the scan's own file,
 * cut to its box and straightened: no pixel is copied, and its edges can
 * still be moved. Pure.
 */

/** Where a photo found on a picture of a scan (`picture` big) lies, as a box that can be dragged. */
export const scanBox = (
  { x, y, width, height, angle }: ScannedPhoto,
  picture: Size,
): Placement => ({
  x: (x - width / 2) / picture.width,
  y: (y - height / 2) / picture.height,
  width: width / picture.width,
  height: height / picture.height,
  rotation: angle,
});

/** The scan's document with only what one box of it holds, straight; null when the box holds nothing. */
export function photoOfScan(
  scan: PhotoDocument,
  box: Placement,
  source: Size,
): PhotoDocument | null {
  const size = underPerspective(scan, source).size ?? source;
  const at = cornersOnImage(box, size);
  const corners = [0, 1, 2, 3].map((i) => ({
    x: at[i * 2],
    y: at[i * 2 + 1],
  })) as unknown as Corners;
  const edit = setPerspectiveCrop(scan, { corners, aspect: 'free' }, size);
  return edit && settleOn(scan, edit, source);
}

/** What the photos of a scan are called: "scan 1.jpg", "scan 2.jpg" …, those `taken` passed by. */
export function scanNames(
  name: string,
  count: number,
  taken: Iterable<string> = [],
): string[] {
  const ending = ENDING.exec(name)?.[0] ?? '';
  const own = name.slice(0, name.length - ending.length);
  const has = new Set(taken);
  const names: string[] = [];
  for (let n = 1; names.length < count; n++) {
    const next = `${own} ${n}${ending}`;
    if (!has.has(next)) names.push(next);
  }
  return names;
}
