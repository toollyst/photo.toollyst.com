import { jobsOf, type Step, stepRefs } from '@photo/doc';
import {
  type OutputReport,
  renderEngine,
  type StepFailure,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { msg, translate } from '../../../shared/i18n';
import { createImageAsset } from '../../../shared/lib/image';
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
/** Photos a queued run was triggered through, so combining photos never loop. */
const causes = new Map<string, Set<string>>();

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
  for (const result of Object.values(waiting.steps)) {
    URL.revokeObjectURL(result.thumbUrl);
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
    via = new Set(),
  }: {
    delay?: number;
    /** Edits in a row (a slider drag) are previewed, then computed once they settle. */
    settle?: number;
    via?: Set<string>;
  } = {},
) {
  const timer = timers.get(photoId);
  if (timer) clearTimeout(timer);
  settles.set(photoId, settle);
  causes.set(photoId, new Set([...(causes.get(photoId) ?? []), ...via]));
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
  settles.delete(photoId);
  dropResults(photoId);
  forgetOutputMadeFrom(photoId);
  renderEngine.close(photoId);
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

  const via = causes.get(photoId) ?? new Set<string>();
  causes.delete(photoId);
  const settle = settles.get(photoId) ?? 0;

  void renderEngine.open(photoId, photo.source.blob);
  const refs = stepRefs(photo.steps);
  // Photos this one reads must be in the worker, and calculated at least once.
  for (const refId of refs) {
    const ref = store().photos[refId];
    if (!ref) continue;
    void renderEngine.open(refId, ref.source.blob);
    const done = store().results[refId]?.output !== undefined;
    if (ref.steps.length && !done && !timers.has(refId)) {
      schedulePipeline(refId);
    }
  }
  // What they show as this run reads them, so its output is known to be
  // of them (`outputIsOf`).
  const reads = photosRead(refs, (id) => !!store().computing[id]);
  let output: OutputReport | null = null;
  let chain = '';
  try {
    const result = await renderEngine.run(
      photoId,
      jobsFor(photo),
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
          if (store().results[photoId]?.previews?.[report.stepId]) {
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
            previous.summary === summary
          ) {
            return;
          }
          if (queued) URL.revokeObjectURL(queued.thumbUrl);
          waiting.steps[report.stepId] = {
            width: report.width,
            height: report.height,
            thumbUrl: URL.createObjectURL(report.thumb),
            passthrough: report.passthrough,
            summary,
            chain: report.chain,
          };
        },
        onUndrawn: (failed) => {
          if (current()) {
            store().setUndrawn(photoId, undrawnIn(photo.steps, failed));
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
    store().setOutput(photoId, asset, report?.note, tiles, report?.document);
    noteOutputMadeFrom(photoId, photo, chain, reads);
    // Photos that combine this one pick up the new result.
    const through = new Set([...via, photoId]);
    for (const other of Object.values(store().photos)) {
      if (through.has(other.id)) continue;
      if (stepRefs(other.steps).includes(photoId)) {
        schedulePipeline(other.id, { via: through });
      }
    }
  } catch (error) {
    if (!current()) return;
    flushResults(photoId);
    // What it made last is of older edits: no file is made of it.
    forgetOutputMadeFrom(photoId);
    store().setFailed(
      photoId,
      error instanceof Error
        ? error.message
        : translate('The photo could not be processed.'),
    );
  }
  if (current() && !timers.has(photoId)) store().setComputing(photoId, false);
}
