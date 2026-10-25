import { reading } from './cache';
import { gpuDevice } from './gpu/device';
import { measuredFloatsOf } from './gpu/readout';
import { shownPixels } from './pipeline';
import type { MeasuredPixels, MeasurePart } from './protocol';
import { onDevice, pictureOf } from './surface';

/*
 * Worker only. A photo's last result measured for an agent (`sample`,
 * `check`): each part read off the GPU picture by its box as floats
 * (`measuredFloatsOf`), so a value past white or outside sRGB comes as the
 * engine has it, never an encoded 8-bit file's byte.
 */

export async function measured(
  photoId: string,
  parts: readonly MeasurePart[],
): Promise<MeasuredPixels> {
  const surface = await shownPixels(photoId);
  if (!surface) throw new Error('This photo is not open.');
  const device = await gpuDevice();
  onDevice(surface, device);
  return reading([surface], async () => {
    const picture = pictureOf(surface);
    const read: MeasuredPixels['parts'] = [];
    for (const { area, longestSide } of parts) {
      const { width, height, data } = await measuredFloatsOf(
        device,
        picture,
        area,
        longestSide,
      );
      read.push({ width, height, data: data as Float32Array<ArrayBuffer> });
    }
    return {
      frame: { width: surface.width, height: surface.height },
      parts: read,
    };
  });
}
