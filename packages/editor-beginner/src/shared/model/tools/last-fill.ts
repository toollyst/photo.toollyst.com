import { settings } from '@photo/editor/platform';

import type { FillWay } from '../../lib/fill-ways';

/*
 * How the last selection was filled, on this device: the way, and what each
 * way keeps of its values (a color), so the next starts the same.
 */

const KEY = 'toollyst:fill';

type Kept = { way?: string; values?: Record<string, unknown> };

export function lastFill(): Kept {
  try {
    const read: unknown = JSON.parse(settings().get(KEY) ?? '{}');
    return read && typeof read === 'object' ? (read as Kept) : {};
  } catch {
    // Storage refused, or not ours: as it starts.
    return {};
  }
}

/** Keeps the way just used, and its values. */
export function keepFill(way: FillWay, value: unknown) {
  const { values } = lastFill();
  const kept = way.keep?.(value);
  try {
    settings().set(
      KEY,
      JSON.stringify({
        way: way.id,
        values: {
          ...values,
          ...(kept === undefined ? {} : { [way.id]: kept }),
        },
      }),
    );
  } catch {
    // The device refuses to remember: the next starts as the first did.
  }
}
