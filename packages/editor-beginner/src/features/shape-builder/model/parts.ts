import type { ShapeParts } from '@photo/doc';
import { shapeParts, usePhotoStore, usePicked } from '@photo/editor';
import { useEffect, useState } from 'react';

import { type Hits, hitsOf } from '../lib/hits';

export type Parts = { of: ShapeParts; hits: Hits };

/** Those picked together; null: every shape that shows. */
export function useBuildsOn(photoId: string): readonly string[] | null {
  return usePicked((s) =>
    s.photoId === photoId && s.ids.length > 1 ? s.ids : null,
  );
}

/**
 * The parts the shapes make, for as long as they are these: null while they
 * are worked out, `none` when there are no two shapes to build with.
 */
export function useParts(photoId: string): Parts | 'none' | null {
  const ids = useBuildsOn(photoId);
  const steps = usePhotoStore((s) => s.photos[photoId]?.steps);
  const groups = usePhotoStore((s) => s.photos[photoId]?.groups);
  const [made, setMade] = useState<{
    steps: unknown;
    groups: unknown;
    ids: unknown;
    parts: Parts | 'none';
  } | null>(null);
  useEffect(() => {
    let gone = false;
    shapeParts(photoId, ids, () => !gone).then(
      (of) => {
        if (gone) return;
        const parts = of ? { of, hits: hitsOf(of.regions) } : 'none';
        setMade({ steps, groups, ids, parts });
      },
      // Without the shape tools a press says so.
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [photoId, ids, steps, groups]);
  return made?.steps === steps && made?.groups === groups && made?.ids === ids
    ? made.parts
    : null;
}
