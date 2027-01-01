import {
  askExport,
  askLittle,
  askMerge,
  askPages,
  askPaste,
  copyEdits,
  handleSelectAllOnHome,
  isTypingTarget,
  keyCommand,
  useStacksStore,
} from '@photo/editor';
import { type RefObject, useEffect } from 'react';

import { stepTo } from '../../../shared/lib/photo-rows';
import { pressKeywordAtHand } from '../../../shared/model/hand-keywords';
import { useLook } from '../../../shared/model/look';
import {
  HAND_KEYS,
  LIBRARY_KEYS,
  markOf,
  markPhotos,
} from '../../../shared/model/marks';
import type { PhotoGridHandle } from '../../../shared/ui/photo-grid';
import {
  asShown,
  expandPicked,
  lookCloser,
  removeHere,
  showing,
  stackPicked,
  unstackPicked,
} from '../model/actions';
import {
  actingOn,
  goTo,
  HEIGHTS,
  pickAll,
  pickNone,
  pickTo,
  showSide,
  sizeLibrary,
  togglePick,
  useLibrary,
} from '../model/library';
import { showPainter, usePainter } from '../model/painter';

const ARROWS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
} as const;

/** What the keys act on: the photos picked, else the one they are on. */
const acting = (): string[] => {
  const { picked, at } = useLibrary.getState();
  return picked.size ? asShown(actingOn(null)) : at ? [at] : [];
};

/** Whether what has the keys is one of the photos, or nothing: not a button, a field or a menu. */
const isOurs = (target: EventTarget | null) =>
  !(target instanceof Element) ||
  target === document.body ||
  !!target.closest('[data-photo]');

/** What takes the keys on a photo. */
const pressOf = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-photo="${CSS.escape(id)}"] [data-photo-press]`,
  );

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
        pressOf(id)?.focus({ preventScroll: true });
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
          if (usePainter.getState().on) {
            showPainter(false);
            return true;
          }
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
      const { sides } = useLibrary.getState();
      if (id === LIBRARY_KEYS.list.id) {
        showSide('list', !sides.list);
        return true;
      }
      if (id === LIBRARY_KEYS.info.id) {
        showSide('info', !sides.info);
        return true;
      }
      if (id === LIBRARY_KEYS.painter.id) {
        showPainter(!usePainter.getState().on);
        return true;
      }
      if (id === LIBRARY_KEYS.look.id) {
        lookCloser();
        return true;
      }
      if (!ids.length) return false;
      switch (id) {
        case LIBRARY_KEYS.toggle.id: {
          const { at } = useLibrary.getState();
          if (at) togglePick(at);
          return true;
        }
        case LIBRARY_KEYS.stack.id:
          if (ids.length > 1) void stackPicked(ids);
          return true;
        case LIBRARY_KEYS.unstack.id:
          void unstackPicked(ids);
          return true;
        case LIBRARY_KEYS.expand.id:
          void expandPicked(ids);
          return true;
        case LIBRARY_KEYS.copy.id: {
          // Of the photo the keys are on, with others picked too.
          const { at } = useLibrary.getState();
          void copyEdits(at && ids.includes(at) ? at : ids[0]);
          return true;
        }
        case LIBRARY_KEYS.paste.id:
          askPaste(ids);
          return true;
        case LIBRARY_KEYS.little.id:
          askLittle(ids);
          return true;
        case LIBRARY_KEYS.export.id:
          askExport(ids);
          return true;
        case LIBRARY_KEYS.pages.id:
          askPages(ids);
          return true;
        case LIBRARY_KEYS.merge.id:
          askMerge(ids);
          return true;
        case LIBRARY_KEYS.remove.id:
          removeHere(ids, useStacksStore.getState().stacks ?? []);
          return true;
      }
      const word = HAND_KEYS.findIndex((each) => each.id === id);
      if (word >= 0) {
        pressKeywordAtHand(ids, word);
        return true;
      }
      const mark = markOf(id);
      if (mark) void markPhotos(ids, mark);
      return !!mark;
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      // Those looked at large have the keys.
      if (useLook.getState().set) return;
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      const inDialog =
        event.target instanceof Element &&
        event.target.closest(
          '[role="dialog"]:not([data-slot="toast"]), [role="menu"], [role="alertdialog"]',
        );
      const id = keyCommand(event, 'library');
      // What is beside the photos is asked for from anywhere on Home.
      const isSide = id === LIBRARY_KEYS.list.id || id === LIBRARY_KEYS.info.id;
      if (inDialog || (plain && !isSide && !isOurs(event.target))) return;
      if (arrow(event) || (id && run(id))) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grid, height]);

  // Back from looking at them large: at the one looked at last.
  useEffect(
    () =>
      useLook.subscribe(({ set }, before) => {
        if (set || !before.set) return;
        const { at } = before.set;
        goTo(at);
        const index = showing.ids.indexOf(at);
        if (index < 0) return;
        grid.current?.show(index);
        requestAnimationFrame(() =>
          pressOf(at)?.focus({ preventScroll: true }),
        );
      }),
    [grid],
  );

  // The app menu's Select All.
  useEffect(() => handleSelectAllOnHome(() => pickAll(showing.ids)), []);
}
