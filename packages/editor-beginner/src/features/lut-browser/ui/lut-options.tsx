'use client';

import { LUT_TOOL } from '@photo/doc';
import {
  addLutFiles,
  addLutFolder,
  groupName,
  type KeptLut,
  type LutSection,
  loadLutLibrary,
  lutSections,
  msg,
  putDown,
  SettingRows,
  setGroupsOpen,
  starLut,
  type Translate,
  takeLutsOut,
  useLutLibrary,
  useOpenGroups,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Input } from '@photo/ui/components/input';
import { Spinner } from '@photo/ui/components/spinner';
import { IconButton } from '@photo/ui-fields';
import {
  EllipsisIcon,
  FileSearchIcon,
  FileUpIcon,
  FileXIcon,
  FolderPlusIcon,
  FolderXIcon,
  SearchIcon,
  StarIcon,
  SwatchBookIcon,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useState } from 'react';

import { type LookSection, placeOf } from '../../../shared/lib/look-rows';
import { useLayout } from '../../../shared/lib/use/use-layout';
import { useSmallPicture } from '../../../shared/lib/use/use-small-picture';
import {
  findAndPress,
  intoOf,
  isGone,
  lutLayer,
  lutLook,
  lutOn,
  modelOverLut,
  NO_LUT_CELL,
  placeIn,
  pressLut,
  pressNoLut,
  stepAt,
  useLutPick,
} from '../../../shared/model/lut-pick';
import { lookOver } from '../../../shared/model/stage/looks';
import { LookGrid, type LookItem } from '../../../shared/ui/color/look-grid';
import { LutTile } from '../../../shared/ui/color/lut-tile';
import { LayerRow } from '../../../shared/ui/layer-row';
import { PressedAlone } from '../../../shared/ui/pressed-alone';
import { Stuck } from '../../../shared/ui/stuck';
import { MOST_RATIO } from '../../../shared/ui/tile-picture';
import { makeLut } from '../model/from-photo';

/** What the folds of the LUTs' groups are kept under on this device. */
const FOLDS = 'luts';
const NONE_SECTION = 'none';

/** A LUT in the grid; null: none. */
type Cell = LookItem & { lut: KeptLut | null };
type Section = LookSection<Cell> & { group?: readonly KeptLut[] };

const nameOf = (section: LutSection, t: Translate): string =>
  section.kind === 'starred'
    ? t('Starred')
    : section.kind === 'recent'
      ? t('Last used')
      : section.group?.path
        ? groupName(section.group)
        : t('Added one by one');

/** The sections as the grid shows them; found by words, all of them are open. */
function cellsOf(
  luts: readonly KeptLut[],
  query: string,
  {
    on,
    none,
    open,
    t,
  }: {
    on: KeptLut | null;
    /** Whether there is no LUT there. */
    none: boolean;
    open: Readonly<Record<string, boolean>>;
    t: Translate;
  },
): Section[] {
  const kept = lutSections(luts, query).map(
    (section): Section => ({
      id: section.key,
      name: nameOf(section, t),
      open: query.trim() !== '' || (open[section.key] ?? true),
      items: section.luts.map((lut) => ({
        id: lut.id,
        name: lut.name,
        on: lut.id === on?.id,
        lut,
      })),
      ...(section.kind === 'group' ? { group: section.luts } : {}),
    }),
  );
  const first: Section = {
    id: NONE_SECTION,
    open: true,
    items: [{ id: NO_LUT_CELL, name: t('No LUT'), on: none, lut: null }],
  };
  return query.trim() ? kept : [first, ...kept];
}

/** Where the focus is as it opens: on the LUT the photo has, in a group that is open, else on none. */
function startOf(sections: readonly Section[]): {
  place: string;
  unfold?: string;
} {
  const having = sections.filter(({ items }) => items.some(({ on }) => on));
  const section = having.find(({ open }) => open) ?? having.at(-1);
  const item = section?.items.find(({ on }) => on);
  return section && item
    ? {
        place: placeOf(section.id, item.id),
        ...(section.open ? {} : { unfold: section.id }),
      }
    : { place: placeOf(NONE_SECTION, NO_LUT_CELL) };
}

/** A cell's picture, and over it what is going on with its file. */
function Picture({
  cell,
  picture,
  reading,
  gone,
}: {
  cell: Cell;
  picture: ImageData | null;
  reading: boolean;
  gone: boolean;
}) {
  const t = useT();
  return (
    <>
      <LutTile picture={picture} table={cell.lut?.table ?? null} />
      {gone ? (
        <span className="absolute inset-0 grid content-center justify-items-center gap-1 bg-background/80 p-1 text-center text-2xs">
          <FileXIcon className="size-4 text-warning" />
          {t('File not found')}
        </span>
      ) : null}
      {reading ? (
        <span className="absolute inset-0 grid place-items-center bg-background/40">
          <Spinner aria-label={t('Reading…')} className="size-5" />
        </span>
      ) : null}
    </>
  );
}

/** Over a picture: seen on any photo. A finger has its 44 px, and the picture isn't covered by them. */
const OVER_PICTURE =
  'size-7 rounded-lg bg-background/70 text-foreground hover:bg-background dark:hover:bg-background pointer-coarse:size-11 pointer-coarse:rounded-2xl pointer-coarse:bg-clip-content pointer-coarse:p-2';

/** The star, always there, and the rest behind the ⋯. */
function CellActions({ photoId, lut }: { photoId: string; lut: KeptLut }) {
  const t = useT();
  return (
    <>
      <IconButton
        label={t('Star')}
        tabIndex={-1}
        aria-pressed={!!lut.star}
        onClick={() => void starLut(lut.id, !lut.star).catch(() => {})}
        icon={<StarIcon className={lut.star ? 'fill-current' : undefined} />}
        className={OVER_PICTURE}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton
              label={t('More')}
              tabIndex={-1}
              icon={<EllipsisIcon />}
              className={`${OVER_PICTURE} invisible group-focus-within/look:visible group-hover/look:visible aria-expanded:visible pointer-coarse:visible`}
            />
          }
        />
        <DropdownMenuContent align="start" className="w-max">
          <DropdownMenuItem
            onClick={() => void findAndPress(photoId, lut.id)}
            className="pointer-coarse:min-h-11"
          >
            <FileSearchIcon />
            {t('Find its file')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void takeLutsOut([lut.id], lut.name)}
            className="pointer-coarse:min-h-11"
          >
            <FileXIcon />
            {t('Take off the list')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** Takes a folder of them off the list. */
function GroupActions({
  name,
  luts,
}: {
  name: string;
  luts: readonly KeptLut[];
}) {
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            label={t('More')}
            tabIndex={-1}
            icon={<EllipsisIcon />}
            className="pointer-coarse:size-11"
          />
        }
      />
      <DropdownMenuContent align="end" className="w-max">
        <DropdownMenuItem
          onClick={() =>
            void takeLutsOut(
              luts.map(({ id }) => id),
              name,
            )
          }
          className="pointer-coarse:min-h-11"
        >
          <FolderXIcon />
          {t('Take all of these off the list')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The LUTs, each on this photo, to find and pick one. */
export function LutOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const pick = useLutPick((s) => s.picks[photoId]);
  const reading = useLutPick((s) =>
    s.reading?.photoId === photoId ? s.reading.id : null,
  );
  const gone = useLutPick((s) => s.gone);
  const index = useLutLibrary((s) => s.index);
  const open = useOpenGroups(FOLDS);
  const wide = useLayout() === 'wide';
  const [refused, setRefused] = useState(false);
  const [query, setQuery] = useState('');
  const [stuck, setStuck] = useState(0);
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    loadLutLibrary().catch(() => setRefused(true));
  }, []);

  // As they were when it opened: one put on moves nothing under the hand.
  const [used, setUsed] = useState<ReadonlyMap<string, number> | null>(null);
  if (index && !used) {
    setUsed(
      new Map(
        index.luts.flatMap(({ id, usedAt }) => (usedAt ? [[id, usedAt]] : [])),
      ),
    );
  }
  const luts = (index?.luts ?? []).map((lut) => ({
    ...lut,
    usedAt: used?.get(lut.id),
  }));

  const place = pick && photo ? placeIn(pick, photo) : null;
  const into = place && photo ? intoOf(photo, place) : null;
  const ratio = Math.min(MOST_RATIO, window.devicePixelRatio);
  const picture = useSmallPicture(
    photoId,
    into,
    size && {
      width: Math.round(size.width * ratio),
      height: Math.round(size.height * ratio),
    },
  );
  if (!photo || !pick) return null;

  const step = stepAt(photo, place);
  const none = !step?.enabled;
  const on = none ? null : lutOn(photo, place, luts);
  const over = place ? modelOverLut(photo, place)?.toolId : undefined;
  const sections = cellsOf(luts, query, { on, none, open, t });
  const empty = !!index && !index.luts.length;

  const search = (
    <div className="relative">
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={t('Find a LUT by its name or folder')}
        placeholder={t('Search')}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => onSearchKey(event, photoId, query, setQuery)}
        className="h-8 pl-8 [&::-webkit-search-cancel-button]:hidden pointer-coarse:h-11"
      />
    </div>
  );

  return (
    <>
      <Stuck onHeight={setStuck}>
        <div inert={none} className={none ? 'opacity-50' : undefined}>
          <SettingRows>
            <LayerRow
              of={lutLayer(photo, step)}
              toolId={LUT_TOOL}
              field="opacity"
              name={msg('Strength')}
            />
          </SettingRows>
        </div>
        {over ? <PressedAlone toolId={over} /> : null}
        {wide && !empty ? search : null}
      </Stuck>
      {wide || empty ? null : search}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void addLutFiles()}
          className="pointer-coarse:h-11"
        >
          <FileUpIcon />
          {t('Add files')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void addLutFolder()}
          className="pointer-coarse:h-11"
        >
          <FolderPlusIcon />
          {t('Add folder')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => makeLut(photoId)}
          className="col-span-full pointer-coarse:h-11"
        >
          <SwatchBookIcon />
          {t('From this photo')}
        </Button>
      </div>
      {refused ? (
        <p role="alert" className="m-0 text-xs [overflow-wrap:anywhere]">
          {t('Couldn’t read the LUTs kept on this device.')}
        </p>
      ) : null}
      {empty ? (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Add .cube files, or a folder with them. They stay where they are, and each shows here on your photo.',
          )}
        </p>
      ) : null}
      {index && query.trim() && !sections.length ? (
        <p
          role="status"
          className="m-0 py-6 text-center text-xs text-muted-foreground"
        >
          {t('Nothing by that name.')}
        </p>
      ) : null}
      {index && place ? (
        <Grid
          sections={sections}
          under={stuck}
          photoId={photoId}
          picture={picture}
          reading={reading}
          gone={gone}
          still={!!over}
          onCell={setSize}
        />
      ) : null}
    </>
  );
}

/** Escape clears what is typed, then closes the grid; Down goes into it. */
function onSearchKey(
  event: KeyboardEvent<HTMLInputElement>,
  photoId: string,
  query: string,
  setQuery: (query: string) => void,
) {
  if (event.nativeEvent.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (query) setQuery('');
    else putDown(photoId);
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    event.currentTarget
      .closest('[data-bar]')
      ?.querySelector<HTMLElement>('[role="grid"] [tabindex="0"]')
      ?.focus();
  }
}

function Grid({
  sections,
  under,
  photoId,
  picture,
  reading,
  gone,
  still,
  onCell,
}: {
  sections: readonly Section[];
  under: number;
  photoId: string;
  picture: ImageData | null;
  reading: string | null;
  gone: ReadonlySet<string>;
  /** Nothing shows on the stage until it is pressed. */
  still: boolean;
  onCell: (size: Size) => void;
}) {
  const t = useT();
  const [start] = useState(() => startOf(sections));
  useEffect(() => {
    if (start.unfold) setGroupsOpen(FOLDS, [start.unfold], true);
  }, [start]);
  return (
    <LookGrid
      label={t('LUTs')}
      sections={sections}
      startAt={start.place}
      under={under}
      onCell={onCell}
      picture={(cell) => (
        <Picture
          cell={cell}
          picture={picture}
          reading={cell.lut?.id === reading && reading !== null}
          gone={!!cell.lut && isGone(gone, cell.lut)}
        />
      )}
      actions={({ lut }) =>
        lut ? <CellActions photoId={photoId} lut={lut} /> : null
      }
      headActions={({ name, ...section }) => {
        const { group } = section as Section;
        return group && name ? <GroupActions name={name} luts={group} /> : null;
      }}
      onLook={(cell) =>
        lookOver(cell && !still ? lutLook(photoId, cell.lut) : null)
      }
      onPress={({ lut }) =>
        void (lut ? pressLut(photoId, lut) : pressNoLut(photoId))
      }
      onFold={({ id }, next) => setGroupsOpen(FOLDS, [id], next)}
    />
  );
}
