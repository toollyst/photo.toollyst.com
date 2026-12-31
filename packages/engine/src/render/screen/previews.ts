import type { Size } from '../../core/types';
import { reading, retire, scheduleSweep } from '../cache';
import { scaledPicture } from '../gpu/copies';
import { gpuDevice } from '../gpu/device';
import { type FusedLayer, fusedPicture } from '../gpu/math/fused';
import {
  boardGoesOn,
  boardSoFarAt,
  boardStart,
  computePhotoBoard,
  computeWith,
  holdReads,
  isStale,
  shownPixels,
  shownResult,
  stepWork,
} from '../pipeline';
import { pointsOf } from '../point-steps';
import type { StepJob } from '../protocol';
import { sourceOf } from '../sources';
import {
  NO_SETTINGS,
  type Node,
  type PhotoState,
  photos,
  STALE,
  tick,
  type Work,
} from '../state';
import {
  closeSurface,
  isGone,
  onDevice,
  pictureOf,
  type Surface,
  surfaceOf,
} from '../surface';
import { previewScaleOf, scaledSize } from './copy-sizes';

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

/**
 * The source scaled down for previews (each pixel the exact mean of the
 * source's under it, `scaledPicture`), made again if it was let go. Made
 * as a large photo opens, while its source is decoded (`worker.ts`), and
 * let go after the source (`cache.ts`'s `trim`): a preview reading many
 * photos never decodes them again.
 */
export async function proxyOf(photo: PhotoState): Promise<Surface> {
  if (photo.proxy && !isGone(photo.proxy)) return photo.proxy;
  const source = await sourceOf(photo);
  // Before the check: made between it and the device, a copy asked for
  // twice at once would be made twice, the first never let go.
  const device = await gpuDevice();
  if (!photo.proxy || isGone(photo.proxy)) {
    const size = scaledSize(source, previewScale(photo));
    photo.proxy = surfaceOf(
      device,
      scaledPicture(device, pictureOf(source), size),
    );
  }
  return photo.proxy;
}

/**
 * Another photo a preview's step reads (`Work.shown`), as its own preview
 * shows it: its last result on its smaller copy (computed there when it
 * is not kept), not at full size. A preview's merge of 80 shots holds and
 * sizes 80 screen-size copies, not 80 originals, and is shown within a
 * second; the full-size pass after it reads the photos at full size. A
 * photo small enough to preview as it is is read as it is shown
 * (`shownPixels`), and so is a result that can't be worked out again
 * (`shownResult`): what the full-size pass reads too, never a preview of
 * steps it doesn't show. Null only when the photo is not open.
 */
export async function shownPreview(
  photoId: string,
  through: ReadonlySet<string> = new Set(),
): Promise<Surface | null> {
  const photo = photos.get(photoId);
  if (!photo?.size || previewScale(photo) >= 1) {
    return shownPixels(photoId, through);
  }
  try {
    const final = photo.final;
    if (!final || final.chain === 'source') return await proxyOf(photo);
    if (isStale(shownResult(photo))) return await shownPixels(photoId, through);
    const index = photo.chains.lastIndexOf(final.chain);
    if (through.has(photoId)) {
      throw new Error('These photos show each other in a circle.');
    }
    const node = await previewAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
      restoring: new Set([...through, photoId]),
    });
    return node.surface;
  } catch (error) {
    if (photo.dropped || photos.get(photoId) !== photo) return null;
    // Its steps changed while it was worked out: as it shows now.
    if (error === STALE) return shownPreview(photoId, through);
    throw error;
  }
}

/** The preview under step `index`: the proxy, or the step before's preview. */
function previewBelow(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  return index > 0
    ? previewAt(photo, index - 1, work)
    : proxyOf(photo).then((surface) => ({ surface, settings: NO_SETTINGS }));
}

/**
 * Steps `start` on, up to `index`, that are all point passes, when they
 * are two steps or more with two passes or more to run as one: the last
 * such step and the passes.
 */
function pointRunAt(
  jobs: StepJob[],
  start: number,
  index: number,
  size: Size,
): { last: number; layers: FusedLayer[] } | null {
  const layers: FusedLayer[] = [];
  let last = start - 1;
  for (let i = start; i <= index; i++) {
    const points = pointsOf(jobs[i], size);
    if (!points) break;
    layers.push(...points);
    last = i;
  }
  return last > start && layers.length > 1 ? { last, layers } : null;
}

/**
 * The preview after step `index` of the photo's last run, computed on the
 * smaller copy from the closest preview kept. Steps in a row that only
 * change each pixel's color (adjustments) run as one pass (`fused.ts`):
 * the last of them keeps the picture, the ones before it none (computed
 * again from below when asked for).
 */
export async function previewAt(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  /** What the preview is of: its steps then. */
  const target = photo.chains[index];
  const proxy = await proxyOf(photo);
  const scale = proxy.width / (photo.size as Size).width;
  let node: Node = { surface: proxy, settings: NO_SETTINGS };
  let start = 0;
  for (let i = index; i >= 0; i--) {
    const kept = photo.previews.get(photo.jobs[i].id);
    if (
      kept?.chain === photo.chains[i] &&
      kept.surface &&
      !isGone(kept.surface)
    ) {
      kept.used = tick();
      node = { surface: kept.surface, settings: kept.settings };
      start = i + 1;
      break;
    }
  }
  for (let i = start; i <= index; i++) {
    const run = pointRunAt(photo.jobs, i, index, node.surface);
    if (run) {
      node = await fusedRun(photo, i, run, node, work, scale);
      i = run.last;
      continue;
    }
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
      // Started by a run that was replaced: this work, still wanted and
      // of the same steps, takes it from there, unless the photos they
      // read changed since.
      const same = photo.chains[index] === target;
      if (error === STALE && work.live() && !photo.dropped && same) {
        holdReads(photo, index);
        return previewAt(photo, index, work);
      }
      throw error;
    }
    if (!work.live()) throw STALE;
    if (photo.steps.get(step.id)?.chain !== chain) {
      work.preview?.({
        stepId: step.id,
        chain,
        width: Math.max(1, Math.round(node.surface.width / scale)),
        height: Math.max(1, Math.round(node.surface.height / scale)),
      });
    }
  }
  return node;
}

/** Steps `first` to `run.last` on the preview as one pass, kept as `previewAt` keeps a step. */
async function fusedRun(
  photo: PhotoState,
  first: number,
  run: { last: number; layers: FusedLayer[] },
  input: Node,
  work: Work,
  scale: number,
): Promise<Node> {
  const chains = photo.chains.slice(first, run.last + 1);
  const surface = await reading([input.surface], async () => {
    const device = await gpuDevice();
    onDevice(input.surface, device);
    return surfaceOf(
      device,
      fusedPicture(device, pictureOf(input.surface), run.layers),
    );
  });
  if (
    photo.dropped ||
    chains.some((chain, k) => photo.chains[first + k] !== chain)
  ) {
    closeSurface(surface);
    throw STALE;
  }
  for (let i = first; i <= run.last; i++) {
    const previous = photo.previews.get(photo.jobs[i].id);
    if (previous?.surface) retire([previous.surface]);
    retire([previous?.board?.surface]);
    photo.previews.set(photo.jobs[i].id, {
      chain: photo.chains[i],
      surface: i === run.last ? surface : null,
      settings: input.settings,
      used: tick(),
    });
  }
  scheduleSweep();
  if (!work.live()) throw STALE;
  for (let i = first; i <= run.last; i++) {
    const { id } = photo.jobs[i];
    const chain = photo.chains[i];
    if (photo.steps.get(id)?.chain !== chain) {
      work.preview?.({
        stepId: id,
        chain,
        width: Math.max(1, Math.round(surface.width / scale)),
        height: Math.max(1, Math.round(surface.height / scale)),
      });
    }
  }
  return { surface, settings: input.settings };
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
  // The photos it reads as their previews show them, never this one
  // (`shownPreview`).
  const id = [...photos].find(([, each]) => each === photo)?.[0];
  const placed: Work = {
    ...stepWork(photo, i, chain, work),
    place: { jobs: photo.jobs, under },
    shown: shownPreview,
    restoring: id ? new Set([...(work.restoring ?? []), id]) : work.restoring,
  };
  const first = step.board ? boardStart(photo.jobs, i) : i;
  // A board's step starts again from what is below the board, going on
  // from the board's own picture after the step before, when kept.
  const input = first < i ? await previewBelow(photo, first, work) : below;
  const from = step.board
    ? boardSoFarAt(photo.jobs, photo.chains, photo.previews, first, i)
    : undefined;
  const computed = await reading([input.surface, from?.board.surface], () =>
    step.board
      ? computePhotoBoard(
          input,
          photo.jobs.slice(first, i + 1),
          photo.jobs,
          placed,
          scale,
          under,
          { from, keep: boardGoesOn(photo.jobs, i) },
        )
      : computeWith(input, step, placed, scale),
  );
  const surface = computed.surface;
  if (photo.chains[i] !== chain || photo.dropped) {
    if (surface !== input.surface) closeSurface(surface);
    retire([computed.board?.surface]);
    throw STALE;
  }
  const previous = photo.previews.get(step.id);
  if (previous?.surface) retire([previous.surface]);
  retire([previous?.board?.surface]);
  photo.previews.set(step.id, {
    chain,
    surface,
    settings: computed.settings,
    used: tick(),
    ...(computed.board ? { board: computed.board } : {}),
  });
  scheduleSweep();
  return { surface, settings: computed.settings };
}
