'use client';

import { IconButton } from '@photo/ui-fields';
import { SquarePlusIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';

import { openNewCanvas } from '../model/new-canvas';

/** Opens the New canvas dialog, from a window's header. */
export function NewCanvasButton({ className }: { className?: string }) {
  const t = useT();
  return (
    <IconButton
      label={t('New canvas')}
      icon={<SquarePlusIcon />}
      className={className}
      onClick={openNewCanvas}
    />
  );
}
