'use client';

import { LIBRARY_SORTS, type LibraryFacets, startsDown } from '@photo/doc';
import {
  askExport,
  askPaste,
  cn,
  PhoneSheet,
  useCollectionsStore,
  useIsPhone,
  useKeyLabels,
  useStacksStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { ButtonGroup } from '@photo/ui/components/button-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton, inputClass, ValueSlider } from '@photo/ui-fields';
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ClipboardPasteIcon,
  DownloadIcon,
  EllipsisIcon,
  FlagIcon,
  FlagOffIcon,
  GripVerticalIcon,
  InfoIcon,
  ListFilterIcon,
  PaintbrushIcon,
  PanelLeftIcon,
  ScanSearchIcon,
  SearchIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { narrowed } from '../../../shared/lib/narrow';
import { SORT_WORDS, STAR_WORDS } from '../../../shared/lib/words';
import {
  LIBRARY_KEYS,
  markPhotos,
  RATING_KEYS,
} from '../../../shared/model/marks';
import {
  asShown,
  lookCloser,
  openPicked,
  removeHere,
  showing,
} from '../model/actions';
import { keepSmart, useHandCollection } from '../model/collections';
import {
  filterLibrary,
  HEIGHTS,
  pickNone,
  rulesOn,
  showAll,
  showSide,
  sizeLibrary,
  sortByOwn,
  sortLibrary,
  useLibrary,
} from '../model/library';
import { showPainter, usePainter } from '../model/painter';
import { FilterPanel } from './filter-panel';
import { PainterBar } from './painter-bar';
import { PhotoMenuItems } from './photo-menu';

const TOUCH = 'pointer-coarse:size-11';

/** The words photos are found by. */
function Search() {
  const t = useT();
  const text = useLibrary((s) => s.filter.text ?? '');
  return (
    <div className="relative">
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint"
      />
      <input
        type="search"
        aria-label={t('Find photos')}
        placeholder={t('Find photos')}
        value={text}
        onChange={(event) =>
          filterLibrary({ text: event.target.value || undefined })
        }
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          if (text) filterLibrary({ text: undefined });
          else event.currentTarget.blur();
        }}
        className={cn(
          inputClass,
          'h-8 pl-8 font-studio text-(length:--text-ui) pointer-coarse:h-11',
        )}
      />
    </div>
  );
}

/** What the photos are filtered by: beside the button, a sheet on a phone. */
function Filter({ facets }: { facets: LibraryFacets }) {
  const t = useT();
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const count = useLibrary((s) =>
    rulesOn(isPhone ? s.filter : { ...s.filter, text: undefined }),
  );
  const button = (
    <Button
      variant={count ? 'secondary' : 'ghost'}
      size="sm"
      onClick={isPhone ? () => setOpen(true) : undefined}
      aria-label={count ? t('Filter: {count} on', { count }) : t('Filter')}
      className="gap-1.5 text-(length:--text-ui) pointer-coarse:h-11 pointer-coarse:min-w-11 max-sm:px-2.5"
    >
      <ListFilterIcon aria-hidden />
      <span className="max-sm:hidden">{t('Filter')}</span>
      {/* It keeps its place, on or not. */}
      <span
        aria-hidden
        className={cn(
          'min-w-[1ch] text-2xs text-brand tabular-nums',
          !count && 'invisible max-sm:hidden',
        )}
      >
        {count}
      </span>
    </Button>
  );
  if (isPhone) {
    return (
      <>
        {button}
        <PhoneSheet title={t('Filter')} open={open} onOpenChange={setOpen}>
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-6">
            <Search />
            <FilterPanel facets={facets} />
          </div>
        </PhoneSheet>
      </>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={button} />
      <PopoverContent
        align="end"
        aria-label={t('Filter')}
        className="max-h-(--available-height) w-72 scrollbar-thin overflow-y-auto scrollbar-thumb-border scrollbar-track-transparent"
      >
        <FilterPanel facets={facets} />
      </PopoverContent>
    </Popover>
  );
}

/** What the photos go by, and which way: what is so already turns round. */
function Sort() {
  const t = useT();
  const { by, down } = useLibrary((s) => s.order);
  const hand = useHandCollection();
  const isOwn = useLibrary((s) => s.isOwn) && !!hand;
  const Way = isOwn ? GripVerticalIcon : down ? ArrowDownIcon : ArrowUpIcon;
  const own = t('Own order');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('Order: {by}', {
              by: isOwn ? own : t(SORT_WORDS[by]),
            })}
            className="gap-1.5 text-(length:--text-ui) pointer-coarse:h-11 pointer-coarse:min-w-11 max-sm:px-2.5"
          />
        }
      >
        <ArrowUpDownIcon aria-hidden className="sm:hidden" />
        {/* As wide as the longest, whichever it is. */}
        <span className="grid text-left max-sm:hidden">
          <span
            aria-hidden={!isOwn}
            className={cn('col-start-1 row-start-1', !isOwn && 'invisible')}
          >
            {own}
          </span>
          {LIBRARY_SORTS.map((each) => (
            <span
              key={each}
              aria-hidden={isOwn || each !== by}
              className={cn(
                'col-start-1 row-start-1',
                (isOwn || each !== by) && 'invisible',
              )}
            >
              {t(SORT_WORDS[each])}
            </span>
          ))}
        </span>
        <Way aria-hidden className="size-3.5 max-sm:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {hand ? (
          <DropdownMenuItem
            aria-current={isOwn || undefined}
            onClick={sortByOwn}
            className={cn(isOwn && 'bg-accent text-accent-foreground')}
          >
            <span className="flex-1 whitespace-nowrap">{own}</span>
            <GripVerticalIcon
              aria-hidden
              className={cn('size-3.5', !isOwn && 'text-faint')}
            />
          </DropdownMenuItem>
        ) : null}
        {LIBRARY_SORTS.map((each) => {
          const isOn = !isOwn && each === by;
          const Turns = (isOn ? down : startsDown(each))
            ? ArrowDownIcon
            : ArrowUpIcon;
          return (
            <DropdownMenuItem
              key={each}
              aria-current={isOn || undefined}
              // Pressed again it turns round, and is there to see it.
              closeOnClick={!isOn}
              onClick={() => sortLibrary(each)}
              className={cn(isOn && 'bg-accent text-accent-foreground')}
            >
              <span className="flex-1 whitespace-nowrap">
                {t(SORT_WORDS[each])}
              </span>
              <Turns
                aria-hidden
                className={cn('size-3.5', !isOn && 'text-faint')}
              />
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const STEPS = 100;
const RATIO = HEIGHTS.most / HEIGHTS.least;

/** How large the photos are: each step a part larger than the one before. */
function Size({ height }: { height: number }) {
  const t = useT();
  return (
    // As wide as this, whatever room there is.
    <div className="w-24 shrink-0 px-1 max-md:hidden">
      <ValueSlider
        aria-label={t('Photo size')}
        min={0}
        max={STEPS}
        value={[
          Math.round(
            (Math.log(height / HEIGHTS.least) / Math.log(RATIO)) * STEPS,
          ),
        ]}
        onValueChange={(value) =>
          sizeLibrary(
            HEIGHTS.least * RATIO ** (Number([value].flat()[0]) / STEPS),
          )
        }
      />
    </div>
  );
}

/** Shows one of what is beside the photos, or puts it away. */
function SideButton({
  side,
  className,
}: {
  side: 'list' | 'info';
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const isOn = useLibrary((s) => s.sides[side]);
  const { label, icon } =
    side === 'list'
      ? { label: t('Collections and keywords'), icon: <PanelLeftIcon /> }
      : { label: t('Information'), icon: <InfoIcon /> };
  return (
    <IconButton
      label={label}
      shortcut={keyOf(LIBRARY_KEYS[side].id)}
      icon={icon}
      aria-pressed={isOn}
      onClick={() => showSide(side, !isOn)}
      className={cn(isOn && 'bg-accent text-foreground', TOUCH, className)}
    />
  );
}

/** What the photos on Home are, as a heading says it: all of them, or one thing's. */
export function usePlaceName(): string {
  const t = useT();
  const place = useLibrary((s) => s.place);
  const collections = useCollectionsStore((s) => s.collections);
  switch (place.kind) {
    case 'all':
      return t('Recent');
    case 'faces':
      return t('People');
    case 'map':
      return t('Map', undefined, 'world');
    case 'collection':
      return collections?.find(({ id }) => id === place.id)?.name ?? '';
    default:
      return place.name;
  }
}

/** What can be done to the photos picked, in the bar's place. */
function PickedBar({ ids }: { ids: readonly string[] }) {
  const t = useT();
  // It has the count, the menu, what is said of them, and Open.
  const isPhone = useIsPhone();
  const keyOf = useKeyLabels();
  const stacks = useStacksStore((s) => s.stacks) ?? [];
  const here = useHandCollection();
  const picked = new Set(ids);
  const photos = showing.list.filter((photo) => picked.has(photo.id));
  /** What all of them have; none when they differ. */
  const rating = photos.every(
    (photo) => photo.info.rating === photos[0].info.rating,
  )
    ? (photos[0]?.info.rating ?? 0)
    : 0;
  return (
    <>
      {isPhone ? null : <SideButton side="list" />}
      <IconButton
        label={t('Deselect')}
        shortcut={keyOf(LIBRARY_KEYS.none.id)}
        icon={<XIcon />}
        onClick={pickNone}
        className={TOUCH}
      />
      <span className="min-w-0 text-(length:--text-ui) whitespace-nowrap tabular-nums">
        {ids.length === 1
          ? t('1 selected')
          : t('{count} selected', { count: ids.length })}
      </span>
      <span className="flex-1" />
      {/* biome-ignore lint/a11y/useSemanticElements: buttons beside each other, not a form's */}
      <div
        role="group"
        aria-label={t('Stars')}
        className="flex max-md:hidden pointer-coarse:max-lg:hidden"
      >
        {[1, 2, 3, 4, 5].map((each) => (
          <IconButton
            key={each}
            label={t(STAR_WORDS[each])}
            shortcut={keyOf(RATING_KEYS[each].id)}
            size="icon-sm"
            icon={
              <StarIcon
                className={cn(each <= rating && 'fill-current text-foreground')}
              />
            }
            // The one they have already takes the stars off.
            onClick={() =>
              void markPhotos(ids, { rating: each === rating ? 0 : each })
            }
            className={cn('w-7', TOUCH)}
          />
        ))}
      </div>
      <ButtonGroup className="max-md:hidden">
        <IconButton
          label={t('Pick')}
          shortcut={keyOf(LIBRARY_KEYS.pick.id)}
          icon={<FlagIcon />}
          onClick={() => void markPhotos(ids, { flag: 'pick' })}
          className={TOUCH}
        />
        <IconButton
          label={t('Reject')}
          shortcut={keyOf(LIBRARY_KEYS.reject.id)}
          icon={<FlagOffIcon />}
          onClick={() => void markPhotos(ids, { flag: 'reject' })}
          className={TOUCH}
        />
      </ButtonGroup>
      <IconButton
        label={t('Paste edits…')}
        shortcut={keyOf(LIBRARY_KEYS.paste.id)}
        icon={<ClipboardPasteIcon />}
        onClick={() => askPaste(ids)}
        // Where there is less room, in the menu.
        className={cn('max-lg:hidden', TOUCH)}
      />
      <IconButton
        label={t('Export…')}
        shortcut={keyOf(LIBRARY_KEYS.export.id)}
        icon={<DownloadIcon />}
        onClick={() => askExport(ids)}
        className={cn('max-lg:hidden', TOUCH)}
      />
      <IconButton
        label={t('Look closer')}
        shortcut={keyOf(LIBRARY_KEYS.look.id)}
        icon={<ScanSearchIcon />}
        onClick={() => lookCloser()}
        // A phone has it in the menu, for want of room.
        className={cn('max-sm:hidden', TOUCH)}
      />
      <IconButton
        label={here ? t('Take out of the collection') : t('Remove from Recent')}
        shortcut={keyOf(LIBRARY_KEYS.remove.id)}
        icon={<Trash2Icon />}
        onClick={() => removeHere(ids, stacks)}
        className={cn('max-sm:hidden', TOUCH)}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('More')}
              className={cn('text-muted-foreground', TOUCH)}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-max">
          <PhotoMenuItems ids={ids} kind="dropdown" />
        </DropdownMenuContent>
      </DropdownMenu>
      <SideButton side="info" />
      <Button
        size="sm"
        onClick={() => void openPicked(ids)}
        className="pointer-coarse:h-11"
      >
        {t('Open')}
      </Button>
    </>
  );
}

/**
 * The bar over Home's photos, which stays as they scroll: how many there
 * are, how to find, order and size them; and while some are picked, what to
 * do with those.
 */
export function LibraryBar({
  total,
  found,
  facets,
  height,
  children,
}: {
  /** How many there are where the person is. */
  total: number;
  found: number;
  facets: LibraryFacets;
  height: number;
  /** What brings photos in. */
  children?: ReactNode;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const isPhone = useIsPhone();
  const picked = useLibrary((s) => s.picked);
  const filtered = useLibrary((s) => rulesOn(s.filter) > 0);
  const isAll = useLibrary((s) => s.place.kind === 'all');
  const isFaces = useLibrary((s) => s.place.kind === 'faces');
  const isMap = useLibrary((s) => s.place.kind === 'map');
  const edits = useLibrary((s) => s.edits);
  const hasInfo = useLibrary((s) => s.sides.info);
  const name = usePlaceName();
  const isPainting = usePainter((s) => s.on);
  if (isPainting) return <PainterBar />;
  if (picked.size) return <PickedBar ids={asShown(picked)} />;
  return (
    <>
      <SideButton side="list" />
      <h2
        title={name}
        className="m-0 flex items-baseline gap-[7px] text-md font-normal whitespace-nowrap"
      >
        {narrowed(name, isPhone ? 12 : 24)}
        {isFaces || isMap ? null : (
          <span className="inline-block min-w-[2ch] font-mono text-2xs text-faint">
            {filtered ? t('{found} of {total}', { found, total }) : total}
          </span>
        )}
      </h2>
      {edits ? (
        <Button
          size="xs"
          disabled={!filtered}
          onClick={() => void keepSmart(edits)}
          className="pointer-coarse:h-11 max-lg:hidden"
        >
          {t('Keep the change')}
        </Button>
      ) : null}
      {filtered || !isAll ? (
        <Button
          variant="ghost"
          size="xs"
          onClick={showAll}
          className="text-muted-foreground pointer-coarse:h-11 max-lg:hidden"
        >
          {t('Show all photos')}
        </Button>
      ) : null}
      <span className="flex-1" />
      {isFaces ? null : (
        <>
          <div className="w-44 min-w-24 shrink max-sm:hidden">
            <Search />
          </div>
          <IconButton
            label={t('Look closer')}
            shortcut={keyOf(LIBRARY_KEYS.look.id)}
            icon={<ScanSearchIcon />}
            onClick={() => lookCloser()}
            // A finger's is in the menu of the photos picked.
            className="max-sm:hidden pointer-coarse:hidden"
          />
          <IconButton
            label={t('Painter')}
            shortcut={keyOf(LIBRARY_KEYS.painter.id)}
            icon={<PaintbrushIcon />}
            onClick={() => showPainter(true)}
            // Where there is less room, in a photo's menu.
            className={cn('max-xl:hidden', TOUCH)}
          />
          <Filter facets={facets} />
          <Sort />
          {isMap ? null : <Size height={height} />}
          {/* Under a finger no photo is chosen until one is picked. */}
          <SideButton
            side="info"
            className={cn(!hasInfo && 'pointer-coarse:hidden')}
          />
        </>
      )}
      {children}
    </>
  );
}
