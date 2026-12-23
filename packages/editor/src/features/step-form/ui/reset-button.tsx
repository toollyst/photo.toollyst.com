'use client';

import { IconButton } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';

/**
 * Puts what it stands beside back to the defaults, in the room every form
 * keeps on its right (`RESET_ROOM`), so nothing moves when it comes and goes.
 */
export function ResetButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <IconButton
      label={label}
      size="icon-xs"
      icon={<RotateCcwIcon />}
      onClick={onClick}
      // Inset by itself: across the first row of what holds it.
      className="absolute inset-y-0 left-full row-start-1 row-end-2 my-auto pointer-coarse:size-11"
    />
  );
}

/** The room on a form's right for the resets: a finger's on a touch screen. */
export const RESET_ROOM = 'pr-6 pointer-coarse:pr-11';
