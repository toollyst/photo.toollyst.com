import { lacksPicture } from '@photo/doc';
import { type Photo, selectedWithin } from '@photo/editor';
import type { Within } from '@photo/engine';
import { useEffect, useState } from 'react';

/** As finely as the picture is counted. */
const SIDE = 1024;

export type SelectedWithin = { mask: Within; name: string };

let named = 0;

/**
 * Nothing is looked for in the photo to count it: what a model or a color
 * found is counted once its picture is kept with the photo, at rest. It is
 * asked for after so long all the same, ms, where none is kept.
 */
const KEPT_MS = 5000;

/**
 * Where the photo's selection is, for what is counted only there; null with
 * none, or till it is here. One before it stays till the next is drawn.
 */
export function useSelectedWithin(
  photo: Pick<Photo, 'id' | 'area' | 'drawn'>,
  on: boolean,
): SelectedWithin | null {
  const { id, area } = photo;
  const waits = lacksPicture(photo);
  const [drawn, setDrawn] = useState<(SelectedWithin & { id: string }) | null>(
    null,
  );
  useEffect(() => {
    if (!on || !area) return;
    let wanted = true;
    const ask = () =>
      selectedWithin(id, SIDE).then(
        (mask) => {
          named += 1;
          if (wanted && mask) setDrawn({ id, mask, name: `within ${named}` });
        },
        // It changed meanwhile, or can't be drawn: all of the photo is counted.
        () => wanted && setDrawn(null),
      );
    const later = waits ? setTimeout(ask, KEPT_MS) : undefined;
    if (!waits) void ask();
    return () => {
      wanted = false;
      clearTimeout(later);
    };
  }, [id, area, on, waits]);
  return area && drawn?.id === id ? drawn : null;
}
