import { type Photo, useTools } from '@photo/editor';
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
