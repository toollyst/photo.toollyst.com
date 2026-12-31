/*
 * How a blend's steps are spread from its first end to its second: evenly,
 * or gathered at either (Illustrator has none; CorelDRAW calls it
 * acceleration). A cubic Bézier in time alone: each end has one handle,
 * whose place along the way says how fast the steps leave it.
 */

/** How steps gather at each end: 0 even, 100 all they can, −100 spread. */
export type Pace = { start: number; end: number };
/** What goes by a pace of its own: where a step is, its size and shape, its colors. */
export const PACED = ['place', 'shape', 'color'] as const;
export type Paced = (typeof PACED)[number];
export type BlendPace = Partial<Record<Paced, Pace>>;

export const EVEN: Pace = { start: 0, end: 0 };
const THIRD = 1 / 3;

/** A pace's number kept to what there is. */
const kept = (n: number) =>
  Math.min(100, Math.max(-100, Math.round(n * 10) / 10));

export const paceOf = ({ start, end }: Pace): Pace => ({
  start: kept(start),
  end: kept(end),
});

export const isEven = (pace: Pace | undefined) =>
  !pace || (!pace.start && !pace.end);

/** How far from its own end a handle is, of the whole way (0–1): a third when even. */
const farOf = (gather: number) =>
  gather >= 0
    ? THIRD * (1 - gather / 100)
    : THIRD + (1 - THIRD) * (-gather / 100);
const gatherOf = (far: number) =>
  far <= THIRD ? 100 * (1 - far / THIRD) : (-100 * (far - THIRD)) / (1 - THIRD);

/** Where the two handles are along the way, 0 the first end to 1 the second. */
export const paceHandles = ({ start, end }: Pace) => ({
  start: farOf(start),
  end: 1 - farOf(end),
});

/** The pace with one handle put at a place along the way. */
export const withPaceHandle = (
  pace: Pace,
  which: keyof Pace,
  at: number,
): Pace => {
  const along = Math.min(1, Math.max(0, at));
  return paceOf({
    ...pace,
    [which]: gatherOf(which === 'start' ? along : 1 - along),
  });
};

/** How far along the way (0–1) a share of the steps is. Never back. */
export function pacedBy(pace: Pace | undefined): (t: number) => number {
  if (!pace || isEven(pace)) return (t) => t;
  const { start, end } = paceHandles(pace);
  return (t) => {
    const u = 1 - t;
    return 3 * u * u * t * start + 3 * u * t * t * end + t * t * t;
  };
}

/** How many times as fast as evenly it goes at its fastest. */
export function fastest(pace: Pace | undefined): number {
  if (isEven(pace)) return 1;
  const at = pacedBy(pace);
  const parts = 32;
  let most = 1;
  for (let i = 0; i < parts; i++) {
    most = Math.max(most, (at((i + 1) / parts) - at(i / parts)) * parts);
  }
  return most;
}

/** The same steps told from the other end. */
export const turnedPace = (pace: BlendPace): BlendPace =>
  Object.fromEntries(
    Object.entries(pace).map(([key, { start, end }]) => [
      key,
      { start: end, end: start },
    ]),
  );

/** Only what isn't even, as it is kept; undefined when all is. */
export function keptPace(pace: BlendPace): BlendPace | undefined {
  const out: BlendPace = {};
  for (const key of PACED) {
    const own = pace[key];
    if (own && !isEven(own)) out[key] = paceOf(own);
  }
  return Object.keys(out).length ? out : undefined;
}
