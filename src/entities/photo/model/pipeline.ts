import {
  materialize,
  type OutputReport,
  renderEngine,
  type StepJob,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/tools';
import { createImageAsset } from '@/src/shared/lib/image';

import { usePhotoStore } from './store';
import type { Step } from './types';

/*
 * Sends a photo's steps to the render worker and keeps the store in step with
 * what comes back. The worker skips steps whose inputs haven't changed, so a
 * run is cheap to request; newer runs replace older ones.
 */

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const runs = new Map<string, number>();

const UNAVAILABLE = 'This tool is not available.';

export function schedulePipeline(photoId: string, delay = 0) {
  const timer = timers.get(photoId);
  if (timer) clearTimeout(timer);
  usePhotoStore.getState().setComputing(photoId, true);
  timers.set(
    photoId,
    setTimeout(() => {
      timers.delete(photoId);
      void run(photoId);
    }, delay),
  );
}

export function cancelPipeline(photoId: string) {
  const timer = timers.get(photoId);
  if (timer) clearTimeout(timer);
  timers.delete(photoId);
  runs.delete(photoId);
  renderEngine.close(photoId);
}

function jobOf(step: Step): StepJob {
  const tool = getTool(step.toolId);
  if (!tool) return { id: step.id, enabled: false, layers: [] };
  return {
    id: step.id,
    enabled: step.enabled,
    layers: materialize(tool, step),
  };
}

async function run(photoId: string) {
  const store = usePhotoStore.getState;
  const photo = store().photos[photoId];
  if (!photo) return;
  const token = (runs.get(photoId) ?? 0) + 1;
  runs.set(photoId, token);
  const current = () => runs.get(photoId) === token;

  renderEngine.open(photoId, photo.source.blob);
  let output: OutputReport | null = null;
  try {
    const result = await renderEngine.run(photoId, photo.steps.map(jobOf), {
      onStep: (report) => {
        if (!current()) return;
        const step = store().photos[photoId]?.steps.find(
          (s) => s.id === report.stepId,
        );
        const tool = step ? getTool(step.toolId) : undefined;
        const previous = store().results[photoId]?.steps[report.stepId];
        const summary =
          step && tool ? tool.summarize(valuesOf(tool, step)) : '';
        if (previous?.chain === report.chain && previous.summary === summary) {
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
    });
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
    if (!current()) return;
    store().setOutput(photoId, asset, report?.note);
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
