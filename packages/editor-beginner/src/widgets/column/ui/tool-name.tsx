'use client';

import { type HeldTool, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import { Fragment } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { toolsIn } from '../../../shared/lib/tool-order';

/** The tool in hand; one of several in its group is picked from here. `named`: its name is written too. */
export function ToolName({
  photoId,
  tool,
  named = false,
}: {
  photoId: string;
  tool: HeldTool;
  named?: boolean;
}) {
  const t = useT();
  const all = toolsIn(tool.group);
  // Those of the values are each for its own: another is not taken from here.
  if (tool.group === 'color' || all.length < 2) {
    return (
      <h2 className="shrink-0 text-(length:--text-ui) font-medium whitespace-nowrap">
        {t(tool.name)}
      </h2>
    );
  }
  const Icon = tool.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('Tool: {name}', { name: t(tool.name) })}
        className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      >
        <Icon className="size-4" />
        {named ? (
          <span className="text-(length:--text-ui) font-medium whitespace-nowrap">
            {t(tool.name)}
          </span>
        ) : null}
        <ChevronDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-max">
        {all.map((each, index) => {
          const Own = each.icon;
          return (
            <Fragment key={each.id}>
              {/* Those that find stand apart from those drawn with. */}
              {index && each.finds !== all[index - 1].finds ? (
                <DropdownMenuSeparator />
              ) : null}
              <DropdownMenuItem
                data-tool={each.id}
                onClick={() =>
                  each.id !== tool.id && pressTool(photoId, each.id)
                }
                className="pointer-coarse:min-h-11"
              >
                <Own />
                {t(each.name)}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
