import { assetUrl } from '@photo/editor/host';

import { SAMPLES } from '../model/samples';
import type { Sample } from '../model/types';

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

/** How many times Claude checked its work. */
export const checksOf = (sample: Sample): number =>
  sample.steps.filter((step) => step.tool === 'check').length;
