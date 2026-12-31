import { type KeywordEntry, keywordPath } from './keywords';
import {
  cleanKeyword,
  INFO_TEXTS,
  type InfoText,
  type LibraryItem,
  takenOf,
} from './library';

/*
 * What is said of photos, for the screens that show and change it: the
 * keywords as a tree with how many photos each finds, what several photos
 * have in common, and what they may be tagged with too. Pure.
 */

/** A keyword as the tree shows it. */
export type KeywordRow = {
  name: string;
  /** How far under the top. */
  depth: number;
  /** Photos tagged with it, or with what is under it. */
  count: number;
  /** Whether anything is under it, and whether that shows. */
  parent: boolean;
  open: boolean;
  /** Said of photos only: the person's list doesn't have it. */
  loose: boolean;
};

const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** What a photo is tagged with: what the person said, and its file. */
const keywordsOf = ({ info, file }: Pick<LibraryItem, 'info' | 'file'>) => [
  ...info.keywords,
  ...(file?.keywords ?? []),
];

/**
 * The Keyword List as rows, by name at each level, with the photos'
 * keywords it doesn't have among those at the top. Only what is under the
 * `open` ones (lower case) shows.
 */
export function keywordRows(
  list: readonly KeywordEntry[],
  items: readonly Pick<LibraryItem, 'info' | 'file'>[],
  open: ReadonlySet<string>,
): KeywordRow[] {
  const counts = new Map<string, { name: string; count: number }>();
  /** Each keyword's path, looked up once however many photos have it. */
  const paths = new Map<string, string[]>();
  for (const item of items) {
    const has = new Set<string>();
    for (const keyword of keywordsOf(item)) {
      const key = keyword.toLowerCase();
      let path = paths.get(key);
      if (!path) {
        path = keywordPath(list, keyword);
        paths.set(key, path);
      }
      for (const name of path) {
        const at = name.toLowerCase();
        if (has.has(at)) continue;
        has.add(at);
        const known = counts.get(at);
        if (known) known.count += 1;
        else counts.set(at, { name, count: 1 });
      }
    }
  }
  type Node = { name: string; loose: boolean };
  const under = new Map<string, Node[]>();
  const put = (parent: string, node: Node) => {
    const nodes = under.get(parent);
    if (nodes) nodes.push(node);
    else under.set(parent, [node]);
  };
  const listed = new Set(list.map(({ name }) => name.toLowerCase()));
  for (const { name, parent } of list) {
    put(parent?.toLowerCase() ?? '', { name, loose: false });
  }
  for (const [key, { name }] of counts) {
    if (!listed.has(key)) put('', { name, loose: true });
  }
  const rows: KeywordRow[] = [];
  const walk = (parent: string, depth: number) => {
    const nodes = under.get(parent);
    if (!nodes) return;
    for (const { name, loose } of nodes.sort((a, b) =>
      names.compare(a.name, b.name),
    )) {
      const key = name.toLowerCase();
      const isParent = under.has(key);
      const isOpen = isParent && open.has(key);
      rows.push({
        name,
        depth,
        count: counts.get(key)?.count ?? 0,
        parent: isParent,
        open: isOpen,
        loose,
      });
      if (isOpen) walk(key, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}

/** A text several photos share, or that they differ. */
export type SharedText = { value: string | null; mixed: boolean };

/** What is said of several photos together. */
export type SharedInfo = {
  texts: Record<InfoText, SharedText>;
  /** Every keyword any of them has, those all have first, with how many do. */
  keywords: { name: string; count: number }[];
};

export function sharedInfo(
  items: readonly Pick<LibraryItem, 'info'>[],
): SharedInfo {
  const texts = Object.fromEntries(
    (Object.keys(INFO_TEXTS) as InfoText[]).map((field) => {
      const value = items[0]?.info[field] ?? null;
      const mixed = items.some((item) => (item.info[field] ?? null) !== value);
      return [field, { value: mixed ? null : value, mixed }];
    }),
  ) as Record<InfoText, SharedText>;
  const keywords = new Map<string, { name: string; count: number }>();
  for (const { info } of items) {
    for (const name of info.keywords) {
      const key = name.toLowerCase();
      const known = keywords.get(key);
      if (known) known.count += 1;
      else keywords.set(key, { name, count: 1 });
    }
  }
  return {
    texts,
    // In the order they were added, those all have before the rest.
    keywords: [...keywords.values()].sort(
      (a, b) =>
        Number(b.count === items.length) - Number(a.count === items.length),
    ),
  };
}

const HOUR_MS = 3_600_000;
/** Photos taken this close together are of one thing, most often. */
export const TOGETHER_HOURS = 6;

/**
 * Keywords photos may take: those of the others taken in the same hours, the
 * nearest and the most said first. Those all of them have are left out.
 */
export function keywordsNearby(
  chosen: readonly LibraryItem[],
  items: readonly LibraryItem[],
  most: number,
): string[] {
  const times = chosen.flatMap(({ info, file }) => takenOf(info, file) ?? []);
  if (!times.length) return [];
  const from = Math.min(...times) - TOGETHER_HOURS * HOUR_MS;
  const to = Math.max(...times) + TOGETHER_HOURS * HOUR_MS;
  const ids = new Set(chosen.map(({ id }) => id));
  const have = new Set(
    sharedInfo(chosen)
      .keywords.filter(({ count }) => count === chosen.length)
      .map(({ name }) => name.toLowerCase()),
  );
  const found = new Map<string, { name: string; score: number }>();
  for (const item of items) {
    if (ids.has(item.id) || !item.info.keywords.length) continue;
    const at = takenOf(item.info, item.file);
    if (at === null || at < from || at > to) continue;
    const apart = Math.max(0, Math.min(...times) - at, at - Math.max(...times));
    const score = 1 / (1 + apart / HOUR_MS);
    for (const name of item.info.keywords) {
      const key = name.toLowerCase();
      if (have.has(key)) continue;
      const known = found.get(key);
      if (known) known.score += score;
      else found.set(key, { name, score });
    }
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score || names.compare(a.name, b.name))
    .slice(0, most)
    .map(({ name }) => name);
}

/**
 * Known keywords that go on from what is typed: those that start with it,
 * then those with a word that does, by name; `taken` ones left out.
 */
export function keywordsLike(
  known: readonly string[],
  typed: string,
  taken: readonly string[],
  most: number,
): string[] {
  const text = cleanKeyword(typed).toLowerCase();
  if (!text) return [];
  const out = new Set(taken.map((each) => each.toLowerCase()));
  const seen = new Set<string>();
  const first: string[] = [];
  const later: string[] = [];
  for (const name of known) {
    const key = name.toLowerCase();
    if (out.has(key) || seen.has(key)) continue;
    seen.add(key);
    if (key.startsWith(text)) first.push(name);
    else if (key.split(/[\s›/,-]+/).some((word) => word.startsWith(text))) {
      later.push(name);
    }
  }
  const sorted = (list: string[]) => list.sort((a, b) => names.compare(a, b));
  return [...sorted(first), ...sorted(later)].slice(0, most);
}
