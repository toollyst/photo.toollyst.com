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

/**
 * How many ways to a place are followed on from it, the cheapest first. Where
 * all lines are as long the cheapest is enough; where some are shorter, one on
 * another line there may do better, one far dearer never does.
 */
const FOLLOWED = 12;

/** A way to a place in the text: lines so far, those in a row before it ending with a hyphen, and the way before. */
type Way = {
  cost: number;
  line: number;
  hyphens: number;
  set: ComposedLine | null;
  from: Way | null;
};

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
  const rooms: number[] = [];
  const ways = Array.from({ length: n + 1 }, (): Way[] => []);
  ways[0].push({ cost: 0, line: 0, hyphens: 0, set: null, from: null });
  let done: Way | null = null;
  for (let start = 0; start < n; start++) {
    const here = ways[start].sort((a, b) => a.cost - b.cost).slice(0, FOLLOWED);
    for (const from of here) {
      const { line, hyphens } = from;
      rooms[line] ??= roomAt(line);
      const room = rooms[line];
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
        const way: Way = {
          cost:
            from.cost +
            (counted ? short * short * (short < 0 ? SQUEEZED : 1) : 0) +
            (hyphen ? HYPHEN : 0),
          line: line + 1,
          hyphens: hyphen ? hyphens + 1 : 0,
          set: { start, end, hyphen },
          from,
        };
        // The next line starts after the space it broke at.
        const next = atSpace ? end + 1 : end;
        if (next >= n) {
          if (!done || way.cost < done.cost) done = way;
          continue;
        }
        const known = ways[next].findIndex(
          (each) => each.line === way.line && each.hyphens === way.hyphens,
        );
        if (known < 0) ways[next].push(way);
        else if (way.cost < ways[next][known].cost) ways[next][known] = way;
      }
    }
  }
  if (!done) return null;
  const lines: ComposedLine[] = [];
  for (let at: Way | null = done; at?.set; at = at.from) lines.push(at.set);
  return lines.reverse();
}
