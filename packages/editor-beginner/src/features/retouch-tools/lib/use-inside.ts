import { insideOf, letGoInsides, type Photo } from '@photo/editor';
import type { Area } from '@photo/engine';
import { useEffect, useState } from 'react';

/** What is selected of a photo, as strokes and patches take it: once it is drawn, when it has to be. */
export function useInside(photo: Photo): Area | null {
  const { id, area } = photo;
  const [drawn, setDrawn] = useState<{ of: Area; area: Area | null }>();
  useEffect(() => {
    if (!area) return;
    let gone = false;
    Promise.resolve(insideOf(id, area)).then(
      (now) => {
        if (!gone) setDrawn({ of: area, area: now });
      },
      () => {},
    );
    return () => {
      gone = true;
      letGoInsides(id);
    };
  }, [id, area]);
  return area && drawn?.of === area ? drawn.area : null;
}
