import { flatKey, keyCommand } from '@photo/editor';
import { RETOUCH_KEYS } from '../lib/keys';
import { pickedNow } from './marks';
import { anotherPlace, nudgeSource, removePicked } from './move-source';

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** Pixels an arrow moves the source, and with ⇧. */
const STEP = { near: 1, far: 10 } as const;

/** What takes the arrow keys itself. */
const OWN_ARROWS =
  '[data-key-cross], [aria-roledescription], [role="slider"], input, [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';

/** How far an arrow key goes, in pixels, with ⇧ farther; null for another key, or one for something else. */
export function arrowOf(event: KeyboardEvent): { x: number; y: number } | null {
  const by = ARROWS[flatKey(event.key)];
  if (!by || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.target instanceof Element && event.target.closest(OWN_ARROWS)) {
    return null;
  }
  const step = event.shiftKey ? STEP.far : STEP.near;
  return { x: by[0] * step, y: by[1] * step };
}

/** The keys of the stroke picked: its source moved, another place for it, the stroke itself taken off. Whether one was theirs. */
export function hearMarks(photoId: string, event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || !pickedNow(photoId)) {
    return false;
  }
  if (keyCommand(event) === RETOUCH_KEYS.other.id) {
    if (!event.repeat) void anotherPlace(photoId);
    return true;
  }
  if (event.key === 'Backspace' || event.key === 'Delete') {
    return event.repeat || removePicked(photoId);
  }
  const by = arrowOf(event);
  return !!by && nudgeSource(photoId, by);
}
