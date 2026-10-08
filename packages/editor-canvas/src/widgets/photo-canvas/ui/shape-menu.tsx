'use client';

import {
  COMBINE_OPS,
  combinableCount,
  combineShapes,
  convertSelectedToPath,
  type Photo,
  selectedShape,
  usePicked,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { IconButton } from '@photo/ui-fields';
import { SplineIcon, SquaresUniteIcon } from 'lucide-react';

/**
 * Shapes as Illustrator works them: Convert to path for the selected
 * shape, and, with two or more shapes or paths picked (⇧- or ⌘-click in
 * Layers), Combine shapes into one.
 */
export function ShapeMenu({ photo }: { photo: Photo }) {
  const t = useT();
  const picked = usePicked((s) =>
    s.photoId === photo.id && s.ids.length > 1 ? s.ids : null,
  );
  const count = picked ? combinableCount(photo, picked) : 0;
  if (picked && count > 1) {
    const label = t('Combine {count} shapes', { count });
    return (
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={label}
                    className="bg-background text-muted-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                  />
                }
              />
            }
          >
            <SquaresUniteIcon />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-auto min-w-44">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="whitespace-nowrap">
              {label}
            </DropdownMenuLabel>
            {COMBINE_OPS.map(({ op, label: name, hint, icon: Icon }) => (
              <Tooltip key={op}>
                <TooltipTrigger
                  render={
                    <DropdownMenuItem
                      onClick={() => void combineShapes(photo.id, picked, op)}
                    />
                  }
                >
                  <Icon />
                  <span className="whitespace-nowrap">{t(name)}</span>
                </TooltipTrigger>
                <TooltipContent side="left">{t(hint)}</TooltipContent>
              </Tooltip>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  if (picked || !selectedShape(photo)) return null;
  return (
    <IconButton
      variant="outline"
      className="bg-background"
      label={t('Convert to path')}
      icon={<SplineIcon />}
      onClick={() => convertSelectedToPath(photo.id)}
    />
  );
}
