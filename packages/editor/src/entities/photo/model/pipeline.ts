import { jobsOf, type Step, stepRefs } from '@photo/doc';
import {
  CHANGED_MEANWHILE,
  changedMeanwhile,
  type OutputReport,
  ReadFailed,
  renderEngine,
  type StepFailure,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { createImageAsset } from '../../../shared/lib/image';
import { drawable } from '../lib/loops';
import { stepSummary } from '../lib/step-summary';
import {
  forgetOutputMadeFrom,
  noteOutputMadeFrom,
  photosRead,
} from './made-from';

import { usePhotoStore } from './store';
import type { Photo, StepResult, TileAsset } from './types';

/*
 * Sends a photo's steps to the render worker and keeps the store in step with
 * what comes back. The worker skips steps whose inputs haven't changed, so a
 * run is cheap to request; newer runs replace older ones.
 */

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const runs = new Map<string, number>();
/** How long the queued run waits after its previews before computing at full size. */
const settles = new Map<string, number>();
/**
 * What a run was asked for, each cause by the photos it came through (an
 * edit through none), so combining photos never loop. Causes are kept
 * apart: a photo one came through still runs again for the others.
 */
type Causes = Set<string>[];
/** The causes of a photo's queued run. */
const causes = new Map<string, Causes>();
/** The causes of a photo's run in progress, with those of the runs it replaced: none ended to answer them. */
const answering = new Map<string, Causes>();

/** The causes with one more, but those another covers (it came through fewer). */
function withCause(list: Causes, via: Set<string>): Causes {
  if (list.some((held) => held.isSubsetOf(via))) return list;
  return [...list.filter((held) => !via.isSubsetOf(held)), via];
}
/**
 * The steps a photo's last run failed for: done for those, as a run with
 * an output is, so photos that combine it don't set it running again
 * until its steps change.
 */
const failedFor = new Map<string, Step[]>();
/**
 * The steps a photo's run was asked again for, a photo it reads having
 * changed while it ran (`changedMeanwhile`): asked again once, the second
 * time it fails as it says.
 */
const againFor = new Map<string, Step[]>();
/** How long a run a photo it reads changed under waits before it is asked again: that photo's new run is asked for meanwhile. */
const AGAIN_MS = 100;

/**
 * How many times a step that failed was tried again, by its id: part of its
 * job, so the worker calculates it anew rather than answering with the
 * failure it keeps, and what is drawn of it is known to be another picture.
 */
const attempts = new Map<string, number>();

/** The step's next run calculates it again, though nothing of it changed. */
export function tryAgain(stepId: string) {
  attempts.set(stepId, (attempts.get(stepId) ?? 0) + 1);
}

/** The photo's jobs, those tried again saying so. */
const jobsFor = (photo: Photo) =>
  jobsOf(photo).map((job) => {
    const attempt = attempts.get(job.id);
    return attempt ? { ...job, attempt } : job;
  });

const UNAVAILABLE = msg('This tool is not available.');

/** What a run couldn't draw, by step: what it said, and the steps whose tool this app doesn't have. */
function undrawnIn(
  steps: Step[],
  failed: readonly StepFailure[],
): Record<string, string> | undefined {
  const undrawn = Object.fromEntries([
    ...steps.flatMap((step) =>
      getTool(step.toolId) ? [] : [[step.id, UNAVAILABLE] as const],
    ),
    ...failed.map(({ stepId, why }) => [stepId, why] as const),
  ]);
  return Object.keys(undrawn).length ? undrawn : undefined;
}

/**
 * Step results come in one by one, every step of a run: they go into the
 * store together, at most this often, so a document of thousands of layers
 * changes the store a few times a run, not once a layer.
 */
const RESULTS_EVERY_MS = 50;

type Pending = {
  steps: Record<string, StepResult>;
  /** Steps whose full-size result is in: their previews go. */
  previews: Set<string>;
  timer: ReturnType<typeof setTimeout>;
};
const pending = new Map<string, Pending>();

/** Puts the photo's waiting results in the store. */
function flushResults(photoId: string) {
  const waiting = pending.get(photoId);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  pending.delete(photoId);
  usePhotoStore
    .getState()
    .setStepResults(photoId, waiting.steps, [...waiting.previews]);
}

/** Forgets the photo's waiting results (a newer run replaces them). */
function dropResults(photoId: string) {
  const waiting = pending.get(photoId);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  pending.delete(photoId);
  const shown = usePhotoStore.getState().results[photoId]?.steps;
  for (const [id, result] of Object.entries(waiting.steps)) {
    if (shown?.[id]?.thumbUrl !== result.thumbUrl) {
      URL.revokeObjectURL(result.thumbUrl);
    }
  }
}

function waitingFor(photoId: string): Pending {
  let waiting = pending.get(photoId);
  if (!waiting) {
    waiting = {
      steps: {},
      previews: new Set(),
      timer: setTimeout(() => flushResults(photoId), RESULTS_EVERY_MS),
    };
    pending.set(photoId, waiting);
  }
  return waiting;
}

/** A photo's steps by id, made once per steps list: the worker reports every step of a run. */
const stepsById = new WeakMap<Step[], Map<string, Step>>();
const stepById = (steps: Step[] | undefined, id: string) => {
  if (!steps) return undefined;
  let byId = stepsById.get(steps);
  if (!byId) {
    byId = new Map(steps.map((step) => [step.id, step]));
    stepsById.set(steps, byId);
  }
  return byId.get(id);
};

export function schedulePipeline(
  photoId: string,
  {
    delay = 0,
    settle = 0,
    vias = [new Set()],
  }: {
    delay?: number;
    /** Edits in a row (a slider drag) are previewed, then computed once they settle. */
    settle?: number;
    vias?: Causes;
  } = {},
) {
  const timer = timers.get(photoId);
  if (timer) clearTimeout(timer);
  settles.set(photoId, settle);
  causes.set(photoId, vias.reduce(withCause, causes.get(photoId) ?? []));
  usePhotoStore.getState().setComputing(photoId, true);
  timers.set(
    photoId,
    setTimeout(() => {
      timers.delete(photoId);
      void run(photoId);
    }, delay),
  );
}

/** Computes edits still settling right away, e.g. for a download. */
export function flushPipeline(photoId: string) {
  settles.set(photoId, 0);
  const timer = timers.get(photoId);
  if (timer) {
    clearTimeout(timer);
    timers.delete(photoId);
    void run(photoId);
  }
  renderEngine.flush(photoId);
}

export function cancelPipeline(photoId: string) {
  const timer = timers.get(photoId);
  if (timer) clearTimeout(timer);
  timers.delete(photoId);
  runs.delete(photoId);
  causes.delete(photoId);
  answering.delete(photoId);
  settles.delete(photoId);
  failedFor.delete(photoId);
  againFor.delete(photoId);
  dropResults(photoId);
  forgetOutputMadeFrom(photoId);
  renderEngine.close(photoId);
}

/** Runs again the photos that combine `photoId`, for each cause of its run that ended but those it came through. */
function rerunReaders(photoId: string) {
  const through = (answering.get(photoId) ?? []).map((via) =>
    new Set(via).add(photoId),
  );
  answering.delete(photoId);
  for (const other of Object.values(usePhotoStore.getState().photos)) {
    const vias = through.filter((via) => !via.has(other.id));
    if (vias.length && stepRefs(other.steps).includes(photoId)) {
      schedulePipeline(other.id, { vias });
    }
  }
}

async function run(photoId: string) {
  const store = usePhotoStore.getState;
  const photo = store().photos[photoId];
  if (!photo) return;
  const token = (runs.get(photoId) ?? 0) + 1;
  runs.set(photoId, token);
  // What the last run reported is in before this one starts.
  flushResults(photoId);
  const current = () => runs.get(photoId) === token;

  const vias = (causes.get(photoId) ?? []).reduce(
    withCause,
    answering.get(photoId) ?? [],
  );
  causes.delete(photoId);
  answering.set(photoId, vias);
  const settle = settles.get(photoId) ?? 0;

  void renderEngine.open(photoId, photo.source.blob, photo.sourceBits);
  const refs = stepRefs(photo.steps);
  // Photos this one reads must be in the worker, and calculated at least once.
  for (const refId of refs) {
    const ref = store().photos[refId];
    if (!ref) continue;
    void renderEngine.open(refId, ref.source.blob, ref.sourceBits);
    const done =
      store().results[refId]?.output !== undefined ||
      failedFor.get(refId) === ref.steps;
    // Not one queued or running, nor one whose run ended (failed) to rerun
    // this: it would rerun this again.
    const going = timers.has(refId) || store().computing[refId];
    const cause = vias.some((via) => via.has(refId));
    if (ref.steps.length && !done && !going && !cause) {
      schedulePipeline(refId);
    }
  }
  // What they show as this run reads them, so its output is known to be
  // of them (`outputIsOf`).
  const reads = photosRead(refs, (id) => !!store().computing[id]);
  const drawn = drawable(photoId, jobsFor(photo));
  let output: OutputReport | null = null;
  let chain = '';
  try {
    const result = await renderEngine.run(
      photoId,
      drawn.jobs,
      {
        onPreview: (report) => {
          if (!current()) return;
          store().setStepPreview(photoId, report.stepId, {
            chain: report.chain,
            width: report.width,
            height: report.height,
          });
        },
        onStep: (report) => {
          if (!current()) return;
          const waiting = waitingFor(photoId);
          if (
            !report.pending &&
            store().results[photoId]?.previews?.[report.stepId]
          ) {
            waiting.previews.add(report.stepId);
          }
          const step = stepById(store().photos[photoId]?.steps, report.stepId);
          const tool = step ? getTool(step.toolId) : undefined;
          const queued = waiting.steps[report.stepId];
          const previous =
            queued ?? store().results[photoId]?.steps[report.stepId];
          const summary =
            step && tool
              ? stepSummary(tool, step, (id) => id in store().photos, translate)
              : '';
          if (
            previous?.chain === report.chain &&
            previous.summary === summary &&
            previous.pending === report.pending
          ) {
            return;
          }
          // The same picture, its pixels now made: the thumbnail on screen
          // stays, never fetched again.
          const same =
            previous?.chain === report.chain ? previous.thumbUrl : null;
          if (queued && !same) URL.revokeObjectURL(queued.thumbUrl);
          waiting.steps[report.stepId] = {
            width: report.width,
            height: report.height,
            thumbUrl: same ?? URL.createObjectURL(report.thumb),
            passthrough: report.passthrough,
            summary,
            chain: report.chain,
            ...(report.pending ? { pending: true } : {}),
          };
        },
        onUndrawn: (failed) => {
          if (current()) {
            store().setUndrawn(
              photoId,
              undrawnIn(photo.steps, [...drawn.failed, ...failed]),
            );
          }
        },
        onOutput: (report, made) => {
          output = report;
          chain = made;
        },
        onStatus: (message) => {
          if (current()) store().setStatus(photoId, message);
        },
        onProgress: (progress) => {
          if (current()) store().setProgress(photoId, progress);
        },
      },
      { settle },
    );
    // A newer run flushed what this one reported, and waits with its own.
    if (result === 'stale' || !current()) return;
    flushResults(photoId);
    const report = output as OutputReport | null;
    const asset =
      report?.blob && report.thumb
        ? await createImageAsset(report.blob, {
            width: report.width,
            height: report.height,
            thumbBlob: report.thumb,
          })
        : null;
    const tiles: TileAsset[] = [];
    for (const tile of report?.tiles ?? []) {
      const asset = await createImageAsset(tile.blob, {
        width: tile.width,
        height: tile.height,
        thumbBlob: tile.thumb,
      });
      tiles.push(
        tile.name === undefined ? asset : { ...asset, name: tile.name },
      );
    }
    if (!current()) return;
    failedFor.delete(photoId);
    againFor.delete(photoId);
    store().setOutput(photoId, asset, report?.note, tiles, report?.document, {
      light: report?.light,
      unmade: report?.unmade,
    });
    noteOutputMadeFrom(photoId, photo, chain, reads);
    // Photos that combine this one pick up the new result.
    rerunReaders(photoId);
  } catch (error) {
    if (!current()) return;
    flushResults(photoId);
    // A photo it reads changed while it ran, before that photo's new run
    // was asked for (its result made into a file first), here or in a
    // photo it reads: no failure. It runs again once that run is asked
    // for, or after a moment; a run already coming (an edit) is that.
    if (passing(error) && againFor.get(photoId) !== photo.steps) {
      if (timers.has(photoId)) return;
      againFor.set(photoId, photo.steps);
      // For the causes this run leaves unanswered.
      schedulePipeline(photoId, { delay: AGAIN_MS, vias: [] });
      return;
    }
    failedFor.set(photoId, photo.steps);
    // Said once: the next change outside gets its quiet run again.
    againFor.delete(photoId);
    // What it made last is of older edits: no file is made of it.
    forgetOutputMadeFrom(photoId);
    store().setFailed(photoId, failedWhy(error));
    // Photos that combine this one may wait on its new result (the worker
    // ended their run for it): they run again, and read what it shows.
    rerunReaders(photoId);
  }
  if (current() && !timers.has(photoId)) store().setComputing(photoId, false);
}

/** Whether a run failed only because a photo it reads, here or further on, changed while it ran (`CHANGED_MEANWHILE`). */
const passing = (error: unknown) =>
  changedMeanwhile(error) ||
  (error instanceof ReadFailed && error.read.why === CHANGED_MEANWHILE);

/** What the worker says when a photo a run reads changed under it (`CHANGED_MEANWHILE`, for an agent), as a person reads it: it clears itself. */
const CHANGED = msg(
  'A photo it shows changed while it was being made; it will be made again.',
);

/** The engine's why, as a person reads it. */
const said = (why: string) =>
  why === CHANGED_MEANWHILE ? translate(CHANGED) : why;

/** Why a run failed, as the photo shows it: a photo its steps read that failed, by its name. */
function failedWhy(error: unknown): string {
  if (!(error instanceof Error)) {
    return translate('The photo could not be processed.');
  }
  const read = error instanceof ReadFailed ? error.read : null;
  if (!read) return said(error.message);
  const name = usePhotoStore.getState().photos[read.photoId]?.name;
  // A photo it read that closed since: no name to give.
  return name
    ? translate('“{name}” couldn’t be made: {why}', {
        name: shortenMiddle(name),
        why: said(read.why),
      })
    : translate('A photo it shows couldn’t be made: {why}', {
        why: said(read.why),
      });
}
