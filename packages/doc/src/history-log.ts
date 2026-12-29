import type { History, LeftEdits } from './history';
import { DOCUMENT_VERSION } from './version';

/*
 * A photo's history as it is kept beside its work: a log that only grows,
 * so an edit adds what it changed and nothing is written twice. A thousand
 * documents that are the same but for one value take about what they take
 * in memory: what they share (`entities/photo`'s `share`: the same object)
 * is written once, and is the same object again once read. Pure text, a
 * line each:
 *   h  what wrote it
 *   p  a part (an object, a list or a long text), after what it holds
 *   d  a part that is another but for a few items, or values
 *   e  an edit; written again when more merged into it
 *   n  the models' answers a document was drawn with
 *   s  where the history is, as told from the line `s` before it
 * Lost at its end (the app stopped), it reads as far as the last `s`.
 */

/** An edit in it: one of the photo's documents after another. */
type Entry = { id: string; before: Doc; after: Doc };
type Doc = { steps: readonly { id: string }[] };

/** The answers models gave for the steps of a document: the step, and the key each is kept by. */
export type DrawnWith = readonly (readonly [step: string, key: string])[];

const VERSION = 1;
const HEAD = `h${JSON.stringify({ history: VERSION, document: DOCUMENT_VERSION })}\n`;

/** Stands for a part, by its number. Whatever has such a name of its own is a part itself. */
const REF = '$';

/** Text shorter than this takes no more than what would stand for it. */
const LONG = 48;
/** So many plain values together are written where they are. */
const FEW = 8;
/** So long a list, or so many values, that are another's but for a few are written as what differs. */
const MANY = 16;

const isPlain = (value: unknown) =>
  typeof value === 'string'
    ? value.length < LONG
    : typeof value !== 'object' || value === null;

/** Whether it is written where it is: a point, a pair, nothing at all. */
function isSmall(value: object): boolean {
  const all = Object.values(value);
  return all.length <= FEW && all.every(isPlain) && !(REF in value);
}

/** A history's edits, wherever they are, those walked first. */
const everyEntry = <E extends { id: string }>({
  undo,
  redo,
  left,
}: History<E>): E[] => [
  ...undo,
  ...redo,
  ...left.flatMap(({ entries }) => entries),
];

/** How many items two lists begin with alike. */
function alike(a: readonly unknown[], b: readonly unknown[]): number {
  const most = Math.min(a.length, b.length);
  let count = 0;
  while (count < most && a[count] === b[count]) count++;
  return count;
}

/** Room for other work between so many parts written, or lines read. */
const AT_ONCE = 500;

/** A log being written: what of it is there already. */
export class HistoryLog<E extends Entry = Entry> {
  private readonly parts = new WeakMap<object, number>();
  private readonly texts = new Map<string, number>();
  private readonly entries = new WeakMap<E, number>();
  private readonly notes = new WeakMap<Doc, DrawnWith>();
  private count = 0;
  private made = 0;
  private lines: string[] = [];
  private begun = false;
  private last: Pick<History<E>, 'undo' | 'redo' | 'left'> = {
    undo: [],
    redo: [],
    left: [],
  };
  private cut = false;

  /**
   * What makes the log be of `history`, to put at its end; '' when it is.
   * A run is stopped between its parts, to go on when there is time; one
   * that isn't gone through to its end leaves the log of no use.
   */
  *write(
    history: History<E>,
    drawnWith: (document: E['after']) => DrawnWith | undefined = () =>
      undefined,
  ): Generator<void, string> {
    let since = this.count;
    for (const entry of everyEntry(history)) {
      if (!this.entries.has(entry)) {
        let base: Doc | undefined;
        for (const document of [entry.before, entry.after]) {
          const was = new Map(base?.steps.map((step) => [step.id, step]));
          for (const step of document.steps) {
            this.partOf(step, was.get(step.id));
            if (this.count - since < AT_ONCE) continue;
            since = this.count;
            yield;
          }
          this.partOf(document, base);
          base = document;
        }
        this.lines.push(`e${this.held(entry)}`);
        this.entries.set(entry, this.made++);
      }
      for (const document of [entry.before, entry.after]) {
        const drawn = drawnWith(document);
        if (drawn) this.note(document, drawn);
      }
    }
    this.place(history);
    const text = this.lines.join('\n');
    this.lines = [];
    if (!text) return '';
    const head = this.begun ? '' : HEAD;
    this.begun = true;
    return `${head}${text}\n`;
  }

  /** Whether more than half of it is of edits that are no longer there: better begun anew. */
  isStale(history: History<E>): boolean {
    const { undo, redo, left } = history;
    const live = left.reduce(
      (sum, { entries }) => sum + entries.length,
      undo.length + redo.length,
    );
    return this.made - live > Math.max(200, live);
  }

  private add(line: string): number {
    this.lines.push(line);
    return this.count++;
  }

  /** The number of a part, written when it isn't there; `base`: what it is another of. */
  private partOf(node: object, base?: unknown): number {
    const known = this.parts.get(node);
    if (known !== undefined) return known;
    const line = this.asChanged(node, base) ?? `p${this.held(node, base)}`;
    const index = this.add(line);
    this.parts.set(node, index);
    return index;
  }

  /** As what differs from `base`, the same but for a few items or values; null when it is written whole. */
  private asChanged(node: object, base: unknown): string | null {
    if (typeof base !== 'object' || base === null) return null;
    if (Array.isArray(node) !== Array.isArray(base)) return null;
    const at = this.parts.get(base);
    if (at === undefined) return null;
    const keys = Object.keys(node);
    const theirs = Object.keys(base);
    if (keys.length < MANY || keys.length !== theirs.length) return null;
    const [is, was] = [node, base] as Record<string, unknown>[];
    const other: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      // In the same order, none of them gone.
      if (key !== theirs[i] || is[key] === undefined) return null;
      if (is[key] !== was[key]) other.push(key);
    }
    if (other.length > keys.length / 4) return null;
    const changed = other.map((key) => [key, this.value(is[key], was[key])]);
    return `d${JSON.stringify([at, changed])}`;
  }

  /** What it holds, each part of it written first. */
  private held(node: object, base?: unknown): string {
    const was = (base ?? {}) as Record<string | number, unknown>;
    return JSON.stringify(
      Array.isArray(node)
        ? node.map((each, i) => this.value(each, was[i]))
        : Object.fromEntries(
            Object.entries(node).map(([key, each]) => [
              key,
              this.value(each, was[key]),
            ]),
          ),
    );
  }

  /** A value as it stands in what holds it. */
  private value(each: unknown, base: unknown): unknown {
    if (typeof each === 'string' && each.length >= LONG) {
      let index = this.texts.get(each);
      if (index === undefined) {
        index = this.add(`p${JSON.stringify(each)}`);
        this.texts.set(each, index);
      }
      return { [REF]: index };
    }
    if (typeof each !== 'object' || each === null || isSmall(each)) return each;
    return { [REF]: this.partOf(each, base) };
  }

  private note(document: Doc, drawn: DrawnWith) {
    if (this.notes.get(document) === drawn) return;
    this.notes.set(document, drawn);
    this.lines.push(`n${JSON.stringify([this.partOf(document), drawn])}`);
  }

  private place({ undo, redo, left, cut }: History<E>) {
    const { last } = this;
    const isSame =
      this.begun &&
      cut === this.cut &&
      undo === last.undo &&
      redo === last.redo &&
      left === last.left;
    if (isSame) return;
    const at = (entry: E) => this.entries.get(entry);
    const since = (now: readonly E[], before: readonly E[]) => {
      const same = alike(now, before);
      return [same, ...now.slice(same).map(at)];
    };
    const same = alike(left, last.left);
    this.lines.push(
      `s${JSON.stringify({
        undo: since(undo, last.undo),
        redo: since(redo, last.redo),
        left: [
          same,
          ...left
            .slice(same)
            .map(({ entries, ...each }) => ({ ...each, of: entries.map(at) })),
        ],
        cut,
      })}`,
    );
    this.last = { undo, redo, left };
    this.cut = cut;
  }

  /** What a log's text holds, and the log itself, to go on with. Throws when another version of the app wrote it. */
  static *read<E extends Entry>(text: string): Generator<void, KeptHistory<E>> {
    const log = new HistoryLog<E>();
    const lines = text.split('\n');
    if (`${lines[0]}\n` !== HEAD) throw new Error('of another version');
    log.begun = true;
    const parts: unknown[] = [];
    const entries: E[] = [];
    const drawn = new Map<E['after'], DrawnWith>();
    const there = (index: unknown) => {
      if (typeof index !== 'number' || !(index in parts)) throw new Error();
      return parts[index];
    };
    const value = (each: unknown): unknown =>
      isObject(each) && REF in each ? there(each[REF]) : each;
    const held = (raw: unknown): unknown => {
      if (Array.isArray(raw)) return raw.map(value);
      if (!isObject(raw)) return raw;
      return Object.fromEntries(
        Object.entries(raw).map(([key, each]) => [key, value(each)]),
      );
    };
    const add = (part: unknown) => {
      const index = parts.push(part) - 1;
      if (typeof part === 'string') log.texts.set(part, index);
      else log.parts.set(part as object, index);
    };
    let history: History<E> = { undo: [], redo: [], left: [], cut: false };
    let isWhole = true;
    const read = (line: string) => {
      const raw = JSON.parse(line.slice(1));
      const kind = line[0];
      if (kind === 'p') add(held(raw));
      else if (kind === 'd') {
        const base = there(raw[0]) as Record<string, unknown>;
        const part = Array.isArray(base) ? [...base] : { ...base };
        for (const [key, each] of raw[1]) {
          (part as Record<string, unknown>)[key] = value(each);
        }
        add(part);
      } else if (kind === 'e') {
        const entry = held(raw) as E;
        if (!isObject(entry.before) || !isObject(entry.after)) {
          throw new Error();
        }
        log.entries.set(entry, entries.push(entry) - 1);
      } else if (kind === 'n') {
        const document = there(raw[0]) as E['after'];
        drawn.set(document, raw[1]);
        log.notes.set(document, raw[1]);
      } else if (kind === 's') history = placed(raw, history, entries);
      else throw new Error();
    };
    for (let i = 1; i < lines.length && isWhole; i++) {
      if (!lines[i]) continue;
      if (i % AT_ONCE === 0) yield;
      try {
        read(lines[i]);
      } catch {
        // As far as it reads, and written anew from here.
        isWhole = false;
      }
    }
    log.count = parts.length;
    log.made = entries.length;
    log.last = history;
    log.cut = history.cut;
    return { history, drawn, log: isWhole ? log : null };
  }
}

/** A history as read from its log. */
export type KeptHistory<E extends Entry> = {
  history: History<E>;
  /** What its documents were drawn with. */
  drawn: ReadonlyMap<E['after'], DrawnWith>;
  /** Goes on where it was; null when it is damaged. */
  log: HistoryLog<E> | null;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Where the history is by a line `s`, `before` being where it was. */
function placed<E extends Entry>(
  raw: {
    undo: [number, ...number[]];
    redo: [number, ...number[]];
    left: [number, ...(Omit<LeftEdits, 'entries'> & { of: number[] })[]];
    cut: boolean;
  },
  before: History<E>,
  entries: readonly E[],
): History<E> {
  const at = (index: number) => {
    const entry = entries[index];
    if (!entry) throw new Error();
    return entry;
  };
  const list = (
    [same, ...more]: [number, ...number[]],
    was: readonly E[],
  ): E[] => [...was.slice(0, same), ...more.map(at)];
  const [same, ...more] = raw.left;
  return {
    undo: list(raw.undo, before.undo),
    redo: list(raw.redo, before.redo),
    left: [
      ...before.left.slice(0, same),
      ...more.map(({ of, ...each }) => ({ ...each, entries: of.map(at) })),
    ],
    cut: raw.cut,
  };
}
