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
  chained,
  LIBRARY_KINDS,
  type LibraryEntry,
  libraryPart,
  type PhotoDocument,
  placeElement,
  readElement,
  type SharedItems,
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

/** Layers of the library whole, with where they come from and the files they draw. */
async function elementsOf(
  { elements = [] }: SharedItems,
  assets: Readonly<Record<string, Blob>> = {},
) {
  const read = await Promise.all(
    elements.map(async ({ id, name, style: { file, picture = '' } }) => {
      const blob = assets[file];
      const element = blob && readElement(await blob.text());
      if (!element) return null;
      const { root, groups } = element;
      const { [picture]: _seen, ...files } = assets;
      return {
        element: {
          ...element,
          groups: { ...groups, [root]: { ...groups[root], name } },
        },
        from: { id, was: file },
        files,
      };
    }),
  );
  return read.flatMap((each) => each ?? []);
}

export function sharedLibraryTools(deps: Editing & SharedLibrary): Tool[] {
  const { edit } = editHelpers(deps);
  const newsOf = async (photo: () => string): Promise<JsonObject[]> => {
    let id: string;
    try {
      id = photo();
    } catch {
      return [];
    }
    return (await deps.libraryNews(id)).map(
      ({ id, own, kind, name, edited }): JsonObject => ({
        id,
        own,
        kind,
        name,
        // Changed on the photo too: following undoes that.
        ...(edited ? { edited } : {}),
      }),
    );
  };
  return [
    tool({
      name: 'libraries',
      title: 'Libraries',
      description:
        'The library on this device (Illustrator’s and Photoshop’s Libraries): layers whole (`elements`: a logo, a badge), swatches and character, paragraph and graphic styles to use in any photo. "list" gives each item’s id and name, and what of the photo came from it and is made anew there since (`changed`). "save" keeps items of the photo’s library (get_photo’s `library`: `ids`, else all, of `kinds`) in it, or `layers` (step or layer ids) of the photo as it is now, whole, by `name`; one by a name it has replaces it, a layer the one it came from (Propose or Auto, done at once). "use" copies items (`ids`, else all but layers) into the photo under new ids (an edit; returns them); a layer goes on top, its middle at `at` (0–1), else where it was. "follow" makes what of the photo is `changed` (its `ids`, else all) as the library has it now: place, size and opacity stay (an edit). "remove" forgets `ids`.',
      scope: 'read',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['list', 'save', 'use', 'follow', 'remove']),
        ids: z.array(z.string()).nullable(),
        kinds: z.array(z.enum(LIBRARY_KINDS)).nullable(),
        layers: z.array(z.string()).nullable(),
        name: z.string().nullable(),
        at: z.object({ x: z.number(), y: z.number() }).nullable(),
      }),
      run: async (
        { photoId, action, ids, kinds, layers, name, at },
        context,
      ) => {
        if (action === 'follow') {
          const { photo } = photoOf(deps, context, photoId);
          const updates = (await deps.libraryNews(photo.id)).filter(
            ({ id, own }) => !ids || ids.includes(id) || ids.includes(own),
          );
          const make = await deps.following(photo.id, updates);
          return edit(
            context,
            photo.id,
            make,
            (_after, made) => ({ ids: made.result as string[] }),
            { unchanged: 'The photo has what the library has.' },
          );
        }
        if (action === 'use') {
          const { photo } = photoOf(deps, context, photoId);
          const { items, ...files } = await deps.sharedLibraryItems(ids);
          const elements = ids ? await elementsOf(items, files.assets) : [];
          return edit(
            context,
            photo.id,
            (now) => {
              const placed: string[] = [];
              const taken = takeFromLibrary(now, items, files);
              const made = chained(now, [
                () => taken,
                ...elements.map(
                  ({ element, from }) =>
                    (then: PhotoDocument) => {
                      const put = placeElement(
                        then,
                        element,
                        from,
                        photo.frame,
                        at,
                      );
                      placed.push(put.result);
                      return put;
                    },
                ),
              ]);
              return (
                made && {
                  ...made,
                  label: 'Use from library',
                  assets: {
                    ...taken?.assets,
                    ...Object.assign({}, ...elements.map((each) => each.files)),
                  },
                  result: [...(taken?.result ?? []), ...placed],
                }
              );
            },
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
            if (layers) {
              const [first] = layers;
              const group = photo.document.groups[first];
              const there = await deps.sharedLibrary();
              const called = name ?? group?.name ?? 'Layer';
              const over = there.find(
                ({ id, kind, name: has }) =>
                  kind === 'elements' &&
                  (layers.length === 1 && group?.from
                    ? id === group.from.id
                    : has === called),
              )?.id;
              const kept = await deps.keepLayers(
                photo.id,
                layers,
                called,
                over,
              );
              return jsonResult({ elements: [kept] });
            }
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
        const told = listed(await deps.sharedLibrary());
        // Asked with no photo open, it is the library alone.
        const changed =
          action === 'list'
            ? await newsOf(() => photoOf(deps, context, photoId).photo.id)
            : [];
        return jsonResult({
          ...told,
          ...(changed.length ? { changed } : {}),
        });
      },
    }),
  ];
}
