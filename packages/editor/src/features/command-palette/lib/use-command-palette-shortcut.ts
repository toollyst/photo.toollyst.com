import { useEffect } from 'react';

import { isModKey } from '../../../shared/lib/keyboard';

import { useCommandPaletteStore } from '../model/store';

/** ⌘K / Ctrl+K opens and closes the command palette. */
export function useCommandPaletteShortcut() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isModKey(event) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        useCommandPaletteStore.getState().toggle();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
