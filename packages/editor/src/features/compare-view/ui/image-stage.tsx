'use client';

import type { Rect } from '@photo/engine';
import { ArrowLeftRightIcon } from 'lucide-react';
import {
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useT } from '../../../shared/i18n';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import { useScreenRatio } from '../../../shared/lib/hooks/use-screen-ratio';
import {
  boxOn,
  flatAt,
  flatBounds,
  isTurned,
  noteStageTurn,
  type ViewTurn,
} from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';
import { useTools } from '../../../shared/tools';
import { canGlide, glide, seenAt } from '../lib/glide';
import { besidePanes } from '../lib/panes';
import { onPixels, outToPixels, pixelAt } from '../lib/pixels';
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
  type StageView,
  scaleOf,
  screenZoom,
  turnOf,
  turnTo,
  zoomAt,
} from '../lib/view';
import { noteLaidOut, useStageView, viewOf } from '../model/view';
import { Rulers, type StageRulers } from './rulers';
import { type StageImage, StageLayer, slotOf } from './stage-image';

/** What a press on a zoomable stage does instead of reaching the overlays. */
type StageHand = 'pan' | 'zoom' | 'turn';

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

/** Another picture in the image's place, for as long as it is looked at. */
export type StageLook = {
  /** What it is of, by a name of its own. */
  of: string;
  image: StageImage;
  /** Until then it is got ready out of sight. */
  shown: boolean;
};

/** The image and one as it was before, seen together. */
export type StageCompare = {
  /** Null until it is drawn. */
  before: StageImage | null;
  /** On the left of a line over the image, or a picture of its own beside it. */
  how: 'split' | 'beside';
  /** What each is, on it. */
  labels: { before: React.ReactNode; now: React.ReactNode };
};

type ImageStageProps = {
  image: StageImage;
  /** What it is a part of, when that is what is looked at. */
  ground?: StageGround | null;
  /**
   * A look at another picture: once it is drawn it is all that is seen, the
   * image and what is over it (`in-data-looking:`) kept under it. One of
   * another shape is fitted in the image's box.
   */
  look?: StageLook | null;
  /**
   * Compared: a press on the stage drags the view, both at once, and what
   * is over the image (`in-data-comparing:`) is for it to put away.
   */
  compare?: StageCompare | null;
  alt: string;
  className?: string;
  /** For room round the picture that is measured (padding). */
  style?: React.CSSProperties;
  /** Overlays such as status chips. */
  children?: React.ReactNode;
  /** Drawn over the image itself, in its box, e.g. crop handles. */
  overlay?: React.ReactNode;
  /**
   * Rulers along the top and left, over the image's own pixels. They sit in
   * the stage's padding, so the image never moves when they come and go.
   */
  rulers?: StageRulers | null;
  /** Pixels are being worked out; said to assistive tech (and tests) at once. */
  busy?: boolean;
  /**
   * Zoom and pan, kept under this id (the photo's) for the visit: ⌘-scroll
   * and pinches zoom, scrolling pans. The picture and every overlay sit in
   * one box, so they stay together at any zoom. Left out, it fits.
   */
  zoom?: string;
  /** A press drags the picture (`pan`), zooms it (`zoom`) or turns the view round its middle (`turn`). */
  hand?: StageHand | null;
  /** How many of the screen's pixels are one CSS pixel where it stands, in another window than the editor's. */
  ratio?: number;
  /** Another stage is worked on, this one only looked at beside it: how it is turned is nothing to a hand. */
  aside?: boolean;
  /** Called once the picture shows (a steady function). */
  onDrawn?: () => void;
  /** Called as one of the worker's pictures is on the screen, before it is painted, with its version (a steady function). */
  onFrame?: (version: string) => void;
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

/** The stage, where it is on the page, and the part inside its padding that pictures fit. */
type Room = { stage: StageArea; inner: StageArea };

/** Whether the stage is where it was on the page: a pixel's place on the screen goes by it. */
const sameOrigin = (a: Room, b: Room) =>
  a.stage.left === b.stage.left && a.stage.top === b.stage.top;

const sameRoom = (a: Room, b: Room) =>
  a.stage.width === b.stage.width &&
  a.stage.height === b.stage.height &&
  a.inner.left === b.inner.left &&
  a.inner.top === b.inner.top &&
  a.inner.width === b.inner.width &&
  a.inner.height === b.inner.height;

/** A view's box, on whole pixels of the screen where one of the picture's takes a whole number of them. */
function placed(
  view: StageView,
  room: StageArea,
  image: StageSize,
  origin: StageArea,
  ratio: number,
): StageArea {
  const box = boxOf(view, room, image);
  const zoom = screenZoom(scaleOf(view, room, image), ratio);
  return view.zoom !== null && Number.isInteger(zoom)
    ? onPixels(box, origin, ratio)
    : box;
}

/** The part of a box (stage pixels) that is in its `pane` of the stage, in the box's own pixels. */
function visiblePart(box: StageArea, pane: StageArea) {
  const x = Math.max(0, pane.left - box.left);
  const y = Math.max(0, pane.top - box.top);
  const right = pane.left + pane.width - box.left;
  const bottom = pane.top + pane.height - box.top;
  return {
    x,
    y,
    width: Math.max(0, Math.min(box.width, right) - x),
    height: Math.max(0, Math.min(box.height, bottom) - y),
  };
}

/** What a view is turned round: the middle of what it is fitted into, on a whole pixel of the screen, so mirrored or a quarter turned the picture's pixels stay the screen's. */
const pivotOf = (area: StageArea, origin: StageArea, ratio: number) => ({
  x: pixelAt(origin.left + area.left + area.width / 2, ratio) / ratio,
  y: pixelAt(origin.top + area.top + area.height / 2, ratio) / ratio,
});

/** The ways a handle stretches, an eighth of a turn apart, clockwise. */
const STRETCHES = ['ns', 'nesw', 'ew', 'nwse'] as const;

/** Each handle's cursor the way it is seen to stretch. */
function cursorsOf({ turn, flipped }: ViewTurn): Record<string, string> {
  const by = Math.round(turn / 45);
  return Object.fromEntries(
    STRETCHES.map((of, at) => {
      const seen = ((((flipped ? -at : at) + by) % 4) + 4) % 4;
      return [`--cursor-${of}`, `${STRETCHES[seen]}-resize`];
    }),
  );
}

/** A box of the stage turned as the view is, and what stands upright on it all the same (`stage-upright`). */
function turnedBox(
  box: StageArea,
  view: ViewTurn,
  pivot: { x: number; y: number },
  origin: StageArea,
): React.CSSProperties {
  if (!isTurned(view)) return {};
  const { turn, flipped } = view;
  return {
    transform: `rotate(${turn}deg)${flipped ? ' scaleX(-1)' : ''}`,
    transformOrigin: `${pivot.x - origin.left - box.left}px ${pivot.y - origin.top - box.top}px`,
    '--stage-back': `${flipped ? turn : -turn}deg`,
    '--stage-mirror': flipped ? '-1 1' : '1',
    ...cursorsOf(view),
  } as React.CSSProperties;
}

/** Says how the stage is turned before anything over the picture is laid out. */
function TurnNote({ view, x, y }: { view: ViewTurn; x: number; y: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { turn, flipped } = view;
  useLayoutEffect(() => {
    const stage = ref.current?.closest('[data-stage]');
    if (!stage) return;
    noteStageTurn(
      stage,
      isTurned({ turn, flipped }) ? { turn, flipped, center: { x, y } } : null,
    );
  }, [turn, flipped, x, y]);
  useLayoutEffect(() => {
    const stage = ref.current?.closest('[data-stage]');
    return () => {
      if (stage) noteStageTurn(stage, null);
    };
  }, []);
  return <span ref={ref} hidden />;
}

/** The whole of a stage as a pane of it. */
const wholeOf = ({ width, height }: StageSize): StageArea => ({
  left: 0,
  top: 0,
  width,
  height,
});

/** A box of the stage in a pane's own pixels. */
const inPane = (box: StageArea, pane: StageArea): StageArea => ({
  ...box,
  left: box.left - pane.left,
  top: box.top - pane.top,
});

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

/** A picture of its own shape, whole and in the middle of a box of another. */
function fittedIn(
  { width, height }: { width: number; height: number },
  box: { width: number; height: number },
): Rect {
  const scale = Math.min(box.width / width, box.height / height);
  const [w, h] = [width * scale, height * scale];
  // The same shape, but for a pixel lost to rounding: all of the box.
  if (box.width - w < 1 && box.height - h < 1) {
    return { x: 0, y: 0, width: box.width, height: box.height };
  }
  return {
    x: (box.width - w) / 2,
    y: (box.height - h) / 2,
    width: w,
    height: h,
  };
}

/** What one of two pictures is, on what is seen of it: in its corner, the one before on the left of a line. */
function StageLabel({
  side,
  clip,
  beside,
  children,
}: {
  side: 'before' | 'now';
  clip: Rect | null;
  beside: boolean;
  children: React.ReactNode;
}) {
  if (!clip) return null;
  const right = side === 'now' && !beside;
  return (
    <div
      data-compared={side}
      className={cn(
        'pointer-events-none absolute z-20 flex p-2',
        right && 'justify-end',
      )}
      // Each keeps to its half, however long what it says is.
      style={{
        left: right ? clip.x + clip.width / 2 : clip.x,
        top: clip.y,
        width: beside ? clip.width : clip.width / 2,
      }}
    >
      <p className="stage-upright m-0 min-w-0 rounded-md bg-black/60 px-2 py-0.5 text-2xs text-white [overflow-wrap:anywhere]">
        {children}
      </p>
    </div>
  );
}

/** How far past a picture its shadow is still seen, in px. */
const SHADOW = 32;
/** How long two pictures wait to stand side by side for the one before to be drawn. */
const BESIDE_WAIT_MS = 200;

/** Whether what a stage shows was drawn, by what it is of; asked again as another comes. */
function useDrawnSlot(image: StageImage | null | undefined) {
  const slot = image ? slotOf(image) : null;
  const [drawn, setDrawn] = useState<string | null>(null);
  // What was drawn of one that went is gone with it.
  if (!slot && drawn !== null) setDrawn(null);
  const onDrawn = useCallback(() => setDrawn(slot), [slot]);
  return [slot !== null && drawn === slot, onDrawn] as const;
}

/**
 * Fits the image into the stage without upscaling, or zooms and pans it,
 * shows another in its place or the two together, and hosts on-image
 * overlays.
 */
export function ImageStage({
  image,
  ground,
  look,
  compare,
  alt,
  className,
  style,
  children,
  overlay,
  rulers,
  busy = false,
  zoom,
  hand,
  aside = false,
  ratio: ratioThere,
  onDrawn,
  onFrame,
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
  /** Where the line between two is, in % of what is seen of them. */
  const [position, setPosition] = useState(50);
  const [lookDrawn, onLookDrawn] = useDrawnSlot(look?.image);
  const [beforeDrawn, onBeforeDrawn] = useDrawnSlot(compare?.before);
  // Side by side once the other is there to stand there, or after a while.
  const waited = useDelayed(compare?.how === 'beside', BESIDE_WAIT_MS);
  const beside = compare?.how === 'beside' && (beforeDrawn || waited);
  /** What the stage is laid out for. */
  const laidOut = ground?.size ?? image;
  const { width, height } = laidOut;
  const view = useStageView((s) =>
    zoom ? (s.views[zoom] ?? FIT_VIEW) : FIT_VIEW,
  );

  const turn = turnOf(view);
  const turned = isTurned(turn);

  /** How many of the screen's pixels are one CSS pixel. */
  const ratioHere = useScreenRatio();
  const ratio = ratioThere ?? ratioHere;
  /**
   * Where the picture is drawn in a room of the stage. At 100 % and whole
   * times it, not as it happens to fit, its pixels are the screen's: it
   * begins on one. The view itself stays where it was put, so pushes of
   * less than a pixel add up.
   */
  const boxIn = ({ stage }: Room, room: StageArea) =>
    placed(view, room, laidOut, stage, ratio);

  const arrange = useEffectEvent((next: Room) => {
    const there = gliding.current?.to ?? area;
    if (there && sameRoom(there, next) && sameOrigin(there, next)) return;
    const picture = boxRef.current;
    if (
      !glides ||
      (area && sameRoom(area, next)) ||
      beside ||
      !area ||
      !picture ||
      area.stage.width !== next.stage.width ||
      area.stage.height !== next.stage.height ||
      turned ||
      !canGlide()
    ) {
      setArea(next);
      return;
    }
    const laid = boxIn(area, area.inner);
    const from = seenAt(picture);
    // Zoomed past the stage, only what is on it is drawn. With more room
    // below, the picture comes down from under the top: laid out and drawn
    // first, then it moves, so nothing of it is missing on the way.
    const part = visiblePart(laid, wholeOf(area.stage));
    if (part.height < laid.height && next.inner.height > area.inner.height) {
      comingFrom.current = from;
      setArea(next);
      return;
    }
    const motion = glide(picture, laid, from, boxIn(next, next.inner));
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
      const { left, top } = stage.getBoundingClientRect();
      arrange({
        stage: {
          left,
          top,
          width: stage.clientWidth,
          height: stage.clientHeight,
        },
        inner: { left: padX, top: padY, width: w, height: h },
      });
    };
    measure();
    // Of the window it is in: another's would hear only when its own page is drawn.
    const { ResizeObserver: Sizes } = stage.ownerDocument.defaultView ?? window;
    const observer = new Sizes(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // Moved on the page with nothing about its size changed: where it is goes
  // for which of the screen's pixels the picture is on.
  useLayoutEffect(() => {
    // Nothing moves the stage while something on it is dragged: reading
    // where it is would lay the page out once more at every move.
    if (useTools.getState().dragging) return;
    const at = stageRef.current?.getBoundingClientRect();
    if (!at || !area || gliding.current) return;
    const { left, top } = at;
    if (left === area.stage.left && top === area.stage.top) return;
    setArea({ ...area, stage: { ...area.stage, left, top } });
  });

  // Laid out where it glided to: the transform goes in the same frame.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as it is laid out again
  useLayoutEffect(() => {
    gliding.current?.motion.cancel();
    gliding.current = null;
    const from = comingFrom.current;
    comingFrom.current = null;
    if (!from || !area || !boxRef.current || beside) return;
    const laid = boxIn(area, area.inner);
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
  const panes =
    area && beside ? besidePanes(area.inner, area.stage, laidOut) : null;
  /** What the image is fitted into, and what of the stage is its own. */
  const room = area
    ? (panes?.now ?? { area: area.inner, pane: wholeOf(area.stage) })
    : null;
  const box = area && room ? boxIn(area, room.area) : null;
  const scale = room ? scaleOf(view, room.area, laidOut) : 1;
  /** What a person reads: of the screen's own pixels, as all that goes by the zoom does. */
  const level = screenZoom(scale, ratio);
  // Only the part of the box on the stage is drawn, to whole pixels of the
  // screen: cut within one, the rest would be drawn between them.
  // Turned, as much as the stage reaches over in the picture's directions.
  const seenIn = (of: StageArea, pane: StageArea, fitted: StageArea) => {
    if (!area) return visiblePart(of, pane);
    const whole = outToPixels(pane, area.stage, ratio);
    if (!turned) return visiblePart(of, whole);
    const { x, y } = pivotOf(fitted, area.stage, ratio);
    const round = { x: x - area.stage.left, y: y - area.stage.top };
    return visiblePart(of, flatBounds(whole, round, turn));
  };
  const clip = box && room ? seenIn(box, room.pane, room.area) : null;
  /** The one before, on its own side: the same view of it. */
  const other = area &&
    panes && {
      pane: panes.before.pane,
      area: panes.before.area,
      box: boxIn(area, panes.before.area),
    };
  const pivot = area && room ? pivotOf(room.area, area.stage, ratio) : null;
  const otherPivot =
    area && other ? pivotOf(other.area, area.stage, ratio) : null;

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
    geometry.current = room
      ? {
          area: room.area,
          image: { width, height },
          ratio,
          ...(box && other
            ? {
                twin: {
                  pane: other.pane,
                  x: other.area.left - room.area.left,
                  y: other.area.top - room.area.top,
                },
              }
            : {}),
        }
      : null;
    if (!zoom || !geometry.current) return;
    noteLaidOut(zoom, geometry.current);
    const seen = level >= 1 && !!clip && clip.width > 0 && clip.height > 0;
    useStageView.getState().report(
      zoom,
      level,
      seen
        ? {
            x: clip.x / (width * scale),
            y: clip.y / (height * scale),
            width: clip.width / (width * scale),
            height: clip.height / (height * scale),
          }
        : null,
    );
  }, [room, box, other, width, height, zoom, scale, level, ratio, clip]);
  useStageGestures(stageRef, zoom, geometry);

  /** Compared, the stage is all for looking: a press drags the view. */
  const grabs = hand ?? (compare ? 'pan' : null);

  /** The hand drags the picture; the magnifier zooms in where clicked, out with Alt, or by dragging sideways. */
  const onHandDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const shape = geometry.current;
    if (!zoom || !grabs || !stage || !shape || event.button !== 0) return;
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
    const middle = {
      x: shape.area.left + shape.area.width / 2,
      y: shape.area.top + shape.area.height / 2,
    };
    const angleAt = (x: number, y: number) =>
      (Math.atan2(y - middle.y, x - middle.x) * 180) / Math.PI;
    const { set } = useStageView.getState();
    let moved = false;
    const move = (e: PointerEvent) => {
      const dx = e.clientX - bounds.left - from.x;
      const dy = e.clientY - bounds.top - from.y;
      if (!moved && Math.hypot(dx, dy) < CLICK) return;
      moved = true;
      if (grabs === 'turn') {
        const by = angleAt(from.x + dx, from.y + dy) - angleAt(from.x, from.y);
        set(
          zoom,
          turnTo(start, (start.turn ?? 0) + by, shape.area, shape.image, {
            steps: e.shiftKey ? 15 : undefined,
          }),
        );
        return;
      }
      set(
        zoom,
        grabs === 'zoom'
          ? zoomAt(
              start,
              startScale * Math.exp(dx / 150),
              shape.area,
              shape.image,
              from,
              shape.ratio,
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
        if (moved || grabs !== 'zoom') return;
        set(
          zoom,
          zoomAt(
            start,
            nextZoom(screenZoom(startScale, shape.ratio), e.altKey ? -1 : 1) /
              shape.ratio,
            shape.area,
            shape.image,
            from,
            shape.ratio,
          ),
        );
      },
      { once: true },
    );
    target.addEventListener('pointercancel', end, { once: true });
  };

  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const split = compare?.how === 'split' && !!clip;
  /** Where the line is, in the box's own pixels: it stays on the stage as the picture is dragged under it. */
  const line = split ? clip.x + (clip.width * position) / 100 : 0;
  const parted = split && beforeDrawn;

  const onLineDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    const seen = boxRef.current && boxOn(boxRef.current);
    if (event.button !== 0 || !seen || !clip?.width) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.setPointerCapture(event.pointerId);
    // Held where it was taken, not by its middle.
    const off = flatAt(event).x - (seen.left + line);
    const move = (e: PointerEvent) => {
      const at = flatAt(e).x - off - seen.left - clip.x;
      setPosition(clamp((at / clip.width) * 100));
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  const onLineKey = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 2;
    const next: Record<string, number> = {
      ArrowLeft: position - step,
      ArrowRight: position + step,
      Home: 0,
      End: 100,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    event.stopPropagation();
    setPosition(clamp(next[event.key]));
  };

  const lookAt = look && box ? fittedIn(look.image, box) : null;
  const covered = !!look?.shown && lookDrawn;
  const beforeBox = other?.box ?? box;
  const beforePivot = otherPivot ?? pivot;
  const beforeTurn =
    area && beforeBox && beforePivot
      ? turnedBox(beforeBox, turn, beforePivot, area.stage)
      : null;

  return (
    <div
      ref={stageRef}
      aria-busy={busy}
      data-stage
      data-zoom={zoom ? level : undefined}
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden bg-checkerboard p-6',
        // Pinches zoom the picture, not the page.
        zoom && 'touch-none',
        className,
      )}
      style={style}
    >
      {children}
      {box && area && rulers && !compare && !turned ? (
        <Rulers
          stage={stageRef.current}
          stageSize={area.stage}
          box={box}
          image={laidOut}
          {...rulers}
        />
      ) : null}
      {box && room ? (
        // The image's own side of the stage, one element however it is
        // looked at, so what is drawn in it stays.
        <div
          key="now"
          className={cn(panes ? 'absolute overflow-hidden' : 'contents')}
          style={panes ? room.pane : undefined}
        >
          <div
            ref={boxRef}
            data-stage-now
            data-looking={covered || undefined}
            data-comparing={!!compare || undefined}
            data-turned={turned || undefined}
            className="absolute"
            style={{
              ...(panes ? inPane(box, room.pane) : box),
              ...(area && pivot
                ? turnedBox(box, turn, pivot, area.stage)
                : undefined),
            }}
          >
            {zoom && !aside && pivot ? (
              <TurnNote view={turn} {...pivot} />
            ) : null}
            {ground?.picture}
            <div
              key="picture"
              className={cn(
                within ? 'absolute' : parted ? 'absolute inset-0' : 'contents',
                ground && !within && 'invisible',
              )}
              style={
                within
                  ? { ...within, rotate: `${at.turn}deg` }
                  : parted
                    ? // Only right of the line, its shadow too: what is clear in the one before isn't this one.
                      {
                        clipPath: `inset(-${SHADOW}px -${SHADOW}px -${SHADOW}px ${line}px)`,
                      }
                    : undefined
              }
            >
              <div
                key="image"
                data-image
                data-seen-by
                className={cn('contents', covered && 'invisible')}
              >
                <StageLayer
                  image={image}
                  alt={alt}
                  size={within ?? box}
                  clip={within ? partOn : clip}
                  ratio={ratio}
                  className={ground ? undefined : 'drop-shadow-lg'}
                  onDrawn={onDrawn}
                  onFrame={onFrame}
                />
              </div>
              {look && lookAt && clip ? (
                <div
                  key="look"
                  data-look={look.of}
                  data-shown={covered || undefined}
                  className={cn('absolute', !look.shown && 'invisible')}
                  style={{
                    left: lookAt.x,
                    top: lookAt.y,
                    width: lookAt.width,
                    height: lookAt.height,
                  }}
                >
                  <StageLayer
                    image={look.image}
                    alt={alt}
                    size={lookAt}
                    clip={overlapOf(
                      { ...clip, x: clip.x - lookAt.x, y: clip.y - lookAt.y },
                      lookAt,
                    )}
                    ratio={ratio}
                    className="drop-shadow-lg"
                    onDrawn={onLookDrawn}
                  />
                </div>
              ) : null}
            </div>
            {overlay}
            {compare ? (
              <StageLabel side="now" clip={clip} beside={!!panes}>
                {compare.labels.now}
              </StageLabel>
            ) : null}
          </div>
        </div>
      ) : null}
      {compare?.before && beforeBox ? (
        <div
          key="before"
          className={cn(
            'pointer-events-none',
            other ? 'absolute overflow-hidden' : 'contents',
          )}
          style={other?.pane}
        >
          <div
            data-before={beforeDrawn || undefined}
            className={cn(
              'pointer-events-none absolute',
              // Until the two stand side by side it is got ready out of sight.
              compare.how === 'beside' && !other && 'invisible',
            )}
            style={{
              ...(other ? inPane(other.box, other.pane) : beforeBox),
              ...(beforeTurn ?? {}),
              ...(split
                ? {
                    clipPath: `inset(-${SHADOW}px ${beforeBox.width - line}px -${SHADOW}px -${SHADOW}px)`,
                  }
                : {}),
            }}
          >
            <StageLayer
              image={compare.before}
              alt={t('{name}, before', { name: alt })}
              size={beforeBox}
              clip={other ? seenIn(other.box, other.pane, other.area) : clip}
              ratio={ratio}
              className="drop-shadow-lg"
              onDrawn={onBeforeDrawn}
            />
          </div>
        </div>
      ) : null}
      {compare && beforeBox && clip ? (
        // Over both, and over the hand: what the one before is, and the line.
        <div
          key="line"
          className={cn(
            'pointer-events-none',
            other ? 'absolute z-20 overflow-hidden' : 'contents',
          )}
          style={other?.pane}
        >
          <div
            className="pointer-events-none absolute z-20"
            data-turned={turned || undefined}
            style={{
              ...(other ? inPane(other.box, other.pane) : beforeBox),
              ...(beforeTurn ?? {}),
            }}
          >
            {split || other ? (
              <StageLabel
                side="before"
                clip={other ? seenIn(other.box, other.pane, other.area) : clip}
                beside={!!other}
              >
                {compare.labels.before}
              </StageLabel>
            ) : null}
            {split ? (
              <div
                className="absolute -ml-px w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]"
                style={{ left: line, top: clip.y, height: clip.height }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t('Compare position')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(position)}
                  onPointerDown={onLineDown}
                  onKeyDown={onLineKey}
                  className="pointer-events-auto absolute top-1/2 left-1/2 grid size-8 -translate-1/2 cursor-ew-resize touch-none place-items-center rounded-full border-2 border-white bg-brand text-brand-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-brand/40 pointer-coarse:size-11"
                >
                  <ArrowLeftRightIcon className="size-4" />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {zoom && grabs ? (
        // Over the picture and its handles, under the chips and tool options.
        <div
          data-testid="stage-hand"
          aria-hidden="true"
          onPointerDown={onHandDown}
          className={cn(
            'absolute inset-0 z-19 touch-none select-none',
            grabs === 'zoom'
              ? 'cursor-zoom-in'
              : 'cursor-grab data-pressed:cursor-grabbing',
          )}
        />
      ) : null}
    </div>
  );
}
