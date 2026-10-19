'use client';

import { BOARD_TOOL, inGroup } from '@photo/doc';
import {
  boundsOf,
  groupBounds,
  type Photo,
  type StageEdit,
  useIsPhone,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useLayoutEffect, useRef, useState } from 'react';

import { SettingsBeside } from '../../../features/all-settings';
import { barTarget, layerBarFor } from '../../../shared/lib/layer-bars';

/** Below the item when there is room under it, else above it. */
const ROOM_BELOW = 0.72;

/** The least room kept between the bar and the stage's sides, in px. */
const EDGE = 12;

/**
 * How far to move the bar sideways so it stays on the stage: an item near
 * the photo's side would otherwise push it off. Measured before the paint.
 */
function useKeptOnStage() {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const bar = ref.current;
    const stage = bar?.closest('[data-stage]');
    if (!bar || !stage) return;
    const { left, right } = bar.getBoundingClientRect();
    const room = stage.getBoundingClientRect();
    // Where the bar would be without the shift.
    const from = left - shift;
    const to = right - shift;
    const next =
      from < room.left + EDGE
        ? room.left + EDGE - from
        : to > room.right - EDGE
          ? room.right - EDGE - to
          : 0;
    if (Math.abs(next - shift) > 0.5) setShift(next);
  });
  return { ref, shift };
}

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
    // What is on the layer, and on the layers in it.
    const items = edit.pickable.filter(
      (item) =>
        !!groupId &&
        inGroup(
          photo,
          photo.steps.find((step) => step.id === item.stepId),
          groupId,
        ),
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
 * photo. Which bar is the registered bars' choice (`layerBarFor`). Not on a
 * phone: there every bar is under the photo (`DockBar`).
 */
export function SelectionBar({
  photo,
  edit,
}: {
  photo: Photo;
  edit: StageEdit;
}) {
  const { ref, shift } = useKeptOnStage();
  const phone = useIsPhone();
  const target = barTarget(photo);
  if (target === undefined || phone) return null;
  const bar = layerBarFor(target, photo);
  // A bar over the dock is the dock's (`DockBar`).
  if (!bar || bar.at === 'dock') return null;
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
  const item = box ?? { x: 0, y: 0, width: 1, height: 1 };
  return (
    <>
      <div
        ref={ref}
        data-bar={bar.id}
        // Over the handles; its own presses stay its own.
        className="absolute z-20 w-max max-w-[calc(100vw-32px)]"
        style={{ ...style, marginLeft: shift }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <bar.Bar photo={photo} step={target} />
      </div>
      {/* The item's place on the photo: All settings opens beside it. */}
      <div
        className="pointer-events-none absolute z-20"
        style={{
          left: `${item.x * 100}%`,
          top: `${item.y * 100}%`,
          width: `${item.width * 100}%`,
          height: `${item.height * 100}%`,
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <SettingsBeside photo={photo} at="item" />
      </div>
    </>
  );
}
