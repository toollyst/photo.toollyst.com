import type { Translate } from '@photo/editor/i18n';

import type { Sample } from '../model/types';
import { checksOf } from './sample';

/** How long it was: the steps, and the checks among them. */
export function sampleMeta(t: Translate, sample: Sample): string {
  const steps = sample.steps.length;
  const checks = checksOf(sample);
  if (checks === 0) return t('{steps} steps', { steps });
  return checks === 1
    ? t('{steps} steps · 1 check', { steps })
    : t('{steps} steps · {checks} checks', { steps, checks });
}
