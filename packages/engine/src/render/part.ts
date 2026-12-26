import { hashString, stableStringify } from '../core/hash';
import type { Rect, Size } from '../core/types';
import type { RenderContext } from '../layers/define';
import type { PixelBox } from '../retouch/pixels';
import type { Answering } from './answering';
import { breather } from './breath';
import { pin, reading, retire, scheduleSweep, unpin } from './cache';
import { createCanvas, scaledCopy } from './canvas';
import { scaledSize } from './copy-sizes';
import { deskOf, pixelsOf } from './desk';
import { asRun, type LookAsk } from './look';
import { boxesUnder, boxOn, partReaches, showsInPixels } from './part-rules';
import { chainsOf, computeStep, pixelsAt } from './pipeline';
import { previewScale } from './previews';
import type { PartPicture, StepJob } from './protocol';
import { sourceOf } from './sources';
import {
  NO_SETTINGS,
  type PhotoState,
  SILENT,
  STALE,
  screenOf,
  type Telling,
  tick,
  type Work,
} from './state';

/*
 * Worker only. What is on the screen at 100 % and over, in the photo's own
 * pixels, while its full-size pictures are still to come: cut out of the
 * picture under the first step that changed, with as much round it as the
 * steps read, and drawn through them (`part-rules.ts` says which can be).
 * Sharpening and noise show only there; the smaller copy a large photo is
 * previewed on would say nothing of them. Kept nowhere: the full-size run
 * follows, and is the same picture. The same of a picture that is only
 * looked at (`look.ts`): the photo with other steps than it has.
 */

/** Steps in their order, each with what it was made from. */
type Chained = { jobs: StepJob[]; chains: string[] };

/** The pixels of `box`, in a picture whose top left corner is at `at`. */
function cutOut(
  picture: ImageBitmap,
  box: PixelBox,
  at: { x: number; y: number },
): ImageBitmap {
  const [canvas, context] = createCanvas(box.width, box.height);
  context.drawImage(picture, at.x - box.x, at.y - box.y);
  return canvas.transferToImageBitmap();
}

/** `box` of `under`, the picture made from `chain`: the last one cut while it is the same (kept, not the caller's). */
function cutUnder(
  photo: PhotoState,
  chain: string,
  under: ImageBitmap,
  box: PixelBox,
): ImageBitmap {
  const screen = screenOf(photo);
  const { x, y, width, height } = box;
  const key = `${chain} ${x} ${y} ${width} ${height}`;
  if (screen.cut?.key === key) return screen.cut.bitmap;
  if (screen.cut) retire([screen.cut.bitmap]);
  screen.cut = { key, bitmap: cutOut(under, box, { x: 0, y: 0 }) };
  scheduleSweep();
  return screen.cut.bitmap;
}

/** The step whose full-size picture is ready closest under step `index` of the photo's, or of others that are the photo's up to there, as its index; −1 the photo itself, null none. */
function readyUnder(
  photo: PhotoState,
  index: number,
  { jobs, chains }: Chained = photo,
): number | null {
  for (let i = index; i >= 0; i--) {
    if (chains[i] !== photo.chains[i]) continue;
    const entry = photo.steps.get(jobs[i].id);
    if (entry?.chain !== chains[i]) continue;
    if (entry.bitmap || entry.spill) return i;
  }
  return photo.source || photo.sourceSpill ? -1 : null;
}

/** Whether a job judges by the whole picture: it needs `overall`. */
const judgesByWhole = (job: StepJob) =>
  job.enabled &&
  job.layers.some(
    ({ kind, props }) =>
      kind === 'tone' && (!!props.shadows || !!props.highlights),
  );

/**
 * A smaller copy of the picture under job `index`, `ready` being the last
 * whose own picture is there: that one's copy, drawn through the jobs
 * between but those that show only in pixels, which a small map doesn't
 * tell apart. Kept while they stay, so a drag of one of those makes it
 * once.
 */
async function overallUnder(
  photo: PhotoState,
  { jobs, chains }: Chained,
  index: number,
  ready: number,
  under: ImageBitmap,
  work: Work,
): Promise<ImageBitmap> {
  const between = jobs
    .slice(ready + 1, index)
    .filter((job) => job.enabled && !showsInPixels(job));
  const key = hashString(
    `${chains[ready] ?? 'source'}${stableStringify(between.map(({ layers }) => layers))}`,
  );
  const { id } = jobs[index];
  const { overalls } = screenOf(photo);
  const kept = overalls.get(id);
  if (kept?.key === key) return kept.bitmap;
  const scale = previewScale(photo);
  const { width, height } = scaledSize(under, scale);
  let picture = scaledCopy(under, width, height);
  for (const job of between) {
    const before = picture;
    const { bitmap } = await alone(before, job, scale);
    if (bitmap !== before) before.close();
    picture = bitmap;
    if (!work.live()) {
      picture.close();
      throw STALE;
    }
  }
  const last = overalls.get(id);
  overalls.set(id, { key, bitmap: picture });
  if (last) retire([last.bitmap]);
  scheduleSweep();
  return picture;
}

/** One step on a picture of its own, reading no other photo, layer or mask: what the rules let through. */
const alone = (
  input: ImageBitmap,
  job: StepJob,
  scale: number,
  part?: RenderContext['part'],
  told: Partial<Telling> = {},
) =>
  computeStep(
    input,
    job,
    NO_SETTINGS,
    { ...SILENT, ...told },
    new Map(),
    scale,
    { asset: async () => null, clip: async () => null },
    null,
    part,
  );

/** The part of the picture after step `index` that is `seen`, new pixels; null when it can't be drawn on its own, or what is under it isn't there. `of`: other steps than the photo's, `answers`: what of models' they go by. */
async function partAt(
  photo: PhotoState,
  index: number,
  seen: Rect,
  work: Work,
  of: Chained = photo,
  answers: Pick<Answering, 'known' | 'keptOnly'> = {
    known: () => photo.known,
  },
): Promise<{
  box: PixelBox;
  whole: Size;
  picture: ImageBitmap;
  /** A long layer in it goes on: it is drawn again as more comes. */
  unfinished: boolean;
} | null> {
  const ready = readyUnder(photo, index, of);
  if (ready === null) return null;
  const jobs = of.jobs.slice(ready + 1, index + 1);
  const { bitmap: under } = await pixelsAt(photo, ready, work);
  const rules = partReaches(jobs, 0, {
    width: under.width,
    height: under.height,
  });
  if ('blocked' in rules) return null;
  const { steps, whole } = rules;
  return reading([under], async () => {
    const boxes = boxesUnder(pixelsOf(seen, whole), steps);
    const start = cutUnder(
      photo,
      of.chains[ready] ?? 'source',
      under,
      boxes[0],
    );
    pin([start]);
    let unfinished = false;
    let picture = start;
    const letGo = (each: ImageBitmap) => {
      if (each !== start) each.close();
    };
    try {
      for (const [k, job] of jobs.entries()) {
        await work.rest?.();
        if (!work.live()) throw STALE;
        const box = boxes[k];
        const { on, crop } = steps[k];
        // A crop moves the part, its pixels as they are.
        if (job.enabled && !crop) {
          const overall = judgesByWhole(job)
            ? await overallUnder(photo, of, ready + 1 + k, ready, under, work)
            : null;
          const before = picture;
          const at = ready + 1 + k;
          const { bitmap, error } = await alone(
            before,
            job,
            1,
            { x: box.x, y: box.y, whole: on, overall, from: k ? null : under },
            {
              check: () => {
                if (!work.live()) throw STALE;
              },
              // Told of by the full-size run, not here.
              answers: {
                photo,
                size: 'full',
                used: () => {},
                ...answers,
              },
              desk: {
                ...deskOf(photo, at, of.chains[at]),
                unfinished: () => {
                  unfinished = true;
                },
              },
            },
          );
          // It can't be drawn: the run says so, and draws without it.
          if (error) throw new Error(error);
          if (bitmap !== before) letGo(before);
          picture = bitmap;
        }
        const next = boxOn(boxes[k + 1], steps[k]);
        if (next.width !== box.width || next.height !== box.height) {
          const before = picture;
          picture = cutOut(before, next, box);
          letGo(before);
        }
      }
      const box = boxes[jobs.length];
      // The caller's own: not the one kept, which is as large by now.
      if (picture === start) picture = cutOut(start, boxes[0], boxes[0]);
      return { box, whole, picture, unfinished };
    } catch (error) {
      letGo(picture);
      throw error;
    } finally {
      unpin([start]);
    }
  });
}

/** Parts told that weren't finished, each its own number. */
let parts = 0;

/**
 * Whether the screen waits for the photo's own pixels: it shows them (100 %
 * and over) on a photo large enough to be previewed smaller, and the first
 * step whose full-size picture isn't there shows only in them.
 */
export function wantsPart(photo: PhotoState): number | null {
  const { seen } = screenOf(photo);
  if (!seen || previewScale(photo) >= 1) return null;
  const index = photo.jobs.findIndex(({ id }) => id === seen.key);
  if (index < 0) return null;
  const ready = readyUnder(photo, index);
  if (ready === null || ready === index) return null;
  return showsInPixels(photo.jobs[ready + 1]) ? index : null;
}

/**
 * Draws what is on the screen in the photo's own pixels, when that is how
 * it is to be shown now, and hands it to the run's window; whether it did.
 */
export async function showPart(
  photo: PhotoState,
  live: () => boolean,
): Promise<boolean> {
  const { seen, tell } = screenOf(photo);
  const index = wantsPart(photo);
  if (index === null || !seen || !tell) return false;
  photo.used = tick();
  const chain = photo.chains[index];
  const wanted = () => live() && photo.chains[index] === chain;
  try {
    const drawn = await partAt(photo, index, seen.rect, {
      live: wanted,
      status: () => {},
    });
    if (!drawn) return false;
    if (!wanted()) {
      drawn.picture.close();
      return false;
    }
    const { box, whole, picture, unfinished } = drawn;
    tell({
      key: seen.key,
      chain,
      ...(unfinished ? { soFar: ++parts } : {}),
      ...box,
      whole,
      picture,
    });
    return true;
  } catch (error) {
    if (error === STALE) throw error;
    // Not drawn: the smaller copy shows instead, as it would without it.
    return false;
  }
}

/**
 * What is `seen` of the picture `steps` make of the photo, in its own
 * pixels, new ones: null where its preview is in them already, or it can't
 * be drawn on its own. No model is asked with `keptOnly` (`NOT_KEPT`).
 */
export async function lookPart(
  photo: PhotoState,
  steps: StepJob[],
  seen: Rect,
  { known, keptOnly, wanted = () => true }: LookAsk = {},
): Promise<PartPicture | null> {
  await sourceOf(photo);
  if (previewScale(photo) >= 1 || !steps.length) return null;
  const { revision } = photo;
  const live = () => photo.revision === revision && !photo.dropped && wanted();
  const jobs = asRun(photo, steps);
  const drawn = await partAt(
    photo,
    jobs.length - 1,
    seen,
    { live, rest: breather(), status: () => {} },
    { jobs, chains: chainsOf(jobs) },
    { known: () => known, ...(keptOnly ? { keptOnly: {} } : {}) },
  );
  if (!drawn) return null;
  const { box, whole, picture } = drawn;
  if (live()) return { ...box, whole, picture };
  picture.close();
  throw STALE;
}
