import {
  handleSelectAllOnHome,
  isTypingTarget,
  keyCommand,
  useStacksStore,
} from '@photo/editor';
import { type RefObject, useEffect } from 'react';

import { stepTo } from '../../../shared/lib/photo-rows';
import type { PhotoGridHandle } from '../../../shared/ui/photo-grid';
import {
  expandPicked,
  flagPicked,
  labelPicked,
  ratePicked,
  removePicked,
  showing,
  stackPicked,
  unstackPicked,
} from '../model/actions';
import { LABEL_KEYS, LIBRARY_KEYS, RATING_KEYS } from '../model/keys';
import {
  actingOn,
  goTo,
  HEIGHTS,
  pickAll,
  pickNone,
  pickTo,
  sizeLibrary,
  togglePick,
  useLibrary,
} from '../model/library';

const ARROWS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
} as const;

/** What the keys act on: the photos picked, else the one they are on. */
const acting = (): string[] => {
  const { picked, at } = useLibrary.getState();
  return picked.size ? actingOn(null) : at ? [at] : [];
};

/** Whether what has the keys is one of the photos, or nothing: not a button, a field or a menu. */
const isOurs = (target: EventTarget | null) =>
  !(target instanceof Element) ||
  target === document.body ||
  !!target.closest('[data-photo]');

/** Home's keys on its photos (`LIBRARY_KEYS`), while Home shows. */
export function useLibraryKeys(
  grid: RefObject<PhotoGridHandle | null>,
  height: number,
) {
  useEffect(() => {
    /** The keys go to a photo: on the screen, and heard there. */
    const focus = (index: number) => {
      const id = showing.ids[index];
      if (!id) return;
      grid.current?.show(index);
      // Drawn by now where it wasn't.
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            `[data-photo="${CSS.escape(id)}"] [data-photo-press]`,
          )
          ?.focus({ preventScroll: true });
      });
    };

    const arrow = (event: KeyboardEvent) => {
      const way = ARROWS[event.key as keyof typeof ARROWS];
      if (!way || event.metaKey || event.ctrlKey || event.altKey) return false;
      const rows = grid.current?.rows;
      if (!rows || !showing.ids.length) return false;
      const { at } = useLibrary.getState();
      const from = at ? showing.ids.indexOf(at) : -1;
      const index = from < 0 ? 0 : stepTo(rows, from, way);
      const id = showing.ids[index];
      if (event.shiftKey) {
        if (from >= 0 && !useLibrary.getState().anchor) goTo(at);
        pickTo(id, showing.ids);
      } else goTo(id);
      focus(index);
      return true;
    };

    const run = (id: string): boolean => {
      const ids = acting();
      switch (id) {
        case LIBRARY_KEYS.all.id:
          pickAll(showing.ids);
          return true;
        case LIBRARY_KEYS.none.id:
          if (!useLibrary.getState().picked.size) return false;
          pickNone();
          return true;
        case LIBRARY_KEYS.smaller.id:
          sizeLibrary(Math.max(HEIGHTS.least, height / 1.2));
          return true;
        case LIBRARY_KEYS.larger.id:
          sizeLibrary(Math.min(HEIGHTS.most, height * 1.2));
          return true;
      }
      if (!ids.length) return false;
      switch (id) {
        case LIBRARY_KEYS.toggle.id: {
          const { at } = useLibrary.getState();
          if (at) togglePick(at);
          return true;
        }
        case LIBRARY_KEYS.pick.id:
          void flagPicked(ids, 'pick');
          return true;
        case LIBRARY_KEYS.reject.id:
          void flagPicked(ids, 'reject');
          return true;
        case LIBRARY_KEYS.unflag.id:
          void flagPicked(ids, null);
          return true;
        case LIBRARY_KEYS.stack.id:
          if (ids.length > 1) void stackPicked(ids);
          return true;
        case LIBRARY_KEYS.unstack.id:
          void unstackPicked(ids);
          return true;
        case LIBRARY_KEYS.expand.id:
          void expandPicked(ids);
          return true;
        case LIBRARY_KEYS.remove.id:
          removePicked(ids, useStacksStore.getState().stacks ?? []);
          return true;
      }
      const rating = RATING_KEYS.findIndex((each) => each.id === id);
      if (rating >= 0) {
        void ratePicked(ids, rating);
        return true;
      }
      const label = LABEL_KEYS.find(({ command }) => command.id === id)?.label;
      if (label) void labelPicked(ids, label);
      return !!label;
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      const inDialog =
        event.target instanceof Element &&
        event.target.closest(
          '[role="dialog"], [role="menu"], [role="alertdialog"]',
        );
      if (inDialog || (plain && !isOurs(event.target))) return;
      const id = keyCommand(event, 'library');
      if (arrow(event) || (id && run(id))) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grid, height]);

  // The app menu's Select All.
  useEffect(() => handleSelectAllOnHome(() => pickAll(showing.ids)), []);
}
