'use client';

import { dropPieces, putDown, usePieces, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';

import { BrushSize, BrushSlider } from '../../../shared/ui/brush-size';
import { BarTile } from '../../../shared/ui/glass';

/** Erase's options: the brush's size, starting over, and Done. */
export function EraseOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const strokes = usePieces(photoId);
  return (
    <div className="grid grid-cols-1 gap-3">
      <BrushSize
        tool="erase"
        id={`${photoId}-brush`}
        help={
          <HelpTip label={t('How Erase works')}>
            <p className="m-0">
              {t('Paint over what should go. The gap fills in from around it.')}
            </p>
          </HelpTip>
        }
      />
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-11"
          disabled={!strokes.length}
          onClick={() => dropPieces(photoId)}
        >
          {t('Start over')}
        </Button>
        <Button
          size="sm"
          className="pointer-coarse:h-11"
          disabled={!strokes.length}
          onClick={() => putDown(photoId)}
        >
          {t('Done')}
        </Button>
      </div>
    </div>
  );
}

/** The same in a phone's row, which has its own Done. */
export function EraseRow({ photoId }: { photoId: string }) {
  const t = useT();
  const strokes = usePieces(photoId);
  return (
    <>
      <BrushSlider tool="erase" sized className="min-w-16 flex-1" />
      <BarTile
        label={t('Start over')}
        disabled={!strokes.length}
        onClick={() => dropPieces(photoId)}
        icon={<RotateCcwIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
