'use client';

import {
  cn,
  LAYER_KEYS,
  type Photo,
  useHeldLayers,
  useKeyLabels,
  usePieces,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';

import { PASTE_KEYS } from '../../../shared/model/edits-keys';
import {
  pressErase,
  useDone,
  useUses,
} from '../../../shared/model/tools/area-work';
import { ThingCard } from '../../../shared/ui/thing-card';
import { WORKS, type Work } from '../model/works';
import { AimLine } from './aim-line';

/** The keys that do one of them, by its id. */
const KEYS: Partial<Record<Work['id'], string>> = {
  erase: LAYER_KEYS.delete.id,
  layer: LAYER_KEYS.duplicate.id,
  'paste-inside': PASTE_KEYS.inside.id,
};

/** How many stand in the row while a tool is in hand; the rest are behind More. */
const IN_ROW = 4;

const BUTTON =
  'h-7 min-w-0 rounded-lg px-1.5 text-xs whitespace-nowrap aria-disabled:opacity-50 pointer-coarse:h-11';

/**
 * What can be done with what is selected of the photo, over how its edge
 * is refined: a line that says what it works on, and the eight things, all
 * by name. `row`: while a tool that selects is in hand, whose options have
 * the room: the four done most, and the rest behind More. Faint, and as
 * large, while nothing is selected or an outline is still being drawn.
 */
export function AreaWork({ photo, row }: { photo: Photo; row?: boolean }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const uses = useUses(photo);
  // Points of an outline wait in hand: nothing here may drop them.
  const drawing = usePieces(photo.id).length > 0;
  const [running, setRunning] = useState<Work['id'] | null>(null);
  const off = !photo.area || drawing;
  const held = useHeldLayers();
  const works = WORKS.filter(({ pastes }) => !pastes || held);
  const press = async (work: Work) => {
    // Erasing goes on to the next while the last is still worked out.
    if (work.id === 'erase') return void work.press(photo.id);
    if (running) return;
    setRunning(work.id);
    await work.press(photo.id);
    setRunning(null);
  };
  const shortcutOf = ({ id }: Work) => {
    const command = KEYS[id];
    return command && keyOf(command);
  };

  const button = (work: Work) => {
    const about = work.about?.(photo, t);
    const shortcut = shortcutOf(work);
    const name = t(row ? (work.short ?? work.name) : work.name);
    const props = {
      variant: 'secondary',
      size: 'sm',
      'data-work': work.id,
      disabled: off,
      'aria-disabled': (!off && work.off?.(photo, uses)) || undefined,
      'aria-busy': running === work.id || undefined,
      onClick: () => void press(work),
      className: BUTTON,
    } as const;
    if (!about && !shortcut) {
      return (
        <Button key={work.id} {...props}>
          {name}
        </Button>
      );
    }
    return (
      <Tooltip key={work.id}>
        <TooltipTrigger render={<Button {...props} aria-description={about} />}>
          {name}
        </TooltipTrigger>
        <TooltipContent>
          {about ?? name}
          {shortcut ? <span className="opacity-60">{shortcut}</span> : null}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <fieldset
      data-area-work={row ? 'row' : 'all'}
      className="m-0 grid min-w-0 grid-cols-1 border-0 p-0 pb-2"
    >
      <legend className={cn(row ? 'sr-only' : 'contents')}>
        <h3 className="m-0 flex h-8 items-center text-xs font-medium whitespace-nowrap">
          {t('Do with the selection')}
        </h3>
      </legend>
      <AimLine photo={photo} uses={uses} off={off} />
      {row ? (
        <div className="flex gap-1 pt-1">
          {works.slice(0, IN_ROW).map((work) => (
            <span key={work.id} className="grid flex-auto">
              {button(work)}
            </span>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={off}
              render={
                <Button
                  variant="secondary"
                  size="sm"
                  data-work="more"
                  className={cn(BUTTON, 'shrink-0 gap-0.5')}
                />
              }
            >
              {t('More', undefined, 'short')}
              <ChevronDownIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-max">
              {works.slice(IN_ROW).map((work) => (
                <DropdownMenuItem
                  key={work.id}
                  data-work={work.id}
                  aria-disabled={work.off?.(photo, uses) || undefined}
                  onClick={() => void press(work)}
                  className="whitespace-nowrap aria-disabled:opacity-50 pointer-coarse:min-h-11"
                >
                  {t(work.name)}
                  {shortcutOf(work) ? (
                    <DropdownMenuShortcut>
                      {shortcutOf(work)}
                    </DropdownMenuShortcut>
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1 pt-1">{works.map(button)}</div>
      )}
      <ThingCard
        photoId={photo.id}
        things={['erase']}
        without={{
          name: t('Fill from around'),
          onPress: () => void pressErase(photo.id, 'texture'),
        }}
        className="mt-2"
      />
    </fieldset>
  );
}

/** What was done with a selection, said once to those who don't see the photo. */
export function AreaWorkSaid() {
  const { words, count } = useDone();
  return (
    // The same words again are read again: another space after them.
    <p role="status" data-area-work-said className="sr-only">
      {words}
      {count % 2 ? '\u00a0' : ''}
    </p>
  );
}
