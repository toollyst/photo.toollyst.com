'use client';

import { GRAY_TOOL, heldOwn, switchGray } from '@photo/doc';
import { usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { triedHeld } from '../../../shared/model/held';

/** The photo in black and white, or back in color: on Color's own line, folded or not. What was set in either stays. */
export function GrayButton({ photoId, on }: { photoId: string; on: boolean }) {
  const t = useT();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={on}
      onClick={() =>
        usePhotoStore.getState().edit(photoId, (photo, others) => {
          if (heldOwn(photo, [GRAY_TOOL]).length) {
            triedHeld();
            return null;
          }
          return switchGray(photo, others);
        })
      }
      className="mr-1 h-7 rounded-lg px-2 text-xs aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
    >
      {t('Black & white')}
    </Button>
  );
}
