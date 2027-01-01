import { useStacksStore } from '@photo/editor';
import type { DragEvent } from 'react';
import { create } from 'zustand';

import { withStacked } from '../model/actions';
import { arrange, handCollection } from '../model/collections';
import { actingOn, useLibrary } from '../model/library';

/*
 * Photos dragged with the mouse: onto a collection beside them, to be in it
 * too; and in a collection chosen by hand, between two others, to be in
 * that place.
 */

const PHOTOS = 'application/x-toollyst-photos';

/** The line photos would go in at, over the grid; null: nowhere. */
type Drop = { x: number; top: number; height: number; before: string | null };

export const useDrop = create<{ drop: Drop | null }>()(() => ({ drop: null }));

/** What is dragged, which the page isn't told until it is dropped. */
let dragged: readonly string[] = [];

export const isPhotoDrag = (event: DragEvent) =>
  event.dataTransfer.types.includes(PHOTOS);

/** Begins to drag a photo, with those picked when it is one of them. */
export function startPhotoDrag(event: DragEvent, id: string) {
  dragged = actingOn(id);
  event.dataTransfer.setData(PHOTOS, dragged.join(' '));
  event.dataTransfer.effectAllowed = 'copyMove';
}

/** The photos being dragged. */
export const draggedPhotos = () => dragged;

/** Where photos dropped here would go: before the photo it is on the near half of. */
function dropAt(
  event: DragEvent<HTMLElement>,
  ids: readonly string[],
): Drop | null {
  if (!isPhotoDrag(event) || !handCollection()) return null;
  const grid = event.currentTarget.getBoundingClientRect();
  const cell =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-photo]')
      : null;
  if (!cell) return null;
  const box = cell.getBoundingClientRect();
  const at = ids.indexOf(cell.dataset.photo ?? '');
  const isAfter = event.clientX > box.left + box.width / 2;
  return {
    x: (isAfter ? box.right + 4 : box.left - 4) - grid.left,
    top: box.top - grid.top,
    height: box.height,
    before: ids[isAfter ? at + 1 : at] ?? null,
  };
}

const endDrag = () => useDrop.setState({ drop: null });

/** What the photos' own room does while some of them are dragged over it. */
export const gridDrag = (showing: { ids: readonly string[] }) => ({
  onDragOver: (event: DragEvent<HTMLElement>) => {
    const drop = dropAt(event, showing.ids);
    useDrop.setState({ drop });
    if (!drop) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  },
  onDragLeave: (event: DragEvent<HTMLElement>) => {
    const { relatedTarget: to } = event;
    if (!(to instanceof Node) || !event.currentTarget.contains(to)) endDrag();
  },
  onDragEnd: endDrag,
  onDrop: (event: DragEvent<HTMLElement>) => {
    const drop = dropAt(event, showing.ids);
    endDrag();
    if (!drop) return;
    event.preventDefault();
    place(dragged, drop.before, showing.ids);
  },
});

/** Puts photos before another where they show, each closed stack whole. */
export function place(
  ids: readonly string[],
  before: string | null,
  shown: readonly string[],
) {
  const stacks = useStacksStore.getState().stacks ?? [];
  // In the order they show, whichever was picked first.
  const moved = shown.filter((id) => ids.includes(id));
  void arrange(withStacked(moved, stacks), before, withStacked(shown, stacks));
}

/** Where photos go in their collection by a menu: to an end of it, or past the next. */
export function placeBy(
  ids: readonly string[],
  to: 'first' | 'earlier' | 'later' | 'last',
  shown: readonly string[],
) {
  const has = new Set(ids);
  const at = shown.flatMap((id, i) => (has.has(id) ? [i] : []));
  if (!at.length) return;
  const rest = shown.filter((id) => !has.has(id));
  /** How many of the others come before them now. */
  const over = shown.slice(0, at[0]).length;
  const before = {
    first: 0,
    earlier: Math.max(0, over - 1),
    later: over + 1,
    last: rest.length,
  }[to];
  place(ids, rest[before] ?? null, shown);
  useLibrary.setState({ at: ids[0] });
}
