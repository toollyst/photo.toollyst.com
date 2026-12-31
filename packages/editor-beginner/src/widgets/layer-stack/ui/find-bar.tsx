'use client';

import { cn, type ListedLayer, msg, type Photo, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton, inputClass } from '@photo/ui-fields';
import { ListFilterIcon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { MarkPicker } from '../../../shared/ui/stage/layer-marks';
import {
  asksFor,
  type FoundKind,
  type FoundState,
  KINDS,
  leaveFinding,
  STATES,
  useFinding,
} from '../model/find';
import { pickRows } from '../model/rows';

const toggled = <T,>(all: readonly T[], one: T): T[] =>
  all.includes(one) ? all.filter((each) => each !== one) : [...all, one];

/** Chips of one of the ways to look, any number of them on. */
function Chips<Id extends string>({
  name,
  words,
  on,
  onToggle,
}: {
  name: string;
  words: Record<Id, string>;
  on: readonly Id[];
  onToggle: (id: Id) => void;
}) {
  const t = useT();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="px-1 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
        {t(name)}
      </legend>
      <div className="flex flex-wrap gap-1">
        {(Object.entries(words) as [Id, string][]).map(([id, label]) => (
          <BarChip
            key={id}
            data-find={id}
            pressed={on.includes(id)}
            onClick={() => onToggle(id)}
            className="h-7 bg-foreground/5 px-2 text-xs"
          >
            {t(label)}
          </BarChip>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Looks for layers over the list: by name, and by what they are, their
 * color and how they stand. How many there are is said, and pressed, they
 * are all picked.
 */
export function FindBar({
  photo,
  found,
}: {
  photo: Photo;
  /** What is found, when anything is asked for. */
  found: readonly ListedLayer[];
}) {
  const t = useT();
  const asked = useFinding();
  const field = useRef<HTMLInputElement>(null);
  const { kinds, marks, states, text } = asked;
  const chosen = kinds.length + marks.length + states.length;
  const asking = asksFor(asked);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  return (
    <search className="flex h-9 shrink-0 items-center gap-1 border-b px-1.5 pointer-coarse:h-12">
      <input
        ref={field}
        type="text"
        value={text}
        aria-label={t('Find layers')}
        placeholder={t('Find layers')}
        onChange={(event) => useFinding.setState({ text: event.target.value })}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            leaveFinding();
          }
          if (event.key === 'Enter' && asking) pickRows(photo, found);
        }}
        className={cn(
          inputClass,
          'h-7 min-w-0 flex-1 font-studio pointer-coarse:h-9',
        )}
      />
      <Button
        variant="ghost"
        size="sm"
        disabled={!asking || !found.length}
        title={t('Pick all that are found')}
        aria-label={t('Pick all {count} found', { count: found.length })}
        onClick={() => pickRows(photo, found)}
        // As wide with any count: the field stays.
        className="h-7 min-w-10 px-1.5 text-xs tabular-nums pointer-coarse:h-11"
      >
        {asking ? found.length : ''}
      </Button>
      <Popover>
        <PopoverTrigger
          render={
            <IconButton
              label={t('What to find')}
              data-chosen={chosen || undefined}
              icon={<ListFilterIcon className="size-3.5" />}
              className="size-7 rounded-md data-chosen:bg-accent data-chosen:text-brand pointer-coarse:size-11"
            />
          }
        />
        <PopoverContent
          align="end"
          aria-label={t('What to find')}
          className="grid w-64 grid-cols-1 gap-3 rounded-2xl p-3"
        >
          <Chips<FoundKind>
            name={msg('What it is')}
            words={KINDS}
            on={kinds}
            onToggle={(id) =>
              useFinding.setState({ kinds: toggled(kinds, id) })
            }
          />
          <Chips<FoundState>
            name={msg('How it stands')}
            words={STATES}
            on={states}
            onToggle={(id) =>
              useFinding.setState({ states: toggled(states, id) })
            }
          />
          <MarkPicker
            none={false}
            value={marks}
            onPick={(mark) =>
              mark && useFinding.setState({ marks: toggled(marks, mark) })
            }
            className="flex-wrap justify-between"
          />
        </PopoverContent>
      </Popover>
      <IconButton
        label={t('Close')}
        onClick={leaveFinding}
        icon={<XIcon className="size-3.5" />}
        // In the narrowest the button that opened it closes it.
        className="size-7 rounded-md pointer-coarse:size-11 @max-[17rem]/layers:hidden"
      />
    </search>
  );
}
