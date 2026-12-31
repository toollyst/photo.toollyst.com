'use client';

import {
  follow,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  pulledWarp,
  putWarpPoint,
  regridWarp,
  type WarpMesh,
  warpCells,
  warpPlace,
  warpPoint,
} from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { pictureUnder, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage/stage-places';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  type Bent,
  bendable,
  bentOf,
  onPhoto,
} from '../../../shared/model/tools/bent-box';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { inBox, putWarp, useWarpGrid } from '../model/bend';

/** The picture selected, under its warp's mesh. */
export function WarpStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const stepId = photo && bendable(photo);
  const bent = photo && stepId ? bentOf(photo, stepId) : null;
  return photo && stepId && bent ? (
    <Meshed photo={photo} stepId={stepId} bent={bent} />
  ) : null;
}

/** Parts a line of the mesh is drawn in. */
const partsOf = (mesh: WarpMesh) => Math.min(96, warpCells(mesh));

function Meshed({
  photo,
  stepId,
  bent,
}: {
  photo: Photo;
  stepId: string;
  bent: Bent;
}) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const finger = useFinger();
  const root = useRef<HTMLButtonElement>(null);
  useStageFocus(root);
  const grid = useWarpGrid();
  const mesh = bent.mesh ?? regridWarp(null, grid.columns, grid.rows);
  const { columns, rows } = mesh;

  const at = (s: number, v: number) => {
    const { x, y } = onPhoto(bent, ...warpPoint(mesh, s, v));
    return `${x * frame.width} ${y * frame.height}`;
  };
  const parts = partsOf(mesh);
  const share = Array.from({ length: parts + 1 }, (_, i) => i / parts);
  const line = (places: string[]) => `M${places.join('L')}`;
  const d = [
    ...Array.from({ length: columns }, (_, i) =>
      line(share.map((v) => at(i / (columns - 1), v))),
    ),
    ...Array.from({ length: rows }, (_, j) =>
      line(share.map((s) => at(s, j / (rows - 1)))),
    ),
  ].join('');

  /** The photo on the screen. */
  const shown = () =>
    root.current && pictureUnder(root.current).getBoundingClientRect();
  /** Where a pointer is in the box before its warp. */
  const placeOf = (e: { clientX: number; clientY: number }): XY | null => {
    const box = shown();
    return (
      (box &&
        inBox(bent, {
          x: (e.clientX - box.left) / box.width,
          y: (e.clientY - box.top) / box.height,
        })) ??
      null
    );
  };

  /** Follows a drag, the mesh made of how far the hand is from where it pressed. */
  const drag = (event: ReactPointerEvent, make: (by: XY) => WarpMesh) => {
    const press = placeOf(event);
    if (!press || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    follow(event, {
      slop: 2,
      move: (e) => {
        const now = placeOf(e);
        if (!now) return;
        putWarp(
          photoId,
          stepId,
          make({ x: now.x - press.x, y: now.y - press.y }),
          true,
        );
      },
    });
  };

  const points = Array.from({ length: columns * rows }, (_, k) => ({
    x: mesh.points[k * 2],
    y: mesh.points[k * 2 + 1],
  }));
  const onPoint = (index: number) => (event: ReactPointerEvent) => {
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const was = points[index];
    drag(event, ({ x, y }) =>
      putWarpPoint(mesh, index, { x: was.x + x, y: was.y + y }),
    );
  };
  /** Between the points: the picture there goes along, and the points round it as far as that takes. */
  const onPicture = (event: ReactPointerEvent) => {
    const press = placeOf(event);
    const place = press && warpPlace(mesh, press.x, press.y);
    if (place) drag(event, (by) => pulledWarp(mesh, place, by));
  };
  const onKey = (index: number) => (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    const box = shown();
    if (!way || !box) return;
    event.preventDefault();
    event.stopPropagation();
    const by = event.shiftKey ? 10 : 1;
    const was = onPhoto(bent, points[index].x, points[index].y);
    const to = inBox(bent, {
      x: was.x + way.x * by * Math.max(1 / box.width, 1 / frame.width),
      y: was.y + way.y * by * Math.max(1 / box.height, 1 / frame.height),
    });
    if (to) putWarp(photoId, stepId, putWarpPoint(mesh, index, to));
  };

  const hit = finger ? 44 : 22;
  return (
    <>
      <button
        ref={root}
        type="button"
        data-warp-stage
        aria-label={t('Drag the picture, or a point of its mesh.')}
        className="absolute -inset-[100vmax] cursor-move touch-none appearance-none bg-transparent outline-none select-none"
        onPointerDown={onPicture}
      />
      <div className="pointer-events-none absolute inset-0 select-none">
        <OnPicture frame={frame}>
          <path
            d={d}
            className="fill-none stroke-black/50 stroke-3 [vector-effect:non-scaling-stroke]"
          />
          <path
            d={d}
            data-warp-mesh={`${columns}x${rows}`}
            className="fill-none stroke-white [vector-effect:non-scaling-stroke]"
          />
        </OnPicture>
        {points.map(({ x, y }, index) => {
          const { x: left, y: top } = onPhoto(bent, x, y);
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a point is told by its place in the mesh
              key={index}
              type="button"
              data-warp-point={index}
              aria-label={t('Point {number}. Arrow keys move it.', {
                number: index + 1,
              })}
              onPointerDown={onPoint(index)}
              onKeyDown={onKey(index)}
              style={{
                left: `${left * 100}%`,
                top: `${top * 100}%`,
                width: hit,
                height: hit,
              }}
              className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
            >
              <span
                aria-hidden="true"
                className="block size-2.5 rounded-full border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand"
              />
            </button>
          );
        })}
      </div>
    </>
  );
}
