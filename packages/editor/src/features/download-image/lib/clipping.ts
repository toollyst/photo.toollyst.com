import { photoClippingPath } from '@photo/doc';
import {
  clippedResources,
  clippingPathOf,
  tiffResources,
  withClippingPath,
} from '@photo/engine';

import { layerFrame, type Photo } from '../../../entities/photo';
import { intoTiff } from './tiff-info';

/** Photoshop's image resources in a TIFF. */
const RESOURCES = 34377;

/** A JPEG, a TIFF or a Photoshop file of the photo with the path it is cut out by, in place of one it came with; any other as it is. */
export async function withClipping(photo: Photo, file: Blob): Promise<Blob> {
  const clipping = photoClippingPath(photo, layerFrame(photo));
  if (file.type !== 'image/tiff') return withClippingPath(file, clipping);
  if (!clipping && !(await clippingPathOf(file))) return file;
  const before = (await tiffResources(file)) ?? new Uint8Array();
  const value = clippedResources(before, clipping);
  const made = await intoTiff(file, () => [
    { tag: RESOURCES, type: 7, count: value.length, value },
  ]);
  return made ?? file;
}
