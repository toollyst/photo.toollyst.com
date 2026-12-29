'use client';

import { setBrush, useT } from '@photo/editor';

import { BrushSize, BrushSlider } from '../../../shared/ui/brush-size';
import { PaintColors } from '../../../shared/ui/paint-colors';

const paints = () => setBrush('brush', { erase: false });

/** The brush's options: its color and its size. */
export function BrushOptions({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors
          photoId={photoId}
          label={t('Brush color')}
          onPick={paints}
        />
      </div>
      <BrushSize tool="brush" id={`${photoId}-brush`} />
    </div>
  );
}

/** The same in a phone's row: the size stays, the colors slide under a finger. */
export function BrushRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <BrushSlider tool="brush" sized className="w-28 shrink-0" />
      <div className="flex h-11 min-w-0 flex-1 items-center overflow-x-auto scrollbar-none">
        <PaintColors
          photoId={photoId}
          label={t('Brush color')}
          onPick={paints}
        />
      </div>
    </>
  );
}
