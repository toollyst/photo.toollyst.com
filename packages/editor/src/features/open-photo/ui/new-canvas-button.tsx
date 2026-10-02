'use client';

import { IconButton } from '@photo/ui-fields';
import { SquarePlusIcon } from 'lucide-react';

import { openNewCanvas } from '../model/new-canvas';

/** Opens the New canvas dialog, from a window's header. */
export function NewCanvasButton({ className }: { className?: string }) {
  return (
    <IconButton
      label="New canvas"
      icon={<SquarePlusIcon />}
      className={className}
      onClick={openNewCanvas}
    />
  );
}
