'use client';

import {
  type ToolGroup,
  takeTool,
  toolCommand,
  toolOf,
  useKeyLabels,
  useT,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';

import { toolsIn } from '../lib/tool-order';
import { BarChip, BarTile } from './glass';

const ICON = 'size-4';

type Switching = {
  photoId: string;
  /** The one in hand. */
  tool: string;
  group: ToolGroup;
  /** What the tools of the group are, said. */
  label: string;
  /** On a phone: the icon alone, where the row has more to say. */
  brief?: boolean;
};

/** The tools of a group side by side: the one in hand, and the others a press away. */
export function ToolSwitch({ photoId, tool, group, label }: Switching) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <div
      role="toolbar"
      aria-label={t(label)}
      className="flex gap-1 pointer-coarse:gap-0.5"
    >
      {toolsIn(group).map(({ id, name, icon: Icon }) => (
        <BarTile
          key={id}
          data-group-tool={id}
          label={t(name)}
          shortcut={keyOf(toolCommand(id))}
          pressed={id === tool}
          onClick={() => takeTool(photoId, id)}
          icon={<Icon className={ICON} />}
          className="h-9 min-w-0 flex-1 pointer-coarse:h-11"
        />
      ))}
    </div>
  );
}

/** The same on a phone: one tile, its name and the others in a menu. */
export function ToolMenu({
  photoId,
  tool,
  group,
  label,
  brief = false,
}: Switching) {
  const t = useT();
  const held = toolOf(tool);
  if (!held) return null;
  const { icon: Icon, name } = held;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            data-group-menu
            aria-label={t(label)}
            className="h-11 shrink-0 gap-1 px-2"
          />
        }
      >
        <Icon className={ICON} />
        <span className={brief ? 'sr-only' : 'whitespace-nowrap'}>
          {t(name)}
        </span>
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup
          value={tool}
          onValueChange={(next) => takeTool(photoId, String(next))}
        >
          {toolsIn(group).map((each) => (
            <DropdownMenuRadioItem
              key={each.id}
              value={each.id}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              <each.icon className={ICON} />
              {t(each.name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
