'use client';

import { BLUR_TOOL, type Step, showsThrough } from '@photo/doc';
import type { Photo } from '@photo/editor';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { methodOf } from '../../../shared/model/stage/blur';
import { ThingCard } from '../../../shared/ui/thing-card';
import { DepthValues } from './depth-values';
import { MethodPicker } from './method-picker';
import { LineValues, PinValues } from './place-values';

/** Which way it blurs, by what that is for, and what each way is placed on the photo with. */
function BlurPart({ photo, step }: { photo: Photo; step: Step }) {
  const method = methodOf(step);
  // On a smart object it is drawn on that layer's own canvas: nothing is placed on the photo.
  const placed = !showsThrough(photo, step);
  return (
    <div className="grid grid-cols-1 gap-3">
      <MethodPicker photoId={photo.id} step={step} />
      <ThingCard photoId={photo.id} things={['blur-depth']} />
      {placed && method === 'depth' ? (
        <DepthValues photo={photo} step={step} />
      ) : null}
      {placed && method === 'field' ? (
        <PinValues photo={photo} step={step} />
      ) : null}
      {placed && method === 'path' ? (
        <LineValues photo={photo} step={step} />
      ) : null}
    </div>
  );
}

export const blurPart: OwnPart = {
  id: 'blur',
  when: (step) => step.toolId === BLUR_TOOL,
  Part: BlurPart,
  omit: ['method', 'focalDepth', 'depthRange', 'focusStrokes', 'pins', 'path'],
};
