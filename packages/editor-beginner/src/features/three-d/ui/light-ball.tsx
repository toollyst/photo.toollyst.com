'use client';

import { follow, useT } from '@photo/editor';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import type { LayerValues } from '../../../shared/model/layer-values';
import { ARROWS } from '../../../shared/ui/key-cross';

const RADIANS = Math.PI / 180;
/** An arrow key moves the light so far over the ball, of its radius. */
const STEP = 0.05;

/** Where the light falls straight on a ball: from its middle, 1 its rim. */
const onBall = (angle: number, height: number): XY => {
  const out = Math.cos(height * RADIANS);
  return {
    x: Math.sin(angle * RADIANS) * out,
    y: -Math.cos(angle * RADIANS) * out,
  };
};

/** The light that falls there: its direction round the picture, and how high. */
function lightAt({ x, y }: XY, was: number) {
  const out = Math.min(1, Math.hypot(x, y));
  return {
    // From right in front it has no direction: it keeps the one it had.
    angle: out < 1e-3 ? was : Math.round(Math.atan2(x, -y) / RADIANS),
    height: Math.round(Math.acos(out) / RADIANS),
  };
}

/** The light, moved over a little ball: where the spot is, it comes from. */
export function LightBall({ layer }: { layer: LayerValues }) {
  const t = useT();
  const angle = Number(layer.values.threeDLightAngle) || 0;
  const height = Number(layer.values.threeDLightHeight) || 0;
  const { x, y } = onBall(angle, height);
  const put = (at: XY) => {
    const to = lightAt(at, angle);
    layer.set({ threeDLightAngle: to.angle, threeDLightHeight: to.height });
  };
  const onDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.focus({ preventScroll: true });
    const at = (e: { clientX: number; clientY: number }): XY => ({
      x: ((e.clientX - box.left) / box.width) * 2 - 1,
      y: ((e.clientY - box.top) / box.height) * 2 - 1,
    });
    follow(event, {
      start: () => put(at(event)),
      move: (e) => put(at(e)),
      // It shows here where it is.
      live: true,
    });
  };
  const onKey = (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const by = STEP * (event.shiftKey ? 5 : 1);
    const to = { x: x + way.x * by, y: y + way.y * by };
    const out = Math.max(1, Math.hypot(to.x, to.y));
    put({ x: to.x / out, y: to.y / out });
  };
  const place = {
    left: `${50 + x * 50}%`,
    top: `${50 + y * 50}%`,
  };
  return (
    <button
      type="button"
      data-light-ball
      aria-label={t('Where the light comes from. Arrow keys move it.')}
      onPointerDown={onDown}
      onKeyDown={onKey}
      style={{
        backgroundImage: `radial-gradient(circle at ${place.left} ${place.top}, var(--background), var(--muted-foreground) 95%)`,
      }}
      className="relative size-20 shrink-0 cursor-pointer touch-none rounded-full outline-none ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        style={place}
        className="absolute block size-3.5 -translate-1/2 rounded-full border-2 border-background bg-brand shadow-sm pointer-coarse:size-5"
      />
    </button>
  );
}
