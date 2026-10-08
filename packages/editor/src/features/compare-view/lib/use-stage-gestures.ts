import type { Size } from '@photo/engine';
import { type RefObject, useEffect } from 'react';

import { useStageView, viewOf } from '../model/view';
import { panBy, type StageArea, scaleOf, zoomAt } from './view';

/** What the gestures need from the last layout. */
export type StageGeometry = { area: StageArea; image: Size };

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

/** Safari's trackpad pinch, which it sends instead of ⌘-scroll. */
type GestureEvent = Event & { scale: number; clientX: number; clientY: number };

/**
 * Zoom and pan on a stage, as in an image editor: ⌘- or Ctrl-scroll and a
 * trackpad pinch zoom toward the pointer, a plain scroll pans, a pinch with
 * two fingers zooms and pans, and the middle button drags the picture.
 * Overlays never see a gesture: it is caught on the way down to them.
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
            pointIn(stage, event),
          ),
        );
        return;
      }
      let dx = event.deltaX * unit;
      let dy = event.deltaY * unit;
      // A mouse wheel with Shift scrolls sideways.
      if (event.shiftKey && !dx) [dx, dy] = [dy, 0];
      if (at.view.zoom === null) {
        // Fitted: nothing to pan unless it is larger than the stage.
        const fits =
          at.image.width * at.scale <= at.area.width + 0.5 &&
          at.image.height * at.scale <= at.area.height + 0.5;
        if (fits) return;
      }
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
          pointIn(stage, pinch),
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
        pinch.middle,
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
      touches.delete(event.pointerId);
      if (touches.size < 2) pinch = null;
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
