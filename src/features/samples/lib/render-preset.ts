import {
  defaultValues,
  materialize,
  type OutputReport,
  type PresetDefinition,
  renderEngine,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/tools';

import { sampleImage } from './sample-image';

/** What a preset makes of the sample photo. */
export type SampleResult = {
  url: string;
  width: number;
  height: number;
  type: string;
  size: number;
};

const results = new Map<string, Promise<SampleResult>>();
/** One preset at a time, so the worker never holds every preset's pixels at once. */
let queue: Promise<unknown> = Promise.resolve();

async function render(preset: PresetDefinition): Promise<SampleResult> {
  const source = await sampleImage();
  // Its own id in the worker, apart from any photo the user opened.
  const id = `sample:${preset.id}`;
  const jobs: StepJob[] = preset.steps.flatMap((step, index) => {
    const tool = getTool(step.toolId);
    if (!tool) return [];
    const values = { ...defaultValues(tool), ...step.values };
    return [
      {
        id: `${id}:${index}`,
        enabled: true,
        layers: materialize(tool, { toolId: tool.id, values }),
      },
    ];
  });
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
  const blob = report?.blob ?? report?.tiles[0]?.blob ?? source;
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return {
    url: URL.createObjectURL(blob),
    ...size,
    type: blob.type,
    size: blob.size,
  };
}

/** Renders a preset on the sample photo once per page load. */
export function renderPresetSample(
  preset: PresetDefinition,
): Promise<SampleResult> {
  let result = results.get(preset.id);
  if (!result) {
    result = queue.then(() => render(preset));
    queue = result.catch(() => {});
    results.set(preset.id, result);
    result.catch(() => results.delete(preset.id));
  }
  return result;
}
