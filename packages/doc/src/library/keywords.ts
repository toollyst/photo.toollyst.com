import { cleanKeyword, uniqueKeywords } from './library';

/*
 * Lightroom's Keyword List: keywords in a tree (Places › Europe › Paris),
 * each with synonyms and whether it goes into exported files. A photo keeps
 * its own keywords as words; the list says what they are under, so finding
 * "Europe" finds the photos tagged "Paris", and an export writes the parents
 * and synonyms too (and the paths, as Lightroom's hierarchical subject).
 * Names are once in the list, ignoring case. Kept by the editor beside
 * collections; pure.
 */

/** A keyword in the list: what it is under, its synonyms, and whether exports leave it out. */
export type KeywordEntry = {
  name: string;
  parent?: string;
  synonyms?: string[];
  /** Lightroom's Include on Export, off: a file never says it (nor its synonyms). */
  private?: boolean;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const keyOf = (name: string) => cleanKeyword(name).toLowerCase();

/** Each list's entries by name (lower case, the first of a name), made once. */
const indexes = new WeakMap<
  readonly KeywordEntry[],
  { length: number; at: Map<string, number> }
>();

function indexOf(list: readonly KeywordEntry[]) {
  const index = { length: list.length, at: new Map<string, number>() };
  for (const [at, each] of list.entries()) {
    const key = each.name.toLowerCase();
    if (!index.at.has(key)) index.at.set(key, at);
  }
  indexes.set(list, index);
  return index;
}

/**
 * The entry named so, ignoring case. Looked up in an index of the list,
 * so finding every keyword of every photo stays linear in the list's
 * size; the index is made again when what it found is not there any more.
 */
export const keywordEntry = (
  list: readonly KeywordEntry[],
  name: string,
): KeywordEntry | undefined => {
  const key = keyOf(name);
  const fits = (at: number | undefined) =>
    at === undefined || list[at]?.name.toLowerCase() === key;
  let index = indexes.get(list);
  if (!index || index.length !== list.length || !fits(index.at.get(key))) {
    index = indexOf(list);
  }
  const at = index.at.get(key);
  return at === undefined ? undefined : list[at];
};

/** The keyword and what it is under, the top first: [Places, Europe, Paris]. */
export function keywordPath(
  list: readonly KeywordEntry[],
  name: string,
): string[] {
  const path: string[] = [];
  const seen = new Set<string>();
  let entry = keywordEntry(list, name);
  if (!entry) return [cleanKeyword(name)].filter(Boolean);
  while (entry && !seen.has(entry.name.toLowerCase())) {
    seen.add(entry.name.toLowerCase());
    path.unshift(entry.name);
    entry = entry.parent ? keywordEntry(list, entry.parent) : undefined;
  }
  return path;
}

/** The list with parents that are in it and no loops: one that would loop is put at the top. */
function tidy(list: readonly KeywordEntry[]): KeywordEntry[] {
  const out: KeywordEntry[] = [];
  const seen = new Set<string>();
  for (const each of list) {
    const key = each.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(each);
  }
  // By name once: every entry's parent is found without a scan.
  const named = new Map(out.map((each, at) => [each.name.toLowerCase(), at]));
  const entryOf = (name: string) => {
    const at = named.get(keyOf(name));
    return at === undefined ? undefined : out[at];
  };
  // Each in turn, against the ones before as already fixed: of a loop,
  // the first is put at the top and the rest keep their parents.
  out.forEach((each, at) => {
    if (!each.parent) return;
    const { parent, ...rest } = each;
    const above = entryOf(parent);
    out[at] = rest;
    if (!above) return;
    // Walking up from the parent must not come back to it.
    let up: KeywordEntry | undefined = above;
    const walked = new Set<string>();
    while (up && !walked.has(up.name.toLowerCase())) {
      if (up.name.toLowerCase() === each.name.toLowerCase()) return;
      walked.add(up.name.toLowerCase());
      up = up.parent ? entryOf(up.parent) : undefined;
    }
    out[at] = { ...rest, parent: above.name };
  });
  return out;
}

/** The list as kept, read back; damaged entries are left out. */
export function readKeywordList(raw: unknown): KeywordEntry[] {
  if (!Array.isArray(raw)) return [];
  return tidy(
    raw.flatMap((each): KeywordEntry[] => {
      if (!isObject(each) || typeof each.name !== 'string') return [];
      const name = cleanKeyword(each.name);
      if (!name) return [];
      const parent =
        typeof each.parent === 'string' ? cleanKeyword(each.parent) : '';
      const synonyms = Array.isArray(each.synonyms)
        ? uniqueKeywords(
            each.synonyms.filter((s): s is string => typeof s === 'string'),
          )
        : [];
      return [
        {
          name,
          ...(parent ? { parent } : {}),
          ...(synonyms.length ? { synonyms } : {}),
          ...(each.private === true ? { private: true } : {}),
        },
      ];
    }),
  );
}

/** What changes about a keyword: null takes it away (to the top, no synonyms). */
export type KeywordChange = {
  parent?: string | null;
  synonyms?: string[] | null;
  private?: boolean;
  /** A new name; the photos' keywords are renamed by `renameKeywordIn`. */
  rename?: string;
};

/**
 * Puts a keyword in the list (or changes it): under `parent` (put in the
 * list at the top when it isn't there), with synonyms, kept out of exports.
 * Null when nothing changes, the name is empty, or the parent is the
 * keyword or under it.
 */
export function setKeyword(
  list: readonly KeywordEntry[],
  name: string,
  change: KeywordChange,
): KeywordEntry[] | null {
  const clean = cleanKeyword(name);
  if (!clean) return null;
  const was = keywordEntry(list, clean);
  let next: KeywordEntry[] = was ? [...list] : [...list, { name: clean }];
  const at = next.findIndex(
    (each) => each.name.toLowerCase() === clean.toLowerCase(),
  );
  const entry: KeywordEntry = { ...next[at] };
  if (change.rename !== undefined) {
    const renamed = cleanKeyword(change.rename);
    if (!renamed) return null;
    const other = keywordEntry(next, renamed);
    if (other && other !== next[at]) return null;
    const old = entry.name;
    entry.name = renamed;
    // Its children follow it.
    next = next.map((each) =>
      each.parent?.toLowerCase() === old.toLowerCase()
        ? { ...each, parent: renamed }
        : each,
    );
  }
  if (change.parent !== undefined) {
    if (change.parent === null) delete entry.parent;
    else {
      const parent = cleanKeyword(change.parent);
      if (!parent) return null;
      // Not under itself, nor under what is under it.
      if (
        keywordPath(next, parent)
          .map((each) => each.toLowerCase())
          .includes(entry.name.toLowerCase())
      ) {
        return null;
      }
      const above = keywordEntry(next, parent);
      if (!above) next.push({ name: parent });
      entry.parent = above?.name ?? parent;
    }
  }
  if (change.synonyms !== undefined) {
    const synonyms = uniqueKeywords(change.synonyms ?? []);
    if (synonyms.length) entry.synonyms = synonyms;
    else delete entry.synonyms;
  }
  if (change.private !== undefined) {
    if (change.private) entry.private = true;
    else delete entry.private;
  }
  next[at] = entry;
  const tidied = tidy(next);
  return JSON.stringify(tidied) === JSON.stringify(list) ? null : tidied;
}

/**
 * Takes a keyword out of the list; what was under it goes under its parent
 * (Lightroom's Delete). The photos keep the word. Null when it isn't there.
 */
export function removeKeyword(
  list: readonly KeywordEntry[],
  name: string,
): KeywordEntry[] | null {
  const entry = keywordEntry(list, name);
  if (!entry) return null;
  return tidy(
    list
      .filter((each) => each !== entry)
      .map((each) => {
        if (each.parent?.toLowerCase() !== entry.name.toLowerCase()) {
          return each;
        }
        const { parent: _, ...rest } = each;
        return entry.parent ? { ...rest, parent: entry.parent } : rest;
      }),
  );
}

/** A photo's keywords with `from` renamed `to` (ignoring case); null when it has none. */
export function renameKeywordIn(
  keywords: readonly string[],
  from: string,
  to: string,
): string[] | null {
  const key = keyOf(from);
  if (!keywords.some((each) => each.toLowerCase() === key)) return null;
  return uniqueKeywords(
    keywords.map((each) => (each.toLowerCase() === key ? to : each)),
  );
}

/**
 * What a photo's keywords stand for besides themselves: what each is under
 * and its synonyms. What a search finds it by.
 */
export function broaderKeywords(
  list: readonly KeywordEntry[],
  keywords: readonly string[],
): string[] {
  const own = new Set(keywords.map((each) => each.toLowerCase()));
  const more: string[] = [];
  for (const keyword of keywords) {
    const entry = keywordEntry(list, keyword);
    if (!entry) continue;
    more.push(...keywordPath(list, keyword).slice(0, -1));
    more.push(...(entry.synonyms ?? []));
  }
  return uniqueKeywords(more).filter((each) => !own.has(each.toLowerCase()));
}

/**
 * What an exported file says of a photo's keywords: each with its parents
 * and synonyms (`subjects`, Lightroom's Include on Export; private ones and
 * what is under them say nothing), and each one's path (`paths`, as
 * Lightroom's hierarchical subject "Places|Europe|Paris").
 */
export function exportedKeywords(
  list: readonly KeywordEntry[],
  keywords: readonly string[],
): { subjects: string[]; paths: string[] } {
  const subjects: string[] = [];
  const paths: string[] = [];
  for (const keyword of keywords) {
    const path = keywordPath(list, keyword);
    const entries = path.map((each) => keywordEntry(list, each));
    if (entries.some((each) => each?.private)) continue;
    subjects.push(...path);
    for (const entry of entries) subjects.push(...(entry?.synonyms ?? []));
    if (path.length > 1) paths.push(path.join('|'));
  }
  return { subjects: uniqueKeywords(subjects), paths: [...new Set(paths)] };
}

/** A file's lines, and how deep each is. */
const linesOf = (text: string) =>
  text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .flatMap((line) => {
      const depth = /^\t*/.exec(line)?.[0].length ?? 0;
      const said = line.slice(depth).trim();
      return said ? [{ depth, said }] : [];
    });

/**
 * The list as Lightroom's keyword file says it: a keyword a line, what is
 * under it one tab further, its synonyms {so} the same, and one that
 * exports leave out [so].
 */
export function writeKeywordFile(list: readonly KeywordEntry[]): string {
  const under = new Map<string, KeywordEntry[]>();
  for (const each of list) {
    const key = each.parent?.toLowerCase() ?? '';
    under.set(key, [...(under.get(key) ?? []), each]);
  }
  const lines: string[] = [];
  const write = (key: string, depth: number) => {
    const tabs = '\t'.repeat(depth);
    for (const each of under.get(key) ?? []) {
      lines.push(`${tabs}${each.private ? `[${each.name}]` : each.name}`);
      for (const other of each.synonyms ?? [])
        lines.push(`${tabs}\t{${other}}`);
      write(each.name.toLowerCase(), depth + 1);
    }
  };
  write('', 0);
  return lines.length ? `${lines.join('\n')}\n` : '';
}

/**
 * A keyword file put into the list: keywords it hasn't are added where the
 * file has them, and synonyms with theirs; those it has stay where they
 * are. `added`: how many are new; `again`: those the file says in a second
 * place, which stay in their first, a keyword being in the list once. Null
 * when there is no keyword in it.
 */
export function readKeywordFile(
  text: string,
  list: readonly KeywordEntry[] = [],
): { list: KeywordEntry[]; added: number; again: string[] } | null {
  const lines = linesOf(text);
  if (!lines.length) return null;
  const next = list.map((each) => ({ ...each }));
  const at = new Map(next.map((each) => [each.name.toLowerCase(), each]));
  const had = new Set(at.keys());
  const again: string[] = [];
  /** The keyword each line down to here is under, by its depth. */
  const path: (KeywordEntry | undefined)[] = [];
  for (const { depth, said } of lines) {
    const synonym = /^\{(.*)\}$/.exec(said);
    const above = path[depth - 1];
    if (synonym) {
      const name = cleanKeyword(synonym[1]);
      if (above && name) {
        above.synonyms = uniqueKeywords([...(above.synonyms ?? []), name]);
      }
      continue;
    }
    const hidden = /^\[(.*)\]$/.exec(said);
    const name = cleanKeyword(hidden?.[1] ?? said);
    if (!name) continue;
    const key = name.toLowerCase();
    let entry = at.get(key);
    if (!entry) {
      entry = {
        name,
        ...(above ? { parent: above.name } : {}),
        ...(hidden ? { private: true } : {}),
      };
      next.push(entry);
      at.set(key, entry);
    } else if (!had.has(key)) again.push(name);
    path.length = depth;
    path[depth] = entry;
  }
  return { list: tidy(next), added: next.length - list.length, again };
}
