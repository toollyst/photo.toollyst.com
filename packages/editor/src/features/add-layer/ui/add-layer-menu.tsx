'use client';

import { type LayerChoice, layerMenu, layerPresets } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { LayersPlusIcon, WandSparklesIcon } from 'lucide-react';
import type { Photo } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { addLayer, addLayerPreset } from '../lib/add-layer';

type AddLayerMenuProps = {
  photo: Photo;
  className?: string;
  /** Called with the new step's tool, e.g. to show the canvas on phones. */
  onAdded?: (toolId: string) => void;
};

/**
 * Adds a manual layer after the selected step: text, an image, a shape, a
 * fill or an adjustment, with every setting open.
 */
export function AddLayerMenu({ photo, className, onAdded }: AddLayerMenuProps) {
  const t = useT();
  const add = (item: LayerChoice) => {
    addLayer(photo, item);
    onAdded?.(item.toolId);
  };
  const row = (item: LayerChoice) => (
    <DropdownMenuItem key={item.id} onClick={() => add(item)}>
      <item.icon className="text-muted-foreground" />
      <span className="whitespace-nowrap">{t(item.label)}</span>
    </DropdownMenuItem>
  );
  const [top, ...submenus] = layerMenu;

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Add layer')}
                  className={cn(
                    'text-muted-foreground data-popup-open:bg-muted data-popup-open:text-foreground',
                    className,
                  )}
                />
              }
            />
          }
        >
          <LayersPlusIcon />
        </TooltipTrigger>
        <TooltipContent>{t('Add layer')}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuGroup>{top.items.map(row)}</DropdownMenuGroup>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="gap-2.5">
            <WandSparklesIcon className="text-muted-foreground" />
            <span className="whitespace-nowrap">{t('Ready-made')}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-auto min-w-48">
            {layerPresets.map((preset) => (
              <DropdownMenuItem
                key={preset.id}
                onClick={() => {
                  const id = addLayerPreset(photo, preset);
                  if (id) onAdded?.('layer:board');
                }}
              >
                <preset.icon className="text-muted-foreground" />
                <span className="whitespace-nowrap">{t(preset.name)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        {submenus.map((menu) => (
          <DropdownMenuSub key={menu.label}>
            <DropdownMenuSubTrigger className="gap-2.5">
              <menu.icon className="text-muted-foreground" />
              <span className="whitespace-nowrap">{t(menu.label)}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-auto min-w-48">
              {menu.items.map(row)}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
