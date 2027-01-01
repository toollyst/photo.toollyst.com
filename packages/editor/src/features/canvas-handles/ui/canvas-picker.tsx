'use client';

import {
  type Placement,
  placementCss,
  type Rect,
  type Size,
  type SnapScene,
} from '@photo/engine';
import { useState } from 'react';
import { follow } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { boxOn, flatAt } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';

import { boundsOf, hits, type PlacedItem } from '../lib/placed-items';
import { goesFree, snapMove, snapPlacement } from '../lib/snap';
import { groupBounds } from './group-handles';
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
   * ⌘ held lands on nothing.
   */
  snapFor?: (stepIds: readonly string[]) => SnapScene | null;
  /** A click where nothing is: the selection goes. */
  onEmpty?: () => void;
  /** Asked first of a press off every item: whether it was taken for something else there (a guide). */
  grabEmpty?: (event: React.PointerEvent<HTMLElement>) => boolean;
  /** Steps picked together (⇧-click), outlined. */
  picked?: string[];
  /** Those the others line up to, staying put: outlined stronger. */
  still?: readonly string[];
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
  grabEmpty,
  picked = [],
  still = [],
  together = [],
  onDragTogether,
  onMarquee,
}: CanvasPickerProps) {
  const t = useT();
  const [hovered, setHovered] = useState<PlacedItem | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);

  const at = (event: React.MouseEvent<HTMLDivElement>) => {
    const bounds = boxOn(event.currentTarget);
    const point = {
      width: (flatAt(event).x - bounds.left) / bounds.width,
      height: (flatAt(event).y - bounds.top) / bounds.height,
    };
    return items.find((item) => hits(item.placement, point, image)) ?? null;
  };

  const shown = hovered && hovered.stepId !== selectedId ? hovered : null;

  /** Follows a press: `move` with how far it went (CSS px), `end` as `follow`'s. */
  const pull = (
    event: React.PointerEvent<HTMLDivElement>,
    of: readonly string[],
    move: (dx: number, dy: number, event: PointerEvent) => void,
    end: (done: boolean, moved: boolean) => void,
  ) => {
    const start = flatAt(event);
    follow(event, {
      of,
      slop: CLICK,
      move: (e) => {
        setHovered(null);
        move(flatAt(e).x - start.x, flatAt(e).y - start.y, e);
      },
      end,
    });
  };

  return (
    <div
      aria-hidden="true"
      data-testid="canvas-picker"
      data-canvas-picker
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
        const bounds = boxOn(event.currentTarget);
        const adding = event.shiftKey || event.metaKey || event.ctrlKey;
        if (!hit) {
          if (!adding && grabEmpty?.(event)) return;
          if (!onMarquee) {
            onEmpty?.();
            return;
          }
          event.preventDefault();
          // A box from the press to the pointer, in 0–1 units.
          const from = {
            x: (flatAt(event).x - bounds.left) / bounds.width,
            y: (flatAt(event).y - bounds.top) / bounds.height,
          };
          let rect: Rect | null = null;
          pull(
            event,
            [],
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
            (done, moved) => {
              setMarquee(null);
              if (!done) return;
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
          const scene = snapFor?.(together) ?? null;
          const box = groupBounds(
            items
              .filter((item) => together.includes(item.stepId))
              .map((item) => item.placement),
            image,
          );
          pull(
            event,
            together,
            (dx, dy, e) => {
              const by = { x: dx / bounds.width, y: dy / bounds.height };
              if (scene && !goesFree(e)) {
                const landed = snapMove(
                  { ...box, x: box.x + by.x, y: box.y + by.y },
                  scene,
                  image,
                  bounds.width / image.width,
                );
                by.x += landed.dx;
                by.y += landed.dy;
                setMarks(landed.marks);
              } else setMarks(null);
              onDragTogether(by, first);
              first = false;
            },
            (done, moved) => {
              setMarks(null);
              if (done && !moved) onPick(hit.stepId);
            },
          );
          return;
        }
        if (hit.stepId !== selectedId) onPick(hit.stepId);
        if (!onDrag) return;
        // Picked and moved in one go, like an image editor's auto-select.
        const scene = snapFor?.([hit.stepId]) ?? null;
        pull(
          event,
          [hit.stepId],
          (dx, dy, e) => {
            const moved = {
              ...hit.placement,
              x: hit.placement.x + dx / bounds.width,
              y: hit.placement.y + dy / bounds.height,
            };
            if (!scene || goesFree(e)) {
              setMarks(null);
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
        .filter(
          (item) => picked.includes(item.stepId) || still.includes(item.stepId),
        )
        .map((item) => (
          <span
            key={item.stepId}
            data-testid="picked-outline"
            data-still={still.includes(item.stepId) || undefined}
            className={cn(
              'pointer-events-none absolute outline-brand',
              still.includes(item.stepId)
                ? 'outline-4 outline-solid'
                : 'outline-2 outline-dashed',
            )}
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
          <span className="stage-upright absolute bottom-full left-0 mb-1 rounded-md bg-brand px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap text-brand-foreground">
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
