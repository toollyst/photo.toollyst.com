'use client';

import {
  cn,
  type Photo,
  runLayerAction,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  LayersIcon,
  LockIcon,
  LockOpenIcon,
  Trash2Icon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { useBeginner } from '../../../shared/model/beginner';
import { GLASS } from '../../../shared/ui/glass';
import { PhoneSheet } from '../../../shared/ui/phone-sheet';
import type { StackRow } from '../lib/stack-rows';
import { chooseRow, toggleHidden } from '../model/rows';

function Thumb({ row, size }: { row: StackRow; size: 'strip' | 'row' }) {
  const hidden = row.hide && !row.hide.enabled;
  return (
    <span
      className={cn(
        'relative shrink-0 overflow-hidden bg-checkerboard',
        size === 'strip' ? 'size-9 rounded-[8px]' : 'size-10 rounded-[9px]',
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
  );
}

/** One of the selected layer's actions, a button wide enough for a finger. */
function Action({
  icon,
  label,
  destructive,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-11 gap-1.5 rounded-[10px] px-2 text-[13px] whitespace-nowrap',
        destructive && 'text-destructive',
      )}
    >
      {icon}
      {label}
    </Button>
  );
}

/**
 * The layers on a phone: a strip of thumbnails over the dock, newest
 * first, the photo last, and how many there are. A tap picks one; the
 * layers button opens them all with their names, and what the selected one
 * can do, in a sheet from the bottom.
 */
export function LayerStrip({
  photo,
  rows,
  className,
}: {
  photo: Photo;
  rows: StackRow[];
  className?: string;
}) {
  const t = useT();
  const open = useBeginner((s) => s.stackOpen);
  const setOpen = useBeginner((s) => s.setStackOpen);
  const selected = rows.find((row) => row.selected);
  const hidden = !!selected?.hide && !selected.hide.enabled;
  // On the selected row, as the stack's right-click does: the whole layer.
  const onRow = (then: () => void) => {
    if (selected) chooseRow(photo, selected);
    then();
  };
  const act = (action: Parameters<typeof runLayerAction>[1]) =>
    onRow(() => runLayerAction(photo.id, action));

  return (
    <>
      <nav
        aria-label={t('Layers')}
        className={cn(
          GLASS,
          'flex h-12 items-center gap-1.5 rounded-[14px] px-1.5',
          className,
        )}
      >
        <IconButton
          label={t('Show layer names')}
          onClick={() => setOpen(true)}
          icon={<LayersIcon className="size-[17px]" />}
          className="size-9 shrink-0 rounded-[9px] text-muted-foreground"
        />
        <span aria-hidden="true" className="h-[22px] w-px shrink-0 bg-border" />
        <ol className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto scrollbar-none">
          {rows.map((row) => (
            <li key={row.key} className="shrink-0">
              <button
                type="button"
                aria-label={t(row.name)}
                aria-current={row.selected || undefined}
                title={t(row.name)}
                onClick={() => chooseRow(photo, row)}
                className="flex rounded-[8px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Thumb row={row} size="strip" />
              </button>
            </li>
          ))}
        </ol>
        <span className="shrink-0 pr-1.5 font-mono text-[11px] text-faint tabular-nums">
          {rows.length}
        </span>
      </nav>
      <PhoneSheet title={t('Layers')} open={open} onOpenChange={setOpen}>
        <ol className="grid grid-cols-1 gap-0.5">
          {rows.map((row) => {
            const off = row.hide && !row.hide.enabled;
            return (
              <li
                key={row.key}
                aria-current={row.selected || undefined}
                className="flex h-14 items-center gap-1 rounded-[12px] pr-1 text-sm text-muted-foreground aria-current:bg-accent aria-current:text-foreground"
              >
                <button
                  type="button"
                  onClick={() => chooseRow(photo, row)}
                  className="flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-[10px] pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Thumb row={row} size="row" />
                  <span
                    className={cn(
                      'min-w-0 flex-1 whitespace-nowrap',
                      off && 'line-through opacity-60',
                    )}
                  >
                    {t(row.name)}
                  </span>
                </button>
                {row.lock?.locked ? (
                  <LockIcon
                    aria-label={t('Lock')}
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
        {selected?.hide && selected.lock ? (
          <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
            <Action
              icon={<CopyIcon />}
              label={t('Duplicate')}
              onClick={() => act('duplicate')}
            />
            <Action
              icon={<ArrowUpIcon />}
              label={t('Bring forward')}
              onClick={() => act('up')}
            />
            <Action
              icon={<ArrowDownIcon />}
              label={t('Send backward')}
              onClick={() => act('down')}
            />
            <Action
              icon={hidden ? <EyeIcon /> : <EyeOffIcon />}
              label={hidden ? t('Show') : t('Hide')}
              onClick={() =>
                onRow(
                  () => selected.hide && toggleHidden(photo.id, selected.hide),
                )
              }
            />
            <Action
              icon={selected.lock.locked ? <LockOpenIcon /> : <LockIcon />}
              label={selected.lock.locked ? t('Unlock') : t('Lock')}
              onClick={() =>
                selected.lock &&
                usePhotoStore
                  .getState()
                  .toggleLock(photo.id, selected.lock.target)
              }
            />
            <Action
              icon={<Trash2Icon />}
              label={t('Delete')}
              destructive
              onClick={() => act('delete')}
            />
          </div>
        ) : null}
      </PhoneSheet>
    </>
  );
}
