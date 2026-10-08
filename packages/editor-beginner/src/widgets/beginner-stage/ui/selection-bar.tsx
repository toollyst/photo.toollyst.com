'use client';

import {
  boundsOf,
  groupBounds,
  type Photo,
  type StageEdit,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { BOARD_TOOL } from '@photo/engine-director';

import { barTarget, layerBarFor } from '../../../shared/lib/layer-bars';

/** Below the item when there is room under it, else above it. */
const ROOM_BELOW = 0.72;

/**
 * Where the selected item is on the photo (0–1 of the picture), from what
 * the stage can pick: the item itself, or everything on a layer.
 */
function boxOf(
  photo: Photo,
  edit: StageEdit,
  stepId: string,
  board: boolean,
): Rect | null {
  const frame = edit.shownFrame;
  if (board) {
    const groupId = photo.steps.find((step) => step.id === stepId)?.groupId;
    const items = edit.pickable.filter(
      (item) =>
        photo.steps.find((step) => step.id === item.stepId)?.groupId ===
        groupId,
    );
    return items.length
      ? groupBounds(
          items.map((item) => item.placement),
          frame,
        )
      : null;
  }
  const item = edit.pickable.find((each) => each.stepId === stepId);
  return item ? boundsOf(item.placement, frame) : null;
}

/**
 * The bar for what is selected, floating beside it over the photo: under
 * it, or over it near the bottom; the photo's own bar at the top of the
 * photo. Which bar is the registered bars' choice (`layerBarFor`).
 */
export function SelectionBar({
  photo,
  edit,
}: {
  photo: Photo;
  edit: StageEdit;
}) {
  const target = barTarget(photo);
  if (target === undefined) return null;
  const bar = layerBarFor(target, photo);
  if (!bar) return null;
  const box = target
    ? boxOf(photo, edit, target.id, target.toolId === BOARD_TOOL)
    : null;
  const below = !box || box.y + box.height < ROOM_BELOW;
  const style: React.CSSProperties = !box
    ? { left: '50%', top: 12, transform: 'translateX(-50%)' }
    : below
      ? {
          left: `${(box.x + box.width / 2) * 100}%`,
          top: `calc(${(box.y + box.height) * 100}% + 14px)`,
          transform: 'translateX(-50%)',
        }
      : {
          left: `${(box.x + box.width / 2) * 100}%`,
          top: `calc(${box.y * 100}% - 14px)`,
          transform: 'translate(-50%, -100%)',
        };
  return (
    <div
      data-bar={bar.id}
      // Over the handles; its own presses stay its own.
      className="absolute z-20 w-max max-w-[calc(100vw-32px)]"
      style={style}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <bar.Bar photo={photo} step={target} />
    </div>
  );
}
