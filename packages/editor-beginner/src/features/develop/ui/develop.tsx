'use client';

import {
  GRAY_TOOL,
  isGrayedOut,
  LENS_TOOL,
  type OwnValue,
  ownStepsByTool,
  RAW_TOOL,
  type Step,
} from '@photo/doc';
import {
  cn,
  lookAtCameraData,
  type Photo,
  RESET_ROOM,
  ResetButton,
  SettingGroupSection,
  SettingRows,
  setGroupsOpen,
  useCameraData,
  useOpenGroups,
  useT,
  ValueRow,
} from '@photo/editor';
import { sameData, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import { IconButton } from '@photo/ui-fields';
import { ChevronDownIcon, RotateCcwIcon, StarIcon } from 'lucide-react';
import { Fragment, memo, type ReactNode, useEffect } from 'react';
import { DEVELOP_FOLDS } from '../../../shared/model/develop-folds';
import {
  pickFavorites,
  toggleFavorite,
  useFavorites,
} from '../../../shared/model/favorites';
import { ownLayer, sameOwnLayer } from '../../../shared/model/layer-values';
import { putBack } from '../../../shared/model/own-values';
import { aloneWhileAlt } from '../../../shared/model/stage/clipping';
import {
  isColorlessProfile,
  isPickGrayed,
} from '../../../shared/model/stage/color-view';
import { ColorlessNote } from '../../../shared/ui/color/color-notes';
import { canStar, favoriteId, favoritesOf } from '../lib/favorites';
import {
  allRows,
  type DevelopGroup,
  type DevelopRow,
  developGroups,
  developTools,
  isChanged,
  isShown,
  PROFILE,
  PROFILE_AMOUNT,
  rowsOf,
  secondsOf,
  sharedStill,
  specOf,
  startOf,
  startsOf,
  startValues,
} from '../lib/groups';
import { seenLens } from '../lib/seen-lens';
import { resetOf, setValue } from '../model/change';
import { useRawWait } from '../model/raw-wait';
import { GrayButton } from './gray-button';
import { HeldNote } from './held-note';
import { pointsOf } from './point-colors';
import { ProfilePick } from './profile-pick';
import { RawNote, RawReading } from './raw-note';
import { WhiteBalance } from './white-balance';

/** The values each of the photo's own layers has, by layer. */
type Values = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

const known = new WeakMap<Step, Record<string, unknown>>();
/** A step's values with its layer's defaults; a step never changes, a move makes another. */
function valuesIn(step: Step): Record<string, unknown> {
  let values = known.get(step);
  if (!values) {
    const tool = getTool(step.toolId);
    values = tool ? valuesOf(tool, step) : {};
    known.set(step, values);
  }
  return values;
}

const valuesByTool = (photo: Photo, steps: ReadonlyMap<string, Step>): Values =>
  new Map(
    [...steps].map(([toolId, step]) => [
      toolId,
      toolId === LENS_TOOL ? seenLens(photo, valuesIn(step)) : valuesIn(step),
    ]),
  );

/** A value as the photo has it, or where it starts. */
const valueAt = (values: Values, row: DevelopRow): unknown => {
  const own = values.get(row.toolId);
  return own ? own[row.key] : startOf(row);
};

/**
 * One of the photo's own values: its slider, a mark and a reset while it is
 * moved. Drawn again only when it changes, so a drag draws one row.
 */
const Value = memo(
  function Value({
    photoId,
    row,
    value,
    linear,
  }: {
    photoId: string;
    row: DevelopRow;
    value: unknown;
    /** The camera data a RAW's own are set on. */
    linear: string | null;
  }) {
    const picking = useFavorites((s) => s.picking);
    const spec = specOf(row);
    if (!spec) return null;
    return (
      <ValueRow
        id={`${row.twice ? 'favorite' : 'photo'}-${photoId}-${row.toolId.slice('layer:'.length)}-${row.key}`}
        field={row.key}
        spec={spec}
        short={row.short}
        track={row.track}
        value={value}
        // Its star stands where its reset does.
        changed={!picking && isChanged(row, value) ? 'value' : undefined}
        onChange={(next) => setValue(photoId, row, next, linear)}
        onReset={() =>
          row.asSeen
            ? setValue(photoId, row, startOf(row), linear)
            : putBack(photoId, startValues([row]))
        }
        without={{ photoId, reset: () => resetOf(photoId, row) }}
      />
    );
  },
  (a, b) =>
    a.photoId === b.photoId &&
    a.row === b.row &&
    a.linear === b.linear &&
    sameData(a.value, b.value),
);

/** Beside a value while favorites are picked: whether it is one. */
function Star({ row }: { row: DevelopRow }) {
  const t = useT();
  const id = favoriteId(row);
  const starred = useFavorites((s) => s.ids.includes(id));
  const picking = useFavorites((s) => s.picking);
  const spec = specOf(row);
  if (!picking || !spec) return null;
  return (
    <IconButton
      data-star={id}
      label={t('Favorite: {name}', { name: t(spec.label) })}
      aria-pressed={starred}
      size="icon-xs"
      icon={<StarIcon className={cn(starred && 'fill-current text-brand')} />}
      onClick={() => toggleFavorite(id)}
      className="absolute inset-y-0 left-full row-start-1 row-end-2 my-auto pointer-coarse:size-11"
    />
  );
}

/** What the stars are for, while they are there, and the way to put them away. */
function PickingFavorites() {
  const t = useT();
  const picking = useFavorites((s) => s.picking);
  // Another photo, or something on it, is another matter.
  useEffect(() => () => pickFavorites(false), []);
  if (!picking) return null;
  return (
    <div
      data-picking-favorites
      className="mt-3 mr-2 flex items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-3"
    >
      <p className="m-0 min-w-0 flex-1 text-xs [overflow-wrap:anywhere]">
        {t('Star the values you use most: they are kept together on top.')}
      </p>
      <Button
        type="button"
        size="sm"
        onClick={() => pickFavorites(false)}
        className="pointer-coarse:h-11"
      >
        {t('Done')}
      </Button>
    </div>
  );
}

/** The same value a second time, on the layer it isn't set on any more: what it is, to put back. */
function Second({ photoId, second }: { photoId: string; second: OwnValue }) {
  const t = useT();
  const spec = specOf(second);
  const tool = getTool(second.toolId);
  if (!spec || !tool) return null;
  const name = t('{name} in {layer}', {
    name: t(spec.label),
    layer: t(tool.name),
  });
  return (
    <div
      data-second={second.key}
      className="relative col-span-2 grid grid-rows-[auto]"
    >
      <p className="m-0 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className="[overflow-wrap:anywhere]">{name}</span>
        <output className="tabular-nums">{String(second.value)}</output>
      </p>
      <ResetButton
        label={t('Reset {name}', { name: name.toLowerCase() }, 'setting')}
        onClick={() => putBack(photoId, [{ ...second, value: 0 }])}
      />
    </div>
  );
}

/**
 * Values two by two where there is the width for it (under an upright
 * tablet's photo), read line by line, the room of the resets between them.
 */
function Grid({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-y-2.5 @min-[32rem]:grid-cols-2">
        {children}
      </div>
    </div>
  );
}

/** What the rows of a panel are drawn from. */
type Shown = {
  photoId: string;
  values: Values;
  /** Rows on camera data that isn't here can't be moved: it is read now, or wasn't. */
  waiting: 'reading' | 'failed' | null;
  linear: string | null;
  seconds: ReturnType<typeof secondsOf>;
  /** The photo was opened from a RAW file. */
  raw: boolean;
};

function Rows({
  rows,
  shown: { photoId, values, waiting, linear, seconds, raw },
  on = false,
}: {
  rows: readonly DevelopRow[];
  shown: Shown;
  /** The group's switch is on. */
  on?: boolean;
}) {
  return rows.map((row) => {
    if (row.switched && !on) return null;
    if (!isShown(row, values.get(row.toolId))) return null;
    const second = seconds.get(row.key);
    const off = !!waiting && row.toolId === RAW_TOOL;
    const reading = off && waiting === 'reading' && row.key === 'exposure';
    return (
      <SettingRows key={`${row.toolId} ${row.key}`}>
        <div
          className="relative col-span-2 grid grid-cols-subgrid"
          onPointerDownCapture={(event) => {
            const slider =
              event.target instanceof Element &&
              event.target.closest('[data-slot="slider"]');
            if (!row.loses || !slider || event.button !== 0) return;
            aloneWhileAlt(event.nativeEvent, { photoId, view: row.loses });
          }}
        >
          <div
            inert={off}
            className={cn(
              'contents',
              off && '*:opacity-50',
              // What is said stands where the slider is, and in the
              // narrowest form its number.
              reading &&
                '**:data-[slot=slider]:invisible @max-[240px]:[&_input]:invisible',
            )}
          >
            <Value
              photoId={photoId}
              row={row}
              value={valueAt(values, row)}
              linear={linear}
            />
          </div>
          {reading ? <RawReading /> : null}
          {canStar(row, raw) || row.twice ? <Star row={row} /> : null}
        </div>
        {second && second.toolId !== row.toolId ? (
          <Second photoId={photoId} second={second} />
        ) : null}
        {row.Under ? (
          <div className="col-span-2">
            <row.Under photoId={photoId} />
          </div>
        ) : null}
      </SettingRows>
    );
  });
}

/** How many of the rows are not where they start. */
const changedIn = (rows: readonly DevelopRow[], values: Values) =>
  rows.filter(
    (row) => values.has(row.toolId) && isChanged(row, valueAt(values, row)),
  ).length;

/** More of a value, folded under it. */
function More({
  more,
  open,
  onOpenChange,
  changed,
  children,
}: {
  more: NonNullable<DevelopRow['more']>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  changed: number;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className={RESET_ROOM}>
      <CollapsibleTrigger className="mt-1.5 -ml-1.5 flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11">
        {t(more.label)}
        {changed && !open ? (
          <span className="sr-only">
            {t('{count} changed', { count: changed })}
          </span>
        ) : null}
        <ChevronDownIcon
          className={cn(
            'size-3.5 transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="-mr-6 pt-2 pointer-coarse:-mr-11">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** A group's values in runs, each up to one that has more folded under it. */
function foldsOf(group: DevelopGroup) {
  const runs: { rows: DevelopRow[]; more?: DevelopRow['more'] }[] = [];
  for (const row of group.rows) {
    const last = runs.at(-1);
    if (last && !last.more) last.rows.push(row);
    else runs.push({ rows: [row] });
    const run = runs.at(-1);
    if (run && row.more) run.more = row.more;
  }
  return runs;
}

/** Every value a group shows; Light has the look under them all on its own line. */
const shownIn = (group: DevelopGroup): readonly DevelopRow[] =>
  group.id === 'light'
    ? [PROFILE, PROFILE_AMOUNT, ...rowsOf(group)]
    : rowsOf(group);

type GroupProps = {
  photo: Photo;
  group: DevelopGroup;
  shown: Shown;
  open: boolean;
  /** Which of its values' folds are open, by id, said as one text. */
  moreOpen: string;
  /** The photo was opened from a RAW file. */
  raw: boolean;
  /** Auto for the white balance alone, in the group that has it. */
  autoWhiteBalance: ReactNode;
  /** The photo is in black and white, in the group that says so. */
  inGray: boolean;
  /** Its switch is on. */
  on: boolean;
  /** Its profile leaves the group's values no color. */
  colorless: boolean;
};

/** Whether the photo's picked colors are the same, and whether they are drawn. */
const samePoints = (a: Photo, b: Photo): boolean => {
  const [before, now] = [pointsOf(a), pointsOf(b)];
  return (
    before.length === now.length &&
    before.every((step, i) => step === now[i]) &&
    isPickGrayed(a) === isPickGrayed(b) &&
    before.every((step) => isGrayedOut(a, step) === isGrayedOut(b, step))
  );
};

/** Whether a group would be drawn the same: none of its layers is another. */
const sameGroup = (a: GroupProps, b: GroupProps): boolean =>
  a.photo.id === b.photo.id &&
  a.group === b.group &&
  a.open === b.open &&
  a.moreOpen === b.moreOpen &&
  a.raw === b.raw &&
  a.autoWhiteBalance === b.autoWhiteBalance &&
  a.inGray === b.inGray &&
  a.on === b.on &&
  a.colorless === b.colorless &&
  a.shown.waiting === b.shown.waiting &&
  a.shown.linear === b.shown.linear &&
  shownIn(a.group).every(
    ({ toolId, key }) =>
      a.shown.values.get(toolId) === b.shown.values.get(toolId) &&
      sameData(a.shown.seconds.get(key), b.shown.seconds.get(key)),
  ) &&
  (!a.group.Own || sameOwnLayer(a.photo, b.photo, a.group.rows[0].toolId)) &&
  (!a.group.Many || samePoints(a.photo, b.photo));

/** One group, folded or open. Drawn again only when a layer of its own changes, so a drag leaves the others. */
const Group = memo(function Group({
  photo,
  group,
  shown,
  open,
  moreOpen,
  raw,
  autoWhiteBalance,
  inGray,
  on,
  colorless,
}: GroupProps) {
  const { values, seconds } = shown;
  const light = group.id === 'light';
  const rows = shownIn(group);
  const second = rows.flatMap(({ key }) => {
    const each = seconds.get(key);
    return each ? [{ ...each, value: 0 }] : [];
  });
  const back = [...startValues(rows), ...second];
  const own = group.rows[0].toolId;
  const over =
    group.goes === 'shared'
      ? !sharedStill(group, raw, (row) => valueAt(values, row))
      : !!group.Many || !!group.goes;
  return (
    <SettingGroupSection
      group={group}
      own
      open={open}
      changed={
        group.Many
          ? pointsOf(photo).length
          : changedIn(rows, values) + second.length + (on ? 1 : 0)
      }
      onOpenChange={(open, all) =>
        setGroupsOpen(
          DEVELOP_FOLDS,
          all ? developGroups(raw, inGray).map(({ id }) => id) : [group.id],
          open,
        )
      }
      onReset={() => putBack(photo.id, back, { over })}
      without={{ photoId: photo.id, reset: () => ({ values: back, over }) }}
      aside={
        light ? (
          <ProfilePick
            photoId={photo.id}
            value={String(valueAt(values, PROFILE))}
          />
        ) : group.id === 'color' ? (
          <GrayButton photoId={photo.id} on={inGray} />
        ) : null
      }
    >
      {group.id === 'color' ? (
        <WhiteBalance photoId={photo.id} auto={autoWhiteBalance} />
      ) : null}
      {colorless ? (
        <div className={RESET_ROOM}>
          <ColorlessNote photoId={photo.id} />
        </div>
      ) : null}
      {group.Own || group.Many ? (
        <div className={RESET_ROOM}>
          {group.Own ? (
            <group.Own of={ownLayer(photo, own, startsOf(own))} />
          ) : null}
          {group.Many ? <group.Many photo={photo} /> : null}
        </div>
      ) : (
        <>
          {group.Lead ? (
            <div className={RESET_ROOM}>
              <group.Lead photoId={photo.id} />
            </div>
          ) : null}
          {foldsOf(group).map(({ rows, more }, at) => (
            <Fragment key={rows[0].key}>
              <Grid>
                {light && !at ? (
                  <Rows rows={[PROFILE_AMOUNT]} shown={shown} />
                ) : null}
                <Rows rows={rows} shown={shown} on={on} />
              </Grid>
              {more ? (
                <More
                  more={more}
                  open={moreOpen.split(' ').includes(more.id)}
                  onOpenChange={(open) =>
                    setGroupsOpen(DEVELOP_FOLDS, [more.id], open)
                  }
                  changed={changedIn(more.rows, values)}
                >
                  <Grid>
                    <Rows rows={more.rows} shown={shown} />
                  </Grid>
                </More>
              ) : null}
            </Fragment>
          ))}
        </>
      )}
    </SettingGroupSection>
  );
}, sameGroup);

/**
 * The photo's own light and color, in Lightroom's order: every value in one
 * place, the one Auto, the white balance dropper and an agent set too. Each
 * belongs to a layer of the photo's own, added as it is first moved. A photo
 * opened from a RAW file has the same, its exposure and white balance on
 * its camera's data, which is read as the panel shows it.
 */
export function Develop({
  photo,
  autoWhiteBalance,
}: {
  photo: Photo;
  /** Auto for the white balance alone, where it can work. */
  autoWhiteBalance: ReactNode;
}) {
  const t = useT();
  const { raw, linear, waiting } = useRawWait(photo.id);
  const camera = useCameraData(photo.id);
  useEffect(() => lookAtCameraData(photo.id), [photo.id]);
  const opened = useOpenGroups(DEVELOP_FOLDS);

  const steps = ownStepsByTool(photo);
  const values = valuesByTool(photo, steps);
  const seconds = secondsOf(photo, raw);
  const shown: Shown = {
    photoId: photo.id,
    values,
    waiting,
    linear,
    seconds,
    raw,
  };
  const rows = allRows(raw);
  const all: OwnValue[] = [
    ...startValues(rows),
    // A RAW's second Highlights: Adjust's go with the layer.
    ...(raw ? [{ toolId: RAW_TOOL, key: 'highlights', value: 0 }] : []),
  ];
  const tools = developTools(raw);
  const inGray = !!steps.get(GRAY_TOOL)?.enabled;
  const colorless = isColorlessProfile(photo);
  const favorites = favoritesOf(
    useFavorites((s) => s.ids),
    raw,
  );
  // A layer of theirs goes too, moved back by hand or not.
  const changed =
    seconds.size > 0 ||
    changedIn(rows, values) > 0 ||
    tools.some((toolId) => toolId !== RAW_TOOL && steps.has(toolId));

  return (
    <section aria-label={t('Light and color')} className="relative">
      <HeldNote photo={photo} tools={tools} />
      {camera?.state === 'failed' ? (
        <RawNote photoId={photo.id} why={camera.why} />
      ) : null}
      <PickingFavorites />
      {[...(favorites ? [favorites] : []), ...developGroups(raw, inGray)].map(
        (group) => (
          <Group
            key={group.id}
            photo={photo}
            group={group}
            shown={shown}
            open={opened[group.id] ?? group.open}
            moreOpen={group.rows
              .flatMap(({ more }) => (more && opened[more.id] ? [more.id] : []))
              .join(' ')}
            raw={raw}
            autoWhiteBalance={group.id === 'color' ? autoWhiteBalance : null}
            inGray={group.id === 'color' && inGray}
            on={!!group.switched && !!steps.get(group.switched)?.enabled}
            colorless={!!group.needsColor && colorless}
          />
        ),
      )}
      <div className={RESET_ROOM}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          // Not `disabled`: it keeps the focus after it is used.
          aria-disabled={!changed}
          className="my-3 w-full aria-disabled:opacity-50 pointer-coarse:h-11"
          onClick={() => {
            if (changed) putBack(photo.id, all, { over: true });
          }}
        >
          <RotateCcwIcon />
          {t('Reset values')}
        </Button>
      </div>
    </section>
  );
}
