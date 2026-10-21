/*
 * Illustrator's Tabs panel: where a tab in the text takes the letters
 * after it. A paragraph's stops are kept as a line of text, "300 left;
 * 600 decimal on .; 900 right leader .", each its place (% of the text
 * size, from the inside of the frame where the left indent starts too),
 * how what follows lines up on it (left, center, right, or decimal: the
 * first of its `on` letter, a period by default, at the stop) and the
 * letters that fill the room before it (its leader). Past the last stop,
 * tabs go to Illustrator's default stops: every `TAB_INTERVAL` of the
 * text size, left.
 */

export const TAB_ALIGNS = ['left', 'center', 'right', 'decimal'] as const;
export type TabAlign = (typeof TAB_ALIGNS)[number];

export type TabStop = {
  /** Where it is, % of the text size from the frame's inside. */
  at: number;
  align: TabAlign;
  /** A decimal stop's letter that sits on it. */
  on?: string;
  /** What fills the room before it, repeated. */
  leader?: string;
};

/** The most stops a paragraph keeps. */
export const MOST_TAB_STOPS = 20;
/** Where the default stops are: every this many text sizes (Illustrator's half inch at 12 pt). */
export const TAB_INTERVAL = 3;

const isAlign = (word: string): word is TabAlign =>
  (TAB_ALIGNS as readonly string[]).includes(word);

/** The stops written in `value`, in order along the line; none when it reads as nothing. */
export function parseTabStops(value: unknown): TabStop[] {
  if (typeof value !== 'string') return [];
  const stops: TabStop[] = [];
  for (const part of value.split(';')) {
    const words = part.trim().split(/\s+/);
    const at = Number(words[0]);
    if (!words[0] || !Number.isFinite(at)) continue;
    const stop: TabStop = {
      at: Math.min(10000, Math.max(0, at)),
      align: 'left',
    };
    for (let index = 1; index < words.length; index++) {
      const word = words[index].toLowerCase();
      if (isAlign(word)) stop.align = word;
      else if ((word === 'on' || word === 'leader') && words[index + 1]) {
        const letters = Array.from(words[++index]).slice(0, 8).join('');
        if (word === 'on') stop.on = Array.from(letters)[0];
        else stop.leader = letters;
      }
    }
    if (stop.align !== 'decimal') delete stop.on;
    stops.push(stop);
  }
  stops.sort((a, b) => a.at - b.at);
  // One stop to a place: the later written wins.
  const kept = stops.filter((stop, index) => stops[index + 1]?.at !== stop.at);
  return kept.slice(0, MOST_TAB_STOPS);
}

/** Stops as they are kept, the way `parseTabStops` reads them. */
export function tabStopsText(stops: TabStop[]): string {
  return stops
    .map((stop) =>
      [
        String(Math.round(stop.at * 100) / 100),
        stop.align,
        ...(stop.align === 'decimal' && stop.on && stop.on !== '.'
          ? ['on', stop.on]
          : []),
        ...(stop.leader ? ['leader', stop.leader] : []),
      ].join(' '),
    )
    .join('; ');
}

/** Stops written, as they are kept; undefined when none read. */
export const keptTabStops = (value: unknown): string | undefined => {
  const stops = parseTabStops(value);
  return stops.length ? tabStopsText(stops) : undefined;
};

/** Where a tab takes the text after it, and the leader filling the room it leaves. */
export type TabPlace = { at: number; leader?: string };

/**
 * Where the letters after a tab start, for a tab at `x` (in the units
 * `stops` and `interval` are in: the first stop past `x`, else the next
 * default one): `width` is how long they run to the next tab or the
 * line's end, `before` how long up to a decimal stop's letter (`width`
 * when they have none, so they line up as right). Never back before `x`: letters
 * too long for their stop run on from where the tab is.
 */
export function tabPlace(
  stops: TabStop[],
  x: number,
  interval: number,
  width: number,
  before: (on: string) => number,
): TabPlace {
  const past = 1e-6 * Math.max(1, Math.abs(x));
  const stop = stops.find((each) => each.at > x + past) ?? {
    at: interval > 0 ? (Math.floor((x + past) / interval) + 1) * interval : x,
    align: 'left' as const,
  };
  const start =
    stop.align === 'right'
      ? stop.at - width
      : stop.align === 'center'
        ? stop.at - width / 2
        : stop.align === 'decimal'
          ? stop.at - before(('on' in stop && stop.on) || '.')
          : stop.at;
  return {
    at: Math.max(x, start),
    ...('leader' in stop && stop.leader ? { leader: stop.leader } : {}),
  };
}
