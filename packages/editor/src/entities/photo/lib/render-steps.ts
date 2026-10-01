import {
  defaultValues,
  materialize,
  type OutputReport,
  type PresetStep,
  renderEngine,
  type StepJob,
} from '@photo/engine';
import {
  inZoneOrder,
  jobsOf,
  type PhotoDocument,
} from '@photo/engine-director';
import { getTool, withCompanions } from '@photo/engine-tools';

/** One render at a time, so the worker never holds many images' pixels at once. */
let queue: Promise<unknown> = Promise.resolve();

async function run(key: string, source: Blob, jobs: StepJob[]) {
  // Its own id in the worker, apart from any photo the user opened.
  const id = `render:${key}`;
  let output: OutputReport | null = null;
  void renderEngine.open(id, source);
  try {
    await renderEngine.run(id, jobs, {
      onStep: () => {},
      onOutput: (report) => {
        output = report;
      },
    });
  } finally {
    // Only the encoded file is kept; the worker can let go of the pixels.
    renderEngine.close(id);
  }
  const report = output as OutputReport | null;
  return report?.blob ?? report?.tiles[0]?.blob ?? source;
}

/** Jobs wait their turn; a failed one does not hold up the next. */
function queued(key: string, source: Blob, jobs: () => StepJob[]) {
  const result = queue.then(() => run(key, source, jobs()));
  queue = result.catch(() => {});
  return result;
}

/** A recipe's steps as the worker runs them, each with its tool's defaults. */
function jobsOfSteps(key: string, steps: PresetStep[]): StepJob[] {
  // In the order a photo's steps take: canvas first, export last.
  const ordered = inZoneOrder(withCompanions(steps));
  return ordered.flatMap((step, index) => {
    const tool = getTool(step.toolId);
    if (!tool) return [];
    const values = { ...defaultValues(tool), ...step.values };
    return [
      {
        id: `render:${key}:${index}`,
        enabled: true,
        layers: materialize(tool, { toolId: tool.id, values }),
        ...(step.board ? { board: `board:${step.board}` } : {}),
      },
    ];
  });
}

/**
 * Runs steps on an image outside any open photo, e.g. a preset on the sample
 * photo, and returns the saved file. Renders wait their turn. `key` names the
 * run in the worker and must be unique while it runs.
 */
export const renderSteps = (
  key: string,
  source: Blob,
  steps: PresetStep[],
): Promise<Blob> => queued(key, source, () => jobsOfSteps(key, steps));

/**
 * Runs a whole document (steps with their groups, hidden ones bypassed) on
 * an image, apart from the open photo it belongs to, and returns the saved
 * file: what a proposal would give before anyone accepts it.
 */
export const renderDocument = (
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
): Promise<Blob> => queued(key, source, () => jobsOf(document));
