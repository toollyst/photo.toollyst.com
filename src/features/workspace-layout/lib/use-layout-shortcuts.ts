import { useEffect } from 'react';

import { isModKey } from '@/src/shared/lib/keyboard';
import { COMPACT_QUERY, matchesQuery } from '@/src/shared/lib/use-media-query';

import { PANES, useLayoutStore } from '../model/store';

/** Restores saved sizes and binds ⌘B, ⌥⌘B and ⇧⌘1–4 like VS Code. */
export function useWorkspaceLayout() {
  useEffect(() => {
    void useLayoutStore.persist.rehydrate();

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isModKey(event) || matchesQuery(COMPACT_QUERY)) return;
      const { toggleSide, togglePane } = useLayoutStore.getState();
      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggleSide(event.altKey ? 'right' : 'left');
        return;
      }
      const digit = /^Digit([1-4])$/.exec(event.code);
      if (event.shiftKey && digit) {
        event.preventDefault();
        togglePane(PANES[Number(digit[1]) - 1].id);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
