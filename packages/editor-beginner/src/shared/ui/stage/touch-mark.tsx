'use client';

import { useT } from '@photo/editor';
import type { Size, Touch } from '@photo/engine';

import { TOUCH_SAYS } from '../../lib/stage/touching';

/** What a line's end landed on, said beside it. */
export function TouchMark({
  touch,
  frame,
}: {
  touch: Touch | null | undefined;
  frame: Size;
}) {
  const t = useT();
  if (!touch) return null;
  return (
    <span
      data-touch={touch.how}
      className="pointer-events-none absolute translate-x-3 translate-y-3 rounded-md bg-brand px-1.5 py-0.5 text-2xs whitespace-nowrap text-brand-foreground"
      style={{
        left: `${(touch.x / frame.width) * 100}%`,
        top: `${(touch.y / frame.height) * 100}%`,
      }}
    >
      {t(TOUCH_SAYS[touch.how])}
    </span>
  );
}
