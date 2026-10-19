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

export const sampleById = (id: string): Sample | undefined =>
  SAMPLES.find((sample) => sample.id === id);

export const samplePath = (sample: Sample): string => `/samples/${sample.id}`;

/** How many times Claude checked its work. */
export const checksOf = (sample: Sample): number =>
  sample.steps.filter((step) => step.tool === 'check').length;
