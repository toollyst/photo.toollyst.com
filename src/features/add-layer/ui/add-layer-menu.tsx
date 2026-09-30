'use client';

import { type LayerChoice, layerMenu } from '@photo/tools';
import { LayersPlusIcon } from 'lucide-react';
import {
  insertionIndex,
  type Photo,
  usePhotoStore,
} from '@/src/entities/photo';
import { cn } from '@/src/shared/lib/utils';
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
} from '@/src/shared/ui/shadcn/dropdown-menu';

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
  const add = (item: LayerChoice) => {
    usePhotoStore
      .getState()
      .insertStep(photo.id, item.toolId, insertionIndex(photo), item.values);
    onAdded?.(item.toolId);
  };
  const row = (item: LayerChoice) => (
    <DropdownMenuItem key={item.id} onClick={() => add(item)}>
      <item.icon className="text-muted-foreground" />
      <span className="whitespace-nowrap">{item.label}</span>
    </DropdownMenuItem>
  );
  const [top, ...submenus] = layerMenu;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:border-brand/50 hover:bg-brand/5 hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40 data-popup-open:border-brand/50 data-popup-open:bg-brand/5 data-popup-open:text-brand',
          className,
        )}
      >
        <LayersPlusIcon className="size-3.5" />
        Add layer
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuGroup>{top.items.map(row)}</DropdownMenuGroup>
        <DropdownMenuSeparator />
        {submenus.map((menu) => (
          <DropdownMenuSub key={menu.label}>
            <DropdownMenuSubTrigger className="gap-2.5">
              <menu.icon className="text-muted-foreground" />
              <span className="whitespace-nowrap">{menu.label}</span>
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
