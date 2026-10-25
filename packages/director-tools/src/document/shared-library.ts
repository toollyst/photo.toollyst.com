// Illustrator's and Photoshop's Libraries as a tool: swatches, named
// styles, brushes and custom shapes kept on the device, apart from any
// photo, with the files their styles name, saved from one photo's library
// (get_photo's `library`) and copied into another's. Keeping and
// forgetting change the device at once; using is an edit of the photo,
// proposed or applied as every other.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  LIBRARY_KINDS,
  type LibraryEntry,
  libraryPart,
  takeFromLibrary,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, SharedLibrary } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

/** A library in short: each item's id and name, and a swatch's color. */
const listed = (entries: readonly LibraryEntry[]): JsonObject =>
  Object.fromEntries(
    LIBRARY_KINDS.flatMap((kind) => {
      const items = entries.filter((entry) => entry.kind === kind);
      return items.length
        ? [
            [
              kind,
              items.map(
                ({ id, name, color }): JsonObject =>
                  color === undefined ? { id, name } : { id, name, color },
              ),
            ],
          ]
        : [];
    }),
  );

export function sharedLibraryTools(deps: Editing & SharedLibrary): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'libraries',
      title: 'Libraries',
      description:
        'The library on this device (Illustrator’s and Photoshop’s Libraries): swatches and character, paragraph and graphic styles to use in any photo. "list" gives each item’s id and name. "save" keeps items of the photo’s library (get_photo’s `library`: `ids`, else all, of `kinds`) in it; one by a name it has replaces it (Propose or Auto, done at once). "use" copies items (`ids`, else all) into the photo under new ids (an edit; returns them). "remove" forgets `ids`.',
      scope: 'read',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['list', 'save', 'use', 'remove']),
        ids: z.array(z.string()).nullable(),
        kinds: z.array(z.enum(LIBRARY_KINDS)).nullable(),
      }),
      run: async ({ photoId, action, ids, kinds }, context) => {
        if (action === 'use') {
          const { photo } = photoOf(deps, context, photoId);
          const { items, ...files } = await deps.sharedLibraryItems(ids);
          return edit(
            context,
            photo.id,
            (now) => takeFromLibrary(now, items, files),
            (_after, made) => ({ ids: made.result as string[] }),
            { unchanged: 'Nothing to copy: the photo has them all.' },
          );
        }
        if (action !== 'list') {
          if (!context.caller.scopes.includes('propose')) {
            throw new Error(
              `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
            );
          }
          if (action === 'save') {
            const { photo } = photoOf(deps, context, photoId);
            const own = photo.document.library ?? {};
            // Throws, saying why, when the device can't keep them.
            await deps.keepInSharedLibrary(
              libraryPart(own, ids, kinds),
              own.fonts ?? [],
            );
          } else {
            if (!ids?.length) throw new Error('remove takes `ids`.');
            await deps.removeFromSharedLibrary(ids);
          }
        }
        return jsonResult(listed(await deps.sharedLibrary()));
      },
    }),
  ];
}
