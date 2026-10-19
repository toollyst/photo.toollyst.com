'use client';

import type { Size, Stroke } from '@photo/engine';
import { Slider } from '@photo/ui/components/slider';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { BrushIcon, EraserIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../../shared/i18n';
import { keyCommand, useKeyLabels } from '../../../shared/keymap';
import { BRUSH_KEYS, BRUSH_SIZE, useBrush } from '../model/brush';
import { MaskTint } from './mask-tint';

type BrushHandlesProps = {
  strokes: Stroke[];
  /** The mask's soft edge and invert, for the tint. */
  feather: number;
  invert: boolean;
  /** Tints where the layer shows. */
  tinted: boolean;
  /** The image painted on, in pixels. */
  image: Size;
  label: string;
  /** Called once per stroke, when the pointer lifts. */
  onStroke: (strokes: Stroke[]) => void;
  /**
   * The brush's own bar (paint or erase, size) at the bottom. Left out, it
   * shows; a screen that sets the brush elsewhere hides it.
   */
  bar?: boolean;
};

/** Points closer than this (in 0–1 of the shorter side) add nothing to a stroke. */
const MIN_GAP = 0.003;

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Paints a brush mask on the photo, with a mouse, pen or finger. The painted
 * area shows tinted; each stroke is one undo.
 */
export function BrushHandles({
  strokes,
  feather,
  invert,
  tinted,
  image,
  label,
  onStroke,
  bar = true,
}: BrushHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLDivElement>(null);
  const { erase, size, setErase, setSize } = useBrush();
  const [live, setLive] = useState<Stroke | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const shorter = Math.min(image.width, image.height);

  const keyOf = useKeyLabels();
  const keys = {
    smaller: keyOf(BRUSH_KEYS.smaller.id),
    larger: keyOf(BRUSH_KEYS.larger.id),
    swap: keyOf(BRUSH_KEYS.swap.id),
  };

  // As in photo editors: [ and ] resize the brush (⇧ by 5), X swaps paint
  // and erase; the keys are the keymap's.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      const brush = useBrush.getState();
      const step = event.shiftKey ? 5 : 1;
      const id = keyCommand(event);
      if (id === BRUSH_KEYS.smaller.id) brush.setSize(brush.size - step);
      else if (id === BRUSH_KEYS.larger.id) brush.setSize(brush.size + step);
      else if (id === BRUSH_KEYS.swap.id) brush.setErase(!brush.erase);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const at = (event: { clientX: number; clientY: number }) => {
    const bounds = areaRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const p = at(event);
    if (!p) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const points = [round(p.x), round(p.y)];
    const stroke: Stroke = { erase, size, points };
    setLive({ ...stroke });
    const move = (e: PointerEvent) => {
      const q = at(e);
      if (!q) return;
      setCursor(q);
      const lx = points[points.length - 2];
      const ly = points[points.length - 1];
      const gap = Math.hypot(
        ((q.x - lx) * image.width) / shorter,
        ((q.y - ly) * image.height) / shorter,
      );
      if (gap < MIN_GAP) return;
      points.push(round(q.x), round(q.y));
      setLive({ ...stroke, points: [...points] });
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      setLive(null);
      onStroke([...strokes, { ...stroke, points: [...points] }]);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end, { once: true });
    target.addEventListener(
      'pointercancel',
      () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', end);
        setLive(null);
      },
      { once: true },
    );
  };

  // The brush circle, as a share of the shown photo's width.
  const diameter = (size / 100) * (shorter / image.width) * 100;
  const shown = live ? [...strokes, live] : strokes;

  return (
    <div
      ref={areaRef}
      role="application"
      aria-roledescription={t('brush mask')}
      aria-label={[
        t('{label}. Paint where the layer shows; Erase takes it back.', {
          label,
        }),
        keys.smaller && keys.larger
          ? t('{smaller} and {larger} change the brush size.', {
              smaller: keys.smaller,
              larger: keys.larger,
            })
          : null,
        keys.swap
          ? t('{key} swaps paint and erase.', { key: keys.swap })
          : null,
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid="brush-handles"
      data-strokes={strokes.length}
      className="absolute inset-0 cursor-none touch-none select-none"
      onPointerDown={onPointerDown}
      onPointerMove={(event) => setCursor(at(event))}
      onPointerLeave={() => setCursor(null)}
    >
      {tinted ? (
        <MaskTint
          mask={{ kind: 'brush', value: shown }}
          feather={feather}
          invert={invert}
          image={image}
        />
      ) : null}
      {cursor ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute aspect-square -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45)]"
          style={{
            left: `${cursor.x * 100}%`,
            top: `${cursor.y * 100}%`,
            width: `${diameter}%`,
          }}
        />
      ) : null}
      {bar ? (
        <div
          data-testid="brush-bar"
          className="absolute bottom-2 left-1/2 flex w-max -translate-x-1/2 cursor-default items-center gap-2 rounded-full border bg-background/95 p-1 pr-3 shadow-md"
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => {
            event.stopPropagation();
            setCursor(null);
          }}
        >
          <ToggleGroup
            aria-label={t('Brush')}
            variant="outline"
            size="sm"
            spacing={0}
            value={[erase ? 'erase' : 'paint']}
            onValueChange={(next) => {
              if (next[0]) setErase(next[0] === 'erase');
            }}
          >
            <ToggleGroupItem
              value="paint"
              title={
                keys.swap
                  ? t('Paint ({key} swaps)', { key: keys.swap })
                  : t('Paint')
              }
              className="rounded-l-full whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
            >
              <BrushIcon />
              {t('Paint')}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="erase"
              title={
                keys.swap
                  ? t('Erase ({key} swaps)', { key: keys.swap })
                  : t('Erase')
              }
              className="rounded-r-full whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
            >
              <EraserIcon />
              {t('Erase')}
            </ToggleGroupItem>
          </ToggleGroup>
          <Slider
            aria-label={t('Brush size')}
            title={
              keys.smaller && keys.larger
                ? t('Brush size ({smaller} and {larger})', {
                    smaller: keys.smaller,
                    larger: keys.larger,
                  })
                : t('Brush size')
            }
            value={[size]}
            min={BRUSH_SIZE.min}
            max={BRUSH_SIZE.max}
            step={1}
            onValueChange={(next) =>
              setSize(Array.isArray(next) ? next[0] : next)
            }
            className="shrink-0 data-horizontal:w-20"
          />
        </div>
      ) : null}
    </div>
  );
}
