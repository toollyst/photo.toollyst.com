// The photo's history as a tool: what was done to it, edit by edit, and
// going straight to any of them (`undo` is one step). What was undone and
// then left as something else was done is there too, to bring back.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import { historyWords, leftOn, wayOf } from '@photo/doc';
import { plainText } from '@photo/engine';
import { z } from 'zod';

import type { Editing, HistoryEdit, PhotoHistory } from './deps';
import { PhotoId, photoOf } from './target';

/** How many edits a list gives unless told. */
const LISTED = 40;

const did = (edit: HistoryEdit) => historyWords(edit, { t: plainText });

export const historyTools = (deps: Editing & PhotoHistory): Tool[] => [
  tool({
    name: 'history',
    title: 'History of a photo',
    description:
      'The photo’s history, as its History list has it. "list": every edit done to it (`done` of `count`; those after are undone and can be redone), the last `limit` of them or those before `before`, each with what it did and who (an agent’s); `left`: edits undone there and then left as something else was done. "go" goes straight to where `entryId` is the last edit done (null: as before all of them), "bring_back" returns to what was left (`leftId`), and "clear" lets all of it go: the photo stays as it is, and what only its history kept leaves the device; only when the person asks for that, and they can take it back for a moment. These three need permission to change photos directly.',
    scope: 'read',
    readOnly: false,
    input: z
      .object({
        photoId: PhotoId,
        action: z
          .enum(['list', 'go', 'bring_back', 'clear'])
          .describe('What to do.'),
        entryId: z.string().min(1).nullish().describe('go: which edit.'),
        leftId: z
          .string()
          .min(1)
          .nullish()
          .describe('bring_back: which, from an edit’s `left`.'),
        before: z
          .string()
          .min(1)
          .nullish()
          .describe('list: those before this entryId.'),
        limit: z.number().int().min(1).nullish().describe('list: how many.'),
      })
      .describe('Which photo, and what to do.'),
    run: async (
      { photoId, action, entryId, leftId, before, limit },
      context,
    ) => {
      const { photo } = photoOf(deps, context, photoId);
      if (action !== 'list') {
        if (!context.caller.scopes.includes('write')) {
          throw new Error(
            'Going back in the history takes permission to make changes directly; suggest the change to the person instead.',
          );
        }
        if (action === 'bring_back' && !leftId) {
          throw new Error('bring_back takes a leftId, from list.');
        }
        if (action === 'clear') {
          const { undo, redo, left } = deps.photoHistory(context, photo.id);
          const edits =
            undo.length +
            redo.length +
            left.reduce((sum, { entries }) => sum + entries.length, 0);
          if (edits) deps.clearHistory(context, photo.id);
          return jsonResult({ photoId: photo.id, cleared: edits });
        }
        const gone = await deps.walkHistory(
          context,
          photo.id,
          leftId && action === 'bring_back'
            ? { leftId }
            : { entryId: entryId ?? null },
        );
        const { undo } = deps.photoHistory(context, photo.id);
        const last = undo.at(-1);
        return jsonResult({
          photoId: photo.id,
          changed: gone,
          done: undo.length,
          at: last ? did(last) : null,
          ...(gone
            ? {}
            : { note: 'It is there already, or there is no such edit.' }),
        });
      }
      const history = deps.photoHistory(context, photo.id);
      const way = wayOf(history);
      const end = before
        ? way.findIndex(({ id }) => id === before)
        : way.length;
      if (end < 0) {
        throw new Error(`There is no edit ${before} in the history.`);
      }
      const start = Math.max(0, end - (limit ?? LISTED));
      const left = (id: string | null): JsonObject => {
        const found = leftOn(history, id).map((each) => {
          const last = each.entries.at(-1) as HistoryEdit;
          return {
            leftId: each.id,
            edits: each.entries.length,
            last: did(last),
          };
        });
        return found.length ? { left: found } : {};
      };
      return jsonResult({
        photoId: photo.id,
        count: way.length,
        done: history.undo.length,
        entries: way.slice(start, end).map((edit, i) => ({
          entryId: edit.id,
          did: did(edit),
          ...(edit.note?.by ? { by: edit.note.by } : {}),
          ...(start + i >= history.undo.length ? { undone: true } : {}),
          ...left(edit.id),
        })),
        ...(start ? { earlier: start } : {}),
        // Left as the first edit was undone.
        ...(start ? {} : left(null)),
      });
    },
  }),
];
