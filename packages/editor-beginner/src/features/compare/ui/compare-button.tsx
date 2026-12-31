'use client';

import {
  cn,
  HELD_CLASS,
  toolOf,
  useHeldTool,
  useHold,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { SquareSplitHorizontalIcon } from 'lucide-react';

import {
  compare,
  comparing,
  endCompare,
  useComparing,
} from '../../../shared/model/stage/compare';
import { holdLook } from '../../../shared/model/stage/looks';
import { BarTile } from '../../../shared/ui/glass';
import { COMPARE_KEYS } from '../model/keys';

/**
 * The photo as it was before: held down, in its place for as long; pressed,
 * the two in one by a line, until it is pressed again. While its crop is
 * set there is none: that shows the whole photo itself.
 */
export function CompareButton({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const on = useComparing(photoId) !== null;
  const tool = toolOf(useHeldTool(photoId));
  const cropping = tool?.kind === 'held' && !!tool.frames;
  const held = useHold(
    cropping ? undefined : () => holdLook(photoId, null, ''),
  );
  return (
    <BarTile
      {...held}
      label={t('Compare: hold to see before, press for both')}
      aria-label={t('Compare')}
      shortcut={keyOf(COMPARE_KEYS.before.id)}
      pressed={on}
      disabled={cropping}
      onClick={() =>
        comparing(photoId) ? endCompare(photoId) : compare(photoId, 'split')
      }
      icon={<SquareSplitHorizontalIcon className="size-[18px]" />}
      className={cn('pointer-coarse:size-11', HELD_CLASS, className)}
    />
  );
}
