'use client';

import { type Hold, nameLayer } from '@photo/doc';
import {
  cn,
  msg,
  type Photo,
  showAlone,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { IconButton } from '@photo/ui-fields';
import {
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  Link2Icon,
  LockIcon,
  LockKeyholeIcon,
} from 'lucide-react';
import type { ComponentProps, MouseEvent, PointerEvent } from 'react';
import { EffectsMark } from '../../../features/layer-effects';
import { endNaming, nameLayerInList } from '../../../shared/model/layer-list';
import { NameField } from '../../../shared/ui/name-field';
import { MARKS } from '../../../shared/ui/stage/layer-marks';
import type { StackRow } from '../lib/stack-rows';
import { toggleRow, toggleShown } from '../model/rows';
import { blendName } from './mix-button';
import { NoRoomMark } from './no-room-mark';
import { NotDrawnMark } from './not-drawn-mark';
import { OnlyMark } from './only-mark';
import { maskOfRow, RowMask } from './row-mask';

/** A row's height in the column (`h-11`) and in a phone's sheet (`h-14`), and between two of them, px. */
export const ROW = { column: 44, sheet: 56 } as const;
export const ROW_GAP = 2;
export type ListSize = keyof typeof ROW;

/**
 * How far a row sits in for a layer it is in, less in a narrow list, whose
 * names need the room; past six in, no further. `--in` is how many.
 */
const INDENT =
  'ms-[calc(var(--in)*0.75rem)] @max-[19rem]/layers:ms-[calc(var(--in)*0.5rem)]';
export const deepest = (depth: number) => Math.min(depth, 6);

/** What the photo is of a row's thumbnail and mask, by the list's size. */
const PICTURE = {
  column: {
    place: 'size-9',
    whole: 'size-9 rounded-md',
    masked: 'size-7 rounded-sm',
    mask: 'absolute start-[calc(0.875rem+1.25rem)] top-4 size-6 rounded-sm pointer-coarse:start-3.5 pointer-coarse:top-0 pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:place-content-end pointer-coarse:pb-1',
    maskPicture: 'size-6',
  },
  sheet: {
    place: 'size-10',
    whole: 'size-10 rounded-lg',
    masked: 'size-8 rounded-md',
    mask: 'absolute start-3.5 top-1.5 size-11 place-content-end rounded-lg',
    maskPicture: 'size-6.5',
  },
} as const;

/** The parts of a layer locked alone, as its lock says them. */
const HELD_PARTS: Record<Hold, string> = {
  place: msg('its place'),
  content: msg('what is on it'),
  clear: msg('its clear parts'),
};

/** How a layer is laid, in a few words: where it isn't plainly. */
function MixWords({ row }: { row: StackRow }) {
  const t = useT();
  const { mix } = row;
  if (!mix) return null;
  return (
    <span
      data-row-mix
      className="block text-2xs whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {[
        mix.blend === 'source-over' ? '' : t(blendName(mix.blend)),
        mix.opacity === 100 ? '' : `${mix.opacity}%`,
      ]
        .filter(Boolean)
        .join(' · ')}
    </span>
  );
}

/**
 * A row of the list: whether what is in it is listed, its picture and mask,
 * its name and how it is laid, and its eye. Nothing in it changes size when
 * it is selected or under the mouse.
 */
export function Row({
  photo,
  row,
  size,
  naming,
  over,
  gone,
  onPress,
  onDown,
  onGrip,
  onMaskOpened,
  onOpen,
  ...props
}: Omit<ComponentProps<'div'>, 'children' | 'className' | 'style'> & {
  photo: Photo;
  row: StackRow;
  size: ListSize;
  /** Its name is being typed. */
  naming: boolean;
  /** What is dragged goes into it. */
  over: boolean;
  /** It is what is dragged. */
  gone: boolean;
  onPress: (event: MouseEvent) => void;
  onDown: (event: PointerEvent<HTMLElement>) => void;
  /** A finger drags it by its grip. */
  onGrip: (event: PointerEvent<HTMLElement>) => void;
  onMaskOpened?: () => void;
  /** It is chosen, for what is said of it. */
  onOpen: () => void;
}) {
  const t = useT();
  const name = t(row.name);
  const layer = row.select?.kind !== 'source';
  const hidden = row.shown === false;
  const mask = maskOfRow(photo, row);
  const picture = PICTURE[size];
  const press = {
    className:
      'flex min-w-0 flex-1 touch-pan-y items-center gap-2 self-stretch rounded-md ps-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:@max-[15rem]/layers:gap-1.5 pointer-coarse:@max-[15rem]/layers:ps-2',
  };
  const inside = (
    <>
      {/* As large a place with a mask as without: the name stays. */}
      <span className={cn('relative shrink-0', picture.place)}>
        <span
          className={cn(
            'absolute top-0 left-0 overflow-hidden bg-checkerboard',
            mask ? picture.masked : picture.whole,
            row.selected && 'shadow-[0_0_0_1.5px_var(--brand)]',
            (hidden || row.grayed) && 'opacity-40',
          )}
        >
          <Image
            src={row.thumbUrl}
            alt=""
            fill
            unoptimized
            className="object-cover"
          />
        </span>
        {row.color ? (
          // Which color it is about: a few of a kind are told apart by it.
          <span
            data-row-color
            style={{ background: row.color }}
            className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full ring-2 ring-sidebar"
          />
        ) : null}
      </span>
      {naming ? null : (
        <span
          className={cn(
            // A name a person gave is as long as they like: it wraps in the
            // row and scrolls there past two lines, or one with more said.
            'min-w-0 flex-1',
            hidden && 'opacity-60',
          )}
        >
          <span
            data-row-name
            className={cn(
              'block overflow-y-auto leading-4 [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
              row.mix || row.grayed ? 'max-h-4.5' : 'max-h-9 py-0.5',
              hidden && 'line-through',
              // Beside an upright tablet's values: the longest name of ours
              // is on one line there.
              'pointer-coarse:@max-[15rem]/layers:text-2xs pointer-coarse:@max-[15rem]/layers:leading-4 pointer-coarse:@max-[15rem]/layers:tracking-tight',
            )}
          >
            {name}
            {row.node?.gathers ? (
              <span className="text-muted-foreground"> · {row.inside}</span>
            ) : null}
          </span>
          <MixWords row={row} />
          {row.grayed && !row.mix ? (
            <span className="block text-2xs whitespace-nowrap">
              {t('Off in black & white')}
            </span>
          ) : null}
          {hidden ? (
            // Where the row has no eye to say it (below).
            <span className="sr-only hidden pointer-coarse:@max-[17rem]/layers:block">
              {t('Hidden')}
            </span>
          ) : null}
          {row.depth ? (
            <span className="sr-only">
              {t('{count} in', { count: row.depth })}
            </span>
          ) : null}
        </span>
      )}
    </>
  );
  return (
    <div
      {...props}
      aria-current={row.selected || undefined}
      data-depth={row.depth || undefined}
      data-row={row.key}
      data-gone={gone || undefined}
      data-into={over || undefined}
      style={{ ['--in' as string]: deepest(row.depth) }}
      className={cn(
        'group/row relative flex items-center gap-1 rounded-lg pr-1 text-muted-foreground',
        size === 'column' ? 'h-11 text-(length:--text-ui)' : 'h-14 text-sm',
        'hover:bg-accent aria-current:bg-accent aria-current:text-foreground data-gone:opacity-40',
        'data-into:shadow-[inset_0_0_0_2px_var(--brand)]',
        INDENT,
      )}
    >
      {row.mark ? (
        <span
          role="img"
          aria-label={t(MARKS[row.mark].name)}
          data-row-mark={row.mark}
          className={cn(
            'absolute inset-y-1.5 start-0 w-1 rounded-full',
            MARKS[row.mark].paint,
          )}
        />
      ) : null}
      {naming ? (
        <div {...press}>
          {inside}
          <NameField
            label={t('Name')}
            value={name}
            empty
            onChange={(next) =>
              usePhotoStore
                .getState()
                .edit(photo.id, (now) => nameLayer(now, row.key, next))
            }
            onDone={endNaming}
            className="h-7 font-studio pointer-coarse:h-9"
          />
        </div>
      ) : (
        <button
          type="button"
          {...press}
          onClick={onPress}
          onPointerDown={onDown}
          // A picture's own drag would end the row's.
          onDragStart={(event) => event.preventDefault()}
          onDoubleClick={() => {
            if (layer && !row.node?.gathers) nameLayerInList(photo.id, row.key);
          }}
        >
          {inside}
        </button>
      )}
      {row.open === undefined ? null : (
        <button
          type="button"
          data-fold
          aria-expanded={row.open}
          aria-label={
            row.open ? t('Fold {name}', { name }) : t('Open {name}', { name })
          }
          onClick={(event) => toggleRow(photo.id, row, event.altKey)}
          className={cn(
            'absolute inset-y-0 start-0 grid w-4 place-items-center rounded-md outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
            // As wide as a finger, over its picture.
            'pointer-coarse:w-8 pointer-coarse:justify-items-start pointer-coarse:ps-0.5',
          )}
        >
          <ChevronRightIcon
            className={cn(
              'size-3.5 transition-transform motion-reduce:transition-none',
              row.open && 'rotate-90',
            )}
          />
        </button>
      )}
      {mask ? (
        <RowMask
          photo={photo}
          row={row}
          mask={mask}
          onOpened={onMaskOpened}
          pictureClassName={picture.maskPicture}
          className={picture.mask}
        />
      ) : null}
      <OnlyMark photo={photo} row={row} />
      <NotDrawnMark
        photoId={photo.id}
        row={row}
        onOpen={onOpen}
        className={
          mask
            ? 'start-3 top-0 pointer-coarse:place-items-start'
            : 'start-8 bottom-0 pointer-coarse:start-3.5'
        }
      />
      <NoRoomMark photo={photo} node={row.node} />
      {row.styled ? (
        <EffectsMark photo={photo} id={row.key} name={name} />
      ) : null}
      {row.locked ? (
        <LockIcon
          aria-label={t('Locked')}
          data-row-locked
          className="size-3 shrink-0"
        />
      ) : row.holds ? (
        <LockKeyholeIcon
          aria-label={t('Locked: {parts}', {
            parts: row.holds.map((hold) => t(HELD_PARTS[hold])).join(', '),
          })}
          data-row-holds={row.holds.join(' ')}
          className="size-3 shrink-0 text-muted-foreground"
        />
      ) : null}
      {row.linked ? (
        <Link2Icon
          aria-label={t('Linked')}
          data-row-linked
          className="size-3 shrink-0 text-muted-foreground"
        />
      ) : null}
      {layer ? (
        <IconButton
          label={hidden ? t('Show') : t('Hide')}
          onClick={(event) =>
            event.altKey
              ? showAlone(photo.id, row.ids)
              : toggleShown(photo.id, row.ids)
          }
          icon={
            hidden ? (
              <EyeOffIcon className="size-3.5" />
            ) : (
              <EyeIcon className="size-3.5" />
            )
          }
          className={cn(
            'size-7 shrink-0 rounded-md pointer-coarse:size-11',
            // Always there, seen on the row that is looked at: nothing moves.
            !hidden &&
              !row.selected &&
              'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60',
            // In the narrowest, the bar under the list has it: the name needs the room.
            size === 'column' &&
              'pointer-coarse:w-8 pointer-coarse:@max-[17rem]/layers:hidden',
          )}
        />
      ) : null}
      {layer ? (
        <span
          data-grip
          aria-hidden="true"
          onPointerDown={onGrip}
          className={cn(
            'hidden shrink-0 touch-none place-items-center text-muted-foreground pointer-coarse:grid',
            size === 'column' ? 'h-11 w-6' : 'h-14 w-9',
          )}
        >
          <GripVerticalIcon className="size-4" />
        </span>
      ) : null}
    </div>
  );
}
