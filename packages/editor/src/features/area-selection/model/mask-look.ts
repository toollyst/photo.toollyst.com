import { type LookIn, looksIn, maskStepOf, type Step } from '@photo/doc';

import type { Photo } from '../../../entities/photo';
import { maskHeld } from './mask-hold';

/** The step a layer's mask is kept on, or is to be. */
export const layerStep = (photo: Photo, id: string): Step | undefined =>
  maskStepOf(photo, id) ?? photo.steps.find((step) => step.id === id);

/** What is looked for when a part is found: what the layer draws, or what shows under it. Null where there is only the one. */
export function lookInOf(photo: Photo, id: string): LookIn | null {
  const step = layerStep(photo, id);
  if (!step || looksIn(photo, step) === 'under') return null;
  const hold = maskHeld(photo.id);
  return hold?.lookIn ?? 'layer';
}
