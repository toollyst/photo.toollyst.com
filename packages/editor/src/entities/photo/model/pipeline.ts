import { jobsOf, type Step, stepRefs } from '@photo/doc';
import {
  type OutputReport,
  renderEngine,
  type StepAnswer,
  type StepFailure,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { msg, translate } from '../../../shared/i18n';
import { createImageAsset } from '../../../shared/lib/image';
import { stepSummary } from '../lib/step-summary';
import { withThumb } from '../lib/step-thumb';
import { answersKnown, noteAnswers } from './answers';
import { photosOpened } from './closed-photos';
import {
  forgetOutputMadeFrom,
  forgetStepsMadeFrom,
  noteDrawnOf,
  noteOutputMadeFrom,
  noteStepsMadeFrom,
  outputIsOf,
  photosRead,
} from './made-from';

import { forgetPart, pictureHere, showPart } from './shown-part';
import { usePhotoStore } from './store';
import type { Photo, StepResult, TileAsset } from './types';

/*
 * Sends a photo's steps to the render worker and keeps the store in step with
 * what comes back. The worker skips steps whose inputs haven't changed, so a
 * run is cheap to request; newer runs replace older ones.
 */

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const runs = new Map<string, number>();

/**
 * A value being dragged is drawn one picture at a time: the worker can't
 * hear of a newer value in the middle of a layer, so what is sent
 * meanwhile would be drawn one after another, long after the hand has
 * stopped, and none of it shown on the way. The next run waits until the
 * one before it has shown its picture, then goes with the latest value.
 * At most this long: a slow layer's run is replaced instead, and it stops
 * at its next piece.
 */
const SHOWN_WITHIN_MS = 1500;
/** Once shown, room for the stage to fetch it before the worker is busy again. */
const FETCH_MS = 16;
/** Each photo's dragged value being drawn: its run, and since when. */
const drawing = new Map<string, { token: number; since: number }>();
/** Photos whose next run waits for that. */
const held = new Set<string>();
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
export const jobsFor = (photo: Photo) =>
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
/**
 * While a value is dragged: the stage needs the run's last picture, which
 * goes in as it comes, and what is below it can wait for the hand.
 */
const DRAGGED_RESULTS_EVERY_MS = 400;

type Pending = {
  /** The run's document: what they are the pictures of. */
  of: Photo;
  /** Their small pictures wait as files: one made anew before is given no address. */
  steps: Record<string, Omit<StepResult, 'thumbUrl'> & { thumb: Blob }>;
  /** Steps whose full-size result is in: their previews go. */
  previews: Set<string>;
  /** Called once they are in the store. */
  then: () => void;
  timer: ReturnType<typeof setTimeout>;
};
const pending = new Map<string, Pending>();

/** Puts the photo's waiting results in the store. */
function flushResults(photoId: string) {
  const waiting = pending.get(photoId);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  pending.delete(photoId);
  const steps = Object.fromEntries(
    Object.entries(waiting.steps).map(([id, { thumb, ...result }]) => [
      id,
      withThumb(result, thumb),
    ]),
  );
  usePhotoStore
    .getState()
    .setStepResults(photoId, steps, [...waiting.previews]);
  noteStepsMadeFrom(photoId, waiting.of, Object.keys(waiting.steps));
  waiting.then();
}

/** Forgets the photo's waiting results (a newer run replaces them). */
function dropResults(photoId: string) {
  const waiting = pending.get(photoId);
  if (!waiting) return;
  clearTimeout(waiting.timer);
  pending.delete(photoId);
}

function waitingFor(
  photoId: string,
  of: Photo,
  every: number,
  then: () => void,
): Pending {
  let waiting = pending.get(photoId);
  if (!waiting) {
    waiting = {
      of,
      steps: {},
      previews: new Set(),
      then,
      timer: setTimeout(() => flushResults(photoId), every),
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
  const dragged = settle > 0 && (settles.get(photoId) ?? 0) > 0;
  settles.set(photoId, settle);
  causes.set(photoId, new Set([...(causes.get(photoId) ?? []), ...via]));
  // The run that waits takes the photo as it is then. Put off by each move,
  // it would never start on a screen that moves faster than its delay.
  if (timer && dragged) return;
  if (timer) clearTimeout(timer);
  usePhotoStore.getState().setComputing(photoId, true);
  timers.set(
    photoId,
    setTimeout(() => start(photoId), delay),
  );
}

/** Starts the photo's queued run, a dragged value's once the last is shown. */
function start(photoId: string) {
  const before = drawing.get(photoId);
  const left =
    before && (settles.get(photoId) ?? 0) > 0
      ? before.since + SHOWN_WITHIN_MS - Date.now()
      : 0;
  if (left > 0) {
    held.add(photoId);
    timers.set(
      photoId,
      setTimeout(() => start(photoId), left),
    );
    return;
  }
  timers.delete(photoId);
  void run(photoId);
}

/** The run's picture is on its way to the stage: the next one may start. */
function shown(photoId: string, token: number) {
  if (drawing.get(photoId)?.token !== token) return;
  drawing.delete(photoId);
  if (!held.delete(photoId)) return;
  clearTimeout(timers.get(photoId));
  timers.set(
    photoId,
    setTimeout(() => start(photoId), FETCH_MS),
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
  drawing.delete(photoId);
  held.delete(photoId);
  dropResults(photoId);
  forgetPart(photoId);
  forgetOutputMadeFrom(photoId);
  forgetStepsMadeFrom(photoId);
  renderEngine.close(photoId);
}

/** The layers that say how far they are as they work (`RenderContext.progress`): AI noise reduction, shake reduction, a fill, a thing moved. */
const LONG: ReadonlySet<string> = new Set([
  'denoise',
  'deblur',
  'inpaint',
  'patch',
]);
const takesLong = ({ enabled, layers }: StepJob) =>
  enabled && layers.some(({ kind }) => LONG.has(kind));

/** The photos `steps` read, and those they read, whose picture now is theirs as they are. */
function settledPhotos(steps: Step[]): Map<string, Photo> {
  const { photos, computing } = usePhotoStore.getState();
  const settled = new Map<string, Photo>();
  const seen = new Set<string>();
  const left = stepRefs(steps);
  while (left.length) {
    const id = left.pop() as string;
    const photo = photos[id];
    if (!photo || seen.has(id)) continue;
    seen.add(id);
    left.push(...stepRefs(photo.steps));
    if (computing[id]) continue;
    // One without steps shows its file.
    if (!photo.steps.length || outputIsOf(id, photo)) settled.set(id, photo);
  }
  return settled;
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
  // One that only the history showed, gone back to: with it, not without.
  const opening = photosOpened(photo.steps);
  if (opening) {
    await opening;
    if (!current()) return;
  }

  const via = causes.get(photoId) ?? new Set<string>();
  causes.delete(photoId);
  const settle = settles.get(photoId) ?? 0;
  held.delete(photoId);
  const jobs = jobsFor(photo);
  const last = jobs.at(-1)?.id;
  // No layer in it takes long any more: what one said goes at once.
  if (!jobs.some(takesLong)) store().clearProgress(photoId);
  if (settle > 0) drawing.set(photoId, { token, since: Date.now() });
  else drawing.delete(photoId);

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
  // What models said for its steps, as they are drawn (`answers.ts`).
  const settled = settledPhotos(photo.steps);
  let answers: StepAnswer[] = [];
  const done = new Map<string, readonly string[]>();
  const noteDrawn = () => {
    if (current()) noteAnswers(photoId, photo, { answers, done }, settled);
  };
  let output: OutputReport | null = null;
  let chain = '';
  try {
    const result = await renderEngine.run(
      photoId,
      jobs,
      {
        onPreview: (report) => {
          if (!current()) return;
          const { stepId, ...preview } = report;
          store().setStepPreview(photoId, stepId, preview);
          noteStepsMadeFrom(photoId, photo, [report.stepId]);
          pictureHere(photoId, report.stepId, report.chain);
          if (report.stepId === last) {
            noteDrawnOf(photoId, photo, report.chain);
            shown(photoId, token);
          }
        },
        onDrew: (now) => {
          answers = now;
          noteDrawn();
        },
        onPart: (report) => {
          if (!current()) return report.picture.close();
          showPart(photoId, report);
          shown(photoId, token);
        },
        onStep: (report) => {
          if (!current()) return;
          pictureHere(photoId, report.stepId, report.chain);
          if (report.stepId === last) {
            noteDrawnOf(photoId, photo, report.chain);
            shown(photoId, token);
          }
          done.set(
            report.stepId,
            (report.failed ?? []).map(({ stepId }) => stepId),
          );
          const waiting = waitingFor(
            photoId,
            photo,
            settle > 0 ? DRAGGED_RESULTS_EVERY_MS : RESULTS_EVERY_MS,
            noteDrawn,
          );
          // The one the stage shows doesn't wait with those below it.
          const seen = settle > 0 && report.stepId === last;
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
            // The store has it already: only what it is of may be another.
            if (!queued) noteStepsMadeFrom(photoId, photo, [report.stepId]);
            if (seen) flushResults(photoId);
            return;
          }
          waiting.steps[report.stepId] = {
            width: report.width,
            height: report.height,
            thumb: report.thumb,
            passthrough: report.passthrough,
            summary,
            chain: report.chain,
          };
          if (seen) flushResults(photoId);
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
      { settle, known: answersKnown(photoId, photo) },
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
  shown(photoId, token);
  if (current() && !timers.has(photoId)) store().setComputing(photoId, false);
}
