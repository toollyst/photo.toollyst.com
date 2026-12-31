'use client';

import type { RetouchAim } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import { useRef } from 'react';

import { useFitting } from '../../lib/use/use-fitting';
import {
  setRetouchAim,
  useRetouchAim,
  useRetouchOn,
} from '../../model/stage/aim';
import { aimLines, HELD_WORDS } from '../../model/stage/aim-words';

/** One thing to aim at, and what it means. */
function Aim({
  value,
  name,
  does,
}: {
  value: RetouchAim;
  name: string;
  does: string;
}) {
  return (
    <DropdownMenuRadioItem
      value={value}
      closeOnClick
      className="pointer-coarse:min-h-11"
    >
      <span className="grid min-w-0 gap-0.5">
        <span className="[overflow-wrap:anywhere]">{name}</span>
        <span className="text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">
          {does}
        </span>
      </span>
    </DropdownMenuRadioItem>
  );
}

/** What the tool works on, in one line; pressed, it offers the others. */
export function RetouchAimLine({ photo }: { photo: Photo }) {
  const t = useT();
  const aim = useRetouchAim(photo.id);
  const on = useRetouchOn(photo);
  const picture = useRetouchPicture(photo);
  const words = useRef<HTMLSpanElement>(null);
  const shown = useFitting(words, aimLines(on, t));
  return (
    <div className="grid grid-cols-1 gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          data-retouch-aim={on.on}
          className="-mx-1.5 flex h-7 min-w-0 items-center gap-1 rounded-md px-1.5 text-left text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        >
          <span className="sr-only">{t('What it works on:')} </span>
          <span
            ref={words}
            data-retouch-line
            className="min-w-0 flex-1 overflow-hidden whitespace-nowrap"
          >
            {shown}
          </span>
          <ChevronDownIcon aria-hidden="true" className="size-3.5 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('What it works on')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={aim}
              onValueChange={(next) => setRetouchAim(photo, next as RetouchAim)}
            >
              <Aim
                value="auto"
                name={t('Auto')}
                does={t('The picture selected, or else the photo')}
              />
              <Aim
                value="photo"
                name={t('Photo')}
                does={t(
                  'Under all its adjustments: they can be changed after, and what is laid on it isn’t copied.',
                )}
              />
              {picture ? (
                <Aim
                  value="layer"
                  name={picture}
                  does={t('That picture alone: moved, it takes this with it.')}
                />
              ) : null}
              <Aim
                value="top"
                name={t('Over all that shows')}
                does={t(
                  'Reads the photo as it shows, with all that is on it. Change something under it, and it is drawn and filled again.',
                )}
              />
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {on.held ? (
        <p
          role="status"
          data-retouch-held={on.held}
          className="m-0 text-xs text-warning [overflow-wrap:anywhere]"
        >
          {t(HELD_WORDS[on.held])}
        </p>
      ) : null}
    </div>
  );
}

/** The name of the picture selected, that can be worked on alone. */
function useRetouchPicture(photo: Photo): string | null {
  const auto = useRetouchOn(photo, 'layer');
  return auto.on === 'layer' ? auto.name : null;
}
