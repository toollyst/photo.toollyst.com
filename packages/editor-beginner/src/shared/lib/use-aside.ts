import { cn, useTools } from '@photo/editor';
import { type RefObject, useLayoutEffect, useState } from 'react';

/** Whether `part` is over the photo as shown (`data-photo-shown`), not beside it. */
function overPhoto(part: Element): boolean {
  const photo = document.querySelector('[data-photo-shown]:not([inert] *)');
  if (!photo) return false;
  const [a, b] = [part.getBoundingClientRect(), photo.getBoundingClientRect()];
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

/**
 * Whether what stands over the stage (`part`) is to be out of the way:
 * zoomed in, the photo runs under it, and while something on the photo is
 * dragged it fades and takes no press; let go, it is where it was. Beside
 * the photo it stays.
 */
export function useAside(part: RefObject<HTMLElement | null>): boolean {
  const dragging = useTools((s) => s.dragging);
  const [aside, setAside] = useState(false);
  // Where the photo is as the drag starts: the view stays for as long.
  useLayoutEffect(() => {
    setAside(dragging && !!part.current && overPhoto(part.current));
  }, [dragging, part]);
  return aside;
}

/** How it goes and comes back: not between one stroke and the next. */
export const fading = (aside: boolean) =>
  cn(
    'transition-opacity duration-150 motion-reduce:transition-none',
    aside ? 'pointer-events-none opacity-0' : 'delay-200',
  );
