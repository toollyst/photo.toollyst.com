import { stableStringify } from '../core/hash';
import type { Size } from '../core/types';
import { reading, retire, scheduleSweep } from './cache';
import { scaledCopy } from './canvas';
import { previewScaleOf, scaledSize } from './copy-sizes';
import { noteUsed, usedAt } from './drew';
import {
  boardStart,
  computePhotoBoard,
  computeWith,
  pixelsAt,
  stepWork,
} from './pipeline';
import { photoSideOf } from './scene';
import { photoChain, sourceOf } from './sources';
import {
  jobRefs,
  NO_SETTINGS,
  type Node,
  type PhotoState,
  STALE,
  screenOf,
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

/** Whether a preview kept is still what there is to show of its step, made from `chain`: finished, or the latest on its way. */
const isNow = (
  photo: PhotoState,
  kept: { chain: string; soFar?: number } | undefined,
  chain: string,
) =>
  kept?.chain === chain &&
  (kept.soFar === undefined || kept.soFar === screenOf(photo).came);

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
    if (isNow(photo, kept, photo.chains[i]) && kept?.bitmap) {
      kept.used = tick();
      node = {
        bitmap: kept.bitmap,
        settings: kept.settings,
        soFar: kept.soFar,
      };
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
        ...(node.soFar === undefined ? {} : { soFar: node.soFar }),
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
  const { came } = screenOf(photo);
  const first = step.board ? boardStart(photo.jobs, i) : i;
  // A board's step starts again from what is below the board.
  const input = first < i ? await previewBelow(photo, first, work) : below;
  /** The step itself isn't finished, nor a layer on its board. */
  let itself = false;
  const wanted = stepWork(photo, i, chain, work, scale < 1 ? 'copy' : 'full');
  const placed: Work = {
    ...wanted,
    place: { jobs: photo.jobs, under },
    scene: {
      jobs: photo.jobs,
      size: photo.size as Size,
      own: async (use) => {
        const { bitmap } = await under(photoSideOf(photo.jobs));
        return reading([bitmap], () => use(bitmap));
      },
    },
    // A picture on its way will do; the layer is drawn again as more comes.
    desk: wanted.desk && {
      ...wanted.desk,
      unfinished: () => {
        itself = true;
      },
      ...(step.board ? {} : { original: () => originalUnder(photo, i, work) }),
    },
  };
  const previous = photo.previews.get(step.id);
  // Drawn on the very same picture before, the step the same: a model over
  // a layer that has nothing to show yet needn't look again.
  const own =
    step.board || step.clips
      ? ''
      : stableStringify([step, ...jobRefs(step).map(photoChain)]);
  const same =
    own && previous?.from === input.bitmap && previous.own === own
      ? previous.bitmap
      : null;
  const computed = same
    ? {
        bitmap: same,
        settings:
          same === input.bitmap
            ? input.settings
            : (previous?.settings ?? input.settings),
      }
    : await reading([input.bitmap], () =>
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
    if (bitmap !== input.bitmap && !same) bitmap.close();
    throw STALE;
  }
  noteUsed(
    photo,
    'copy',
    chain,
    same && previous ? usedAt(photo, 'copy', previous.chain) : wanted.used(),
  );
  const soFar = itself || input.soFar !== undefined ? came : undefined;
  const replaced = photo.previews.get(step.id)?.bitmap;
  if (replaced && replaced !== bitmap) retire([replaced]);
  photo.previews.set(step.id, {
    chain,
    bitmap,
    settings: computed.settings,
    used: tick(),
    soFar,
    from: input.bitmap,
    own: itself ? '' : own,
  });
  scheduleSweep();
  return { bitmap, settings: computed.settings, soFar };
}

/** The full-size picture under step `index`, when it is there without drawing anything for it. */
function originalUnder(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<ImageBitmap> | null {
  if (index > 0) {
    const under = photo.steps.get(photo.jobs[index - 1].id);
    if (under?.chain !== photo.chains[index - 1]) return null;
    if (!under.bitmap && !under.spill) return null;
  } else if (!photo.source && !photo.sourceSpill) return null;
  return pixelsAt(photo, index - 1, work).then(({ bitmap }) => bitmap);
}
