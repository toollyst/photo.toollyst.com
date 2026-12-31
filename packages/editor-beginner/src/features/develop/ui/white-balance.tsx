'use client';

import {
  RESET_ROOM,
  toolCommand,
  useHeldTool,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { PipetteIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { DROPPER } from '../../../shared/model/tools/dropper';

/** White balance's own line, over its two values: Auto for it alone, and the dropper. */
export function WhiteBalance({
  photoId,
  auto,
}: {
  photoId: string;
  auto: ReactNode;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const held = useHeldTool(photoId) === DROPPER;
  return (
    <div className={cn(RESET_ROOM, 'pb-2')}>
      <div className="flex min-h-8 items-center gap-1">
        <span className="flex-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
          {t('White balance')}
        </span>
        {auto}
        <IconButton
          label={t('White balance dropper')}
          shortcut={keyOf(toolCommand(DROPPER))}
          icon={<PipetteIcon />}
          aria-pressed={held}
          onClick={() => pressTool(photoId, DROPPER)}
          className="aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:size-11"
        />
      </div>
    </div>
  );
}
