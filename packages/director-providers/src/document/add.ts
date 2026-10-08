// Adding to a photo: a tool of the catalogue, an element on a layer, a
// ready-made layer, a recipe. Each goes on top unless told where, as an
// agent means it.

import { type Tool, tool } from '@photo/director';
import { type FormValues, layerKindOf } from '@photo/engine';
import {
  addBoard,
  addLayer,
  applySteps,
  insertionIndex,
  insertStep,
  type PhotoDocument,
} from '@photo/engine-director';
import { getLayerPreset, layerMenu, presets } from '@photo/engine-tools';
import { z } from 'zod';

import type { Editing, RecipeBook } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, unselected } from './target';
import { checked, toolOf, Values } from './values';

const LayerId = z.string().min(1).nullable();

/** The photo with a layer (a board) selected: what is added goes on it. */
function onLayer(photo: PhotoDocument, layerId: string): PhotoDocument {
  if (!photo.groups[layerId]?.board) {
    throw new Error(
      `The photo has no layer ${layerId}. get_photo shows its layers (groups of kind "layer").`,
    );
  }
  return { ...photo, selection: { kind: 'group', groupId: layerId } };
}

export function addTools(deps: Editing & Pick<RecipeBook, 'recipes'>): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'add_tool',
      title: 'Add a tool to a photo',
      description:
        'Adds a tool from the catalogue (list_tools) as a step of a photo, with the values given and defaults for the rest. Crop, size and rotation go to the canvas, formats and file size to the export; everything else on top of the layers, or on the layer given, where it changes only what is on that layer. Returns its stepId and what changed.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          toolId: z
            .string()
            .min(1)
            .describe('Id of the tool, from list_tools (not an element).'),
          values: Values,
          layerId: LayerId.optional().describe(
            'groupId of the layer to put it on, from get_photo; left out or null for the whole picture.',
          ),
        })
        .describe('The tool and how it is set.'),
      run: async ({ photoId, toolId, values, layerId }, context) => {
        const found = toolOf(toolId);
        if (layerKindOf(toolId)) {
          throw new Error(
            `${found.name} is an element: add it with add_layer.`,
          );
        }
        const given = checked(found, values);
        return edit(
          context,
          photoId,
          (photo, others) => {
            if (layerId) {
              return addLayer(
                onLayer(photo, layerId),
                { toolId, values: given, name: found.name },
                others,
              );
            }
            const top = unselected(photo);
            return insertStep(top, {
              toolId,
              index: insertionIndex(top),
              values: given,
              others,
            });
          },
          added,
        );
      },
    }),
    tool({
      name: 'add_layer',
      title: 'Add an element on a layer',
      description:
        'Adds an element (list_tools: text, a shape, a fill, an image, an adjustment …) by hand, as in Photoshop. Text, shapes, fills and images go on a layer: the one given, or a new one of their own. Adjustments and effects change everything under them unless put on a layer. "layer:board" adds an empty layer. Returns its stepId, its layerId and what changed.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          toolId: z
            .string()
            .min(1)
            .describe('Id of the element, from list_tools: "layer:text" …'),
          values: Values,
          layerId: LayerId.describe(
            'groupId of the layer to put it on, from get_photo; null for a new layer (or, for an adjustment, the whole picture).',
          ),
        })
        .describe('The element, how it is set and where it goes.'),
      run: async ({ photoId, toolId, values, layerId }, context) => {
        const found = toolOf(toolId);
        if (!layerKindOf(toolId)) {
          throw new Error(`${found.name} is a tool: add it with add_tool.`);
        }
        const given = checked(found, values);
        // Named as the menu names what it is: a star is a Star, not the
        // first shape in the menu. An entry whose values differ is not it;
        // the one sharing the most is.
        const shared = (entry: { values?: FormValues }) => {
          let count = 0;
          for (const [key, value] of Object.entries(entry.values ?? {})) {
            if (!(key in given)) continue;
            if (given[key] !== value) return -1;
            count += 1;
          }
          return count;
        };
        const item = layerMenu
          .flatMap((group) => group.items)
          .filter((each) => each.toolId === toolId && shared(each) > 0)
          .sort((a, b) => shared(b) - shared(a))[0];
        return edit(
          context,
          photoId,
          (photo, others) => {
            return addLayer(
              layerId ? onLayer(photo, layerId) : unselected(photo),
              { toolId, values: given, name: item?.name ?? found.name },
              others,
            );
          },
          added,
        );
      },
    }),
    tool({
      name: 'add_ready_made',
      title: 'Add a ready-made layer',
      description:
        'Adds a ready-made layer (list_tools: a sale badge, a caption bar, a watermark …) on top: one layer already holding text, shapes and fills. Everything on it can be changed afterwards with set_values. Returns its layerId and what it added.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          presetId: z
            .string()
            .min(1)
            .describe('Id of the ready-made layer, from list_tools.'),
        })
        .describe('Which ready-made layer.'),
      run: async ({ photoId, presetId }, context) => {
        const preset = getLayerPreset(presetId);
        if (!preset) {
          throw new Error(
            `There is no ready-made layer "${presetId}". list_tools lists them.`,
          );
        }
        return edit(
          context,
          photoId,
          (photo, others) =>
            addBoard(unselected(photo), {
              name: preset.name,
              values: preset.values,
              contents: preset.items,
              others,
            }),
          (after, made) => ({
            layerId:
              after.steps.find((each) => each.id === made.result)?.groupId ??
              null,
          }),
        );
      },
    }),
    tool({
      name: 'apply_recipe',
      title: 'Apply a recipe',
      description:
        'Applies a recipe (list_recipes) to a photo: its tools go on as one group, each still changeable with set_values. Returns its groupId and the steps it added.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          recipeId: z
            .string()
            .min(1)
            .describe('Id of the recipe, from list_recipes.'),
        })
        .describe('Which recipe.'),
      run: async ({ photoId, recipeId }, context) => {
        const builtIn = presets.find((each) => each.id === recipeId);
        const recipe =
          builtIn ?? deps.recipes(context).find((each) => each.id === recipeId);
        if (!recipe) {
          throw new Error(
            `There is no recipe "${recipeId}". list_recipes lists them.`,
          );
        }
        return edit(
          context,
          photoId,
          (photo, others) =>
            applySteps(unselected(photo), {
              steps: recipe.steps,
              label: `Apply ${recipe.name}`,
              group: {
                name: recipe.name,
                ...(builtIn ? { presetId: recipe.id } : {}),
              },
              others,
            }),
          // The group the edit made, as it chose it: a recipe of layers
          // only holds no step of its own, so the settled selection is not it.
          (after, { selection }) => ({
            groupId:
              selection.kind === 'group' && after.groups[selection.groupId]
                ? selection.groupId
                : null,
          }),
        );
      },
    }),
  ];
}
