/*
 * What is looked at: a run of photos to go through (`ids`), those of them
 * shown (one, or several side by side), and the one of these that marks and
 * keys are for (`at`). Going through them, comparing two and surveying many
 * are all this one thing. Pure.
 */

export type LookSet = {
  ids: readonly string[];
  /** At least one. */
  shown: readonly string[];
  /** One of those shown. */
  at: string;
  /** Which way the person last went: what is next is made ready. */
  way: 1 | -1;
};

/** More than these picked together aren't laid side by side: they are gone through. */
export const TOGETHER = 16;

/** The photos to look at: those picked side by side, or run through when they are many. */
export function lookAt(
  ids: readonly string[],
  picked: readonly string[],
  at: string | null,
): LookSet | null {
  if (!ids.length) return null;
  const wanted = new Set(picked);
  const those = ids.filter((id) => wanted.has(id));
  const first = at !== null && ids.includes(at) ? at : (those[0] ?? ids[0]);
  if (those.length > TOGETHER) {
    return {
      ids: those,
      shown: [those.includes(first) ? first : those[0]],
      at: those.includes(first) ? first : those[0],
      way: 1,
    };
  }
  if (those.length > 1) {
    return {
      ids,
      shown: those,
      at: those.includes(first) ? first : those[0],
      way: 1,
    };
  }
  const one = those[0] ?? first;
  return { ids, shown: [one], at: one, way: 1 };
}

/** The next of the run from a photo that isn't shown yet; null at its end. */
export function nextOf(
  set: LookSet,
  way: 1 | -1,
  from = set.at,
): string | null {
  for (let i = set.ids.indexOf(from) + way; i in set.ids; i += way) {
    if (!set.shown.includes(set.ids[i])) return set.ids[i];
  }
  return null;
}

/** Another photo in the place of the one marks are for. */
export function replaced(set: LookSet, id: string, way: 1 | -1): LookSet {
  if (set.shown.includes(id)) return { ...set, at: id };
  return {
    ...set,
    shown: set.shown.map((each) => (each === set.at ? id : each)),
    at: id,
    way,
  };
}

/** The next photo of the run in its place; the same at the end. */
export function stepped(set: LookSet, way: 1 | -1): LookSet {
  const next = nextOf(set, way);
  return next === null ? set : replaced(set, next, way);
}

/** The next one shown beside those that are, marks for it. */
export function besideNext(set: LookSet): LookSet {
  const last = set.shown.reduce((a, b) =>
    set.ids.indexOf(a) > set.ids.indexOf(b) ? a : b,
  );
  const next = nextOf(set, 1, last) ?? nextOf(set, -1);
  if (next === null) return set;
  return { ...set, shown: inOrder(set.ids, [...set.shown, next]), at: next };
}

/** A photo shown with the others, or no longer; the last one stays. */
export function toggled(set: LookSet, id: string): LookSet {
  if (!set.shown.includes(id)) {
    return { ...set, shown: inOrder(set.ids, [...set.shown, id]), at: id };
  }
  if (set.shown.length === 1) return set;
  const index = set.shown.indexOf(id);
  const shown = set.shown.filter((each) => each !== id);
  return {
    ...set,
    shown,
    at: set.at === id ? (shown[index] ?? shown[shown.length - 1]) : set.at,
  };
}

/** Marks for the one before or after among those shown. */
export function moved(set: LookSet, by: 1 | -1): LookSet {
  const next = set.shown[set.shown.indexOf(set.at) + by];
  return next === undefined ? set : { ...set, at: next };
}

/** Those a key away, the nearest first. */
export function aheadOf(set: LookSet, count: number): string[] {
  const back = set.way === 1 ? -1 : 1;
  const ahead: string[] = [];
  let from: string | null = set.at;
  while (from !== null && ahead.length < count) {
    from = nextOf(set, set.way, from);
    if (from !== null) ahead.push(from);
  }
  const behind = nextOf(set, back);
  if (behind !== null) ahead.splice(1, 0, behind);
  return ahead;
}

/** Without photos that are gone; null when none is left. */
export function without(
  set: LookSet,
  isThere: (id: string) => boolean,
): LookSet | null {
  if (set.ids.every(isThere)) return set;
  const ids = set.ids.filter(isThere);
  if (!ids.length) return null;
  const shown = set.shown.filter(isThere);
  if (shown.length) {
    return { ...set, ids, shown, at: isThere(set.at) ? set.at : shown[0] };
  }
  const was = set.ids.indexOf(set.at);
  const near =
    set.ids.slice(was).find(isThere) ?? set.ids.slice(0, was).findLast(isThere);
  const at = near ?? ids[0];
  return { ...set, ids, shown: [at], at };
}

function inOrder(ids: readonly string[], shown: readonly string[]) {
  const place = new Map(ids.map((id, i) => [id, i]));
  return shown.toSorted((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0));
}
