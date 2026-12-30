'use client';

import { artworkFor, type Step } from '@photo/doc';
import { cn, type Photo, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { IconButton } from '@photo/ui-fields';
import { ChevronDownIcon, XIcon } from 'lucide-react';

/** Another layer of the photo that a layer draws: picked by its name, and taken off again. */
export function LayerPick({
  photo,
  step,
  at,
  name: where,
  now,
  onPick,
}: {
  photo: Photo;
  /** The layer that draws it. */
  step: Step;
  /** Where on it, for what looks for it. */
  at: string;
  /** What it is there, in English. */
  name: string;
  /** Its id; empty for none. */
  now: string;
  onPick: (id: string | null) => void;
}) {
  const t = useT();
  const layers = artworkFor(photo, step.id);
  const name = layers.find(({ id }) => id === now)?.name;
  return (
    <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
      <span className="min-w-24 shrink-0 text-(length:--text-ui) whitespace-nowrap">
        {t(where)}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-art-at={at}
          aria-label={`${t(where)}, ${now ? t(name ?? 'Layer') : t('Nothing')}`}
          className="flex min-h-8 min-w-0 flex-1 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-left text-(length:--text-ui) outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <span
            className={cn(
              'min-w-0 flex-1 [overflow-wrap:anywhere]',
              !now && 'text-muted-foreground',
            )}
          >
            {now ? t(name ?? 'Layer') : t('Pick a layer')}
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-56">
          {layers.length ? (
            <DropdownMenuRadioGroup value={now} onValueChange={onPick}>
              {layers.map((each) => (
                <DropdownMenuRadioItem
                  key={each.id}
                  value={each.id}
                  closeOnClick
                  className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
                >
                  {t(each.name)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          ) : (
            <DropdownMenuItem disabled className="whitespace-normal">
              {t('Nothing else on the photo: add a picture or a text first.')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton
        label={t('Take it off: {name}', { name: t(where) })}
        disabled={!now}
        onClick={() => onPick(null)}
        icon={<XIcon className="size-4" />}
        className={cn(
          'size-7 shrink-0 pointer-coarse:size-11',
          !now && 'invisible',
        )}
      />
    </div>
  );
}
