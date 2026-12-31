import { type Photo, type StageCompare, useDelayed, useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import { Spinner } from '@photo/ui/components/spinner';
import { useEffect } from 'react';

import { noBeforeWords } from '../../../shared/lib/no-before-words';
import { useBefore } from '../../../shared/model/stage/before';
import { endCompare, useComparing } from '../../../shared/model/stage/compare';
import { momentWords } from '../../../shared/model/stage/moments';

/** What the photo is compared with on its stage, while it is. */
export function useStageCompare(photo: Photo, size: Size): StageCompare | null {
  const t = useT();
  const { id: photoId } = photo;
  const how = useComparing(photoId);
  const before = useBefore(photo, how !== null, size);
  // Another photo is shown: back on this one, it is alone.
  useEffect(() => () => void endCompare(photoId), [photoId]);
  const late = useDelayed(!!before && !before.there && !before.why);
  if (!how || !before) return null;
  const { moment, image, why } = before;
  return {
    how,
    before: why ? null : image,
    labels: {
      before: (
        <>
          {t('Before: {name}', { name: momentWords(photo, moment, t) })}
          {why ? (
            <span className="block">{noBeforeWords(why, t)}</span>
          ) : late ? (
            <span className="flex items-center gap-1.5">
              <Spinner
                aria-hidden
                className="size-3 motion-reduce:animate-none"
              />
              {t('Working it out…')}
            </span>
          ) : null}
        </>
      ),
      now: t('Now'),
    },
  };
}
