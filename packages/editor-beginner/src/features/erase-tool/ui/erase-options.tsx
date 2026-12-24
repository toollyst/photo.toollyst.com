'use client';

import { dropPieces, putDown, usePieces, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';

import { BrushSize } from '../../../shared/ui/brush-size';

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
          disabled={!strokes.length}
          onClick={() => dropPieces(photoId)}
        >
          {t('Start over')}
        </Button>
        <Button
          size="sm"
          disabled={!strokes.length}
          onClick={() => putDown(photoId)}
        >
          {t('Done')}
        </Button>
      </div>
    </div>
  );
}
