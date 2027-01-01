/*
 * Photos kept twice: the same picture in another file, smaller or packed
 * again (what Lightroom finds only when the two are the same byte for
 * byte). The pictures were compared already (the engine's `isSamePicture`);
 * here is which of them belong together, and which is worth keeping. Pure.
 */

/** A photo as far as it matters here. */
export type KeptPhoto = {
  id: string;
  /** Its file: a virtual copy has the one it was made from. */
  ref: string | null;
  /** When it was taken, as the camera wrote it. */
  taken?: string;
  raw: boolean;
  edited: boolean;
  /** Stars, a flag to keep it, a label, keywords: what the person did to it. */
  marked: boolean;
  pixels: number;
  /** How large its file is; null when that isn't known. */
  bytes: number | null;
  createdAt: number;
};

/**
 * Whether two may be one photo by what is said of them: not when they were
 * taken at other times (a burst's shots look alike), not a RAW and what
 * was made of it, not one file's virtual copies.
 */
export const mayBeOne = (a: KeptPhoto, b: KeptPhoto): boolean =>
  a.raw === b.raw &&
  !(a.ref !== null && a.ref === b.ref) &&
  !(a.taken && b.taken && a.taken !== b.taken);

/** The one worth keeping first: what the person worked on, then the most of a picture, then the oldest here. */
const byWorth = (a: KeptPhoto, b: KeptPhoto) =>
  Number(b.edited) - Number(a.edited) ||
  Number(b.marked) - Number(a.marked) ||
  b.pixels - a.pixels ||
  (b.bytes ?? 0) - (a.bytes ?? 0) ||
  a.createdAt - b.createdAt;

/**
 * The photos kept twice or more, together, each group the one worth
 * keeping first; the groups in the photos' order. `same` are the pairs
 * that are one picture, by their place.
 */
export function duplicateGroups(
  photos: readonly KeptPhoto[],
  same: readonly (readonly [number, number])[],
): string[][] {
  const first = photos.map((_, n) => n);
  const of = (n: number): number => {
    let at = n;
    while (first[at] !== at) {
      first[at] = first[first[at]];
      at = first[at];
    }
    return at;
  };
  for (const [a, b] of same) {
    const [one, other] = [of(a), of(b)];
    if (one !== other) first[Math.max(one, other)] = Math.min(one, other);
  }
  const groups = new Map<number, KeptPhoto[]>();
  photos.forEach((photo, n) => {
    const at = of(n);
    const there = groups.get(at);
    if (there) there.push(photo);
    else groups.set(at, [photo]);
  });
  return [...groups.values()].flatMap((group) =>
    group.length > 1 ? [group.sort(byWorth).map(({ id }) => id)] : [],
  );
}
