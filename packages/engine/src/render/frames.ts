import { gpuDevice } from './gpu/device';
import { type ScreenTone, screenFrame } from './gpu/screen';
import { pixelsAt } from './pipeline';
import { previewAt, previewScale } from './screen/previews';
import { sourceOf } from './sources';
import { type PhotoState, tick } from './state';
import { isGone, onDevice, pictureOf, type Surface } from './surface';

/*
 * Worker only. The pixels of one node (the source or a step) for the main
 * thread: the screen's frames and single-node exports.
 */

/**
 * The pixels of the source or a step, read back or computed again if they
 * were let go. With `preview`, a step whose full-size result isn't ready
 * yet gives its preview instead, so the screen never waits for the
 * full-size pass.
 */
export async function frameOf(
  photo: PhotoState,
  key: string,
  preview = false,
): Promise<Surface> {
  photo.used = tick();
  if (key === 'source') return sourceOf(photo);
  const index = photo.jobs.findIndex((job) => job.id === key);
  if (index < 0 || !(photo.steps.has(key) || photo.previews.has(key))) {
    throw new Error('This step has not been calculated yet.');
  }
  const entry = photo.steps.get(key);
  const ready =
    entry?.chain === photo.chains[index] &&
    entry.surface &&
    !isGone(entry.surface);
  if (preview && !ready && previewScale(photo) < 1) {
    const node = await previewAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
    });
    return node.surface;
  }
  const node = await pixelsAt(photo, index, {
    live: () => !photo.dropped,
    status: () => {},
  });
  return node.surface;
}

/**
 * A frame to hand to the main thread, shrunk to `maxSide` on its long side
 * if it is larger: drawn by the GPU onto the screen's canvas and handed
 * over, never read back (`screenFrame`; read back on the software
 * adapter, whose canvas loses the device).
 */
export async function copyOf(
  surface: Surface,
  maxSide = 0,
  tone: ScreenTone = 'cut',
): Promise<ImageBitmap> {
  const device = await gpuDevice();
  onDevice(surface, device);
  return screenFrame(device, pictureOf(surface), maxSide, tone);
}
