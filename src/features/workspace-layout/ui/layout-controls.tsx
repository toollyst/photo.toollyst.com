'use client';

import {
  LayoutPanelLeftIcon,
  PanelLeftIcon,
  PanelRightIcon,
} from 'lucide-react';

import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Button } from '@/src/shared/ui/shadcn/button';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/src/shared/ui/shadcn/dropdown-menu';

import { PANES, useLayoutStore } from '../model/store';

const groupButton = 'bg-background';

/** Title bar controls for the side columns and each window, like VS Code. */
export function LayoutControls({ className }: { className?: string }) {
  const panes = useLayoutStore((s) => s.panes);
  const { toggleSide, togglePane, reset } = useLayoutStore.getState();
  const left = panes.photos || panes.steps;
  const right = panes.tools || panes.settings;

  return (
    <ButtonGroup className={className}>
      <IconButton
        variant="outline"
        className={cn(groupButton, left && 'text-foreground')}
        label={left ? 'Hide photos and steps' : 'Show photos and steps'}
        shortcut="⌘B"
        aria-pressed={left}
        icon={<PanelLeftIcon />}
        onClick={() => toggleSide('left')}
      />
      <IconButton
        variant="outline"
        className={cn(groupButton, right && 'text-foreground')}
        label={right ? 'Hide tools and settings' : 'Show tools and settings'}
        shortcut="⌥⌘B"
        aria-pressed={right}
        icon={<PanelRightIcon />}
        onClick={() => toggleSide('right')}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Customize layout"
              className={cn(groupButton, 'text-muted-foreground')}
            />
          }
        >
          <LayoutPanelLeftIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Windows</DropdownMenuLabel>
            {PANES.map((pane) => (
              <DropdownMenuCheckboxItem
                key={pane.id}
                checked={panes[pane.id]}
                onCheckedChange={() => togglePane(pane.id)}
              >
                {pane.label}
                <DropdownMenuShortcut>{pane.shortcut}</DropdownMenuShortcut>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={reset}>Reset layout</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}
