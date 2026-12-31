'use client';

import {
  cn,
  paintNow,
  seenAt,
  useScreenRatio,
  useT,
  watchTimeline,
} from '@photo/editor';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/**
 * The photo at the moment shown, and seen through it, fainter the further
 * they are, the moments `around` it. Until it can be drawn, what is under it
 * shows.
 */
export function MomentCanvas({
  photoId,
  around,
}: {
  photoId: string;
  /** The other moments seen, the furthest first, in seconds; none while it plays. */
  around: () => readonly number[];
}) {
  const t = useT();
  const now = useRef<HTMLCanvasElement>(null);
  const others = useRef<HTMLCanvasElement>(null);
  const [isSeen, setIsSeen] = useState(false);
  const see = useEffectEvent(() => {
    if (!now.current || !others.current) return;
    setIsSeen(paintNow(now.current));
    const times = around();
    others.current.hidden = !times.length;
    const context = times.length ? others.current.getContext('2d') : null;
    if (!context) return;
    const { width, height } = now.current;
    others.current.width = width;
    others.current.height = height;
    const each = new OffscreenCanvas(width, height);
    times.forEach((time, i) => {
      if (!paintNow(each, time)) return;
      // Laid so that all of them count the same, however many there are.
      context.globalAlpha = 1 / (i + 1);
      context.drawImage(each, 0, 0);
    });
  });
  const ratio = useScreenRatio();
  useLayoutEffect(() => {
    const canvas = now.current;
    if (!canvas) return;
    const read = () =>
      seenAt(Math.max(canvas.clientWidth, canvas.clientHeight) * ratio);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [ratio]);
  useEffect(() => watchTimeline(photoId, () => see()), [photoId]);
  // Other moments round it are drawn as soon as they are asked for.
  useEffect(() => see());
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        !isSeen && 'invisible',
      )}
    >
      <canvas
        ref={now}
        role="img"
        aria-label={t('The photo at the moment shown')}
        data-moment={isSeen || undefined}
        className="absolute inset-0 size-full"
      />
      <canvas
        ref={others}
        hidden
        className="absolute inset-0 size-full opacity-35"
      />
    </div>
  );
}
