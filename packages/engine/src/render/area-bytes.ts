import { areaMask } from './bake';
import { maskBytes } from './mask-bytes';
import type { AreaJob, MaskBytes } from './protocol';
import type { PhotoState } from './state';

/*
 * Worker only. An area selection over its photo as bytes, no file of it
 * made (the `area-mask` request): what the line round it is drawn from
 * when it looks at the photo's pixels. One that doesn't is drawn by a
 * selection worker, which waits for no photo.
 */
export async function areaBytes(
  photo: PhotoState,
  area: AreaJob,
): Promise<MaskBytes> {
  const canvas = await areaMask(photo, area, {
    live: () => !photo.dropped,
    status: () => {},
  });
  const { width, height } = canvas;
  return { width, height, data: maskBytes(canvas) };
}
