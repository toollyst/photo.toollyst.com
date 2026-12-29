'use client';

import {
  dropLayersOn,
  dropsOn,
  isLayerLocked,
  type LayerDrop,
  type LayerPlace,
  moveLayers,
  type NotOnlyBelow,
  nextLayerName,
} from '@photo/doc';
import {
  foldRows,
  type ListedLayer,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  holdsOthers,
  movingRows,
  placeAt,
  placesOf,
} from '../model/drop-place';

/** What dropping on a row can do, the first on its left. */
export const DROPS: readonly LayerDrop[] = ['group', 'inside', 'hide'];

export type DropCan = Record<LayerDrop, true | NotOnlyBelow | false>;

/** Where what is dragged would go now. */
export type Drop =
  | { kind: 'line'; gap: number; depth: number; place: LayerPlace }
  | { kind: 'in'; key: string; place: LayerPlace }
  /** Held still on a row: what dropping on it does, the one under the pointer. */
  | { kind: 'on'; key: string; can: DropCan; how: LayerDrop | null };

export type RowDrag = {
  /** The layers dragged, as they are acted on. */
  ids: string[];
  /** The rows that go, by their keys. */
  moving: ReadonlySet<string>;
  row: ListedLayer;
  drop: Drop | null;
  copy: boolean;
};

/** How far a press goes before it drags, px. */
const START = 4;
/** How long a drag rests on a row before it says what dropping on it does, and before a folded layer opens. */
const REST_MS = 450;
/** How far a rest may stray, px. */
const STRAY = 5;
/** A row's middle part: into a layer, or a rest on a row. */
const MIDDLE = 0.27;
/** How far to the side one layer in is, px. */
const STEP_IN = 14;
/** How near an edge the list scrolls, px, and how fast at most, px a second. */
const EDGE = 28;
const FASTEST = 900;

function scrollerOf(list: HTMLElement): HTMLElement | null {
  let at = list.parentElement;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) {
    at = at.parentElement;
  }
  return at;
}

const sameDrop = (a: Drop | null, b: Drop | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Drags rows of the list: a press that moves takes the row, or all that is
 * picked with it, and lets it go where the line is. Resting on a row says
 * what dropping on it does. ⌥ leaves them and puts copies; Escape lets go
 * of it all. The list scrolls near its edges. One drag is one undo.
 */
export function useRowDrag({
  photo,
  rows,
  list,
  pitch,
}: {
  photo: Photo;
  rows: readonly ListedLayer[];
  list: () => HTMLElement | null;
  /** From one row to the next, px. */
  pitch: number;
}) {
  const [drag, setDrag] = useState<RowDrag | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const now = useRef({ photo, rows });
  useLayoutEffect(() => {
    now.current = { photo, rows };
  });
  const stop = useRef<(() => void) | null>(null);
  /** Whether the press just let go of was a drag: its click is none. */
  const dragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const start = (
    event: ReactPointerEvent<HTMLElement>,
    row: ListedLayer,
    ids: string[],
  ) => {
    if (event.button !== 0 || !ids.length) return;
    stop.current?.();
    dragged.current = false;
    const { pointerId } = event;
    const from = { x: event.clientX, y: event.clientY };
    let at = { ...from, alt: event.altKey };
    let held: RowDrag | null = null;
    let rest = { ...from, since: performance.now() };
    let frame = 0;
    let last = 0;
    const picked = new Set(ids);

    const show = (next: RowDrag) => {
      if (
        held &&
        held.copy === next.copy &&
        held.moving === next.moving &&
        sameDrop(held.drop, next.drop)
      ) {
        return;
      }
      held = next;
      setDrag(next);
    };

    /** What is under the pointer, `rested` once it has been still. */
    const look = (rested: boolean): Drop | null => {
      const box = list()?.getBoundingClientRect();
      const { rows: listed, photo: current } = now.current;
      if (!box || !held) return null;
      const across = Math.min(1, Math.max(0, (at.x - box.left) / box.width));
      const pos = (at.y - box.top) / pitch;
      const index = Math.min(listed.length, Math.max(0, Math.floor(pos)));
      const part = pos - index;
      const moving = movingRows(listed, ({ node }) =>
        [node.id, node.step?.id, node.thing?.id].some(
          (id) => id !== undefined && picked.has(id),
        ),
      );
      const on = listed[index];
      if (on && !moving.has(on) && pos >= 0) {
        const { node } = on;
        // Said already: it stays for as long as the pointer is on the row.
        if (held.drop?.kind === 'on' && held.drop.key === node.id) {
          const how = DROPS[Math.min(2, Math.floor(across * 3))];
          const { can } = held.drop;
          return { ...held.drop, how: can[how] === true ? how : null };
        }
        const middle = part > MIDDLE && part < 1 - MIDDLE;
        if (middle && holdsOthers(on)) {
          if (rested && on.open === false) {
            foldRows(current.id, [node], false);
          }
          return {
            kind: 'in',
            key: node.id,
            place: { at: 'in', id: node.id },
          };
        }
        if (middle && node.gathers) {
          if (rested && !on.open) foldRows(current.id, [node], false);
        } else if (middle && rested) {
          const can = dropsOn(current, ids, node.id);
          if (Object.values(can).some((each) => each === true)) {
            const how = DROPS[Math.min(2, Math.floor(across * 3))];
            return {
              kind: 'on',
              key: node.id,
              can,
              how: can[how] === true ? how : null,
            };
          }
        }
      }
      const gap =
        pos < 0 ? 0 : Math.min(listed.length, part < 0.5 ? index : index + 1);
      const depth = row.depth + Math.round((at.x - from.x) / STEP_IN);
      const place = placeAt(placesOf(listed, gap, moving), depth);
      return place ? { kind: 'line', gap, ...place } : null;
    };

    const step = (time: number) => {
      frame = requestAnimationFrame(step);
      if (!held) return;
      const since = last ? Math.min(0.05, (time - last) / 1000) : 0;
      last = time;
      const element = list();
      if (ghost.current && element) {
        // Beside the list, where it covers no row; over a phone's finger.
        const { left } = element.getBoundingClientRect();
        const { offsetWidth, offsetHeight } = ghost.current;
        const beside = left - offsetWidth - 14;
        const [x, y] =
          beside > 0
            ? [beside, at.y - offsetHeight / 2]
            : [at.x - offsetWidth / 2, at.y - offsetHeight - 28];
        ghost.current.style.transform = `translate(${x}px, ${y}px)`;
      }
      const scroller = element && scrollerOf(element);
      if (scroller) {
        const view = scroller.getBoundingClientRect();
        const over =
          at.y < view.top + EDGE
            ? at.y - (view.top + EDGE)
            : at.y > view.bottom - EDGE
              ? at.y - (view.bottom - EDGE)
              : 0;
        if (over) {
          scroller.scrollTop +=
            Math.max(-1, Math.min(1, over / EDGE)) * FASTEST * since;
          rest = { ...at, since: time };
        }
      }
      if (Math.hypot(at.x - rest.x, at.y - rest.y) > STRAY) {
        rest = { x: at.x, y: at.y, since: time };
      }
      show({
        ...held,
        copy: at.alt,
        drop: look(time - rest.since > REST_MS),
      });
    };

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      at = { x: move.clientX, y: move.clientY, alt: move.altKey };
      if (held) {
        move.preventDefault();
        return;
      }
      if (Math.hypot(at.x - from.x, at.y - from.y) < START) return;
      const { photo: current, rows: listed } = now.current;
      if (ids.some((id) => isLayerLocked(current, id))) {
        end();
        dragged.current = true;
        toast.add({ type: 'info', title: translate('The layer is locked.') });
        return;
      }
      const moving = movingRows(listed, ({ node }) =>
        [node.id, node.step?.id, node.thing?.id].some(
          (id) => id !== undefined && picked.has(id),
        ),
      );
      dragged.current = true;
      held = {
        ids,
        moving: new Set([...moving].map(({ node }) => node.id)),
        row,
        drop: null,
        copy: at.alt,
      };
      setDrag(held);
      rest = { ...at, since: performance.now() };
      frame = requestAnimationFrame(step);
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      const over = held;
      end();
      if (!over?.drop) return;
      const { drop, copy } = over;
      const edit = usePhotoStore.getState().edit;
      if (drop.kind === 'on') {
        const { how, key } = drop;
        if (how) {
          edit(photo.id, (at_) =>
            dropLayersOn(at_, ids, key, how, nextLayerName(at_)),
          );
        }
        return;
      }
      edit(photo.id, (at_) => moveLayers(at_, ids, drop.place, { copy }));
    };
    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId === pointerId) end();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key === 'Alt') at = { ...at, alt: key.type === 'keydown' };
      if (key.key !== 'Escape' || !held) return;
      key.preventDefault();
      key.stopImmediatePropagation();
      end();
    };
    // A finger's drag scrolls nothing.
    const onTouch = (touch: TouchEvent) => held && touch.preventDefault();
    const end = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('touchmove', onTouch);
      stop.current = null;
      if (held) setDrag(null);
      held = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('touchmove', onTouch, { passive: false });
    stop.current = end;
  };

  return {
    drag,
    ghost,
    start,
    /** Whether the click that comes now ends a drag; asked once. */
    wasDrag: () => {
      const was = dragged.current;
      dragged.current = false;
      return was;
    },
  };
}
