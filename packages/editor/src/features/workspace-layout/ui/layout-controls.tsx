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
import { IconButton } from '@photo/ui-fields';
import {
  LayoutPanelLeftIcon,
  PanelLeftIcon,
  PanelRightIcon,
} from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { windowPanels } from '../../../shared/panels';

import { isPaneShown, isSideShown, useLayoutStore } from '../model/store';

const groupButton = 'bg-background';

/** Title bar controls for the side columns and each window, like VS Code. */
export function LayoutControls({ className }: { className?: string }) {
  const panes = useLayoutStore((s) => s.panes);
  const { toggleSide, togglePane, reset } = useLayoutStore.getState();
  const left = isSideShown(panes, 'left');
  const right = isSideShown(panes, 'right');
  const t = useT();

  return (
    <ButtonGroup className={className}>
      <IconButton
        variant="outline"
        className={cn(groupButton, 'ws-toggle-left')}
        label={left ? t('Hide photos and layers') : t('Show photos and layers')}
        shortcut="⌘B"
        aria-pressed={left}
        icon={<PanelLeftIcon />}
        onClick={() => toggleSide('left')}
      />
      <IconButton
        variant="outline"
        className={cn(groupButton, 'ws-toggle-right')}
        label={
          right ? t('Hide tools and settings') : t('Show tools and settings')
        }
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
              aria-label={t('Customize layout')}
              className={cn(groupButton, 'text-muted-foreground')}
            />
          }
        >
          <LayoutPanelLeftIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('Windows')}</DropdownMenuLabel>
            {windowPanels().map((pane) => (
              <DropdownMenuCheckboxItem
                key={pane.id}
                checked={isPaneShown(panes, pane.id)}
                onCheckedChange={() => togglePane(pane.id)}
              >
                {t(pane.title)}
                <DropdownMenuShortcut>{pane.shortcut}</DropdownMenuShortcut>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={reset}>
            {t('Reset layout')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}
