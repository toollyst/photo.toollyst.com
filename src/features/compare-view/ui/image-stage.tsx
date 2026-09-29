'use client';

import { ArrowLeftRightIcon } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import type { ImageAsset } from '@/src/shared/lib/image';
import { cn } from '@/src/shared/lib/utils';

type Box = { left: number; top: number; width: number; height: number };

type ImageStageProps = {
  asset: ImageAsset;
  /** Shown on the left of the divider while comparing. */
  compareWith?: ImageAsset | null;
  comparing: boolean;
  labels: { before: string; after: string };
  alt: string;
  className?: string;
  /** Overlays such as status chips. */
  children?: React.ReactNode;
};

/** Fits the image into the stage without upscaling, and compares it with another image. */
export function ImageStage({
  asset,
  compareWith,
  comparing,
  labels,
  alt,
  className,
  children,
}: ImageStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [position, setPosition] = useState(50);
  const { width, height } = asset;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const style = getComputedStyle(stage);
      const padX = Number.parseFloat(style.paddingLeft);
      const padY = Number.parseFloat(style.paddingTop);
      const w = stage.clientWidth - padX * 2;
      const h = stage.clientHeight - padY * 2;
      if (w <= 0 || h <= 0) return;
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
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden bg-checkerboard p-6',
        className,
      )}
    >
      {children}
      {box ? (
        <div
          className={cn('absolute', active && 'cursor-ew-resize touch-none')}
          style={box}
          onPointerDown={onPointerDown}
        >
          {active && compareWith ? (
            <>
              <Image
                src={compareWith.url}
                alt={labels.before}
                fill
                unoptimized
                className="object-contain"
              />
              <div
                className="absolute inset-0"
                style={{ clipPath: `inset(0 0 0 ${position}%)` }}
              >
                <Image
                  src={asset.url}
                  alt={labels.after}
                  fill
                  unoptimized
                  className="object-contain"
                />
              </div>
              <div
                className="absolute inset-y-0 -ml-px w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]"
                style={{ left: `${position}%` }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Compare position"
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
            <Image
              src={asset.url}
              alt={alt}
              fill
              unoptimized
              className="object-contain drop-shadow-lg"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
