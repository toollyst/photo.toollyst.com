'use client';

import {
  cn,
  LAYER_KEYS,
  momentOf,
  type Photo,
  projectMaking,
  runLayerAction,
  showMoment,
  usePhotoStore,
  useReplayStore,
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
import { type StackRow, stackRows } from '../lib/stack-rows';

function toggleHidden(photoId: string, hide: NonNullable<StackRow['hide']>) {
  const store = usePhotoStore.getState();
  if (hide.groupId) store.toggleGroup(photoId, hide.groupId);
  else if (hide.index !== undefined) store.toggleStep(photoId, hide.index);
}

/**
 * The photo's layers, floating over the left of the stage: a thumbnail
 * each (56 px), or with their names (264 px: the longest look's name fits
 * beside the row's buttons). Newest on top, the photo at
 * the bottom. A right-click offers what the layer keys do.
 */
export function LayerStack({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const open = useBeginner((s) => s.stackOpen);
  const setOpen = useBeginner((s) => s.setStackOpen);
  const rows = stackRows(photo, results);
  const replaying = useReplayStore((s) => s.photoId === photo.id);
  const choose = (row: StackRow) => {
    // A sample being replayed: the photo as it was when the layer came in.
    const making = replaying ? projectMaking(photo.id) : null;
    const { select } = row;
    if (making && (select.kind === 'step' || select.kind === 'group')) {
      const at = momentOf(
        making,
        select.kind === 'step'
          ? { stepId: select.stepId }
          : { groupId: select.groupId },
      );
      if (at >= 0) return showMoment(at);
    }
    usePhotoStore.getState().select(photo.id, select);
  };

  return (
    <nav
      aria-label={t('Layers')}
      className={cn(
        GLASS,
        'flex max-h-full flex-col gap-1 overflow-y-auto rounded-[14px] p-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        open ? 'w-[264px]' : 'w-14',
        className,
      )}
    >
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
          'size-8 shrink-0 rounded-[10px]',
          open ? 'self-end' : 'self-center',
        )}
      />
      <ol className="grid grid-cols-1 gap-0.5">
        {rows.map((row) => {
          const name = t(row.name);
          const hidden = row.hide && !row.hide.enabled;
          const item = (
            <div
              aria-current={row.selected || undefined}
              className={cn(
                'group/row flex h-11 items-center gap-2 rounded-[10px] px-1 text-[13px] text-muted-foreground',
                'hover:bg-accent aria-current:bg-accent aria-current:text-foreground',
              )}
            >
              <button
                type="button"
                onClick={() => choose(row)}
                aria-label={open ? undefined : name}
                title={open ? undefined : name}
                className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-[8px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    'relative size-9 shrink-0 overflow-hidden rounded-[7px] bg-checkerboard',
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
                      'min-w-0 flex-1 whitespace-nowrap',
                      hidden && 'line-through opacity-60',
                    )}
                  >
                    {name}
                  </span>
                ) : null}
              </button>
              {open && row.hide && row.lock ? (
                // Always there, seen on the selected row: nothing moves.
                <span
                  className={cn('flex shrink-0', !row.selected && 'invisible')}
                >
                  <IconButton
                    label={row.lock.locked ? t('Unlock') : t('Lock')}
                    shortcut={LAYER_KEYS.lock}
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
                    className="size-7 rounded-[8px]"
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
                    className="size-7 rounded-[8px]"
                  />
                </span>
              ) : null}
            </div>
          );
          if (!row.hide || !row.lock) return <li key={row.key}>{item}</li>;
          const { hide, lock } = row;
          return (
            <li key={row.key}>
              <ContextMenu
                onOpenChange={(next) => {
                  // The menu acts on the selection: the row right-clicked.
                  if (next && !row.selected) choose(row);
                }}
              >
                <ContextMenuTrigger render={item} />
                <ContextMenuContent className="w-[190px]">
                  <ContextMenuItem
                    onClick={() => runLayerAction(photo.id, 'duplicate')}
                  >
                    <CopyIcon />
                    {t('Duplicate')}
                    <ContextMenuShortcut>
                      {LAYER_KEYS.duplicate}
                    </ContextMenuShortcut>
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => runLayerAction(photo.id, 'up')}
                  >
                    <ArrowUpIcon />
                    {t('Bring forward')}
                    <ContextMenuShortcut>{LAYER_KEYS.up}</ContextMenuShortcut>
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => runLayerAction(photo.id, 'down')}
                  >
                    <ArrowDownIcon />
                    {t('Send backward')}
                    <ContextMenuShortcut>{LAYER_KEYS.down}</ContextMenuShortcut>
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
                    <ContextMenuShortcut>{LAYER_KEYS.lock}</ContextMenuShortcut>
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    variant="destructive"
                    onClick={() => runLayerAction(photo.id, 'delete')}
                  >
                    <Trash2Icon />
                    {t('Delete')}
                    <ContextMenuShortcut>
                      {LAYER_KEYS.delete}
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
