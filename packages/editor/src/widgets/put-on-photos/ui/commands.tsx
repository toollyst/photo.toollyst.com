'use client';

import {
  type ActionChange,
  type ActionCommand,
  type AskedAgain,
  commandValues,
  labelWords,
  lostCommands,
  type PhotoAction,
} from '@photo/doc';
import { defaultValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  GripVerticalIcon,
} from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { ValuesForm } from '../../../features/step-form';
import { msg, type Translate, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { useSorting } from './use-sorting';

const ANEW: Record<AskedAgain['find'], string> = {
  auto: msg('Worked out from each photo'),
  level: msg('Made level in each photo'),
  perspective: msg('Straightened in each photo'),
  edges: msg('Fitted to the faces in each photo'),
  lens: msg('By the lens of each photo'),
  flat: msg('Turned the way each photo lies'),
  dust: msg('Looked for in each photo'),
  bake: msg('Made of each photo’s own pixels'),
};

/** What there is to say of a command under its name. */
function noteOf(command: ActionCommand, isLost: boolean, t: Translate) {
  if (command.pixels) return t('Of the first photo’s pixels: never played');
  if (isLost) return t('Needs a step that is off, gone or after it');
  const { again } = command;
  if (again && !again.off) return t(ANEW[again.find]);
  const set = commandValues(command);
  const tool = set && getTool(set.toolId);
  if (!tool || !set) return '';
  return (
    tool.summarize?.(
      { ...defaultValues(tool), ...set.values } as Parameters<
        NonNullable<typeof tool.summarize>
      >[0],
      t,
    ) ?? ''
  );
}

/** One step of an action: on or off, what it is, its values, and its place. */
function Command({
  id,
  command,
  index,
  count,
  isLost,
  isOpen,
  onOpen,
  onChange,
  handle,
  shift,
}: {
  id: string;
  command: ActionCommand;
  index: number;
  count: number;
  isLost: boolean;
  isOpen: boolean;
  onOpen: (open: boolean) => void;
  onChange: (
    change: Omit<NonNullable<ActionChange['command']>, 'index'>,
  ) => void;
  handle: ReturnType<ReturnType<typeof useSorting>['handle']>;
  shift: { by: number; isHeld: boolean };
}) {
  const t = useT();
  const name = labelWords(command.label, t);
  const set = commandValues(command);
  const note = noteOf(command, isLost, t);
  const anew = command.again && command.again.find !== 'bake';
  const more = useRef<HTMLButtonElement>(null);
  const move = (to: number) => {
    if (to < 0 || to >= count) return;
    onChange({ to });
  };
  return (
    <li
      data-command={index}
      style={shift.by ? { transform: `translateY(${shift.by}px)` } : undefined}
      className={cn(
        'relative rounded-lg bg-popover',
        shift.isHeld
          ? 'z-10 bg-accent shadow-float'
          : 'transition-transform motion-reduce:transition-none',
      )}
      onKeyDown={(event) => {
        if (!event.altKey) return;
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        move(index + by);
      }}
    >
      <div className="flex min-h-11 min-w-0 items-center gap-1.5">
        <span
          aria-hidden
          {...handle}
          className="grid h-11 w-5 shrink-0 cursor-grab touch-none place-items-center text-faint active:cursor-grabbing pointer-coarse:w-9"
        >
          <GripVerticalIcon className="size-3.5" />
        </span>
        <Checkbox
          aria-label={name}
          checked={command.on && !command.pixels}
          disabled={command.pixels}
          onCheckedChange={(on) => onChange({ on: on === true })}
        />
        <button
          type="button"
          aria-expanded={set ? isOpen : undefined}
          disabled={!set}
          onClick={() => onOpen(!isOpen)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1 self-stretch rounded-md py-1 pl-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            (!command.on || command.pixels) && 'text-muted-foreground',
          )}
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-(length:--text-ui) [overflow-wrap:anywhere]">
              {name}
            </span>
            {note ? (
              <span
                className={cn(
                  'text-2xs [overflow-wrap:anywhere]',
                  isLost ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {note}
              </span>
            ) : null}
          </span>
          {set ? (
            isOpen ? (
              <ChevronDownIcon
                aria-hidden
                className="size-3.5 shrink-0 text-faint"
              />
            ) : (
              <ChevronRightIcon
                aria-hidden
                className="size-3.5 shrink-0 text-faint"
              />
            )
          ) : null}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                ref={more}
                variant="ghost"
                size="icon-sm"
                aria-label={t('More for {name}', { name })}
                className="shrink-0 text-muted-foreground pointer-coarse:size-11"
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max">
            {anew ? (
              <DropdownMenuCheckboxItem
                checked={!command.again?.off}
                onCheckedChange={(on) => onChange({ anew: on })}
              >
                {t('Look again in each photo')}
              </DropdownMenuCheckboxItem>
            ) : null}
            <DropdownMenuItem disabled={!index} onClick={() => move(index - 1)}>
              {t('Move up')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === count - 1}
              onClick={() => move(index + 1)}
            >
              {t('Move down')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={count < 2}
              onClick={() => onChange({ remove: true })}
            >
              {t('Delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {isOpen && set ? (
        <div className="px-2 pt-1 pb-3">
          <ValuesForm
            idPrefix={`${id}-${index}`}
            toolId={set.toolId}
            values={set.values}
            keys={set.all ? undefined : Object.keys(set.values)}
            onChange={(key, value) => onChange({ values: { [key]: value } })}
          />
        </div>
      ) : null}
    </li>
  );
}

/** The steps of an action in their order: dragged, or with ⌥ and an arrow, to another place. */
export function Commands({
  action,
  onChange,
}: {
  action: PhotoAction;
  onChange: (change: ActionChange) => void;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  const lost = lostCommands(action);
  const { commands } = action;
  const change = (
    index: number,
    of: Omit<NonNullable<ActionChange['command']>, 'index'>,
  ) => {
    // The one open keeps its place in the list, not among the steps.
    if (of.to !== undefined || of.remove) setOpen(null);
    onChange({ command: { index, ...of } });
  };
  const { handle, shift, isDragging } = useSorting(
    commands.length,
    (from, to) => change(from, { to }),
  );
  return (
    <ol aria-label={t('Steps')} className="m-0 flex list-none flex-col p-0">
      {commands.map((command, index) => (
        <Command
          // biome-ignore lint/suspicious/noArrayIndexKey: a step has no name of its own, and holds nothing
          key={index}
          id={id}
          command={command}
          index={index}
          count={commands.length}
          isLost={lost.has(index)}
          isOpen={open === index && !isDragging}
          onOpen={(on) => setOpen(on ? index : null)}
          onChange={(of) => change(index, of)}
          handle={handle(index)}
          shift={shift(index)}
        />
      ))}
    </ol>
  );
}
