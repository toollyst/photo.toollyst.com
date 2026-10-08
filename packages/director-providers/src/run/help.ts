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
  getLayerSpec,
  layerKindOf,
  MASK_PROPS,
  STYLE_PROPS,
  TOOL_CATEGORIES,
} from '@photo/engine';
import { getLayerPreset, getTool, presets } from '@photo/engine-tools';
import { z } from 'zod';

import {
  catalogueTools,
  elementGroups,
  engineLayers,
  MODEL_NOTE,
  readyMadeLayers,
  recipeEntries,
  toolCategories,
  toolDetail,
} from '../catalogue';
import { FACE_WORDS } from '../document/face';
import { toolFields } from '../schema';
import { camel, formLines, methodHelp, scriptTools, sdkIndex } from './sdk';

/** The most a search says at once. */
const MOST = 30;

const ZONE_WORDS = {
  canvas:
    'changes the canvas (crop, size, turn): it goes first, whatever is added after',
  layer: 'a layer',
  export: 'an export setting: it goes last',
};

/**
 * Values the same on every layer that takes them, so a layer's page only
 * names them and a topic of their own says them: where a mask is (for
 * each kind of mask), and a layer style's effects.
 */
type Fold = {
  topic: string;
  keys: string[];
  /** What they are, after their names on a layer's page. */
  what: string;
  /** The topic's first line. */
  intro: string;
};

const FOLDS: Fold[] = [
  {
    topic: 'masks',
    keys: Object.keys(MASK_PROPS).filter((key) => key !== 'mask'),
    what: 'where the mask is',
    intro:
      'A layer shows only where its mask is: set mask (on the layer’s own page) to the kind, and the values for that kind:',
  },
  {
    topic: 'styles',
    keys: Object.keys(STYLE_PROPS),
    what: 'the layer’s style',
    intro:
      'A layer’s style, as Photoshop’s layer effects drawn from what is on it: photo.setValues({ stepId: layerId, values }) with an effect’s switch (styleShadow, styleGlow, styleInnerShadow, styleInnerGlow, styleStroke, styleOverlay) true and its values. Lengths are % of the picture’s shorter side:',
  },
];

/** A fold's values, from a layer that takes them. */
function foldHelp({ topic, keys, intro }: Fold): string {
  const taker = engineLayers()
    .map(({ kind }) => getTool(`layer:${kind}`))
    .find((each): each is AnyTool => !!each && keys[0] in toolFields(each));
  if (!taker) return `No layer takes ${topic}.`;
  const { input, defaults } = toolDetail(taker);
  return [
    intro,
    ...formLines(input, defaults, (key) => keys.includes(key)),
  ].join('\n');
}

/** A tool or element of the catalogue, with the fields it takes. */
function catalogHelp(found: AnyTool): string {
  const detail = toolDetail(found);
  const { kind } = detail;
  const folds = FOLDS.map((fold) => ({
    ...fold,
    named: fold.keys.filter((key) => key in detail.defaults),
  })).filter((fold) => fold.named.length);
  const folded = new Set(folds.flatMap((fold) => fold.named));
  const lines = [
    `${found.id} — ${found.name}${kind ? ' (an element)' : ` (${found.category})`}: ${found.description}`,
    kind
      ? `Add: photo.addLayer({ toolId: "${found.id}", values, layerId }). It is ${ZONE_WORDS[detail.zone]}.`
      : `Add: photo.addTool({ toolId: "${found.id}", values }). It is ${ZONE_WORDS[detail.zone]}.`,
    'Change: photo.setValues({ stepId, values, props }).',
    Object.keys(detail.defaults).length
      ? 'values (left out: the default after = when added, as it was when set):'
      : 'It has no values to set.',
    ...formLines(detail.input, detail.defaults, (key) => !folded.has(key)),
    ...folds.map(
      (fold) =>
        `  ${fold.named.join(', ')}: ${fold.what}; help("${fold.topic}").`,
    ),
  ];
  if (detail.knobs?.length && !kind) {
    lines.push(`Usually changed: ${detail.knobs.join(', ')}.`);
  }
  if (!kind) {
    lines.push(
      `Its engine layers, for setValues props "<layer>.<prop>": ${detail.layers.map((layer) => `${layer.id} (help("layer:${layer.kind}"))`).join(', ')}.`,
    );
  }
  if (detail.combinesPhotos) {
    lines.push(
      'It brings in other open photos: its photos field starts with the others, in order.',
    );
  }
  if (detail.heavy) lines.push(MODEL_NOTE);
  if (detail.companions.length) {
    lines.push(
      `It adds with it, in one group: ${detail.companions.join(', ')} (each changed on its own).`,
    );
  }
  return lines.join('\n');
}

/** The tools of the catalogue, by category: ids and names. */
function toolsHelp(): string {
  return [
    'Tools, by category (help("<category>") for what each does; help("<toolId>") for its fields). Add one with photo.addTool({ toolId, values }).',
    ...toolCategories().map(
      (category) =>
        `${category.id}: ${category.tools.map((each) => `${each.id} (${each.name})`).join(', ')}`,
    ),
  ].join('\n');
}

function categoryHelp(id: string): string {
  const category = TOOL_CATEGORIES.find((each) => each.id === id);
  return [
    `${category?.label ?? id} tools (help("<toolId>") for the fields):`,
    ...catalogueTools(id).map((each) => `  ${each.id} — ${each.description}`),
  ].join('\n');
}

function elementsHelp(): string {
  return [
    'Elements, as the Add layer menu has them: photo.addLayer({ toolId, values, layerId }). Text, images, shapes and fills go on a layer of their own (or layerId’s); adjustments change everything under them. help("<toolId>") for the fields.',
    ...elementGroups().map(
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
    ...engineLayers().map(
      (layer) => `  layer:${layer.kind} — ${layer.label}: ${layer.description}`,
    ),
  ].join('\n');
}

function readyMadeHelp(): string {
  return [
    'Ready-made layers: one layer already holding text, shapes and fills, each changed on its own after. photo.addReadyMade({ presetId }).',
    ...readyMadeLayers().map(
      (preset) => `  ${preset.presetId} — ${preset.name}: ${preset.what}`,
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
    ...recipeEntries([]).map(
      (recipe) => `  ${recipe.recipeId} — ${recipe.name}: ${recipe.what}`,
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
    ...catalogueTools().map((each) => ({
      line: `tool ${each.id} — ${each.name}: ${each.description}`,
      text: `${each.id} ${each.name} ${each.description} ${(each.keywords ?? []).join(' ')} ${each.category}`,
    })),
    ...engineLayers().map(({ kind, label, description }) => ({
      line: `element layer:${kind} — ${label}: ${description}`,
      text: `layer:${kind} ${kind} ${label} ${description}`,
    })),
    ...readyMadeLayers().map(({ presetId, name, what }) => ({
      line: `ready-made ${presetId} — ${name}: ${what}`,
      text: `${presetId} ${name} ${what}`,
    })),
    ...recipeEntries([]).map(({ recipeId, name, what, steps }) => ({
      line: `recipe ${recipeId} — ${name}: ${what}`,
      text: `${recipeId} ${name} ${what} ${steps.map((step) => step.toolId).join(' ')}`,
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
    case 'mask':
    case 'masks':
      return foldHelp(FOLDS[0]);
    case 'style':
    case 'styles':
    case 'layer-style':
    case 'layer-styles':
      return foldHelp(FOLDS[1]);
    case 'face':
    case 'faces':
      return `${FACE_WORDS}\nThe face layer's values: help("layer:face").`;
  }
  if (TOOL_CATEGORIES.some((category) => category.id === key)) {
    return categoryHelp(key);
  }

  const found =
    getTool(asked) ?? (getLayerSpec(key) && getTool(`layer:${key}`));
  if (found) {
    const kind = layerKindOf(found.id);
    const using = kind
      ? catalogueTools().filter((each) =>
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
            ...stepsText([
              ...(readyMade.values
                ? [{ toolId: 'layer:board', values: readyMade.values }]
                : []),
              ...readyMade.items,
            ]),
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
    'Short exact text on all the listed tools don’t show, when needed. help() lists run’s `photo` methods (every editor action); help("addLayer") a method’s arguments; help("tools" | "elements" | "layers" | "ready-made" | "recipes" | "masks" | "styles") the catalogue; help("faces") how words about a face become settings; help("blur-image") or help("layer:text") the values a tool or element takes, with defaults; other words search.',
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
