import type { TableAsk } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { watchCount } from '../../../shared/model/stage/counting';

const moreOf = (ask: TableAsk) => ({
  bare: true,
  table: ask,
  name: JSON.stringify(ask),
});

/**
 * The colors a layer's picture is told in, asked of the worker that draws
 * it: #rrggbb, dark to light, before any is drawn as another. Follows the
 * hand; null until they are known, and nothing is asked with `ask` null.
 */
export function useTable(
  photoId: string,
  into: string,
  ask: TableAsk | null,
): readonly string[] | null {
  const key = `${photoId} ${into}`;
  const [given, setGiven] = useState<{
    key: string;
    table: readonly string[];
  } | null>(null);
  const watch = useRef<ReturnType<typeof watchCount> | null>(null);
  useEffect(() => {
    const now = watchCount(photoId, into, null, ({ table }) => {
      if (table) setGiven({ key: `${photoId} ${into}`, table });
    });
    watch.current = now;
    return () => now.stop();
  }, [photoId, into]);
  const name = ask && JSON.stringify(ask);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it asks is told by its name; a new picture is asked of too
  useEffect(() => {
    watch.current?.ask(ask && moreOf(ask));
  }, [name, key]);
  return given?.key === key ? given.table : null;
}
