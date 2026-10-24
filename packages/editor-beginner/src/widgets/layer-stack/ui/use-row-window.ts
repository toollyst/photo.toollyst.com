'use client';

import {
  defaultRangeExtractor,
  type Range,
  useVirtualizer,
} from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useState } from 'react';

/**
 * The rows of a list of layers that can be seen, and a few around them: a
 * document of thousands of layers mounts a few dozen rows, not all of them.
 * Rows are `size` px each with `gap` between, laid one after another from
 * the list's start. The list scrolls in its parent, or itself when
 * `horizontal`. The row at `keep` (the selected layer) stays mounted
 * wherever it is, so its focus and its menu stay with it.
 *
 * Give the list `ref`, a positioned box `length` px long, and each row
 * `offset` px from its start.
 */
export function useRowWindow({
  count,
  size,
  gap,
  keep,
  horizontal = false,
}: {
  count: number;
  size: number;
  gap: number;
  keep: number;
  horizontal?: boolean;
}) {
  // The virtualizer changes in place: nothing it gives may be memoized.
  'use no memo';
  const [list, setList] = useState<HTMLElement | null>(null);
  const scroller = horizontal ? list : (list?.parentElement ?? null);
  // Where the list starts in what scrolls it: under the buttons above it.
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => {
    if (!list || !scroller || horizontal) return;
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
    horizontal,
    getScrollElement: () => scroller,
    estimateSize: () => size,
    gap,
    scrollMargin: margin,
    overscan: 8,
    rangeExtractor,
  });
  return {
    ref: setList,
    length: virtualizer.getTotalSize(),
    rows: virtualizer.getVirtualItems().map((row) => ({
      index: row.index,
      offset: row.start - margin,
    })),
  };
}
