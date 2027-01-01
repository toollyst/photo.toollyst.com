import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { onEscape, useTools } from '../../../shared/tools';
import { inDrag } from '../model/drag';
import { usePhotoStore } from '../model/store';

type Follow = {
  /** The press itself: an edit made in it (a point put there) is the drag's. */
  start?: () => void;
  /**
   * What the press has to know first (the color under it, still being
   * drawn). Until then its moves are kept, the last of them followed after
   * `start`; let go meanwhile, it is made and done all the same, one undo,
   * and Escape drops it. False: there is nothing to do.
   */
  until?: Promise<boolean>;
  /** The pointer moved; an edit made in it is the drag's. */
  move: (event: PointerEvent) => void;
  /**
   * It ended. `done`: let go where it is (an edit made in it is the drag's
   * too); else it was called off, and what it changed is back already.
   */
  end?: (done: boolean, moved: boolean) => void;
  /** How far (CSS px) before a press is a drag; any move when left out. */
  slop?: number;
  /**
   * The layers it moves: with none of them left (an agent took them away)
   * it ends and says so. The selected one when left out.
   */
  of?: readonly string[];
  /**
   * What is dragged is in the column or a sheet, or is read there as it
   * moves, so they go on showing the photo as it is. Left out, they stay
   * as they were until it ends (`useStill`, `useAside`).
   */
  live?: boolean;
};

/** The drag on now: one at a time, whatever a second pointer does. */
let on = false;

const selectedStep = (photoId: string): readonly string[] => {
  const selection = usePhotoStore.getState().photos[photoId]?.selection;
  return selection?.kind === 'step' ? [selection.stepId] : [];
};

/**
 * Follows a press until it ends: the one way every handle, box, point and
 * brush on the stage is dragged, and those of levels and curves beside it.
 * What it changes is one undo however long it rests; Escape, a call that
 * takes the pointer or a second finger puts it all back, and leaves what an
 * agent did meanwhile. With no photo open (boxes over a scan, on Home) what
 * it changes is the caller's to put back, when `end` says it was called off.
 */
export function follow(
  event: React.PointerEvent,
  { start, until, move, end, slop = 0, of, live = false }: Follow,
) {
  const photoId = usePhotoStore.getState().activeId;
  if (on) return;
  on = true;
  const target = event.currentTarget as HTMLElement;
  const { pointerId, clientX, clientY } = event;
  target.setPointerCapture(pointerId);
  const drag = photoId ? usePhotoStore.getState().startDrag(photoId) : null;
  const within = (edit: () => void) => (drag ? inDrag(drag, edit) : edit());
  const layers = of ?? (photoId ? selectedStep(photoId) : []);
  let moved = false;
  /** What waits for `until`: the last place, and whether it was let go there. */
  let kept: { at: PointerEvent | null; released: boolean } | null = until
    ? { at: null, released: false }
    : null;
  useTools.setState({ following: true });

  let over = false;
  const stop = (how: 'done' | 'off' | 'gone') => {
    if (over) return;
    over = true;
    on = false;
    for (const type of ['pointermove', 'pointerup', 'pointerdown'] as const) {
      window.removeEventListener(type, HEARD[type], true);
    }
    for (const type of ['pointercancel', 'lostpointercapture'] as const) {
      window.removeEventListener(type, taken, true);
    }
    stopEscape();
    stopWatching();
    useTools.setState({ dragging: false, following: false });
    if (how === 'off' && drag) usePhotoStore.getState().takeBack(drag);
    if (how === 'done') within(() => end?.(true, moved));
    else end?.(false, moved);
    if (how === 'gone') {
      toast.add({
        type: 'info',
        title: translate('The layer you were moving was removed'),
      });
    }
  };

  const HEARD = {
    pointermove: (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (kept) {
        if (!kept.released) kept.at = e;
        return;
      }
      if (!moved) {
        if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < slop) return;
        moved = true;
        if (!live) useTools.setState({ dragging: true });
      }
      within(() => move(e));
    },
    pointerup: (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (kept) kept.released = true;
      else stop('done');
    },
    // A second finger zooms: what the first was dragging is put back.
    pointerdown: (e: PointerEvent) => {
      if (e.pointerId !== pointerId && e.pointerType === 'touch') stop('off');
    },
  };
  // A call, the system's own gesture, or another that took the pointer.
  const taken = (e: PointerEvent) => {
    // A handle redrawn away gives its pointer back too: the drag goes on.
    if (e.pointerId !== pointerId || e.target === document) return;
    if (!kept?.released) stop('off');
  };
  for (const type of ['pointermove', 'pointerup', 'pointerdown'] as const) {
    window.addEventListener(type, HEARD[type], true);
  }
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    window.addEventListener(type, taken, true);
  }
  const stopEscape = onEscape('drag', () => {
    stop('off');
    return true;
  });
  const stopWatching = usePhotoStore.subscribe((now, before) => {
    if (!photoId) return;
    const photo = now.photos[photoId];
    if (photo === before.photos[photoId]) return;
    if (!photo) stop('off');
    else if (
      layers.length &&
      !photo.steps.some((step) => layers.includes(step.id))
    ) {
      stop('gone');
    }
  });
  if (!until) {
    if (start) within(start);
    return;
  }
  void until.then((go) => {
    if (over) return;
    if (!go) return stop('off');
    const { at, released } = kept ?? {};
    kept = null;
    if (start) within(start);
    if (at) HEARD.pointermove(at);
    if (released) stop('done');
  });
}
