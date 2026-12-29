'use client';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { OUTLINE_KEYS, OutlinePart } from '../../../shared/ui/outline-part';
import { PointsButton } from '../../../shared/ui/points-button';

/** A path shows its outline first, and the way to its points. */
export const pathPart: OwnPart = {
  id: 'path',
  when: ({ toolId }) => toolId === 'layer:path',
  Part: ({ photo, step }) => (
    <div className="grid grid-cols-1 gap-3">
      <OutlinePart photo={photo} step={step} />
      <PointsButton photoId={photo.id} />
    </div>
  ),
  omit: OUTLINE_KEYS,
};
