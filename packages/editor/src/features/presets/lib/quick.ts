import {
  defaultValues,
  isLookOnly,
  materialize,
  type PresetStep,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { type Photo, usePhotoStore } from '../../../entities/photo';

/*
 * Quick view puts one recipe on every open photo, as a group flagged
 * `quick`. Picking another recipe replaces that group; steps added in Pro
 * stay. A pinned setting changed in Quick changes it on every photo.
 */

type Applicable = {
  id: string;
  name: string;
  steps: PresetStep[];
  /** 0–100, when a look is dialed down. */
  strength?: number;
};

const _TOOL_RECIPE = 'tool:';

export const quickGroupOf = (photo: Photo) =>
  Object.values(photo.groups).find((group) => group.quick);

const quickGroup = (recipe: Applicable) => ({
  group: {
    name: recipe.name,
    presetId: recipe.id,
    quick: true,
    ...(recipe.strength !== undefined ? { strength: recipe.strength } : {}),
  },
});

/**
 * Whether every step only changes how the photo looks (colors, light, film),
 * so Quick can offer one Strength for the whole recipe.
 */
export const isLook = (steps: PresetStep[]) =>
  steps.length > 0 &&
  steps.every((step) => {
    const tool = getTool(step.toolId);
    return (
      !!tool &&
      isLookOnly(
        materialize(tool, {
          toolId: tool.id,
          values: { ...defaultValues(tool), ...step.values },
        }),
      )
    );
  });

/** Puts a recipe on every open photo, in place of the last one. */
export function applyQuickRecipe(recipe: Applicable, photoIds?: string[]) {
  const { order, applySteps } = usePhotoStore.getState();
  for (const photoId of photoIds ?? order) {
    applySteps(
      photoId,
      recipe.steps,
      `Apply ${recipe.name}`,
      quickGroup(recipe),
    );
  }
}

/**
 * Puts a look on one photo, right on it under every layer (so its text
 * keeps its colors), in place of the look it wears: one undo.
 */
export function applyLook(photoId: string, recipe: Applicable) {
  usePhotoStore
    .getState()
    .applySteps(photoId, recipe.steps, `Apply ${recipe.name}`, {
      ...quickGroup(recipe),
      under: true,
    });
}

/** Takes the look off one photo. */
export function removeLook(photoId: string) {
  const { photos, removeGroup } = usePhotoStore.getState();
  const group = photos[photoId] && quickGroupOf(photos[photoId]);
  if (group) removeGroup(photoId, group.id);
}
