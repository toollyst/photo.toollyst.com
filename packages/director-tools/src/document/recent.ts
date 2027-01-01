// The works the person edited before (Home's Recent), to find one and open
// it again (design 07b: "Claude finds yesterday's photo and opens it"). A
// work is the photo's settings kept on this device, never a copy of it:
// opening one finds the photo where it is, or the app asks the person.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  collectionItems,
  filterItems,
  INFO_TEXTS,
  type InfoChange,
  isSmart,
  MAX_RATING,
  MAX_TEXT,
  type WatchSettings,
} from '@photo/doc';
import { z } from 'zod';

import type { Library, PlaceSharing, RecentWorks } from './deps';
import { FilterInput, filterOf, infoOut, itemOf } from './library';
import { byPlace, PLACE_KEPT, placeRulesAllowed } from './places';

const day = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The photos an import takes. */
const PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/tiff',
  'image/x-exr',
  'image/heic',
  'image/x-adobe-dng',
  'image/x-raw',
] as const;

/** A library's file, as export_photos makes one. */
const LIBRARY_TYPE = 'application/vnd.toollyst.photos+zip';

/** The most of one photo, and of one import, in bytes. */
const MAX_PHOTO = 16 * 1024 * 1024;
const MAX_IMPORT = 64 * 1024 * 1024;

/** What comes with imported photos: a preset, what is said of them. */
export const ImportWith = {
  preset: z
    .string()
    .min(1)
    .nullable()
    .describe('A develop preset’s name put on each; null none.'),
  amount: z
    .number()
    .min(0)
    .max(200)
    .nullable()
    .describe('How much of the preset, %; null 100.'),
  addKeywords: z
    .array(z.string().min(1).max(MAX_TEXT))
    .nullable()
    .describe('Keywords for each.'),
  creator: z
    .string()
    .max(INFO_TEXTS.creator)
    .nullable()
    .describe('Who made them.'),
  copyright: z
    .string()
    .max(INFO_TEXTS.copyright)
    .nullable()
    .describe('Their copyright.'),
  rating: z
    .number()
    .int()
    .min(0)
    .max(MAX_RATING)
    .nullable()
    .describe('Stars for each.'),
  duplicates: z
    .boolean()
    .nullable()
    .describe('Files a work has already come in again too.'),
};

type ImportFields = {
  [key in keyof typeof ImportWith]: z.infer<(typeof ImportWith)[key]>;
};

/** The import's options from its fields, null ones left out. */
export function importOptions({
  preset,
  amount,
  addKeywords,
  creator,
  copyright,
  rating,
  duplicates,
}: ImportFields) {
  const info: InfoChange = {
    ...(addKeywords ? { addKeywords } : {}),
    ...(creator !== null ? { creator } : {}),
    ...(copyright !== null ? { copyright } : {}),
    ...(rating !== null ? { rating } : {}),
  };
  return {
    ...(preset ? { preset } : {}),
    ...(amount !== null ? { amount } : {}),
    ...(Object.keys(info).length ? { info } : {}),
    ...(duplicates ? { duplicates } : {}),
  };
}

/** What an import says back: the new works, and what was left out. */
export const importedOut = (done: {
  imported: { workId: string; name: string; openedSmaller?: string }[];
  duplicates: string[];
  failed: string[];
}) => ({
  imported: done.imported,
  ...(done.duplicates.length ? { duplicates: done.duplicates } : {}),
  ...(done.failed.length ? { failed: done.failed } : {}),
});

export function recentTools(
  deps: RecentWorks & Library & PlaceSharing,
): Tool[] {
  return [
    tool({
      name: 'list_recent',
      title: 'List recent works',
      description:
        'The photos and canvases the person edited before, newest first, as Home’s Recent shows them: workId, name, the day it was last edited (YYYY-MM-DD, and today’s), its size, the agent that edited it last if any, whether it is open, and its stars, flag, label and keywords when set. Finds them by name, by a filter (stars, flag, label, keywords, edited, words, camera, days edited or taken), or in a collection. To find "yesterday’s photo" or the picks, then open_recent.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          name: z
            .string()
            .min(1)
            .nullable()
            .describe('Only works whose name has these words; null for all.'),
          filter: FilterInput.nullable()
            .default(null)
            .describe(
              'Only the works it finds, as a library filter; null for all.',
            ),
          collection: z
            .string()
            .min(1)
            .nullable()
            .default(null)
            .describe('Only the works in this collection (list_collections).'),
          shows: z
            .string()
            .min(1)
            .nullish()
            .describe(
              'Only works whose picture shows this, in words of any language ("a dog on a beach"), the closest first, as Lightroom’s Visual Search: looked at on the device by its model (models: looks).',
            ),
          limit: z
            .number()
            .int()
            .min(1)
            .nullable()
            .describe('At most this many, newest first; null for 20.'),
        })
        .describe('What to list.'),
      run: async ({ name, limit, filter, collection, shows }, context) => {
        const words = (name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        const now = Date.now();
        let works = (await deps.recentWorks(context)).filter((work) =>
          words.every((word) => work.name.toLowerCase().includes(word)),
        );
        placeRulesAllowed(deps, context, filter && filterOf(filter));
        if (filter) {
          const found = new Set(
            filterItems(works.map(itemOf), filterOf(filter), now).map(
              (each) => each.id,
            ),
          );
          works = works.filter((work) => found.has(work.id));
        }
        if (collection) {
          const all = (await deps.collections(context)).filter(
            // What a set holds by place isn't told of either.
            (each) =>
              each.id === collection ||
              !isSmart(each) ||
              !byPlace(each.smart) ||
              deps.sharesLocation(context),
          );
          const kept = all.find((each) => each.id === collection);
          if (!kept) {
            throw new Error(
              `There is no collection ${collection}. list_collections lists them.`,
            );
          }
          if (
            isSmart(kept) &&
            byPlace(kept.smart) &&
            !deps.sharesLocation(context)
          ) {
            throw new Error(
              `${kept.name} finds photos by where they were taken. ${PLACE_KEPT}`,
            );
          }
          const found = new Set(
            collectionItems(kept, works.map(itemOf), now, all).map(
              (each) => each.id,
            ),
          );
          works = works.filter((work) => found.has(work.id));
        }
        const look = shows ? await deps.worksShowing(context, shows) : null;
        if (look) {
          const byId = new Map(works.map((work) => [work.id, work]));
          works = look.ids.flatMap((id) => byId.get(id) ?? []);
        }
        return jsonResult({
          ...(look?.unseen ? { notLookedAtYet: look.unseen } : {}),
          today: day(Date.now()),
          works: works.slice(0, limit ?? 20).map((work) => ({
            workId: work.id,
            name: work.name,
            edited: day(work.editedAt),
            width: work.width,
            height: work.height,
            ...(work.photo === 'canvas' ? { canvas: true } : {}),
            ...(work.editedBy ? { editedBy: work.editedBy } : {}),
            ...(work.open ? { open: true } : {}),
            ...infoOut({
              ...work.info,
              title: null,
              caption: null,
              creator: null,
              copyright: null,
            }),
          })),
          ...(works.length > (limit ?? 20) ? { more: works.length } : {}),
        });
      },
    }),
    tool({
      name: 'import_photos',
      title: 'Import photos',
      description:
        'Lightroom’s Import: photos you bring (base64, at most 16 MB each) into Recent as works, none opened, with a develop preset (copy_to_all_photos list_presets) and keywords, creator, copyright and stars put on as they come in. A file a work has already is left out (Don’t Import Suspected Duplicates) unless duplicates. Returns each work’s id, then list_recent or open_recent. A library’s file (export_photos’ library) is joined to Recent, nothing of either lost: a photo edited in both is there as the one edited last and a copy; missing: whose files the person still has to find (Import › Find missing photos).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          files: z
            .array(
              z.object({
                name: z
                  .string()
                  .min(1)
                  .describe('Its file name, e.g. "IMG_0412.jpg".'),
                mimeType: z
                  .enum([...PHOTO_TYPES, LIBRARY_TYPE])
                  .describe('What kind of photo it is, or a library’s file.'),
                data: z
                  .string()
                  .min(1)
                  .describe('Its bytes, base64, without a data: prefix.'),
              }),
            )
            .min(1)
            .describe('The photos.'),
          ...ImportWith,
        })
        .describe('The photos and what comes with them; null leaves a field.'),
      run: async ({ files, ...fields }, context) => {
        let bytes = 0;
        const clean = files.map((file) => {
          const data = file.data.replace(/\s+/g, '');
          if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
            throw new Error(
              `${file.name}: data is not base64 (leave out any data: prefix).`,
            );
          }
          const size = (data.length * 3) / 4;
          if (size > MAX_PHOTO) {
            throw new Error(`${file.name} is larger than 16 MB.`);
          }
          bytes += size;
          return { ...file, data };
        });
        if (bytes > MAX_IMPORT) {
          throw new Error('Bring at most 64 MB at once: import the rest next.');
        }
        const libraries = [];
        for (const file of clean) {
          if (file.mimeType !== LIBRARY_TYPE) continue;
          libraries.push(await deps.bringLibrary(context, file));
        }
        const photos = clean.filter(
          ({ mimeType }) => mimeType !== LIBRARY_TYPE,
        );
        return jsonResult({
          ...(libraries.length ? { libraries } : {}),
          ...(photos.length
            ? importedOut(
                await deps.importPhotos(context, photos, importOptions(fields)),
              )
            : {}),
        });
      },
    }),
    tool({
      name: 'watch_folder',
      title: 'Watch a folder',
      description:
        'Lightroom’s Auto Import: folders whose new photos come into Recent by themselves, as they are, with a preset, keywords and a collection. "list" them with their ids; "add" has the person pick one in the app; "change" how one’s photos come in, or "stop" watching it (what came in stays).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          action: z.enum(['list', 'add', 'change', 'stop']),
          id: z
            .string()
            .min(1)
            .nullable()
            .default(null)
            .describe('The folder, from "list"; for change and stop.'),
          on: z
            .boolean()
            .nullable()
            .default(null)
            .describe('false: not looked in for now.'),
          subfolders: z
            .boolean()
            .nullable()
            .default(null)
            .describe('Its folders too (true at first).'),
          bring: z
            .boolean()
            .nullable()
            .default(null)
            .describe(
              'With add: the photos there already come in too (true by default).',
            ),
          preset: z
            .string()
            .nullable()
            .default(null)
            .describe('A develop preset by name; "" for none.'),
          amount: z
            .number()
            .min(0)
            .nullable()
            .default(null)
            .describe('How much of it, %; 100 at first.'),
          keywords: z
            .array(z.string().min(1))
            .nullable()
            .default(null)
            .describe('Put on each, in place of those set before.'),
          collection: z
            .string()
            .nullable()
            .default(null)
            .describe('Where they go (list_collections); "" for none.'),
        })
        .describe('What to do; null leaves a setting as it is.'),
      run: async ({ action, id, bring, ...fields }, context) => {
        const settings: Partial<WatchSettings> = {
          ...(fields.on === null ? {} : { on: fields.on }),
          ...(fields.subfolders === null
            ? {}
            : { subfolders: fields.subfolders }),
          ...(fields.preset === null ? {} : { preset: fields.preset || null }),
          ...(fields.amount === null ? {} : { amount: fields.amount }),
          ...(fields.keywords === null ? {} : { keywords: fields.keywords }),
          ...(fields.collection === null
            ? {}
            : { collection: fields.collection || null }),
        };
        if (action === 'add') {
          const added = await deps.watchFolder(context, {
            ...settings,
            bring: bring ?? true,
          });
          if (!added) return jsonResult({ id: null, canceled: true });
          return jsonResult({ id: added });
        }
        const all = await deps.watchedFolders(context);
        if (action !== 'list') {
          if (!all.some((each) => each.id === id)) {
            throw new Error(`No watched folder is ${id}. "list" has them.`);
          }
          if (action === 'stop') await deps.unwatchFolder(context, id ?? '');
          else await deps.setWatched(context, id ?? '', settings);
        }
        const now =
          action === 'list' ? all : await deps.watchedFolders(context);
        return jsonResult({
          folders: now.map((each) => ({
            id: each.id,
            folder: each.folder.name,
            ...(each.on ? {} : { on: false }),
            ...(each.state && each.state !== 'here'
              ? { state: each.state }
              : {}),
            ...(each.subfolders ? {} : { subfolders: false }),
            ...(each.preset
              ? { preset: each.preset, amount: each.amount }
              : {}),
            ...(each.keywords.length ? { keywords: each.keywords } : {}),
            ...(each.collection ? { collection: each.collection } : {}),
            cameIn: each.seen.length,
          })),
        });
      },
    }),
    tool({
      name: 'open_recent',
      title: 'Open a recent work',
      description:
        'Opens a work from list_recent with its layers, and makes it the photo being edited; its photoId is the workId. When this device can’t find the photo any more (moved, or never kept, as for a pasted picture), the app asks the person to pick it again and this says so: wait for them, then list_photos.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({ workId: z.string().min(1).describe('From list_recent.') })
        .describe('Which work.'),
      run: async ({ workId }, context) => {
        const opened = await deps.openRecent(context, workId);
        return jsonResult(
          'photoId' in opened
            ? {
                photoId: opened.photoId,
                ...(opened.openedSmaller
                  ? { openedSmaller: opened.openedSmaller }
                  : {}),
              }
            : { photoId: null, waiting: opened.waiting },
        );
      },
    }),
  ];
}
