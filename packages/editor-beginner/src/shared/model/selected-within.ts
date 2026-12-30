import { type Photo, selectedWithin } from '@photo/editor';
import type { Within } from '@photo/engine';
import { useEffect, useState } from 'react';

/** As finely as the picture is counted. */
const SIDE = 1024;

export type SelectedWithin = { mask: Within; name: string };

let named = 0;

/**
 * Where the photo's selection is, for what is counted only there; null with
 * none, or till it is here. One before it stays till the next is drawn.
 */
export function useSelectedWithin(
  photo: Pick<Photo, 'id' | 'area'>,
  on: boolean,
): SelectedWithin | null {
  const { id, area } = photo;
  const [drawn, setDrawn] = useState<(SelectedWithin & { id: string }) | null>(
    null,
  );
  useEffect(() => {
    if (!on || !area) return;
    let wanted = true;
    selectedWithin(id, SIDE).then(
      (mask) => {
        named += 1;
        if (wanted && mask) setDrawn({ id, mask, name: `within ${named}` });
      },
      // It changed meanwhile, or can't be drawn: all of the photo is counted.
      () => wanted && setDrawn(null),
    );
    return () => {
      wanted = false;
    };
  }, [id, area, on]);
  return area && drawn?.id === id ? drawn : null;
}
