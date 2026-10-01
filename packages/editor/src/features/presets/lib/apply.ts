import type { PresetStep } from '@photo/engine';
import { presets } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import {
  boardOf,
  isStepOn,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';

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
      description: 'Recipes are applied to the photo you have open.',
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

/**
 * The steps of a photo worth saving: the ones that are on. Recipes are
 * flattened; layers (boards) stay layers, by name.
 */
export const presetStepsOf = (photo: Photo): PresetStep[] =>
  photo.steps
    .filter((step) => isStepOn(photo, step))
    .map((step) => {
      const board = boardOf(photo, step);
      return {
        toolId: step.toolId,
        values: step.values,
        ...(step.knobs ? { knobs: step.knobs } : {}),
        ...(board ? { board: board.name } : {}),
      };
    });
