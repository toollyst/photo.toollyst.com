// Photoshop's Actions and Batch as a tool: edits recorded by name on the
// device (from a photo's undo steps, as they are made or after the fact)
// and played on other photos. Playing on an open photo is an edit,
// proposed or applied as every other; on works in Recent that aren't open
// it changes them at once, so it takes permission to make changes.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  type ActionSummary,
  actionSummary,
  type PhotoAction,
  type SkippedCommand,
} from '@photo/doc';
import { z } from 'zod';

import type { ActionKeeping, Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

/** An action in short: its commands' labels, those off or never played marked. */
const listed = (action: ActionSummary): JsonObject => ({
  id: action.id,
  name: action.name,
  commands: action.commands.map(
    (command): JsonObject => ({
      label: command.label,
      ...(command.on ? {} : { on: false }),
      ...(command.pixels ? { pixels: true } : {}),
    }),
  ),
});

/** Only what the caller gave. */
const given = ({
  on,
  values,
  anew,
  to,
  remove,
}: {
  on: boolean | null;
  values: Record<string, unknown> | null;
  anew: boolean | null;
  to: number | null;
  remove: boolean | null;
}) => ({
  ...(on === null ? {} : { on }),
  ...(values ? { values } : {}),
  ...(anew === null ? {} : { anew }),
  ...(to === null ? {} : { to }),
  ...(remove ? { remove } : {}),
});

/** What of an action was passed by, and why. */
const passed = (skipped: readonly SkippedCommand[] = []): JsonObject =>
  skipped.length
    ? { skipped: skipped.map(({ label, why }) => ({ label, why })) }
    : {};

export function actionTools(deps: Editing & ActionKeeping): Tool[] {
  const { edit } = editHelpers(deps);
  const missing = (id: string | null) =>
    new Error(`There is no action ${id ?? ''}: "list" lists them.`);
  /** The id of the action of this id or name, from the list. */
  const idOf = async (id: string | null) => {
    const key = id?.trim().toLowerCase();
    const action = (await deps.actions()).find(
      (each) => each.id === id || each.name.toLowerCase() === key,
    );
    if (!action) throw missing(id);
    return action.id;
  };
  const all = async () => (await deps.actions()).map(listed);
  return [
    tool({
      name: 'actions',
      title: 'Actions',
      description:
        'Photoshop’s Actions and Batch, kept on this device. "list": each action’s id, name and commands (`pixels`: of the photo recorded, never played). "record" starts recording the photo’s edits as `name`, each undo step a command (only edits made, as in Auto; undone ones drop out); "stop" keeps it. "from_history" keeps the last `count` undo steps as `name`. "play" plays `id` (or name) on the photo or on `on`: open photos, each one edit with what was skipped and why; what was worked out from the recorded photo (Auto, a level, its lens, a merge) is worked out from each; works in Recent not open change at once (needs permission to make changes). "change" renames (`name`) or sets `command` (`index` and what of it changes). "remove". Keeping needs Propose or Auto.',
      scope: 'read',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum([
          'list',
          'record',
          'stop',
          'from_history',
          'play',
          'change',
          'remove',
        ]),
        id: z.string().nullable().describe('The action’s id or name.'),
        name: z.string().nullable(),
        count: z.number().int().min(1).nullable(),
        on: z
          .array(z.string())
          .min(1)
          .nullable()
          .describe('play: photo ids, or workIds (list_recent).'),
        command: z
          .object({
            index: z.number().int().min(0),
            on: z.boolean().nullable(),
            values: z.record(z.string(), z.unknown()).nullable(),
            anew: z
              .boolean()
              .nullable()
              .describe(
                'Auto, a level…: worked out from each photo, or as on the first.',
              ),
            to: z.number().int().min(0).nullable().describe('Its new place.'),
            remove: z.boolean().nullable(),
          })
          .nullable(),
      }),
      run: async (input, context) => {
        const { action } = input;
        if (action === 'list') {
          return jsonResult({ actions: await all() });
        }
        if (action === 'play') {
          const chosen = await deps.action(input.id ?? '');
          if (!chosen) throw missing(input.id);
          const { photos } = deps.photos(context);
          const targets = input.on ?? [
            photoOf(deps, context, input.photoId).photo.id,
          ];
          const open = targets.filter((id) =>
            photos.some((photo) => photo.id === id),
          );
          const kept = targets.filter((id) => !open.includes(id));
          if (kept.length && !context.caller.scopes.includes('write')) {
            throw new Error(
              'Playing on works in Recent changes them at once, with no undo: it takes permission to make changes directly.',
            );
          }
          const results: JsonObject[] = [];
          for (const id of new Set(open)) {
            const { document } = photoOf(deps, context, id).photo;
            const played = await deps.playAction(id, document, chosen.id);
            const result = await edit(
              context,
              id,
              () => played,
              () => passed(played?.result.skipped),
              { unchanged: 'Nothing in it plays on this photo.' },
            );
            const data = (result.structuredContent ?? {}) as JsonObject;
            results.push({
              photoId: id,
              changed: data.changed ?? false,
              ...(data.proposed ? { proposed: true } : {}),
              ...(data.skipped ? { skipped: data.skipped } : {}),
            });
          }
          if (kept.length) {
            const done = await deps.playOnWorks(context, kept, chosen.id);
            for (const [id, played] of Object.entries(done.results)) {
              results.push({
                workId: id,
                changed: played.changed,
                ...passed(played.skipped),
              });
            }
            if (done.missing.length) {
              return jsonResult({
                action: chosen.name,
                photos: results,
                missing: done.missing,
              });
            }
          }
          return jsonResult({ action: chosen.name, photos: results });
        }
        if (!context.caller.scopes.includes('propose')) {
          throw new Error(
            `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
          );
        }
        let made: PhotoAction | null = null;
        switch (action) {
          case 'record': {
            const { photo } = photoOf(deps, context, input.photoId);
            if (!deps.startRecording(photo.id, input.name ?? 'Action')) {
              throw new Error('There is no such photo.');
            }
            return jsonResult({ recording: photo.id });
          }
          case 'stop':
            try {
              made = await deps.stopRecording();
            } catch (error) {
              const why = error instanceof Error ? error.message : `${error}`;
              throw new Error(
                `${why} The recording goes on: "stop" again keeps it.`,
              );
            }
            if (!made) {
              return jsonResult({ note: 'Nothing was recorded.' });
            }
            break;
          case 'from_history': {
            const { photo } = photoOf(deps, context, input.photoId);
            made = await deps.actionFromHistory(
              photo.id,
              input.count ?? 1,
              input.name ?? 'Action',
            );
            if (!made) throw new Error('The photo has no undo steps to keep.');
            break;
          }
          case 'change': {
            const command = input.command && {
              index: input.command.index,
              ...given(input.command),
            };
            made = await deps.changeAction(await idOf(input.id), {
              ...(input.name ? { name: input.name } : {}),
              ...(command ? { command } : {}),
            });
            if (!made) {
              return jsonResult({ note: 'Nothing changed.' });
            }
            break;
          }
          case 'remove':
            await deps.removeAction(await idOf(input.id));
            return jsonResult({ actions: await all() });
        }
        return jsonResult(listed(actionSummary(made as PhotoAction)));
      },
    }),
  ];
}
