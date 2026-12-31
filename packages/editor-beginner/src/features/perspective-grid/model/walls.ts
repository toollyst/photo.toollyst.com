import {
  attachToPlane,
  BOARD_TOOL,
  canvasSize,
  chained,
  type Edit,
  isStepLocked,
  isStepOn,
  onlyThingOn,
  type PhotoDocument,
  releasePerspective,
  type Step,
  selectedThing,
  setPerspectiveGrid,
  transformSteps,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureAspect,
  selectOne,
  usePhotoStore,
} from '@photo/editor';
import {
  gridByCorner,
  gridWithCell,
  PERSPECTIVE_PLANES,
  type PerspectiveGrid,
  type PerspectivePlane,
  type PlaneRect,
  perspectivePreset,
  planeFace,
  planeMap,
  planePoint,
  reachOf,
  rectOnPlane,
  type WallCorner,
} from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  bendable,
  bentOf,
  onPhoto,
} from '../../../shared/model/tools/bent-box';

/*
 * A perspective grid fitted to the photo's walls, and layers laid on them:
 * a layer is drawn as its wall is, and stays what it was. The grid is seen
 * only with the tool in hand, and is kept with the photo once it is touched.
 */

/** The grid of a photo, or the one it starts with. Its places are pixels. */
export function gridOf(photo: Photo): PerspectiveGrid {
  const now = photo.layout?.perspective;
  return now ?? perspectivePreset(2, canvasSize(photo, layerFrame(photo)));
}

const put = (
  photoId: string,
  makers: (now: Photo) => ((now: PhotoDocument) => Edit<unknown> | null)[],
  more: { label: string; live?: boolean; key?: string },
) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = chained(now, makers(now as Photo));
    return edit && { ...edit, ...more };
  });

/** Changes the grid; what is on its walls stays as it is. Null: the one it starts with. */
export const putGrid = (
  photoId: string,
  change: Partial<PerspectiveGrid> | null,
  live = false,
) =>
  put(
    photoId,
    (now) => [
      (doc) =>
        setPerspectiveGrid(doc, change, canvasSize(now, layerFrame(now))),
    ],
    { label: 'Perspective grid', live, key: live ? 'walls' : undefined },
  );

/** Puts a corner of the walls on a place of the photo; where no walls are like that they stay. */
export function putCorner(
  photoId: string,
  corner: WallCorner,
  to: XY,
  live = false,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const next = photo && gridByCorner(gridOf(photo), corner, to);
  if (next) putGrid(photoId, next, live);
}

/** Cells of another size: the walls stay as large. */
export const putCell = (photoId: string, cell: number) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (photo) putGrid(photoId, gridWithCell(gridOf(photo), cell), true);
};

/** Where a layer is drawn, in pixels: its own top left, top right, bottom right, bottom left. */
export type Quad = readonly XY[];

function quadOf(photo: Photo, stepId: string): Quad | null {
  const bent = bentOf(photo, stepId);
  if (!bent) return null;
  const { frame } = bent;
  return [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([u, v]) => {
    const { x, y } = onPhoto(bent, u, v);
    return { x: x * frame.width, y: y * frame.height };
  });
}

export type OnWall = { plane: PerspectivePlane; rect: PlaneRect };

/** Its corners as a wall has them, whichever way its picture is mirrored. */
const ORDERS = [
  [0, 1, 2, 3],
  [1, 0, 3, 2],
  [3, 2, 1, 0],
  [2, 3, 0, 1],
];

/** The wall a layer is drawn on, and its box there in cells. */
function wallOf(grid: PerspectiveGrid, quad: Quad): OnWall | null {
  for (const plane of PERSPECTIVE_PLANES) {
    for (const order of ORDERS) {
      const flat = order.flatMap((i) => [quad[i].x, quad[i].y]);
      const rect = rectOnPlane(grid, plane, flat);
      if (rect) return { plane, rect };
    }
  }
  return null;
}

export type Laid = { stepId: string; quad: Quad; on: OnWall | null };

/** What is selected, where it is drawn, and the wall it is on; null when it is nothing a wall takes. */
export function laidOf(photo: Photo): Laid | null {
  const stepId = bendable(photo);
  const quad = stepId && quadOf(photo, stepId);
  return quad ? { stepId, quad, on: wallOf(gridOf(photo), quad) } : null;
}

const within = (quad: Quad, { x, y }: XY) => {
  const sides = quad.map((a, i) => {
    const b = quad[(i + 1) % 4];
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
  });
  return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
};

/** The layers a wall takes, the topmost first: a layer of several things is one. */
function* things(photo: Photo): Generator<Step> {
  for (const step of [...photo.steps].reverse()) {
    if (!isStepOn(photo, step) || isStepLocked(photo, step)) continue;
    const { groupId } = step;
    if (!groupId) yield step;
    else if (step.toolId === BOARD_TOOL ? !onlyThingOn(photo, groupId) : true) {
      // Of a layer of one thing the thing, of one of several its board.
      const only = onlyThingOn(photo, groupId);
      if (step.toolId === BOARD_TOOL || only?.id === step.id) yield step;
    }
  }
}

/** The layer under a place of the photo: what is selected before what lies over it. */
export function thingUnder(photo: Photo, at: XY): string | null {
  const now = laidOf(photo);
  if (now && within(now.quad, at)) return now.stepId;
  for (const { id } of things(photo)) {
    const quad = quadOf(photo, id);
    if (quad && within(quad, at)) return id;
  }
  return null;
}

/** Selects a layer to lay. */
export function pickThing(photoId: string, stepId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || selectedThing(photo)?.id === stepId) return;
  const step = photo.steps.find(({ id }) => id === stepId);
  selectOne(
    photoId,
    step?.toolId === BOARD_TOOL && step.groupId
      ? { kind: 'group', groupId: step.groupId }
      : { kind: 'step', stepId },
  );
}

/** The wall shown under a place of the photo; the floor lies in front of neither. */
export function planeUnder(
  grid: PerspectiveGrid,
  at: XY,
): PerspectivePlane | null {
  for (const plane of PERSPECTIVE_PLANES) {
    const face = planeFace(grid, plane);
    if (!face) continue;
    const quad = [0, 1, 2, 3].map((i) => ({
      x: face[i * 2],
      y: face[i * 2 + 1],
    }));
    if (within(quad, at)) return plane;
  }
  return null;
}

const length = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);

/** How large a layer is in a wall's cells for it to look as large as it does, `at` a place there. */
function sizeAt(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  quad: Quad,
  at: XY,
): { width: number; height: number } | null {
  const place = planePoint(grid, plane, at);
  const map = planeMap(grid, plane);
  if (!place || !map) return null;
  const on = (x: number, y: number): XY => {
    const w = map[6] * x + map[7] * y + map[8];
    return {
      x: (map[0] * x + map[1] * y + map[2]) / w,
      y: (map[3] * x + map[4] * y + map[5]) / w,
    };
  };
  const [tl, tr, br, bl] = quad;
  const wide = (length(tl, tr) + length(bl, br)) / 2;
  const high = (length(tl, bl) + length(tr, br)) / 2;
  if (!(wide > 0 && high > 0)) return null;
  const { x, y } = place;
  // As tall as it is on a wall, as wide on the floor: the other side is foreshortened.
  const little = 0.05;
  if (plane === 'floor') {
    const cell = length(on(x - little, y), on(x + little, y)) / (2 * little);
    return { width: wide / cell, height: high / cell };
  }
  const cell = length(on(x, y - little), on(x, y + little)) / (2 * little);
  return { width: wide / cell, height: high / cell };
}

/** Lays a layer on a wall, its box there in cells. */
export const putOnWall = (
  photoId: string,
  stepId: string,
  { plane, rect }: OnWall,
  { live = false, key }: { live?: boolean; key?: string } = {},
) =>
  put(
    photoId,
    (now) => [
      (doc) =>
        doc.layout?.perspective
          ? null
          : setPerspectiveGrid(
              doc,
              gridOf(now),
              canvasSize(now, layerFrame(now)),
            ),
      (doc) =>
        attachToPlane(
          doc,
          [{ id: stepId, plane, ...rect }],
          layerFrame(now),
          pictureAspect,
        ),
    ],
    { label: 'Attach to perspective', live, key },
  );

/** Lays what is selected in the middle of a wall, as large as it is there or, not on one yet, as it looks. */
export function layOn(photoId: string, plane: PerspectivePlane) {
  const photo = usePhotoStore.getState().photos[photoId];
  const laid = photo && laidOf(photo);
  if (!laid) return;
  const grid = gridOf(photo);
  const face = planeFace(grid, plane);
  const ends = face && [
    planePoint(grid, plane, { x: face[0], y: face[1] }),
    planePoint(grid, plane, { x: face[4], y: face[5] }),
  ];
  const map = planeMap(grid, plane);
  if (!ends?.[0] || !ends[1] || !map) return;
  const [x, y] = [(ends[0].x + ends[1].x) / 2, (ends[0].y + ends[1].y) / 2];
  const w = map[6] * x + map[7] * y + map[8];
  const at = {
    x: (map[0] * x + map[1] * y + map[2]) / w,
    y: (map[3] * x + map[4] * y + map[5]) / w,
  };
  const size = laid.on?.rect ?? sizeAt(grid, plane, laid.quad, at);
  if (!size) return;
  const { width, height } = size;
  putOnWall(photoId, laid.stepId, {
    plane,
    rect: { x: x - width / 2, y: y - height / 2, width, height },
  });
}

/** Takes a layer off its wall: flat again. */
export const takeOffWall = (photoId: string, stepId: string) =>
  put(
    photoId,
    (now) => [(doc) => releasePerspective(doc, [stepId], layerFrame(now))],
    { label: 'Release with perspective' },
  );

/**
 * A layer dragged by a place of it: along its wall, and onto another as the
 * hand goes over it. The place it was taken by stays under the hand. Not on
 * a wall yet, it moves flat until it is over one.
 */
export function dragOnWalls(photoId: string, stepId: string, from: XY) {
  const photo = usePhotoStore.getState().photos[photoId];
  const quad = photo && quadOf(photo, stepId);
  if (!quad) return null;
  const grid = gridOf(photo);
  let on = wallOf(grid, quad);
  let size: { width: number; height: number } | null = on?.rect ?? null;
  /** Where it was taken, 0–1 of it: across, and up. */
  let grip: XY | null = null;
  const held = on && planePoint(grid, on.plane, from);
  if (on && held) {
    const { x, y, width, height } = on.rect;
    grip = { x: (held.x - x) / width, y: (held.y - y) / height };
  }
  grip ??= gripOf(quad, from);
  const { x: across, y: up } = grip;
  let last = from;
  return (at: XY): PerspectivePlane | null => {
    const plane = planeUnder(grid, at) ?? on?.plane;
    if (!plane) {
      moveFlat(photoId, stepId, { x: at.x - last.x, y: at.y - last.y });
      last = at;
      return null;
    }
    const place = planePoint(grid, plane, at);
    size ??= sizeAt(grid, plane, quad, at);
    if (!place || !size) return on?.plane ?? null;
    const { width, height } = size;
    on = {
      plane,
      rect: {
        x: place.x - across * width,
        y: place.y - up * height,
        width,
        height,
      },
    };
    putOnWall(photoId, stepId, on, { live: true });
    return plane;
  };
}

/** Moves a layer as it is, by pixels. */
const moveFlat = (photoId: string, stepId: string, by: XY) =>
  put(
    photoId,
    (now) => [
      (doc) => {
        const { width, height } = layerFrame(now);
        const from = { x: 0, y: 0, width: 1, height: 1 };
        return transformSteps(doc, [stepId], {
          from,
          to: { ...from, x: by.x / width, y: by.y / height },
          size: { width, height },
        });
      },
    ],
    { label: 'Move', live: true },
  );

/** Where in a layer not on a wall a place is, 0–1: across, and up. */
function gripOf(quad: Quad, at: XY): XY {
  const xs = quad.map(({ x }) => x);
  const ys = quad.map(({ y }) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  return {
    x: (at.x - left) / (right - left || 1),
    y: (bottom - at.y) / (bottom - top || 1),
  };
}

/** No side of a layer on a wall is shorter than this, in cells. */
const LEAST = 0.05;

/**
 * A layer on a wall sized by a corner of its box there (clockwise from the
 * top left), the one across staying: keeping its shape, or `free`.
 */
export function sizedOnWall(
  { plane, rect }: OnWall,
  corner: number,
  to: XY,
  free: boolean,
): OnWall {
  const toRight = corner === 1 || corner === 2;
  const toTop = corner < 2;
  const still = {
    x: toRight ? rect.x : rect.x + rect.width,
    y: toTop ? rect.y : rect.y + rect.height,
  };
  let width = Math.max(LEAST, toRight ? to.x - still.x : still.x - to.x);
  let height = Math.max(LEAST, toTop ? to.y - still.y : still.y - to.y);
  if (!free) {
    const by = Math.max(width / rect.width, height / rect.height);
    width = rect.width * by;
    height = rect.height * by;
  }
  return {
    plane,
    rect: {
      x: toRight ? still.x : still.x - width,
      y: toTop ? still.y : still.y - height,
      width,
      height,
    },
  };
}

/** The most pixels a cell of a grid is made: half of the shorter wall. */
export function mostCell(grid: PerspectiveGrid): number {
  const { left, right, up } = reachOf(grid);
  return Math.max(2, Math.round((grid.cell * Math.min(left, right, up)) / 2));
}
