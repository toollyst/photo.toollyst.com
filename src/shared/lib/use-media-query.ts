import { useSyncExternalStore } from 'react';

/** Matches the `lg` breakpoint: below it the workspace shows one view at a time. */
export const COMPACT_QUERY = '(max-width: 1023px)';

export const matchesQuery = (query: string) =>
  typeof window !== 'undefined' && window.matchMedia(query).matches;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
