// Lightroom's library side, as data and pure functions: what the person says
// about a photo (stars, a flag, a color label, keywords, a title and caption,
// who made it and its copyright), what its file says (camera, lens, exposure,
// when and where it was taken), and finding photos by them: a filter, kept
// collections and smart collections (a saved filter). The editor keeps these
// with each work (never in the person's file); the agent's tools filter with
// the same functions.

/** The color labels, in Lightroom's order. */
export const COLOR_LABELS = [
  'red',
  'yellow',
  'green',
  'blue',
  'purple',
] as const;

export type ColorLabel = (typeof COLOR_LABELS)[number];

/** Picked (a keeper) or rejected. */
export type Flag = 'pick' | 'reject';

/** The most stars. */
export const MAX_RATING = 5;

/** The longest keyword, title, creator, copyright; a caption may be longer. */
export const MAX_TEXT = 200;
export const MAX_CAPTION = 2000;

/**
 * What the person says about a photo, kept with its work (Lightroom's
 * rating, flag, label, keywords and IPTC fields). Never written into their
 * file; an export may carry title, caption, creator and copyright.
 */
export type PhotoInfo = {
  /** 0 (none) to 5 stars. */
  rating: number;
  flag: Flag | null;
  label: ColorLabel | null;
  /** In the order they were added, each once (ignoring case). */
  keywords: string[];
  title: string | null;
  caption: string | null;
  creator: string | null;
  copyright: string | null;
  /**
   * Where the person says it was taken (Lightroom's Map): over what its
   * file says. Left out when they said nothing.
   */
  location?: GeoPoint;
  /**
   * When the person says it was taken (Lightroom's Edit Capture Time), as
   * a camera writes it, "2026-09-29T18:35:12": over what its file says.
   * Left out when they said nothing.
   */
  taken?: string;
};

/** A place on Earth, in degrees: north and east are positive. */
export type GeoPoint = { latitude: number; longitude: number };

/** A place as kept: in range, to about 10 cm; null when it is none. */
export function readGeoPoint(raw: unknown): GeoPoint | null {
  if (!isObject(raw)) return null;
  const { latitude, longitude } = raw;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null;
  }
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return { latitude: round(latitude), longitude: round(longitude) };
}

export const NO_INFO: PhotoInfo = {
  rating: 0,
  flag: null,
  label: null,
  keywords: [],
  title: null,
  caption: null,
  creator: null,
  copyright: null,
};

/** The text fields a person writes, and how long each may be. */
export const INFO_TEXTS = {
  title: MAX_TEXT,
  caption: MAX_CAPTION,
  creator: MAX_TEXT,
  copyright: MAX_TEXT,
} as const;

export type InfoText = keyof typeof INFO_TEXTS;

/**
 * What a file says about itself (EXIF, IPTC, XMP), as read when it was
 * opened: anything it doesn't say is left out.
 */
export type FileMetadata = {
  /** Make and model, e.g. "FUJIFILM X-T5". */
  camera?: string;
  lens?: string;
  /** In mm. */
  focalLength?: number;
  /** In mm, as on a full frame: the camera's crop factor is this over `focalLength`. */
  focal35?: number;
  iso?: number;
  /** Exposure time in seconds (1/250 → 0.004). */
  shutter?: number;
  /** The f-number. */
  aperture?: number;
  /** When it was taken, as the camera wrote it: "2026-09-29T18:35:12". */
  taken?: string;
  /** Where, in degrees: north and east are positive. */
  gps?: GeoPoint;
  title?: string;
  caption?: string;
  creator?: string;
  copyright?: string;
  keywords?: string[];
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const clean = (text: string, max: number) =>
  text.replace(/\s+/g, ' ').trim().slice(0, max);

/** A keyword as kept: one line, trimmed. Empty when there is nothing to keep. */
export const cleanKeyword = (keyword: string) => clean(keyword, MAX_TEXT);

/** Keywords each once (ignoring case), in order, none empty; as many as given. */
export function uniqueKeywords(keywords: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const each of keywords) {
    const keyword = cleanKeyword(each);
    const key = keyword.toLowerCase();
    if (!keyword || seen.has(key)) continue;
    seen.add(key);
    kept.push(keyword);
  }
  return kept;
}

const textOf = (value: unknown, max: number) => {
  if (!isString(value)) return null;
  // A caption keeps its lines; the others are one line.
  const text =
    max === MAX_CAPTION ? value.trim().slice(0, max) : clean(value, max);
  return text || null;
};

/** What the person said about a photo, read back; what isn't there is unset. */
export function readInfo(raw: unknown): PhotoInfo {
  if (!isObject(raw)) return NO_INFO;
  const rating = Number(raw.rating);
  return {
    rating: Number.isFinite(rating)
      ? Math.max(0, Math.min(MAX_RATING, Math.round(rating)))
      : 0,
    flag: raw.flag === 'pick' || raw.flag === 'reject' ? raw.flag : null,
    label: COLOR_LABELS.includes(raw.label as ColorLabel)
      ? (raw.label as ColorLabel)
      : null,
    keywords: Array.isArray(raw.keywords)
      ? uniqueKeywords(raw.keywords.filter(isString))
      : [],
    title: textOf(raw.title, INFO_TEXTS.title),
    caption: textOf(raw.caption, INFO_TEXTS.caption),
    creator: textOf(raw.creator, INFO_TEXTS.creator),
    copyright: textOf(raw.copyright, INFO_TEXTS.copyright),
    ...located(readGeoPoint(raw.location)),
    ...(readTaken(raw.taken) ? { taken: readTaken(raw.taken) as string } : {}),
  };
}

/** A capture time as kept, "2026-09-29T18:35:12"; null when it is none. */
export function readTaken(raw: unknown): string | null {
  if (!isString(raw) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(raw)) {
    return null;
  }
  return Number.isFinite(Date.parse(`${raw}Z`)) ? raw : null;
}

const located = (location: GeoPoint | null) => (location ? { location } : {});

/** Whether the person said nothing about it. */
export const isEmptyInfo = (info: PhotoInfo) =>
  JSON.stringify(info) === JSON.stringify(NO_INFO);

/**
 * A change to what is said about a photo: what is given is set (null or ""
 * clears a text, 0 takes the stars off), the rest stays. `keywords` replaces
 * them all; `addKeywords` and `removeKeywords` (ignoring case) add to or
 * take from what there is.
 */
export type InfoChange = {
  rating?: number;
  flag?: Flag | null;
  label?: ColorLabel | null;
  keywords?: string[];
  addKeywords?: string[];
  removeKeywords?: string[];
  title?: string | null;
  caption?: string | null;
  creator?: string | null;
  copyright?: string | null;
  /** Where it was taken; null takes the person's place off (its file's shows). */
  location?: GeoPoint | null;
  /** When it was taken ("2026-09-29T18:35:12"); null takes the person's off. */
  taken?: string | null;
};

/** What is said about a photo after a change. */
export function changeInfo(info: PhotoInfo, change: InfoChange): PhotoInfo {
  let keywords = change.keywords ?? info.keywords;
  if (change.addKeywords) keywords = [...keywords, ...change.addKeywords];
  if (change.removeKeywords) {
    const gone = new Set(
      change.removeKeywords.map((each) => cleanKeyword(each).toLowerCase()),
    );
    keywords = keywords.filter(
      (each) => !gone.has(cleanKeyword(each).toLowerCase()),
    );
  }
  const next: Record<string, unknown> = { ...info, keywords };
  for (const key of ['rating', 'flag', 'label'] as const) {
    if (change[key] !== undefined) next[key] = change[key];
  }
  for (const key of Object.keys(INFO_TEXTS) as InfoText[]) {
    if (change[key] !== undefined) next[key] = change[key];
  }
  if (change.location !== undefined) next.location = change.location;
  if (change.taken !== undefined) next.taken = change.taken;
  return readInfo(next);
}

/** The title, caption, creator and copyright to show: the person's, else the file's. */
export function shownText(
  info: PhotoInfo,
  file: FileMetadata | null,
): Partial<Record<InfoText, string>> {
  const shown: Partial<Record<InfoText, string>> = {};
  for (const key of Object.keys(INFO_TEXTS) as InfoText[]) {
    const text = info[key] ?? file?.[key];
    if (text) shown[key] = text;
  }
  return shown;
}

/** Where a photo was taken: where the person says, else where its file says. */
export const placeOf = (
  info: PhotoInfo,
  file: FileMetadata | null,
): GeoPoint | null => info.location ?? file?.gps ?? null;

const EARTH_KM = 6371.0088;

/** The distance between two places along the Earth, in km (haversine). */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Finding photos.

/**
 * A photo as finding reads it: its work's name and times, whether anything
 * is done to it, what the person said and what its file says.
 */
export type LibraryItem = {
  id: string;
  name: string;
  /** In ms since 1970. */
  createdAt: number;
  updatedAt: number;
  /** Anything is done to it: it has layers. */
  edited: boolean;
  info: PhotoInfo;
  file: FileMetadata | null;
  /** Who is in it, as named in People view. */
  people?: string[];
  /** What its keywords are under and their synonyms, as the Keyword List says (`broaderKeywords`). */
  broader?: string[];
};

/**
 * Which photos to find (a Lightroom library filter, or a smart collection's
 * rules). Each rule given must hold (`match: 'all'`, the default) or any
 * one (`'any'`); with none, every photo. Times are in ms since 1970.
 */
export type PhotoFilter = {
  match?: 'all' | 'any';
  /** At least this many stars, at most `maxRating`. */
  minRating?: number;
  maxRating?: number;
  /** Any of these flags; `none` is neither picked nor rejected. */
  flags?: (Flag | 'none')[];
  /** Any of these labels; `none` is no label. */
  labels?: (ColorLabel | 'none')[];
  /** Has every one of these keywords (its own or its file's, ignoring case). */
  keywords?: string[];
  /** Something is done to it (true), or nothing yet (false). */
  edited?: boolean;
  /** Has every one of these people in it (named in People view, ignoring case). */
  people?: string[];
  /** Every word is in its name, title, caption, keywords or who is in it. */
  text?: string;
  /** Words in its camera or lens. */
  camera?: string;
  /** Any of these cameras, by their whole names. */
  cameras?: string[];
  /** Last edited from, to (inclusive). */
  editedFrom?: number;
  editedTo?: number;
  /** Edited in the last this many days. */
  editedWithinDays?: number;
  /** Taken from, to (inclusive), as its file says; a photo with no date doesn't match. */
  takenFrom?: number;
  takenTo?: number;
  /** Has a place (true), or none (false): Lightroom's tagged and untagged. */
  located?: boolean;
  /** Taken within `km` of a place (a saved location, as a smart collection). */
  near?: GeoPoint & { km: number };
};

const DAY_MS = 86_400_000;

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

const hasWords = (haystack: string, text: string) => {
  const lower = haystack.toLowerCase();
  return words(text).every((word) => lower.includes(word));
};

/** When a file says it was taken, in ms (its own clock, read as UTC); null if it doesn't. */
export function takenAt(file: FileMetadata | null): number | null {
  if (!file?.taken) return null;
  const at = Date.parse(
    /[zZ]|[+-]\d\d:\d\d$/.test(file.taken) ? file.taken : `${file.taken}Z`,
  );
  return Number.isFinite(at) ? at : null;
}

/** When a photo was taken, in ms: when the person says, else when its file says. */
export function takenOf(
  info: Pick<PhotoInfo, 'taken'> | null | undefined,
  file: FileMetadata | null,
): number | null {
  return takenAt(info?.taken ? { taken: info.taken } : file);
}

/** The capture time a photo shows: the person's, else its file's. */
export const shownTaken = (
  info: Pick<PhotoInfo, 'taken'> | null | undefined,
  file: FileMetadata | null,
): string | undefined => info?.taken ?? file?.taken;

/**
 * Lightroom's Edit Capture Time: set the first photo's time and move the
 * others by as much (`to`), move them all (`shift`, minutes: a camera set
 * to the wrong time zone), or take the person's times off (`revert`).
 */
export type CaptureTimeChange =
  | { to: string }
  | { shift: number }
  | { revert: true };

const asTaken = (ms: number) => new Date(ms).toISOString().slice(0, 19);

/**
 * The capture time each photo has after a change, in their order (the
 * first is the one `to` sets); null takes the person's time off. A photo
 * with no time at all takes `to` as it is, and is left out of a shift.
 */
export function captureTimes(
  items: readonly Pick<LibraryItem, 'id' | 'info' | 'file'>[],
  change: CaptureTimeChange,
): Map<string, string | null> {
  const times = new Map<string, string | null>();
  if ('revert' in change) {
    for (const item of items) if (item.info.taken) times.set(item.id, null);
    return times;
  }
  let by: number;
  if ('to' in change) {
    const to = readTaken(change.to);
    if (!to || !items.length) return times;
    const first = takenOf(items[0].info, items[0].file);
    by = first === null ? 0 : (takenAt({ taken: to }) as number) - first;
    for (const item of items) {
      const at = takenOf(item.info, item.file);
      times.set(item.id, at === null ? to : asTaken(at + by));
    }
    return times;
  }
  by = Math.round(change.shift) * 60_000;
  if (!Number.isFinite(by) || !by) return times;
  for (const item of items) {
    const at = takenOf(item.info, item.file);
    if (at !== null) times.set(item.id, asTaken(at + by));
  }
  return times;
}

/** The rules a filter sets, each as a test of one photo. */
function rulesOf(
  filter: PhotoFilter,
  now: number,
): ((item: LibraryItem) => boolean)[] {
  const rules: ((item: LibraryItem) => boolean)[] = [];
  const { minRating, maxRating, flags, labels, keywords } = filter;
  if (minRating !== undefined) {
    rules.push((item) => item.info.rating >= minRating);
  }
  if (maxRating !== undefined) {
    rules.push((item) => item.info.rating <= maxRating);
  }
  if (flags?.length) {
    rules.push((item) => flags.includes(item.info.flag ?? 'none'));
  }
  if (labels?.length) {
    rules.push((item) => labels.includes(item.info.label ?? 'none'));
  }
  if (keywords?.length) {
    rules.push((item) => {
      const has = new Set(
        [
          ...item.info.keywords,
          ...(item.file?.keywords ?? []),
          ...(item.broader ?? []),
        ].map((each) => each.toLowerCase()),
      );
      return keywords.every((each) =>
        has.has(cleanKeyword(each).toLowerCase()),
      );
    });
  }
  if (filter.people?.length) {
    const { people } = filter;
    rules.push((item) => {
      const has = new Set(
        (item.people ?? []).map((each) => each.toLowerCase()),
      );
      return people.every((each) => has.has(each.trim().toLowerCase()));
    });
  }
  if (filter.edited !== undefined) {
    const { edited } = filter;
    rules.push((item) => item.edited === edited);
  }
  if (filter.text && words(filter.text).length) {
    const { text } = filter;
    rules.push((item) => {
      const shown = shownText(item.info, item.file);
      return hasWords(
        [
          item.name,
          shown.title,
          shown.caption,
          ...item.info.keywords,
          ...(item.file?.keywords ?? []),
          ...(item.broader ?? []),
          ...(item.people ?? []),
        ].join(' '),
        text,
      );
    });
  }
  if (filter.camera && words(filter.camera).length) {
    const { camera } = filter;
    rules.push((item) =>
      hasWords(`${item.file?.camera ?? ''} ${item.file?.lens ?? ''}`, camera),
    );
  }
  if (filter.cameras?.length) {
    const { cameras } = filter;
    rules.push((item) => cameras.includes(item.file?.camera ?? ''));
  }
  const { editedFrom, editedTo, editedWithinDays, takenFrom, takenTo } = filter;
  if (editedFrom !== undefined) {
    rules.push((item) => item.updatedAt >= editedFrom);
  }
  if (editedTo !== undefined) rules.push((item) => item.updatedAt <= editedTo);
  if (editedWithinDays !== undefined) {
    rules.push((item) => item.updatedAt >= now - editedWithinDays * DAY_MS);
  }
  if (takenFrom !== undefined || takenTo !== undefined) {
    rules.push((item) => {
      const at = takenOf(item.info, item.file);
      return (
        at !== null &&
        (takenFrom === undefined || at >= takenFrom) &&
        (takenTo === undefined || at <= takenTo)
      );
    });
  }
  if (filter.located !== undefined) {
    const { located: wanted } = filter;
    rules.push((item) => (placeOf(item.info, item.file) !== null) === wanted);
  }
  if (filter.near) {
    const { near } = filter;
    rules.push((item) => {
      const place = placeOf(item.info, item.file);
      return place !== null && distanceKm(place, near) <= near.km;
    });
  }
  return rules;
}

/** Whether a photo is one a filter finds, its rules made once for many. */
function findsBy(filter: PhotoFilter, now: number) {
  const rules = rulesOf(filter, now);
  return (item: LibraryItem) =>
    !rules.length ||
    (filter.match === 'any'
      ? rules.some((rule) => rule(item))
      : rules.every((rule) => rule(item)));
}

/** Whether a photo is one a filter finds. `now` is for "in the last N days". */
export const matchesFilter = (
  item: LibraryItem,
  filter: PhotoFilter,
  now: number,
): boolean => findsBy(filter, now)(item);

/** The photos a filter finds, in their order. */
export const filterItems = <Item extends LibraryItem>(
  items: readonly Item[],
  filter: PhotoFilter,
  now: number,
): Item[] => items.filter(findsBy(filter, now));

/** A filter as kept, read back: what isn't a rule is left out. */
export function readFilter(raw: unknown): PhotoFilter {
  if (!isObject(raw)) return {};
  const filter: PhotoFilter = {};
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  if (raw.match === 'any' || raw.match === 'all') filter.match = raw.match;
  for (const key of [
    'minRating',
    'maxRating',
    'editedFrom',
    'editedTo',
    'editedWithinDays',
    'takenFrom',
    'takenTo',
  ] as const) {
    const value = number(raw[key]);
    if (value !== undefined) filter[key] = value;
  }
  if (Array.isArray(raw.flags)) {
    filter.flags = raw.flags.filter(
      (each): each is Flag | 'none' =>
        each === 'pick' || each === 'reject' || each === 'none',
    );
  }
  if (Array.isArray(raw.labels)) {
    filter.labels = raw.labels.filter(
      (each): each is ColorLabel | 'none' =>
        each === 'none' || COLOR_LABELS.includes(each as ColorLabel),
    );
  }
  if (Array.isArray(raw.keywords)) {
    filter.keywords = uniqueKeywords(raw.keywords.filter(isString));
  }
  if (Array.isArray(raw.people)) {
    const people = raw.people.filter(isString).map((each) => each.trim());
    if (people.some(Boolean)) filter.people = people.filter(Boolean);
  }
  if (Array.isArray(raw.cameras)) {
    const cameras = raw.cameras.filter(isString).filter(Boolean);
    if (cameras.length) filter.cameras = cameras;
  }
  if (typeof raw.edited === 'boolean') filter.edited = raw.edited;
  if (typeof raw.located === 'boolean') filter.located = raw.located;
  const near = isObject(raw.near) ? readGeoPoint(raw.near) : null;
  const km = isObject(raw.near) ? Number(raw.near.km) : Number.NaN;
  if (near && km > 0 && Number.isFinite(km)) filter.near = { ...near, km };
  if (isString(raw.text) && raw.text.trim()) filter.text = raw.text.trim();
  if (isString(raw.camera) && raw.camera.trim()) {
    filter.camera = raw.camera.trim();
  }
  return filter;
}

// Collections.

/**
 * A named set of photos (by work id), as Lightroom's collections: chosen by
 * hand, or a smart collection whose photos are whichever its filter finds
 * now.
 */
export type Collection =
  | { id: string; name: string; works: string[] }
  | { id: string; name: string; smart: PhotoFilter };

/** A collection's name, as long as given (Lightroom has no limit; RT-139, was 80). */
const collectionName = (name: string) =>
  clean(name, Number.POSITIVE_INFINITY) || 'Collection';

/** Collections as kept, read back; damaged ones are left out. */
export function readCollections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((each): Collection[] => {
    if (!isObject(each) || !isString(each.id) || !each.id) return [];
    if (seen.has(each.id) || !isString(each.name)) return [];
    seen.add(each.id);
    const name = collectionName(each.name);
    if (isObject(each.smart)) {
      return [{ id: each.id, name, smart: readFilter(each.smart) }];
    }
    if (!Array.isArray(each.works)) return [];
    return [
      {
        id: each.id,
        name,
        works: [...new Set(each.works.filter(isString))],
      },
    ];
  });
}

/** Whether it is a smart collection. */
export const isSmart = (
  collection: Collection,
): collection is Collection & { smart: PhotoFilter } => 'smart' in collection;

/**
 * Adds a collection at the end: with these photos, or smart with a filter.
 * Returns the collections and the new one's id.
 */
export function addCollection(
  collections: readonly Collection[],
  name: string,
  what: { works: readonly string[] } | { smart: PhotoFilter },
  id: string = crypto.randomUUID(),
): { collections: Collection[]; id: string } {
  const made: Collection =
    'smart' in what
      ? { id, name: collectionName(name), smart: readFilter(what.smart) }
      : { id, name: collectionName(name), works: [...new Set(what.works)] };
  return { collections: [...collections, made], id };
}

const changed = (
  collections: readonly Collection[],
  id: string,
  change: (collection: Collection) => Collection,
): Collection[] | null => {
  const at = collections.findIndex((each) => each.id === id);
  if (at < 0) return null;
  const next = [...collections];
  next[at] = change(collections[at]);
  return next;
};

/** Renames a collection; null when there is no such one. */
export const renameCollection = (
  collections: readonly Collection[],
  id: string,
  name: string,
) =>
  changed(collections, id, (collection) => ({
    ...collection,
    name: collectionName(name),
  }));

/** Takes a collection away (never its photos); null when there is no such one. */
export function removeCollection(
  collections: readonly Collection[],
  id: string,
): Collection[] | null {
  if (!collections.some((each) => each.id === id)) return null;
  return collections.filter((each) => each.id !== id);
}

/**
 * Puts photos in a collection, or takes them out (`out`). Null when there is
 * no such collection, or it is smart (its filter decides).
 */
export function collectWorks(
  collections: readonly Collection[],
  id: string,
  works: readonly string[],
  out = false,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || isSmart(collection)) return null;
  return changed(collections, id, () => ({
    ...collection,
    works: out
      ? collection.works.filter((each) => !works.includes(each))
      : [...new Set([...collection.works, ...works])],
  }));
}

/** Sets a smart collection's filter; null when there is no such smart one. */
export function setSmartFilter(
  collections: readonly Collection[],
  id: string,
  filter: PhotoFilter,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || !isSmart(collection)) return null;
  return changed(collections, id, () => ({
    ...collection,
    smart: readFilter(filter),
  }));
}

/** Photos that went (forgotten works) leave every collection. */
export function withoutWorks(
  collections: readonly Collection[],
  gone: readonly string[],
): Collection[] {
  return collections.map((collection) =>
    isSmart(collection) || !collection.works.some((id) => gone.includes(id))
      ? collection
      : {
          ...collection,
          works: collection.works.filter((id) => !gone.includes(id)),
        },
  );
}

/** The photos in a collection, in the order of `items`. */
export function collectionItems<Item extends LibraryItem>(
  collection: Collection,
  items: readonly Item[],
  now: number,
): Item[] {
  if (isSmart(collection)) return filterItems(items, collection.smart, now);
  const members = new Set(collection.works);
  return items.filter((item) => members.has(item.id));
}
