/*
 * Adobe's Every-line Composer: a paragraph's line breaks chosen together,
 * so its lines come out as even as they can (Knuth and Plass's way, kept
 * small), where the Single-line Composer fills each line in turn and can
 * leave one short. Pure: widths in, lines out.
 */

/**
 * A word, a part of one that a line may end after with a hyphen (`hyphen`:
 * the hyphen's widths), or the space between words. `tight` is as close
 * as a line may set it (a justified line's least spacing), `wanted` as it
 * likes to be.
 */
export type ComposeItem = {
  tight: number;
  wanted: number;
  space: boolean;
  hyphen?: { tight: number; wanted: number };
};

/** A line: the items from `start` up to `end`, a hyphen after them or not. */
export type ComposedLine = { start: number; end: number; hyphen: boolean };

export type ComposeOptions = {
  /** The text's size: how short a line falls is counted in it. */
  em: number;
  /** Justified lines count room short or over; the last line counts too when `lastCounts`. */
  justified: boolean;
  lastCounts?: boolean;
  /** The most lines in a row that end with a hyphen; 0 any. */
  hyphenLimit: number;
};

/** What a line ending in a hyphen costs, as a line this many ems short squared. */
const HYPHEN = 3;
/** A justified line closed up below its wanted spacing costs this much more than one opened. */
const SQUEEZED = 2;

type Best = { cost: number; from: string | null; line: ComposedLine | null };

/**
 * The lines `items` break into, each no longer at its tightest than its
 * room (`roomAt(line)`, from 0), costing least: the room each line leaves
 * (or takes), squared in ems, and each hyphen. A line breaks at a space
 * (the space is not set) or after a part with a hyphen. Null when some
 * item fits no line, for the caller to break it its own way.
 */
export function composeParagraph(
  items: readonly ComposeItem[],
  roomAt: (line: number) => number,
  { em, justified, lastCounts = false, hyphenLimit }: ComposeOptions,
): ComposedLine[] | null {
  const n = items.length;
  if (!n) return [];
  const sum = (key: 'tight' | 'wanted') => {
    const out = [0];
    for (const item of items) out.push(out[out.length - 1] + item[key]);
    return out;
  };
  const tight = sum('tight');
  const wanted = sum('wanted');
  const size = Math.max(1e-6, em);
  // Each start: its states by line number and hyphens in a row before it.
  const states = Array.from({ length: n + 1 }, () => new Map<string, Best>());
  states[0].set('0:0', { cost: 0, from: null, line: null });
  let done: { key: string; best: Best } | null = null;
  for (let start = 0; start < n; start++) {
    for (const [key, best] of states[start]) {
      const [line, hyphens] = key.split(':').map(Number);
      const room = roomAt(line);
      for (let end = start + 1; end <= n; end++) {
        const last = end === n;
        const item = items[end - 1];
        // A line breaks before a space, after a part with a hyphen, or at the end.
        const atSpace = !last && items[end].space && !item.space;
        const hyphen = !last && !atSpace && item.hyphen !== undefined;
        if (tight[end] - tight[start] > room) break;
        if (!last && !atSpace && !hyphen) continue;
        if (hyphen && hyphenLimit > 0 && hyphens >= hyphenLimit) continue;
        const least =
          tight[end] - tight[start] + (hyphen ? (item.hyphen?.tight ?? 0) : 0);
        if (least > room) continue;
        const length =
          wanted[end] -
          wanted[start] +
          (hyphen ? (item.hyphen?.wanted ?? 0) : 0);
        const short = (room - length) / size;
        const counted = !last || (justified && lastCounts);
        const cost =
          best.cost +
          (counted ? short * short * (short < 0 ? SQUEEZED : 1) : 0) +
          (hyphen ? HYPHEN : 0);
        // The next line starts after the space it broke at.
        const next = atSpace ? end + 1 : end;
        const nextKey = `${line + 1}:${hyphen ? hyphens + 1 : 0}`;
        const placed: Best = {
          cost,
          from: `${start}|${key}`,
          line: { start, end, hyphen },
        };
        if (next >= n) {
          if (!done || cost < done.best.cost)
            done = { key: `${n}|${nextKey}`, best: placed };
          continue;
        }
        const known = states[next].get(nextKey);
        if (!known || cost < known.cost) states[next].set(nextKey, placed);
      }
    }
  }
  if (!done) return null;
  const lines: ComposedLine[] = [];
  let at: Best | undefined = done.best;
  while (at?.line) {
    lines.unshift(at.line);
    if (!at.from) break;
    const [from, key]: string[] = at.from.split('|');
    at = states[Number(from)].get(key);
  }
  return lines;
}
