'use client';

import {
  holeValues,
  paintedLayers,
  type RetouchOn,
  stepHoles,
} from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { Area } from '@photo/engine';
import { useLayoutEffect, useRef } from 'react';
import { useCover } from '../../../shared/lib/use/use-cover';
import {
  coverStyle,
  useCover as useCoverColor,
} from '../../../shared/model/stage/mask-cover';

/** How strong the color of what is erased is. */
const SOLID = 0.45;

/** All that a tool aimed there erased, as one area. */
function erasedOf(photo: Photo, on: RetouchOn): Area | null {
  const parts = paintedLayers(photo, 'inpaint', on).flatMap((step) => {
    const mask = stepHoles(step);
    if (!mask) return [];
    const area = holeValues(mask).maskSelection as Area;
    return [{ op: 'add' as const, shape: { kind: 'area' as const, area } }];
  });
  return parts.length ? { parts, feather: 0, invert: false } : null;
}

/** What was erased, in a color over the photo: where it can be taken back. */
export function HolesOver({ photo, on }: { photo: Photo; on: RetouchOn }) {
  const { cover } = useCover(photo.id, erasedOf(photo, on));
  const color = useCoverColor((s) => s.color);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: its color is what the style says
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !canvas.current || !box.current) return;
    canvas.current.width = cover?.canvas.width ?? 0;
    canvas.current.height = cover?.canvas.height ?? 0;
    if (!cover) return;
    context.globalAlpha = SOLID;
    context.drawImage(cover.canvas, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = getComputedStyle(box.current).color;
    context.fillRect(0, 0, cover.canvas.width, cover.canvas.height);
  }, [cover, color]);
  return (
    <div
      ref={box}
      aria-hidden="true"
      data-holes-over={cover ? 'shown' : 'none'}
      className="pointer-events-none absolute inset-0"
      style={coverStyle(color)}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}
