'use client';

import { selectedThing } from '@photo/doc';
import { cn, PhoneSheet, type Photo, useIsPhone, useT } from '@photo/editor';
import { useEffect, useState } from 'react';

import { FloatingSheet } from '../../../shared/ui/floating-sheet';
import { GRAPH_TOOL, graphOf, openLarge, useLargeSheet } from '../model/sheet';
import { START } from './graph-part';
import { SheetBar } from './sheet-bar';
import { SheetTable } from './sheet-table';

/** How high it stands over the stage's foot, in px: the photo is fitted over it. */
export const LARGE_SHEET = 296;

/** The graph whose numbers are opened large, for as long as it is what is selected. */
export function useLargeSheetOf(photo: Photo | undefined) {
  const of = useLargeSheet((s) => s.of);
  const step = of && photo ? selectedThing(photo) : null;
  return step?.id === of && step?.toolId === GRAPH_TOOL ? step : null;
}

/** A graph's numbers over the stage's foot: it changes above them. */
export function GraphSheetLarge({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const phone = useIsPhone();
  const of = useLargeSheet((s) => s.of);
  const step = useLargeSheetOf(photo);
  const open = !!step;
  const [at, setAt] = useState(START);
  useEffect(() => {
    if (of && !open) openLarge(null);
  }, [of, open]);
  if (!step) return null;
  const on = { photoId: photo.id, stepId: step.id, graph: graphOf(step) };
  const inside = (
    <>
      <SheetTable
        {...on}
        at={at}
        onAt={setAt}
        roomy
        className={phone ? 'h-[60svh]' : 'min-h-0 flex-1'}
      />
      <SheetBar {...on} at={at} onAt={setAt} large />
    </>
  );
  const close = () => openLarge(null);
  if (phone) {
    return (
      <PhoneSheet
        open
        onOpenChange={(next) => next || close()}
        title={t('Graph data')}
      >
        <div className="grid grid-cols-1 gap-3 px-4 pb-4">{inside}</div>
      </PhoneSheet>
    );
  }
  return (
    <FloatingSheet
      title={t('Graph data')}
      open
      onClose={close}
      style={{ height: LARGE_SHEET }}
      className={cn('w-[880px]', className)}
    >
      {inside}
    </FloatingSheet>
  );
}
