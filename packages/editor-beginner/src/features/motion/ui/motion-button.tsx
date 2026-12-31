'use client';

import { cn, useKeyLabels, useT } from '@photo/editor';
import { FilmIcon } from 'lucide-react';

import { BarTile } from '../../../shared/ui/glass';
import { MOTION_KEY } from '../model/keys';
import { toggleMotion, useMotion } from '../model/motion';

/** Opens the timeline under the photo, and puts it away. */
export function MotionButton({ className }: { className?: string }) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <BarTile
      label={t('Timeline')}
      shortcut={keyOf(MOTION_KEY.id)}
      pressed={useMotion((s) => s.on)}
      onClick={toggleMotion}
      icon={<FilmIcon className="size-[18px]" />}
      className={cn('pointer-coarse:size-11', className)}
    />
  );
}
