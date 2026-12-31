'use client';

import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { ScanIcon } from 'lucide-react';
import { type SoftOf, useSoftBecause } from '../model/soft-because';
import { toggleAt100, useAt100 } from '../model/stage/at-100';

/**
 * Brings the photo to 100 %, where sharpening and noise can be judged, and
 * back to how it was. Under it, there, what keeps the photo a little soft
 * while one of these values (`of`) is dragged, when something does.
 */
export function SeeAt100({ photoId, of }: { photoId: string; of: SoftOf }) {
  const t = useT();
  const { on, can, inPixels } = useAt100(photoId);
  const soft = useSoftBecause(photoId, of, inPixels);
  return (
    <div className="mb-3 grid grid-cols-1 justify-items-start gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={on}
        disabled={!can}
        onClick={() => toggleAt100(photoId, on)}
        className="h-7 rounded-lg px-2 text-xs aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
      >
        <ScanIcon className="size-3.5" />
        {t('View at 100%')}
      </Button>
      {soft ? (
        <p
          data-soft
          className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {soft.value
            ? t(
                'A little soft while you drag, sharp when you let go: {layer} is on with {value}.',
                { layer: t(soft.layer), value: t(soft.value) },
              )
            : soft.masked
              ? t(
                  'A little soft while you drag, sharp when you let go: {layer} has a mask.',
                  { layer: t(soft.layer) },
                )
              : t(
                  'A little soft while you drag, sharp when you let go: {layer} is over it.',
                  { layer: t(soft.layer) },
                )}
        </p>
      ) : null}
    </div>
  );
}
