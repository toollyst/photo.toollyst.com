import type { PresetStep } from '@photo/engine';

import { type Photo, usePhotoStore } from '@/src/entities/photo';
import { toast } from '@/src/shared/ui/shadcn/toast';

type Applicable = { name: string; steps: PresetStep[] };

/** Adds a preset's steps to the open photo. Returns false when no photo is open. */
export function applyPreset(preset: Applicable): boolean {
  const { activeId, applySteps } = usePhotoStore.getState();
  if (!activeId) {
    toast.add({
      title: 'Open a photo first',
      description: 'Presets are applied to the photo you have open.',
    });
    return false;
  }
  applySteps(activeId, preset.steps, `Apply ${preset.name}`);
  return true;
}

/** Adds a preset's steps to every open photo, each undoable on its own. */
export function applyPresetToAll(preset: Applicable) {
  const { order, applySteps } = usePhotoStore.getState();
  for (const photoId of order) {
    applySteps(photoId, preset.steps, `Apply ${preset.name}`);
  }
  toast.add({
    type: 'success',
    title: `${preset.name} applied`,
    description:
      order.length === 1
        ? 'Added to 1 photo.'
        : `Added to ${order.length} photos.`,
  });
}

/** The steps of a photo worth saving: the ones that are on. */
export const presetStepsOf = (photo: Photo): PresetStep[] =>
  photo.steps
    .filter((step) => step.enabled)
    .map((step) => ({ toolId: step.toolId, values: step.values }));
