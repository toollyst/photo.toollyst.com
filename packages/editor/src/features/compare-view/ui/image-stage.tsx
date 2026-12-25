'use client';

import type { Rect } from '@photo/engine';
import { ArrowLeftRightIcon } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { canGlide, glide, seenAt } from '../lib/glide';
import {
  type StageGeometry,
  useStageGestures,
} from '../lib/use-stage-gestures';
import {
  boxOf,
  FIT_VIEW,
  nextZoom,
  panBy,
  type StageArea,
  scaleOf,
  zoomAt,
} from '../lib/view';
import { noteLaidOut, useStageView, viewOf } from '../model/view';
import { Rulers } from './rulers';
import { type StageImage, StageLayer } from './stage-image';

/** What a press on a zoomable stage does instead of reaching the overlays. */
type StageHand = 'pan' | 'zoom';

/**
 * Another picture the stage is laid out for, which `image` is only a part
 * of: the whole photo it was cropped from, while its frame is set.
 */
export type StageGround = {
  /** How large that is, in its own pixels. */
  size: { width: number; height: number };
  /** It, drawn: under the image, filling the stage's box. */
  picture: React.ReactNode;
  /**
   * Where the image is on it: 0–1 of it, then turned round its own middle,
   * clockwise, in degrees. Null: not seen, its pixels kept for when it is.
   */
  at: { box: Rect; turn: number } | null;
};

type ImageStageProps = {
  image: StageImage;
  /** What it is a part of, when that is what is looked at. */
  ground?: StageGround | null;
  /** Shown on the left of the divider while comparing. */
  compareWith?: StageImage | null;
  comparing: boolean;
  labels: { before: string; after: string };
  alt: string;
  className?: string;
  /** For room round the picture that is measured (padding). */
  style?: React.CSSProperties;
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
  /**
   * Zoom and pan, kept under this id (the photo's) for the visit: ⌘-scroll
   * and pinches zoom, scrolling pans. The picture and every overlay sit in
   * one box, so they stay together at any zoom. Left out, it fits.
   */
  zoom?: string;
  /** A press drags the picture (`pan`) or zooms it (`zoom`), as the hand and the magnifier do. */
  hand?: StageHand | null;
  /** Called once the picture shows (a steady function). */
  onDrawn?: () => void;
  /**
   * More or less room round the picture (a phone's sheet comes and goes):
   * it moves there by transform alone, and is laid out and drawn once, as
   * it arrives.
   */
  glides?: boolean;
};

/** A press that moves less than this (in CSS px) is a click. */
const CLICK = 3;

type StageSize = { width: number; height: number };

/** The stage's size, and the part inside its padding that pictures fit. */
type Room = { stage: StageSize; inner: StageArea };

const sameRoom = (a: Room, b: Room) =>
  a.stage.width === b.stage.width &&
  a.stage.height === b.stage.height &&
  a.inner.left === b.inner.left &&
  a.inner.top === b.inner.top &&
  a.inner.width === b.inner.width &&
  a.inner.height === b.inner.height;

/** The part of a box (stage pixels) that is on a stage of `stage` size, in the box's own pixels. */
function visiblePart(box: StageArea, stage: StageSize) {
  const x = Math.max(0, -box.left);
  const y = Math.max(0, -box.top);
  return {
    x,
    y,
    width: Math.max(0, Math.min(box.width, stage.width - box.left) - x),
    height: Math.max(0, Math.min(box.height, stage.height - box.top) - y),
  };
}

/** What of `part` (in a box's own pixels) is in the box. */
function overlapOf(part: Rect, box: { width: number; height: number }): Rect {
  const x = Math.max(0, part.x);
  const y = Math.max(0, part.y);
  return {
    x,
    y,
    width: Math.max(0, Math.min(box.width, part.x + part.width) - x),
    height: Math.max(0, Math.min(box.height, part.y + part.height) - y),
  };
}

/**
 * Fits the image into the stage without upscaling, or zooms and pans it,
 * compares it with another image and hosts on-image overlays.
 */
export function ImageStage({
  image,
  ground,
  compareWith,
  comparing,
  labels,
  alt,
  className,
  style,
  children,
  overlay,
  rulers,
  busy = false,
  zoom,
  hand,
  onDrawn,
  glides = false,
}: ImageStageProps) {
  const t = useT();
  const stageRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Room | null>(null);
  /** On its way to another room by transform, laid out in the one before. */
  const gliding = useRef<{ to: Room; motion: Animation } | null>(null);
  /** Laid out in its new room already: where it is seen to come from. */
  const comingFrom = useRef<StageArea | null>(null);
  const [position, setPosition] = useState(50);
  /** What the stage is laid out for. */
  const laidOut = ground?.size ?? image;
  const { width, height } = laidOut;
  const view = useStageView((s) =>
    zoom ? (s.views[zoom] ?? FIT_VIEW) : FIT_VIEW,
  );

  const arrange = useEffectEvent((next: Room) => {
    const there = gliding.current?.to ?? area;
    if (there && sameRoom(there, next)) return;
    const picture = boxRef.current;
    if (
      !glides ||
      !area ||
      !picture ||
      area.stage.width !== next.stage.width ||
      area.stage.height !== next.stage.height ||
      !canGlide()
    ) {
      setArea(next);
      return;
    }
    const laid = boxOf(view, area.inner, laidOut);
    const from = seenAt(picture);
    // Zoomed past the stage, only what is on it is drawn. With more room
    // below, the picture comes down from under the top: laid out and drawn
    // first, then it moves, so nothing of it is missing on the way.
    const part = visiblePart(laid, area.stage);
    if (part.height < laid.height && next.inner.height > area.inner.height) {
      comingFrom.current = from;
      setArea(next);
      return;
    }
    const motion = glide(picture, laid, from, boxOf(view, next.inner, laidOut));
    if (!motion) {
      setArea(next);
      return;
    }
    gliding.current?.motion.cancel();
    gliding.current = { to: next, motion };
    motion.onfinish = () => setArea(next);
  });

  // Before paint, so a new picture never shows an empty stage for a frame.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const style = getComputedStyle(stage);
      const padX = Number.parseFloat(style.paddingLeft);
      const padY = Number.parseFloat(style.paddingTop);
      // Each side's own padding: more room may be kept under the picture
      // for what floats there (the dock).
      const w =
        stage.clientWidth - padX - Number.parseFloat(style.paddingRight);
      const h =
        stage.clientHeight - padY - Number.parseFloat(style.paddingBottom);
      if (w <= 0 || h <= 0) return;
      arrange({
        stage: { width: stage.clientWidth, height: stage.clientHeight },
        inner: { left: padX, top: padY, width: w, height: h },
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // Laid out where it glided to: the transform goes in the same frame.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as it is laid out again
  useLayoutEffect(() => {
    gliding.current?.motion.cancel();
    gliding.current = null;
    const from = comingFrom.current;
    comingFrom.current = null;
    if (!from || !area || !boxRef.current) return;
    const laid = boxOf(view, area.inner, laidOut);
    const motion = glide(boxRef.current, laid, from, laid);
    // Its last place is its own: nothing is left on it.
    if (motion) motion.onfinish = () => motion.cancel();
  }, [area]);
  // Another picture or view on the way: it is there at once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what the way was worked out for
  useLayoutEffect(() => {
    if (gliding.current) setArea(gliding.current.to);
  }, [width, height, view]);

  // Where the picture is, fitted or zoomed and panned. Every overlay is
  // drawn in this box, so they all follow it at any zoom.
  const box = area ? boxOf(view, area.inner, laidOut) : null;
  const scale = area ? scaleOf(view, area.inner, laidOut) : 1;
  // Only the part of the box on the stage is drawn.
  const clip = box && area ? visiblePart(box, area.stage) : null;

  // Where the picture is on its ground, in the box's own pixels: clipped to
  // the stage as the ground is, but where it is turned. Not seen on it, it
  // is as it will be once it is.
  const at = ground?.at;
  const within = at &&
    box && {
      left: at.box.x * box.width,
      top: at.box.y * box.height,
      width: at.box.width * box.width,
      height: at.box.height * box.height,
    };
  const partOn =
    within && clip && !at.turn
      ? overlapOf(
          {
            x: clip.x - within.left,
            y: clip.y - within.top,
            width: clip.width,
            height: clip.height,
          },
          within,
        )
      : null;

  // What the gestures and the zoom readout go by, once laid out.
  const geometry = useRef<StageGeometry | null>(null);
  useLayoutEffect(() => {
    geometry.current = area
      ? { area: area.inner, image: { width, height } }
      : null;
    if (!zoom || !geometry.current) return;
    noteLaidOut(zoom, geometry.current);
    const seen = scale >= 1 && !!clip && clip.width > 0 && clip.height > 0;
    useStageView.getState().report(
      zoom,
      scale,
      seen
        ? {
            x: clip.x / (width * scale),
            y: clip.y / (height * scale),
            width: clip.width / (width * scale),
            height: clip.height / (height * scale),
          }
        : null,
    );
  }, [area, width, height, zoom, scale, clip]);
  useStageGestures(stageRef, zoom, geometry);

  /** The hand drags the picture; the magnifier zooms in where clicked, out with Alt, or by dragging sideways. */
  const onHandDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const shape = geometry.current;
    if (!zoom || !hand || !stage || !shape || event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    // The closed hand, for as long as the press lasts.
    target.dataset.pressed = '';
    const bounds = stage.getBoundingClientRect();
    const from = {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    };
    const start = viewOf(zoom);
    const startScale = scaleOf(start, shape.area, shape.image);
    const { set } = useStageView.getState();
    let moved = false;
    const move = (e: PointerEvent) => {
      const dx = e.clientX - bounds.left - from.x;
      const dy = e.clientY - bounds.top - from.y;
      if (!moved && Math.hypot(dx, dy) < CLICK) return;
      moved = true;
      set(
        zoom,
        hand === 'zoom'
          ? zoomAt(
              start,
              startScale * Math.exp(dx / 150),
              shape.area,
              shape.image,
              from,
            )
          : panBy(start, dx, dy, shape.area, shape.image),
      );
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      delete target.dataset.pressed;
    };
    target.addEventListener('pointermove', move);
    target.addEventListener(
      'pointerup',
      (e: PointerEvent) => {
        end();
        if (moved || hand !== 'zoom') return;
        set(
          zoom,
          zoomAt(
            start,
            nextZoom(startScale, e.altKey ? -1 : 1),
            shape.area,
            shape.image,
            from,
          ),
        );
      },
      { once: true },
    );
    target.addEventListener('pointercancel', end, { once: true });
  };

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
      data-stage
      data-zoom={zoom ? scale : undefined}
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden bg-checkerboard p-6',
        // Pinches zoom the picture, not the page.
        zoom && 'touch-none',
        className,
      )}
      style={style}
    >
      {children}
      {box && area && rulers && !active ? (
        <Rulers
          stage={stageRef.current}
          stageSize={area.stage}
          box={box}
          image={laidOut}
          highlight={rulers.highlight}
        />
      ) : null}
      {box ? (
        <div
          ref={boxRef}
          className={cn('absolute', active && 'cursor-ew-resize touch-none')}
          style={box}
          onPointerDown={onPointerDown}
        >
          {active && compareWith ? (
            <>
              <StageLayer
                image={compareWith}
                alt={labels.before}
                size={box}
                clip={clip}
              />
              <div
                className="absolute inset-0"
                style={{ clipPath: `inset(0 0 0 ${position}%)` }}
              >
                <StageLayer
                  image={image}
                  alt={labels.after}
                  size={box}
                  clip={clip}
                />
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
              <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-2xs whitespace-nowrap text-white">
                {labels.before}
              </span>
              <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-2xs whitespace-nowrap text-white">
                {labels.after}
              </span>
            </>
          ) : (
            <>
              {ground?.picture}
              {/* One element whatever it is on, so what is drawn in it stays. */}
              <div
                key="picture"
                className={cn(
                  within ? 'absolute' : 'contents',
                  ground && !within && 'invisible',
                )}
                style={
                  within ? { ...within, rotate: `${at.turn}deg` } : undefined
                }
              >
                <StageLayer
                  image={image}
                  alt={alt}
                  size={within ?? box}
                  clip={within ? partOn : clip}
                  className={ground ? undefined : 'drop-shadow-lg'}
                  onDrawn={onDrawn}
                />
              </div>
              {overlay}
            </>
          )}
        </div>
      ) : null}
      {zoom && hand ? (
        // Over the picture and its handles, under the chips and tool options.
        <div
          data-testid="stage-hand"
          aria-hidden="true"
          onPointerDown={onHandDown}
          className={cn(
            'absolute inset-0 z-19 touch-none select-none',
            hand === 'pan'
              ? 'cursor-grab data-pressed:cursor-grabbing'
              : 'cursor-zoom-in',
          )}
        />
      ) : null}
    </div>
  );
}
