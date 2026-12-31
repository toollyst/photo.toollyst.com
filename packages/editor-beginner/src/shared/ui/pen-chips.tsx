'use client';

import { useT } from '@photo/editor';

import { usePen } from '../model/tools/pen';
import { BarChip } from './glass';

/** What pressing a pen harder makes more of. */
export function PenChips({ sizeOnly = false }: { sizeOnly?: boolean }) {
  const t = useT();
  const pen = usePen();
  const set = usePen.setState;
  return (
    <fieldset
      aria-label={t('Pen pressure')}
      className="m-0 flex min-h-9 min-w-0 items-center justify-between gap-2 border-0 p-0"
    >
      <span className="text-(length:--text-ui) whitespace-nowrap">
        {t('Pen pressure')}
      </span>
      <span className="flex gap-1">
        <BarChip
          pressed={pen.size}
          onClick={() => set({ size: !pen.size })}
          className="h-7 px-2"
        >
          {t('Width')}
        </BarChip>
        {sizeOnly ? null : (
          <BarChip
            pressed={pen.cover}
            onClick={() => set({ cover: !pen.cover })}
            className="h-7 px-2"
          >
            {t('Strength', undefined, 'brush')}
          </BarChip>
        )}
      </span>
    </fieldset>
  );
}
