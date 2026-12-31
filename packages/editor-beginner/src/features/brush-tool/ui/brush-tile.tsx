'use client';

import { cn } from '@photo/editor';
import type { Brush } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { useBox } from '../../../shared/lib/use/use-box';
import { useSeen } from '../../../shared/lib/use/use-seen';
import { useBrushPicture } from '../lib/brush-picture';

/** Two pixels a CSS px: as sharp as any screen needs of a stroke so small. */
const FINE = 2;

/** What a brush paints, in the color of the text round it. */
export function StrokePicture({
  load,
  of,
  className,
}: {
  load: Parameters<typeof useBrushPicture>[0];
  of: string;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const seen = useSeen(canvas);
  const box = useBox(canvas);
  const size = {
    width: Math.round((box?.width ?? 0) * FINE),
    height: Math.round((box?.height ?? 0) * FINE),
  };
  const picture = useBrushPicture(load, of, size, seen);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context || !picture) return;
    const draw = () => {
      element.width = picture.width;
      element.height = picture.height;
      context.drawImage(picture, 0, 0);
      context.globalCompositeOperation = 'source-in';
      context.fillStyle = getComputedStyle(element).color;
      context.fillRect(0, 0, element.width, element.height);
      context.globalCompositeOperation = 'source-over';
    };
    draw();
    // Dark or light by the system's word: the text is another color.
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => theme.disconnect();
  }, [picture]);
  return (
    <canvas
      ref={canvas}
      data-drawn={picture ? '' : undefined}
      className={cn('block h-11 w-full', className)}
    />
  );
}

export type BrushOfTile = {
  id: string;
  name: string;
  /** What its picture is of, where that isn't told by `id`. */
  of?: string;
  load: () => Promise<{
    brush: Brush;
    files: Readonly<Record<string, Blob>>;
  } | null>;
};

/** A brush to take: what it paints, and its name. */
export function BrushTile({
  brush: { id, name, of = id, load },
  pressed,
  first,
  onPick,
}: {
  brush: BrushOfTile;
  pressed: boolean;
  /** Tab stops at this one of them: the arrows go to the others. */
  first: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      data-brush={id}
      aria-pressed={pressed}
      tabIndex={first ? 0 : -1}
      onClick={onPick}
      className={cn(
        'grid min-w-0 grid-cols-1 content-start gap-0.5 rounded-lg p-1.5 text-left ring-1 ring-border transition-colors outline-none ring-inset hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
        pressed && 'bg-accent ring-2 ring-brand',
      )}
    >
      <StrokePicture load={load} of={of} />
      <span className="min-w-0 text-2xs leading-tight [overflow-wrap:anywhere]">
        {name}
      </span>
    </button>
  );
}
