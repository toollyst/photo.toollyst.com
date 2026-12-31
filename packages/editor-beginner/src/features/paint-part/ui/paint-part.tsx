'use client';

import { type Photo, takeTool, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { BrushIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { PAINT_LAYER } from '../../../shared/model/tools/paint';

/** What paint shows first: the brush, to go on painting on it. */
function PaintPart({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <Button
      variant="secondary"
      className="w-full pointer-coarse:h-11"
      onClick={() => takeTool(photo.id, 'brush')}
    >
      <BrushIcon />
      {t('Paint on it')}
    </Button>
  );
}

export const paintPart: OwnPart = {
  id: 'paint',
  when: (step) => step.toolId === PAINT_LAYER,
  Part: PaintPart,
};
