// Lightroom's library as tools (docs/roadmap.md F14): stars, flags, color
// labels, keywords and IPTC text on photos, their files' metadata,
// collections and smart collections, snapshots and virtual copies. A photo
// is reached by its id, open (list_photos) or kept (list_recent's workId):
// they are the same. Saying something about a photo is not an edit of it:
// done at once. Going back to a snapshot is an edit, proposed or applied as
// every other.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  addCollection,
  COLOR_LABELS,
  type Collection,
  captureTimes,
  collectionItems,
  collectWorks,
  type FileFocus,
  type FileMetadata,
  historyBrushFlow,
  INFO_TEXTS,
  type InfoChange,
  isHand,
  isSet,
  type KeywordChange,
  type KeywordEntry,
  keywordPath,
  type LibraryItem,
  MAX_RATING,
  MAX_TEXT,
  type MetadataPreset,
  moveCollection,
  namedSnapshots,
  nextSnapshotName,
  openedLayers,
  orderWorks,
  type PhotoFilter,
  type PhotoInfo,
  readFilter,
  readMetadataPreset,
  removeCollection,
  removeSnapshot,
  renameCollection,
  renameSnapshot,
  restoreSnapshot,
  setSmartFilter,
  snapshotLayerCounts,
  snapshotLayers,
  takeSnapshot,
  withMetadataPreset,
  withoutMetadataPreset,
  writeKeywordFile,
} from '@photo/doc';
import type { Stroke } from '@photo/engine';
import { z } from 'zod';

import { strokeInput } from '../schema';
import type {
  Editing,
  Library,
  PlaceSharing,
  RecentWork,
  RecentWorks,
  WindowPorts,
} from './deps';
import { editHelpers, preparedOr } from './hand-over';
import {
  byPlace,
  PLACE_KEPT,
  placeRulesAllowed,
  placeRulesOut,
} from './places';
import { paintProblem, SMOOTHED } from './state';
import { PhotoId, photoOf } from './target';

/** A share of a picture, to a pixel of any. */
const fine = (share: number) => Math.round(share * 1e4) / 1e4;

const Day = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d$/)
  .describe('A day, YYYY-MM-DD.');

const Keyword = z.string().min(1).max(MAX_TEXT);

const Labels = [...COLOR_LABELS, 'none'] as const;

/** A place on Earth. */
const Place = z.object({
  latitude: z.number().min(-90).max(90).describe('Degrees, north positive.'),
  longitude: z.number().min(-180).max(180).describe('Degrees, east positive.'),
});

/** Which photos to find, as a Lightroom library filter or smart collection. */
export const FilterInput = z
  .object({
    match: z
      .enum(['all', 'any'])
      .optional()
      .describe('Every rule given must hold (all, the default) or any one.'),
    minRating: z.number().int().min(0).max(MAX_RATING).optional(),
    maxRating: z.number().int().min(0).max(MAX_RATING).optional(),
    flags: z
      .array(z.enum(['pick', 'reject', 'none']))
      .optional()
      .describe('Any of these; none: neither picked nor rejected.'),
    labels: z
      .array(z.enum(Labels))
      .optional()
      .describe('Any of these color labels; none: no label.'),
    keywords: z
      .array(Keyword)
      .optional()
      .describe('Has every one (its own or its file’s).'),
    edited: z
      .boolean()
      .optional()
      .describe('Has layers (true), or nothing done yet (false).'),
    people: z
      .array(z.string().min(1))
      .optional()
      .describe('Has every one of these people (People view names).'),
    text: z
      .string()
      .min(1)
      .optional()
      .describe('Words in its name, title, caption or keywords.'),
    camera: z
      .string()
      .min(1)
      .optional()
      .describe('Words in its camera or lens.'),
    editedFrom: Day.optional(),
    editedTo: Day.optional(),
    editedWithinDays: z.number().int().min(1).max(36_500).optional(),
    takenFrom: Day.optional().describe('Taken on or after, as its file says.'),
    takenTo: Day.optional(),
    located: z
      .boolean()
      .optional()
      .describe('Has a place (true) or none (false).'),
    near: Place.extend({
      km: z.number().positive().max(20_000).describe('How far, in km.'),
    })
      .optional()
      .describe('Taken within km of a place.'),
  })
  .describe(
    'Rules, each left out when not wanted: stars, flags, labels, keywords, edited, people, words, camera, days edited or taken, place.',
  );

export type FilterInputValue = z.infer<typeof FilterInput>;

const DAY_MS = 86_400_000;
const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** A filter as given (days) to one kept (ms). */
export function filterOf(input: FilterInputValue): PhotoFilter {
  const { editedFrom, editedTo, takenFrom, takenTo, ...rest } = input;
  return readFilter({
    ...rest,
    ...(editedFrom ? { editedFrom: dayStart(editedFrom) } : {}),
    ...(editedTo ? { editedTo: dayStart(editedTo) + DAY_MS - 1 } : {}),
    ...(takenFrom ? { takenFrom: dayStart(takenFrom) } : {}),
    ...(takenTo ? { takenTo: dayStart(takenTo) + DAY_MS - 1 } : {}),
  });
}

/** A kept filter (ms) as an agent gives one (days). */
function filterOut(filter: PhotoFilter): JsonObject {
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(filter)) {
    out[key] =
      /^(edited|taken)(From|To)$/.test(key) && typeof value === 'number'
        ? dayOf(value)
        : (value as JsonObject[string]);
  }
  return out;
}

/** A kept work as finding reads it. */
export const itemOf = (work: RecentWork): LibraryItem => ({
  id: work.id,
  name: work.name,
  createdAt: work.createdAt,
  updatedAt: work.editedAt,
  edited: work.edited,
  info: work.info,
  file: work.file,
  ...(work.people ? { people: work.people } : {}),
  ...(work.broader ? { broader: work.broader } : {}),
});

/** What is said about a photo, only what is set. */
export function infoOut(info: PhotoInfo): JsonObject {
  const out: JsonObject = {};
  if (info.rating) out.rating = info.rating;
  if (info.flag) out.flag = info.flag;
  if (info.label) out.label = info.label;
  if (info.keywords.length) out.keywords = info.keywords;
  if (info.location) out.location = info.location;
  for (const key of Object.keys(INFO_TEXTS) as (keyof typeof INFO_TEXTS)[]) {
    const text = info[key];
    if (text) out[key] = text;
  }
  return out;
}

const fileOut = (file: FileMetadata): JsonObject => {
  const { gps, keywords, ...rest } = file;
  return {
    ...rest,
    ...(gps
      ? { gps: { latitude: gps.latitude, longitude: gps.longitude } }
      : {}),
    ...(keywords?.length ? { keywords } : {}),
  };
};

const thousandths = (n: number) => Math.round(n * 1000) / 1000;

const focusOut = ({
  places,
  sure,
}: Pick<FileFocus, 'places' | 'sure'>): JsonObject => ({
  places: places.map(
    (place): JsonObject =>
      Object.fromEntries(
        Object.entries(place).map(([key, n]) => [key, thousandths(n)]),
      ),
  ),
  sure,
});

const Ids = z
  .array(
    z
      .string()
      .min(1)
      .describe('A photo: its photoId (list_photos) or workId (list_recent).'),
  )
  .min(1);

const Text = (what: string, max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .describe(`${what}; "" clears it, null leaves it.`);

/** Soft edges, as Photoshop's History Brush has by default. */
const HISTORY_SOFT = 50;

const HistoryStroke = strokeInput({
  erase: z
    .boolean()
    .nullish()
    .describe('True takes back what earlier strokes painted.'),
  soft: z
    .number()
    .min(0)
    .max(100)
    .nullish()
    .describe('How much the edge fades, 0 hard to 100 fully soft (50).'),
}).describe('A stroke.');

export function libraryTools(
  deps: Library & Editing & RecentWorks & WindowPorts & PlaceSharing,
): Tool[] {
  const { edit } = editHelpers(deps);

  /** The collection by id, or throws saying which there are. */
  const collectionOf = (collections: Collection[], id: string | null) => {
    const found = collections.find((each) => each.id === id);
    if (!found) {
      throw new Error(
        `There is no collection ${id}. list_collections lists them.`,
      );
    }
    return found;
  };

  const collectionOut = async (
    context: ToolContext,
    collection: Collection,
  ): Promise<JsonObject> => {
    const where: JsonObject =
      collection.in === undefined ? {} : { in: collection.in };
    if (isHand(collection)) {
      return {
        collectionId: collection.id,
        name: collection.name,
        ...where,
        works: collection.works,
      };
    }
    if (isSet(collection)) {
      return {
        collectionId: collection.id,
        name: collection.name,
        ...where,
        set: true,
      };
    }
    // Which photos a rule by place finds would say where they were taken.
    if (byPlace(collection.smart) && !deps.sharesLocation(context)) {
      return {
        collectionId: collection.id,
        name: collection.name,
        ...where,
        smart: filterOut(placeRulesOut(collection.smart)),
        note: `It finds photos by where they were taken: its works are left out. ${PLACE_KEPT}`,
      };
    }
    const items = (await deps.recentWorks(context)).map(itemOf);
    return {
      collectionId: collection.id,
      name: collection.name,
      ...where,
      smart: filterOut(collection.smart),
      works: collectionItems(collection, items, Date.now()).map(
        (each) => each.id,
      ),
    };
  };

  return [
    tool({
      name: 'set_metadata',
      title: 'Rate, flag, label, tag',
      description:
        'What is said about photos, as Lightroom’s library: stars, a flag (pick or reject), a color label, keywords, title, caption, creator, copyright, and where it was taken (kept with the work, never written into the person’s file; an export may carry them). Open photos and works in Recent alike. Not an edit: done at once, no undo. Returns which changed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          ids: Ids.describe('The photos.'),
          rating: z
            .number()
            .int()
            .min(0)
            .max(MAX_RATING)
            .nullable()
            .describe('Stars, 0 takes them off; null leaves them.'),
          flag: z
            .enum(['pick', 'reject', 'none'])
            .nullable()
            .describe('none takes the flag off; null leaves it.'),
          label: z
            .enum(Labels)
            .nullable()
            .describe('A color label; none takes it off; null leaves it.'),
          keywords: z
            .array(Keyword)
            .nullable()
            .describe('Every keyword, in place of theirs; null leaves them.'),
          addKeywords: z
            .array(Keyword)
            .nullable()
            .describe('Keywords to add to theirs.'),
          removeKeywords: z
            .array(Keyword)
            .nullable()
            .describe('Keywords to take off (ignoring case).'),
          title: Text('A title', INFO_TEXTS.title),
          caption: Text('A caption', INFO_TEXTS.caption),
          creator: Text('Who made it', INFO_TEXTS.creator),
          copyright: Text('Its copyright', INFO_TEXTS.copyright),
          location: z
            .union([Place, z.literal('none')])
            .nullable()
            .optional()
            .describe(
              'Where it was taken, over its file’s; "none" takes it off.',
            ),
          taken: z
            .union([
              z
                .string()
                .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/)
                .describe('The first photo’s; the others move as much.'),
              z.object({ shiftMinutes: z.number().int().min(-1440).max(1440) }),
              z.literal('revert'),
            ])
            .nullable()
            .optional()
            .describe(
              'Edit Capture Time, over its file’s: "YYYY-MM-DDTHH:MM:SS", a shift, or "revert".',
            ),
        })
        .describe('Which photos, and what to say; null leaves a field.'),
      run: async ({ ids, flag, label, location, taken, ...rest }, context) => {
        if (taken) {
          // Each photo's own time: what it shows now, moved as asked.
          const items = [];
          for (const id of ids) {
            const known = await deps.metadata(context, id);
            if (known) items.push({ id, info: known.info, file: known.file });
          }
          const times = captureTimes(
            items,
            taken === 'revert'
              ? { revert: true }
              : typeof taken === 'string'
                ? { to: taken }
                : { shift: taken.shiftMinutes },
          );
          for (const [id, time] of times) {
            await deps.setInfo(context, [id], { taken: time });
          }
          if (
            flag === null &&
            label === null &&
            !location &&
            Object.values(rest).every((value) => value === null)
          ) {
            return jsonResult({
              changed: [...times.keys()],
              taken: Object.fromEntries(times),
            });
          }
        }
        const change: InfoChange = {};
        if (location) change.location = location === 'none' ? null : location;
        for (const [key, value] of Object.entries(rest)) {
          if (value !== null) (change as Record<string, unknown>)[key] = value;
        }
        if (flag !== null) change.flag = flag === 'none' ? null : flag;
        if (label !== null) change.label = label === 'none' ? null : label;
        if (!Object.keys(change).length) {
          throw new Error(
            'Nothing to say: give a rating, flag, label, keywords or text.',
          );
        }
        const done = await deps.setInfo(context, ids, change);
        return jsonResult({
          changed: done.changed,
          ...(done.missing.length
            ? {
                missing: done.missing,
                note: 'No photo has these ids: list_photos and list_recent list them.',
              }
            : {}),
        });
      },
    }),
    tool({
      name: 'rename_photos',
      title: 'Rename photos',
      description:
        'Names many photos at once by a rule, in the order given, as Lightroom’s Rename Photos: what they are called in the app and when exported. What a name ends with (.jpg) stays, and two that would be the same are told apart. The person’s files keep their names. Open photos and works in Recent alike. Done at once; the names they had are returned, to name them back.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          ids: Ids.describe('The photos, in the order they are numbered.'),
          template: z
            .string()
            .min(1)
            .describe(
              'The name, with {name} (as it is) {n} {n:3} (a number, of three digits) {taken} {date} (today) {title} {caption} {rating} {camera} {width} {height}.',
            ),
          start: z
            .number()
            .int()
            .min(0)
            .nullable()
            .describe('The first number (default 1).'),
        })
        .describe('Which photos, and how they are called.'),
      run: async ({ ids, template, start }, context) =>
        jsonResult({
          renamed: await deps.renamePhotos(context, ids, {
            template,
            start: start ?? 1,
          }),
        }),
    }),
    tool({
      name: 'get_metadata',
      title: 'Read photos’ metadata',
      description:
        'What is said about photos (stars, flag, label, keywords, title, caption, creator, copyright) and what each one’s file says about itself (camera, lens, focal length in mm, ISO, shutter in seconds, aperture, when taken, GPS, and the words written in it). focus: where the camera focused, each a middle and size 0–1 of the photo as edited; sure: it says it was sharp there. Only what is set is given.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({ ids: Ids.describe('The photos.') })
        .describe('Which photos.'),
      run: async ({ ids }, context) => {
        const photos: JsonObject[] = [];
        for (const id of ids) {
          const found = await deps.metadata(context, id);
          photos.push(
            found
              ? {
                  id,
                  name: found.name,
                  ...infoOut(found.info),
                  ...(found.file ? { file: fileOut(found.file) } : {}),
                  ...(found.focus ? { focus: focusOut(found.focus) } : {}),
                }
              : { id, missing: true },
          );
        }
        return jsonResult({ photos });
      },
    }),
    tool({
      name: 'list_collections',
      title: 'List collections',
      description:
        'The collections of photos, as Lightroom’s: chosen by hand (works), or smart (a filter; its works are whichever it finds now). Each with its collectionId and its workIds; list_recent with collection lists their photos.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const collections = await deps.collections(context);
        return jsonResult({
          collections: await Promise.all(
            collections.map((each) => collectionOut(context, each)),
          ),
        });
      },
    }),
    tool({
      name: 'collection',
      title: 'Collections',
      description:
        'Collections of photos, as Lightroom’s. "create" one of workIds, smart with a filter, or a `set` that holds others (`into` puts it in a set); "put_in" a set (`into`, null for none); "order" puts workIds before `before` (null: last), its own order; "rename"; "remove" (its photos stay); "add" and "take_out" workIds (not a smart one); "set_filter" of a smart one. Done at once. Returns the collection.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          action: z
            .enum([
              'create',
              'rename',
              'remove',
              'add',
              'take_out',
              'set_filter',
              'put_in',
              'order',
            ])
            .describe('What to do.'),
          collectionId: z
            .string()
            .min(1)
            .nullable()
            .describe('Which one, from list_collections; null to create.'),
          name: z
            .string()
            .min(1)
            .nullable()
            .describe('create, rename: its name.'),
          workIds: z
            .array(z.string().min(1))
            .nullable()
            .describe(
              'create, add, take_out: the photos (workIds or photoIds).',
            ),
          filter: FilterInput.nullable().describe(
            'create (makes it smart), set_filter: which photos it holds.',
          ),
          set: z
            .boolean()
            .nullish()
            .describe('create: true makes a set of collections.'),
          into: z
            .string()
            .nullish()
            .describe('create, put_in: the collectionId of a set; null: none.'),
          before: z
            .string()
            .nullish()
            .describe('order: the workId they go before; null: last.'),
        })
        .describe('The action and what it needs.'),
      run: async (
        { action, collectionId, name, workIds, filter, set, into, before },
        context,
      ) => {
        placeRulesAllowed(deps, context, filter && filterOf(filter));
        let id = collectionId;
        const next = await deps.changeCollections(context, (collections) => {
          let changed: Collection[] | null;
          if (action === 'create') {
            if (!name) throw new Error('create takes a name.');
            const made = addCollection(
              collections,
              name,
              set
                ? { set: true }
                : filter
                  ? { smart: filterOf(filter) }
                  : { works: workIds ?? [] },
              undefined,
              into ?? null,
            );
            changed = made.collections;
            id = made.id;
          } else {
            const collection = collectionOf(collections, collectionId);
            if (action === 'rename') {
              if (!name) throw new Error('rename takes a name.');
              changed = renameCollection(collections, collection.id, name);
            } else if (action === 'remove') {
              changed = removeCollection(collections, collection.id);
            } else if (action === 'put_in') {
              changed = moveCollection(
                collections,
                collection.id,
                into ?? null,
              );
              if (!changed) {
                throw new Error(
                  'It is there, or into is no set it can go in: list_collections says which are sets.',
                );
              }
            } else if (action === 'order') {
              if (!workIds?.length) throw new Error('order takes workIds.');
              changed = orderWorks(
                collections,
                collection.id,
                workIds,
                before ?? null,
              );
            } else if (action === 'set_filter') {
              if (!filter) throw new Error('set_filter takes a filter.');
              changed = setSmartFilter(
                collections,
                collection.id,
                filterOf(filter),
              );
              if (!changed) throw new Error(`${collection.name} isn’t smart.`);
            } else {
              if (!workIds?.length) throw new Error(`${action} takes workIds.`);
              changed = collectWorks(
                collections,
                collection.id,
                workIds,
                action === 'take_out',
              );
              if (!changed) {
                throw new Error(
                  isSet(collection)
                    ? `${collection.name} holds collections, not photos.`
                    : `${collection.name} is smart: its filter decides what is in it.`,
                );
              }
            }
          }
          if (!changed) throw new Error('Nothing to do.');
          return changed;
        });
        if (!next) throw new Error('Nothing to do.');
        const now = next.find((each) => each.id === id);
        return jsonResult(
          now
            ? await collectionOut(context, now)
            : { collectionId: id, removed: true },
        );
      },
    }),
    tool({
      name: 'metadata_presets',
      title: 'Metadata presets',
      description:
        'Lightroom’s metadata presets: what is often said about photos (creator, copyright, a caption, keywords, stars, a label) kept by name. "list"; "save" keeps the fields given as `name` (in place of one by that name); "remove"; "apply" says it of `ids` (open photos or works in Recent, at once, no undo): its keywords added, the rest set. Returns the presets, or which photos changed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          action: z
            .enum(['list', 'save', 'remove', 'apply'])
            .describe('What to do.'),
          name: z
            .string()
            .min(1)
            .nullish()
            .describe('save, remove, apply: the preset.'),
          ids: Ids.nullish().describe('apply: the photos.'),
          rating: z.number().int().min(1).max(MAX_RATING).nullish(),
          label: z.enum(COLOR_LABELS).nullish(),
          keywords: z
            .array(Keyword)
            .nullish()
            .describe('save: keywords it adds.'),
          title: z.string().min(1).max(INFO_TEXTS.title).nullish(),
          caption: z.string().min(1).max(INFO_TEXTS.caption).nullish(),
          creator: z.string().min(1).max(INFO_TEXTS.creator).nullish(),
          copyright: z.string().min(1).max(INFO_TEXTS.copyright).nullish(),
        })
        .describe('What to do; save takes the fields it says.'),
      run: async ({ action, name, ids, ...fields }, context) => {
        const presets = deps.metadataPresets(context);
        const listed = (list: MetadataPreset[]) =>
          jsonResult({
            presets: list.map((each) => ({
              name: each.name,
              ...(each.change as JsonObject),
            })),
          });
        if (action === 'list') return listed(presets);
        if (!name) throw new Error(`${action} takes a name.`);
        if (action === 'save') {
          const preset = readMetadataPreset({ name, change: fields });
          if (!preset) {
            throw new Error(
              'A preset says something: give creator, copyright, keywords …',
            );
          }
          const next = withMetadataPreset(presets, preset);
          if (!deps.keepMetadataPresets(context, next)) {
            throw new Error('This device keeps no presets.');
          }
          return listed(next);
        }
        if (action === 'remove') {
          const next = withoutMetadataPreset(presets, name);
          if (!next) throw new Error(`There is no preset "${name}".`);
          deps.keepMetadataPresets(context, next);
          return listed(next);
        }
        const preset = presets.find(
          (each) => each.name.toLowerCase() === name.trim().toLowerCase(),
        );
        if (!preset) throw new Error(`There is no preset "${name}".`);
        if (!ids?.length) throw new Error('apply takes ids.');
        const done = await deps.setInfo(context, ids, preset.change);
        return jsonResult({
          changed: done.changed,
          ...(done.missing.length ? { missing: done.missing } : {}),
        });
      },
    }),
    tool({
      name: 'keywords',
      title: 'The Keyword List',
      description:
        'Lightroom’s Keyword List: keywords under others (Places › Europe › Paris), with synonyms, and private ones exports leave out. A photo keeps its own keywords (set_metadata); finding by a keyword (list_recent filter) finds the photos tagged with what is under it or a synonym, and an export writes the parents and synonyms too. "list"; "set" puts `name` under `parent` (made at the top if new; null to the top), sets `synonyms`, `private`, or renames it (`rename`, on the photos too); "remove" takes it out of the list, what was under it going under its parent (the photos keep the word). "bring" puts a Lightroom keyword file’s `text` into it, "file" gives the list as one. Returns the list as paths.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          action: z
            .enum(['list', 'set', 'remove', 'bring', 'file'])
            .describe('What to do.'),
          text: z
            .string()
            .nullish()
            .describe('bring: what a Lightroom keyword file says.'),
          name: z
            .string()
            .min(1)
            .max(MAX_TEXT)
            .nullish()
            .describe('set, remove: the keyword.'),
          parent: z
            .string()
            .min(1)
            .max(MAX_TEXT)
            .nullish()
            .describe('set: what it goes under; "" for the top.'),
          synonyms: z
            .array(z.string().min(1).max(MAX_TEXT))
            .nullish()
            .describe('set: its synonyms, in place of any; [] for none.'),
          private: z
            .boolean()
            .nullish()
            .describe('set: true leaves it out of exported files.'),
          rename: z
            .string()
            .min(1)
            .max(MAX_TEXT)
            .nullish()
            .describe('set: its new name.'),
        })
        .describe('What to do.'),
      run: async (input, context) => {
        const listed = (list: KeywordEntry[]) => ({
          keywords: list.map((each) => ({
            path: keywordPath(list, each.name).join(' › '),
            ...(each.synonyms ? { synonyms: each.synonyms } : {}),
            ...(each.private ? { private: true } : {}),
          })),
        });
        if (input.action === 'list') {
          return jsonResult(listed(await deps.keywordList(context)));
        }
        if (input.action === 'file') {
          return jsonResult({
            file: writeKeywordFile(await deps.keywordList(context)),
          });
        }
        if (input.action === 'bring') {
          const read = await deps.bringKeywordFile(context, input.text ?? '');
          if (!read) throw new Error('There are no keywords in text.');
          return jsonResult({
            added: read.added,
            ...(read.again.length ? { inTwoPlaces: read.again } : {}),
            ...listed(await deps.keywordList(context)),
          });
        }
        const { name } = input;
        if (!name) throw new Error(`${input.action} takes a name.`);
        if (input.action === 'remove') {
          const next = await deps.removeKeyword(context, name);
          if (!next) throw new Error(`"${name}" is not in the Keyword List.`);
          return jsonResult(listed(next));
        }
        const change: KeywordChange = {
          ...(input.parent != null
            ? { parent: input.parent.trim() ? input.parent : null }
            : {}),
          ...(input.synonyms != null ? { synonyms: input.synonyms } : {}),
          ...(input.private != null ? { private: input.private } : {}),
          ...(input.rename != null ? { rename: input.rename } : {}),
        };
        const next = await deps.setKeyword(context, name, change);
        if (!next) {
          throw new Error(
            'Nothing changed: set so already, a parent under the keyword, or a name another keyword has.',
          );
        }
        return jsonResult(listed(next));
      },
    }),
    tool({
      name: 'snapshots',
      title: 'Snapshots of a photo',
      description:
        'A photo’s snapshots, as Lightroom’s: its layers kept under a name to go back to. "list"; "take" one now (named "Snapshot N" unless a name is given); "restore" goes back to one as an edit (one undo; proposed when changes are proposed); "paint" is Photoshop’s History Brush: `strokes` paint back the picture as it was in one (or, with no snapshotId, as opened) on a layer on top, returning its stepId; "rename" and "remove" (direct changes only). Returns the snapshots; past 50, only those it touched, with `count` ("list" pages them after `after`, `limit` of them).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum(['list', 'take', 'restore', 'paint', 'rename', 'remove'])
            .describe('What to do.'),
          snapshotId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'restore, paint, rename, remove: which, from list; paint with null: the photo as opened.',
            ),
          name: z
            .string()
            .min(1)
            .nullable()
            .describe('take, rename: its name.'),
          strokes: z
            .array(HistoryStroke)
            .nullish()
            .describe('paint: where the History Brush goes.'),
          after: z
            .string()
            .min(1)
            .nullish()
            .describe('list: those after this snapshotId.'),
          limit: z.number().int().min(1).nullish().describe('list: how many.'),
        })
        .describe('Which photo, and what to do.'),
      run: async (
        { photoId, action, snapshotId, name, strokes, after, limit },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const snapshots = deps.snapshots(context, photo.id);
        const named = namedSnapshots(snapshots);
        // All of them when few; past that, those touched or a page, and
        // how many there are (and the id to list after, for more).
        const listed = (
          all: typeof snapshots,
          touched: string[] = [],
          paged = false,
        ): JsonObject => {
          const counts = snapshotLayerCounts(all);
          const layers = new Map(all.map(({ id }, i) => [id, counts[i]]));
          const list = namedSnapshots(all);
          const out = (each: (typeof list)[number]) => ({
            snapshotId: each.id,
            name: each.name,
            taken: new Date(each.at).toISOString().slice(0, 16),
            layers: layers.get(each.id) ?? 0,
          });
          if (!paged && list.length <= 50) return { snapshots: list.map(out) };
          if (!paged) {
            return {
              count: list.length,
              snapshots: list
                .map(out)
                .filter((each) => touched.includes(each.snapshotId)),
            };
          }
          const at = after ? list.findIndex((each) => each.id === after) : -1;
          // A page after one that's gone is said, never page 1 again.
          if (after && at < 0) {
            throw new Error(
              `There is no snapshot ${after} to list after. "list" without \`after\` starts again.`,
            );
          }
          const from = at + 1;
          const end = Math.min(list.length, from + (limit ?? 50));
          return {
            count: list.length,
            snapshots: list.slice(from, end).map(out),
            next: end < list.length ? list[end - 1].id : null,
          };
        };
        if (action === 'list') {
          return jsonResult({
            photoId: photo.id,
            ...listed(snapshots, [], !!after || !!limit || named.length > 50),
          });
        }
        if (action === 'take') {
          const next = takeSnapshot(
            snapshots,
            photo.document,
            name ?? nextSnapshotName(snapshots),
            Date.now(),
          );
          deps.saveSnapshots(context, photo.id, next);
          const taken = next[next.length - 1].id;
          return jsonResult({
            photoId: photo.id,
            snapshotId: taken,
            ...listed(next, [taken]),
          });
        }
        const snapshot = named.find((each) => each.id === snapshotId);
        if (action === 'paint' && (snapshot || !snapshotId)) {
          const given: Stroke[] = (strokes ?? []).map((stroke) => ({
            erase: !!stroke.erase,
            size: stroke.size,
            points: stroke.points.slice(0, stroke.points.length & ~1),
            soft: stroke.soft ?? HISTORY_SOFT,
          }));
          if (!given.length) throw new Error('paint takes strokes.');
          const ready = preparedOr(
            await historyBrushFlow(
              photo.document,
              {
                from: snapshot ? snapshotLayers(snapshots, snapshot.id) : null,
                opened: openedLayers(snapshots),
                source: { width: photo.width, height: photo.height },
                strokes: given,
              },
              deps.ports(context, photo.id),
            ),
            paintProblem,
          );
          return edit(
            context,
            photo.id,
            ready.make,
            (_after, { result: { stepId, smoothed } }) => ({
              stepId,
              ...(smoothed ? { note: SMOOTHED } : {}),
            }),
            { unchanged: 'There is nothing painted yet to erase.' },
          );
        }
        if (!snapshot) {
          throw new Error(
            `There is no snapshot ${snapshotId}. "list" lists them.`,
          );
        }
        if (action === 'restore') {
          return edit(
            context,
            photo.id,
            (now) => restoreSnapshot(now, snapshots, snapshot.id),
            () => ({ snapshotId: snapshot.id }),
            { unchanged: 'The layers are the snapshot’s already.' },
          );
        }
        // Renaming or removing one is at once, with no undo.
        if (!context.caller.scopes.includes('write')) {
          throw new Error(
            `To ${action} a snapshot takes permission to make changes directly; suggest it to the person instead.`,
          );
        }
        if (action === 'rename' && !name)
          throw new Error('rename takes a name.');
        const next =
          action === 'rename'
            ? renameSnapshot(snapshots, snapshot.id, name ?? '')
            : removeSnapshot(snapshots, snapshot.id);
        if (next) deps.saveSnapshots(context, photo.id, next);
        return jsonResult({
          photoId: photo.id,
          ...listed(next ?? [], action === 'rename' ? [snapshot.id] : []),
        });
      },
    }),
    tool({
      name: 'virtual_copy',
      title: 'Make a virtual copy',
      description:
        'A virtual copy, as Lightroom’s: a second photo on the same file with its own layers to develop another way (the file is never copied). An open photo’s copy opens with its layers; a work in Recent gets a copy there. Returns the copy’s id (a photoId when open, else a workId). With scan, Photoshop’s Crop and Straighten Photos: a scan of several photos becomes one work in Recent each, cut and straight. With small, Lightroom’s Smart Preview of a work: a 2560 px copy kept beside it, so it opens and is edited while its file is away.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          id: z
            .string()
            .min(1)
            .describe(
              'The photo: a photoId (list_photos) or workId (list_recent).',
            ),
          scan: z
            .union([
              z.enum(['find', 'split']),
              z
                .array(
                  z.object({
                    x: z.number().describe('Left edge before turning, 0–1.'),
                    y: z.number().describe('Top edge before turning, 0–1.'),
                    width: z.number().positive().describe('0–1 of the scan.'),
                    height: z.number().positive().describe('0–1 of the scan.'),
                    turn: z
                      .number()
                      .describe('Degrees clockwise about its middle.'),
                  }),
                )
                .min(1),
            ])
            .nullable()
            .default(null)
            .describe(
              '"find" the photos on a scan (boxes only, nothing made), "split" it where they are found, or split it at your own boxes. null: a plain copy.',
            ),
          small: z
            .enum(['keep', 'remove'])
            .nullable()
            .default(null)
            .describe(
              '"keep" a small copy of the work to edit while its file is away, or "remove" it. null: a plain copy.',
            ),
        })
        .describe('Which photo.'),
      run: async ({ id, scan, small }, context) => {
        if (small) {
          await deps.smallCopy(context, id, small === 'keep');
          return jsonResult({ workId: id, small: small === 'keep' });
        }
        if (scan) {
          const boxes =
            typeof scan === 'string'
              ? await deps.scanPhotos(context, id)
              : scan.map(({ turn, ...box }) => ({ ...box, rotation: turn }));
          const found = boxes.map(({ x, y, width, height, rotation }) => ({
            x: fine(x),
            y: fine(y),
            width: fine(width),
            height: fine(height),
            turn: Math.round(rotation * 100) / 100,
          }));
          if (scan === 'find' || !boxes.length) return jsonResult({ found });
          const workIds = await deps.splitScan(context, id, boxes);
          return jsonResult({
            workIds,
            ...(scan === 'split' ? { found } : {}),
          });
        }
        const copy = await deps.virtualCopy(context, id);
        return jsonResult(
          copy.open ? { photoId: copy.id } : { workId: copy.id, open: false },
        );
      },
    }),
  ];
}
