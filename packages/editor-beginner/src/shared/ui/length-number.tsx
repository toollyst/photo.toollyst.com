'use client';

import type { Photo } from '@photo/editor';
import type { Size } from '@photo/engine';

import { lengthsOf } from '../lib/lengths';
import { SettledNumber } from './settled-number';

/**
 * A length or a place on a photo, given and set in pixels, read and typed in
 * the document's unit or in any other said with the number.
 */
export function LengthNumber({
  photo,
  frame,
  axis,
  place,
  label,
  mark,
  value,
  open,
  min,
  max,
  onChange,
  className,
}: {
  photo: Pick<Photo, 'layout'>;
  /** The picture it is on, in pixels. */
  frame: Size;
  /** The side it is along. */
  axis: 'x' | 'y';
  /** Counted from the rulers' zero, not a length. */
  place?: boolean;
  label: string;
  mark: string;
  /** In pixels. */
  value: number | null;
  open?: boolean;
  min: number;
  max: number;
  onChange: (px: number) => void;
  className?: string;
}) {
  const { unit, step, show, pixels, unitOf } = lengthsOf(photo, frame, axis, {
    place,
  });
  const said = value === null ? null : show(value);
  return (
    <SettledNumber
      label={unit === 'px' ? label : `${label} (${unit})`}
      mark={mark}
      open={open}
      value={said}
      // Never short of the end by how the number is rounded.
      min={Math.min(show(min), said ?? Number.POSITIVE_INFINITY)}
      max={Math.max(show(max), said ?? Number.NEGATIVE_INFINITY)}
      step={step}
      unitOf={unitOf}
      onChange={(next) => onChange(Math.min(max, Math.max(min, pixels(next))))}
      className={className}
    />
  );
}
