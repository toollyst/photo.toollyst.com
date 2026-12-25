'use client';

import {
  cn,
  toolCommand,
  useHeldTool,
  useKeyLabels,
  useT,
  useTools,
} from '@photo/editor';

import { pressTool } from '../../../shared/lib/photo-layers';
import { PHOTO_GROUPS, toolsIn } from '../../../shared/lib/tool-order';
import { BarTile } from '../../../shared/ui/glass';

/**
 * The tools that work on the photo: a tile for each group that has any,
 * which takes the one it last had in hand.
 */
export function ToolRow({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const held = useHeldTool(photoId);
  const last = useTools((s) => s.last);
  return (
    <div
      role="toolbar"
      aria-label={t('Photo tools')}
      className={cn('flex h-13 shrink-0 items-center gap-1', className)}
    >
      {PHOTO_GROUPS.map((group) => {
        const all = toolsIn(group);
        const tool = all.find(({ id }) => id === last[group]) ?? all[0];
        if (!tool) return null;
        const Icon = tool.icon;
        return (
          <BarTile
            key={group}
            label={t(tool.name)}
            shortcut={keyOf(toolCommand(tool.id))}
            pressed={all.some(({ id }) => id === held)}
            onClick={() => pressTool(photoId, tool.id)}
            icon={<Icon className="size-[18px]" />}
            className="size-11 shrink-0 rounded-xl aria-pressed:bg-brand/20"
          />
        );
      })}
    </div>
  );
}
