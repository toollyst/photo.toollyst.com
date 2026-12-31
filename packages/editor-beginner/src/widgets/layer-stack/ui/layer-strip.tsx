'use client';

import {
  cn,
  PhoneSheet,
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
import { type ReactNode, useState } from 'react';

import { useBeginner } from '../../../shared/model/stage/beginner';
import { GLASS } from '../../../shared/ui/glass';
import type { StackRow } from '../lib/stack-rows';
import { chooseRow, toggleHidden } from '../model/rows';
import { NotDrawnBadge, NotDrawnReason } from './not-drawn-mark';
import { useRowWindow } from './use-row-window';

/** A thumbnail of the strip (`size-9` in the 44 px a finger takes), and a row of the sheet (`h-14`) and between rows, in px. */
const THUMB = 44;
const SHEET_ROW = 56;
const SHEET_GAP = 2;

function Thumb({ row, size }: { row: StackRow; size: 'strip' | 'row' }) {
  const hidden = row.hide && !row.hide.enabled;
  return (
    <span
      className={cn(
        'relative shrink-0 overflow-hidden bg-checkerboard',
        size === 'strip' ? 'size-9 rounded-md' : 'size-10 rounded-lg',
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
      {row.failed ? (
        <NotDrawnBadge className="absolute right-0.5 bottom-0.5" />
      ) : null}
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
        'h-11 gap-1.5 rounded-lg px-2 text-(length:--text-ui) whitespace-nowrap',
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
 * first, the photo last, and how many there are. A tap picks one, and on
 * one that couldn't be drawn says why in a sheet too; the layers button
 * opens them all with their names, and what the selected one can do.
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
  // The marked row whose reasons are asked for; as it was when it is drawn after all.
  const [asked, setAsked] = useState<StackRow | null>(null);
  const [asking, setAsking] = useState(false);
  const askedNow = asked && rows.find((row) => row.key === asked.key);
  const told = askedNow?.failed ? askedNow : asked;
  const at = rows.findIndex((row) => row.selected);
  const selected = rows[at];
  // Only the thumbnails and rows near the screen are mounted.
  const strip = useRowWindow({
    count: rows.length,
    size: THUMB,
    gap: 0,
    keep: at,
    horizontal: true,
  });
  const sheet = useRowWindow({
    count: open ? rows.length : 0,
    size: SHEET_ROW,
    gap: SHEET_GAP,
    keep: at,
  });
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
          'flex h-12 items-center gap-1.5 rounded-xl px-1.5',
          className,
        )}
      >
        <IconButton
          label={t('Show layer names')}
          onClick={() => setOpen(true)}
          icon={<LayersIcon className="size-[17px]" />}
          className="size-9 shrink-0 rounded-lg text-muted-foreground"
        />
        <span aria-hidden="true" className="h-[22px] w-px shrink-0 bg-border" />
        <ol
          ref={strip.ref}
          className="relative h-11 min-w-0 flex-1 overflow-x-auto scrollbar-none"
        >
          <li aria-hidden="true" style={{ width: strip.length }} />
          {strip.rows.map(({ index, offset }) => {
            const row = rows[index];
            if (!row) return null;
            return (
              <li
                key={row.key}
                aria-setsize={rows.length}
                aria-posinset={index + 1}
                className={cn(
                  'absolute top-0 left-0',
                  // A finger on the edge between two takes the one with something to say.
                  row.failed && 'z-1',
                )}
                style={{ transform: `translateX(${offset}px)` }}
              >
                <button
                  type="button"
                  aria-label={
                    row.failed
                      ? t('{layer} couldn’t be drawn: see why', {
                          layer: t(row.name),
                        })
                      : t(row.name)
                  }
                  aria-current={row.selected || undefined}
                  title={t(row.name)}
                  onClick={() => {
                    chooseRow(photo, row);
                    if (!row.failed) return;
                    setAsked(row);
                    setAsking(true);
                  }}
                  className="grid size-11 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <Thumb row={row} size="strip" />
                </button>
              </li>
            );
          })}
        </ol>
        <span className="shrink-0 pr-1.5 font-mono text-2xs text-faint tabular-nums">
          {rows.length}
        </span>
      </nav>
      <PhoneSheet
        title={told ? t(told.name) : ''}
        open={asking && !!askedNow?.failed}
        onOpenChange={setAsking}
      >
        {told?.failed ? (
          <NotDrawnReason photoId={photo.id} why={told.failed} />
        ) : null}
      </PhoneSheet>
      <PhoneSheet title={t('Layers')} open={open} onOpenChange={setOpen}>
        <ol
          ref={sheet.ref}
          className="relative"
          style={{ height: sheet.length }}
        >
          {sheet.rows.map(({ index, offset }) => {
            const row = rows[index];
            if (!row) return null;
            const off = row.hide && !row.hide.enabled;
            return (
              <li
                key={row.key}
                aria-current={row.selected || undefined}
                aria-setsize={rows.length}
                aria-posinset={index + 1}
                style={{ transform: `translateY(${offset}px)` }}
                className="absolute inset-x-0 top-0 flex h-14 items-center gap-1 rounded-(--radius-sheet-row) pr-1 text-sm text-muted-foreground aria-current:bg-accent aria-current:text-foreground"
              >
                <button
                  type="button"
                  onClick={() => chooseRow(photo, row)}
                  className="flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-lg pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        {selected?.failed ? (
          <div className="mt-3 rounded-xl bg-accent p-3">
            <NotDrawnReason photoId={photo.id} why={selected.failed} />
          </div>
        ) : null}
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
