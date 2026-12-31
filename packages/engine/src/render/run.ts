import { forgetSpill, reading, retire } from './cache';
import { encodeOutput } from './export/output';
import type { KnownAnswers } from './models/kept-answer';
import { handMovedToModels } from './models/onnx';
import { failuresOf, linksOf, pixelsAt } from './pipeline';
import type { StepJob, WorkerMessage } from './protocol';
import { drewNow } from './screen/drew';
import { untilTaken } from './screen/first-picture';
import { handMoved } from './screen/hand';
import { noteGrounds, showPart, showRest } from './screen/part';
import { previewAt, previewScale } from './screen/previews';
import { cameMore } from './screen/screen';
import { throughNow } from './screen/through';
import { sourceOf } from './sources';
import {
  type Node,
  type PhotoState,
  STALE,
  screenOf,
  tick,
  type Work,
} from './state';

/*
 * Worker only. A run: the photo's steps as the main thread last sent them,
 * computed (previewed first when the photo is large), reported step by step,
 * and encoded into the file a download gets.
 */

/** Waits `ms` before a full-size pass; a newer run ends the wait early. */
function settle(photo: PhotoState, ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (photo.wake === done) photo.wake = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    photo.wake = done;
  });
}

/**
 * `work` until a newer run replaces this one (or the photo closes): then
 * STALE right away, so the next run starts without waiting for it. What
 * it computes goes on as long as the newer run still wants it (a long
 * step under a slider moved above it) and that run picks it up; else it
 * stops at its next piece (`stepWork`).
 */
export function unlessReplaced<T>(
  photo: PhotoState,
  live: () => boolean,
  work: Promise<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const replaced = () => reject(STALE);
    if (!live()) replaced();
    else photo.replaced.add(replaced);
    work.then(resolve, reject).finally(() => photo.replaced.delete(replaced));
  });
}

export async function run(
  photoId: string,
  photo: PhotoState,
  revision: number,
  steps: StepJob[],
  settleMs: number,
  post: (msg: WorkerMessage, transfer?: Transferable[]) => void,
  {
    preview = true,
    pieces = false,
    known,
  }: {
    /** Whether a large photo is previewed first: for the screen, not for a file. */
    preview?: boolean;
    /** Only the files it is cut in are wanted, not the whole. */
    pieces?: boolean;
    /** The answers models gave for its steps before. */
    known?: KnownAnswers;
  } = {},
) {
  const live = () => photo.revision === revision && !photo.dropped;
  if (!live()) return;
  photo.used = tick();
  const moved = (drawn?: boolean) => {
    if (settleMs <= 0) return;
    handMoved(drawn);
    handMovedToModels(drawn);
  };
  moved();
  /** Its picture is drawn: the rest once the edits settle. */
  const settled = () => {
    if (live()) moved(true);
    return settle(photo, settleMs);
  };

  const { chains, grounds } = linksOf(steps);
  noteGrounds(photo);
  photo.jobs = steps;
  photo.chains = chains;
  photo.grounds = grounds;
  photo.known = known;
  photo.tell = (report) => post({ type: 'step', photoId, revision, report });
  const screen = screenOf(photo);
  screen.tell = (made) => {
    const view = screen.seen?.through;
    const report = view
      ? { ...made, picture: throughNow(made.picture, view) }
      : made;
    post({ type: 'part', photoId, revision, report }, [report.picture]);
  };
  screen.redraw = (box, all) => cameMore(photo, box, all);
  screen.drew = (answers) =>
    post({ type: 'drew', photoId, revision: photo.revision, answers });
  // Said even when there are none: the last run's may be of other steps.
  if (photo.drew) screen.drew(drewNow(photo));
  const ids = new Set(steps.map((step) => step.id));
  for (const [id, entry] of photo.previews) {
    if (ids.has(id)) continue;
    photo.previews.delete(id);
    retire([entry.bitmap]);
  }
  const { overalls } = screen;
  for (const [id, { bitmap }] of overalls) {
    if (ids.has(id)) continue;
    overalls.delete(id);
    retire([bitmap]);
  }
  // A step gone goes from the disk's scratch too.
  for (const [id, entry] of photo.steps) {
    if (ids.has(id)) continue;
    photo.steps.delete(id);
    retire([entry.bitmap]);
    forgetSpill(entry.spill);
  }
  const chain = chains.at(-1) ?? 'source';
  const cached = photo.output?.chain === chain ? photo.output : null;
  const changed = steps.some(
    (step, index) => photo.steps.get(step.id)?.chain !== chains[index],
  );
  if (!cached && changed && preview && !photo.size) {
    // Run as it opens (a proposal): whether it has a smaller copy is known
    // once it is read. One that can't be fails below, as ever.
    await sourceOf(photo).catch(() => {});
    if (!live()) return;
  }
  const copyFirst = !cached && changed && preview && previewScale(photo) < 1;
  // Steps that didn't change report right away; the rest as they are kept.
  // Ones computed before (an undo) report as they were, or, where a smaller
  // copy comes first, once their pixels are here again: it shows till then.
  steps.forEach((step, index) => {
    const entry = photo.steps.get(step.id);
    const report =
      entry?.chain === chains[index]
        ? entry.report
        : copyFirst
          ? null
          : photo.reports.get(chains[index]);
    if (report) photo.tell?.(report);
  });

  // What a step says goes to the run that wants it now: a long step this
  // run started may carry on for the next one (`stepWork`).
  const telling: Pick<Work, 'status' | 'progress' | 'preview'> = {
    status: (text) =>
      post({
        type: 'status',
        photoId,
        revision: photo.revision,
        message: text,
      }),
    progress: (done, total, left, message, step) =>
      post({
        type: 'status',
        photoId,
        revision: photo.revision,
        message,
        progress: {
          done,
          total,
          ...(left === undefined ? {} : { left }),
          ...(step ? { step } : {}),
        },
      }),
    preview: (report) => post({ type: 'preview', photoId, revision, report }),
  };
  screen.previewing = preview ? telling : null;
  if (copyFirst) {
    // At 100 % and over, what is on the screen first, in the photo's own
    // pixels, or its middle; what is round that, and the smaller copy, once
    // the edits settle.
    let seen = false;
    try {
      seen = await unlessReplaced(photo, live, showPart(photo, live));
    } catch {
      return;
    }
    if (seen) {
      await settled();
      if (!live()) return;
      try {
        await unlessReplaced(photo, live, showRest(photo, live));
      } catch {
        return;
      }
    }
    try {
      await unlessReplaced(
        photo,
        live,
        previewAt(photo, steps.length - 1, { live, ...telling }),
      );
    } catch (error) {
      // A preview that fails is skipped; the full-size pass still runs.
      if (error === STALE) return;
    }
    if (!seen) {
      await (settleMs > 0 ? settled() : untilTaken(photo));
    }
    if (!live()) return;
    // The view moved meanwhile, or this picture is the first the stage has
    // of its step: all of that first. A step at full size may keep the
    // worker for seconds at a stretch.
    try {
      await unlessReplaced(photo, live, screen.again ?? Promise.resolve());
    } catch {
      return;
    }
  }
  const node = cached
    ? null
    : await unlessReplaced(
        photo,
        live,
        pixelsAt(photo, steps.length - 1, { live, ...telling }),
      );
  if (!live()) return;
  const failed = cached?.failed ?? failuresOf(photo);
  post({ type: 'undrawn', photoId, revision, failed });
  // Without a preview the steps above were quick; the encoding waits instead.
  if (node && preview && previewScale(photo) >= 1) {
    await settled();
    if (!live()) return;
  }
  if (node) {
    if (photo.final?.bitmap !== node.bitmap) retire([photo.final?.bitmap]);
    photo.final = { chain, bitmap: node.bitmap };
  } else if (photo.final?.chain !== chain) {
    retire([photo.final?.bitmap]);
    photo.final = { chain, bitmap: null };
  }
  const report =
    cached?.report ??
    (await reading([node?.bitmap], () =>
      encodeOutput(photo, node as Node, live, pieces),
    ));
  if (!live()) return;
  photo.output = { chain, report, failed };
  post({ type: 'output', photoId, revision, report, chain });
}
