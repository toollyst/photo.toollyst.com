'use client';

import { useT } from '@photo/editor';
import { Minimize2Icon } from 'lucide-react';

import { BarTile, GLASS } from '../../../shared/ui/glass';
import { leaveFull } from '../model/screens';

/** The way back from the photo alone, for a hand without a key. */
export function LeaveFull() {
  const t = useT();
  return (
    <BarTile
      label={t('Everything again')}
      shortcut="Esc"
      onClick={leaveFull}
      icon={<Minimize2Icon className="size-4" />}
      className={`${GLASS} absolute top-3 right-3 z-30 size-8 opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100 pointer-coarse:size-11 motion-reduce:transition-none`}
    />
  );
}
