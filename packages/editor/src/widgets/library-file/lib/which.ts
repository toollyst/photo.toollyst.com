import type { PhotoInfo } from '@photo/doc';

/*
 * What comes of a photo that is in both libraries: the same work, edited
 * in two places.
 */

/** What is done when a photo was edited differently here and there. */
export type WhenBoth =
  /** The one edited last takes its place, the other is kept beside it as a copy. */
  | 'both'
  /** The one edited last, alone. */
  | 'newer'
  /** The one here, alone. */
  | 'mine';

/** One of the two: what is said of it, what was done to it, when. */
export type Side = {
  name: string;
  info: PhotoInfo;
  updatedAt: number;
  /** Its settings as written, '' for none at all. */
  settings: string;
  /** Its snapshots as written, '' for none. */
  snapshots: string;
};

const isNothing = (value: unknown) =>
  value === undefined || value === null || value === 0 || value === '';

/** Whether `b` says all that `a` does. */
function saysAll(a: PhotoInfo, b: PhotoInfo): boolean {
  const { keywords, ...rest } = a;
  const words = new Set(b.keywords.map((word) => word.toLowerCase()));
  return (
    keywords.every((word) => words.has(word.toLowerCase())) &&
    Object.entries(rest).every(
      ([key, value]) =>
        isNothing(value) ||
        JSON.stringify(value) === JSON.stringify(b[key as keyof typeof rest]),
    )
  );
}

/** Whether nothing of `a` is lost when there is `b` alone. */
const isIn = (a: Side, b: Side) =>
  a.name === b.name &&
  saysAll(a.info, b.info) &&
  (!a.settings || a.settings === b.settings) &&
  (!a.snapshots || a.snapshots === b.snapshots);

/**
 * What to do with theirs: nothing (`here`), put it in the place of the one
 * here (`take`), the same with the one here kept as a copy (`take, keep`),
 * or keep theirs as the copy (`beside`). `differ`: each has something the
 * other doesn't, so the person's choice counts.
 */
export function whichWork(
  mine: Side,
  theirs: Side,
  choice: WhenBoth,
): { how: 'here' | 'take' | 'take, keep' | 'beside'; differ: boolean } {
  if (isIn(theirs, mine)) return { how: 'here', differ: false };
  if (isIn(mine, theirs)) return { how: 'take', differ: false };
  const isNewer = theirs.updatedAt >= mine.updatedAt;
  const how =
    choice === 'mine'
      ? 'here'
      : choice === 'newer'
        ? isNewer
          ? 'take'
          : 'here'
        : isNewer
          ? 'take, keep'
          : 'beside';
  return { how, differ: true };
}
