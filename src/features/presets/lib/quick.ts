import type { FormValues, PresetStep } from '@photo/engine';

import { type Photo, type Step, usePhotoStore } from '@/src/entities/photo';

/*
 * Quick view puts one recipe on every open photo, as a group flagged
 * `quick`. Picking another recipe replaces that group; steps added in Pro
 * stay. A pinned setting changed in Quick changes it on every photo.
 */

type Applicable = { id: string; name: string; steps: PresetStep[] };

export const quickGroupOf = (photo: Photo) =>
  Object.values(photo.groups).find((group) => group.quick);

/** The steps of a photo's Quick recipe, in order. */
export function quickStepsOf(photo: Photo): Step[] {
  const group = quickGroupOf(photo);
  return group ? photo.steps.filter((step) => step.groupId === group.id) : [];
}

const quickGroup = (recipe: Applicable) => ({
  group: { name: recipe.name, presetId: recipe.id, quick: true },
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

/** Takes the Quick recipe off every photo. */
export function removeQuickRecipe() {
  const { order, photos, removeGroup } = usePhotoStore.getState();
  for (const photoId of order) {
    const photo = photos[photoId];
    const group = photo && quickGroupOf(photo);
    if (group) removeGroup(photoId, group.id);
  }
}

/**
 * Changes one step of the Quick recipe on every photo wearing it. `offset` is
 * the step's place in the recipe.
 */
export function editQuickStep(
  recipeId: string,
  offset: number,
  values: FormValues,
) {
  const { order, photos, updateStepValues } = usePhotoStore.getState();
  for (const photoId of order) {
    const photo = photos[photoId];
    if (!photo || quickGroupOf(photo)?.presetId !== recipeId) continue;
    const step = quickStepsOf(photo)[offset];
    if (step) updateStepValues(photoId, step.id, values);
  }
}

/**
 * Photos opened later get the recipe the others wear, as it is set now.
 * `enabled` says whether Quick view is on. Returns a stop function.
 */
export function startQuickSync(enabled: () => boolean) {
  let known = new Set(usePhotoStore.getState().order);
  return usePhotoStore.subscribe((state) => {
    const added = state.order.filter((id) => !known.has(id));
    known = new Set(state.order);
    if (!added.length || !enabled()) return;
    const wearing = state.order
      .map((id) => state.photos[id])
      .find(
        (photo) => photo && !added.includes(photo.id) && quickGroupOf(photo),
      );
    const group = wearing && quickGroupOf(wearing);
    if (!wearing || !group?.presetId) return;
    const steps: PresetStep[] = quickStepsOf(wearing).map((step) => ({
      toolId: step.toolId,
      values: step.values,
      ...(step.knobs ? { knobs: step.knobs } : {}),
    }));
    const fresh = added.filter(
      (id) => state.photos[id] && !quickGroupOf(state.photos[id]),
    );
    applyQuickRecipe({ id: group.presetId, name: group.name, steps }, fresh);
  });
}
