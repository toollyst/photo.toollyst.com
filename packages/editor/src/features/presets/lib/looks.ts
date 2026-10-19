import {
  defaultValues,
  isLookOnly,
  materialize,
  type PresetStep,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { type Photo, usePhotoStore } from '../../../entities/photo';

/*
 * A photo's look (Looks in the editor's dock): one recipe that only changes
 * how the photo looks, as a group flagged `quick` (the flag's name is from
 * the retired Quick view; saved documents keep it). Picking another look
 * replaces that group; the photo's other layers stay.
 */

type Applicable = {
  id: string;
  name: string;
  steps: PresetStep[];
  /** 0–100, when a look is dialed down. */
  strength?: number;
};

export const lookGroupOf = (photo: Photo) =>
  Object.values(photo.groups).find((group) => group.quick);

const lookGroup = (recipe: Applicable) => ({
  group: {
    name: recipe.name,
    presetId: recipe.id,
    quick: true,
    ...(recipe.strength !== undefined ? { strength: recipe.strength } : {}),
  },
});

/**
 * Whether every step only changes how the photo looks (colors, light, film),
 * so Looks can offer one Strength for the whole recipe.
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

/**
 * Puts a look on one photo, right on it under every layer (so its text
 * keeps its colors), in place of the look it wears: one undo.
 */
export function applyLook(photoId: string, recipe: Applicable) {
  usePhotoStore
    .getState()
    .applySteps(photoId, recipe.steps, `Apply ${recipe.name}`, {
      ...lookGroup(recipe),
      under: true,
    });
}

/** Takes the look off one photo. */
export function removeLook(photoId: string) {
  const { photos, removeGroup } = usePhotoStore.getState();
  const group = photos[photoId] && lookGroupOf(photos[photoId]);
  if (group) removeGroup(photoId, group.id);
}
