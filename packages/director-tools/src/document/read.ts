import {
  type JsonObject,
  jsonResult,
  plainJsonSchema,
  type Tool,
  tool,
} from '@photo/director-mcp';
import { TOOL_CATEGORIES } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import {
  catalogueTools,
  elementGroups,
  MODEL_NOTE,
  readyMadeLayers,
  recipeEntries,
  toolDetail,
  toolLine,
} from '../catalogue';
import type { PhotoAccess, RecipeBook } from './deps';
import { describePhoto } from './describe';
import { PhotoId, photoOf } from './target';

const CATEGORIES = TOOL_CATEGORIES.map((category) => category.id) as [
  string,
  ...string[],
];

export function readTools(
  deps: PhotoAccess & Pick<RecipeBook, 'recipes'>,
): Tool[] {
  return [
    tool({
      name: 'list_photos',
      title: 'Look at the open photos',
      description:
        'The open photos in order: id, file name, size in pixels, how many steps each has, which one the person is editing, and whether it holds changes proposed and not accepted yet. Start here.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const { photos, activeId } = deps.photos(context);
        return jsonResult({
          editing: activeId,
          photos: photos.map((photo) => ({
            photoId: photo.id,
            name: photo.name,
            width: photo.width,
            height: photo.height,
            steps: photo.document.steps.length,
            proposed: photo.proposed,
          })),
        });
      },
    }),
    tool({
      name: 'get_photo',
      title: 'Look at a photo’s layers',
      description:
        'One photo’s steps as the Layers window shows them: canvas steps (crop, size), the layers bottom up (a tool, or a group: a layer of text, shapes and images, or a recipe), export settings. A line each: id, tool, summary; hidden or locked when so. Ask for values only when needed. No pixels.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          detail: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'null: a line per step. "layers": also the values that differ from defaults. A stepId or groupId: that one with every value.',
            ),
        })
        .describe('Which photo, and how much of it.'),
      run: async ({ photoId, detail }, context) =>
        jsonResult(
          describePhoto(
            photoOf(deps, context, photoId).photo,
            detail === null || detail === 'summary'
              ? 'summary'
              : detail === 'layers'
                ? 'layers'
                : { id: detail },
          ),
        ),
    }),
    tool({
      name: 'list_tools',
      title: 'List what can be added',
      description:
        'The catalogue: tools (crop, resize, adjust, effects, convert …) with a line on what each does; elements to put on a layer (text, shapes, fills, images, adjustments), added with add_layer; and ready-made layers (a sale badge, a caption bar …), added with add_ready_made. get_tool gives a tool’s fields.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          category: z
            .enum(CATEGORIES)
            .nullable()
            .describe(
              `Only tools of this category (${TOOL_CATEGORIES.map((c) => `${c.id}: ${c.label}`).join(', ')}); null for all.`,
            ),
        })
        .describe('What to list.'),
      run: async ({ category }) =>
        jsonResult({
          tools: catalogueTools(category).map(toolLine),
          ...(category
            ? {}
            : {
                elements: elementGroups().flatMap((group) =>
                  group.items.map((item) => ({
                    toolId: item.toolId,
                    name: item.name,
                    group: group.label,
                    ...(item.values
                      ? { startsWith: item.values as JsonObject }
                      : {}),
                  })),
                ),
                readyMade: readyMadeLayers().map(
                  ({ presetId, name, what }) => ({ presetId, name, what }),
                ),
              }),
        }),
    }),
    tool({
      name: 'get_tool',
      title: 'Look at a tool’s fields',
      description:
        'One tool or element in full: what it does, where its step goes, the JSON Schema of its fields (what add_tool, add_layer and set_values take as `values`), the default of each field, and the few fields people usually change. Says when it combines other open photos, and when it runs a model that is downloaded the first time.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          toolId: z
            .string()
            .min(1)
            .describe('Id of the tool or element, from list_tools.'),
        })
        .describe('Which tool.'),
      run: async ({ toolId }) => {
        const found = getTool(toolId);
        if (!found) {
          throw new Error(
            `There is no tool "${toolId}". list_tools lists them.`,
          );
        }
        const detail = toolDetail(found);
        return jsonResult({
          ...toolLine(found),
          fields: plainJsonSchema(detail.input),
          defaults: detail.defaults,
          usuallyChanged: detail.knobs ?? Object.keys(found.fields),
          combinesPhotos: detail.combinesPhotos,
          ...(detail.heavy ? { note: MODEL_NOTE } : {}),
        });
      },
    }),
    tool({
      name: 'list_recipes',
      title: 'List the recipes',
      description:
        'Recipes: several tools applied in one go for a use (an Instagram post, a product photo, a film look). Built-in ones and the ones this person saved, each with its id, name, what it gives and the tools it applies. apply_recipe puts one on a photo.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const entries = recipeEntries(deps.recipes(context));
        return jsonResult({
          builtIn: entries
            .filter((recipe) => recipe.builtIn)
            .map(({ recipeId, name, what = '', steps }) => ({
              recipeId,
              name,
              what,
              tools: steps.map((step) => step.toolId),
            })),
          saved: entries
            .filter((recipe) => !recipe.builtIn)
            .map(({ recipeId, name, steps }) => ({
              recipeId,
              name,
              tools: steps.map((step) => step.toolId),
            })),
        });
      },
    }),
  ];
}
