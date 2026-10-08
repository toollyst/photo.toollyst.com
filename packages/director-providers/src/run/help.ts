// The lookup (docs/desktop-strategy.md §1, item 2): a short list of tools
// is enough to start, and everything else is asked for when needed, in
// short exact text. The methods come from the server's own registry, the
// catalogue from @photo/engine-tools and the engine, so whatever is added
// to either is found here without a word changed.

import {
  type JsonObject,
  type Tool,
  type ToolContext,
  textResult,
  tool,
} from '@photo/director';
import {
  type AnyTool,
  defaultValues,
  getLayerSpec,
  layerKindOf,
  layerSpecs,
  TOOL_CATEGORIES,
} from '@photo/engine';
import {
  getLayerPreset,
  getTool,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
  toolZone,
} from '@photo/engine-tools';
import { z } from 'zod';

import { combinesPhotos, isHeavyTool } from '../document/describe';
import { toolFields, toolInput } from '../schema';
import { camel, formLines, methodHelp, scriptTools, sdkIndex } from './sdk';

/** The most a search says at once. */
const MOST = 30;

const ZONE_WORDS = {
  canvas:
    'changes the canvas (crop, size, turn): it goes first, whatever is added after',
  layer: 'a layer',
  export: 'an export setting: it goes last',
};

/** A tool or element of the catalogue, with the fields it takes. */
function catalogHelp(found: AnyTool): string {
  const kind = layerKindOf(found.id);
  const fields = Object.keys(toolFields(found));
  const defaults = defaultValues(found);
  const lines = [
    `${found.id} — ${found.name}${kind ? ' (an element)' : ` (${found.category})`}: ${found.description}`,
    kind
      ? `Add: photo.addLayer({ toolId: "${found.id}", values, layerId }). It is ${ZONE_WORDS[toolZone(found)]}.`
      : `Add: photo.addTool({ toolId: "${found.id}", values }). It is ${ZONE_WORDS[toolZone(found)]}.`,
    'Change: photo.setValues({ stepId, values, props }).',
    fields.length
      ? 'values (left out: the default after = when added, as it was when set):'
      : 'It has no values to set.',
    ...formLines(
      toolInput(found),
      Object.fromEntries(fields.map((key) => [key, defaults[key]])),
    ),
  ];
  const knobs = Object.keys(found.knobs ?? {});
  if (knobs.length && !kind)
    lines.push(`Usually changed: ${knobs.join(', ')}.`);
  if (!kind) {
    lines.push(
      `Its engine layers, for setValues props "<layer>.<prop>": ${found.layers.map((layer) => `${layer.id} (help("layer:${layer.kind}"))`).join(', ')}.`,
    );
  }
  if (combinesPhotos(found)) {
    lines.push(
      'It brings in other open photos: its photos field starts with the others, in order.',
    );
  }
  if (isHeavyTool(found)) {
    lines.push(
      'It finds the subject with a model downloaded the first time (about 5 MB), and takes a few seconds.',
    );
  }
  const companions = found.companions?.() ?? [];
  if (companions.length) {
    lines.push(
      `It adds with it, in one group: ${companions.map((step) => step.toolId).join(', ')} (each changed on its own).`,
    );
  }
  return lines.join('\n');
}

/** The tools of the catalogue, by category: ids and names. */
function toolsHelp(): string {
  return [
    'Tools, by category (help("<category>") for what each does; help("<toolId>") for its fields). Add one with photo.addTool({ toolId, values }).',
    ...TOOL_CATEGORIES.flatMap((category) => {
      const inIt = listedTools.filter((each) => each.category === category.id);
      return inIt.length
        ? [
            `${category.id}: ${inIt.map((each) => `${each.id} (${each.name})`).join(', ')}`,
          ]
        : [];
    }),
  ].join('\n');
}

function categoryHelp(id: string): string {
  const category = TOOL_CATEGORIES.find((each) => each.id === id);
  return [
    `${category?.label ?? id} tools (help("<toolId>") for the fields):`,
    ...listedTools
      .filter((each) => each.category === id)
      .map((each) => `  ${each.id} — ${each.description}`),
  ].join('\n');
}

function elementsHelp(): string {
  return [
    'Elements, as the Add layer menu has them: photo.addLayer({ toolId, values, layerId }). Text, images, shapes and fills go on a layer of their own (or layerId’s); adjustments change everything under them. help("<toolId>") for the fields.',
    ...layerMenu.map(
      (group) =>
        `${group.label}: ${group.items
          .map(
            (item) =>
              `${item.name} = ${item.toolId}${item.values ? ` ${JSON.stringify(item.values)}` : ''}`,
          )
          .join(', ')}`,
    ),
    'Every engine layer is an element too: help("layers").',
  ].join('\n');
}

function layersHelp(): string {
  return [
    'Every engine layer, as an element with all its props as values (help("layer:<kind>") for them). Opacity, blend and mask come with every layer that draws.',
    ...Object.keys(layerSpecs).map((kind) => {
      const spec = getLayerSpec(kind);
      return `  layer:${kind} — ${spec?.label}: ${spec?.description ?? ''}`;
    }),
  ].join('\n');
}

function readyMadeHelp(): string {
  return [
    'Ready-made layers: one layer already holding text, shapes and fills, each changed on its own after. photo.addReadyMade({ presetId }).',
    ...layerPresets.map(
      (preset) => `  ${preset.id} — ${preset.name}: ${preset.description}`,
    ),
  ].join('\n');
}

/** The person's saved recipes, as list_recipes gives them. */
async function savedRecipes(context: ToolContext) {
  const listed = await context.call('list_recipes', {});
  const saved = (listed.structuredContent as JsonObject | undefined)?.saved;
  return Array.isArray(saved)
    ? (saved as { recipeId: string; name: string; tools: string[] }[])
    : [];
}

async function recipesHelp(context: ToolContext): Promise<string> {
  const saved = await savedRecipes(context);
  return [
    'Recipes: several tools for a use, applied as one group. photo.applyRecipe({ recipeId }); help("<recipeId>") for its steps.',
    ...presets.map(
      (preset) => `  ${preset.id} — ${preset.name}: ${preset.description}`,
    ),
    ...(saved.length
      ? [
          'Saved by this person:',
          ...saved.map(
            (recipe) =>
              `  ${recipe.recipeId} — ${recipe.name}: ${recipe.tools.join(', ')}`,
          ),
        ]
      : []),
  ].join('\n');
}

const stepsText = (
  steps: { toolId: string; values?: Record<string, unknown> }[],
) =>
  steps.map(
    (step) =>
      `  ${step.toolId}${step.values && Object.keys(step.values).length ? ` ${JSON.stringify(step.values)}` : ''}`,
  );

/** Lowercase words of a topic, for a search. */
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9:]+/)
    .filter((word) => word.length > 1);

/** Everything a topic can name, a line each, for a search. */
function searchable(tools: readonly Tool[]): { line: string; text: string }[] {
  return [
    ...scriptTools(tools).map((each) => ({
      line: `method photo.${camel(each.name)} — ${each.title}`,
      text: `${each.name} ${camel(each.name)} ${each.title} ${each.description}`,
    })),
    ...[...listedTools].map((each) => ({
      line: `tool ${each.id} — ${each.name}: ${each.description}`,
      text: `${each.id} ${each.name} ${each.description} ${(each.keywords ?? []).join(' ')} ${each.category}`,
    })),
    ...Object.keys(layerSpecs).map((kind) => {
      const spec = getLayerSpec(kind);
      return {
        line: `element layer:${kind} — ${spec?.label}: ${spec?.description ?? ''}`,
        text: `layer:${kind} ${kind} ${spec?.label} ${spec?.description}`,
      };
    }),
    ...layerPresets.map((preset) => ({
      line: `ready-made ${preset.id} — ${preset.name}: ${preset.description}`,
      text: `${preset.id} ${preset.name} ${preset.description}`,
    })),
    ...presets.map((preset) => ({
      line: `recipe ${preset.id} — ${preset.name}: ${preset.description}`,
      text: `${preset.id} ${preset.name} ${preset.description} ${preset.steps.map((step) => step.toolId).join(' ')}`,
    })),
  ];
}

/** What a topic names: a method, a part of the catalogue, or a search. */
async function topicHelp(
  topic: string | null,
  context: ToolContext,
): Promise<string> {
  const tools = context.tools();
  const asked = topic?.trim() ?? '';
  if (!asked) return sdkIndex(tools);
  const key = asked.toLowerCase();

  const method = scriptTools(tools).find(
    (each) => each.name === asked || camel(each.name) === asked,
  );
  if (method) {
    // A method may share its name with an element (transform).
    return getLayerSpec(key)
      ? `${methodHelp(method)}\nAlso the element: help("layer:${key}").`
      : methodHelp(method);
  }

  switch (key.replace(/[\s_]+/g, '-')) {
    case 'tools':
    case 'catalogue':
    case 'catalog':
      return toolsHelp();
    case 'elements':
      return elementsHelp();
    case 'layers':
    case 'kinds':
      return layersHelp();
    case 'ready-made':
    case 'ready-mades':
    case 'readymade':
      return readyMadeHelp();
    case 'recipes':
      return recipesHelp(context);
  }
  if (TOOL_CATEGORIES.some((category) => category.id === key)) {
    return categoryHelp(key);
  }

  const found =
    getTool(asked) ?? (getLayerSpec(key) && getTool(`layer:${key}`));
  if (found) {
    const kind = layerKindOf(found.id);
    const using = kind
      ? [...listedTools].filter((each) =>
          each.layers.some((layer) => layer.kind === kind),
        )
      : [];
    return [
      catalogHelp(found),
      ...(using.length
        ? [`Tools built on it: ${using.map((each) => each.id).join(', ')}.`]
        : []),
    ].join('\n');
  }

  // A recipe and a ready-made layer may share an id: both are said.
  const recipe = presets.find((each) => each.id === asked);
  const readyMade = getLayerPreset(asked);
  if (recipe || readyMade) {
    return [
      ...(recipe
        ? [
            `Recipe ${recipe.id} — ${recipe.name}: ${recipe.description}`,
            `photo.applyRecipe({ recipeId: "${recipe.id}" }) adds, as one group:`,
            ...stepsText(recipe.steps),
          ]
        : []),
      ...(readyMade
        ? [
            `Ready-made layer ${readyMade.id} — ${readyMade.name}: ${readyMade.description}`,
            `photo.addReadyMade({ presetId: "${readyMade.id}" }) adds one layer holding, bottom first:`,
            ...stepsText(readyMade.items),
          ]
        : []),
    ].join('\n');
  }

  const words = wordsOf(asked);
  const scored = searchable(tools)
    .map((entry) => {
      const text = entry.text.toLowerCase();
      return {
        entry,
        score: words.filter((word) => text.includes(word)).length,
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) {
    return `Nothing is called or about "${asked}". help() lists the methods and the topics.`;
  }
  return [
    `For "${asked}" (help("<id or method>") for one in full):`,
    ...scored.slice(0, MOST).map(({ entry }) => `  ${entry.line}`),
    ...(scored.length > MOST ? [`  … ${scored.length - MOST} more`] : []),
  ].join('\n');
}

/** The `help` tool: everything else, asked for when it is needed. */
export const helpTool = tool({
  name: 'help',
  title: 'Look up a method, tool or field',
  description:
    'Short exact text on all the listed tools don’t show, when needed. help() lists run’s `photo` methods (every editor action); help("addLayer") a method’s arguments; help("tools" | "elements" | "layers" | "ready-made" | "recipes") the catalogue; help("blur-image") or help("layer:text") the values a tool or element takes, with defaults; other words search.',
  scope: 'read',
  readOnly: true,
  input: z
    .object({
      topic: z
        .string()
        .max(200)
        .nullable()
        .describe(
          'A method, an id, a list’s name, or words; null for the methods.',
        ),
    })
    .describe('What to look up.'),
  run: async ({ topic }, context) =>
    textResult(await topicHelp(topic, context)),
});
