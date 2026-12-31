'use client';

import {
  ColorButton,
  cn,
  isTypingTarget,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { type SheetPlace, sheetCell } from '@photo/engine';
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type PointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useFinger } from '../../../shared/lib/use/use-finger';
import {
  type Graph,
  pasteCells,
  putCells,
  putSeriesColor,
} from '../model/sheet';

/** How many more rows and columns are there on each side of what is seen. */
const AROUND = 4;

type Range = { row: [number, number]; column: [number, number] };

const span = (a: number, b: number): [number, number] =>
  a < b ? [a, b] : [b, a];
const rangeOf = (from: SheetPlace, to: SheetPlace): Range => ({
  row: span(from.row, to.row),
  column: span(from.column, to.column),
});
const isIn = ({ row: [r0, r1], column: [c0, c1] }: Range, at: SheetPlace) =>
  at.row >= r0 && at.row <= r1 && at.column >= c0 && at.column <= c1;

const cellId = ({ row, column }: SheetPlace) => `${row}:${column}`;

const STEPS: Readonly<Record<string, SheetPlace>> = {
  ArrowUp: { row: -1, column: 0 },
  ArrowDown: { row: 1, column: 0 },
  ArrowLeft: { row: 0, column: -1 },
  ArrowRight: { row: 0, column: 1 },
};

/** Which of `count` things `size` px each are in sight in `room` px from `from`. */
function inSight(from: number, room: number, size: number, count: number) {
  const first = Math.max(0, Math.floor(from / size) - AROUND);
  const last = Math.min(count, Math.ceil((from + room) / size) + AROUND);
  return Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i);
}

/**
 * A graph's numbers in cells, as a spreadsheet has them: the first row and
 * the first column are names. One more row and column stand empty past the
 * end: what is typed there adds them. Only those in sight are on the page,
 * so thousands of rows scroll as a few do.
 */
export function SheetTable({
  photoId,
  stepId,
  graph,
  at,
  onAt,
  roomy = false,
  className,
}: {
  photoId: string;
  stepId: string;
  graph: Graph;
  /** The cell the hand is on. */
  at: SheetPlace;
  onAt: (place: SheetPlace) => void;
  /** With wider cells, where there is the room. */
  roomy?: boolean;
  className?: string;
}) {
  const t = useT();
  const finger = useFinger();
  const { sheet, colors, per } = graph;
  // A pixel of it is the line under it.
  const high = finger ? 45 : 32;
  const wide = roomy || finger ? 104 : 76;
  const names = roomy ? 140 : 92;
  const rows = sheet.rows.length;
  const columns = sheet.series.length;
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState({
    top: 0,
    left: 0,
    width: 400,
    height: 260,
  });
  /** The other corner of what is picked together. */
  const [far, setFar] = useState<SheetPlace | null>(null);
  /** The hand went to another cell by a key: the focus goes along. */
  const [sent, setSent] = useState(0);
  const dragging = useRef(false);
  /** The hand just came to the cell. */
  const fresh = useRef(false);
  const picked = far ? rangeOf(at, far) : null;
  const many = picked && cellId(at) !== cellId(far as SheetPlace);

  useLayoutEffect(() => {
    const own = box.current;
    if (!own) return;
    const look = () =>
      setSeen({
        top: own.scrollTop,
        left: own.scrollLeft,
        width: own.clientWidth,
        height: own.clientHeight,
      });
    look();
    const observer = new ResizeObserver(look);
    observer.observe(own);
    own.addEventListener('scroll', look, { passive: true });
    return () => {
      observer.disconnect();
      own.removeEventListener('scroll', look);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it is sent there
  useLayoutEffect(() => {
    const own = box.current;
    if (!own || !sent) return;
    const to = far ?? at;
    if (to.row >= 0) {
      const top = to.row * high;
      const room = own.clientHeight - high;
      if (top < own.scrollTop) own.scrollTop = top;
      else if (top + high > own.scrollTop + room) {
        own.scrollTop = top + high - room;
      }
    }
    if (to.column >= 0) {
      const left = to.column * wide;
      const room = own.clientWidth - names;
      if (left < own.scrollLeft) own.scrollLeft = left;
      else if (left + wide > own.scrollLeft + room) {
        own.scrollLeft = left + wide - room;
      }
    }
    if (far) return;
    const cell = own.querySelector<HTMLInputElement>(
      `[data-cell="${cellId(at)}"]`,
    );
    cell?.focus({ preventScroll: true });
    cell?.select();
  }, [sent]);

  const inside = ({ row, column }: SheetPlace): SheetPlace => ({
    row: Math.min(rows, Math.max(-1, row)),
    column: Math.min(columns, Math.max(-1, column)),
  });
  const go = (to: SheetPlace) => {
    const place = inside(to);
    // The corner names nothing.
    if (place.row < 0 && place.column < 0) return;
    setFar(null);
    onAt(place);
    setSent((n) => n + 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    const { key } = event;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && key.toLowerCase() === 'z') {
      // The photo's own undo: a cell is a value of it.
      event.preventDefault();
      event.stopPropagation();
      const store = usePhotoStore.getState();
      if (event.shiftKey) store.redo(photoId);
      else store.undo(photoId);
      return;
    }
    if (!isTypingTarget(event.target) || mod) return;
    const input = event.target as HTMLInputElement;
    const step = STEPS[key];
    if (step && event.shiftKey) {
      const from = far ?? at;
      const whole =
        many ||
        (input.selectionStart === 0 &&
          input.selectionEnd === input.value.length);
      if (!whole) return;
      event.preventDefault();
      setFar(
        inside({ row: from.row + step.row, column: from.column + step.column }),
      );
      setSent((n) => n + 1);
      return;
    }
    if (step) {
      const { selectionStart: from, selectionEnd: to, value } = input;
      const all = from === 0 && to === value.length;
      // Across, only from the cell's edge: in it the caret moves.
      const leaves =
        step.row !== 0 ||
        all ||
        (from === to && from === (step.column < 0 ? 0 : value.length));
      if (!leaves) return;
      event.preventDefault();
      go({ row: at.row + step.row, column: at.column + step.column });
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      go({ row: at.row + (event.shiftKey ? -1 : 1), column: at.column });
      return;
    }
    if (key === 'Tab') {
      const next = at.column + (event.shiftKey ? -1 : 1);
      // Past the row's end, on to what follows the table.
      if (next < (at.row < 0 ? 0 : -1) || next > columns) return;
      event.preventDefault();
      go({ row: at.row, column: next });
      return;
    }
    if (many && (key === 'Backspace' || key === 'Delete')) {
      event.preventDefault();
      clear();
    }
  };

  /** What is picked together, as cells. */
  const block = () => {
    if (!picked) return [];
    const [r0, r1] = picked.row;
    const [c0, c1] = picked.column;
    return Array.from({ length: r1 - r0 + 1 }, (_, r) =>
      Array.from({ length: c1 - c0 + 1 }, (_, c) =>
        r0 + r < 0 && c0 + c < 0
          ? ''
          : sheetCell(sheet, { row: r0 + r, column: c0 + c }),
      ),
    );
  };
  const clear = () => {
    if (!picked) return;
    const place = { row: picked.row[0], column: picked.column[0] };
    // Nothing past the end is made by clearing it.
    const cells = block()
      .slice(0, rows - place.row)
      .map((row) => row.slice(0, columns - place.column).map(() => ''));
    putCells(photoId, stepId, place, cells);
  };
  const onCopy = (event: ClipboardEvent, cut = false) => {
    if (!many) return;
    event.preventDefault();
    event.clipboardData.setData(
      'text/plain',
      block()
        .map((row) => row.join('\t'))
        .join('\n'),
    );
    if (cut) clear();
  };
  const onPaste = (event: ClipboardEvent) => {
    const text = event.clipboardData.getData('text/plain');
    // One word goes in the cell as it does in any field.
    if (!/[\t\n\r]/.test(text.trimEnd())) return;
    event.preventDefault();
    event.stopPropagation();
    const from = picked ? { row: picked.row[0], column: picked.column[0] } : at;
    setFar(null);
    pasteCells(photoId, stepId, from, text);
  };

  const cell = (place: SheetPlace, className?: string) => {
    const id = cellId(place);
    const here = id === cellId(at);
    const { row, column } = place;
    const past = row === rows || column === columns;
    const label =
      row < 0
        ? column === columns
          ? t('Name of a new series')
          : t('Name of series {number}', { number: column + 1 })
        : column < 0
          ? row === rows
            ? t('Name of a new row')
            : t('Name of row {number}', { number: row + 1 })
          : t('Row {row}, series {series}', {
              row: row + 1,
              series: column + 1,
            });
    return (
      <input
        data-cell={id}
        aria-label={label}
        value={sheetCell(sheet, place)}
        placeholder={past && (row < 0 || column < 0) ? '+' : undefined}
        inputMode={row < 0 || column < 0 ? 'text' : 'decimal'}
        autoComplete="off"
        spellCheck={false}
        tabIndex={here ? 0 : -1}
        onChange={({ target }) =>
          putCells(
            photoId,
            stepId,
            place,
            [[target.value]],
            `graph-cell:${stepId}:${id}`,
          )
        }
        onFocus={({ target }) => {
          if (!here) {
            setFar(null);
            onAt(place);
          }
          target.select();
          fresh.current = true;
        }}
        onClick={({ currentTarget }) => {
          // The press that came to it left the caret where it was: all of it is taken instead.
          if (fresh.current && !many) currentTarget.select();
          fresh.current = false;
        }}
        onPointerDown={(event: PointerEvent<HTMLInputElement>) => {
          if (event.shiftKey) {
            event.preventDefault();
            setFar(place);
            return;
          }
          dragging.current = event.pointerType === 'mouse';
          setFar(null);
          window.addEventListener(
            'pointerup',
            () => {
              dragging.current = false;
            },
            { once: true },
          );
        }}
        onPointerEnter={() => {
          if (!dragging.current || here) return;
          window.getSelection()?.removeAllRanges();
          setFar(place);
        }}
        className={cn(
          'size-full min-w-0 rounded-none bg-transparent px-2 text-(length:--text-ui) outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          row >= 0 && column >= 0 && 'text-right tabular-nums',
          many && picked && isIn(picked, place) && 'bg-brand/15',
          className,
        )}
      />
    );
  };

  const shownRows = inSight(seen.top, seen.height - high, high, rows + 1);
  if (at.row >= 0 && !shownRows.includes(at.row)) shownRows.push(at.row);
  const shownColumns = inSight(
    seen.left,
    seen.width - names,
    wide,
    columns + 1,
  );
  if (at.column >= 0 && !shownColumns.includes(at.column)) {
    shownColumns.push(at.column);
  }
  const line = 'border-border/70';

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys are those of the cells in it
    <div
      ref={box}
      data-graph-sheet
      onKeyDown={onKeyDown}
      onCopy={(event) => onCopy(event)}
      onCut={(event) => onCopy(event, true)}
      onPaste={onPaste}
      className={cn(
        'relative overflow-auto overscroll-contain rounded-lg border bg-background scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        line,
        className,
      )}
    >
      <table
        aria-label={t('Graph data')}
        aria-rowcount={rows + 1}
        aria-colcount={columns + 1}
        className="block"
        style={{
          width: names + (columns + 1) * wide,
          height: (rows + 2) * high,
        }}
      >
        <thead className="sticky top-0 z-2 block bg-secondary">
          <tr
            aria-rowindex={1}
            className={cn('relative flex border-b', line)}
            style={{ height: high }}
          >
            <td
              className={cn(
                'sticky left-0 z-1 block shrink-0 border-r bg-secondary p-0',
                line,
              )}
              style={{ width: names }}
            />
            {shownColumns.map((column) => (
              <th
                key={column}
                scope="col"
                aria-colindex={column + 2}
                className={cn(
                  'absolute top-0 flex items-center border-r p-0 font-medium',
                  line,
                )}
                style={{
                  left: names + column * wide,
                  width: wide,
                  height: high,
                }}
              >
                {column < columns && column % per === 0 ? (
                  <ColorButton
                    label={t('Color of series {number}', {
                      number: column / per + 1,
                    })}
                    value={colors[column / per]}
                    onChange={(color) =>
                      putSeriesColor(photoId, stepId, column / per, color)
                    }
                    // A finger's dot is small, what it takes a press on is not.
                    className="relative ml-1.5 size-4 shrink-0 rounded-full after:absolute after:-inset-2 pointer-coarse:size-6 pointer-coarse:after:-inset-2.75"
                  />
                ) : null}
                {cell({ row: -1, column }, 'pl-1.5')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="relative block">
          {shownRows.map((row) => (
            <tr
              key={row}
              aria-rowindex={row + 2}
              className={cn('absolute left-0 flex border-b', line)}
              style={{
                top: row * high,
                height: high,
                width: names + (columns + 1) * wide,
              }}
            >
              <th
                scope="row"
                className={cn(
                  'sticky left-0 z-1 block shrink-0 border-r bg-secondary p-0 text-left font-medium',
                  line,
                )}
                style={{ width: names }}
              >
                {cell({ row, column: -1 })}
              </th>
              {shownColumns.map((column) => (
                <td
                  key={column}
                  aria-colindex={column + 2}
                  className={cn('absolute top-0 block border-r p-0', line)}
                  style={{
                    left: names + column * wide,
                    width: wide,
                    height: high,
                  }}
                >
                  {cell({ row, column })}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
