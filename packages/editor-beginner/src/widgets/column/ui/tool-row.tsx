'use client';

import {
  type HeldTool,
  type ToolGroup,
  toolCommand,
  tools,
  useHeldTool,
  useKeyLabels,
  useT,
  useTools,
} from '@photo/editor';

import { pressTool } from '../../../shared/lib/photo-layers';
import { BarTile } from '../../../shared/ui/glass';

/** The groups that have a tile here whatever is selected, in their order. */
const GROUPS: ToolGroup[] = ['area', 'retouch', 'reshape', 'crop'];

/** The tools of a group kept in hand. */
export const toolsIn = (group: ToolGroup): HeldTool[] =>
  tools().filter(
    (tool): tool is HeldTool => tool.kind === 'held' && tool.group === group,
  );

/**
 * The tools that work on the photo: a tile for each group that has any,
 * which takes the one it last had in hand.
 */
export function ToolRow({ photoId }: { photoId: string }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const held = useHeldTool(photoId);
  const last = useTools((s) => s.last);
  return (
    <div
      role="toolbar"
      aria-label={t('Photo tools')}
      className="flex h-13 shrink-0 items-center gap-1 px-2.5"
    >
      {GROUPS.map((group) => {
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
            className="size-11 rounded-xl aria-pressed:bg-brand/20"
          />
        );
      })}
    </div>
  );
}
