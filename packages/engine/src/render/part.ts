import { hashString, stableStringify } from '../core/hash';
import type { PartOf, Rect, Size } from '../core/types';
import type { PixelBox } from '../retouch/pixels';
import { pin, reading, retire, scheduleSweep, unpin } from './cache';
import { createCanvas, scaledCopy } from './canvas';
import { scaledSize } from './copy-sizes';
import { partReaches, showsInPixels } from './part-rules';
import { computeStep, pixelsAt } from './pipeline';
import { previewScale } from './previews';
import type { PartReport, StepJob } from './protocol';
import {
  NO_SETTINGS,
  type PhotoState,
  SILENT,
  STALE,
  screenOf,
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
 * follows, and is the same picture.
 */

/** A part of the picture `whole` on the screen (0–1 of it), out to whole pixels. */
function pixelsOf(seen: Rect, whole: Size): PixelBox {
  const x = Math.min(
    whole.width - 1,
    Math.max(0, Math.floor(seen.x * whole.width)),
  );
  const y = Math.min(
    whole.height - 1,
    Math.max(0, Math.floor(seen.y * whole.height)),
  );
  const right = Math.ceil((seen.x + seen.width) * whole.width);
  const bottom = Math.ceil((seen.y + seen.height) * whole.height);
  return {
    x,
    y,
    width: Math.max(1, Math.min(whole.width, right) - x),
    height: Math.max(1, Math.min(whole.height, bottom) - y),
  };
}

/** `box` with `by` pixels more on each side, as far as the picture goes. */
function grown(box: PixelBox, by: number, whole: Size): PixelBox {
  const x = Math.max(0, box.x - by);
  const y = Math.max(0, box.y - by);
  return {
    x,
    y,
    width: Math.min(whole.width, box.x + box.width + by) - x,
    height: Math.min(whole.height, box.y + box.height + by) - y,
  };
}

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

/** `box` of `under`, the picture after job `ready`: the last one cut while it is the same (kept, not the caller's). */
function cutUnder(
  photo: PhotoState,
  ready: number,
  under: ImageBitmap,
  box: PixelBox,
): ImageBitmap {
  const screen = screenOf(photo);
  const { x, y, width, height } = box;
  const key = `${photo.chains[ready] ?? 'source'} ${x} ${y} ${width} ${height}`;
  if (screen.cut?.key === key) return screen.cut.bitmap;
  if (screen.cut) retire([screen.cut.bitmap]);
  screen.cut = { key, bitmap: cutOut(under, box, { x: 0, y: 0 }) };
  scheduleSweep();
  return screen.cut.bitmap;
}

/** The step whose full-size picture is ready closest under step `index`, as its index; −1 the photo itself, null none. */
function readyUnder(photo: PhotoState, index: number): number | null {
  for (let i = index; i >= 0; i--) {
    const entry = photo.steps.get(photo.jobs[i].id);
    if (entry?.chain !== photo.chains[i]) continue;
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
  index: number,
  ready: number,
  under: ImageBitmap,
  work: Work,
): Promise<ImageBitmap> {
  const between = photo.jobs
    .slice(ready + 1, index)
    .filter((job) => job.enabled && !showsInPixels(job));
  const key = hashString(
    `${photo.chains[ready] ?? 'source'}${stableStringify(between.map(({ layers }) => layers))}`,
  );
  const { id } = photo.jobs[index];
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
  part?: PartOf & { overall: ImageBitmap | null },
) =>
  computeStep(
    input,
    job,
    NO_SETTINGS,
    SILENT,
    new Map(),
    scale,
    { asset: async () => null, clip: async () => null },
    null,
    part,
  );

/** The part of the picture after step `index` that is `seen`, new pixels; null when it can't be drawn on its own, or what is under it isn't there. */
export async function partAt(
  photo: PhotoState,
  index: number,
  seen: Rect,
  work: Work,
): Promise<{ box: PixelBox; whole: Size; picture: ImageBitmap } | null> {
  const ready = readyUnder(photo, index);
  if (ready === null) return null;
  const jobs = photo.jobs.slice(ready + 1, index + 1);
  const { bitmap: under } = await pixelsAt(photo, ready, work);
  const whole = { width: under.width, height: under.height };
  const rules = partReaches(jobs, 0, whole);
  if ('blocked' in rules) return null;
  return reading([under], async () => {
    // What each step is drawn on: the part, and all that the steps from it
    // on read round it.
    const boxes = [pixelsOf(seen, whole)];
    for (let k = jobs.length - 1; k >= 0; k--) {
      boxes.unshift(grown(boxes[0], rules.reaches[k], whole));
    }
    const start = cutUnder(photo, ready, under, boxes[0]);
    pin([start]);
    let picture = start;
    const letGo = (each: ImageBitmap) => {
      if (each !== start) each.close();
    };
    try {
      for (const [k, job] of jobs.entries()) {
        if (!work.live()) throw STALE;
        const box = boxes[k];
        if (job.enabled) {
          const overall = judgesByWhole(job)
            ? await overallUnder(photo, ready + 1 + k, ready, under, work)
            : null;
          const before = picture;
          const { bitmap } = await alone(before, job, 1, {
            x: box.x,
            y: box.y,
            whole,
            overall,
          });
          if (bitmap !== before) letGo(before);
          picture = bitmap;
        }
        const next = boxes[k + 1];
        if (next.width !== box.width || next.height !== box.height) {
          const before = picture;
          picture = cutOut(before, next, box);
          letGo(before);
        }
      }
      const box = boxes[jobs.length];
      // The caller's own: not the one kept.
      if (picture === start) picture = cutOut(start, box, boxes[0]);
      return { box, whole, picture };
    } catch (error) {
      letGo(picture);
      throw error;
    } finally {
      unpin([start]);
    }
  });
}

/**
 * Whether the screen waits for the photo's own pixels: it shows them (100 %
 * and over) on a photo large enough to be previewed smaller, and the first
 * step whose full-size picture isn't there shows only in them.
 */
function wantsPart(photo: PhotoState): number | null {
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
    const { box, whole, picture } = drawn;
    const report: PartReport = { key: seen.key, chain, ...box, whole, picture };
    tell(report);
    return true;
  } catch (error) {
    if (error === STALE) throw error;
    // Not drawn: the smaller copy shows instead, as it would without it.
    return false;
  }
}

/** The view moved over the photo: what it shows now is drawn, one at a time, the last place at the end. */
export function seenMoved(photo: PhotoState) {
  const screen = screenOf(photo);
  if (screen.drawing) {
    screen.again = true;
    return;
  }
  screen.drawing = true;
  screen.again = false;
  const { revision } = photo;
  const live = () => photo.revision === revision && !photo.dropped;
  const done = () => {
    screen.drawing = false;
    if (screen.again && !photo.dropped) seenMoved(photo);
  };
  showPart(photo, live).then(done, done);
}
