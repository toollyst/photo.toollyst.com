// The edits of @photo/engine-director as tools (docs/ai-and-platform.md §5).
// Each call works an edit out from the photo as the calls before it left it
// and hands it to the window, which drafts it as a proposal or commits it.
// Nothing is committed here.

import {
  EDIT_META,
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  type ToolResult,
  tool,
} from '@photo/director';
import {
  type AnyTool,
  type FormValues,
  fieldSpec,
  isOutlineProblem,
  layerKindOf,
  type OutlineProblem,
  PATH_OPS,
  type Placement,
  placementExtras,
  propAt,
} from '@photo/engine';
import {
  addBoard,
  addLayer,
  alignSteps,
  applySteps,
  type Bake,
  BOARD_TOOL,
  bakeLayers,
  bakePlan,
  convertTextToPath,
  convertToPath,
  copySteps,
  diffDocuments,
  duplicate,
  type Edit,
  editStepProps,
  groupIntoBoard,
  insertionIndex,
  insertStep,
  moveGroup,
  moveStep,
  type PhotoDocument,
  placedBounds,
  removeGroup,
  removeStep,
  renameGroup,
  replaceWithPath,
  sameSteps,
  setGroupStrength,
  settle,
  shapeOutlines,
  textStepProps,
  toggleGroup,
  toggleLock,
  toggleStep,
  transformSteps,
  ungroup,
  updateStepValues,
} from '@photo/engine-director';
import {
  getLayerPreset,
  getTool,
  layerMenu,
  presets,
} from '@photo/engine-tools';
import { z } from 'zod';

import { propInput, toolFields } from '../schema';
import type { DocumentDeps } from './deps';
import { describeDiff } from './describe';
import { distortTools } from './distort';
import { PhotoId, photoOf } from './target';

const Values = z
  .record(z.string(), z.unknown())
  .nullable()
  .describe(
    'Fields to set, by key, shaped as get_tool describes them. Fields left out keep their value; null for none.',
  );

/** Checks values against a tool's fields; throws saying what does not fit. */
function checked(tool: AnyTool, values: FormValues | null): FormValues {
  if (!values) return {};
  const fields = toolFields(tool);
  const out: FormValues = {};
  const problems: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const field = fields[key];
    if (!field) {
      problems.push(
        key in tool.fields
          ? `- ${key}: this field is set by hand in the editor, not here.`
          : `- ${key}: ${tool.name} has no such field. Its fields: ${Object.keys(fields).join(', ') || 'none'}.`,
      );
      continue;
    }
    if (value === null) continue;
    const parsed = field.safeParse(value);
    if (parsed.success) out[key] = parsed.data;
    else {
      for (const issue of parsed.error.issues) {
        problems.push(`- ${[key, ...issue.path].join('.')}: ${issue.message}`);
      }
    }
  }
  if (problems.length) {
    throw new Error(
      `The values do not fit ${tool.name} (get_tool shows its fields):\n${problems.join('\n')}`,
    );
  }
  return out;
}

/**
 * Checks props given by path (`<layer>.<prop>`) against the step's layers;
 * throws saying what does not fit.
 */
function checkedProps(
  tool: AnyTool,
  props: Record<string, unknown>,
): [string, unknown][] {
  const out: [string, unknown][] = [];
  const problems: string[] = [];
  const layers = tool.layers.map((layer) => `${layer.id} (${layer.kind})`);
  for (const [path, value] of Object.entries(props)) {
    let input: ReturnType<typeof propInput>;
    try {
      input = propInput(propAt(tool, path));
    } catch {
      problems.push(
        `- ${path}: not a prop of ${tool.name}'s layers: ${layers.join(', ')}. help("layer:<kind>") lists a kind's props.`,
      );
      continue;
    }
    if (!input) {
      problems.push(`- ${path}: this prop is set by the editor, not here.`);
      continue;
    }
    const parsed = input.safeParse(value);
    if (parsed.success) out.push([path, parsed.data]);
    else {
      for (const issue of parsed.error.issues) {
        problems.push(`- ${[path, ...issue.path].join('.')}: ${issue.message}`);
      }
    }
  }
  if (problems.length) {
    throw new Error(
      `The props do not fit ${tool.name}:\n${problems.join('\n')}`,
    );
  }
  return out;
}

function toolOf(toolId: string): AnyTool {
  const found = getTool(toolId);
  if (!found) {
    throw new Error(`There is no tool "${toolId}". list_tools lists them.`);
  }
  return found;
}

/** Why text can't become shapes, for the agent. */
const OUTLINE_PROBLEMS: Record<OutlineProblem['problem'], string> = {
  'not-outlinable':
    'Only text in a Google font (font "g:…") that does not repeat across the photo can become shapes.',
  unavailable: 'The font’s files did not load; try again.',
  'missing-letter': 'The font lacks a letter of the text.',
};

/** With nothing selected, an edit goes on top by itself, as an agent means it. */
const unselected = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});

/** A step or a group of the photo, by id. */
function find(photo: PhotoDocument, id: string) {
  const index = photo.steps.findIndex((step) => step.id === id);
  if (index >= 0) {
    const step = photo.steps[index];
    // A layer's own step stands for the layer.
    if (step.toolId === BOARD_TOOL && step.groupId) {
      return { kind: 'group' as const, group: photo.groups[step.groupId] };
    }
    return { kind: 'step' as const, step, index };
  }
  const group = photo.groups[id];
  if (group) return { kind: 'group' as const, group };
  throw new Error(
    `The photo has no step or group ${id}. get_photo shows them.`,
  );
}

export function writeTools(deps: DocumentDeps): Tool[] {
  /**
   * Works out an edit of the photo and hands it over. `more` adds to the
   * result what the caller wants to know about the photo afterwards.
   */
  const edit = async <R>(
    context: ToolContext,
    photoId: string | null,
    make: (photo: PhotoDocument, others: string[]) => Edit<R> | null,
    more: (after: PhotoDocument, made: Edit<R>) => JsonObject = () => ({}),
  ): Promise<ToolResult> => {
    const { photo, others } = photoOf(deps, context, photoId);
    const made = make(photo.document, others);
    const after = made ? settle(photo.document, made) : null;
    if (!made || !after || sameSteps(after, photo.document)) {
      return jsonResult({
        changed: false,
        photoId: photo.id,
        note: 'Nothing changed: the photo already is that way.',
      });
    }
    const taken = await deps.apply(context, photo.id, made);
    return jsonResult(
      {
        changed: true,
        photoId: photo.id,
        did: made.label,
        proposed: taken === 'proposed',
        ...more(after, made),
        // What changed, not the whole photo: get_photo reads the rest.
        ...describeDiff(after, diffDocuments(photo.document, after)),
      },
      { _meta: { [EDIT_META]: { photoId: photo.id, label: made.label } } },
    );
  };

  /** The id of the step just added, and of the layer it sits on if any. */
  const added = (after: PhotoDocument, made: Edit<string>): JsonObject => {
    const step = after.steps.find((each) => each.id === made.result);
    const group = step?.groupId ? after.groups[step.groupId] : undefined;
    return {
      ...(step ? { stepId: step.id } : {}),
      ...(group?.board ? { layerId: group.id } : {}),
    };
  };

  return [
    tool({
      name: 'add_tool',
      title: 'Add a tool to a photo',
      description:
        'Adds a tool from the catalogue (list_tools) as a step of a photo, with the values given and defaults for the rest. Crop, size and rotation go to the canvas, formats and file size to the export, everything else on top of the layers, wherever it is added. Returns its stepId and what changed.',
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
        })
        .describe('The tool and how it is set.'),
      run: async ({ photoId, toolId, values }, context) => {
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
          layerId: z
            .string()
            .min(1)
            .nullable()
            .describe(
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
            if (layerId && !photo.groups[layerId]?.board) {
              throw new Error(
                `The photo has no layer ${layerId}. get_photo shows its layers (groups of kind "layer").`,
              );
            }
            return addLayer(
              layerId
                ? { ...photo, selection: { kind: 'group', groupId: layerId } }
                : unselected(photo),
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
          ({ selection }) => ({
            groupId: selection.kind === 'group' ? selection.groupId : null,
          }),
        );
      },
    }),
    tool({
      name: 'set_values',
      title: 'Change a step’s settings',
      description:
        'Sets fields of a step already on a photo (get_photo gives ids and values; get_tool the fields of its tool). Fields left out keep their value. A layer’s groupId sets the layer’s own opacity, blend and mask. props reaches any prop of the step’s engine layers by path, past what its fields offer. Returns what changed.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z
            .string()
            .min(1)
            .describe('Id of the step (or a layer’s groupId), from get_photo.'),
          values: Values,
          props: z
            .record(z.string(), z.unknown())
            .nullable()
            .default(null)
            .describe(
              'Props of the step’s engine layers by "<layer>.<prop>" (get_tool names its layers; a layer:<kind> tool has one, "layer"), set as they are; null for none.',
            ),
        })
        .describe('The step and the fields to change.'),
      run: async ({ photoId, stepId, values, props }, context) =>
        edit(context, photoId, (photo) => {
          // A layer stands for its own step, which holds its blend and mask.
          const step =
            photo.steps.find((each) => each.id === stepId) ??
            photo.steps.find(
              (each) => each.groupId === stepId && each.toolId === BOARD_TOOL,
            );
          if (!step) {
            throw new Error(
              `The photo has no step ${stepId}. get_photo shows them.`,
            );
          }
          const found = toolOf(step.toolId);
          const given = checked(found, values);
          // A box set anew keeps its mirror, slant and bend (reshape changes them).
          for (const [key, value] of Object.entries(given)) {
            const old = step.values[key];
            if (fieldSpec(found, key).type === 'transform' && old) {
              given[key] = {
                ...(value as Placement),
                ...placementExtras(old as Placement),
              };
            }
          }
          const paths = checkedProps(found, props ?? {});
          const set = Object.keys(given).length
            ? updateStepValues(photo, step.id, { ...step.values, ...given })
            : null;
          if (!paths.length) return set;
          // The props go on the step as the fields left it: one edit.
          const after = set ? settle(photo, set) : photo;
          const both = editStepProps(after, step.id, paths);
          return both && set ? { ...both, label: set.label } : both;
        }),
    }),
    tool({
      name: 'set_hidden',
      title: 'Hide or show a layer',
      description:
        'Hides a step or a group (a layer, a recipe) so it no longer changes the picture, or shows it again. Nothing is removed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          hidden: z.boolean().describe('True to hide it, false to show it.'),
        })
        .describe('What to hide or show.'),
      run: async ({ photoId, id, hidden }, context) =>
        edit(context, photoId, (photo) => {
          const found = find(photo, id);
          if (found.kind === 'group') {
            return found.group.enabled === hidden
              ? toggleGroup(photo, found.group.id)
              : null;
          }
          return found.step.enabled === hidden
            ? toggleStep(photo, found.index)
            : null;
        }),
    }),
    tool({
      name: 'remove',
      title: 'Remove a layer',
      description:
        'Removes a step, or a group with everything in it (a layer with what is on it, a recipe with its steps). The person can undo it.',
      scope: 'propose',
      readOnly: false,
      destructive: true,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
        })
        .describe('What to remove.'),
      run: async ({ photoId, id }, context) =>
        edit(context, photoId, (photo) => {
          const found = find(photo, id);
          return found.kind === 'group'
            ? removeGroup(photo, found.group.id)
            : removeStep(photo, found.index);
        }),
    }),
    tool({
      name: 'move',
      title: 'Move a layer up or down',
      description:
        'Moves a step or a group one place up (drawn later, over what was above it) or down in the layers. A step on a layer moves within its layer or onto the next one, as when dragged. Canvas and export steps keep their place.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          direction: z
            .enum(['up', 'down'])
            .describe('Up: over the next one. Down: under the one below.'),
        })
        .describe('What to move, and which way.'),
      run: async ({ photoId, id, direction }, context) =>
        edit(context, photoId, (photo) => {
          const found = find(photo, id);
          const by = direction === 'up' ? 1 : -1;
          return found.kind === 'group'
            ? moveGroup(photo, found.group.id, by)
            : moveStep(photo, found.index, found.index + by);
        }),
    }),
    tool({
      name: 'group_into_layer',
      title: 'Put steps on one layer',
      description:
        'Puts steps together on a new layer, where the topmost of them was, so they move, hide, blend and mask as one. Returns the layer’s groupId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepIds: z
            .array(z.string().min(1).describe('Id of a step, from get_photo.'))
            .min(1)
            .describe('The steps to put together.'),
          name: z
            .string()
            .min(1)
            .max(80)
            .describe('A name for the layer, as the person will read it.'),
        })
        .describe('The steps and the layer’s name.'),
      run: async ({ photoId, stepIds, name }, context) =>
        edit(
          context,
          photoId,
          (photo) => groupIntoBoard(photo, stepIds, name),
          (after) => {
            const { selection } = after;
            const own =
              selection.kind === 'step'
                ? after.steps.find((step) => step.id === selection.stepId)
                : undefined;
            return { layerId: own?.groupId ?? null };
          },
        ),
    }),
    tool({
      name: 'layer',
      title:
        'Lock, duplicate, ungroup, rename, merge, rasterize or make a path',
      description:
        'What the Layers window does to one step or group besides hiding, removing and moving: lock or unlock it (a locked one can’t be picked or moved on the canvas), duplicate it (the copy goes right above and is selected), ungroup a layer or recipe (keeps what is in it), rename a group, or set a recipe’s strength (0–100, how much of its look it gives). to_path: a shape, or Google-font text, into a path that draws the same (its points can then be edited). merge: into the layer under it, or with the ids in `with` into one Pixels layer (⌘E); rasterize: text, a shape or a layer into pixels; stamp: everything visible into a new layer on top (id: any). Returns what changed; a duplicate returns the copy’s id, to_path the path’s, a bake the Pixels step’s.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          action: z
            .enum([
              'lock',
              'unlock',
              'duplicate',
              'ungroup',
              'rename',
              'strength',
              'to_path',
              'merge',
              'rasterize',
              'stamp',
            ])
            .describe('What to do.'),
          with: z
            .array(z.string().min(1).describe('A stepId or groupId.'))
            .nullable()
            .describe('For merge: the others to merge with; null merges down.'),
          name: z
            .string()
            .min(1)
            .max(80)
            .nullable()
            .describe('For rename: the group’s new name. Otherwise null.'),
          strength: z
            .number()
            .min(0)
            .max(100)
            .nullable()
            .describe('For strength: 0–100. Otherwise null.'),
        })
        .describe('The step or group, and what to do to it.'),
      run: async (
        { photoId, id, action, name, strength, with: others },
        context,
      ) => {
        if (
          action === 'merge' ||
          action === 'rasterize' ||
          action === 'stamp'
        ) {
          const { photo } = photoOf(deps, context, photoId);
          const bake: Bake =
            action === 'stamp'
              ? { kind: 'stamp' }
              : action === 'rasterize'
                ? { kind: 'rasterize', id }
                : { kind: 'merge', ids: [id, ...(others ?? [])] };
          const plan = bakePlan(photo.document, bake);
          if (!plan) {
            throw new Error(
              action === 'merge'
                ? 'Nothing to merge: give two or more layers, or one over a layer that draws (not an adjustment).'
                : 'Nothing to rasterize: give text, a shape, an image or a layer that draws.',
            );
          }
          const baked = await deps.bake(context, photo.id, plan);
          if (!baked)
            throw new Error('They draw nothing: there are no pixels to keep.');
          return edit(
            context,
            photo.id,
            (document) => bakeLayers(document, bake, baked),
            (_after, made) => ({ stepId: made.result }),
          );
        }
        if (action === 'to_path') {
          // Text: its letters, from the font's files the window loads.
          const { photo } = photoOf(deps, context, photoId);
          const props = textStepProps(photo.document, id);
          if (props) {
            const outline = await deps.outlineText(context, props, photo.frame);
            if (isOutlineProblem(outline)) {
              throw new Error(OUTLINE_PROBLEMS[outline.problem]);
            }
            return edit(
              context,
              photo.id,
              (document) =>
                convertTextToPath(document, id, outline, photo.frame),
              (_after, made) => ({ pathId: made.result ?? null }),
            );
          }
        }
        return edit(
          context,
          photoId,
          (photo) => {
            const found = find(photo, id);
            if (action === 'to_path') {
              if (
                found.kind !== 'step' ||
                found.step.toolId !== 'layer:shape'
              ) {
                throw new Error(
                  `to_path works on a shape or text step; ${id} is not one.`,
                );
              }
              const { frame } = photoOf(deps, context, photoId).photo;
              return convertToPath(photo, id, frame);
            }
            const group = found.kind === 'group' ? found.group : null;
            const needGroup = () => {
              if (!group) {
                throw new Error(
                  `${action} works on a group (a layer or a recipe); ${id} is a step.`,
                );
              }
              return group;
            };
            switch (action) {
              case 'lock':
              case 'unlock': {
                const locked = group
                  ? group.locked === true
                  : found.kind === 'step' && found.step.locked === true;
                if (locked === (action === 'lock')) return null;
                return toggleLock(
                  photo,
                  group ? { groupId: group.id } : { stepId: id },
                );
              }
              case 'duplicate':
                return duplicate(
                  photo,
                  group
                    ? { kind: 'group', groupId: group.id }
                    : { kind: 'step', stepId: id },
                );
              case 'ungroup':
                return ungroup(photo, needGroup().id);
              case 'rename':
                if (!name) throw new Error('Give the new name.');
                return renameGroup(photo, needGroup().id, name);
              case 'strength':
                if (strength === null)
                  throw new Error('Give the strength, 0–100.');
                return setGroupStrength(photo, needGroup().id, strength);
            }
          },
          (after, made): JsonObject => {
            if (action === 'to_path') return { pathId: made.result ?? null };
            if (action === 'duplicate') {
              const { selection } = after;
              const copy =
                selection.kind === 'step'
                  ? after.steps.find((step) => step.id === selection.stepId)
                  : undefined;
              return {
                copyId:
                  copy?.toolId === BOARD_TOOL && copy.groupId
                    ? copy.groupId
                    : selection.kind === 'group'
                      ? selection.groupId
                      : (copy?.id ?? null),
              };
            }
            return {};
          },
        );
      },
    }),
    tool({
      name: 'copy_to_all_photos',
      title: 'Use a photo’s layers on all photos',
      description:
        'Puts a copy of every step of one photo on each of the other open photos, in place of what they had, as "Use these layers on all photos" does. Steps that bring in other photos (a collage, a PDF’s pages) are not copied. Each photo gets it as its own change.',
      scope: 'propose',
      readOnly: false,
      destructive: true,
      input: z
        .object({ photoId: PhotoId })
        .describe('The photo whose layers to copy.'),
      run: async ({ photoId }, context) => {
        const { photo, others } = photoOf(deps, context, photoId);
        if (!others.length) {
          throw new Error(
            'Only one photo is open: there is nothing to copy to.',
          );
        }
        const results: JsonObject[] = [];
        for (const other of others) {
          const result = await edit(context, other, () =>
            copySteps(photo.document, photo.name),
          );
          // Whether each took it; what every photo now holds is the same.
          const { changed, proposed } = (result.structuredContent ??
            {}) as JsonObject;
          results.push({
            photoId: other,
            changed: changed ?? false,
            proposed: proposed ?? false,
          });
        }
        return jsonResult({ from: photo.id, photos: results });
      },
    }),
    tool({
      name: 'undo',
      title: 'Undo or redo',
      description:
        'Takes back the last change to a photo, or does again what was taken back, as ⌘Z and ⇧⌘Z do. Only with permission to change photos directly; when changes are proposed, the person discards them instead. Returns what was undone or redone.',
      scope: 'write',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          redo: z.boolean().describe('False to undo, true to redo.'),
        })
        .describe('The photo, and which way.'),
      run: async ({ photoId, redo }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const did = await deps.history(
          context,
          photo.id,
          redo ? 'redo' : 'undo',
        );
        return jsonResult({
          photoId: photo.id,
          changed: did !== null,
          ...(did
            ? { did: `${redo ? 'Redid' : 'Undid'} ${did}` }
            : { note: `Nothing to ${redo ? 'redo' : 'undo'}.` }),
        });
      },
    }),
    tool({
      name: 'align',
      title: 'Align or distribute',
      description:
        'Lines up items that sit in a box (text placed anywhere, shapes, images, fills), as Align does in Illustrator: one item to the canvas, two or more to the box around them all. "left", "center", "right" line up sideways; "top", "middle", "bottom" up and down; "distribute-horizontal" and "distribute-vertical" space three or more evenly. A layer’s groupId stands for what is on it. Text in a fixed spot (bottom right …) does not move.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(1)
            .describe('What to line up.'),
          how: z
            .enum([
              'left',
              'center',
              'right',
              'top',
              'middle',
              'bottom',
              'distribute-horizontal',
              'distribute-vertical',
            ])
            .describe('Which way.'),
        })
        .describe('The items, and how to line them up.'),
      run: async ({ photoId, ids, how }, context) =>
        edit(context, photoId, (photo) => alignSteps(photo, ids, how)),
    }),
    tool({
      name: 'combine_shapes',
      title: 'Combine shapes',
      description:
        'Makes one path of two or more filled shapes and paths, as Illustrator’s Pathfinder: "unite" joins them, "subtract" takes the ones in front away from the bottom one, "intersect" keeps where all overlap, "exclude" keeps where only one is. The path takes the bottom one’s place and style; the others go. A layer’s groupId stands for what is on it; lines, hidden and locked ones are left out. Returns the path’s stepId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(2)
            .describe('The shapes and paths to combine.'),
          op: z.enum(PATH_OPS).describe('How to combine them.'),
        })
        .describe('The shapes, and how to combine them.'),
      run: async ({ photoId, ids, op }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const { frame, document } = photo;
        const { stepIds, outlines } = shapeOutlines(document, ids, frame);
        if (stepIds.length < 2) {
          throw new Error(
            `Combining takes two or more filled shapes or paths that are shown and not locked; ${stepIds.length} of these are.`,
          );
        }
        const path = await deps.combinePaths(context, op, outlines);
        if (!path.length) {
          return jsonResult({
            changed: false,
            photoId: photo.id,
            note: 'Nothing would be left, so nothing changed.',
          });
        }
        return edit(
          context,
          photo.id,
          (now) => replaceWithPath(now, { stepIds, path, frame, op }),
          added,
        );
      },
    }),
    tool({
      name: 'transform',
      title: 'Move, scale or turn together',
      description:
        'Moves, scales or turns items in a box (as align takes them) as one, about the box around them all: one undo. Units are 0–1 of the photo.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(z.string().min(1).describe('A stepId or groupId.'))
            .min(1)
            .describe('What to change.'),
          to: z
            .array(z.number())
            .length(4)
            .nullable()
            .describe(
              'New box around them: [x, y, width, height]; null to keep.',
            ),
          by: z
            .array(z.number())
            .length(2)
            .nullable()
            .describe('Move by [x, y]; null for not.'),
          scale: z
            .number()
            .positive()
            .nullable()
            .describe('Size factor about the middle; null for 1.'),
          rotate: z
            .number()
            .nullable()
            .describe('Degrees clockwise; null for 0.'),
        })
        .describe('The items, and where they go.'),
      run: async ({ photoId, ids, to, by, scale, rotate }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const size = { width: photo.width, height: photo.height };
        return edit(context, photoId, (document) => {
          const from = placedBounds(document, ids, size);
          if (!from) return null;
          const k = scale ?? 1;
          const [x, y, width, height] = to ?? [
            from.x + (from.width * (1 - k)) / 2,
            from.y + (from.height * (1 - k)) / 2,
            from.width * k,
            from.height * k,
          ];
          return transformSteps(document, ids, {
            from,
            to: {
              x: x + (by?.[0] ?? 0),
              y: y + (by?.[1] ?? 0),
              width: Math.max(width, 0.001),
              height: Math.max(height, 0.001),
            },
            rotation: rotate ?? 0,
            size,
          });
        });
      },
    }),
    ...distortTools(deps, { edit, added }),
  ];
}
