'use client';

import {
  boxOf,
  mapBetween,
  shapeSelection,
  type ToolStageProps,
  TransformHandles,
  type TurnedBox,
  usePhotoStore,
  useSelectionBox,
  useT,
} from '@photo/editor';
import type { Area, Placement, Size } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { dragEdge } from '../../../shared/model/stage/shown-edge';

const toPlacement = (
  { x, y, width, height, angle }: TurnedBox,
  frame: Size,
): Placement => ({
  x: x / frame.width,
  y: y / frame.height,
  width: width / frame.width,
  height: height / frame.height,
  rotation: angle,
});

const toBox = (
  { x, y, width, height, rotation }: Placement,
  frame: Size,
): TurnedBox => ({
  x: x * frame.width,
  y: y * frame.height,
  width: width * frame.width,
  height: height * frame.height,
  angle: rotation,
});

/** Where the box of a photo's selection is: as a hand left it, turned as it was, else round what it has in it. */
export function useTurnedBox(photoId: string): {
  area: Area;
  box: TurnedBox;
} | null {
  const area = usePhotoStore((s) => s.photos[photoId]?.area);
  const now = useSelectionBox(photoId);
  if (!area) return null;
  const left = boxOf(area);
  if (left) return { area, box: left };
  return now?.current && now.box
    ? { area, box: { ...now.box, angle: 0 } }
    : null;
}

/**
 * A box round what is selected, to move, size and turn its edge by: the
 * photo's pixels stay. The line goes with the hand, and each drag is one
 * undo. Turned, the box stays so until the tool is put down.
 */
export function TransformStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const now = useTurnedBox(photoId);
  /** The one under the hand; no edit of it yet. */
  const [dragged, setDragged] = useState<TurnedBox | null>(null);
  const from = useRef<{ area: Area; box: TurnedBox } | null>(null);
  const latest = useRef<TurnedBox | null>(null);
  /** The press on now began on a box of what is no more selected (undone just before): it does nothing. */
  const late = useRef(false);
  // The last box there was stays until the next is known.
  const [shown, setShown] = useState(now);
  if (now && now !== shown && now.area !== shown?.area) setShown(now);
  const at = now ?? shown;
  const root = useRef<HTMLDivElement>(null);

  // The arrows are its own from the start.
  const ready = !!at;
  useEffect(() => {
    if (ready) {
      root.current?.querySelector('button')?.focus({ preventScroll: true });
    }
  }, [ready]);

  if (!at) return null;

  const onChange = (placement: Placement) => {
    const to = toBox(placement, frame);
    const start = from.current;
    if (late.current || (!start && !now)) return;
    if (!start) {
      // A key: an edit of its own, those one after another one undo.
      shapeSelection(photoId, mapBetween(at.box, to), {
        keep: 'keys',
        box: to,
      });
      return;
    }
    latest.current = to;
    setDragged(to);
    dragEdge({ photoId, x: 0, y: 0, map: mapBetween(start.box, to) });
  };
  const onDrag = (on: boolean, done: boolean) => {
    if (on) {
      late.current = !now;
      from.current = now;
      latest.current = null;
      return;
    }
    late.current = false;
    const start = from.current;
    const to = latest.current;
    from.current = null;
    if (done && start && to) {
      shapeSelection(photoId, mapBetween(start.box, to), {
        from: start.area,
        box: to,
      });
    }
    setDragged(null);
    dragEdge(null);
  };

  return (
    <div
      ref={root}
      data-transform-area=""
      aria-busy={!now}
      className="absolute inset-0"
    >
      <TransformHandles
        placement={toPlacement(dragged ?? at.box, frame)}
        image={frame}
        label={t('Selection', undefined, 'title')}
        edge
        onChange={onChange}
        onDrag={onDrag}
      />
    </div>
  );
}
