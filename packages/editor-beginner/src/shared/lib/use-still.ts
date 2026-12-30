import { type Photo, usePhotoStore, useTools } from '@photo/editor';
import { useState } from 'react';

/**
 * The photo as it was before the drag on it that is going on: what shows
 * its values, drawn at every move, would take the better part of the time
 * the photo has to follow the hand.
 */
export function useStill(now: Photo): Photo {
  const dragging = useTools((s) => s.dragging);
  const [before, setBefore] = useState(now);
  if (!dragging && before !== now) setBefore(now);
  // Another photo is not a move of this one.
  return dragging && before.id === now.id ? before : now;
}

/**
 * What was made of the photo's layers (their small pictures), as it was
 * before the drag that is going on: they come one after another meanwhile.
 */
export function useStillResults(photoId: string) {
  const dragging = useTools((s) => s.dragging);
  const [before, setBefore] = useState(
    () => usePhotoStore.getState().results[photoId],
  );
  const now = usePhotoStore((s) => (dragging ? before : s.results[photoId]));
  if (!dragging && before !== now) setBefore(now);
  return now;
}
