import {
  type AnyTool,
  defaultValues,
  type FormValues,
  fieldSpec,
  isLookOnly,
  type Knob,
  type Knobs,
  materialize,
  type PresetStep,
  valuesOf,
} from '@photo/engine';
import { getTool, withCompanions } from '@photo/engine-tools';

import {
  inGroup,
  type Photo,
  type Step,
  usePhotoStore,
} from '../../../entities/photo';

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

const TOOL_RECIPE = 'tool:';

/**
 * A tool as a one-step Quick recipe, e.g. from its tool page: its inputs are
 * pinned (`knobs`, or every field when it names none).
 */
export function toolRecipe(tool: AnyTool) {
  return {
    id: `${TOOL_RECIPE}${tool.id}`,
    name: tool.name,
    steps: [
      {
        toolId: tool.id,
        knobs:
          (tool.knobs as Knobs | undefined) ??
          Object.fromEntries(
            Object.keys(tool.fields).map((key): [string, Knob] => [key, {}]),
          ),
      },
    ],
  } satisfies Applicable;
}

/** The tool a `toolRecipe` id stands for. */
export const toolOfRecipe = (recipeId: string | undefined) =>
  recipeId?.startsWith(TOOL_RECIPE)
    ? getTool(recipeId.slice(TOOL_RECIPE.length))
    : undefined;

/**
 * Whether a recipe picks other photos (a collage, a PDF). It stays on the
 * photo that has it: on every photo it would make one collage each.
 */
export const combinesPhotos = (steps: PresetStep[]) =>
  steps.some((step) => {
    const tool = getTool(step.toolId);
    return (
      !!tool &&
      Object.keys(tool.fields).some(
        (key) => fieldSpec(tool, key).type === 'photos',
      )
    );
  });

export const quickGroupOf = (photo: Photo) =>
  Object.values(photo.groups).find((group) => group.quick);

/** The steps of a photo's Quick recipe, in order. */
export function quickStepsOf(photo: Photo): Step[] {
  const group = quickGroupOf(photo);
  return group
    ? photo.steps.filter((step) => inGroup(photo.groups, step, group.id))
    : [];
}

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

/**
 * Whether a photo's Quick recipe is set apart from how the recipe comes: a
 * pinned setting moved, or Strength below full.
 */
export function quickRecipeChanged(photo: Photo, recipe: Applicable) {
  const group = quickGroupOf(photo);
  if (!group) return false;
  if ((group.strength ?? 100) !== 100) return true;
  return quickStepsOf(photo).some((step, index) => {
    const tool = getTool(step.toolId);
    // Applied steps include each tool's companions, so compare with those.
    const base = withCompanions(recipe.steps)[index];
    if (!tool || !step.knobs || base?.toolId !== step.toolId) return false;
    const now = valuesOf(tool, step);
    const was = valuesOf(tool, { toolId: tool.id, values: base.values ?? {} });
    return Object.keys(step.knobs).some(
      (key) =>
        fieldSpec(tool, key).type !== 'photos' &&
        JSON.stringify(now[key]) !== JSON.stringify(was[key]),
    );
  });
}

/** Sets the Strength of the Quick recipe on every photo wearing it. */
export function setQuickStrength(recipeId: string, strength: number) {
  const { order, photos, setGroupStrength } = usePhotoStore.getState();
  for (const photoId of order) {
    const group = photos[photoId] && quickGroupOf(photos[photoId]);
    if (group?.presetId === recipeId) {
      setGroupStrength(photoId, group.id, strength);
    }
  }
}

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
 * the step's place in the recipe. Only the settings in `changes` move, so
 * each photo keeps its own frame or box. `adjust` may add to a photo's new
 * values, e.g. a box for text that is now placed by hand.
 */
export function editQuickStep(
  recipeId: string,
  offset: number,
  changes: FormValues,
  adjust: (photo: Photo, step: Step, values: FormValues) => FormValues = (
    _photo,
    _step,
    values,
  ) => values,
) {
  const { order, photos, updateStepValues } = usePhotoStore.getState();
  for (const photoId of order) {
    const photo = photos[photoId];
    if (!photo || quickGroupOf(photo)?.presetId !== recipeId) continue;
    const step = quickStepsOf(photo)[offset];
    if (!step) continue;
    const values = { ...step.values, ...changes };
    updateStepValues(photoId, step.id, adjust(photo, step, values));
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
    }));
    if (combinesPhotos(steps)) return;
    // A copy of the recipe as it is: its layers, pins and strength.
    const { cloneGroup } = usePhotoStore.getState();
    for (const id of added) {
      if (state.photos[id] && !quickGroupOf(state.photos[id])) {
        cloneGroup(wearing.id, group.id, id);
      }
    }
  });
}
