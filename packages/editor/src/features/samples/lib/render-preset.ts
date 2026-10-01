import type { PresetDefinition } from '@photo/engine';

import { renderSteps } from '../../../entities/photo';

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

async function render(preset: PresetDefinition): Promise<SampleResult> {
  const blob = await renderSteps(
    `sample:${preset.id}`,
    await sampleImage(),
    preset.steps,
  );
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
    result = render(preset);
    results.set(preset.id, result);
    result.catch(() => results.delete(preset.id));
  }
  return result;
}
