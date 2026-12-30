'use client';

import {
  type DataSet,
  type DocumentVariable,
  type SheetLayer,
  sheetLayers,
  type VariableKind,
} from '@photo/doc';
import { cn, type Photo, type Translate, useT } from '@photo/editor';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { inputClass } from '@photo/ui-fields';
import { useVirtualizer } from '@tanstack/react-virtual';
import { TriangleAlertIcon } from 'lucide-react';
import { type KeyboardEvent, useMemo, useRef, useState } from 'react';

import type { Problem, RowProblems } from '../model/problems';
import { linkSheetColumn, writeCell } from '../model/sheet';

/** How wide a row's number and a column are, in px: the same wherever it is scrolled. */
const FIRST = 56;
const WIDE = 176;
const ROW = 36;

/** What a layer's value is called among those a column can go to. */
const valueName = (layer: SheetLayer, kind: VariableKind, t: Translate) =>
  kind === 'visibility'
    ? t('{layer}: shown or not', { layer: t(layer.name) })
    : t(layer.name);

function problemSaid(problem: Problem, t: Translate): string {
  if (typeof problem === 'object') {
    return 'hidden' in problem
      ? t('{count} letters have no room', { count: problem.hidden })
      : t('Letters {percent}% as large as in the design', {
          percent: problem.smaller,
        });
  }
  switch (problem) {
    case 'no-picture':
      return t('No picture is called so: add it, or open it');
    case 'unread':
      return t('Say yes or no');
    case 'no-layer':
      return t('Its layer is gone');
  }
}

/** Where a column goes, over it. */
function ColumnHead({
  photoId,
  column,
  layers,
}: {
  photoId: string;
  column: DocumentVariable;
  layers: readonly SheetLayer[];
}) {
  const t = useT();
  const at = column.layer ? `${column.kind} ${column.layer}` : '';
  return (
    <th
      scope="col"
      data-column-of={column.name}
      className="border-r border-b bg-popover p-2 text-left align-bottom font-normal"
    >
      <span className="block pb-1 text-xs font-medium [overflow-wrap:anywhere]">
        {column.name}
      </span>
      <NativeSelect
        size="sm"
        aria-label={t('Where {column} goes', { column: column.name })}
        value={at}
        onChange={(event) => {
          const [kind, layer] = event.target.value.split(' ');
          linkSheetColumn(
            photoId,
            column.id,
            layer ? { kind: kind as VariableKind, layer } : null,
          );
        }}
        className={cn(
          'w-full [&>select]:text-xs pointer-coarse:[&>select]:h-11!',
          !at && 'text-muted-foreground',
        )}
      >
        <NativeSelectOption value="">{t('No layer')}</NativeSelectOption>
        {layers.flatMap((layer) =>
          layer.kinds.map((each) => (
            <NativeSelectOption
              key={`${each.kind} ${each.layer}`}
              value={`${each.kind} ${each.layer}`}
            >
              {valueName(layer, each.kind, t)}
            </NativeSelectOption>
          )),
        )}
      </NativeSelect>
    </th>
  );
}

/** One cell: what it says, a mark where that won't come out, and its words to change. */
function Cell({
  photoId,
  row,
  column,
  problem,
  on,
  writing,
  onWrite,
}: {
  photoId: string;
  row: DataSet;
  column: DocumentVariable;
  problem?: Problem;
  /** Its row is picked: a press on it writes in it. */
  on: boolean;
  writing: boolean;
  onWrite: (now: boolean) => void;
}) {
  const t = useT();
  const words = String(row.values[column.id] ?? '');
  const said = problem && problemSaid(problem, t);
  if (writing) {
    return (
      <textarea
        // biome-ignore lint/a11y/noAutofocus: asked for by a press on this cell
        autoFocus
        rows={Math.min(5, words.split('\n').length)}
        aria-label={`${column.name}, ${row.name}`}
        defaultValue={words}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => {
          onWrite(false);
          writeCell(photoId, row.id, column.id, event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.value = words;
            event.currentTarget.blur();
          }
        }}
        className={cn(inputClass, 'h-auto w-full resize-none py-1 text-xs')}
      />
    );
  }
  return (
    <button
      type="button"
      data-problem={problem ? true : undefined}
      aria-label={[column.name, words || t('Empty'), said]
        .filter(Boolean)
        .join(', ')}
      title={said}
      onClick={() => on && onWrite(true)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'F2') return;
        event.preventDefault();
        onWrite(true);
      }}
      className={cn(
        'flex min-h-6 w-full items-start gap-1 rounded-sm text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-9',
        !column.layer && 'text-muted-foreground',
      )}
    >
      {problem ? (
        <TriangleAlertIcon className="mt-0.5 size-3 shrink-0 text-warning" />
      ) : null}
      <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
        {words}
      </span>
    </button>
  );
}

/**
 * The sheet: its columns, each going to a layer, and its rows, one picked
 * to look at. Only the rows on the screen are there. ↑ and ↓ pick another;
 * a press on a cell of the one picked, or Enter, writes it anew.
 */
export function SheetRows({
  photo,
  columns,
  rows,
  problems,
  picked,
  onPick,
}: {
  photo: Photo;
  columns: readonly DocumentVariable[];
  rows: readonly DataSet[];
  problems: ReadonlyMap<string, RowProblems>;
  picked: string | null;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const layers = useMemo(() => sheetLayers(photo), [photo]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    getItemKey: (index) => rows[index].id,
    overscan: 6,
  });
  const items = virtualizer.getVirtualItems();
  const [first, last] = [items[0], items[items.length - 1]];
  const before = first?.start ?? 0;
  const after = last ? virtualizer.getTotalSize() - last.end : 0;
  const all = photo.variables?.sets ?? [];
  const numbers = useMemo(
    () => new Map(all.map(({ id }, index) => [id, index + 1])),
    [all],
  );
  const onKeyDown = (event: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!by || writing || (event.target as HTMLElement).closest('select')) {
      return;
    }
    const to = rows.findIndex(({ id }) => id === picked) + by;
    if (!rows[to]) return;
    event.preventDefault();
    onPick(rows[to].id);
    virtualizer.scrollToIndex(to);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: what scrolls, whose rows the arrow keys pick
    <div
      ref={scroller}
      onKeyDown={onKeyDown}
      className="min-h-0 min-w-0 flex-1 overflow-auto border-l scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:border-t max-sm:border-l-0"
    >
      <table
        aria-label={t('The sheet')}
        aria-rowcount={rows.length + 1}
        style={{ width: FIRST + WIDE * columns.length }}
        className="table-fixed border-separate border-spacing-0"
      >
        <colgroup>
          <col style={{ width: FIRST }} />
          {columns.map(({ id }) => (
            <col key={id} style={{ width: WIDE }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-10">
          <tr>
            <th scope="col" className="border-r border-b bg-popover">
              <span className="sr-only">{t('Row')}</span>
            </th>
            {columns.map((column) => (
              <ColumnHead
                key={column.id}
                photoId={photo.id}
                column={column}
                layers={layers}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {before ? (
            <tr>
              <td colSpan={columns.length + 1} style={{ height: before }} />
            </tr>
          ) : null}
          {items.map(({ index, key }) => {
            const row = rows[index];
            const number = numbers.get(row.id) ?? index + 1;
            const its = problems.get(row.id);
            const on = row.id === picked;
            return (
              <tr
                key={key}
                ref={virtualizer.measureElement}
                data-index={index}
                data-row={number}
                aria-rowindex={index + 2}
                onClick={() => onPick(row.id)}
                className={cn('cursor-pointer', on && 'bg-accent')}
              >
                <td className="border-r border-b p-0 align-top">
                  <button
                    type="button"
                    aria-label={t('Look at row {number}', { number })}
                    aria-pressed={on}
                    className="flex min-h-9 w-full items-center justify-center gap-1 text-xs text-muted-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11"
                  >
                    {number}
                  </button>
                </td>
                {columns.map((column) => {
                  const cell = `${row.id} ${column.id}`;
                  return (
                    <td
                      key={column.id}
                      className="border-r border-b px-2 py-1.5 align-top"
                    >
                      <Cell
                        photoId={photo.id}
                        row={row}
                        column={column}
                        problem={its?.get(column.id)}
                        on={on}
                        writing={writing === cell}
                        onWrite={(now) => setWriting(now ? cell : null)}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {after > 0 ? (
            <tr>
              <td colSpan={columns.length + 1} style={{ height: after }} />
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
