'use client';

import { toggleTool, useHeldTool, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { CrosshairIcon } from 'lucide-react';

import { COLOR_PULL } from '../model/stage/color-view';

/** Takes the tool that drags a color of the photo, or puts it down. */
export function PullButton({ photoId }: { photoId: string }) {
  const t = useT();
  const held = useHeldTool(photoId) === COLOR_PULL;
  return (
    <IconButton
      label={t('Drag a color on the photo')}
      icon={<CrosshairIcon />}
      aria-pressed={held}
      onClick={() => toggleTool(photoId, COLOR_PULL)}
      className="shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:size-11"
    />
  );
}
