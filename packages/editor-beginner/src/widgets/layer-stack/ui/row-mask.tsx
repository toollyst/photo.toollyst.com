'use client';

import { layerMaskId, maskNow } from '@photo/doc';
import {
  cn,
  type MaskThumb,
  maskToSelection,
  type Photo,
  switchMask,
  useMaskHeld,
  useMaskThumb,
  useT,
} from '@photo/editor';
import { VenetianMaskIcon } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

import { openMask } from '../../../features/area-tools';
import type { StackRow } from '../lib/stack-rows';
import { chooseRow } from '../model/rows';

export type RowsMask = {
  /** Whose it is (`layerMaskId`). */
  id: string;
  off: boolean;
  /** It can be switched off: not what a cutout keeps, nor one another layer's light makes. */
  switches: boolean;
};

/** The mask of a row; null when it has none. */
export function maskOfRow(photo: Photo, row: StackRow): RowsMask | null {
  if (row.select.kind === 'source') return null;
  const id = layerMaskId(photo, row.key);
  const mask = id ? maskNow(photo, id) : null;
  if (!id || !mask) return null;
  if (mask === 'brightness') return { id, off: false, switches: false };
  return mask.is === 'none'
    ? null
    : { id, off: mask.off, switches: mask.place === 'mask' };
}

/** A mask small, white where it shows; its sign where only a model could tell. */
function Picture({ thumb }: { thumb: MaskThumb | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const data = thumb?.data;
  // Before it is painted: no empty one is seen.
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !thumb || !data) return;
    const { width, height } = thumb;
    context.canvas.width = width;
    context.canvas.height = height;
    const pixels = context.createImageData(width, height);
    for (let i = 0; i < data.length; i++) {
      pixels.data.fill(data[i], i * 4, i * 4 + 3);
      pixels.data[i * 4 + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
  }, [thumb, data]);
  return data ? (
    <canvas ref={canvas} className="size-full object-cover" />
  ) : (
    <span className="grid size-full place-items-center bg-muted text-muted-foreground">
      <VenetianMaskIcon className="size-3.5" />
    </span>
  );
}

/**
 * The picture of a row's mask, beside its layer's. Pressed, that mask is
 * what is painted on; with ⌥ it shows alone, with ⇧ it is switched off or on
 * again, with ⌘ it is selected.
 */
export function RowMask({
  photo,
  row,
  mask,
  onOpened,
  className,
  pictureClassName,
}: {
  photo: Photo;
  row: StackRow;
  mask: RowsMask;
  /** It is open now: a sheet over the photo closes. */
  onOpened?: () => void;
  className?: string;
  /** How large the picture is in what is pressed. */
  pictureClassName: string;
}) {
  const t = useT();
  const { id, off } = mask;
  const thumb = useMaskThumb(photo.id, id);
  const held = useMaskHeld(photo.id)?.id === id;
  const name = t(row.name);
  return (
    <button
      type="button"
      data-row-mask={off ? 'off' : 'on'}
      data-held={held || undefined}
      aria-pressed={held}
      aria-label={
        off ? t('Mask of {name}, off', { name }) : t('Mask of {name}', { name })
      }
      title={t('Mask')}
      onClick={(event) => {
        if (event.shiftKey) return switchMask(photo.id, id);
        if (event.metaKey || event.ctrlKey) {
          return void maskToSelection(photo.id, id);
        }
        openMask(photo.id, row.key, () => chooseRow(photo, row), event.altKey);
        onOpened?.();
      }}
      className={cn(
        'grid outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <span
        className={cn(
          'relative block overflow-hidden rounded-sm bg-black shadow-[0_0_0_1px_var(--border)]',
          held && 'shadow-[0_0_0_1.5px_var(--brand)]',
          pictureClassName,
        )}
      >
        <Picture thumb={thumb} />
        {off ? (
          // Crossed out: it is kept, and hides nothing.
          <svg
            aria-hidden="true"
            viewBox="0 0 10 10"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full text-destructive"
          >
            <path
              d="M0 0L10 10M10 0L0 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : null}
      </span>
    </button>
  );
}
