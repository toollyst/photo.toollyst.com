import { useEffect } from 'react';

import { isModKey } from '../../../shared/lib/keyboard';
import {
  COMPACT_QUERY,
  matchesQuery,
} from '../../../shared/lib/use-media-query';
import { onWindowResume } from '../../../shared/lib/window-resume';
import { windowPanels } from '../../../shared/panels';

import { applyLayoutToDocument } from '../model/document';
import { useLayoutStore } from '../model/store';

/** Restores saved sizes (again whenever the tab comes back) and binds ⌘B, ⌥⌘B and ⇧⌘1–9 (a window each) like VS Code. */
export function useWorkspaceLayout() {
  useEffect(() => {
    // The boot script already drew the saved layout; the store takes over from here.
    const unsubscribe = useLayoutStore.subscribe(applyLayoutToDocument);
    void useLayoutStore.persist.rehydrate();
    // Another tab may have moved things around; follow it when we're back.
    const stopResume = onWindowResume(
      () => void useLayoutStore.persist.rehydrate(),
    );

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isModKey(event) || matchesQuery(COMPACT_QUERY)) return;
      const { toggleSide, togglePane } = useLayoutStore.getState();
      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggleSide(event.altKey ? 'right' : 'left');
        return;
      }
      const digit = /^Digit([1-9])$/.exec(event.code);
      const panel = digit ? windowPanels()[Number(digit[1]) - 1] : undefined;
      if (event.shiftKey && panel) {
        event.preventDefault();
        togglePane(panel.id);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      unsubscribe();
      stopResume();
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
