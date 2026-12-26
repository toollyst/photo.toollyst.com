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
import type { ReactNode } from 'react';
import { useRowWindow } from '../../../shared/lib/use-row-window';
import { useColumn } from '../../../shared/model/column';
import {
  HistoryPanel,
  LayersPanel,
  StackTabs,
  StackTabsList,
} from '../../../shared/ui/stack-tabs';
import { type StackRow, stackRows } from '../lib/stack-rows';
import { chooseRow, toggleHidden } from '../model/rows';
import { NotDrawnBadge, NotDrawnReason } from './not-drawn-mark';
import { OnlyMark } from './only-mark';
import { maskOfRow, RowMask } from './row-mask';

/** A row of the sheet (`h-14`) and between rows, in px. */
const SHEET_ROW = 56;
const SHEET_GAP = 2;

function Thumb({ row, className }: { row: StackRow; className?: string }) {
  const hidden = row.hide && !row.hide.enabled;
  return (
    <span
      className={cn(
        'relative size-10 shrink-0 overflow-hidden rounded-lg bg-checkerboard',
        hidden && 'opacity-40',
        className,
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
 * The layers on a phone: the picture of the selected one (the photo while
 * none is), marked when one couldn't be drawn, which opens them all in a
 * sheet with their names, what the selected one can do, and why it isn't
 * drawn; and beside them, what was done to the photo.
 */
export function LayersButton({
  photo,
  history,
}: {
  photo: Photo;
  /** The photo's history, a tab beside its layers. */
  history: ReactNode;
}) {
  const t = useT();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const rows = stackRows(photo, results);
  const open = useColumn((s) => s.stack);
  const at = rows.findIndex((row) => row.selected);
  const selected = rows[at];
  // Only the rows near the screen are mounted.
  const sheet = useRowWindow({
    count: open ? rows.length : 0,
    size: SHEET_ROW,
    gap: SHEET_GAP,
    keep: at,
  });
  const hidden = !!selected?.hide && !selected.hide.enabled;
  const failed = rows.find((row) => row.failed);
  const shown = selected ?? rows.at(-1);
  // On the selected row, as the stack's right-click does: the whole layer.
  const onRow = (then: () => void) => {
    if (selected) chooseRow(photo, selected);
    then();
  };
  const act = (action: Parameters<typeof runLayerAction>[1]) =>
    onRow(() => runLayerAction(photo.id, action));

  return (
    <StackTabs className="contents">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          failed
            ? t('Layers. {layer} couldn’t be drawn', { layer: t(failed.name) })
            : t('Layers')
        }
        title={t('Layers')}
        onClick={() => useColumn.setState({ stack: true })}
        // Square to the finger, corners too: the picture has the ring.
        className="group/layers grid size-11 shrink-0 place-items-center outline-none"
      >
        {shown ? (
          <Thumb
            row={failed ? { ...shown, failed: failed.failed } : shown}
            className="ring-1 ring-foreground/15 group-focus-visible/layers:ring-2 group-focus-visible/layers:ring-ring"
          />
        ) : null}
      </button>
      <PhoneSheet
        title={t('Layers')}
        head={<StackTabsList className="-ms-1.5 flex-1" />}
        open={open}
        onOpenChange={(stack) => useColumn.setState({ stack })}
      >
        <LayersPanel>
          <ol
            ref={sheet.ref}
            className="relative"
            style={{ height: sheet.length }}
          >
            {sheet.rows.map(({ index, offset }) => {
              const row = rows[index];
              if (!row) return null;
              const off = row.hide && !row.hide.enabled;
              const mask = maskOfRow(photo, row);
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
                    // Room for a mask beside every picture: names stay in line.
                    className="flex min-w-0 flex-1 items-center gap-14 self-stretch rounded-lg pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Thumb
                      row={row}
                      className={cn(
                        row.selected && 'shadow-[0_0_0_1.5px_var(--brand)]',
                      )}
                    />
                    <span
                      className={cn(
                        'max-h-full min-w-0 flex-1 overflow-y-auto leading-tight [overflow-wrap:anywhere] scrollbar-thin',
                        off && 'line-through opacity-60',
                      )}
                    >
                      {t(row.name)}
                    </span>
                  </button>
                  <OnlyMark photo={photo} row={row} />
                  {mask ? (
                    <RowMask
                      photo={photo}
                      row={row}
                      mask={mask}
                      onOpened={() => useColumn.setState({ stack: false })}
                      pictureClassName="size-10 rounded-lg"
                      className="absolute start-13 top-1.5 size-11 place-items-center rounded-lg"
                    />
                  ) : null}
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
                    () =>
                      selected.hide && toggleHidden(photo.id, selected.hide),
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
        </LayersPanel>
        <HistoryPanel>{history}</HistoryPanel>
      </PhoneSheet>
    </StackTabs>
  );
}
