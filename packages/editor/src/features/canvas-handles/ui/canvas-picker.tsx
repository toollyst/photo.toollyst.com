'use client';

import {
  type Placement,
  placementCss,
  type Rect,
  type Size,
  type SnapScene,
} from '@photo/engine';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { boundsOf, hits, type PlacedItem } from '../lib/placed-items';
import { snapPlacement } from '../lib/snap';
import { SnapMarks, type SnapMarksState } from './snap-marks';

type CanvasPickerProps = {
  /** Topmost first. */
  items: PlacedItem[];
  image: Size;
  /** The step whose box is already on the canvas. */
  selectedId?: string;
  /** `adding`: ⇧- or ⌘-click, to pick it along with what is picked already. */
  onPick: (stepId: string, adding?: boolean) => void;
  /** Press and drag moves the thing pressed, as it is picked: its box where it goes. */
  onDrag?: (stepId: string, placement: Placement) => void;
  /**
   * What a dragged thing lands on, in the picture's pixels (doc's
   * `snapSceneOf`, given the steps that move); left out or null, nothing.
   */
  snapFor?: (stepId: string) => SnapScene | null;
  /** A click where nothing is: the selection goes. */
  onEmpty?: () => void;
  /** Steps picked together (⇧-click), outlined. */
  picked?: string[];
  /**
   * Steps that move as one (the picked ones, or a layer's): dragging any of
   * them calls `onDragTogether` with how far, in 0–1 units, since the press.
   */
  together?: string[];
  onDragTogether?: (offset: { x: number; y: number }, first: boolean) => void;
  /** A drag where nothing is draws a box: the steps of everything it touches, topmost first. */
  onMarquee?: (stepIds: string[], adding: boolean) => void;
};

/** A press that moves less than this (in CSS px) is a click. */
const CLICK = 3;

/** Whether two rects in 0–1 units overlap. */
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The items a marquee touches, by their upright bounds. */
const touchedBy = (items: PlacedItem[], rect: Rect, image: Size) =>
  items.filter((item) => overlaps(boundsOf(item.placement, image), rect));

/**
 * Click a text, image or shape on the canvas to select its step, like an
 * image editor's auto-select. Hovering one outlines it with its name. A drag
 * on empty canvas picks everything its box touches. The Steps window is the
 * keyboard way to the same steps.
 */
export function CanvasPicker({
  items,
  image,
  selectedId,
  onPick,
  onDrag,
  snapFor,
  onEmpty,
  picked = [],
  together = [],
  onDragTogether,
  onMarquee,
}: CanvasPickerProps) {
  const t = useT();
  const [hovered, setHovered] = useState<PlacedItem | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);

  const at = (event: React.MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = {
      width: (event.clientX - bounds.left) / bounds.width,
      height: (event.clientY - bounds.top) / bounds.height,
    };
    return items.find((item) => hits(item.placement, point, image)) ?? null;
  };

  const shown = hovered && hovered.stepId !== selectedId ? hovered : null;

  /** Follows a press until it lets go: `move` with how far it went (CSS px), `up` with whether it moved. */
  const follow = (
    event: React.PointerEvent<HTMLDivElement>,
    move: (dx: number, dy: number, e: PointerEvent) => void,
    up: (moved: boolean, e: PointerEvent) => void,
  ) => {
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < CLICK) return;
      moved = true;
      setHovered(null);
      move(dx, dy, e);
    };
    const onUp = (e: PointerEvent) => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      up(moved && e.type === 'pointerup', e);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      aria-hidden="true"
      data-testid="canvas-picker"
      className={cn('absolute inset-0 touch-none', shown && 'cursor-move')}
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return;
        const hit = at(event);
        if (hit?.stepId !== hovered?.stepId) setHovered(hit);
      }}
      onPointerLeave={() => setHovered(null)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const hit = at(event);
        const bounds = event.currentTarget.getBoundingClientRect();
        const adding = event.shiftKey || event.metaKey || event.ctrlKey;
        if (!hit) {
          if (!onMarquee) {
            onEmpty?.();
            return;
          }
          event.preventDefault();
          // A box from the press to the pointer, in 0–1 units.
          const from = {
            x: (event.clientX - bounds.left) / bounds.width,
            y: (event.clientY - bounds.top) / bounds.height,
          };
          let rect: Rect | null = null;
          follow(
            event,
            (dx, dy) => {
              const to = {
                x: from.x + dx / bounds.width,
                y: from.y + dy / bounds.height,
              };
              rect = {
                x: Math.min(from.x, to.x),
                y: Math.min(from.y, to.y),
                width: Math.abs(to.x - from.x),
                height: Math.abs(to.y - from.y),
              };
              setMarquee(rect);
            },
            (moved) => {
              setMarquee(null);
              if (moved && rect) {
                onMarquee(
                  touchedBy(items, rect, image).map((item) => item.stepId),
                  adding,
                );
              } else onEmpty?.();
            },
          );
          return;
        }
        event.preventDefault();
        if (adding) {
          onPick(hit.stepId, true);
          return;
        }
        // Shown through a smart object: picked where it shows, not dragged
        // there (its box is in that layer's own canvas).
        if (hit.through) {
          if (hit.stepId !== selectedId) onPick(hit.stepId);
          return;
        }
        if (onDragTogether && together.includes(hit.stepId)) {
          // One of several that go together: they all move; a click picks it alone.
          let first = true;
          follow(
            event,
            (dx, dy) => {
              onDragTogether(
                { x: dx / bounds.width, y: dy / bounds.height },
                first,
              );
              first = false;
            },
            (moved) => {
              if (!moved) onPick(hit.stepId);
            },
          );
          return;
        }
        if (hit.stepId !== selectedId) onPick(hit.stepId);
        if (!onDrag) return;
        // Picked and moved in one go, like an image editor's auto-select.
        const scene = snapFor?.(hit.stepId) ?? null;
        follow(
          event,
          (dx, dy) => {
            const moved = {
              ...hit.placement,
              x: hit.placement.x + dx / bounds.width,
              y: hit.placement.y + dy / bounds.height,
            };
            if (!scene) {
              onDrag(hit.stepId, moved);
              return;
            }
            const snapped = snapPlacement(
              moved,
              scene,
              image,
              bounds.width / image.width,
            );
            setMarks(snapped.marks);
            onDrag(hit.stepId, snapped.placement);
          },
          () => setMarks(null),
        );
      }}
    >
      {items
        .filter((item) => picked.includes(item.stepId))
        .map((item) => (
          <span
            key={item.stepId}
            data-testid="picked-outline"
            className="pointer-events-none absolute outline-2 outline-brand outline-dashed"
            style={{
              left: `${item.placement.x * 100}%`,
              top: `${item.placement.y * 100}%`,
              width: `${item.placement.width * 100}%`,
              height: `${item.placement.height * 100}%`,
              transform: placementCss(item.placement),
            }}
          />
        ))}
      {shown ? (
        <span
          className="pointer-events-none absolute outline-1 outline-brand outline-solid"
          style={{
            left: `${shown.placement.x * 100}%`,
            top: `${shown.placement.y * 100}%`,
            width: `${shown.placement.width * 100}%`,
            height: `${shown.placement.height * 100}%`,
            transform: placementCss(shown.placement),
          }}
        >
          <span className="absolute bottom-full left-0 mb-1 rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand-foreground">
            {t(shown.name)}
          </span>
        </span>
      ) : null}
      {marquee ? (
        <span
          data-testid="marquee"
          className="pointer-events-none absolute border border-brand border-dashed bg-brand/10"
          style={{
            left: `${marquee.x * 100}%`,
            top: `${marquee.y * 100}%`,
            width: `${marquee.width * 100}%`,
            height: `${marquee.height * 100}%`,
          }}
        />
      ) : null}
      <SnapMarks marks={marks} />
    </div>
  );
}
