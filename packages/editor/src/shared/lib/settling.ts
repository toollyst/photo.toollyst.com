/**
 * What a hand did and the photo doesn't have yet: strokes that wait for the
 * hand to rest, or for a place to be found. A file is made of the photo as
 * the person sees it, so what makes one has it put in first; the tool stays
 * in hand.
 */
type Settles = (photoId: string) => Promise<void> | void;

const settlers = new Set<Settles>();

/** Tells how what waits for a photo is put on it; it resolves once it is, and throws when it can't be. */
export function onSettle(settles: Settles): () => void {
  settlers.add(settles);
  return () => settlers.delete(settles);
}

/** Puts on a photo what waits for it. */
export async function settled(photoId: string): Promise<void> {
  await Promise.all([...settlers].map((settles) => settles(photoId)));
}
