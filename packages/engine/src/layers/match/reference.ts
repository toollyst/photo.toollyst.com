/*
 * Worker only. The reference a Match color step names. One that isn't here
 * (removed, or its file gone) is the step's error, never the photo passed
 * on unmatched as if it were done; naming none is a step not set yet.
 */
export function referenceOf<Picture>(
  photos: readonly string[],
  photo: (id: string) => Picture | null,
): Picture | null {
  if (!photos[0]) return null;
  const picture = photo(photos[0]);
  if (!picture) throw new Error('The reference photo can’t be found.');
  return picture;
}

/** The layer of this photo a Match color step names, drawn alone; gone, it is the step's error. Null for none. */
export async function referenceLayer<Picture>(
  id: string,
  layer: ((id: string) => Promise<Picture | null>) | undefined,
): Promise<Picture | null> {
  if (!id) return null;
  const drawn = (await layer?.(id)) ?? null;
  if (!drawn) throw new Error('The layer this is matched to is gone.');
  return drawn;
}

/** How much each pixel is covered, 0–1, of RGBA levels. */
export const coverageOf = (data: ArrayLike<number>): Float32Array =>
  Float32Array.from(
    { length: data.length / 4 },
    (_, i) => data[i * 4 + 3] / 255,
  );
