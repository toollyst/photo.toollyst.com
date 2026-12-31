'use client';

import { maskTarget } from '@photo/doc';
import {
  cn,
  MASK_TOOL,
  type Photo,
  toolCommand,
  toolOf,
  useHeldTool,
  useKeyLabels,
  useMaskHeld,
  useT,
  useTools,
} from '@photo/editor';

import { pressTool } from '../../../shared/lib/photo-layers';
import { PHOTO_GROUPS, toolsIn } from '../../../shared/lib/tool-order';
import { useTarget } from '../../../shared/model/stage/looking';
import { TRANSFORM_TOOL } from '../../../shared/model/tools/edge-look';
import { BarTile } from '../../../shared/ui/glass';

/**
 * The tools that work on the photo: a tile for each group that has any,
 * which takes the one it last had in hand.
 */
export function ToolRow({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const photoId = photo.id;
  const t = useT();
  const keyOf = useKeyLabels();
  const held = useHeldTool(photoId);
  const last = useTools((s) => s.last);
  const { target } = useTarget(photo);
  // What moves the selection itself stands last, where a selection is what
  // is worked on or drawn, over a layer selected too; elsewhere the mask of
  // the layer does.
  const hold = useMaskHeld(photoId);
  const fifth =
    hold || held === MASK_TOOL
      ? MASK_TOOL
      : target.kind === 'area' || toolOf(held)?.group === 'area'
        ? TRANSFORM_TOOL
        : target.kind === 'step' && maskTarget(photo)
          ? MASK_TOOL
          : null;
  const onArea = toolsIn('area').filter(({ id }) => id === fifth);
  return (
    <div
      role="toolbar"
      aria-label={t('Photo tools')}
      className={cn('flex h-13 shrink-0 items-center gap-1', className)}
    >
      {PHOTO_GROUPS.map((group) => {
        const all = toolsIn(group).filter((tool) => !tool.onArea);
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
      {onArea.map((tool) => {
        const Icon = tool.icon;
        return (
          <BarTile
            key={tool.id}
            data-on-area={tool.id}
            label={t(tool.name)}
            shortcut={keyOf(toolCommand(tool.id))}
            pressed={tool.id === held}
            onClick={() => pressTool(photo.id, tool.id)}
            icon={<Icon className="size-[18px]" />}
            className="size-11 shrink-0 rounded-xl aria-pressed:bg-brand/20"
          />
        );
      })}
    </div>
  );
}
