import type { PresetStep } from '@photo/engine';
import { presets } from '@photo/tools';

import { isStepOn, type Photo, usePhotoStore } from '@/src/entities/photo';
import { toast } from '@/src/shared/ui/shadcn/toast';

type Applicable = { id: string; name: string; steps: PresetStep[] };

/**
 * A preset goes in as one group: one row in Steps, removed in one go. Built-in
 * presets keep their id so the group can show their icon.
 */
const groupOf = (preset: Applicable) => ({
  group: {
    name: preset.name,
    presetId: presets.some((p) => p.id === preset.id) ? preset.id : undefined,
  },
});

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
  applySteps(activeId, preset.steps, `Apply ${preset.name}`, groupOf(preset));
  return true;
}

/** Adds a preset's steps to every open photo, each undoable on its own. */
export function applyPresetToAll(preset: Applicable) {
  const { order, applySteps } = usePhotoStore.getState();
  for (const photoId of order) {
    applySteps(photoId, preset.steps, `Apply ${preset.name}`, groupOf(preset));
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

/** The steps of a photo worth saving: the ones that are on. Groups are flattened. */
export const presetStepsOf = (photo: Photo): PresetStep[] =>
  photo.steps
    .filter((step) => isStepOn(photo, step))
    .map((step) => ({
      toolId: step.toolId,
      values: step.values,
      ...(step.knobs ? { knobs: step.knobs } : {}),
    }));
