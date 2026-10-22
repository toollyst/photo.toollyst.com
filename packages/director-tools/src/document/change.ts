// Changing what is on a photo: a step's values and props, hiding,
// removing, moving (into and out of layers too), putting steps and layers
// on one layer, copying a photo's layers or settings to the others (and
// keeping them alike: sync.ts), and undo.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  applyDevelopPreset,
  BOARD_TOOL,
  chained,
  copySteps,
  developPresetOf,
  editStepProps,
  groupIntoBoard,
  moveGroup,
  moveIntoBoard,
  moveStep,
  removeGroup,
  removeStep,
  SYNC_PARTS,
  type SyncPart,
  settle,
  syncPartsOf,
  syncSettings,
  toggleGroup,
  toggleStep,
  updateStepValues,
} from '@photo/doc';
import { fieldSpec, type Placement, placementExtras } from '@photo/engine';
import { z } from 'zod';

import type {
  AutoSyncing,
  Editing,
  LensProfiles,
  UndoHistory,
  WindowPorts,
  WorkSyncing,
} from './deps';
import { editHelpers } from './hand-over';
import {
  autoSettings,
  lensProfiles,
  matchExposures,
  SYNC_ACTIONS,
  startAutoSync,
  takenOf,
} from './sync';
import { find, otherPhotos, PhotoId, photoOf } from './target';
import { checked, checkedProps, toolOf, Values } from './values';

/** The layer an edit just made and selected (its own step): its groupId. */
function madeLayer(photo: {
  steps: { id: string; groupId?: string }[];
  selection: { kind: string; stepId?: string };
}): string | undefined {
  const { selection } = photo;
  return selection.kind === 'step'
    ? photo.steps.find((step) => step.id === selection.stepId)?.groupId
    : undefined;
}

export function changeTools(
  deps: Editing &
    UndoHistory &
    WindowPorts &
    AutoSyncing &
    WorkSyncing &
    LensProfiles,
): Tool[] {
  const { edit } = editHelpers(deps);

  /** Lightroom's develop presets: kept, put on photos and works, forgotten. */
  const developPresets = async (
    context: ToolContext,
    photoId: string | null,
    action: (typeof SYNC_ACTIONS)[number],
    to: string[] | null,
    only: SyncPart[] | null,
    preset:
      | { name: string; amount?: number; group?: string }
      | null
      | undefined,
  ): Promise<JsonObject> => {
    const listed = () => ({
      presets: deps.developPresets().map((each) => ({
        name: each.name,
        ...(each.group ? { group: each.group } : {}),
        parts: each.parts,
      })),
    });
    if (action === 'list_presets') return listed();
    if (!preset) throw new Error(`${action} takes the \`preset\` name.`);
    const key = preset.name.trim().toLowerCase();
    const kept = deps.developPresets();
    const found = kept.find((each) => each.name.toLowerCase() === key);
    if (action === 'apply_preset') {
      if (!found) throw new Error(`There is no preset named "${preset.name}".`);
      const { photo, others } = photoOf(deps, context, photoId);
      const ids = to ? [...new Set(to)] : [photo.id];
      const open = ids.filter((id) => id === photo.id || others.includes(id));
      const works = ids.filter((id) => !open.includes(id));
      if (works.length && !context.caller.scopes.includes('write')) {
        throw new Error(
          'A preset on works in Recent changes them at once, with no undo: it takes permission to make changes directly.',
        );
      }
      const amount = preset.amount ?? 100;
      const photos: JsonObject[] = [];
      for (const id of open) {
        const result = await edit(context, id, (target) =>
          applyDevelopPreset(target, found, amount),
        );
        photos.push({ photoId: id, ...takenOf(result) });
      }
      const done = works.length
        ? await deps.presetWorks(context, found, works, amount)
        : { changed: [], missing: [] };
      return {
        preset: found.name,
        photos,
        ...(works.length
          ? {
              works: works
                .filter((id) => !done.missing.includes(id))
                .map((id) => ({
                  workId: id,
                  changed: done.changed.includes(id),
                })),
            }
          : {}),
        ...(done.missing.length ? { missing: done.missing } : {}),
      };
    }
    // Keeping and forgetting change the device, not a photo.
    if (!context.caller.scopes.includes('propose')) {
      throw new Error(
        `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
      );
    }
    if (action === 'remove_preset') {
      if (!found) throw new Error(`There is no preset named "${preset.name}".`);
      if (!deps.keepDevelopPresets(kept.filter((each) => each !== found))) {
        throw new Error('This device keeps nothing.');
      }
      return listed();
    }
    const { photo } = photoOf(deps, context, photoId);
    const made = developPresetOf(photo.document, {
      name: preset.name,
      ...(only ? { parts: only } : {}),
      ...(preset.group ? { group: preset.group } : {}),
    });
    if (!made) {
      throw new Error(
        'A preset holds the photo’s own settings, never its layers or export settings: choose other parts in `only`.',
      );
    }
    const saved = !only
      ? {
          ...made,
          parts: syncPartsOf(photo.document).filter((part) =>
            made.parts.includes(part),
          ),
        }
      : made;
    if (!saved.parts.length) {
      throw new Error('This photo has no settings of its own to keep.');
    }
    if (
      !deps.keepDevelopPresets([
        ...kept.filter((each) => each !== found),
        saved,
      ])
    ) {
      throw new Error('This device keeps nothing.');
    }
    return listed();
  };

  return [
    tool({
      name: 'set_values',
      title: 'Change a step’s settings',
      description:
        'Sets fields of a step already on a photo (get_photo gives ids and values; help("layer:<kind>") its fields). Fields left out keep their value. A layer’s groupId sets the layer’s own opacity, blend, mask and style (help("styles")); a shape’s or path’s outline its ends, corners and arrowheads (help("strokes")) and its brush (help("brushes")). props reaches any prop of the step’s engine layer by path ("layer.<prop>"), past what its fields offer. Returns what changed.',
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
      run: async ({ photoId, stepId, values, props }, context) => {
        // The picture the layers draw on: a mask moved with a turned box.
        const { frame } = photoOf(deps, context, photoId).photo;
        return edit(context, photoId, (photo) => {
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
          // Another picture comes in without the old one's perspective
          // and warp, fitted to its shape (RT-28).
          const newPicture = Object.entries(given).some(
            ([key, value]) =>
              ['photos', 'asset'].includes(fieldSpec(found, key).type) &&
              JSON.stringify(value) !== JSON.stringify(step.values[key]),
          );
          // A box set anew keeps its mirror, slant and bend (reshape changes
          // them); what is given with it wins.
          for (const key of Object.keys(found.fields)) {
            if (fieldSpec(found, key).type !== 'transform') continue;
            const old = step.values[key] as Placement | undefined;
            const value = given[key] as Placement | undefined;
            if (!old || (!value && !newPicture)) continue;
            const box: Placement = {
              ...(value ?? old),
              ...placementExtras(old),
              ...(value ?? {}),
            };
            if (newPicture && !value?.corners) delete box.corners;
            if (newPicture && !value?.warp) delete box.warp;
            given[key] = box;
          }
          const paths = checkedProps(found, props ?? {});
          const set = Object.keys(given).length
            ? updateStepValues(
                photo,
                step.id,
                { ...step.values, ...given },
                frame,
              )
            : null;
          if (!paths.length) return set;
          // The props go on the step as the fields left it: one edit.
          const after = set ? settle(photo, set) : photo;
          const both = editStepProps(after, step.id, paths, frame);
          return both && set ? { ...both, label: set.label } : both;
        });
      },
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
        'Puts steps, and whole layers (groupIds: each goes in as a layer in it, as Photoshop’s groups in groups), together on a new layer where the topmost of them was, in the layer that one was in, so they move, hide, blend and mask as one. Returns the layer’s groupId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepIds: z
            .array(
              z
                .string()
                .min(1)
                .describe(
                  'Id of a step, or a layer’s groupId, from get_photo.',
                ),
            )
            .min(1)
            .describe('What to put together.'),
          name: z
            .string()
            .min(1)
            .max(80)
            .describe('A name for the layer, as the person will read it.'),
          layerId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'groupId of a layer to put the new layer in, on top; null: where the topmost was.',
            ),
        })
        .describe('What to put together, the layer’s name and where it goes.'),
      run: async ({ photoId, stepIds, name, layerId }, context) =>
        edit(
          context,
          photoId,
          (photo) =>
            chained(photo, [
              (now) => groupIntoBoard(now, stepIds, name),
              (now) => {
                const made = madeLayer(now);
                return layerId && made
                  ? moveIntoBoard(now, made, layerId)
                  : null;
              },
            ]),
          (after) => ({ layerId: madeLayer(after) ?? null }),
        ),
    }),
    tool({
      name: 'move_into_layer',
      title: 'Move into a layer',
      description:
        'Moves a step, or a whole layer (its groupId) with the layers in it, onto the layer given, on top of what is on it (a layer in a layer, as dragging into a group in Photoshop); null moves it out of every layer, onto the top of the stack. Returns what changed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          layerId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'groupId of the layer to move it onto; null for out of every layer.',
            ),
        })
        .describe('What to move, and onto which layer.'),
      run: async ({ photoId, id, layerId }, context) =>
        edit(context, photoId, (photo) => {
          const found = find(photo, id);
          if (layerId && !photo.groups[layerId]?.board) {
            throw new Error(
              `The photo has no layer ${layerId}. get_photo shows its layers.`,
            );
          }
          return moveIntoBoard(
            photo,
            found.kind === 'group' ? found.group.id : found.step.id,
            layerId,
          );
        }),
    }),
    tool({
      name: 'copy_to_all_photos',
      title: 'Sync to photos',
      description:
        'Puts a copy of every step of one photo on each of the other open photos (or those in `to`), in place of what they had, as "Use these layers on all photos" does. With `only`, syncs just those parts of its settings, as Lightroom’s Sync Settings: say white-balance and tone, never the crop; each part is set as the photo has it (reset where it has none), the rest kept; `to` may then name works in Recent that aren’t open (list_recent’s workId), changed at once without opening them (no undo; needs permission to make changes). Steps that bring in other photos (a collage, a PDF’s pages) and a face’s points are not copied. Each photo gets it as its own change (one undo). `action` match_exposures instead sets their exposure (Adjust’s) so each comes out as bright as this photo, measured on the pictures, as Lightroom’s Match Total Exposures; auto sets white balance and tone (`only` those) from what each photo shows (this one, or those in `to`, each measured on its own), as Lightroom’s Auto; auto_sync_on turns on Auto Sync (needs permission to make changes): until auto_sync_off, each change to this photo’s own settings (not its layers; `only` those parts) is made on them too. Develop presets (Lightroom’s, the person’s own, kept on the device): save_preset keeps this photo’s settings of `only` (every part it has when null; never layers or export) by `preset.name`, in place of one by that name; apply_preset puts `preset.name` on this photo or those in `to` (works in Recent too, at once: needs permission to make changes), `preset.amount`% of the way (100); remove_preset forgets one; list_presets lists them. Each returns the presets. lens_profile undoes each photo’s own lens (this one, or those in `to`) from its measured profile, found by the camera and lens its file names, as Lightroom’s Enable Profile Corrections (`lens.name` names one; find_lens lists them like it); lens_off takes it off.',
      scope: 'propose',
      readOnly: false,
      destructive: true,
      input: z
        .object({
          photoId: PhotoId,
          to: z
            .array(
              z
                .string()
                .min(1)
                .describe(
                  'A photoId (list_photos); with only, also a workId (list_recent).',
                ),
            )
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
              'The parts to sync (layers: what is on layers; masks: local adjustments, their sky or subject found again on each photo, as Lightroom’s Masking; the rest are the photo’s own settings); null copies every step.',
            ),
          action: z
            .enum(SYNC_ACTIONS)
            .nullable()
            .default(null)
            .describe('null copies; or keep the photos alike.'),
          preset: z
            .object({
              name: z.string().min(1).max(60),
              amount: z.number().min(0).max(200).optional(),
              group: z.string().optional(),
            })
            .nullish()
            .describe('The develop preset to save, apply or remove.'),
          lens: z
            .object({
              name: z
                .string()
                .optional()
                .describe(
                  'The lens, when the file doesn’t say it or says wrong.',
                ),
              distortion: z.number().min(0).max(200).optional(),
              vignetting: z.number().min(0).max(200).optional(),
            })
            .nullish()
            .describe(
              'lens_profile: the lens, and how much of its distortion and vignetting to undo (%, 100).',
            ),
        })
        .describe('The photo whose layers to copy, to which, and what.'),
      run: async ({ photoId, to, only, action, preset, lens }, context) => {
        if (action?.endsWith('_presets') || action?.endsWith('_preset')) {
          return jsonResult(
            await developPresets(context, photoId, action, to, only, preset),
          );
        }
        if (action === 'auto_sync_off') {
          deps.setAutoSync(context, null);
          return jsonResult({ autoSync: null });
        }
        const { photo, others } = photoOf(deps, context, photoId);
        if (action === 'find_lens') {
          return jsonResult({
            lenses: await deps.findLenses(photo.id, lens?.name ?? '', 10),
          });
        }
        if (action === 'lens_profile' || action === 'lens_off') {
          return jsonResult({
            photos: await lensProfiles(
              deps,
              edit,
              context,
              to ? [...new Set(to)] : [photo.id],
              lens ?? null,
              action === 'lens_off',
            ),
          });
        }
        if (action === 'auto') {
          return jsonResult({
            photos: await autoSettings(
              deps,
              edit,
              context,
              to ? [...new Set(to)] : [photo.id],
              only,
            ),
          });
        }
        // Settings synced into works in Recent that aren't open.
        const kept =
          only && to && (action ?? 'copy') === 'copy'
            ? to.filter((id) => id !== photo.id && !others.includes(id))
            : [];
        if (kept.length && !context.caller.scopes.includes('write')) {
          throw new Error(
            'Syncing into works in Recent changes them at once, with no undo: it takes permission to make changes directly.',
          );
        }
        const opened = to?.filter((id) => !kept.includes(id)) ?? null;
        const targets =
          kept.length && !opened?.some((id) => id !== photo.id)
            ? []
            : otherPhotos(photo.id, others, opened);
        if (action === 'auto_sync_on') {
          return jsonResult({
            autoSync: startAutoSync(deps, context, photo, to && targets, only),
          });
        }
        if (action === 'match_exposures') {
          return jsonResult({
            to: photo.id,
            photos: await matchExposures(deps, edit, context, photo, targets),
          });
        }
        const results: JsonObject[] = [];
        for (const other of targets) {
          const result = await edit(context, other, (target) =>
            only
              ? syncSettings(target, photo.document, only, photo.name)
              : copySteps(photo.document, photo.name),
          );
          // Whether each took it; what every photo now holds is the same.
          results.push({ photoId: other, ...takenOf(result) });
        }
        if (!kept.length || !only) {
          return jsonResult({ from: photo.id, photos: results });
        }
        const synced = await deps.syncWorks(context, photo.id, kept, only);
        const works = kept
          .filter((id) => !synced.missing.includes(id))
          .map((id) => ({ workId: id, changed: synced.changed.includes(id) }));
        return jsonResult({
          from: photo.id,
          photos: results,
          works,
          ...(synced.missing.length
            ? {
                missing: synced.missing,
                note: 'No photo or work in Recent has these ids: list_photos and list_recent list them.',
              }
            : {}),
        });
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
