// Making recipes (docs/agent-parity.md P3): saving a photo's layers as one,
// as "Save as recipe" does, renaming or removing a saved one, and its link.
// A recipe is new, not a change to a photo, so saving it is not proposed:
// the window saves it and says so.

import { jsonResult, type Tool, tool } from '@photo/director';
import { recipeSteps } from '@photo/engine-director';
import { presets } from '@photo/engine-tools';
import { z } from 'zod';

import type { PhotoAccess, RecipeBook } from './deps';
import { PhotoId, photoOf } from './target';

const RecipeId = z
  .string()
  .min(1)
  .describe('Id of a recipe, from list_recipes.');

export function recipeTools(deps: PhotoAccess & RecipeBook): Tool[] {
  const saved = (context: Parameters<RecipeBook['recipes']>[0], id: string) => {
    const recipe = deps.recipes(context).find((each) => each.id === id);
    if (recipe) return recipe;
    throw new Error(
      presets.some((preset) => preset.id === id)
        ? `${id} is a built-in recipe; only saved ones change.`
        : `There is no saved recipe ${id}. list_recipes lists them.`,
    );
  };

  return [
    tool({
      name: 'save_recipe',
      title: 'Save layers as a recipe',
      description:
        'Saves a photo’s layers as a recipe the person can put on any photo (Recipes in the Tools window, and Quick), as "Save as recipe" does: every step that is on, or only the steps and groups named. Hidden steps are left out; layers keep their names. Returns the new recipe’s id. The person is told it was saved.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          name: z
            .string()
            .min(1)
            .max(80)
            .describe('The recipe’s name, as the person will read it.'),
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(1)
            .nullable()
            .describe(
              'Only these steps and groups; null for every step that is on.',
            ),
        })
        .describe('Which photo’s layers, and the name.'),
      run: async ({ photoId, name, ids }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const steps = recipeSteps(photo.document, ids ?? undefined);
        if (!steps.length) {
          throw new Error(
            ids
              ? 'None of those steps is on the photo, or all are hidden.'
              : 'The photo has no layers to save.',
          );
        }
        const recipe = await deps.saveRecipe(context, name, steps);
        return jsonResult({
          recipeId: recipe.id,
          name: recipe.name,
          tools: recipe.steps.map((step) => step.toolId),
        });
      },
    }),
    tool({
      name: 'recipe',
      title: 'Rename or remove a saved recipe',
      description:
        'Renames a recipe the person saved, or removes it. Built-in recipes don’t change. Only with permission to change things directly.',
      scope: 'write',
      readOnly: false,
      destructive: true,
      input: z
        .object({
          recipeId: RecipeId,
          action: z.enum(['rename', 'remove']).describe('What to do.'),
          name: z
            .string()
            .min(1)
            .max(80)
            .nullable()
            .describe('For rename: the new name. Otherwise null.'),
        })
        .describe('The recipe, and what to do.'),
      run: async ({ recipeId, action, name }, context) => {
        const recipe = saved(context, recipeId);
        if (action === 'rename') {
          if (!name) throw new Error('Give the new name.');
          await deps.renameRecipe(context, recipe.id, name);
          return jsonResult({ recipeId: recipe.id, name });
        }
        await deps.removeRecipe(context, recipe.id);
        return jsonResult({ removed: recipe.id, name: recipe.name });
      },
    }),
    tool({
      name: 'recipe_link',
      title: 'Get a recipe’s link',
      description:
        'A web link that gives a recipe to whoever opens it, with nothing uploaded: the recipe travels in the link itself. Works for saved and built-in recipes.',
      scope: 'read',
      readOnly: true,
      input: z.object({ recipeId: RecipeId }).describe('Which recipe.'),
      run: async ({ recipeId }, context) => {
        const recipe =
          deps.recipes(context).find((each) => each.id === recipeId) ??
          presets.find((preset) => preset.id === recipeId);
        if (!recipe) {
          throw new Error(
            `There is no recipe ${recipeId}. list_recipes lists them.`,
          );
        }
        const link = await deps.recipeLink(context, {
          name: recipe.name,
          steps: recipe.steps,
        });
        return jsonResult({ recipeId, name: recipe.name, link });
      },
    }),
  ];
}
