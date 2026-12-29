'use client';

import {
  cn,
  focusAfterEdit,
  HELD_CLASS,
  ResetButton,
  useHeldName,
  useT,
} from '@photo/editor';
import { Slider } from '@photo/ui/components/slider';
import { NumberInput } from '@photo/ui-fields';
import { type KeyboardEvent, useLayoutEffect, useRef } from 'react';

import type { LayerValues } from '../model/layer-values';

const WAYS: Readonly<Record<string, 1 | -1 | undefined>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};

/**
 * What an arrow key on a slider changes its value by: one, with ⇧ ten, not
 * a place along it, which may be less than the value has. Taken from the
 * slider when it is one; 0 for any other key.
 */
export function arrowStep(event: KeyboardEvent): number {
  const way = WAYS[event.key];
  if (!way || event.altKey || event.metaKey || event.ctrlKey) return 0;
  event.preventDefault();
  event.stopPropagation();
  return way * (event.shiftKey ? 10 : 1);
}

/** Places along a slider, each way from its start: finer than any screen shows it. */
const PLACES = 1000;

/**
 * A value in one line: its name, a slider whose places are the value's own
 * (`toSlider`, `fromSlider`: 0–1 along it, or −1–1 where it goes both ways),
 * and its number. The arrow keys change it by one, with ⇧ by ten.
 */
export function ValueLine({
  id,
  name,
  value,
  unit,
  least,
  most,
  both = false,
  toSlider,
  fromSlider,
  disabled = false,
  onPress,
  onChange,
  of,
  keys = [],
  className,
}: {
  id: string;
  name: string;
  value: number;
  unit?: string;
  /** What can be typed. */
  least: number;
  most: number;
  /** It goes both ways from its middle. */
  both?: boolean;
  toSlider: (value: number) => number;
  fromSlider: (at: number) => number;
  disabled?: boolean;
  /** The slider is held, or let go of. */
  onPress?: (down: boolean) => void;
  onChange: (value: number) => void;
  /** The layer it is a value of, and which (`keys`): it is put back alone, and its name held looks at the photo without it. */
  of?: LayerValues;
  keys?: readonly string[];
  className?: string;
}) {
  const t = useT();
  const held = useHeldName(of?.without(keys), name);
  const root = useRef<HTMLDivElement>(null);
  const said = `${value}${unit ? ` ${unit}` : ''}`;
  // What the slider's place says is no number of the value's.
  useLayoutEffect(() => {
    root.current
      ?.querySelector('[data-slot="slider"] input')
      ?.setAttribute('aria-valuetext', said);
  });
  const at = Math.round(
    Math.max(both ? -1 : 0, Math.min(1, toSlider(value))) * PLACES,
  );
  return (
    <div
      ref={root}
      data-value={id}
      className={cn(
        'relative flex h-9 items-center gap-2 pointer-coarse:h-11',
        disabled && 'opacity-50',
        className,
      )}
    >
      <label
        {...held}
        htmlFor={id}
        className={cn(
          'min-w-24 shrink-0 text-(length:--text-ui) whitespace-nowrap',
          of && HELD_CLASS,
        )}
      >
        {name}
      </label>
      <Slider
        aria-label={name}
        disabled={disabled}
        min={both ? -PLACES : 0}
        max={PLACES}
        value={[at]}
        onPointerDownCapture={(event) => {
          if (event.button !== 0 || disabled) return;
          const { pointerId } = event;
          onPress?.(true);
          const end = (up: PointerEvent) => {
            if (up.pointerId !== pointerId) return;
            window.removeEventListener('pointerup', end, true);
            window.removeEventListener('pointercancel', end, true);
            // After its last move.
            setTimeout(() => onPress?.(false));
          };
          window.addEventListener('pointerup', end, true);
          window.addEventListener('pointercancel', end, true);
        }}
        onKeyDownCapture={(event) => {
          const by = arrowStep(event);
          if (!by) return;
          onChange(Math.min(most, Math.max(least, Math.round(value) + by)));
        }}
        onValueChange={(next) => {
          const place = Array.isArray(next) ? next[0] : Number(next);
          const to = fromSlider(place / PLACES);
          if (to !== value) onChange(to);
        }}
        className="min-w-0 flex-1"
      />
      <NumberInput
        id={id}
        label={name}
        value={value}
        min={least}
        max={most}
        disabled={disabled}
        onChange={onChange}
        className={cn(
          'w-13 shrink-0 [&>input]:px-1.5 [&>input]:text-right [&>input]:[appearance:textfield] [&>input]:[&::-webkit-inner-spin-button]:hidden pointer-coarse:[&>input]:h-11',
        )}
      />
      {unit ? (
        <span
          aria-hidden="true"
          className="w-3 shrink-0 text-2xs text-muted-foreground"
        >
          {unit}
        </span>
      ) : null}
      {of && keys.some((key) => of.changed(key)) ? (
        <ResetButton
          label={t('Reset {name}', { name: name.toLowerCase() }, 'setting')}
          onClick={() => {
            // The button goes: the keyboard stays with the value.
            const number = document.getElementById(id);
            if (number && !window.matchMedia('(pointer: coarse)').matches) {
              focusAfterEdit(number);
            }
            of.reset(keys);
          }}
        />
      ) : null}
    </div>
  );
}
