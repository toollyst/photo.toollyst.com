'use client';

import {
  cn,
  LAYER_KEYS,
  type Photo,
  runLayerAction,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import { IconButton } from '@photo/ui-fields';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LockOpenIcon,
  Trash2Icon,
} from 'lucide-react';
import { useRowWindow } from '../../../shared/lib/use-row-window';
import { type StackRow, stackRows } from '../lib/stack-rows';
import { chooseRow, toggleHidden } from '../model/rows';
import { NotDrawnMark } from './not-drawn-mark';
import { OnlyMark } from './only-mark';
import { maskOfRow, RowMask } from './row-mask';
import { RowMenuExtras } from './row-menu-extras';

/** A row's height (`h-11`) and the room between rows, in px. */
const ROW = 44;
const ROW_GAP = 2;

/**
 * How far a layer in a layer sits in, by how many layers it is in; less in
 * a narrow list, whose names need the room.
 */
const INDENT = [
  '',
  'ms-3 @max-[19rem]/layers:ms-1.5',
  'ms-6 @max-[19rem]/layers:ms-3',
  'ms-9 @max-[19rem]/layers:ms-4.5',
];

/**
 * Lock and Hide of a row stand on it where the longest name the app gives
 * ("Highlights & shadows") has its one line beside them: from 272 px, or
 * 304 for a finger's larger ones. In a narrower list they are the selected
 * row's, under it (`UNDER_ROWS`).
 */
const ON_ROW =
  'hidden @min-[17rem]/layers:flex pointer-coarse:@max-[19rem]/layers:hidden';
const UNDER_ROWS =
  '@min-[17rem]/layers:hidden pointer-coarse:@max-[19rem]/layers:flex';

/** Locks and hides a row's layer; nothing to press where it has neither (the photo). */
function RowActions({
  photoId,
  row,
  className,
}: {
  photoId: string;
  row: StackRow | undefined;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { hide, lock } = row ?? {};
  const hidden = hide && !hide.enabled;
  return (
    <span className={cn('flex shrink-0', className)}>
      <IconButton
        label={lock?.locked ? t('Unlock') : t('Lock')}
        shortcut={keyOf(LAYER_KEYS.lock.id)}
        disabled={!lock}
        onClick={() =>
          lock && usePhotoStore.getState().toggleLock(photoId, lock.target)
        }
        icon={
          lock?.locked ? (
            <LockIcon className="size-3.5" />
          ) : (
            <LockOpenIcon className="size-3.5" />
          )
        }
        className="size-7 rounded-md pointer-coarse:size-11"
      />
      <IconButton
        label={hidden ? t('Show') : t('Hide')}
        disabled={!hide}
        onClick={() => hide && toggleHidden(photoId, hide)}
        icon={
          hidden ? (
            <EyeOffIcon className="size-3.5" />
          ) : (
            <EyeIcon className="size-3.5" />
          )
        }
        className="size-7 rounded-md pointer-coarse:size-11"
      />
    </span>
  );
}

/**
 * The photo's layers with their names, newest on top, the photo at the
 * bottom. A right-click offers what the layer keys do. Only the rows near
 * the screen are mounted (`useRowWindow`), so thousands of layers list at
 * once. A phone has them behind `LayersButton`.
 */
export function LayerStack({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const rows = stackRows(photo, results);
  const shown = useRowWindow({
    count: rows.length,
    size: ROW,
    gap: ROW_GAP,
    keep: rows.findIndex((row) => row.selected),
  });
  const choose = (row: (typeof rows)[number]) => chooseRow(photo, row);

  return (
    <nav
      aria-label={t('Layers')}
      className={cn(
        '@container/layers flex max-h-full flex-col overflow-hidden',
        className,
      )}
    >
      <div className="min-h-11 flex-1 overflow-y-auto p-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        <ol
          ref={shown.ref}
          className="relative shrink-0"
          style={{ height: shown.length }}
        >
          {shown.rows.map(({ index, offset }) => {
            const row = rows[index];
            if (!row) return null;
            // Only the rows near the screen are there: each in its place.
            const place = {
              'aria-setsize': rows.length,
              'aria-posinset': index + 1,
              className: 'absolute inset-x-0 top-0',
              style: { transform: `translateY(${offset}px)` },
            };
            const name = t(row.name);
            const hidden = row.hide && !row.hide.enabled;
            const mask = maskOfRow(photo, row);
            const item = (
              <div
                aria-current={row.selected || undefined}
                data-depth={row.depth || undefined}
                className={cn(
                  'group/row relative flex h-11 items-center gap-2 rounded-lg px-1 text-(length:--text-ui) text-muted-foreground',
                  'hover:bg-accent aria-current:bg-accent aria-current:text-foreground',
                  // A layer in a layer sits in under it.
                  INDENT[Math.min(row.depth, INDENT.length - 1)],
                )}
              >
                <button
                  type="button"
                  onClick={() => choose(row)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {/* As large a place with a mask as without: the name stays. */}
                  <span className="relative size-9 shrink-0">
                    <span
                      className={cn(
                        'absolute top-0 left-0 overflow-hidden bg-checkerboard',
                        mask ? 'size-7 rounded-sm' : 'size-9 rounded-md',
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
                  </span>
                  <span
                    className={cn(
                      // A name a person gave is as long as they like: it
                      // wraps in the row and scrolls there past two lines.
                      'max-h-9 min-w-0 flex-1 overflow-y-auto py-0.5 leading-4 [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
                      hidden && 'line-through opacity-60',
                      row.grayed && 'opacity-60',
                    )}
                  >
                    {name}
                    {row.grayed ? (
                      <span className="block text-2xs whitespace-nowrap">
                        {t('Off in black & white')}
                      </span>
                    ) : null}
                  </span>
                </button>
                {mask ? (
                  // Over the corner of its layer's, into the room before the
                  // name; for a finger, all of the place opens it.
                  <RowMask
                    photo={photo}
                    row={row}
                    mask={mask}
                    pictureClassName="size-6"
                    className="absolute start-6 top-4 size-6 rounded-sm pointer-coarse:start-0 pointer-coarse:top-0 pointer-coarse:h-11 pointer-coarse:w-12.5 pointer-coarse:place-content-end pointer-coarse:pr-0.5 pointer-coarse:pb-1"
                  />
                ) : null}
                <OnlyMark photo={photo} row={row} />
                {/* Over the thumbnail's corner (36 px in, 4 px from the edge), away from the mask's. */}
                <NotDrawnMark
                  photoId={photo.id}
                  row={row}
                  onOpen={() => choose(row)}
                  className={
                    mask
                      ? 'start-0 top-0 pointer-coarse:place-items-start'
                      : 'start-6 bottom-0 pointer-coarse:start-0'
                  }
                />
                {row.hide && row.lock ? (
                  // Always there, seen on the selected row: nothing moves.
                  <RowActions
                    photoId={photo.id}
                    row={row}
                    className={cn(ON_ROW, !row.selected && 'invisible')}
                  />
                ) : null}
              </div>
            );
            if (!row.hide || !row.lock) {
              return (
                <li key={row.key} {...place}>
                  {item}
                </li>
              );
            }
            const { hide, lock } = row;
            return (
              <li key={row.key} {...place}>
                <ContextMenu
                  onOpenChange={(next) => {
                    // The menu acts on the selection: the row right-clicked.
                    if (next && !row.selected) choose(row);
                  }}
                >
                  <ContextMenuTrigger render={item} />
                  <ContextMenuContent className="w-max whitespace-nowrap">
                    <ContextMenuItem
                      onClick={() => runLayerAction(photo.id, 'duplicate')}
                    >
                      <CopyIcon />
                      {t('Duplicate')}
                      <ContextMenuShortcut>
                        {keyOf(LAYER_KEYS.duplicate.id)}
                      </ContextMenuShortcut>
                    </ContextMenuItem>
                    <ContextMenuItem
                      onClick={() => runLayerAction(photo.id, 'up')}
                    >
                      <ArrowUpIcon />
                      {t('Bring forward')}
                      <ContextMenuShortcut>
                        {keyOf(LAYER_KEYS.up.id)}
                      </ContextMenuShortcut>
                    </ContextMenuItem>
                    <ContextMenuItem
                      onClick={() => runLayerAction(photo.id, 'down')}
                    >
                      <ArrowDownIcon />
                      {t('Send backward')}
                      <ContextMenuShortcut>
                        {keyOf(LAYER_KEYS.down.id)}
                      </ContextMenuShortcut>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      onClick={() => toggleHidden(photo.id, hide)}
                    >
                      {hide.enabled ? <EyeOffIcon /> : <EyeIcon />}
                      {hide.enabled ? t('Hide') : t('Show')}
                    </ContextMenuItem>
                    <ContextMenuItem
                      onClick={() =>
                        usePhotoStore
                          .getState()
                          .toggleLock(photo.id, lock.target)
                      }
                    >
                      {lock.locked ? <LockOpenIcon /> : <LockIcon />}
                      {lock.locked ? t('Unlock') : t('Lock')}
                      <ContextMenuShortcut>
                        {keyOf(LAYER_KEYS.lock.id)}
                      </ContextMenuShortcut>
                    </ContextMenuItem>
                    <RowMenuExtras photo={photo} row={row} />
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      variant="destructive"
                      onClick={() => runLayerAction(photo.id, 'delete')}
                    >
                      <Trash2Icon />
                      {t('Delete')}
                      <ContextMenuShortcut>
                        {keyOf(LAYER_KEYS.delete.id)}
                      </ContextMenuShortcut>
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              </li>
            );
          })}
        </ol>
      </div>
      <div
        className={cn(
          'flex shrink-0 justify-end border-t px-1.5 py-1 pointer-coarse:py-0',
          UNDER_ROWS,
        )}
      >
        <RowActions photoId={photo.id} row={rows.find((row) => row.selected)} />
      </div>
    </nav>
  );
}
