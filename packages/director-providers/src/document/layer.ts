// What the Layers window does to one step or group besides hiding,
// removing and moving: lock, duplicate, ungroup, rename, strength, and the
// ones that need the window first (to_path, merge, rasterize, stamp: the
// flows of engine-director over the window's ports).

import { type JsonObject, type Tool, tool } from '@photo/director';
import {
  type Bake,
  BOARD_TOOL,
  bakeFlow,
  duplicate,
  renameGroup,
  setGroupStrength,
  toggleLock,
  toPathFlow,
  ungroup,
} from '@photo/engine-director';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { find, PhotoId, photoOf } from './target';

/** Why text can't become a path, for the agent. */
const OUTLINE_PROBLEMS: Record<string, string> = {
  'not-outlinable':
    'Only text in a Google font (font "g:…") that does not repeat across the photo can become shapes.',
  unavailable: 'The font’s files did not load; try again.',
  'missing-letter': 'The font lacks a letter of the text.',
  'too-long':
    'The text has more letters than one path holds: split it into shorter texts.',
};

export function layerTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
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
          action === 'stamp' ||
          action === 'to_path'
        ) {
          const { photo } = photoOf(deps, context, photoId);
          const ports = deps.ports(context, photo.id);
          const bake: Bake =
            action === 'stamp'
              ? { kind: 'stamp' }
              : action === 'rasterize'
                ? { kind: 'rasterize', id }
                : { kind: 'merge', ids: [id, ...(others ?? [])] };
          const ready = preparedOr(
            action === 'to_path'
              ? await toPathFlow(photo.document, id, ports)
              : await bakeFlow(photo.document, bake, ports),
            ({ problem }) => {
              if (action === 'to_path') {
                return problem === 'nothing'
                  ? `to_path works on a shape or text step; ${id} is not one.`
                  : (OUTLINE_PROBLEMS[problem] ?? OUTLINE_PROBLEMS.unavailable);
              }
              if (problem === 'empty') {
                return 'They draw nothing: there are no pixels to keep.';
              }
              return action === 'merge'
                ? 'Nothing to merge: give two or more layers, or one over a layer that draws (not an adjustment).'
                : 'Nothing to rasterize: give text, a shape, an image or a layer that draws.';
            },
          );
          return edit(
            context,
            photo.id,
            ready.make,
            (_after, made): JsonObject =>
              action === 'to_path'
                ? { pathId: made.result ?? null }
                : { stepId: made.result },
          );
        }
        return edit(
          context,
          photoId,
          (photo) => {
            const found = find(photo, id);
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
          (after): JsonObject => {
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
  ];
}
