'use client';

import type { Rect } from '@photo/engine';
import { ArrowLeftRightIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { Rulers } from './rulers';
import { type StageImage, StageLayer } from './stage-image';

type Box = { left: number; top: number; width: number; height: number };

type ImageStageProps = {
  image: StageImage;
  /** Shown on the left of the divider while comparing. */
  compareWith?: StageImage | null;
  comparing: boolean;
  labels: { before: string; after: string };
  alt: string;
  className?: string;
  /** Overlays such as status chips. */
  children?: React.ReactNode;
  /** Drawn over the image itself, in its box, e.g. crop handles. */
  overlay?: React.ReactNode;
  /**
   * Rulers along the top and left, in image pixels, marking `highlight` (0–1
   * units of the image). They sit in the stage's padding, so the image never
   * moves when they come and go.
   */
  rulers?: { highlight?: Rect | null } | null;
  /** Pixels are being worked out; said to assistive tech (and tests) at once. */
  busy?: boolean;
};

/** Fits the image into the stage without upscaling, compares it with another image and hosts on-image overlays. */
export function ImageStage({
  image,
  compareWith,
  comparing,
  labels,
  alt,
  className,
  children,
  overlay,
  rulers,
  busy = false,
}: ImageStageProps) {
  const t = useT();
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [position, setPosition] = useState(50);
  const { width, height } = image;

  // Before paint, so a new picture never shows an empty stage for a frame.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const style = getComputedStyle(stage);
      const padX = Number.parseFloat(style.paddingLeft);
      const padY = Number.parseFloat(style.paddingTop);
      const w = stage.clientWidth - padX * 2;
      const h = stage.clientHeight - padY * 2;
      if (w <= 0 || h <= 0) return;
      setStageSize({ width: stage.clientWidth, height: stage.clientHeight });
      const scale = Math.min(w / width, h / height, 1);
      const fw = width * scale;
      const fh = height * scale;
      setBox({
        left: padX + (w - fw) / 2,
        top: padY + (h - fh) / 2,
        width: fw,
        height: fh,
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [width, height]);

  const active = comparing && !!compareWith;
  const clamp = (value: number) => Math.max(0, Math.min(100, value));

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!active) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const update = (x: number) => {
      const rect = target.getBoundingClientRect();
      setPosition(clamp(((x - rect.left) / rect.width) * 100));
    };
    update(event.clientX);
    const move = (e: PointerEvent) => update(e.clientX);
    target.addEventListener('pointermove', move);
    target.addEventListener(
      'pointerup',
      () => target.removeEventListener('pointermove', move),
      { once: true },
    );
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 2;
    const next: Record<string, number> = {
      ArrowLeft: position - step,
      ArrowRight: position + step,
      Home: 0,
      End: 100,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    setPosition(clamp(next[event.key]));
  };

  return (
    <div
      ref={stageRef}
      aria-busy={busy}
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden bg-checkerboard p-6',
        className,
      )}
    >
      {children}
      {box && rulers && !active ? (
        <Rulers
          stage={stageRef.current}
          stageSize={stageSize}
          box={box}
          image={image}
          highlight={rulers.highlight}
        />
      ) : null}
      {box ? (
        <div
          className={cn('absolute', active && 'cursor-ew-resize touch-none')}
          style={box}
          onPointerDown={onPointerDown}
        >
          {active && compareWith ? (
            <>
              <StageLayer image={compareWith} alt={labels.before} size={box} />
              <div
                className="absolute inset-0"
                style={{ clipPath: `inset(0 0 0 ${position}%)` }}
              >
                <StageLayer image={image} alt={labels.after} size={box} />
              </div>
              <div
                className="absolute inset-y-0 -ml-px w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]"
                style={{ left: `${position}%` }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t('Compare position')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(position)}
                  onKeyDown={onKeyDown}
                  className="absolute top-1/2 left-1/2 grid size-8 -translate-1/2 place-items-center rounded-full border-2 border-white bg-brand text-brand-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-brand/40"
                >
                  <ArrowLeftRightIcon className="size-4" />
                </div>
              </div>
              <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white">
                {labels.before}
              </span>
              <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white">
                {labels.after}
              </span>
            </>
          ) : (
            <>
              <StageLayer
                image={image}
                alt={alt}
                size={box}
                className="drop-shadow-lg"
              />
              {overlay}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
