import type { GeoPoint } from '@photo/doc';
import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { placeUnder } from './use-map-hand';

/** Moved less than this a photo is pressed, not pulled, in px. */
const STILL = 6;

export type PhotoDrag = {
  ids: readonly string[];
  /** Its picture, to go with the pointer. */
  picture: string | null;
  x: number;
  y: number;
  /** Over the map: let go there, they are placed. */
  isOver: boolean;
};

/**
 * Photos pulled from the list onto the map with the mouse or a pen. A finger
 * scrolls the list: it picks, then presses the map.
 */
export function usePhotoDrag(
  map: RefObject<HTMLElement | null>,
  idsOf: (id: string) => readonly string[],
  onPlace: (ids: readonly string[], place: GeoPoint) => void,
) {
  const [drag, setDrag] = useState<PhotoDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    // Picking a run of them, or one more: not pulled.
    if (event.shiftKey || event.metaKey || event.ctrlKey) return;
    const cell =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-photo]')
        : null;
    const id = cell?.dataset.photo;
    if (!cell || !id) return;
    const { clientX, clientY, pointerId } = event;
    const picture = cell.querySelector('img')?.currentSrc ?? null;
    let now: PhotoDrag | null = null;
    const show = (next: PhotoDrag | null) => {
      now = next;
      setDrag(next);
    };
    const over = new AbortController();
    const end = () => {
      over.abort();
      stop.current = null;
      show(null);
    };
    stop.current = end;
    const { signal } = over;
    window.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== pointerId) return;
        const { clientX: x, clientY: y } = move;
        if (!now && Math.hypot(x - clientX, y - clientY) < STILL) return;
        show({
          ids: now?.ids ?? idsOf(id),
          picture,
          x,
          y,
          isOver: placeUnder(map.current, { x, y }) !== null,
        });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      (up) => {
        if (up.pointerId !== pointerId) return;
        const pulled = now;
        end();
        if (!pulled) return;
        // The press that ends it opens nothing.
        const quiet = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener('click', quiet, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', quiet, true));
        const place = placeUnder(map.current, {
          x: up.clientX,
          y: up.clientY,
        });
        if (place) onPlace(pulled.ids, place);
      },
      { signal },
    );
    window.addEventListener('pointercancel', end, { signal });
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key !== 'Escape' || !now) return;
        key.preventDefault();
        key.stopImmediatePropagation();
        end();
      },
      { signal, capture: true },
    );
  };
  return { drag, onPointerDown };
}
