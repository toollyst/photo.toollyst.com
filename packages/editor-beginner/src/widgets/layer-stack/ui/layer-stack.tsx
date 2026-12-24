'use client';

import {
  cn,
  LAYER_KEYS,
  type Photo,
  runLayerAction,
  useIsPhone,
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
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  Trash2Icon,
} from 'lucide-react';

import { useBeginner } from '../../../shared/model/beginner';
import { GLASS } from '../../../shared/ui/glass';
import { stackRows } from '../lib/stack-rows';
import { chooseRow, toggleHidden } from '../model/rows';
import { LayerStrip } from './layer-strip';
import { NotDrawnMark } from './not-drawn-mark';
import { useRowWindow } from './use-row-window';

/** A row's height (`h-11`) and the room between rows, in px. */
const ROW = 44;
const ROW_GAP = 2;

/** How far a layer in a layer sits in, by how many layers it is in. */
const INDENT = ['', 'ms-3', 'ms-6', 'ms-9'];

/**
 * The photo's layers, floating over the left of the stage: a thumbnail
 * each (56 px), or with their names (264 px: the longest look's name fits
 * beside the row's buttons). Newest on top, the photo at
 * the bottom. A right-click offers what the layer keys do. Only the rows
 * near the screen are mounted (`useRowWindow`), so thousands of layers
 * list at once. On a phone, a strip over the dock (`LayerStrip`); in the
 * column (`column`), its top, always with their names.
 */
export function LayerStack({
  photo,
  column = false,
  className,
}: {
  photo: Photo;
  column?: boolean;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const named = useBeginner((s) => s.stackOpen);
  const open = column || named;
  const setOpen = useBeginner((s) => s.setStackOpen);
  const phone = useIsPhone();
  const rows = stackRows(photo, results);
  const shown = useRowWindow({
    count: phone ? 0 : rows.length,
    size: ROW,
    gap: ROW_GAP,
    keep: rows.findIndex((row) => row.selected),
  });
  if (phone) {
    return <LayerStrip photo={photo} rows={rows} className={className} />;
  }
  const choose = (row: (typeof rows)[number]) => chooseRow(photo, row);

  return (
    <nav
      aria-label={t('Layers')}
      className={cn(
        'flex max-h-full flex-col gap-1 overflow-y-auto p-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        !column && [GLASS, 'rounded-xl', open ? 'w-[264px]' : 'w-14'],
        className,
      )}
    >
      {column ? null : (
        <IconButton
          label={open ? t('Show thumbnails only') : t('Show layer names')}
          onClick={() => setOpen(!open)}
          icon={
            open ? (
              <PanelLeftCloseIcon className="size-4" />
            ) : (
              <PanelLeftOpenIcon className="size-4" />
            )
          }
          className={cn(
            'size-8 shrink-0 rounded-lg',
            open ? 'self-end' : 'self-center',
          )}
        />
      )}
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
          const item = (
            <div
              aria-current={row.selected || undefined}
              data-depth={row.depth || undefined}
              className={cn(
                'group/row relative flex h-11 items-center gap-2 rounded-lg px-1 text-(length:--text-ui) text-muted-foreground',
                'hover:bg-accent aria-current:bg-accent aria-current:text-foreground',
                // A layer in a layer sits in under it.
                open && INDENT[Math.min(row.depth, INDENT.length - 1)],
              )}
            >
              <button
                type="button"
                onClick={() => choose(row)}
                aria-label={open ? undefined : name}
                title={open ? undefined : name}
                className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    'relative size-9 shrink-0 overflow-hidden rounded-md bg-checkerboard',
                    row.selected && 'shadow-[0_0_0_1.5px_var(--brand)]',
                    hidden && 'opacity-40',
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
                {open ? (
                  <span
                    className={cn(
                      'min-w-0 flex-1',
                      // A name a person gave is as long as they like: it
                      // wraps in the row and scrolls there past two lines.
                      column
                        ? 'max-h-full overflow-y-auto leading-tight [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent'
                        : 'whitespace-nowrap',
                      hidden && 'line-through opacity-60',
                    )}
                  >
                    {name}
                  </span>
                ) : null}
              </button>
              {/* Over the thumbnail's corner (36 px in, 4 px from the edge). */}
              <NotDrawnMark
                photoId={photo.id}
                row={row}
                onOpen={() => choose(row)}
                className="start-6 bottom-0 pointer-coarse:start-0"
              />
              {open && row.hide && row.lock ? (
                // Always there, seen on the selected row: nothing moves.
                <span
                  className={cn('flex shrink-0', !row.selected && 'invisible')}
                >
                  <IconButton
                    label={row.lock.locked ? t('Unlock') : t('Lock')}
                    shortcut={keyOf(LAYER_KEYS.lock.id)}
                    onClick={() =>
                      row.lock &&
                      usePhotoStore
                        .getState()
                        .toggleLock(photo.id, row.lock.target)
                    }
                    icon={
                      row.lock.locked ? (
                        <LockIcon className="size-3.5" />
                      ) : (
                        <LockOpenIcon className="size-3.5" />
                      )
                    }
                    className="size-7 rounded-md"
                  />
                  <IconButton
                    label={hidden ? t('Show') : t('Hide')}
                    onClick={() => row.hide && toggleHidden(photo.id, row.hide)}
                    icon={
                      hidden ? (
                        <EyeOffIcon className="size-3.5" />
                      ) : (
                        <EyeIcon className="size-3.5" />
                      )
                    }
                    className="size-7 rounded-md"
                  />
                </span>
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
                  <ContextMenuItem onClick={() => toggleHidden(photo.id, hide)}>
                    {hide.enabled ? <EyeOffIcon /> : <EyeIcon />}
                    {hide.enabled ? t('Hide') : t('Show')}
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() =>
                      usePhotoStore.getState().toggleLock(photo.id, lock.target)
                    }
                  >
                    {lock.locked ? <LockOpenIcon /> : <LockIcon />}
                    {lock.locked ? t('Unlock') : t('Lock')}
                    <ContextMenuShortcut>
                      {keyOf(LAYER_KEYS.lock.id)}
                    </ContextMenuShortcut>
                  </ContextMenuItem>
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
    </nav>
  );
}
