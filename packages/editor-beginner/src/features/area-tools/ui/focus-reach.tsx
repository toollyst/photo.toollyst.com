'use client';

import { useT } from '@photo/editor';
import { useId } from 'react';

import { ValueLine } from '../../../shared/ui/px-slider';
import {
  setFindValues,
  useFindValues,
  useLastPick,
} from '../model/find-values';

/** How soft what is in focus may be, once that is what was selected last. */
export function FocusReach({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const picked = useLastPick(photoId, 'focus');
  const { range } = useFindValues(photoId, 'focus');
  if (!picked) return null;
  return (
    <div data-focus-reach>
      <ValueLine
        id={id}
        name={t('How much is in focus')}
        value={range}
        unit="%"
        least={0}
        most={100}
        toSlider={(value) => value / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(next) => setFindValues(photoId, 'focus', { range: next })}
      />
    </div>
  );
}
