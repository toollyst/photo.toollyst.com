'use client';

import { Button } from '@photo/ui/components/button';
import { ButtonGroup } from '@photo/ui/components/button-group';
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
} from '@photo/ui/components/dropdown-menu';
import {
  LayoutPanelLeftIcon,
  PanelLeftIcon,
  PanelRightIcon,
} from 'lucide-react';
import { cn } from '../../../shared/lib/utils';
import { windowPanels } from '../../../shared/panels';
import { IconButton } from '../../../shared/ui/icon-button';

import { isPaneShown, isSideShown, useLayoutStore } from '../model/store';

const groupButton = 'bg-background';

/** Title bar controls for the side columns and each window, like VS Code. */
export function LayoutControls({ className }: { className?: string }) {
  const panes = useLayoutStore((s) => s.panes);
  const { toggleSide, togglePane, reset } = useLayoutStore.getState();
  const left = isSideShown(panes, 'left');
  const right = isSideShown(panes, 'right');

  return (
    <ButtonGroup className={className}>
      <IconButton
        variant="outline"
        className={cn(groupButton, 'ws-toggle-left')}
        label={left ? 'Hide photos and layers' : 'Show photos and layers'}
        shortcut="⌘B"
        aria-pressed={left}
        icon={<PanelLeftIcon />}
        onClick={() => toggleSide('left')}
      />
      <IconButton
        variant="outline"
        className={cn(groupButton, 'ws-toggle-right')}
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
            {windowPanels().map((pane) => (
              <DropdownMenuCheckboxItem
                key={pane.id}
                checked={isPaneShown(panes, pane.id)}
                onCheckedChange={() => togglePane(pane.id)}
              >
                {pane.title}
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
