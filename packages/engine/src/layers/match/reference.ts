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
