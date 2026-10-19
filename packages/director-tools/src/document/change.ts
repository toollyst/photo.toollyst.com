// Changing what is on a photo: a step's values and props, hiding,
// removing, moving, putting steps on one layer, copying a photo's layers
// to the others, and undo.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  BOARD_TOOL,
  copySteps,
  editStepProps,
  groupIntoBoard,
  moveGroup,
  moveStep,
  removeGroup,
  removeStep,
  SYNC_PARTS,
  settle,
  syncSettings,
  toggleGroup,
  toggleStep,
  updateStepValues,
} from '@photo/doc';
import { fieldSpec, type Placement, placementExtras } from '@photo/engine';
import { z } from 'zod';

import type { Editing, UndoHistory } from './deps';
import { editHelpers } from './hand-over';
import { find, PhotoId, photoOf } from './target';
import { checked, checkedProps, toolOf, Values } from './values';

export function changeTools(deps: Editing & UndoHistory): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'set_values',
      title: 'Change a step’s settings',
      description:
        'Sets fields of a step already on a photo (get_photo gives ids and values; help("layer:<kind>") its fields). Fields left out keep their value. A layer’s groupId sets the layer’s own opacity, blend, mask and style (help("styles")); a shape’s or path’s outline its ends, corners and arrowheads (help("strokes")). props reaches any prop of the step’s engine layer by path ("layer.<prop>"), past what its fields offer. Returns what changed.',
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
              'Props of the step’s engine layer by "layer.<prop>", set as they are; null for none.',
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
        'Hides a step or a layer so it no longer changes the picture, or shows it again. Nothing is removed.',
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
        'Removes a step, or a layer with everything on it. The person can undo it.',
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
      name: 'copy_to_all_photos',
      title: 'Use a photo’s layers on all photos',
      description:
        'Puts a copy of every step of one photo on each of the other open photos (or those in `to`), in place of what they had, as "Use these layers on all photos" does. With `only`, syncs just those parts of its settings, as Lightroom’s Sync Settings: say white-balance and tone, never the crop; each part is set as the photo has it (reset where it has none), the rest kept. Steps that bring in other photos (a collage, a PDF’s pages) and a face’s points are not copied. Each photo gets it as its own change (one undo).',
      scope: 'propose',
      readOnly: false,
      destructive: true,
      input: z
        .object({
          photoId: PhotoId,
          to: z
            .array(z.string().min(1).describe('A photoId, from list_photos.'))
            .min(1)
            .nullable()
            .default(null)
            .describe(
              'The photos to copy to; null for every other open photo.',
            ),
          only: z
            .array(z.enum(SYNC_PARTS))
            .min(1)
            .nullable()
            .default(null)
            .describe(
              'The parts to sync (layers: what is on layers; the rest are the photo’s own settings); null copies every step.',
            ),
        })
        .describe('The photo whose layers to copy, to which, and what.'),
      run: async ({ photoId, to, only }, context) => {
        const { photo, others } = photoOf(deps, context, photoId);
        const targets = to ?? others;
        const unknown = targets.filter(
          (id) => id !== photo.id && !others.includes(id),
        );
        if (unknown.length) {
          throw new Error(
            `There is no open photo ${unknown.join(', ')}. list_photos lists them.`,
          );
        }
        if (!targets.some((id) => id !== photo.id)) {
          throw new Error(
            'Only one photo is open: there is nothing to copy to.',
          );
        }
        const results: JsonObject[] = [];
        for (const other of targets) {
          if (other === photo.id) continue;
          const result = await edit(context, other, (target) =>
            only
              ? syncSettings(target, photo.document, only, photo.name)
              : copySteps(photo.document, photo.name),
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
  ];
}
