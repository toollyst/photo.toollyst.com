import { getTool, type ToolOutput } from '@/src/entities/tool/@x/photo';
import {
  createImageAsset,
  createImageAssetFromCanvas,
  type ImageAsset,
  releaseImageAsset,
  SUPPORTED_IMAGE_TYPES,
} from '@/src/shared/lib/image';

import { inputAt, outputOf } from './selectors';
import { releaseResult, usePhotoStore } from './store';
import type { StepResult } from './types';

/*
 * Recalculates a photo's steps from the first stale one. A newer run cancels an
 * older one; whichever run finishes last picks up anything left stale.
 */

type Job = {
  timer: ReturnType<typeof setTimeout> | null;
  /** Lowest stale step index, Infinity when clean. */
  dirty: number;
  revision: number;
  running: number;
};

const jobs = new Map<string, Job>();

const jobFor = (photoId: string): Job => {
  let job = jobs.get(photoId);
  if (!job) {
    job = {
      timer: null,
      dirty: Number.POSITIVE_INFINITY,
      revision: 0,
      running: 0,
    };
    jobs.set(photoId, job);
  }
  return job;
};

export function schedulePipeline(photoId: string, from: number, delay = 0) {
  const job = jobFor(photoId);
  job.dirty = Math.min(job.dirty, Math.max(0, from));
  if (job.timer) clearTimeout(job.timer);
  usePhotoStore.getState().setComputing(photoId, true);
  job.timer = setTimeout(() => {
    job.timer = null;
    void run(photoId);
  }, delay);
}

export function cancelPipeline(photoId: string) {
  const job = jobs.get(photoId);
  if (!job) return;
  if (job.timer) clearTimeout(job.timer);
  job.revision++;
  jobs.delete(photoId);
}

const getPhotoOutput = (photoId: string): ImageAsset | null => {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  return photo ? outputOf(photo, results[photoId]) : null;
};

async function toAsset(
  output: ToolOutput,
  input: ImageAsset,
): Promise<ImageAsset> {
  if ('blob' in output) {
    return createImageAsset(output.blob, {
      width: output.width,
      height: output.height,
    });
  }
  const fallback = (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(
    input.type,
  )
    ? input.type
    : 'image/png';
  return createImageAssetFromCanvas(
    output.canvas,
    output.type ?? fallback,
    output.quality,
  );
}

async function run(photoId: string) {
  const job = jobs.get(photoId);
  if (!job) return;
  const store = usePhotoStore.getState;
  const start = job.dirty;
  job.dirty = Number.POSITIVE_INFINITY;
  const revision = ++job.revision;
  job.running++;

  for (let index = Number.isFinite(start) ? start : 0; ; index++) {
    const { photos, results } = store();
    const photo = photos[photoId];
    if (!photo || index >= photo.steps.length) break;

    const step = photo.steps[index];
    const input = inputAt(photo, results[photoId], index);
    const tool = getTool(step.toolId);
    let result: StepResult;

    if (!tool) {
      result = {
        asset: input,
        passthrough: true,
        summary: '',
        error: 'This tool is not available.',
      };
    } else if (!step.enabled) {
      result = {
        asset: input,
        passthrough: true,
        summary: tool.summarize(step.params),
      };
    } else {
      try {
        const output = await tool.run({
          input,
          params: step.params,
          getPhotoOutput,
        });
        const asset = await toAsset(output, input);
        result = {
          asset,
          passthrough: false,
          summary: tool.summarize(step.params),
        };
      } catch (error) {
        result = {
          asset: input,
          passthrough: true,
          summary: tool.summarize(step.params),
          error: error instanceof Error ? error.message : 'This step failed.',
        };
      }
      if (revision !== job.revision) {
        if (!result.passthrough) releaseImageAsset(result.asset);
        job.dirty = Math.min(job.dirty, index);
        job.running--;
        if (!job.running && !job.timer && jobs.has(photoId)) {
          schedulePipeline(photoId, job.dirty);
        }
        return;
      }
    }

    releaseResult(store().results[photoId]?.[step.id]);
    store().setStepResult(photoId, step.id, result);
  }

  job.running--;
  if (revision !== job.revision || job.timer) return;
  if (Number.isFinite(job.dirty)) {
    schedulePipeline(photoId, job.dirty);
    return;
  }
  store().setComputing(photoId, false);

  // Steps in other photos that read this photo's output rerun too.
  for (const other of Object.values(store().photos)) {
    if (other.id === photoId) continue;
    const index = other.steps.findIndex(
      (step) =>
        step.enabled &&
        getTool(step.toolId)?.dependencies?.(step.params).includes(photoId),
    );
    if (index >= 0) schedulePipeline(other.id, index);
  }
}
