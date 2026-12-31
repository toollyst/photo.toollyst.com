'use client';

import {
  isLift,
  marginOf,
  type Step,
  USUAL_MARGIN,
  withMargin,
} from '@photo/doc';
import { type Photo, takeTool, useT } from '@photo/editor';
import { LassoSelectIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { selectedLayer } from '../../../shared/model/layer-values';
import { BarChip } from '../../../shared/ui/glass';
import { MarginLine } from '../../../shared/ui/stage/margin-line';

/** What a patch shows first: its tool, which moves it and changes what it covers, and how far past that it reaches. */
function PatchPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { set } = selectedLayer(photo, step);
  // What is moved is what was selected, and no more round it.
  const margin = isLift(step) ? null : marginOf(step.values);
  return (
    <div className="grid grid-cols-1 gap-2">
      <BarChip
        data-patch-again
        onClick={() => takeTool(photo.id, 'patch')}
        className="justify-self-start"
      >
        <LassoSelectIcon />
        {t('Move or change it on the photo')}
      </BarChip>
      {margin === null ? null : (
        <MarginLine
          photo={photo}
          value={margin === 'brush' ? USUAL_MARGIN : margin}
          onChange={(next) => {
            const mask = withMargin(step.values, next);
            if (mask) set(mask);
          }}
        />
      )}
    </div>
  );
}

export const patchPart: OwnPart = {
  id: 'patch',
  // Another photo's eyes are gone back to with the face tool.
  when: (step) => step.toolId === 'layer:patch' && !step.values.asset,
  Part: PatchPart,
};
