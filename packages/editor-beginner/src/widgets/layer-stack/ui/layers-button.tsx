'use client';

import { cn, PhoneSheet, type Photo, useT } from '@photo/editor';
import { Image } from '@photo/editor/host';
import type { ReactNode } from 'react';
import { useStillResults } from '../../../shared/lib/use/use-still';
import { useColumn } from '../../../shared/model/column';
import { LayerSheetRows } from '../../../shared/ui/more-menu';
import {
  HistoryPanel,
  LayersPanel,
  StackTabs,
  StackTabsList,
} from '../../../shared/ui/stack-tabs';
import {
  isSelected,
  photoRow,
  rowsOf,
  type StackRow,
  selectedIds,
} from '../lib/stack-rows';
import { FindBar } from './find-bar';
import { LayerBar } from './layer-bar';
import { LayerList, useListed } from './layer-list';
import { ListButtons } from './list-buttons';
import { NotDrawnBadge, NotDrawnReason } from './not-drawn-mark';

function Thumb({ row, className }: { row: StackRow; className?: string }) {
  const hidden = row.shown === false;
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
  const results = useStillResults(photo.id);
  const { rows, finding, picked } = useListed(photo);
  const open = useColumn((s) => s.stack);
  const detail = rowsOf(photo, results, picked);
  const ids = selectedIds(photo, picked);
  const at = rows.find(({ node }) => isSelected(node, ids));
  const selected = at && detail(at);
  const failing = Object.keys(results?.undrawn ?? {}).length
    ? rows.map(detail).find((row) => row.failed)
    : undefined;
  const shown = selected ?? photoRow(photo, picked);

  return (
    <StackTabs className="contents">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          failing
            ? t('Layers. {layer} couldn’t be drawn', { layer: t(failing.name) })
            : t('Layers')
        }
        title={t('Layers')}
        onClick={() => useColumn.setState({ stack: true })}
        // Square to the finger, corners too: the picture has the ring.
        className="group/layers grid size-11 shrink-0 place-items-center outline-none"
      >
        <Thumb
          row={failing ? { ...shown, failed: failing.failed } : shown}
          className="ring-1 ring-foreground/15 group-focus-visible/layers:ring-2 group-focus-visible/layers:ring-ring"
        />
      </button>
      <PhoneSheet
        title={t('Layers')}
        head={
          <>
            <StackTabsList className="-ms-1.5 flex-1" />
            <ListButtons sheet />
          </>
        }
        open={open}
        onOpenChange={(stack) => useColumn.setState({ stack })}
      >
        <LayersPanel>
          {finding ? <FindBar photo={photo} found={rows} /> : null}
          {open ? (
            <div className="@container/layers">
              <LayerList
                photo={photo}
                size="sheet"
                onMaskOpened={() => useColumn.setState({ stack: false })}
              />
            </div>
          ) : null}
          {selected?.failed ? (
            <div className="mt-3 rounded-xl bg-accent p-3">
              <NotDrawnReason photoId={photo.id} why={selected.failed} />
            </div>
          ) : null}
          {selected && selected.select?.kind !== 'source' ? (
            <>
              <LayerBar photo={photo} picked={picked} className="mt-2" />
              <div className="mt-2">
                <LayerSheetRows photo={photo} />
              </div>
            </>
          ) : null}
        </LayersPanel>
        <HistoryPanel>{history}</HistoryPanel>
      </PhoneSheet>
    </StackTabs>
  );
}
