'use client';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { GradientBar } from '../../../shared/ui/color/gradient-bar';
import { GradientButton } from '../../../shared/ui/fill-part';

/** A mesh's points are changed on the photo. */
export const meshPart: OwnPart = {
  id: 'gradient-mesh',
  when: ({ toolId }) => toolId === 'layer:gradient-mesh',
  Part: ({ photo }) => <GradientButton photoId={photo.id} />,
};

/** A gradient layer shows the colors it runs through, and the way to its line. */
export const gradientPart: OwnPart = {
  id: 'gradient',
  when: ({ toolId }) => toolId === 'layer:gradient',
  Part: ({ photo, step }) => (
    <div className="grid grid-cols-1 gap-3">
      {step.values.gradientType === 'noise' ? null : (
        <GradientBar photo={photo} where={{ stepId: step.id, of: 'fill' }} />
      )}
      <GradientButton photoId={photo.id} />
    </div>
  ),
  omit: ['from', 'to', 'stops'],
};
