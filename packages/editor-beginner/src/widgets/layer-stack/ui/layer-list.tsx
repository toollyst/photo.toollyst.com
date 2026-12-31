'use client';

import { listedAs, onlyBelow } from '@photo/doc';
import {
  type ListedLayer,
  layerTreeOf,
  listedRows,
  type Photo,
  useOpenedRuns,
  usePicked,
  useT,
} from '@photo/editor';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import {
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  ListChecksIcon,
} from 'lucide-react';
import type { PointerEvent } from 'react';
import { useEffect, useRef } from 'react';

import { switchOnly } from '../../../features/only-below';
import { useManyPicked } from '../../../shared/lib/use/use-many';
import { useRowWindow } from '../../../shared/lib/use/use-row-window';
import { useStillResults } from '../../../shared/lib/use/use-still';
import { selectedLayers } from '../../../shared/model/layer-actions';
import { useLayerList } from '../../../shared/model/layer-list';
import { LayerMenuItems, RIGHT_CLICK } from '../../../shared/ui/more-menu';
import {
  isSelected,
  photoRow,
  rowsOf,
  type StackRow,
  selectedIds,
} from '../lib/stack-rows';
import { asksFor, foundLayers, useFinding } from '../model/find';
import {
  actsOn,
  addRow,
  chooseRow,
  pickRows,
  pickTo,
  startFrom,
  toggleRow,
  toggleShown,
} from '../model/rows';
import { DragGhost, DropLine, DropWays } from './drag-over';
import { type ListSize, ROW, ROW_GAP, Row } from './row';
import { RowMenuExtras } from './row-menu-extras';
import { useRowDrag } from './use-row-drag';

const isMac = () => /mac|iphone|ipad/i.test(navigator.platform);

/** How near the edge between two rows a press with ⌥ is on it, px. */
const EDGE = 9;

/**
 * The rows there are to see: what is found, when anything is looked for,
 * else every layer as it is folded; and what is picked together.
 */
export function useListed(photo: Photo) {
  const t = useT();
  const opened = useOpenedRuns(photo.id);
  const asked = useFinding();
  const asking = asksFor(asked);
  const rows: ListedLayer[] = asking
    ? foundLayers(layerTreeOf(photo), asked, t)
    : listedRows(photo, opened);
  const many = useManyPicked(photo.id);
  const ids = usePicked((s) => s.ids);
  return { rows, asking, finding: asked.open, picked: many ? ids : null };
}

/** What the menu of a run of layers offers: it has no name nor place of its own. */
function RunMenu({ photo, row }: { photo: Photo; row: StackRow }) {
  const t = useT();
  return (
    <>
      <ContextMenuItem onClick={() => toggleRow(photo.id, row, false)}>
        <ChevronRightIcon />
        {row.open ? t('Fold') : t('Open')}
      </ContextMenuItem>
      <ContextMenuItem
        onClick={() =>
          row.node &&
          pickRows(
            photo,
            row.node.inside.map((node) => ({ node, depth: 0 })),
          )
        }
      >
        <ListChecksIcon />
        {t('Pick all of them')}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => toggleShown(photo.id, row.ids)}>
        {row.shown ? <EyeOffIcon /> : <EyeIcon />}
        {row.shown ? t('Hide') : t('Show')}
      </ContextMenuItem>
    </>
  );
}

/**
 * The photo's layers, newest on top and the photo at the bottom, what is in
 * a layer listed under it. A press picks one, ⇧ all to it and ⌘ one more;
 * dragged, rows go elsewhere in the list; ⌥ between two rows keeps the
 * upper only inside the lower. A right-click offers all that can be done.
 * Only the rows near the screen are mounted (`useRowWindow`), so thousands
 * of layers list at once.
 */
export function LayerList({
  photo,
  size,
  onMaskOpened,
}: {
  photo: Photo;
  size: ListSize;
  onMaskOpened?: () => void;
}) {
  const results = useStillResults(photo.id);
  const { naming, several } = useLayerList();
  const { rows, asking, picked } = useListed(photo);
  const list = useRef<HTMLOListElement>(null);
  const pitch = ROW[size] + ROW_GAP;
  const selected = selectedIds(photo, picked);
  const count = rows.length + (asking ? 0 : 1);
  const at = rows.findIndex(({ node }) => isSelected(node, selected));
  const shown = useRowWindow({
    count,
    size: ROW[size],
    gap: ROW_GAP,
    keep: at < 0 && selected.has('source') ? rows.length : at,
  });
  const { show } = shown;
  // Another layer selected, on the photo or by a key: its row comes into sight.
  const chosen = naming ?? (at < 0 ? null : (rows[at]?.node.id ?? null));
  // biome-ignore lint/correctness/useExhaustiveDependencies: as it is chosen, not as rows move over it
  useEffect(() => {
    if (chosen !== null && at >= 0) show(at);
  }, [chosen, show]);
  const detail = rowsOf(photo, results, picked);
  const { drag, ghost, start, wasDrag } = useRowDrag({
    photo,
    rows,
    list: () => list.current,
    pitch,
  });
  const drop = drag?.drop ?? null;

  /** ⌥ on the edge over the row under another: that other is only inside it, or no more. */
  const onEdge = (event: PointerEvent<HTMLElement>, index: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    const from = event.clientY - box.top;
    const upper =
      from < EDGE ? index - 1 : from > box.height - EDGE ? index : -1;
    const node = rows[upper]?.node;
    if (!node || node.gathers) return false;
    const id = node.step?.id ?? node.id;
    const only = onlyBelow(photo, listedAs(photo, id));
    if (!only || only.held) return false;
    event.preventDefault();
    switchOnly(photo.id, node.id, { on: !only.on });
    return true;
  };

  return (
    <ol
      ref={(element) => {
        list.current = element;
        shown.ref(element);
      }}
      data-layer-list
      className="relative shrink-0"
      style={{ height: shown.length }}
    >
      {shown.rows.map(({ index, offset }) => {
        const listed = rows[index];
        const row = listed
          ? detail(listed)
          : index === rows.length && !asking
            ? photoRow(photo, picked)
            : null;
        if (!row) return null;
        // Only the rows near the screen are there: each in its place.
        const place = {
          'aria-setsize': count,
          'aria-posinset': index + 1,
          className: 'absolute inset-x-0 top-0',
          style: { transform: `translateY(${offset}px)` },
        };
        const item = (
          <Row
            photo={photo}
            row={row}
            size={size}
            naming={naming === row.key}
            over={drop?.kind === 'in' && drop.key === row.key}
            gone={!!drag?.moving.has(row.key)}
            onMaskOpened={onMaskOpened}
            onOpen={() => chooseRow(photo, row)}
            onPress={(event) => {
              if (wasDrag()) return;
              if (listed && event.shiftKey) return pickTo(photo, rows, row);
              if (
                listed &&
                (event.metaKey || (event.ctrlKey && !isMac()) || several)
              ) {
                return addRow(photo, row, picked);
              }
              if (row.node?.gathers) {
                return void toggleRow(photo.id, row, event.altKey);
              }
              startFrom(photo.id, row.key);
              chooseRow(photo, row);
            }}
            onDown={(event) => {
              if (!listed || asking || event.pointerType === 'touch') return;
              if (event.altKey && onEdge(event, index)) return;
              start(event, listed, actsOn(row, picked));
            }}
            onGrip={(event) => {
              if (!listed || asking) return;
              event.preventDefault();
              start(event, listed, actsOn(row, picked));
            }}
          />
        );
        if (!listed) {
          return (
            <li key={row.key} {...place}>
              {item}
            </li>
          );
        }
        return (
          <li key={row.key} {...place}>
            <ContextMenu
              onOpenChange={(next) => {
                // The menu acts on the selection: the row right-clicked.
                if (next && !row.selected) chooseRow(photo, row);
              }}
            >
              <ContextMenuTrigger render={item} />
              <ContextMenuContent className="w-max whitespace-nowrap">
                {row.node?.gathers ? (
                  <RunMenu photo={photo} row={row} />
                ) : (
                  <LayerMenuItems
                    photo={photo}
                    ids={selectedLayers(photo, row.selected ? picked : null)}
                    parts={RIGHT_CLICK}
                    extras={
                      picked ? null : <RowMenuExtras photo={photo} row={row} />
                    }
                  />
                )}
              </ContextMenuContent>
            </ContextMenu>
            {drop?.kind === 'on' && drop.key === row.key ? (
              <DropWays drop={drop} />
            ) : null}
          </li>
        );
      })}
      {drop?.kind === 'line' ? (
        <DropLine drop={drop} pitch={pitch} gap={ROW_GAP} />
      ) : null}
      {drag ? (
        <DragGhost
          ref={ghost}
          row={detail(drag.row)}
          count={drag.ids.length}
          copy={drag.copy}
        />
      ) : null}
    </ol>
  );
}
