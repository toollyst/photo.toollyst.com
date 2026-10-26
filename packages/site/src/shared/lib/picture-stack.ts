import { type SyntheticEvent, useState } from 'react';

/** How many pictures past the story's place are asked for ahead of it. */
const AHEAD = 2;

/**
 * Whether picture `at` of a stack is in the page: the first screen's at
 * once; the others only once it is in (so they don't share its bandwidth),
 * and only up to `AHEAD` past the furthest the story has been.
 */
export const stackAsks = (
  at: number,
  stack: { first: number; firstIn: boolean; furthest: number },
): boolean =>
  at === stack.first || (stack.firstIn && at <= stack.furthest + AHEAD);

/**
 * A stack of pictures shown one at a time in one place, the story moving
 * through them in order (pictures 0, 1, 2 …), with `first` on the first
 * screen. It is asked for at once and ahead of everything else (the page's
 * largest paint); each later one is asked for a little before its step, and
 * the one shown stays until the next has been drawn, so moving on never
 * shows an empty frame.
 */
export function usePictureStack({
  first,
  want,
  along,
}: {
  /** The picture on the first screen. */
  first: number;
  /** The picture the story is at. */
  want: number;
  /** The furthest step of the story so far (−1 before its first). */
  along: number;
}) {
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(() => new Set());
  const [furthest, setFurthest] = useState(along);
  if (along > furthest) setFurthest(along);
  const [shown, setShown] = useState(want);
  if (want !== shown && drawn.has(want)) setShown(want);
  const firstIn = drawn.has(first);

  const isDrawn = (at: number) =>
    setDrawn((was) => (was.has(at) ? was : new Set(was).add(at)));
  return {
    /** The picture on screen: the one wanted once drawn, else the last. */
    shown,
    /** Whether the first screen's picture is in: the rest may come. */
    firstIn,
    /** Whether picture `at` is in the page yet. */
    asks: (at: number) => stackAsks(at, { first, firstIn, furthest }),
    /** What picture `at` takes: how soon it loads, and saying it is drawn. */
    picture: (at: number) => ({
      ...(at === first
        ? { loading: 'eager' as const, fetchPriority: 'high' as const }
        : {}),
      onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
        // Loaded is not yet drawn: shown before it decodes, it would blank.
        event.currentTarget
          .decode()
          .catch(() => {})
          .then(() => isDrawn(at));
      },
      // A picture that can't come is not waited for.
      onError: () => isDrawn(at),
    }),
  };
}
