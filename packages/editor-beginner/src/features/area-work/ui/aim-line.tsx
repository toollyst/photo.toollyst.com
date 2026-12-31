'use client';

import type { AreaAim, AreaUses, EraseBy } from '@photo/doc';
import { cn, type Photo, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import { useRef } from 'react';
import { useFitting } from '../../../shared/lib/use/use-fitting';
import {
  setAim,
  setFillBy,
  useAim,
  useFillBy,
} from '../../../shared/model/tools/area-work';
import { linesOf, wholeLine } from '../lib/line';

/** One thing to choose, and what is changed then. */
function Choice({
  value,
  name,
  does,
}: {
  value: string;
  name: string;
  does?: string;
}) {
  return (
    <DropdownMenuRadioItem
      value={value}
      closeOnClick
      className="pointer-coarse:min-h-11"
    >
      <span className="grid min-w-0 gap-0.5">
        <span className="[overflow-wrap:anywhere]">{name}</span>
        {does ? (
          <span className="text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">
            {does}
          </span>
        ) : null}
      </span>
    </DropdownMenuRadioItem>
  );
}

/**
 * What the buttons under it work on, in one line however long the names
 * are; pressed, it offers to aim them at the photo or at the layer, and
 * says what fills what is erased of the photo.
 */
export function AimLine({
  photo,
  uses,
  off,
}: {
  photo: Photo;
  /** Null while what is selected is still drawn. */
  uses: AreaUses | null;
  /** Nothing is selected, or something is being drawn to select. */
  off: boolean;
}) {
  const t = useT();
  const aim = useAim(photo.id);
  const fill = useFillBy(photo.id);
  const words = useRef<HTMLSpanElement>(null);
  const ways = !photo.area
    ? [t('Nothing is selected')]
    : uses
      ? linesOf(uses, fill, t)
      : [t('Drawing what is selected…')];
  const shown = useFitting(words, ways);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={off || !uses}
        data-aim={aim}
        className="-mx-1.5 flex h-7 min-w-0 items-center gap-1 rounded-md px-1.5 text-left text-xs text-muted-foreground outline-none hover:enabled:bg-accent hover:enabled:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      >
        <span className="sr-only">{t('What it works on:')} </span>
        <span
          ref={words}
          data-aim-line
          className="min-w-0 flex-1 overflow-hidden whitespace-nowrap"
        >
          {shown}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn('size-3.5 shrink-0', off && 'opacity-50')}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('What it works on')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={aim}
            onValueChange={(next) => setAim(photo, next as AreaAim)}
          >
            <Choice
              value="auto"
              name={t('Auto')}
              does={
                uses && aim === 'auto'
                  ? wholeLine(uses, fill, t)
                  : t('By where the selection is')
              }
            />
            <Choice
              value="photo"
              name={t('Photo')}
              does={t(
                'Erasing and adjusting change the photo alone, under all that is laid on it.',
              )}
            />
            {uses?.layer ? (
              <Choice
                value="layer"
                name={uses.layer.name}
                does={t(
                  'Erasing and Remove background: this layer alone. Adjusting: it and what is under it.',
                )}
              />
            ) : null}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {t('What fills what is erased of the photo')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={fill}
            onValueChange={(next) => setFillBy(photo.id, next as EraseBy)}
          >
            <Choice value="model" name={t('Remove model')} />
            <Choice value="texture" name={t('From around')} />
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
