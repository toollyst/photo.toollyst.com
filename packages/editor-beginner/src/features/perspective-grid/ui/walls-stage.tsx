'use client';

import {
  follow,
  msg,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import {
  PERSPECTIVE_PLANES,
  type PerspectiveGrid,
  type PerspectivePlane,
  planeFace,
  planeLines,
  planePoint,
  planeQuad,
  type Size,
  WALL_CORNERS,
  type WallCorner,
  wallCorners,
} from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { overOf, PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import {
  dragOnWalls,
  gridOf,
  type Laid,
  laidOf,
  layOn,
  pickThing,
  putCorner,
  putOnWall,
  sizedOnWall,
  thingUnder,
} from '../model/walls';

const CORNER_NAMES: Readonly<Record<WallCorner, string>> = {
  foot: msg('Where the walls meet, at the floor'),
  top: msg('Where the walls meet, at the top'),
  leftFoot: msg('Left wall’s end, at the floor'),
  leftTop: msg('Left wall’s end, at the top'),
  rightFoot: msg('Right wall’s end, at the floor'),
  rightTop: msg('Right wall’s end, at the top'),
};

const SIZE_NAMES = [
  msg('Top left corner'),
  msg('Top right corner'),
  msg('Bottom right corner'),
  msg('Bottom left corner'),
];

const line = ([x1, y1, x2, y2]: readonly number[]) =>
  `M${x1} ${y1}L${x2} ${y2}`;
const closed = (points: readonly XY[]) =>
  `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}Z`;

/** The walls and the floor, a cell apart; the one a layer goes on is lit. */
function Walls({
  grid,
  lit,
}: {
  grid: PerspectiveGrid;
  lit: PerspectivePlane | null;
}) {
  const planes = useMemo(
    () =>
      PERSPECTIVE_PLANES.map((plane) => {
        const face = planeFace(grid, plane);
        return {
          plane,
          d: planeLines(grid, plane).map(line).join(''),
          face: face
            ? `M${face[0]} ${face[1]}L${face[2]} ${face[3]}L${face[4]} ${face[5]}L${face[6]} ${face[7]}Z`
            : '',
        };
      }),
    [grid],
  );
  return planes.map(({ plane, d, face }) => (
    <g key={plane} data-wall={plane} data-lit={lit === plane || undefined}>
      <path
        d={face}
        className={lit === plane ? 'fill-brand/25' : 'fill-none'}
      />
      <path
        d={d}
        className="fill-none stroke-black/35 stroke-2 [vector-effect:non-scaling-stroke]"
      />
      <path
        d={d}
        className="fill-none stroke-white/70 [stroke-width:0.75] [vector-effect:non-scaling-stroke]"
      />
      <path
        d={face}
        className="fill-none stroke-white [vector-effect:non-scaling-stroke]"
      />
    </g>
  ));
}

/** The walls fitted by their corners, and the layers laid on them. */
export function WallsStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Laying photo={photo} /> : null;
}

function Laying({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const root = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<PerspectivePlane | null>(null);
  const [over, setOver] = useState(false);
  const grid = gridOf(photo);
  const laid = laidOf(photo);
  const corners = useMemo(() => wallCorners(grid), [grid]);

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const surface = event.currentTarget;
    const { at } = overOf(surface, frame, event);
    const thing = thingUnder(photo, at);
    if (!thing) return;
    pickThing(photoId, thing);
    const go = dragOnWalls(photoId, thing, at);
    if (!go) return;
    follow(event, {
      of: [thing],
      slop: 3,
      move: (e) => setLit(go(overOf(surface, frame, e).at)),
      end: () => setLit(null),
    });
  };

  /** The arrows move the layer along its wall by a tenth of a cell, with ⇧ by one. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const way = ARROWS[event.key];
    if (!laid || !(way || event.key === 'Enter')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!laid.on) {
      layOn(photoId, 'left');
      return;
    }
    if (!way) return;
    const by = event.shiftKey ? 1 : 0.1;
    const { plane, rect } = laid.on;
    putOnWall(
      photoId,
      laid.stepId,
      {
        plane,
        rect: { ...rect, x: rect.x + way.x * by, y: rect.y - way.y * by },
      },
      { key: `wall-move:${laid.stepId}` },
    );
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={over ? 'move' : 'default'}
      onPress={onPress}
      onHover={(now) => setOver(!!now && !!thingUnder(photo, now.at))}
      onKeyDown={onKeyDown}
      words={{
        label: t('Lay layers on the walls'),
        about: t(
          'The arrow keys move the selected layer along its wall, with ⇧ ten times as far.',
        ),
      }}
    >
      <div
        ref={root}
        data-walls
        className="pointer-events-none absolute inset-0 select-none"
      >
        <OnPicture frame={frame}>
          <Walls grid={grid} lit={lit} />
          {laid ? (
            <>
              <path
                d={closed(laid.quad)}
                className="fill-none stroke-white stroke-3 [vector-effect:non-scaling-stroke]"
              />
              <path
                d={closed(laid.quad)}
                className="fill-none stroke-brand stroke-2 [vector-effect:non-scaling-stroke]"
              />
            </>
          ) : null}
        </OnPicture>
        {corners
          ? WALL_CORNERS.map((corner) => (
              <Handle
                key={corner}
                frame={frame}
                at={corners[corner]}
                name={t(CORNER_NAMES[corner])}
                area={root}
                mark={{ 'data-wall-corner': corner }}
                look="rounded-full bg-white"
                onMove={(to) => putCorner(photoId, corner, to, true)}
                onStep={(to) => putCorner(photoId, corner, to)}
              />
            ))
          : null}
        {laid?.on ? (
          <SizeHandles
            photoId={photoId}
            grid={grid}
            frame={frame}
            laid={laid}
            area={root}
          />
        ) : null}
      </div>
    </PhotoSurface>
  );
}

/** The corners of the layer on its wall: it is sized there, in the wall's perspective. */
function SizeHandles({
  photoId,
  grid,
  frame,
  laid,
  area,
}: {
  photoId: string;
  grid: PerspectiveGrid;
  frame: Size;
  laid: Laid;
  area: React.RefObject<HTMLDivElement | null>;
}) {
  const t = useT();
  const { on, stepId } = laid;
  const quad = on && planeQuad(grid, on.plane, on.rect);
  if (!on || !quad) return null;
  const size = (from: typeof on, index: number, to: XY, free: boolean) => {
    const place = planePoint(grid, from.plane, to);
    return place && sizedOnWall(from, index, place, free);
  };
  return SIZE_NAMES.map((name, index) => (
    <Handle
      key={name}
      frame={frame}
      at={{ x: quad[index * 2], y: quad[index * 2 + 1] }}
      name={t(name)}
      area={area}
      mark={{ 'data-wall-size': index }}
      look="rounded-xs bg-white border-brand"
      onStart={() => {
        const was = on;
        return (to, free) => {
          const next = size(was, index, to, free);
          if (next) putOnWall(photoId, stepId, next, { live: true });
        };
      }}
      onStep={(to) => {
        const next = size(on, index, to, false);
        if (next) {
          putOnWall(photoId, stepId, next, { key: `wall-size:${stepId}` });
        }
      }}
    />
  ));
}

/** A place on the photo a hand or the arrow keys move, in its pixels. */
function Handle({
  frame,
  at,
  name,
  area,
  mark,
  look,
  onMove,
  onStart,
  onStep,
}: {
  frame: Size;
  at: XY;
  name: string;
  area: React.RefObject<HTMLDivElement | null>;
  mark: Record<string, string | number>;
  look: string;
  onMove?: (to: XY, free: boolean) => void;
  /** What a drag does, from how things are as it begins. */
  onStart?: () => (to: XY, free: boolean) => void;
  onStep: (to: XY) => void;
}) {
  const t = useT();
  const hit = useFinger() ? 44 : 24;
  const onDown = (event: ReactPointerEvent) => {
    if (event.button !== 0 || !area.current) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const press = { x: event.clientX, y: event.clientY };
    const move = onStart?.() ?? onMove;
    follow(event, {
      slop: 2,
      move: (e) => {
        const box = area.current?.getBoundingClientRect();
        if (!box) return;
        move?.(
          {
            x: at.x + ((e.clientX - press.x) * frame.width) / box.width,
            y: at.y + ((e.clientY - press.y) * frame.height) / box.height,
          },
          e.shiftKey,
        );
      },
    });
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    const box = area.current?.getBoundingClientRect();
    if (!way || !box) return;
    event.preventDefault();
    event.stopPropagation();
    const by = (event.shiftKey ? 10 : 1) * Math.max(1, frame.width / box.width);
    onStep({ x: at.x + way.x * by, y: at.y + way.y * by });
  };
  return (
    <button
      type="button"
      {...mark}
      aria-label={t('{name}. Arrow keys move it.', { name })}
      aria-roledescription={t('movable corner')}
      onPointerDown={onDown}
      onKeyDown={onKeyDown}
      style={{
        left: `${(100 * at.x) / (frame.width || 1)}%`,
        top: `${(100 * at.y) / (frame.height || 1)}%`,
        width: hit,
        height: hit,
      }}
      className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
    >
      <span
        aria-hidden="true"
        className={`block size-3 border border-black/40 shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand ${look}`}
      />
    </button>
  );
}
