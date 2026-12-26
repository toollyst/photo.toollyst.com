'use client';

import {
  defaultRangeExtractor,
  type Range,
  useVirtualizer,
} from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';

/** What a list scrolls in: the nearest box round it that does. */
function scrollerOf(list: HTMLElement | null): HTMLElement | null {
  let at = list?.parentElement ?? null;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) {
    at = at.parentElement;
  }
  return at;
}

/**
 * The rows of a list (of layers, of the history) that can be seen, and a few
 * around them: a document of thousands of layers mounts a few dozen rows,
 * not all of them. Rows are `size` px each with `gap` between, laid one
 * after another from the list's start. The row at `keep` (the selected
 * layer) stays mounted wherever it is, so its focus and its menu stay with
 * it.
 *
 * Give the list `ref`, a positioned box `length` px long, and each row
 * `offset` px from its start. Rows that may be taller than `size` (a long
 * name wraps) have `row` as their ref and `data-index`: they are measured
 * as they come, known again by `keyOf`.
 */
export function useRowWindow({
  count,
  size,
  gap,
  keep,
  keyOf,
  around = 8,
}: {
  count: number;
  size: number;
  gap: number;
  keep: number;
  keyOf?: (index: number) => string;
  /** How many more are there on each side of what is seen. */
  around?: number;
}) {
  // The virtualizer changes in place: nothing it gives may be memoized.
  'use no memo';
  const [list, setList] = useState<HTMLElement | null>(null);
  const scroller = useMemo(() => scrollerOf(list), [list]);
  // Where the list starts in what scrolls it: under the buttons above it.
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => {
    if (!list || !scroller) return;
    const at =
      list.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    if (Math.abs(at - margin) > 0.5) setMargin(at);
  });
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      if (keep < 0 || keep >= range.count || indexes.includes(keep)) {
        return indexes;
      }
      return [...indexes, keep].sort((a, b) => a - b);
    },
    [keep],
  );
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scroller,
    estimateSize: () => size,
    gap,
    scrollMargin: margin,
    overscan: around,
    rangeExtractor,
    ...(keyOf ? { getItemKey: keyOf } : {}),
  });
  /** Scrolls a row into sight, when it isn't. */
  const show = useCallback(
    (index: number) => {
      if (scroller) virtualizer.scrollToIndex(index, { align: 'auto' });
    },
    [virtualizer, scroller],
  );
  return {
    ref: setList,
    show,
    row: virtualizer.measureElement,
    length: virtualizer.getTotalSize(),
    rows: virtualizer.getVirtualItems().map((row) => ({
      index: row.index,
      offset: row.start - margin,
    })),
  };
}
