'use client';

import {
  ensureFont,
  type FontFamily,
  type FontKind,
  fontFamilyOf,
  googleFamilies,
  LOCAL_FONT,
} from '@photo/engine';
import type { InstalledFont } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { toast } from '@photo/ui/components/toast';
import { IconButton } from '@photo/ui-fields';
import {
  CheckIcon,
  ChevronDownIcon,
  FilePlusIcon,
  SearchIcon,
  StarIcon,
} from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { openFont, usePhotoStore } from '../../../entities/photo';
import { msg, translate, useT } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';
import { localFonts } from '../../../shared/platform';
import {
  choiceOf,
  type FontChoice,
  type FontFilter,
  type FontSection,
  fontChoices,
  fontName,
  fontSections,
  isChoice,
  scriptOf,
} from '../lib/font-choices';
import { readFontMixes, START_MIXES, useFontMixes } from '../model/font-mixes';
import {
  noteFont,
  readKeptFonts,
  starFont,
  useKeptFonts,
} from '../model/fonts';

const ROW = 48;
const HEAD = 30;
const TALL = 340;
/** Rows drawn past what is seen, so a wheel's turn finds them there. */
const PAST = 4;
/** A row's own face is fetched once it stays in view this long: a fling asks for none. */
const REST_MS = 120;
/** A font arrowed to is put on once the hand rests on it. */
const TRY_MS = 160;
/** So many letters of the text are shown in each font. */
const SHOWN = 22;

const SECTION_NAMES: Record<FontSection['id'], string> = {
  found: msg('Fonts found'),
  recent: msg('Last used'),
  mixes: msg('Mixed fonts'),
  files: msg('In this photo'),
  picks: msg('Good to start with'),
  device: msg('This device'),
  google: msg('Google Fonts'),
  starred: msg('Starred'),
};

const FROM: readonly { id: FontFilter['from']; name: string }[] = [
  { id: 'all', name: msg('All') },
  { id: 'device', name: msg('This device') },
  { id: 'files', name: msg('My files') },
  { id: 'starred', name: msg('Starred') },
];

const KINDS: readonly { value: FontKind; name: string }[] = [
  { value: 'sans-serif', name: msg('Sans serif') },
  { value: 'serif', name: msg('Serif') },
  { value: 'display', name: msg('Display') },
  { value: 'handwriting', name: msg('Handwriting') },
  { value: 'monospace', name: msg('Monospace') },
];

const SCRIPTS: readonly { value: string; name: string }[] = [
  { value: 'korean', name: msg('Korean') },
  { value: 'japanese', name: msg('Japanese') },
  { value: 'chinese-simplified', name: msg('Chinese (Simplified)') },
  { value: 'chinese-traditional', name: msg('Chinese (Traditional)') },
  { value: 'latin', name: msg('Latin') },
  { value: 'latin-ext', name: msg('Latin, more letters') },
  { value: 'vietnamese', name: msg('Vietnamese') },
  { value: 'cyrillic', name: msg('Cyrillic') },
  { value: 'greek', name: msg('Greek') },
  { value: 'hebrew', name: msg('Hebrew') },
  { value: 'arabic', name: msg('Arabic') },
  { value: 'thai', name: msg('Thai') },
  { value: 'devanagari', name: msg('Devanagari') },
];

const ANY = 'any';

/** The face a choice shows itself in: an installed one as the system draws it, its file unread. */
const faceOf = ({ from, name, value, face }: FontChoice) =>
  from === 'device' ? `"${name}", system-ui` : fontFamilyOf(face ?? value);

type Row =
  | { head: FontSection['id']; top: number }
  | { choice: FontChoice; section: FontSection['id']; top: number };

/** The rows of the list, each with where it starts, and how tall they are together. */
function laidOut(sections: readonly FontSection[]) {
  const rows: Row[] = [];
  let top = 0;
  for (const { id, choices } of sections) {
    rows.push({ head: id, top });
    top += HEAD;
    for (const choice of choices) {
      rows.push({ choice, section: id, top });
      top += ROW;
    }
  }
  return { rows, height: top };
}

function FontRow({
  id,
  choice,
  sample,
  on,
  active,
  starred,
  top,
  onPick,
}: {
  id: string;
  choice: FontChoice;
  sample: string;
  on: boolean;
  active: boolean;
  starred: boolean;
  top: number;
  onPick: () => void;
}) {
  const t = useT();
  const name = choice.from === 'plain' ? t(choice.name) : choice.name;
  const words = sample || name;
  useEffect(() => {
    if (choice.from === 'device') return;
    const wait = setTimeout(
      () => void ensureFont(choice.face ?? choice.value, 400, words),
      REST_MS,
    );
    return () => clearTimeout(wait);
  }, [choice, words]);
  return (
    <div
      style={{ top, height: ROW }}
      className={cn(
        'group/font absolute inset-x-0 flex items-center rounded-lg pr-1',
        active ? 'bg-accent' : 'hover:bg-accent/60',
      )}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the search field has the keys (`aria-activedescendant`) */}
      <div
        id={id}
        role="option"
        aria-selected={on}
        tabIndex={-1}
        data-font={choice.value}
        onClick={onPick}
        className="flex min-w-0 flex-1 cursor-default items-center gap-2 py-1 pl-2"
      >
        <CheckIcon
          aria-hidden
          className={cn('size-3.5 shrink-0', !on && 'invisible')}
        />
        <span className="min-w-0 flex-1 overflow-hidden">
          <span
            aria-hidden="true"
            className="block h-6 overflow-hidden text-lg leading-6 whitespace-nowrap"
            style={{ fontFamily: faceOf(choice) }}
          >
            {words}
          </span>
          <span className="block h-4 overflow-hidden text-2xs leading-4 whitespace-nowrap text-muted-foreground">
            {name}
            {choice.also ? ` · ${choice.also}` : ''}
          </span>
        </span>
      </div>
      <IconButton
        label={starred ? t('Remove the star') : t('Star')}
        aria-pressed={starred}
        tabIndex={-1}
        onClick={() => starFont(choice.value, !starred)}
        icon={<StarIcon className={starred ? 'fill-current' : undefined} />}
        className={cn(
          'size-8 shrink-0 pointer-coarse:size-11',
          !starred &&
            'invisible group-hover/font:visible pointer-coarse:visible',
          active && 'visible',
        )}
      />
    </div>
  );
}

/** The list itself, there while it is open. */
function FontList({
  value,
  sample,
  mixes = false,
  onChange,
  onClose,
}: {
  value: string;
  sample: string;
  /** Mixed fonts too (`pickedMix`). */
  mixes?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const files = usePhotoStore(
    (s) => (s.activeId && s.photos[s.activeId]?.library?.fonts) || NO_FILES,
  );
  const kept = useKeptFonts();
  const named = useFontMixes((s) => s.mixes);
  const [google, setGoogle] = useState<readonly FontFamily[] | null>(null);
  const [installed, setInstalled] = useState<readonly InstalledFont[]>([]);
  // What was used and starred as it opened: the list doesn't move under the hand.
  const [recent] = useState(() => {
    readKeptFonts();
    readFontMixes();
    return useKeptFonts.getState().recent;
  });
  const [filter, setFilter] = useState<FontFilter>(() => ({
    query: '',
    from: 'all',
    kind: null,
    script: scriptOf(sample),
  }));
  useEffect(() => {
    let live = true;
    void googleFamilies().then((all) => live && setGoogle(all));
    void localFonts()
      ?.list()
      .then((all) => live && setInstalled(all));
    return () => {
      live = false;
    };
  }, []);
  const choices = useMemo(
    () =>
      fontChoices({
        google: google ?? [],
        installed,
        files,
        mixes: mixes ? [...named, ...START_MIXES] : [],
      }),
    [google, installed, files, mixes, named],
  );
  const starredThen = kept.starred;
  const { rows, height } = useMemo(
    () =>
      laidOut(fontSections(choices, filter, { recent, starred: starredThen })),
    [choices, filter, recent, starredThen],
  );
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(0);
  /** The row the keys are on, by section and font. */
  const [at, setAt] = useState<string | null>(null);
  const keyOf = (row: Row) =>
    'choice' in row ? `${row.section} ${row.choice.value}` : null;
  const having = rows.findIndex(
    (row) => 'choice' in row && isChoice(row.choice, value),
  );
  const found = at === null ? -1 : rows.findIndex((row) => keyOf(row) === at);
  const active = found >= 0 ? found : having;

  /** Scrolls by the least that shows a row. */
  const show = (index: number) => {
    const own = scroller.current;
    const row = rows[index];
    if (!own || !row) return;
    const top =
      rows[index - 1] && 'head' in rows[index - 1] ? row.top - HEAD : row.top;
    if (top < own.scrollTop) own.scrollTop = top;
    else if (row.top + ROW > own.scrollTop + own.clientHeight) {
      own.scrollTop = row.top + ROW - own.clientHeight;
    }
  };
  // The font the text has is in view as the list opens, and once Google's are there.
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || google === null) return;
    placed.current = true;
    if (having > 0) show(having);
  });

  const trying = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(trying.current), []);
  const pick = (choice: FontChoice) => {
    clearTimeout(trying.current);
    if (!isChoice(choice, value)) onChange(choice.value);
    noteFont(choice.value);
  };
  const change = (how: Partial<FontFilter>) => {
    setFilter((now) => ({ ...now, ...how }));
    setAt(null);
    if (scroller.current) scroller.current.scrollTop = 0;
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[
      event.key
    ];
    if (event.key === 'Enter') {
      event.preventDefault();
      const row =
        rows[found >= 0 ? found : rows.findIndex((r) => 'choice' in r)];
      if (row && 'choice' in row) pick(row.choice);
      onClose();
      return;
    }
    if (!by) return;
    event.preventDefault();
    const step = Math.sign(by);
    let to = active + by;
    if (active < 0) to = 0;
    to = Math.max(0, Math.min(rows.length - 1, to));
    if (rows[to] && 'head' in rows[to]) to += to === 0 || step > 0 ? 1 : -1;
    const row = rows[to];
    if (!row || !('choice' in row)) return;
    setAt(keyOf(row));
    show(to);
    // The photo follows the keys: what it is like is seen there.
    clearTimeout(trying.current);
    trying.current = setTimeout(() => {
      if (!isChoice(row.choice, value)) onChange(row.choice.value);
    }, TRY_MS);
  };

  const addFile = async (list: FileList | null) => {
    const file = list?.[0];
    const { activeId } = usePhotoStore.getState();
    if (!file || !activeId) return;
    try {
      const { font } = await openFont(file, file.name, activeId);
      onChange(font);
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate(
          'This file isn’t a font this app can draw. Try a TTF, OTF or WOFF file.',
        ),
      });
    }
  };
  const input = useRef<HTMLInputElement>(null);
  const first = Math.max(0, scrolled - PAST * ROW);
  const end = scrolled + TALL + PAST * ROW;
  const seen = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.top + ROW > first && row.top < end);
  const none = rows.length === 0;

  return (
    <div className="flex flex-col gap-2 p-2.5">
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          role="combobox"
          aria-label={t('Search fonts')}
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          placeholder={t('Search fonts')}
          value={filter.query}
          onChange={({ target }) => change({ query: target.value })}
          onKeyDown={onKeyDown}
          className="h-9 pl-9"
        />
      </div>
      <div className="flex gap-1" role="toolbar" aria-label={t('Fonts from')}>
        {FROM.map((each) => (
          <Button
            key={each.id}
            size="sm"
            variant={filter.from === each.id ? 'secondary' : 'ghost'}
            aria-pressed={filter.from === each.id}
            onClick={() => change({ from: each.id })}
            className="h-7 flex-1 px-1 text-xs whitespace-nowrap pointer-coarse:h-9"
          >
            {t(each.name)}
          </Button>
        ))}
      </div>
      {filter.from === 'files' ? null : (
        <div className="grid grid-cols-2 gap-1.5">
          <Select
            value={filter.kind ?? ANY}
            onValueChange={(next) =>
              change({ kind: next === ANY ? null : (next as FontKind) })
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={t('Kind of font')}
              className="w-full text-xs"
            >
              <SelectValue>
                {(now: string) =>
                  t(
                    KINDS.find((each) => each.value === now)?.name ??
                      'Any kind',
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('Any kind')}</SelectItem>
              {KINDS.map((each) => (
                <SelectItem key={each.value} value={each.value}>
                  {t(each.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={filter.script ?? ANY}
            onValueChange={(next) =>
              change({ script: next === ANY ? null : String(next) })
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={t('Letters it has')}
              className="w-full text-xs"
            >
              <SelectValue>
                {(now: string) =>
                  t(
                    SCRIPTS.find((each) => each.value === now)?.name ??
                      'Any letters',
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('Any letters')}</SelectItem>
              {SCRIPTS.map((each) => (
                <SelectItem key={each.value} value={each.value}>
                  {t(each.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div
        ref={scroller}
        id={`${id}-list`}
        role="listbox"
        aria-label={t('Fonts')}
        tabIndex={-1}
        data-font-list
        style={{ height: TALL }}
        onScroll={({ currentTarget }) => setScrolled(currentTarget.scrollTop)}
        className="relative -mx-1 overflow-y-auto overscroll-contain scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        {none ? (
          <p className="m-0 px-3 py-6 text-center text-sm text-muted-foreground">
            {filter.from === 'device' && !installed.length
              ? t('This app couldn’t read the fonts on this device.')
              : filter.from === 'files' && !filter.query
                ? t('Add a TTF, OTF or WOFF file to set text in it.')
                : filter.from === 'starred' && !filter.query
                  ? t('Fonts you star are here.')
                  : t('No font by that name.')}
          </p>
        ) : null}
        <div style={{ height }} className="relative">
          {seen.map(({ row, index }) =>
            'head' in row ? (
              <p
                key={row.head}
                role="presentation"
                style={{ top: row.top, height: HEAD }}
                className="absolute inset-x-0 m-0 flex items-end px-2 pb-1 text-2xs font-medium whitespace-nowrap text-muted-foreground"
              >
                {t(SECTION_NAMES[row.head])}
              </p>
            ) : (
              <FontRow
                key={keyOf(row)}
                id={`${id}-${index}`}
                choice={row.choice}
                sample={sample}
                on={isChoice(row.choice, value)}
                active={index === active}
                starred={kept.starred.some((each) =>
                  isChoice(row.choice, each),
                )}
                top={row.top}
                onPick={() => {
                  setAt(keyOf(row));
                  pick(row.choice);
                }}
              />
            ),
          )}
        </div>
      </div>
      {google?.length === 0 ? (
        <p className="m-0 px-1 text-xs text-muted-foreground">
          {t('The rest of Google’s fonts need a connection.')}
        </p>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        className="justify-start pointer-coarse:h-11"
        onClick={() => input.current?.click()}
      >
        <FilePlusIcon className="size-4" />
        {t('Add a font file…')}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        className="hidden"
        aria-label={t('Font file')}
        onChange={({ target }) => {
          void addFile(target.files);
          target.value = '';
        }}
      />
    </div>
  );
}

const NO_FILES: never[] = [];

/**
 * A text's font: its name in its own letters, and all there are behind it,
 * each shown with the person's own words (`sample`). Found by name, by what
 * they look like and by whose letters they have; the arrow keys put them on
 * the photo one after another. `mixed`: letters picked of several.
 */
export function FontPicker({
  id,
  label,
  value,
  sample: words = '',
  mixed = false,
  onChange,
  onOpenChange,
  mixes,
  className,
}: {
  id?: string;
  label: string;
  value: string;
  sample?: string;
  mixed?: boolean;
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
  /** Mixed fonts too: what is picked may name one (`pickedMix`). */
  mixes?: boolean;
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const files = usePhotoStore(
    (s) => (s.activeId && s.photos[s.activeId]?.library?.fonts) || NO_FILES,
  );
  const sample = Array.from(words.trim().split('\n')[0] ?? '')
    .slice(0, SHOWN)
    .join('');
  const own = useMemo(
    () => choiceOf(fontChoices({ google: [], installed: [], files }), value),
    [files, value],
  );
  // One on the device is named by its file alone: its family is asked for.
  const [family, setFamily] = useState<{ of: string; name: string }>();
  useEffect(() => {
    if (!value.startsWith(LOCAL_FONT)) return;
    let live = true;
    void localFonts()
      ?.list()
      .then((all) => {
        const found = all.find(({ name }) => `${LOCAL_FONT}${name}` === value);
        if (live && found) setFamily({ of: value, name: found.family });
      });
    return () => {
      live = false;
    };
  }, [value]);
  const known = own?.name ?? (family?.of === value ? family.name : null);
  const name = mixed ? t('Several') : t(known ?? fontName(value));
  useEffect(() => {
    if (!mixed) void ensureFont(value, 400, name);
  }, [mixed, value, name]);
  const put = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  return (
    <Popover open={open} onOpenChange={put}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            size="sm"
            aria-label={`${label}: ${name}`}
            data-font-button
            className={cn(
              'w-full min-w-0 justify-between bg-input/50 font-normal pointer-coarse:h-11',
              className,
            )}
          />
        }
      >
        <span
          className="min-w-0 [overflow-wrap:anywhere] text-left"
          style={mixed ? undefined : { fontFamily: fontFamilyOf(value) }}
        >
          {name}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t('Fonts')}
        data-font-picker
        className="w-80 gap-0 rounded-2xl p-0"
      >
        <FontList
          value={mixed ? '' : value}
          sample={sample}
          mixes={mixes}
          onChange={onChange}
          onClose={() => put(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
