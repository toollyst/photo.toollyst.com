import type { Size } from '../core/types';
import { reading, retire, scheduleSweep } from './cache';
import { scaledCopy } from './canvas';
import { previewScaleOf, scaledSize } from './copy-sizes';
import {
  boardStart,
  computePhotoBoard,
  computeWith,
  stepWork,
} from './pipeline';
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

/** How much smaller previews are than the photo; 1 when it is small enough to preview as it is. */
export function previewScale(photo: PhotoState): number {
  return photo.size ? previewScaleOf(photo.size) : 1;
}

/** The source scaled down for previews, made again if it was let go. */
async function proxyOf(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.proxy) return photo.proxy;
  const source = await sourceOf(photo);
  if (!photo.proxy) {
    const { width, height } = scaledSize(source, previewScale(photo));
    photo.proxy = scaledCopy(source, width, height);
  }
  return photo.proxy;
}

/** The preview under step `index`: the proxy, or the step before's preview. */
export function previewBelow(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  return index > 0
    ? previewAt(photo, index - 1, work)
    : proxyOf(photo).then((bitmap) => ({ bitmap, settings: NO_SETTINGS }));
}

/** The size of the picture a preview is the copy of: the photo's own to the pixel, while nothing changed it. */
function fullSize(preview: Size, proxy: Size, photo: Size): Size {
  if (preview.width === proxy.width && preview.height === proxy.height) {
    return { width: photo.width, height: photo.height };
  }
  const scale = proxy.width / photo.width;
  return {
    width: Math.max(1, Math.round(preview.width / scale)),
    height: Math.max(1, Math.round(preview.height / scale)),
  };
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
  for (let i = start; i <= index; i++) {
    const step = photo.jobs[i];
    const chain = photo.chains[i];
    // One computation of a step's preview, whoever asks: a run replaced
    // while a long step was being previewed leaves it to the next run.
    let job = photo.previewing.get(chain);
    if (!job) {
      const started = previewStep(photo, i, node, scale, work);
      const forget = () => {
        if (photo.previewing.get(chain) === started) {
          photo.previewing.delete(chain);
        }
      };
      started.then(forget, forget);
      photo.previewing.set(chain, started);
      job = started;
    }
    try {
      node = await job;
    } catch (error) {
      // Started by a run that was replaced: this work, still wanted,
      // takes it from there.
      if (error === STALE && work.live() && !photo.dropped) {
        return previewAt(photo, index, work);
      }
      throw error;
    }
    if (!work.live()) throw STALE;
    if (photo.steps.get(step.id)?.chain !== chain) {
      work.preview?.({
        stepId: step.id,
        chain,
        ...fullSize(node.bitmap, proxy, photo.size as Size),
      });
    }
  }
  return node;
}

/** The preview of step `i` computed on `below` (the preview under it) and kept. */
async function previewStep(
  photo: PhotoState,
  i: number,
  below: Node,
  scale: number,
  work: Work,
): Promise<Node> {
  const step = photo.jobs[i];
  const chain = photo.chains[i];
  const under = (at: number) => previewBelow(photo, at, work);
  const placed: Work = {
    ...stepWork(photo, i, chain, work),
    place: { jobs: photo.jobs, under },
  };
  const first = step.board ? boardStart(photo.jobs, i) : i;
  // A board's step starts again from what is below the board.
  const input = first < i ? await previewBelow(photo, first, work) : below;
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
  return { bitmap, settings: computed.settings };
}
