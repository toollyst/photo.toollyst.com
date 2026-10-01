import {
  atStrength,
  isLookOnly,
  materialize,
  type OutputReport,
  photoRefs,
  renderEngine,
  type StepJob,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { createImageAsset, type ImageAsset } from '../../../shared/lib/image';

import { isStepOn } from './selectors';
import { usePhotoStore } from './store';
import type { Photo, Step } from './types';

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

const UNAVAILABLE = 'This tool is not available.';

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
  renderEngine.close(photoId);
}

/** Other photos these steps read, e.g. the photos in a collage. */
export function stepRefs(steps: Step[]): string[] {
  return steps.flatMap((step) => {
    const tool = step.enabled ? getTool(step.toolId) : undefined;
    return tool ? photoRefs(materialize(tool, step)) : [];
  });
}

/**
 * A step as the worker sees it. `on` is false when it or its group is
 * bypassed. A group's strength dials down the steps that are only a look.
 */
function jobOf(photo: Photo, step: Step): StepJob {
  const tool = getTool(step.toolId);
  if (!tool) return { id: step.id, enabled: false, layers: [] };
  const layers = materialize(tool, step);
  // A recipe's strength reaches the layers inside it too.
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  const strength =
    group?.strength ??
    (group?.parentId ? photo.groups[group.parentId]?.strength : undefined);
  const board =
    step.groupId && photo.groups[step.groupId]?.board ? step.groupId : null;
  return {
    id: step.id,
    enabled: isStepOn(photo, step),
    ...(board ? { board } : {}),
    ...(board && photo.groups[board]?.adjusts ? { boardFrom: 'below' } : {}),
    layers:
      strength !== undefined && strength < 100 && isLookOnly(layers)
        ? atStrength(layers, strength / 100)
        : layers,
  };
}

async function run(photoId: string) {
  const store = usePhotoStore.getState;
  const photo = store().photos[photoId];
  if (!photo) return;
  const token = (runs.get(photoId) ?? 0) + 1;
  runs.set(photoId, token);
  const current = () => runs.get(photoId) === token;

  const via = causes.get(photoId) ?? new Set<string>();
  causes.delete(photoId);
  const settle = settles.get(photoId) ?? 0;

  void renderEngine.open(photoId, photo.source.blob);
  // Photos this one reads must be in the worker, and calculated at least once.
  for (const refId of stepRefs(photo.steps)) {
    const ref = store().photos[refId];
    if (!ref) continue;
    void renderEngine.open(refId, ref.source.blob);
    const done = store().results[refId]?.output !== undefined;
    if (ref.steps.length && !done && !timers.has(refId)) {
      schedulePipeline(refId);
    }
  }
  let output: OutputReport | null = null;
  try {
    const result = await renderEngine.run(
      photoId,
      photo.steps.map((step) => jobOf(photo, step)),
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
          if (store().results[photoId]?.previews?.[report.stepId]) {
            store().setStepPreview(photoId, report.stepId, null);
          }
          const step = store().photos[photoId]?.steps.find(
            (s) => s.id === report.stepId,
          );
          const tool = step ? getTool(step.toolId) : undefined;
          const previous = store().results[photoId]?.steps[report.stepId];
          const summary =
            step && tool ? tool.summarize(valuesOf(tool, step)) : '';
          if (
            previous?.chain === report.chain &&
            previous.summary === summary
          ) {
            return;
          }
          store().setStepResult(photoId, report.stepId, {
            width: report.width,
            height: report.height,
            thumbUrl: URL.createObjectURL(report.thumb),
            passthrough: report.passthrough,
            summary,
            error: tool ? report.error : UNAVAILABLE,
            chain: report.chain,
          });
        },
        onOutput: (report) => {
          output = report;
        },
        onStatus: (message) => {
          if (current()) store().setStatus(photoId, message);
        },
      },
      { settle },
    );
    if (result === 'stale' || !current()) return;
    const report = output as OutputReport | null;
    const asset =
      report?.blob && report.thumb
        ? await createImageAsset(report.blob, {
            width: report.width,
            height: report.height,
            thumbBlob: report.thumb,
          })
        : null;
    const tiles: ImageAsset[] = [];
    for (const tile of report?.tiles ?? []) {
      tiles.push(
        await createImageAsset(tile.blob, {
          width: tile.width,
          height: tile.height,
          thumbBlob: tile.thumb,
        }),
      );
    }
    if (!current()) return;
    store().setOutput(photoId, asset, report?.note, tiles, report?.document);
    // Photos that combine this one pick up the new result.
    const chain = new Set([...via, photoId]);
    for (const other of Object.values(store().photos)) {
      if (chain.has(other.id)) continue;
      if (stepRefs(other.steps).includes(photoId)) {
        schedulePipeline(other.id, { via: chain });
      }
    }
  } catch (error) {
    if (!current()) return;
    store().setOutputNote(
      photoId,
      error instanceof Error
        ? error.message
        : 'The photo could not be processed.',
    );
  }
  if (current() && !timers.has(photoId)) store().setComputing(photoId, false);
}
