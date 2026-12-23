import { assetUrl } from '@photo/editor/host';

import { SAMPLES } from '../model/samples';
import type { Sample, SampleStep } from '../model/types';

/** The picture after step `index` (from 0), from our assets. */
export const stepImage = (sample: Sample, index: number): string =>
  assetUrl(
    `photo/replays/${sample.id}/${String(index + 1).padStart(2, '0')}.webp`,
  );

/** The finished picture. */
export const finalImage = (sample: Sample): string =>
  stepImage(sample, sample.steps.length - 1);

/**
 * One photo as it was and as it came out, the same photo at the same size.
 * With `sheets` (or without its own pair), the first and the finished
 * picture: of several photos, all of them side by side.
 */
export const compareImages = (
  sample: Sample,
  sheets = false,
): { before: string; after: string } =>
  sample.compare && !sheets
    ? {
        before: assetUrl(`photo/replays/${sample.id}/before.webp`),
        after: assetUrl(`photo/replays/${sample.id}/after.webp`),
      }
    : { before: stepImage(sample, 0), after: finalImage(sample) };

export const sampleById = (id: string): Sample | undefined =>
  SAMPLES.find((sample) => sample.id === id);

export const samplePath = (sample: Sample): string => `/samples/${sample.id}`;

/**
 * The tools a step called and the layers it added, as recorded ("add_layer ·
 * fill, pattern" is add_layer, fill and pattern); a record cut short ("…")
 * gives only what it names.
 */
const callsOf = (step: SampleStep): string[] =>
  step.tool
    .replace(/\s*…$/, '')
    .split(', ')
    .flatMap((call) => call.split(' · '))
    .filter(Boolean);

/** Whether a step checked the work (alone or with other tools). */
export const isCheck = (step: SampleStep): boolean =>
  callsOf(step).includes('check');

/** How many times Claude checked its work. */
export const checksOf = (sample: Sample): number =>
  sample.steps.filter(isCheck).length;

/** Every tool the sample called and layer it added, once each, in order. */
export const toolsOf = (sample: Sample): string[] => [
  ...new Set(sample.steps.flatMap(callsOf)),
];
