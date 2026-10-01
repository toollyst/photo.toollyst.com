import {
  defaultValues,
  hasHeavyLayer,
  materialize,
  type PresetStep,
} from '@photo/engine';
import { getTool, presets } from '@photo/engine-tools';
import { BookmarkIcon } from 'lucide-react';

import {
  toolOfRecipe,
  toolRecipe,
  type UserPreset,
} from '../../../features/presets';
import { SAMPLE_SECTIONS } from '../../../features/samples';

/** A recipe as Quick lists it: built in, or saved in this browser. */
export type Recipe = {
  id: string;
  name: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  steps: PresetStep[];
  mine?: boolean;
};

export type RecipeTab = { id: string; label: string; recipes: Recipe[] };

const builtIn: Recipe[] = presets.map((preset) => ({ ...preset }));
const byId = new Map(builtIn.map((recipe) => [recipe.id, recipe]));

const fromUser = (preset: UserPreset): Recipe => ({
  id: preset.id,
  name: preset.name,
  icon: BookmarkIcon,
  steps: preset.steps,
  mine: true,
});

/** Tabs by where the result goes, as in Samples, then the user's own. */
export function recipeTabs(userPresets: UserPreset[]): RecipeTab[] {
  const mine = userPresets.map(fromUser);
  const sections = SAMPLE_SECTIONS.map((section) => ({
    id: section.id,
    label: section.short,
    recipes: section.uses.flatMap((use) => byId.get(use.presetId) ?? []),
  }));
  const listed = new Set(sections.flatMap((s) => s.recipes.map((r) => r.id)));
  const rest = builtIn.filter((recipe) => !listed.has(recipe.id));
  return [
    {
      id: 'all',
      label: 'All',
      recipes: [...mine, ...sections.flatMap((s) => s.recipes), ...rest],
    },
    ...sections,
    ...(mine.length ? [{ id: 'mine', label: 'Mine', recipes: mine }] : []),
  ];
}

/** A tool put on from its tool page, as a recipe of its own. */
export function recipeOfTool(id: string | undefined): Recipe | undefined {
  const tool = toolOfRecipe(id);
  return tool
    ? { ...toolRecipe(tool), description: tool.description, icon: tool.icon }
    : undefined;
}

export const findRecipe = (
  id: string | undefined,
  userPresets: UserPreset[],
) =>
  id
    ? (byId.get(id) ??
      recipeOfTool(id) ??
      userPresets.filter((p) => p.id === id).map(fromUser)[0])
    : undefined;

/** Whether a recipe runs a model, which Quick never starts just for a preview. */
export const isHeavy = (steps: PresetStep[]) =>
  steps.some((step) => {
    const tool = getTool(step.toolId);
    return (
      !!tool &&
      hasHeavyLayer(
        materialize(tool, {
          toolId: tool.id,
          values: { ...defaultValues(tool), ...step.values },
        }),
      )
    );
  });

/** Results made ahead for recipes that run a model, from Samples. */
export const examplePreview = new Map(
  SAMPLE_SECTIONS.flatMap((section) =>
    section.uses.flatMap((use) =>
      use.example ? [[use.presetId, use.example.preview] as const] : [],
    ),
  ),
);
