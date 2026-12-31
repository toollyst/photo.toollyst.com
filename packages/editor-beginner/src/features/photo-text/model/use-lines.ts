import { usePhotoStore } from '@photo/editor';
import type { WordLine } from '@photo/engine';
import { useMemo } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  takenLines,
  useMadeTexts,
} from '../../../shared/model/tools/photo-text';
import { useLines } from './lines';

const NONE: readonly WordLine[] = [];

/** The lines of the photo to make texts of, from the top; null until it was read as it is cut now. */
export function useLinesLeft(photoId: string): readonly WordLine[] | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const read = useLines((s) => s.read[photoId]);
  const made = useMadeTexts();
  const frame = useFrame(photoId);
  const steps = photo?.steps;
  return useMemo(() => {
    if (
      !steps ||
      !read ||
      read.size.width !== frame.width ||
      read.size.height !== frame.height
    ) {
      return null;
    }
    if (!read.lines.length) return NONE;
    const taken = takenLines({ id: photoId, steps }, made);
    return read.lines.filter((line) => !taken.has(line));
  }, [photoId, steps, read, made, frame]);
}

/** The lines being made texts now. */
export const useMaking = (photoId: string): readonly WordLine[] =>
  useLines(({ making }) => (making?.photoId === photoId ? making.lines : NONE));

/** The one of them whose font is looked for now. */
export const useLooking = (photoId: string): WordLine | null =>
  useLines(({ making }) =>
    making?.photoId === photoId ? (making.lines[making.done] ?? null) : null,
  );
