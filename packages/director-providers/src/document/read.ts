import {
  type JsonObject,
  jsonResult,
  plainJsonSchema,
  type Tool,
  tool,
} from '@photo/director';
import { defaultValues, TOOL_CATEGORIES } from '@photo/engine';
import {
  getTool,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
} from '@photo/engine-tools';
import { z } from 'zod';

import { toolFields, toolInput } from '../schema';
import type { DocumentDeps } from './deps';
import {
  combinesPhotos,
  describePhoto,
  isHeavyTool,
  toolLine,
} from './describe';
import { PhotoId, photoOf } from './target';

const CATEGORIES = TOOL_CATEGORIES.map((category) => category.id) as [
  string,
  ...string[],
];

export function readTools(deps: DocumentDeps): Tool[] {
  return [
    tool({
      name: 'list_photos',
      title: 'Look at the open photos',
      description:
        'The photos open in the editor, in order: id, file name, size in pixels, how many layers each has, which one the person is editing, and whether it holds changes proposed and not yet accepted. Start here.',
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
        'What is done to one photo, as the Layers window shows it: canvas steps (crop, size), the layers bottom up (a tool, or a group: a layer holding text, shapes and images, or a recipe), export settings. Each step: id, tool, one-line summary; hidden/locked only when so. Ask for values only when you need them. No pixels: render_photo and check look.',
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
          tools: listedTools
            .filter((each) => !category || each.category === category)
            .map(toolLine),
          ...(category
            ? {}
            : {
                elements: layerMenu.flatMap((group) =>
                  group.items.map((item) => ({
                    toolId: item.toolId,
                    name: item.name,
                    group: group.label,
                    ...(item.values
                      ? { startsWith: item.values as JsonObject }
                      : {}),
                  })),
                ),
                readyMade: layerPresets.map((preset) => ({
                  presetId: preset.id,
                  name: preset.name,
                  what: preset.description,
                })),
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
        const defaults = defaultValues(found);
        const heavy = isHeavyTool(found);
        return jsonResult({
          ...toolLine(found),
          fields: plainJsonSchema(toolInput(found)),
          defaults: Object.fromEntries(
            Object.keys(toolFields(found)).map((key) => [key, defaults[key]]),
          ) as JsonObject,
          usuallyChanged: Object.keys(found.knobs ?? found.fields),
          combinesPhotos: combinesPhotos(found),
          ...(heavy
            ? {
                note: 'Finds the subject with a model that is downloaded the first time (about 5 MB) and takes a few seconds to run.',
              }
            : {}),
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
      run: async (_input, context) =>
        jsonResult({
          builtIn: presets.map((preset) => ({
            recipeId: preset.id,
            name: preset.name,
            what: preset.description,
            tools: preset.steps.map((step) => step.toolId),
          })),
          saved: deps.recipes(context).map((recipe) => ({
            recipeId: recipe.id,
            name: recipe.name,
            tools: recipe.steps.map((step) => step.toolId),
          })),
        }),
    }),
  ];
}
