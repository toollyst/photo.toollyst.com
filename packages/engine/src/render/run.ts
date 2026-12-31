import { forgetSpill, forgetStepSpill, reading, retire } from './cache';
import { encodeOutput } from './export/output';
import { chainsOf, failuresOf, pixelsAt } from './pipeline';
import type {
  StepFailure,
  StepJob,
  StepReport,
  WorkerMessage,
} from './protocol';
import { previewAt, previewScale } from './screen/previews';
import {
  type Node,
  type PhotoState,
  STALE,
  tick,
  Waiting,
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
  post: (msg: WorkerMessage) => void,
  /** Whether a large photo is previewed first: for the screen, not for a file. */
  preview = true,
) {
  const live = () => photo.revision === revision && !photo.dropped;
  if (!live()) return;
  photo.used = tick();
  photo.failed = null;

  const chains = chainsOf(steps);
  photo.jobs = steps;
  photo.chains = chains;
  const ids = new Set(steps.map((step) => step.id));
  for (const [id, entry] of photo.previews) {
    if (ids.has(id)) continue;
    photo.previews.delete(id);
    retire([entry.surface, entry.board?.surface]);
  }
  // A step gone goes from the disk's scratch too.
  for (const [id, entry] of photo.steps) {
    if (ids.has(id)) continue;
    photo.steps.delete(id);
    retire([entry.surface, entry.board?.surface]);
    forgetStepSpill(photo, entry);
  }
  // Steps that didn't change report right away; the rest as they finish.
  // Ones computed before (an undo) report as they were, `pending` where a
  // large photo's preview is shown first, and again once they are made.
  // Its last file being the one made of them (the value left behind was
  // replaced before its own was) doesn't mean the pixels are still there.
  const chain = chains.at(-1) ?? 'source';
  const cached = photo.output?.chain === chain ? photo.output : null;
  const changed = steps.some(
    (step, index) => photo.steps.get(step.id)?.chain !== chains[index],
  );
  const last = steps.at(-1);
  const there = cached && last && photo.steps.get(last.id)?.chain === chain;
  const previewed = !there && changed && preview && previewScale(photo) < 1;
  const gone = new Map<string, StepReport>();
  const told = new Set<string>();
  const tell = (report: StepReport) => {
    told.add(report.stepId);
    post({ type: 'step', photoId, revision, report });
  };
  steps.forEach((step, index) => {
    const entry = photo.steps.get(step.id);
    if (entry?.chain !== chains[index]) {
      const report = photo.reports.get(chains[index]);
      if (!report) return;
      if (!previewed) {
        tell(report);
        return;
      }
      gone.set(step.id, report);
      post({
        type: 'step',
        photoId,
        revision,
        report: { ...report, pending: true },
      });
      return;
    }
    entry.report.then(
      (each) => {
        if (live()) tell(each);
      },
      // Its step is computed again, and reports then.
      () => {},
    );
  });

  // What a step says goes to the run that wants it now: a long step this
  // run started may carry on for the next one (`stepWork`).
  const telling: Pick<Work, 'status' | 'progress'> = {
    status: (text) =>
      post({
        type: 'status',
        photoId,
        revision: photo.revision,
        message: text,
      }),
    progress: (done, total) =>
      post({
        type: 'status',
        photoId,
        revision: photo.revision,
        progress: { done, total },
      }),
  };
  if (previewed) {
    try {
      await unlessReplaced(
        photo,
        live,
        previewAt(photo, steps.length - 1, {
          live,
          ...telling,
          preview: (report) =>
            post({ type: 'preview', photoId, revision, report }),
        }),
      );
    } catch (error) {
      // A preview that fails is skipped; the full-size pass still runs.
      // Replaced: it ends here. Reading a photo between results: the run
      // waits for it (`untilRead`).
      if (error === STALE) return;
      if (error instanceof Waiting) throw error;
    }
    await settle(photo, settleMs);
    if (!live()) return;
  }
  const node =
    cached && !previewed
      ? null
      : await unlessReplaced(
          photo,
          live,
          pixelsAt(photo, steps.length - 1, {
            live,
            ...telling,
            report: tell,
          }),
        );
  if (!live()) return;
  // Held from here till its file is made: the waits below (thumbnails, a
  // slider settling) are long enough for a sweep to let it go, its picture
  // then another's, and the file made of that one's pixels.
  let failed: StepFailure[] = [];
  const report = await reading([node?.surface], async () => {
    // Every step reports before the output does (the main thread's run ends
    // with it): their thumbnails were read back while the steps went on. A
    // step a run this one replaced computed for it (a long one that carried
    // on) told that run, so it tells this one now. A newer run does not wait
    // for them.
    await unlessReplaced(
      photo,
      live,
      Promise.all(
        steps.map(async (step, index) => {
          const entry = photo.steps.get(step.id);
          // A step in the middle of a layer isn't made on its own: what it
          // gave before stands, made at full size when it is asked for.
          const report =
            entry?.chain === chains[index]
              ? await entry.report
              : gone.get(step.id);
          if (!report) return;
          if (live() && !told.has(step.id)) tell(report);
        }),
      ),
    );
    failed = cached?.failed ?? (await failuresOf(photo));
    if (!live()) return null;
    post({ type: 'undrawn', photoId, revision, failed });
    // Without a preview the steps above were quick; the encoding waits instead.
    if (node && preview && previewScale(photo) >= 1) {
      await settle(photo, settleMs);
      if (!live()) return null;
    }
    // The result shown before goes, and where it went on the scratch.
    if (node) {
      if (photo.final?.surface !== node.surface) retire([photo.final?.surface]);
      forgetSpill(photo.final?.spill);
      photo.final = { chain, surface: node.surface };
    } else if (photo.final?.chain !== chain) {
      retire([photo.final?.surface]);
      forgetSpill(photo.final?.spill);
      photo.final = { chain, surface: null };
    }
    return (
      cached?.report ??
      encodeOutput(photo, node as Node, live, {
        ...telling,
        wanted: (work) => unlessReplaced(photo, live, work),
      })
    );
  });
  if (!report || !live()) return;
  // One no file could be made of is made again when it is asked for.
  photo.output = report.unmade ? null : { chain, report, failed };
  post({ type: 'output', photoId, revision, report, chain });
}
