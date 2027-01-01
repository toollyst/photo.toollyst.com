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
  copyAll,
  developPresetOf,
  editStepProps,
  groupIntoBoard,
  type LeftBehind,
  leftBehind,
  moveIntoBoard,
  moveLayers,
  moveLayersBy,
  NUDGE_KEYS,
  type PhotoDocument,
  removeGroup,
  removeStep,
  type Step,
  SYNC_PARTS,
  type SyncPart,
  setPerspective,
  settle,
  syncPartsOf,
  syncSettings,
  toggleGroup,
  toggleStep,
  updateStepValues,
  uprightAsked,
} from '@photo/doc';
import { z } from 'zod';

import { unfocusedNote } from './blur';
import type {
  AutoSyncing,
  Editing,
  LensProfiles,
  StraightLines,
  UndoHistory,
  WindowPorts,
  WorkSyncing,
} from './deps';
import { editHelpers } from './hand-over';
import { Reset, resetEdit } from './reset';
import { TOLD, whyNot } from './straight';
import {
  autoSettings,
  lensProfiles,
  matchExposures,
  nudgePhotos,
  ownLens,
  SYNC_ACTIONS,
  startAutoSync,
  takenOf,
  whitePapers,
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

/** A step by id; a layer stands for its own step, which holds its blend and mask. */
function stepNamed(photo: PhotoDocument, stepId: string): Step {
  const step =
    photo.steps.find((each) => each.id === stepId) ??
    photo.steps.find(
      (each) => each.groupId === stepId && each.toolId === BOARD_TOOL,
    );
  if (!step) {
    throw new Error(`The photo has no step ${stepId}. get_photo shows them.`);
  }
  return step;
}

/** Why each stays, as an agent is told. */
const WHY_LEFT: Record<LeftBehind['why'], string> = {
  selected: 'its mask or cutout is of this photo’s own pixels',
  face: 'it is where this photo’s faces are',
  photos: 'it takes from another photo',
};

/** Says what of a photo's own stays with it when its settings go to others. */
function leftNote(
  source: PhotoDocument,
  parts: readonly SyncPart[] | null,
): JsonObject {
  const left = leftBehind(source, parts);
  return left.length
    ? {
        notCopied: left.map(({ stepId, toolId, why }) => ({
          stepId,
          toolId,
          why: WHY_LEFT[why],
        })),
      }
    : {};
}

/** A record less one of its keys. */
const without = <T>(record: Record<string, T> | null, key: string) =>
  record &&
  Object.fromEntries(Object.entries(record).filter(([each]) => each !== key));

export function changeTools(
  deps: Editing &
    UndoHistory &
    WindowPorts &
    AutoSyncing &
    WorkSyncing &
    LensProfiles &
    StraightLines,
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
    const listed = async () => ({
      presets: (await deps.developPresets()).map((each) => ({
        name: each.name,
        ...(each.group ? { group: each.group } : {}),
        parts: each.parts,
      })),
    });
    if (action === 'list_presets') return listed();
    if (!preset) throw new Error(`${action} takes the \`preset\` name.`);
    if (action === 'apply_preset') {
      const found = await deps.developPreset(preset.name);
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
          applyDevelopPreset(target, found.preset, amount, found.assets),
        );
        photos.push({ photoId: id, ...takenOf(result) });
      }
      const done = works.length
        ? await deps.presetWorks(context, found, works, amount)
        : { changed: [], missing: [] };
      return {
        preset: found.preset.name,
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
      // Throws, saying why, when the device can't change them.
      if (!(await deps.removeDevelopPreset(preset.name))) {
        throw new Error(`There is no preset named "${preset.name}".`);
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
    // With the files its settings name; throws, saying why, keeping the
    // presets as they were, when the device can't keep it.
    await deps.keepDevelopPreset(saved);
    return { ...(await listed()), ...leftNote(photo.document, saved.parts) };
  };

  return [
    tool({
      name: 'set_values',
      title: 'Change a step’s settings',
      description:
        'Sets fields of a step already on a photo (get_photo gives ids and values; help("layer:<kind>") its fields). Fields left out keep their value. A layer’s groupId sets the layer’s own opacity, blend, mask and style (help("styles")); a shape’s or path’s outline its ends, corners and arrowheads (help("strokes")) and its brush (help("brushes")). props reaches any prop of the step’s engine layer by path ("layer.<prop>"), past what its fields offer. reset puts fields back to their defaults. Returns what changed.',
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
          reset: Reset,
        })
        .describe('The step and the fields to change.'),
      run: async ({ photoId, stepId, reset, ...input }, context) => {
        // The picture the layers draw on: a mask moved with a turned box.
        const { photo: seen } = photoOf(deps, context, photoId);
        const { frame } = seen;
        // Asked to straighten the photo by itself: found once, as sliders.
        const asked = uprightAsked(
          stepNamed(seen.document, stepId).toolId,
          input.props?.['layer.upright'] ?? input.values?.upright,
        );
        const values = asked ? without(input.values, 'upright') : input.values;
        const props = asked
          ? without(input.props, 'layer.upright')
          : input.props;
        let note: string | undefined;
        const make = (photo: PhotoDocument) => {
          const step = stepNamed(photo, stepId);
          const found = toolOf(step.toolId);
          // A box set anew keeps its mirror, slant and bend, and another
          // picture comes in unbent: doc's updateStepValues, as for a person.
          const given = checked(found, values);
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
        };
        const change = (photo: PhotoDocument) =>
          reset
            ? chained(photo, [
                (now) => {
                  const step = stepNamed(now, stepId);
                  const made = resetEdit(
                    now,
                    step,
                    toolOf(step.toolId),
                    reset,
                    frame,
                  );
                  note = made.note;
                  return made.edit;
                },
                make,
              ])
            : make(photo);
        const notes = (after: PhotoDocument): JsonObject => ({
          ...(values?.method === 'depth' ? unfocusedNote(after, stepId) : {}),
          ...(note ? { note } : {}),
        });
        if (!asked) return edit(context, photoId, change, notes);
        const rest = change(seen.document);
        const said = await deps.perspective(context, seen.id, asked, {
          document: rest ? settle(seen.document, rest) : seen.document,
          lens: stepId,
        });
        const found = 'found' in said ? said.found : null;
        const why =
          'found' in said
            ? said.found.said && TOLD[said.found.said]
            : `Not straightened: ${whyNot(said.problem, asked)}`;
        return edit(
          context,
          seen.id,
          (photo, others) =>
            chained(photo, [
              change,
              (now) =>
                found?.changes
                  ? setPerspective(now, found.perspective, others, stepId)
                  : null,
            ]),
          (after) => ({ ...notes(after), ...(why ? { note: why } : {}) }),
          { unchanged: `Nothing changed. ${why}` },
        );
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
        'Moves a step or a layer one place up (drawn later, over the next one, whatever that is) or down; past the end of the layer it is in, out of it. over, under, in: right over or under the layer `of`, in the layer that one is in, or in it on top (as dragging it there). Canvas and export steps keep their place.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          direction: z
            .enum(['up', 'down', 'over', 'under', 'in'])
            .describe('Up: over the next one. Down: under the one below.'),
          of: z
            .string()
            .min(1)
            .nullable()
            .describe('For over, under and in: that stepId or groupId.'),
        })
        .describe('What to move, and which way.'),
      run: async ({ photoId, id, direction, of }, context) =>
        edit(context, photoId, (photo) => {
          find(photo, id);
          if (direction === 'up' || direction === 'down') {
            return moveLayersBy(photo, [id], direction === 'up' ? 1 : -1);
          }
          if (!of)
            throw new Error(`Say which layer (of) it goes ${direction}.`);
          find(photo, of);
          return moveLayers(photo, [id], { at: direction, id: of });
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
        'Puts a copy of every step of one photo on each of the other open photos (or those in `to`), in place of what they had, as "Use these layers on all photos" does. With `only`, syncs just those parts of its settings, as Lightroom’s Sync Settings: say white-balance and tone, never the crop; each part is set as the photo has it (reset where it has none), the rest kept; `to` may then name works in Recent that aren’t open (list_recent’s workId), changed at once without opening them (no undo; needs permission to make changes). Steps that bring in other photos (a collage, a PDF’s pages), a face’s points and what is set on a RAW’s own camera data (layer:raw; the result says which values) are not copied. Each photo gets it as its own change (one undo). `action` match_exposures instead sets their exposure (Adjust’s −100–100; a RAW’s in stops on its camera data) so each comes out as bright as this photo, measured on the pictures, as Lightroom’s Match Total Exposures; auto sets white balance and tone (`only` those) from what each photo shows (this one, or those in `to`, each measured on its own), as Lightroom’s Auto, a RAW’s exposure (stops), temperature and tint on its camera data; nudge moves values by `by` from where each photo has them (this one, or those in `to`, works in Recent too), so they stay apart, as Lightroom’s Quick Develop; auto_sync_on turns on Auto Sync (needs permission to make changes): until auto_sync_off, each change to this photo’s own settings (not its layers; `only` those parts) is made on them too. Develop presets (Lightroom’s, the person’s own, kept on the device): save_preset keeps this photo’s settings of `only` (every part it has when null; never layers or export) by `preset.name`, in place of one by that name, with the files its settings name (a LUT’s table; a mask of this photo’s own pixels or layers stays with it); apply_preset puts `preset.name` on this photo or those in `to` (works in Recent too, at once: needs permission to make changes), `preset.amount`% of the way (100); remove_preset forgets one; list_presets lists them. Each returns the presets. lens_profile undoes each photo’s own lens (this one, or those in `to`) from its measured profile, found by the camera and lens its file names, as Lightroom’s Enable Profile Corrections (`lens.name` names one; find_lens lists them like it); what the camera undid already as it made its JPEG is left alone and told as `cameraUndid`; what a RAW’s own file tells of its lens goes before the measured and is told as `byItsFile`; lens_off takes it off. white_paper evens each (this one, or those in `to`) by an open photo of plain white paper taken with the same lens (`lens.paper`), as Lightroom’s Flat-Field Correction: the darkness and color toward the edges; without one it is taken off. add_lens adds a lens from an .lcp file’s text, for every photo; remove_lens forgets one added.',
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
          by: z
            .partialRecord(z.enum(NUDGE_KEYS), z.number())
            .nullish()
            .describe(
              'nudge: how far each value moves, up or down: exposure in stops (0.33), the others in their units of −100–100 (5).',
            ),
          preset: z
            .object({
              name: z.string().min(1),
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
              again: z
                .boolean()
                .optional()
                .describe('Undo even what the camera undid already.'),
              paper: z
                .string()
                .optional()
                .describe('white_paper: the photoId of the white paper.'),
              light: z.number().min(0).max(100).optional(),
              color: z.number().min(0).max(100).optional(),
              file: z
                .string()
                .optional()
                .describe('add_lens: an .lcp file’s text.'),
            })
            .nullish()
            .describe(
              'lens_profile: the lens, and how much of its distortion and vignetting to undo (%, 100); white_paper: how much of the light’s and the color’s unevenness (`light` 0 only evens color).',
            ),
        })
        .describe('The photo whose layers to copy, to which, and what.'),
      run: async ({ photoId, to, only, action, by, preset, lens }, context) => {
        if (action?.endsWith('_presets') || action?.endsWith('_preset')) {
          return jsonResult(
            await developPresets(context, photoId, action, to, only, preset),
          );
        }
        if (action === 'add_lens' || action === 'remove_lens') {
          return jsonResult(await ownLens(deps, context, action, lens ?? null));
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
        if (action === 'white_paper') {
          return jsonResult({
            photos: await whitePapers(
              deps,
              edit,
              context,
              to ? [...new Set(to)] : [photo.id],
              lens ?? null,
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
        if (action === 'nudge') {
          const ids = to ? [...new Set(to)] : [photo.id];
          return jsonResult(
            await nudgePhotos(deps, edit, context, ids, by ?? null),
          );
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
            ...leftNote(photo.document, only),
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
              : copyAll(target, photo.document, photo.name),
          );
          // Whether each took it; what every photo now holds is the same.
          results.push({ photoId: other, ...takenOf(result) });
        }
        const left = leftNote(photo.document, only);
        if (!kept.length || !only) {
          return jsonResult({ from: photo.id, photos: results, ...left });
        }
        const synced = await deps.syncWorks(context, photo.id, kept, only);
        const works = kept
          .filter((id) => !synced.missing.includes(id))
          .map((id) => ({ workId: id, changed: synced.changed.includes(id) }));
        return jsonResult({
          from: photo.id,
          photos: results,
          works,
          ...left,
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
