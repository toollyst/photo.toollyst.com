import { onEscape } from '../../../shared/tools';
import { type Drag, setDragOn } from '../model/drag';
import { usePhotoStore } from '../model/store';

/** The slider dragged now: one at a time. */
let on = false;

/**
 * Follows a press on a slider of a value until it ends, for a slider that
 * moves by itself: what it changes is one undo however long it rests on
 * the way, and Escape, or a call that takes the pointer, puts it all back
 * and holds the slider still until it is let go of. Only what the
 * pointer's own events change is the drag's: what an agent does meanwhile
 * is its own.
 */
export function followSlider(pointerId: number) {
  const photoId = usePhotoStore.getState().activeId;
  if (on || !photoId) return;
  on = true;
  const drag: Drag = usePhotoStore.getState().startDrag(photoId);
  let isOff = false;
  const callOff = () => {
    if (isOff) return;
    isOff = true;
    setDragOn(null);
    usePhotoStore.getState().takeBack(drag);
  };
  const isOurs = (event: Event) =>
    event instanceof PointerEvent && event.pointerId === pointerId;
  /** Before the slider hears it: what it changes now is the drag's. */
  const before = (event: Event) => {
    if (!isOurs(event)) return;
    if (!isOff) setDragOn(drag);
    // Called off, it hears no more moves.
    else if (event.type === 'pointermove') event.stopImmediatePropagation();
  };
  /** After it did. */
  const after = (event: Event) => {
    if (!isOurs(event)) return;
    setDragOn(null);
    if (event.type === 'pointermove') return;
    if (event.type === 'pointercancel') callOff();
    for (const type of TYPES) {
      window.removeEventListener(type, before, true);
      window.removeEventListener(type, after);
    }
    stopEscape();
    on = false;
  };
  const TYPES = ['pointermove', 'pointerup', 'pointercancel'] as const;
  for (const type of TYPES) {
    window.addEventListener(type, before, true);
    window.addEventListener(type, after);
  }
  const stopEscape = onEscape('drag', () => {
    callOff();
    return true;
  });
  // The press itself moves it too: it is heard by the slider after this.
  setDragOn(drag);
  setTimeout(() => setDragOn(null));
}
