import type { Size } from '@photo/engine';
import { type RefObject, useEffect } from 'react';

import { heldTool, toolOf } from '../../../shared/tools';

import { useStageView, viewOf } from '../model/view';
import { FIT_VIEW, panBy, type StageArea, scaleOf, zoomAt } from './view';

type Point = { x: number; y: number };

/** What the gestures need from the last layout. */
export type StageGeometry = {
  area: StageArea;
  image: Size;
  /** How many of the screen's pixels are one CSS pixel: how far it zooms goes by them. */
  ratio: number;
  /** A second picture beside it, of the same view: its side of the stage, and how far from the first it is. */
  twin?: { pane: StageArea } & Point;
};

/** A point of the stage as one of the picture: on its twin, where it is on the picture itself. */
function onPicture(point: Point, { twin }: StageGeometry): Point {
  if (!twin) return point;
  const { left, top, width, height } = twin.pane;
  const [x, y] = [point.x - left, point.y - top];
  return x >= 0 && y >= 0 && x < width && y < height
    ? { x: point.x - twin.x, y: point.y - twin.y }
    : point;
}

/** How far one notch of a wheel (or a pinch's step) zooms: e^(−delta / this). */
const WHEEL_ZOOM = 100;
/** The most one wheel event zooms by, in delta units. */
const WHEEL_STEP = 50;

const pointIn = (
  stage: HTMLElement,
  event: { clientX: number; clientY: number },
) => {
  const bounds = stage.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
};

/** A tap: a finger down and up again this soon, and this near. */
const TAP_MS = 250;
const TAP_PX = 10;
/** Two taps this close in time and place are a double tap. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;

/** Safari's trackpad pinch, which it sends instead of ⌘-scroll. */
type GestureEvent = Event & { scale: number; clientX: number; clientY: number };

/**
 * Zoom and pan on a stage, as in an image editor: ⌘- or Ctrl-scroll and a
 * trackpad pinch zoom toward the pointer, a plain scroll pans, a pinch with
 * two fingers zooms and pans, and the middle button drags the picture.
 * A double tap fits a zoomed picture on the screen again (a finger has no
 * zoom bar), but with a tool that taps out an outline. Overlays never see a gesture: it is caught on the way down to
 * them.
 */
export function useStageGestures(
  stageRef: RefObject<HTMLDivElement | null>,
  id: string | undefined,
  geometry: RefObject<StageGeometry | null>,
) {
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !id) return;
    const { set } = useStageView.getState();
    const now = () => {
      const shape = geometry.current;
      if (!shape) return null;
      const view = viewOf(id);
      return { ...shape, view, scale: scaleOf(view, shape.area, shape.image) };
    };

    const onWheel = (event: WheelEvent) => {
      const at = now();
      if (!at) return;
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? stage.clientHeight
            : 1;
      if (event.ctrlKey || event.metaKey) {
        const delta = Math.max(
          -WHEEL_STEP,
          Math.min(WHEEL_STEP, event.deltaY * unit),
        );
        set(
          id,
          zoomAt(
            at.view,
            at.scale * Math.exp(-delta / WHEEL_ZOOM),
            at.area,
            at.image,
            onPicture(pointIn(stage, event), at),
            at.ratio,
          ),
        );
        return;
      }
      let dx = event.deltaX * unit;
      let dy = event.deltaY * unit;
      // A mouse wheel with Shift scrolls sideways.
      if (event.shiftKey && !dx) [dx, dy] = [dy, 0];
      // Fitted, it moves only a little: `panBy` keeps it near the middle.
      set(id, panBy(at.view, -dx, -dy, at.area, at.image));
    };

    // Safari: a trackpad pinch.
    let gesture: { view: ReturnType<typeof viewOf>; scale: number } | null =
      null;
    const onGestureStart = (event: Event) => {
      const at = now();
      if (!at) return;
      event.preventDefault();
      gesture = { view: at.view, scale: at.scale };
    };
    const onGestureChange = (event: Event) => {
      const at = now();
      if (!at || !gesture) return;
      event.preventDefault();
      const pinch = event as GestureEvent;
      set(
        id,
        zoomAt(
          gesture.view,
          gesture.scale * pinch.scale,
          at.area,
          at.image,
          onPicture(pointIn(stage, pinch), at),
          at.ratio,
        ),
      );
    };
    const onGestureEnd = () => {
      gesture = null;
    };

    // Two fingers: zoom by how far apart they go, pan by where their middle goes.
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: {
      view: ReturnType<typeof viewOf>;
      scale: number;
      distance: number;
      middle: { x: number; y: number };
    } | null = null;
    const spread = () => {
      const [a, b] = [...touches.values()];
      if (!a || !b) return null;
      return {
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    };
    // A finger's last taps: where and when it went down, and the tap before.
    let down: { x: number; y: number; at: number; pinched: boolean } | null =
      null;
    let lastTap: { x: number; y: number; at: number } | null = null;
    // The middle button drags the picture.
    let drag: {
      pointerId: number;
      from: { x: number; y: number };
      view: ReturnType<typeof viewOf>;
    } | null = null;

    const onDown = (event: PointerEvent) => {
      if (event.button === 1 && event.pointerType === 'mouse') {
        const at = now();
        if (!at) return;
        event.preventDefault();
        event.stopPropagation();
        stage.setPointerCapture(event.pointerId);
        drag = {
          pointerId: event.pointerId,
          from: pointIn(stage, event),
          view: at.view,
        };
        return;
      }
      if (event.pointerType !== 'touch') return;
      touches.set(event.pointerId, pointIn(stage, event));
      if (touches.size === 1) {
        down = {
          ...pointIn(stage, event),
          at: event.timeStamp,
          pinched: false,
        };
      } else if (down) {
        down.pinched = true;
      }
      if (touches.size === 2) {
        const at = now();
        const two = spread();
        if (!at || !two) return;
        event.preventDefault();
        event.stopPropagation();
        pinch = { view: at.view, scale: at.scale, ...two };
      }
    };
    const onMove = (event: PointerEvent) => {
      if (drag && event.pointerId === drag.pointerId) {
        const at = now();
        if (!at) return;
        event.stopPropagation();
        const point = pointIn(stage, event);
        set(
          id,
          panBy(
            drag.view,
            point.x - drag.from.x,
            point.y - drag.from.y,
            at.area,
            at.image,
          ),
        );
        return;
      }
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId, pointIn(stage, event));
      if (!pinch) return;
      event.stopPropagation();
      const at = now();
      const two = spread();
      if (!at || !two) return;
      const zoomed = zoomAt(
        pinch.view,
        (pinch.scale * two.distance) / pinch.distance,
        at.area,
        at.image,
        onPicture(pinch.middle, at),
        at.ratio,
      );
      set(
        id,
        panBy(
          zoomed,
          two.middle.x - pinch.middle.x,
          two.middle.y - pinch.middle.y,
          at.area,
          at.image,
        ),
      );
    };
    const onUp = (event: PointerEvent) => {
      if (drag?.pointerId === event.pointerId) drag = null;
      const wasTouch = touches.delete(event.pointerId);
      if (touches.size < 2) pinch = null;
      if (!wasTouch || touches.size || !down || event.type !== 'pointerup') {
        return;
      }
      const point = pointIn(stage, event);
      const tap =
        !down.pinched &&
        event.timeStamp - down.at < TAP_MS &&
        Math.hypot(point.x - down.x, point.y - down.y) < TAP_PX;
      down = null;
      if (!tap) {
        lastTap = null;
        return;
      }
      const second =
        lastTap &&
        event.timeStamp - lastTap.at < DOUBLE_TAP_MS &&
        Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < DOUBLE_TAP_PX;
      lastTap = second ? null : { ...point, at: event.timeStamp };
      // Two taps close an outline, or are two of its points.
      if (toolOf(heldTool(id))?.group === 'area') return;
      if (second && viewOf(id).zoom !== null) set(id, FIT_VIEW);
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('gesturestart', onGestureStart);
    stage.addEventListener('gesturechange', onGestureChange);
    stage.addEventListener('gestureend', onGestureEnd);
    stage.addEventListener('pointerdown', onDown, true);
    stage.addEventListener('pointermove', onMove, true);
    stage.addEventListener('pointerup', onUp, true);
    stage.addEventListener('pointercancel', onUp, true);
    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('gesturestart', onGestureStart);
      stage.removeEventListener('gesturechange', onGestureChange);
      stage.removeEventListener('gestureend', onGestureEnd);
      stage.removeEventListener('pointerdown', onDown, true);
      stage.removeEventListener('pointermove', onMove, true);
      stage.removeEventListener('pointerup', onUp, true);
      stage.removeEventListener('pointercancel', onUp, true);
    };
  }, [stageRef, id, geometry]);
}
