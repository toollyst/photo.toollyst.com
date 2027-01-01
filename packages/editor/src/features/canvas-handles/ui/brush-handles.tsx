'use client';

import type { Size, Stroke } from '@photo/engine';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { ValueSlider } from '@photo/ui-fields';
import { BrushIcon, EraserIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { follow } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { keyCommand, useKeyLabels } from '../../../shared/keymap';
import { isTypingTarget } from '../../../shared/lib/keyboard';
import { boxOn, flatAt } from '../../../shared/lib/stage-turn';
import {
  BRUSH_KEYS,
  BRUSH_SIZE,
  brushOf,
  setBrush,
  useBrush,
} from '../model/brush';
import { MaskTint } from './mask-tint';

type BrushHandlesProps = {
  /** Whose brush it is: each tool keeps its own size. */
  tool: string;
  strokes: readonly Stroke[];
  /** The mask's soft edge and invert, for the tint. */
  feather: number;
  invert: boolean;
  /** Tints where the layer shows. */
  tinted: boolean;
  /** What the strokes and the one under the hand are seen as, when it isn't a tint. */
  shown?: (live: Stroke | null) => React.ReactNode;
  /** The image painted on, in pixels. */
  image: Size;
  label: string;
  /** What painting does, said already, where it isn't a mask of the layer. */
  about?: string;
  /** Erase paints too, another way (blurry, not sharp): its stroke is tinted as the other's is. */
  bothPaint?: boolean;
  /** One stroke more, when the pointer lifts; none for one called off. `alt`: pressed with ⌥. */
  onStroke: (stroke: Stroke, how: { alt: boolean }) => void;
  /** Whether a press paints; asked as it goes down (it can say why not). */
  onPress?: () => boolean;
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
  tool,
  strokes,
  feather,
  invert,
  tinted,
  shown,
  image,
  label,
  about,
  bothPaint = false,
  onStroke,
  onPress,
  bar = true,
}: BrushHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLDivElement>(null);
  /** Where the last stroke ended. */
  const ended = useRef<number[] | null>(null);
  const { erase, size } = useBrush(tool);
  const [live, setLive] = useState<Stroke | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const shorter = Math.min(image.width, image.height);

  const keyOf = useKeyLabels();
  const keys = {
    smaller: keyOf(BRUSH_KEYS.smaller.id),
    larger: keyOf(BRUSH_KEYS.larger.id),
    swap: keyOf(BRUSH_KEYS.swap.id),
  };

  // As in photo editors: [ and ] resize the brush, X swaps paint
  // and erase; the keys are the keymap's.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // On its size's slider too: only a text is typed in.
      if (isTypingTarget(event.target)) return;
      const brush = brushOf(tool);
      const id = keyCommand(event);
      if (id === BRUSH_KEYS.smaller.id) {
        setBrush(tool, { size: brush.size - 1 });
      } else if (id === BRUSH_KEYS.larger.id) {
        setBrush(tool, { size: brush.size + 1 });
      } else if (id === BRUSH_KEYS.swap.id) {
        setBrush(tool, { erase: !brush.erase });
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tool]);

  const at = (event: { clientX: number; clientY: number }) => {
    const bounds = areaRef.current && boxOn(areaRef.current);
    if (!bounds) return null;
    return {
      x: (flatAt(event).x - bounds.left) / bounds.width,
      y: (flatAt(event).y - bounds.top) / bounds.height,
    };
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const p = at(event);
    if (!p) return;
    event.preventDefault();
    event.stopPropagation();
    if (onPress && !onPress()) return;
    const { altKey: alt } = event;
    // ⇧: on from where the last one ended, straight.
    const from = event.shiftKey ? ended.current : null;
    const points = [...(from ?? []), round(p.x), round(p.y)];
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
    follow(event, {
      of: [],
      move,
      end: (done) => {
        setLive(null);
        if (!done) return;
        ended.current = points.slice(-2);
        onStroke({ ...stroke, points: [...points] }, { alt });
      },
    });
  };

  // The brush circle, as a share of the shown photo's width.
  const diameter = (size / 100) * (shorter / image.width) * 100;
  const painted = live
    ? [...strokes, bothPaint ? { ...live, erase: false } : live]
    : strokes;

  return (
    <div
      ref={areaRef}
      role="application"
      aria-roledescription={t('brush mask')}
      aria-label={[
        about ??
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
      {shown?.(live)}
      {tinted ? (
        <MaskTint
          mask={{ kind: 'brush', value: [...painted] }}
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
              if (next[0]) setBrush(tool, { erase: next[0] === 'erase' });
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
          <ValueSlider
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
              setBrush(tool, { size: Array.isArray(next) ? next[0] : next })
            }
            className="shrink-0 data-horizontal:w-20"
          />
        </div>
      ) : null}
    </div>
  );
}
