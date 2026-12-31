'use client';

import { cn, useKeyLabels, useT } from '@photo/editor';
import { PrinterIcon } from 'lucide-react';
import {
  readyPrint,
  togglePrint,
  usePrint,
} from '../../../shared/model/stage/print';
import { BarTile } from '../../../shared/ui/glass';
import { PRINT_KEY } from '../model/keys';

/** The photo as it prints, until it is pressed again. */
export function PrintButton({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <BarTile
      label={t('Print preview')}
      shortcut={keyOf(PRINT_KEY.id)}
      pressed={usePrint((s) => s.on)}
      onPointerEnter={() => void readyPrint(photoId).catch(() => {})}
      onClick={togglePrint}
      icon={<PrinterIcon className="size-[18px]" />}
      className={cn('pointer-coarse:size-11', className)}
    />
  );
}
