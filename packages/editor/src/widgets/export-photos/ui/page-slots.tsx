'use client';

import type { PrintPhoto } from '@photo/doc';
import { type PointerEvent, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import type { PageView } from '../model/page-kinds';

/** A press that goes this far takes the photo with it, in pixels. */
const FAR = 5;

export const share = (value: number, of: number) => `${(value / of) * 100}%`;

type Held = { from: number; x: number; y: number };

/**
 * The photos on a page, to be put in another's place: dragged onto it (or
 * onto another page in the row below), or by Alt and an arrow.
 */
export function PageSlots({
  page,
  photos,
  onSwap,
  firstOn,
}: {
  page: PageView;
  photos: readonly PrintPhoto[];
  /** Two photos change places, by where they are in the order. */
  onSwap: (from: number, to: number) => void;
  /** The first photo of a page of the row; null where it has none. */
  firstOn: (page: number) => number | null;
}) {
  const t = useT();
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dropped = useRef<Element | null>(null);

  const mark = (thumb: Element | null) => {
    if (dropped.current === thumb) return;
    dropped.current?.removeAttribute('data-dropping');
    thumb?.setAttribute('data-dropping', '');
    dropped.current = thumb;
  };
  /** The photo under a point: on this page, or the first of the page of the row there. */
  const at = (event: PointerEvent): number | null => {
    const under = document.elementsFromPoint(event.clientX, event.clientY);
    const slot = under.find((each) => each.hasAttribute('data-page-slot'));
    const thumb = under
      .map((each) => each.closest('[data-page-thumb]'))
      .find(Boolean);
    mark(slot ? null : (thumb ?? null));
    if (slot) return Number(slot.getAttribute('data-page-slot'));
    return thumb
      ? firstOn(Number(thumb.getAttribute('data-page-thumb')))
      : null;
  };
  const end = () => {
    start.current = null;
    mark(null);
    setHeld(null);
    setOver(null);
  };

  return page.slots.map((slot, index) => {
    const name = photos[slot.photo]?.facts.name ?? '';
    return (
      <button
        // biome-ignore lint/suspicious/noArrayIndexKey: a slot is its place
        key={index}
        type="button"
        data-page-slot={slot.photo}
        aria-label={t('{name}, photo {n}', { name, n: slot.photo + 1 })}
        aria-description={t('Drag it onto another, or Alt with an arrow')}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const from = start.current;
          if (!from) return;
          const x = event.clientX - from.x;
          const y = event.clientY - from.y;
          if (!held && Math.hypot(x, y) < FAR) return;
          setHeld({ from: slot.photo, x, y });
          setOver(at(event));
        }}
        onPointerUp={(event) => {
          const to = held ? at(event) : null;
          if (to !== null && to !== slot.photo) onSwap(slot.photo, to);
          end();
        }}
        onPointerCancel={end}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && held) {
            event.preventDefault();
            event.stopPropagation();
            end();
            return;
          }
          const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
          const on = event.key === 'ArrowRight' || event.key === 'ArrowDown';
          if (!event.altKey || !(back || on)) return;
          event.preventDefault();
          const to = slot.photo + (back ? -1 : 1);
          if (to >= 0 && to < photos.length) onSwap(slot.photo, to);
        }}
        style={{
          left: share(slot.x, page.width),
          top: share(slot.y, page.height),
          width: share(slot.width, page.width),
          height: share(slot.height, page.height),
          ...(held?.from === slot.photo
            ? { transform: `translate(${held.x}px, ${held.y}px)` }
            : {}),
        }}
        className={cn(
          'absolute touch-none cursor-grab outline-none hover:ring-2 hover:ring-primary/70 focus-visible:ring-[3px] focus-visible:ring-ring',
          held?.from === slot.photo &&
            'pointer-events-none z-10 cursor-grabbing bg-primary/25 ring-2 ring-primary',
          held && over === slot.photo && held.from !== slot.photo
            ? 'bg-primary/20 ring-2 ring-primary'
            : '',
        )}
      />
    );
  });
}
