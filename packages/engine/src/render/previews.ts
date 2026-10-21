import type { Size } from '../core/types';
import { reading, retire, scheduleSweep } from './cache';
import { scaledCopy } from './canvas';
import { boardStart, computePhotoBoard, computeWith } from './pipeline';
import { sourceOf } from './sources';
import {
  NO_SETTINGS,
  type Node,
  type PhotoState,
  STALE,
  tick,
  type Work,
} from './state';

/*
 * Worker only. Large photos are previewed first, as photo editors do: the
 * changed steps are computed on a copy about the size of a screen and shown
 * right away, then, once the edits settle, at full size. Downloads always use
 * full size.
 */

/** Previews are computed on a copy this many pixels on the long side. */
const PREVIEW_SIDE = 2048;
/** Photos up to this long side are quick enough to preview at full size. */
const PREVIEW_FROM = 2560;

/** How much smaller previews are than the photo; 1 when it is small enough to preview as it is. */
export function previewScale(photo: PhotoState): number {
  if (!photo.size) return 1;
  const side = Math.max(photo.size.width, photo.size.height);
  return side > PREVIEW_FROM ? PREVIEW_SIDE / side : 1;
}

/** The source scaled down for previews, made again if it was let go. */
async function proxyOf(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.proxy) return photo.proxy;
  const source = await sourceOf(photo);
  if (!photo.proxy) {
    const scale = previewScale(photo);
    photo.proxy = scaledCopy(
      source,
      Math.max(1, Math.round(source.width * scale)),
      Math.max(1, Math.round(source.height * scale)),
    );
  }
  return photo.proxy;
}

/** The preview under step `index`: the proxy, or the step before's preview. */
function previewBelow(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  return index > 0
    ? previewAt(photo, index - 1, work)
    : proxyOf(photo).then((bitmap) => ({ bitmap, settings: NO_SETTINGS }));
}

/**
 * The preview after step `index` of the photo's last run, computed on the
 * smaller copy from the closest preview kept.
 */
export async function previewAt(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  const proxy = await proxyOf(photo);
  const scale = proxy.width / (photo.size as Size).width;
  let node: Node = { bitmap: proxy, settings: NO_SETTINGS };
  let start = 0;
  for (let i = index; i >= 0; i--) {
    const kept = photo.previews.get(photo.jobs[i].id);
    if (kept?.chain === photo.chains[i] && kept.bitmap) {
      kept.used = tick();
      node = { bitmap: kept.bitmap, settings: kept.settings };
      start = i + 1;
      break;
    }
  }
  const under = (at: number) => previewBelow(photo, at, work);
  const placed: Work = { ...work, place: { jobs: photo.jobs, under } };
  for (let i = start; i <= index; i++) {
    const step = photo.jobs[i];
    const chain = photo.chains[i];
    const first = step.board ? boardStart(photo.jobs, i) : i;
    // A board's step starts again from what is below the board.
    const input = first < i ? await previewBelow(photo, first, work) : node;
    const computed = await reading([input.bitmap], () =>
      step.board
        ? computePhotoBoard(
            input,
            photo.jobs.slice(first, i + 1),
            photo.jobs,
            placed,
            scale,
            under,
          )
        : computeWith(input, step, placed, scale),
    );
    const bitmap = computed.bitmap;
    if (photo.chains[i] !== chain || photo.dropped) {
      if (bitmap !== input.bitmap) bitmap.close();
      throw STALE;
    }
    const previous = photo.previews.get(step.id);
    if (previous?.bitmap) retire([previous.bitmap]);
    photo.previews.set(step.id, {
      chain,
      bitmap,
      settings: computed.settings,
      used: tick(),
    });
    scheduleSweep();
    if (!work.live()) throw STALE;
    if (photo.steps.get(step.id)?.chain !== chain) {
      work.preview?.({
        stepId: step.id,
        chain,
        width: Math.max(1, Math.round(bitmap.width / scale)),
        height: Math.max(1, Math.round(bitmap.height / scale)),
      });
    }
    node = { bitmap, settings: computed.settings };
  }
  return node;
}
