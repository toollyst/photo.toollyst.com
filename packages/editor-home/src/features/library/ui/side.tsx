'use client';

import {
  type Collection,
  type CollectionRow,
  collectionItems,
  collectionRows,
  isSet,
  isSmart,
  type KeywordRow,
  keywordRows,
  moveCollection,
  peopleList,
} from '@photo/doc';
import {
  askPublished,
  behind,
  cn,
  useCollectionsStore,
  useIsPhone,
  useKeywordListStore,
  usePeopleStore,
  usePublishedStore,
  useT,
  useWatchedStore,
  useWatchStates,
  type Work,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { IconButton } from '@photo/ui-fields';
import {
  ChevronRightIcon,
  EllipsisIcon,
  FolderIcon,
  FolderInputIcon,
  FolderPlusIcon,
  FolderSyncIcon,
  ImagesIcon,
  LibraryIcon,
  type LucideIcon,
  MapIcon,
  MapPinIcon,
  PlusIcon,
  ScanFaceIcon,
  SparklesIcon,
  TagIcon,
  UserIcon,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { keptPlace } from '../../../shared/lib/kept-place';
import { narrowed } from '../../../shared/lib/narrow';
import { savePlace } from '../../../shared/model/map';
import { useRowDrop } from '../lib/use-row-drop';
import { askName, dropCollection, putInSet } from '../model/collections';
import {
  askKeyword,
  bringKeywords,
  changeKeyword,
  dropKeyword,
  saveKeywords,
} from '../model/keywords';
import {
  editSmart,
  goToPlace,
  type LibraryPlace,
  useLibrary,
} from '../model/library';
import { askToWatch, askWatched, canWatch } from '../model/watched';

/** How wide a name is, in Latin letters, before its middle goes. */
const NAME = 22;

type Row =
  | { kind: 'all'; count: number }
  | { kind: 'map' }
  | {
      kind: 'head';
      of: 'collections' | 'watched' | 'published' | 'people' | 'keywords';
    }
  | ({ kind: 'collection'; count: number } & CollectionRow)
  | { kind: 'published'; id: string; name: string; count: number }
  | { kind: 'watched'; id: string; name: string; count: number | '!' }
  | { kind: 'person'; name: string; count: number }
  | { kind: 'faces' }
  | { kind: 'keyword'; row: KeywordRow };

const placeOf = (row: Row): LibraryPlace | null => {
  switch (row.kind) {
    case 'all':
      return { kind: 'all' };
    case 'collection':
      return { kind: 'collection', id: row.collection.id };
    case 'person':
      return { kind: 'person', name: row.name };
    case 'keyword':
      return { kind: 'keyword', name: row.row.name };
    case 'faces':
    case 'map':
      return { kind: row.kind };
    default:
      return null;
  }
};

const keyOf = (row: Row) => {
  if (row.kind === 'head') return `head:${row.of}`;
  if (row.kind === 'collection') return `collection:${row.collection.id}`;
  if (row.kind === 'published' || row.kind === 'watched') {
    return `${row.kind}:${row.id}`;
  }
  if (row.kind === 'person') return `person:${row.name}`;
  if (row.kind === 'keyword') return `keyword:${row.row.name}`;
  return row.kind;
};

const isSame = (a: LibraryPlace, b: LibraryPlace | null) =>
  !!b &&
  a.kind === b.kind &&
  (a.kind === 'collection'
    ? a.id === (b as typeof a).id
    : !('name' in a) ||
      a.name.toLowerCase() === (b as typeof a).name.toLowerCase());

/** The menu behind a row's ⋯. */
function RowMenu({
  name,
  isShown = false,
  children,
}: {
  name: string;
  /** There always, where no row shows it. */
  isShown?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('What to do with {name}', { name })}
            className={cn(
              'absolute inset-y-0 right-0 grid w-7 place-items-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/row:opacity-100 group-focus-within/row:opacity-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:opacity-100 pointer-coarse:w-11 pointer-coarse:opacity-100',
              isShown && 'opacity-100',
            )}
          />
        }
      >
        <EllipsisIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CollectionMenu({ collection }: { collection: Collection }) {
  const t = useT();
  const near = keptPlace(collection);
  const all = useCollectionsStore((s) => s.collections) ?? [];
  const sets = all.filter(
    (each) =>
      isSet(each) &&
      each.id !== collection.in &&
      // Only those it can go in: not itself, nor one in it.
      moveCollection(all, collection.id, each.id),
  );
  return (
    <RowMenu name={collection.name}>
      <DropdownMenuItem onClick={() => askName({ rename: collection })}>
        {t('Rename…')}
      </DropdownMenuItem>
      {near ? (
        <DropdownMenuItem
          onClick={() => {
            const { id, name } = collection;
            goToPlace({ kind: 'map' });
            savePlace({ id, name, km: near.km }, near);
          }}
        >
          {t('Change it on the map')}
        </DropdownMenuItem>
      ) : isSmart(collection) ? (
        <DropdownMenuItem
          onClick={() => editSmart(collection.id, collection.smart)}
        >
          {t('Change its filter')}
        </DropdownMenuItem>
      ) : null}
      {isSet(collection) ? (
        <>
          <DropdownMenuItem
            onClick={() =>
              askName({
                make: { works: [...useLibrary.getState().picked] },
                into: collection.id,
              })
            }
          >
            {t('New collection in it…')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => askName({ make: 'set', into: collection.id })}
          >
            {t('New set in it…')}
          </DropdownMenuItem>
        </>
      ) : null}
      {sets.length || collection.in ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('Put in a set')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-w-72">
            {collection.in ? (
              <DropdownMenuItem
                onClick={() => void putInSet(collection.id, null)}
              >
                {t('In none')}
              </DropdownMenuItem>
            ) : null}
            {sets.map(({ id, name }) => (
              <DropdownMenuItem
                key={id}
                onClick={() => void putInSet(collection.id, id)}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => dropCollection(collection)}>
        {isSet(collection) ? t('Delete the set') : t('Delete the collection')}
      </DropdownMenuItem>
    </RowMenu>
  );
}

function KeywordMenu({ row }: { row: KeywordRow }) {
  const t = useT();
  const { name, loose } = row;
  return (
    <RowMenu name={name}>
      <DropdownMenuItem onClick={() => askKeyword({ name })}>
        {t('Change…')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => askKeyword({ name: null, parent: name })}
      >
        {t('New keyword under it…')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {loose ? (
        <DropdownMenuItem onClick={() => void changeKeyword(name, {})}>
          {t('Keep in the list')}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem onClick={() => dropKeyword(name)}>
          {t('Take out of the list')}
        </DropdownMenuItem>
      )}
    </RowMenu>
  );
}

const ICONS: Partial<Record<Row['kind'], LucideIcon>> = {
  all: ImagesIcon,
  map: MapIcon,
  watched: FolderInputIcon,
  published: FolderSyncIcon,
  person: UserIcon,
  faces: ScanFaceIcon,
};

/**
 * What Home's photos are in: all of them, the collections, the people and
 * the keywords, each with how many. A press shows those photos alone.
 */
export function LibrarySide({
  works,
  onGo,
}: {
  works: readonly Work[];
  /** A sheet closes once one is gone to. */
  onGo?: () => void;
}) {
  const t = useT();
  const isPhone = useIsPhone();
  const collections = useCollectionsStore((s) => s.collections);
  const list = useKeywordListStore((s) => s.list);
  const people = usePeopleStore((s) => s.people);
  const published = usePublishedStore((s) => s.published);
  const watched = useWatchedStore((s) => s.watched);
  const watches = useWatchStates((s) => s.states);
  const place = useLibrary((s) => s.place);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());

  const counted = useMemo(
    () =>
      collectionRows(collections ?? [], shut).map((row) => ({
        kind: 'collection' as const,
        ...row,
        count: collectionItems(
          row.collection,
          works,
          Date.now(),
          collections ?? [],
        ).length,
      })),
    [collections, works, shut],
  );
  const named = useMemo(() => {
    if (!people) return [];
    const here = new Set(works.map(({ id }) => id));
    return peopleList(people).map(({ person, works: theirs }) => ({
      kind: 'person' as const,
      name: person.name,
      count: theirs.filter((id) => here.has(id)).length,
    }));
  }, [people, works]);
  const keywords = useMemo(
    () => keywordRows(list ?? [], works, open),
    [list, works, open],
  );
  // Each says how many of its photos were edited since.
  const folders = useMemo(
    (): Row[] =>
      published?.length && works.length
        ? [
            { kind: 'head', of: 'published' },
            ...published.map((each) => ({
              kind: 'published' as const,
              id: each.id,
              name: each.folder.name,
              count: behind(each, works),
            })),
          ]
        : [],
    [published, works],
  );
  // Each says how many are coming in, or that it can't be looked in.
  const inboxes: Row[] = canWatch()
    ? [
        { kind: 'head', of: 'watched' },
        ...(watched ?? []).map(({ id, folder }) => {
          const is = watches[id];
          return {
            kind: 'watched' as const,
            id,
            name: folder.name,
            count: is && is.state !== 'here' ? ('!' as const) : is?.coming || 0,
          };
        }),
      ]
    : [];
  const rows: Row[] = [
    { kind: 'all', count: works.length },
    { kind: 'map' },
    { kind: 'head', of: 'collections' },
    ...counted,
    ...inboxes,
    ...folders,
    { kind: 'head', of: 'people' },
    ...named,
    { kind: 'faces' },
    { kind: 'head', of: 'keywords' },
    ...keywords.map((row) => ({ kind: 'keyword' as const, row })),
  ];

  // Thousands of keywords: only the rows on the screen are drawn.
  const scroller = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState({ top: 0, height: 0 });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const look = () =>
      setSeen({ top: element.scrollTop, height: element.clientHeight });
    look();
    element.addEventListener('scroll', look, { passive: true });
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', look);
      observer.disconnect();
    };
  }, []);
  const coarse =
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: coarse)').matches;
  const pitch = isPhone || coarse ? 44 : 30;
  const first = Math.max(0, Math.floor(seen.top / pitch) - 6);
  const last = Math.min(
    rows.length,
    Math.ceil((seen.top + seen.height) / pitch) + 6,
  );
  const at = rows.findIndex((row) => isSame(place, placeOf(row)));

  // Up and down go along the rows, wherever they are.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const way =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!way || !(event.target instanceof HTMLElement)) return;
    const from = Number(
      event.target.closest('[data-index]')?.getAttribute('data-index'),
    );
    let to = from + way;
    while (rows[to]?.kind === 'head') to += way;
    if (!rows[to] || !scroller.current) return;
    event.preventDefault();
    const top = to * pitch;
    const { scrollTop, clientHeight } = scroller.current;
    if (top < scrollTop) scroller.current.scrollTop = top;
    else if (top + pitch > scrollTop + clientHeight) {
      scroller.current.scrollTop = top + pitch - clientHeight;
    }
    requestAnimationFrame(() =>
      scroller.current
        ?.querySelector<HTMLElement>(`[data-index="${to}"] [data-go]`)
        ?.focus({ preventScroll: true }),
    );
  };

  const heads = {
    collections: t('Collections'),
    watched: t('Watched folders'),
    published: t('Exported folders'),
    people: t('People'),
    keywords: t('Keywords'),
  };
  const rowDrop = useRowDrop();
  const hasSets = (collections ?? []).some(isSet);
  const draw = (row: Row) => {
    if (row.kind === 'head') {
      return (
        <>
          <h3 className="m-0 flex-1 px-2 text-2xs font-medium tracking-wide text-faint">
            {heads[row.of]}
          </h3>
          {row.of === 'collections' ? (
            <>
              <IconButton
                label={t('New set of collections')}
                icon={<FolderPlusIcon />}
                size="icon-xs"
                onClick={() => askName({ make: 'set' })}
                className="pointer-coarse:size-11"
              />
              <IconButton
                label={t('New collection')}
                icon={<PlusIcon />}
                size="icon-xs"
                onClick={() =>
                  askName({
                    make: { works: [...useLibrary.getState().picked] },
                  })
                }
                className="pointer-coarse:size-11"
              />
            </>
          ) : row.of === 'watched' ? (
            <IconButton
              label={t('Watch a folder…')}
              icon={<PlusIcon />}
              size="icon-xs"
              onClick={() => void askToWatch()}
              className="pointer-coarse:size-11"
            />
          ) : row.of === 'keywords' ? (
            <>
              <IconButton
                label={t('New keyword')}
                icon={<PlusIcon />}
                size="icon-xs"
                onClick={() => askKeyword({ name: null })}
                className="pointer-coarse:size-11"
              />
              <span className="relative size-7 shrink-0 pointer-coarse:size-11">
                <RowMenu name={t('Keywords')} isShown>
                  <DropdownMenuItem onClick={() => void bringKeywords()}>
                    {t('Bring in a keyword file…')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void saveKeywords()}>
                    {t('Save the list as a file…')}
                  </DropdownMenuItem>
                </RowMenu>
              </span>
            </>
          ) : null}
        </>
      );
    }
    const here = placeOf(row);
    const isHere = isSame(place, here);
    const name =
      row.kind === 'all'
        ? t('All photos')
        : row.kind === 'map'
          ? t('Map', undefined, 'world')
          : row.kind === 'faces'
            ? t('Name the faces')
            : row.kind === 'collection'
              ? row.collection.name
              : row.kind === 'person' ||
                  row.kind === 'published' ||
                  row.kind === 'watched'
                ? row.name
                : row.row.name;
    const depth =
      row.kind === 'keyword'
        ? Math.min(row.row.depth, 6)
        : row.kind === 'collection'
          ? Math.min(row.depth, 6)
          : 0;
    const isSetRow = row.kind === 'collection' && isSet(row.collection);
    const Icon =
      row.kind === 'collection'
        ? keptPlace(row.collection)
          ? MapPinIcon
          : isSetRow
            ? LibraryIcon
            : isSmart(row.collection)
              ? SparklesIcon
              : FolderIcon
        : (ICONS[row.kind] ?? TagIcon);
    const count =
      row.kind === 'faces' ||
      row.kind === 'map' ||
      ((row.kind === 'published' || row.kind === 'watched') && !row.count)
        ? null
        : row.kind === 'keyword'
          ? row.row.count
          : row.count;
    return (
      <>
        {row.kind === 'keyword' ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={
              row.row.open
                ? t('Close {name}', { name })
                : t('Open {name}', { name })
            }
            aria-expanded={row.row.open}
            onClick={() => {
              const key = name.toLowerCase();
              const next = new Set(open);
              if (!next.delete(key)) next.add(key);
              setOpen(next);
            }}
            className={cn(
              'grid h-full w-5 shrink-0 place-items-center text-faint outline-none hover:text-foreground pointer-coarse:w-8',
              !row.row.parent && 'invisible',
            )}
            style={{ marginLeft: depth * 12 }}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn('size-3.5', row.row.open && 'rotate-90')}
            />
          </button>
        ) : null}
        {isSetRow || (row.kind === 'collection' && hasSets) ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={
              row.open
                ? t('Close {name}', { name })
                : t('Open {name}', { name })
            }
            aria-expanded={row.open}
            onClick={() => {
              const next = new Set(shut);
              if (!next.delete(row.collection.id)) next.add(row.collection.id);
              setShut(next);
            }}
            className={cn(
              'grid h-full w-5 shrink-0 place-items-center text-faint outline-none hover:text-foreground pointer-coarse:w-8',
              !isSetRow && 'invisible',
            )}
            style={{ marginLeft: depth * 12 }}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn('size-3.5', row.open && 'rotate-90')}
            />
          </button>
        ) : null}
        <button
          type="button"
          data-go
          {...(row.kind === 'collection' ? rowDrop.of(row.collection) : {})}
          tabIndex={isHere || (at < 0 && row.kind === 'all') ? 0 : -1}
          aria-current={isHere || undefined}
          title={name}
          onClick={() => {
            if (here) goToPlace(here);
            else if (row.kind === 'published') askPublished(row.id);
            else if (row.kind === 'watched') askWatched(row.id);
            onGo?.();
          }}
          className={cn(
            'flex h-full min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-(length:--text-ui) outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
            (row.kind === 'keyword' ||
              (row.kind === 'collection' && hasSets)) &&
              'pl-1',
            row.kind === 'collection' &&
              rowDrop.over === row.collection.id &&
              'ring-2 ring-brand ring-inset',
            isHere && 'bg-accent text-accent-foreground',
            // The menu's own place, whether there is one or not: the numbers line up.
            'pr-8 pointer-coarse:pr-12',
          )}
        >
          {row.kind === 'keyword' ? null : (
            <Icon aria-hidden className="size-3.5 shrink-0 text-faint" />
          )}
          <span className="min-w-0 flex-1 whitespace-nowrap">
            {narrowed(name, NAME - depth * 2)}
          </span>
          <span className="text-2xs text-faint tabular-nums">{count}</span>
        </button>
        {row.kind === 'collection' ? (
          <CollectionMenu collection={row.collection} />
        ) : row.kind === 'keyword' ? (
          <KeywordMenu row={row.row} />
        ) : null}
      </>
    );
  };

  return (
    <nav
      ref={scroller}
      aria-label={t('What the photos are in')}
      onKeyDown={onKeyDown}
      className="h-full scrollbar-thin overflow-y-auto overflow-x-hidden scrollbar-thumb-border scrollbar-track-transparent"
    >
      <ul
        className="relative m-0 list-none p-0"
        style={{ height: rows.length * pitch }}
      >
        {rows.slice(first, last).map((row, i) => (
          <li
            key={keyOf(row)}
            data-index={first + i}
            aria-setsize={rows.length}
            aria-posinset={first + i + 1}
            className="group/row absolute inset-x-0 flex items-center"
            style={{ top: (first + i) * pitch, height: pitch }}
          >
            {draw(row)}
          </li>
        ))}
      </ul>
    </nav>
  );
}
