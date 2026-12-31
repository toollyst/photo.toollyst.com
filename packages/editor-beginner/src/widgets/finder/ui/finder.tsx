'use client';

import {
  behindModal,
  cn,
  formatKey,
  keyCommand,
  msg,
  PhoneSheet,
  useIsPhone,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { Input } from '@photo/ui/components/input';
import { Kbd } from '@photo/ui/components/kbd';
import { SearchIcon } from 'lucide-react';
import {
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { findItems } from '../../../features/add-items';
import { FIND_ANY_KEY } from '../../../shared/model/find-key';
import { useBeginner } from '../../../shared/model/stage/beginner';
import { stopTyping, typingNow } from '../../../shared/model/tools/typing';
import { FloatingSheet } from '../../../shared/ui/floating-sheet';
import {
  type Command,
  commandsNow,
  FIND_IN_PHOTO,
  findInPhoto,
  KIND_NAMES,
} from '../model/commands';
import { noteFound, recentlyFound } from '../model/recent';

const close = () => useBeginner.getState().setSheet(null);

/** Lines drawn at once, and more of them as the list is gone down. */
const SOME = 40;

/** Words still being put together (Korean, Japanese …): the keys are theirs. */
const composing = (event: KeyboardEvent) =>
  event.isComposing || event.keyCode === 229;

/** Runs it over the photo again: a phone's sheet covers it for a moment more. */
function whenUncovered(run: () => void, frames = 60) {
  if (frames && behindModal()) {
    requestAnimationFrame(() => whenUncovered(run, frames - 1));
  } else run();
}

type Group = { name: string | null; commands: Command[] };

const HEADINGS: Record<Command['kind'], string> = {
  do: msg('What can be done'),
  tool: msg('Tools'),
  value: msg('Values'),
  view: msg('View'),
  app: msg('App'),
  add: msg('What to add'),
};

/** With nothing typed: what was done last, then all there is, what can be done now. */
function everyGroup(all: readonly Command[], recent: readonly string[]) {
  const last = recent.flatMap((id) => all.find((each) => each.id === id) ?? []);
  const rest = all.filter(({ why }) => !why);
  const kinds = Object.keys(HEADINGS) as Command['kind'][];
  return [
    { name: msg('Recent'), commands: last },
    ...kinds.map((kind) => ({
      name: HEADINGS[kind],
      commands: rest.filter((each) => each.kind === kind),
    })),
  ].filter(({ commands }) => commands.length);
}

/** The best fits first, those that can be done now before those that can't. */
function foundGroups(
  all: readonly Command[],
  typed: string,
  t: ReturnType<typeof useT>,
): Group[] {
  const now = findItems(all, typed, t);
  // The very name typed stays first, though it can't be done: it says why.
  const [best] = now;
  const can = now.filter((each) => !each.why || each === best);
  const not = now.filter((each) => each.why && each !== best);
  const commands = [...can, ...not];
  return commands.length ? [{ name: null, commands }] : [];
}

function Row({
  command,
  id,
  selected,
  onPick,
  onPoint,
}: {
  command: Command;
  id: string;
  selected: boolean;
  onPick: () => void;
  onPoint: () => void;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { icon: Icon, name, kind, place, key, shown, why } = command;
  const shortcut = key ? keyOf(key) : shown && formatKey(shown);
  return (
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      aria-disabled={why ? true : undefined}
      data-command={command.id}
      // The field keeps the keyboard.
      onPointerDown={(event) => event.preventDefault()}
      onPointerMove={onPoint}
      onClick={onPick}
      onKeyDown={undefined}
      className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-(length:--text-ui) aria-selected:bg-accent pointer-coarse:min-h-11"
    >
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center text-muted-foreground *:size-4',
          why && 'opacity-50',
        )}
      >
        {Icon ? <Icon /> : null}
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-1">
        <span
          className={cn(
            '[overflow-wrap:anywhere]',
            why && 'text-muted-foreground',
          )}
        >
          {t(name)}
        </span>
        {why ? (
          <span className="text-xs text-muted-foreground">{t(why)}</span>
        ) : null}
      </span>
      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
        {place ? t(place) : t(KIND_NAMES[kind], undefined, 'command')}
      </span>
      {shortcut ? (
        <Kbd className="shrink-0 pointer-coarse:hidden">{shortcut}</Kbd>
      ) : null}
    </div>
  );
}

/** What the finder holds: a field, and what it finds, the first of them picked. */
function FinderPanel({
  photoId,
  inputRef,
}: {
  photoId: string;
  inputRef: Ref<HTMLInputElement>;
}) {
  const t = useT();
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  // As it stood when this opened: a list that changes under the hand is no list.
  const [all] = useState(() =>
    // But itself: that is for the app's menu.
    commandsNow(photoId).filter(({ key }) => key !== FIND_ANY_KEY.id),
  );
  const [recent] = useState(recentlyFound);
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const [drawn, setDrawn] = useState(SOME);

  // The words are taken apart before the first letter, which finds at once.
  useEffect(() => {
    const ready = setTimeout(() => findItems(all, '?', t));
    return () => clearTimeout(ready);
  }, [all, t]);

  const finding = typed.trim() !== '';
  const found = finding ? foundGroups(all, typed, t) : everyGroup(all, recent);
  // No command is called so: a thing in the photo may be.
  const groups: Group[] = found.length
    ? found
    : [
        {
          name: msg('Nothing by that name.'),
          commands: [findInPhoto(photoId, typed)],
        },
      ];
  const commands = groups.flatMap((group) => group.commands);
  const optionId = (index: number) => `${listId}-${index}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: what is typed changes the list
  useLayoutEffect(() => {
    if (!active) {
      if (list.current) list.current.scrollTop = 0;
      return;
    }
    document
      .getElementById(`${listId}-${active}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, typed, listId]);

  const pick = (command: Command) => {
    if (command.why) return;
    if (command.id !== FIND_IN_PHOTO) noteFound(command.id);
    close();
    whenUncovered(() => void command.run());
  };
  const type = (next: string) => {
    setTyped(next);
    setActive(0);
    setDrawn(SOME);
  };
  const go = (to: number) => {
    const next = Math.min(commands.length - 1, Math.max(0, to));
    setActive(next);
    if (next >= drawn - 5) setDrawn(next + SOME);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (composing(event.nativeEvent)) return;
    const by: Record<string, number> = {
      ArrowDown: active + 1,
      ArrowUp: active - 1,
      PageDown: active + 8,
      PageUp: active - 8,
    };
    if (event.key in by) {
      event.preventDefault();
      go(by[event.key]);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const command = commands[active];
      if (command) pick(command);
    }
  };

  let index = 0;
  return (
    <div className="flex min-h-0 flex-col gap-2 max-sm:pt-1">
      <div className="relative shrink-0">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t('Find a command')}
          aria-autocomplete="list"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={optionId(active)}
          placeholder={t('A tool, a value, what to do …')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={typed}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onKeyDown}
          className="pl-9 pointer-coarse:h-11"
        />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={t('What was found')}
        onScroll={(event) => {
          const { scrollTop, clientHeight, scrollHeight } = event.currentTarget;
          if (scrollHeight - scrollTop - clientHeight < 400) {
            setDrawn((now) => (now < commands.length ? now + SOME : now));
          }
        }}
        className="-mx-2 h-[360px] min-h-0 shrink overflow-y-auto overscroll-contain px-2 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:h-[50svh]"
      >
        {groups.map(({ name, commands: some }) => {
          const start = index;
          index += some.length;
          if (start >= drawn) return null;
          return (
            <Fragment key={name ?? 'found'}>
              {name ? (
                <div
                  role="presentation"
                  className="px-2.5 pt-3 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground first:pt-1"
                >
                  {t(name)}
                </div>
              ) : null}
              {some.slice(0, drawn - start).map((command, at) => (
                <Row
                  key={command.id}
                  command={command}
                  id={optionId(start + at)}
                  selected={start + at === active}
                  onPick={() => pick(command)}
                  onPoint={() => active !== start + at && setActive(start + at)}
                />
              ))}
            </Fragment>
          );
        })}
      </div>
      <p aria-live="polite" className="sr-only">
        {finding
          ? commands[active]?.why
            ? t(commands[active].why)
            : t('{count} found', {
                count: found.length ? commands.length : 0,
              })
          : ''}
      </p>
    </div>
  );
}

/**
 * Finds anything by its name and does it: a tool is taken, a value is
 * brought up to be typed, a feature is done or opens. ⌘K, or the glass on
 * the top bar; on a phone a sheet from the bottom.
 */
export function Finder({ photoId }: { photoId: string }) {
  const t = useT();
  const open = useBeginner((s) => s.sheet === 'find');
  const phone = useIsPhone();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || behindModal()) return;
      if (keyCommand(event) !== FIND_ANY_KEY.id) return;
      const { sheet, setSheet } = useBeginner.getState();
      event.preventDefault();
      // What is typed on the photo is done; a number half typed goes in.
      if (sheet !== 'find') {
        if (typingNow()) stopTyping();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
      setSheet(sheet === 'find' ? null : 'find');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const panel = open ? (
    <FinderPanel key={photoId} photoId={photoId} inputRef={input} />
  ) : null;
  if (phone) {
    return (
      <PhoneSheet
        title={t('Find a command')}
        open={open}
        onOpenChange={(next) => !next && close()}
      >
        {panel}
      </PhoneSheet>
    );
  }
  return (
    <FloatingSheet
      title={t('Find a command')}
      open={open}
      onClose={close}
      className="top-6 max-h-[calc(100%-48px)] w-[560px]"
    >
      {panel}
    </FloatingSheet>
  );
}
