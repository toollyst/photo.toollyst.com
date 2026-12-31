'use client';

import { cn, msg, useIsPhone, usePhotoStore, useT } from '@photo/editor';
import { ensureFont } from '@photo/engine';
import { Input } from '@photo/ui/components/input';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';
import { SearchIcon } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  ADD_ITEMS,
  ADD_TABS,
  type AddItem,
  addItem,
  canDevelop,
  findItems,
  itemById,
  moveIn,
  recentIds,
  type TilePictures,
  useDeveloping,
} from '../../../features/add-items';
import { useBeginner } from '../../../shared/model/stage/beginner';
import { useKeyboardRoom } from '../lib/use-keyboard-room';
import { Tile } from './tile';

const RECENT = 'recent';

/** The sheet's own rows over the tiles on a phone, their gaps and its edges. */
const PHONE_ROWS = 240;
/** A row of tiles and the room around it: what shows at the least. */
const ONE_ROW = 100;

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

/** Words still being put together (Korean, Japanese …): the keys are theirs. */
const composing = (event: KeyboardEvent) =>
  event.isComposing || event.keyCode === 229;

/** Closes the sheet if it is still the one open over this photo. */
const closeSheet = (photoId: string) => {
  const view = useBeginner.getState();
  if (view.sheet === 'add' && usePhotoStore.getState().activeId === photoId) {
    view.setSheet(null);
  }
};

/**
 * What the Add sheet holds: a search over everything, the tabs (what was
 * used last first), and the tiles, which alone scroll. The same height
 * whatever shows, so nothing moves.
 */
export function AddPanel({
  photoId,
  pictures,
  inputRef,
}: {
  photoId: string;
  pictures: TilePictures;
  inputRef: Ref<HTMLInputElement>;
}) {
  const t = useT();
  const phone = useIsPhone();
  const keyboard = useKeyboardRoom();
  const listId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const tiles = useRef<HTMLDivElement>(null);
  const tabRow = useRef<HTMLDivElement>(null);
  // As it was when the sheet opened: using one moves nothing under a hand.
  const [recent] = useState(() =>
    recentIds().flatMap((id) => itemById(id) ?? []),
  );
  const [tab, setTab] = useState(recent.length ? RECENT : ADD_TABS[0].id);
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const [said, setSaid] = useState('');

  const alone = usePhotoStore((s) => !s.order.some((id) => id !== photoId));
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const developing = useDeveloping((s) => s.ids.includes(photoId));

  const tabs = [
    ...(recent.length
      ? [{ id: RECENT, name: msg('Recent'), items: recent }]
      : []),
    ...ADD_TABS,
  ];
  const finding = typed.trim() !== '';
  const items = finding
    ? findItems(ADD_ITEMS, typed, t)
    : (tabs.find((each) => each.id === tab)?.items ?? []);

  // The texts' fonts load when the sheet opens, so each tile shows its face.
  useEffect(() => {
    for (const { font } of ADD_ITEMS) {
      if (font) void ensureFont(font.font, font.weight, font.text);
    }
  }, []);

  // The picked result, and the picked tab, stay in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is typed changes the results
  useLayoutEffect(() => {
    const list = tiles.current;
    if (!list) return;
    if (!active) list.scrollTop = 0;
    else {
      list
        .querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, typed, tab]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the tab picked is the row's
  useEffect(() => {
    tabRow.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);

  const reasonOf = (item: AddItem): string | null => {
    if (item.needs === 'photo' && alone) return t('Open another photo first');
    if (item.needs === 'raw' && !(photo && canDevelop(photo))) {
      return t('Open a RAW photo first');
    }
    return null;
  };

  const use = (item: AddItem) => {
    const reason = reasonOf(item);
    if (reason) {
      setSaid(reason);
      return;
    }
    if (item.needs === 'raw') {
      // Developing takes a while: the sheet stays, and says so if it fails.
      void addItem(photoId, item).then((added) => {
        if (added) closeSheet(photoId);
      });
      return;
    }
    closeSheet(photoId);
    void addItem(photoId, item);
  };

  const type = (next: string) => {
    setTyped(next);
    setActive(0);
    setSaid('');
  };

  const onSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (composing(event.nativeEvent) || !finding) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[active];
      if (item) use(item);
      return;
    }
    const held =
      event.shiftKey || event.altKey || event.metaKey || event.ctrlKey;
    if (held || !ARROWS.includes(event.key) || !items.length) return;
    event.preventDefault();
    const grid = tiles.current?.querySelector('[role="listbox"]');
    const columns = grid
      ? getComputedStyle(grid).gridTemplateColumns.split(' ').length
      : 1;
    setActive(moveIn(event.key, active, items.length, columns));
    setSaid('');
  };

  /**
   * Escape: the letters being put together, then what is typed, then the
   * sheet. Heard on the panel itself, before the sheet hears it on the page.
   */
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !(composing(event) || typed)) return;
    event.stopPropagation();
    if (composing(event)) return;
    event.preventDefault();
    type('');
  });
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const listen = (event: KeyboardEvent) => onEscape(event);
    element.addEventListener('keydown', listen);
    return () => element.removeEventListener('keydown', listen);
  }, []);
  useEffect(() => () => pictures.hide(), [pictures]);

  // Text and shapes three across on a phone, as short as they are; the
  // rest two, room for the longest name and for why one is off.
  const small = !finding && (tab === 'text' || tab === 'shapes');
  const grid = cn(
    'grid gap-2',
    small
      ? 'grid-cols-[repeat(auto-fill,minmax(128px,1fr))] max-sm:grid-cols-3'
      : 'grid-cols-[repeat(auto-fill,minmax(140px,1fr))] max-sm:grid-cols-2',
  );
  const optionId = (index: number) => `${listId}-${index}`;
  const list = items.map((item, index) => (
    <Tile
      key={item.id}
      item={item}
      pictures={pictures}
      reason={reasonOf(item)}
      busy={item.needs === 'raw' && developing}
      option={
        finding
          ? { id: optionId(index), selected: index === active }
          : undefined
      }
      onAdd={() => use(item)}
      onDropped={() => closeSheet(photoId)}
    />
  ));

  return (
    <div
      ref={panel}
      // On a phone the sheet around it scrolls: room for the search's ring.
      className="flex min-h-0 flex-col gap-3 max-sm:pt-1"
      style={
        // Over the keyboard, which covers the bottom of the sheet.
        phone && keyboard ? { paddingBottom: keyboard.covered } : undefined
      }
    >
      <div className="relative shrink-0">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t('Search what to add')}
          aria-autocomplete="list"
          aria-expanded={finding}
          aria-controls={finding ? listId : undefined}
          aria-activedescendant={
            finding && items.length ? optionId(active) : undefined
          }
          placeholder={t('Search')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          value={typed}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onSearchKey}
          className="pl-9 max-sm:h-11 pointer-coarse:h-11"
        />
      </div>
      <Tabs
        value={finding ? null : tab}
        onValueChange={(next) => {
          type('');
          setTab(String(next));
        }}
        className="min-h-0 flex-col gap-3"
      >
        <div
          ref={tabRow}
          className="-mx-1 shrink-0 overflow-x-auto px-1 scrollbar-none"
        >
          <TabsList className="max-sm:h-11! max-sm:p-0 pointer-coarse:h-11! pointer-coarse:p-0">
            {tabs.map((each) => (
              <TabsTrigger
                key={each.id}
                value={each.id}
                className="max-sm:h-11 pointer-coarse:h-11"
              >
                {t(each.name)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div
          ref={tiles}
          data-tiles
          className="-my-1 -mr-4 -ml-1 h-[348px] min-h-0 shrink overflow-y-auto overscroll-contain py-1 pr-[5px] pl-1 [scrollbar-gutter:stable] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:-mx-1 max-sm:h-[calc(50svh+8px)] max-sm:px-1 max-sm:scrollbar-none"
          style={
            phone && keyboard
              ? { height: Math.max(ONE_ROW, keyboard.left - PHONE_ROWS) }
              : undefined
          }
        >
          {finding ? (
            items.length ? (
              <div
                id={listId}
                role="listbox"
                aria-label={t('What to add')}
                className={grid}
              >
                {list}
              </div>
            ) : (
              <p
                role="status"
                className="m-0 py-8 text-center text-sm text-muted-foreground"
              >
                {t('Nothing by that name.')}
              </p>
            )
          ) : (
            <TabsContent key={tab} value={tab} className={grid}>
              {list}
            </TabsContent>
          )}
        </div>
      </Tabs>
      {phone ? null : (
        <p className="m-0 shrink-0 text-center text-xs text-muted-foreground">
          {items.some((item) => item.draggable)
            ? t('Click to add · drag onto the photo')
            : t('Click to add')}
        </p>
      )}
      {/* Why the tile picked by the keys can't be added, said aloud. */}
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
