'use client';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { PointsButton } from '../../../shared/ui/points-button';

/** A path shows the way to its points first. */
export const pathPart: OwnPart = {
  id: 'path',
  when: ({ toolId }) => toolId === 'layer:path',
  Part: ({ photo }) => <PointsButton photoId={photo.id} />,
};
