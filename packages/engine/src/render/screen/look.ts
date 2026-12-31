import { breather } from '../breath';
import { reading } from '../cache';
import { copyOf } from '../frames';
import type { KnownAnswers } from '../models/kept-answer';
import {
  boardStart,
  chainsOf,
  computePhotoBoard,
  computeWith,
  drawOnClear,
  failuresOf,
  floorOf,
  pixelsAt,
} from '../pipeline';
import type { StepJob } from '../protocol';
import { photoSideOf } from '../scene';
import { sourceOf } from '../sources';
import { type Node, type PhotoState, STALE, type Work } from '../state';
import { previewBelow, previewScale } from './previews';

/*
 * Worker only. The photo as it would be with other steps than it has (a
 * LUT or a profile looked at before it is put on), without a run: its own
 * steps, results and output stay as they are. Up to the first step that
 * differs, the run's pictures are used; the rest is drawn over them, at the
 * preview's size on a large photo, and kept nowhere. A run that starts
 * meanwhile stops it.
 */

/** Steps as the photo's run has them: its own say when they were tried again, a document's don't. */
export const asRun = (photo: PhotoState, steps: StepJob[]): StepJob[] =>
  steps.map((job, i) => {
    const attempt = photo.jobs[i]?.attempt;
    return attempt ? { ...job, attempt } : job;
  });

/** How many steps, from the first, are the last run's own; a board counts whole. */
function sameSteps(photo: PhotoState, steps: StepJob[]): number {
  const chains = chainsOf(asRun(photo, steps));
  let same = 0;
  while (same < steps.length && photo.chains[same] === chains[same]) same++;
  // A board is drawn from its first step, on what is under it.
  return same < steps.length && steps[same].board
    ? boardStart(steps, same)
    : same;
}

/** Tells what the run couldn't draw of steps that are its own. */
export function tellFailed(photo: PhotoState, steps: StepJob[], work: Work) {
  const ids = new Set(steps.map((job) => job.id));
  for (const { stepId, why } of failuresOf(photo)) {
    if (ids.has(stepId)) work.failed?.(stepId, why);
  }
}

/** How a picture is asked for. */
export type LookAsk = {
  /** What of models' answers it had before the photo knows for these steps. */
  known?: KnownAnswers;
  /** No model is asked for it: it fails (`NOT_KEPT`) where only one could go on. */
  keptOnly?: boolean;
  /** As large as the photo is, else at the preview's size on a large one. */
  full?: boolean;
  /** That one, but no larger than this on its long side: as a frame for the screen is (`frames.ts`). */
  side?: number;
  /** Nothing of the photo as it is shows in it (a pattern all over it): a run that starts meanwhile doesn't stop it. */
  apart?: boolean;
  /** Not it but these, drawn on a clear picture where it is: what a layer on it has by itself. */
  alone?: StepJob[];
  /** Whether anyone still waits for it. */
  wanted?: () => boolean;
};

/** The picture `steps` make of the photo, asked for by itself: new pixels, the caller's. */
export async function lookOf(
  photo: PhotoState,
  steps: StepJob[],
  {
    known,
    keptOnly,
    full = false,
    side,
    apart,
    alone,
    wanted = () => true,
  }: LookAsk = {},
): Promise<ImageBitmap> {
  await sourceOf(photo);
  const { revision } = photo;
  const live = () =>
    (apart || photo.revision === revision) && !photo.dropped && wanted();
  const scale = full ? 1 : previewScale(photo);
  const work: Work = {
    live,
    rest: breather(),
    status: () => {},
    check: () => {
      if (!live()) throw STALE;
    },
    answers: {
      photo,
      size: scale < 1 ? 'copy' : 'full',
      known: () => known,
      used: () => {},
      ...(keptOnly ? { keptOnly: {} } : {}),
    },
  };
  let { bitmap } = await pictureOf(photo, steps, work, scale);
  if (alone) {
    const under = bitmap;
    try {
      bitmap = await drawOnClear(alone, under, work, scale);
    } finally {
      under.close();
    }
    if (!live()) {
      bitmap.close();
      throw STALE;
    }
  }
  if (!side || Math.max(bitmap.width, bitmap.height) <= side) return bitmap;
  const small = await copyOf(bitmap, side);
  bitmap.close();
  return small;
}

/** The picture `steps` make of the photo for `asked`, which says whether it is still wanted: new pixels, the caller's, as large as the photo is unless `scale` says less. */
export async function pictureOf(
  photo: PhotoState,
  steps: StepJob[],
  asked: Work,
  scale = 1,
): Promise<Node> {
  await sourceOf(photo);
  const work: Work = { ...asked };
  const same = sameSteps(photo, steps);
  // Drawn by the run, which said what it couldn't draw.
  if (work.failed && same) tellFailed(photo, steps.slice(0, same), work);
  // Pictures on the way that steps over them ask for: the photo's own (how
  // far things are), and the one under its layers (what a knockout shows).
  const side = photoSideOf(steps);
  const asides = new Map<number, Node | null>(
    [side, floorOf(steps)].flatMap((index) =>
      index > same ? [[index, null]] : [],
    ),
  );
  /** The picture under job `index`: the run's, or one met on the way. */
  const under = async (index: number): Promise<Node> =>
    asides.get(index) ??
    (scale < 1
      ? previewBelow(photo, Math.min(index, same), work)
      : pixelsAt(photo, Math.min(index, same) - 1, work));
  if (photo.size) {
    work.scene = {
      jobs: steps,
      size: photo.size,
      own: async (use) => {
        const { bitmap } = await under(side);
        return reading([bitmap], () => use(bitmap));
      },
    };
  }
  const start = await under(same);
  let node = start;
  const isHeld = ({ bitmap }: Node) =>
    bitmap === start.bitmap ||
    [...asides.values()].some((each) => each?.bitmap === bitmap);
  const letGo = (each: Node) => {
    if (!isHeld(each)) each.bitmap.close();
  };
  try {
    for (let i = same; i < steps.length; ) {
      await work.rest?.();
      if (!work.live()) throw STALE;
      const job = steps[i];
      let end = i + 1;
      if (job.board) {
        while (end < steps.length && steps[end].board === job.board) end++;
      }
      const input = node;
      const { bitmap, settings } = await reading([input.bitmap], () =>
        job.board
          ? computePhotoBoard(
              input,
              steps.slice(i, end),
              steps,
              work,
              scale,
              under,
            )
          : computeWith(input, job, work, scale),
      );
      node = { bitmap, settings };
      if (bitmap !== input.bitmap) letGo(input);
      i = end;
      if (asides.has(i)) asides.set(i, node);
    }
    if (!work.live()) throw STALE;
    if (!isHeld(node)) return node;
    const { bitmap, settings } = node;
    return {
      bitmap: await reading([bitmap], () => copyOf(bitmap)),
      settings,
    };
  } catch (error) {
    letGo(node);
    throw error;
  } finally {
    const met = new Set([...asides.values()].map((each) => each?.bitmap));
    for (const bitmap of met) if (bitmap !== start.bitmap) bitmap?.close();
  }
}
