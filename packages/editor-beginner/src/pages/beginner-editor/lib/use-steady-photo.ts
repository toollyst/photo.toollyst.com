import { usePhotoStore } from '@photo/editor';
import { useCallback, useEffect, useState } from 'react';

/** How long the photo before stays for the next one's picture. */
const WAIT_MS = 400;

/**
 * The photo the editor shows, on the way from one to another: the one
 * before, its picture in its own box under its own name, until the next
 * one's picture is drawn (`drawn`), so all of it changes in one frame. One
 * that takes longer comes anyway, its small picture first.
 */
export function useSteadyPhoto(photoId: string): {
  shown: string;
  /** On its way: drawn out of sight. */
  coming: string | null;
  drawn: () => void;
} {
  const [shown, setShown] = useState(photoId);
  const gone = usePhotoStore((s) => !s.photos[shown]);
  if (gone && shown !== photoId) setShown(photoId);
  const coming = shown === photoId ? null : photoId;
  useEffect(() => {
    if (!coming) return;
    const late = setTimeout(() => setShown(coming), WAIT_MS);
    return () => clearTimeout(late);
  }, [coming]);
  return {
    shown,
    coming,
    drawn: useCallback(() => setShown(photoId), [photoId]),
  };
}
