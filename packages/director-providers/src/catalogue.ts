// The catalogue as an agent reads it: one view of the tools, elements,
// engine layers, ready-made layers and recipes, that list_tools, get_tool
// and list_recipes give as JSON and help gives as text. What the editor
// adds to @photo/engine-tools or the engine shows in both by itself.

import type { JsonObject } from '@photo/director';
import {
  type AnyTool,
  defaultValues,
  type FormValues,
  getLayerSpec,
  layerKindOf,
  layerSpecs,
  type PresetStep,
  TOOL_CATEGORIES,
} from '@photo/engine';
import { photoFields, stepsAreHeavy } from '@photo/engine-director';
import {
  layerMenu,
  layerPresets,
  listedTools,
  presets,
  toolZone,
} from '@photo/engine-tools';

import type { SavedRecipe } from './document/deps';
import { toolFields, toolInput } from './schema';

/** A tool in a line or two, for a list. */
export const toolLine = (tool: AnyTool): JsonObject => ({
  toolId: tool.id,
  name: tool.name,
  what: tool.description,
  category: tool.category,
  // Where its step goes: the canvas (crop, size), a layer, or the export.
  zone: toolZone(tool),
});

/** Whether a tool downloads and runs a model (subject cutout) the first time. */
export const isHeavyTool = (tool: AnyTool) =>
  stepsAreHeavy([{ toolId: tool.id }]);

/** The other photos a step of this tool starts filled with. */
export const combinesPhotos = (tool: AnyTool) => photoFields(tool).length > 0;

/** What a tool that runs a model takes. */
export const MODEL_NOTE =
  'Finds the subject with a model downloaded the first time (about 5 MB), and takes a few seconds.';

/** The tools listed, of one category or all. */
export const catalogueTools = (category?: string | null) =>
  listedTools.filter((each) => !category || each.category === category);

/** The categories that have tools, with them. */
export const toolCategories = () =>
  TOOL_CATEGORIES.flatMap((category) => {
    const tools = catalogueTools(category.id);
    return tools.length ? [{ ...category, tools }] : [];
  });

/** An element as the Add layer menu has it: a tool id and the values it starts with. */
export type ElementEntry = {
  toolId: string;
  name: string;
  values?: FormValues;
};

/** The elements, in the Add layer menu's groups. */
export const elementGroups = (): { label: string; items: ElementEntry[] }[] =>
  layerMenu.map((group) => ({
    label: group.label,
    items: group.items.map((item) => ({
      toolId: item.toolId,
      name: item.name,
      ...(item.values ? { values: item.values } : {}),
    })),
  }));

/** Every engine layer: each is an element too (`layer:<kind>`). */
export const engineLayers = () =>
  Object.keys(layerSpecs).map((kind) => {
    const spec = getLayerSpec(kind);
    return {
      kind,
      label: spec?.label ?? kind,
      description: spec?.description ?? '',
    };
  });

/** The ready-made layers: one layer already holding text, shapes and fills. */
export const readyMadeLayers = () =>
  layerPresets.map((preset) => ({
    presetId: preset.id,
    name: preset.name,
    what: preset.description,
    ...(preset.values ? { values: preset.values } : {}),
    items: preset.items,
  }));

/** A recipe, built in or saved by this person. */
export type RecipeEntry = {
  recipeId: string;
  name: string;
  /** What it gives; saved ones say nothing. */
  what?: string;
  steps: PresetStep[];
  builtIn: boolean;
};

/** The built-in recipes, then the ones this person saved. */
export const recipeEntries = (
  saved: readonly Pick<SavedRecipe, 'id' | 'name' | 'steps'>[],
): RecipeEntry[] => [
  ...presets.map((preset) => ({
    recipeId: preset.id,
    name: preset.name,
    what: preset.description,
    steps: preset.steps,
    builtIn: true,
  })),
  ...saved.map((recipe) => ({
    recipeId: recipe.id,
    name: recipe.name,
    steps: recipe.steps,
    builtIn: false,
  })),
];

/** One tool or element in full: what get_tool and help say of it. */
export function toolDetail(found: AnyTool) {
  const defaults = defaultValues(found);
  return {
    tool: found,
    /** The engine layer's kind, for an element. */
    kind: layerKindOf(found.id),
    zone: toolZone(found),
    /** Its fields as an agent sets them. */
    input: toolInput(found),
    /** The default of each field an agent sets. */
    defaults: Object.fromEntries(
      Object.keys(toolFields(found)).map((key) => [key, defaults[key]]),
    ) as JsonObject,
    /** The fields people usually change, when the tool says. */
    knobs: found.knobs ? Object.keys(found.knobs) : null,
    combinesPhotos: combinesPhotos(found),
    heavy: isHeavyTool(found),
    /** What it adds with it, in one group. */
    companions: (found.companions?.() ?? []).map((step) => step.toolId),
    layers: found.layers.map(({ id, kind }) => ({ id, kind })),
  };
}
