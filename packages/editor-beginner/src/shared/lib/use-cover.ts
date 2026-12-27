import { type CoverOf, coverOf } from '@photo/editor';
import { type Area, normalizeArea } from '@photo/engine';
import { useEffect, useState } from 'react';

/**
 * What an area covers of the photo: the last one until the next is there,
 * null with none, and whether it is this area's.
 */
export function useCover(
  photoId: string,
  area: Area | null,
): { cover: CoverOf | null; told: boolean } {
  // The same however it is said: one laid on a layer is as it was gone round.
  const key = area && JSON.stringify(normalizeArea(area));
  const [cover, setCover] = useState<{ key: string; cover: CoverOf | null }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked as the key says
  useEffect(() => {
    if (!key || !area) return;
    let gone = false;
    coverOf(photoId, area).then(
      (now) => {
        if (!gone) setCover({ key, cover: now });
      },
      (error) => {
        console.warn(error);
        if (!gone) setCover({ key, cover: null });
      },
    );
    return () => {
      gone = true;
    };
  }, [photoId, key]);
  return key
    ? { cover: cover?.cover ?? null, told: cover?.key === key }
    : { cover: null, told: true };
}
