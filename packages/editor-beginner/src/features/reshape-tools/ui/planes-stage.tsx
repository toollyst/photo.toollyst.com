'use client';

import {
  cn,
  follow,
  isTypingTarget,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useShownPicture,
  useStageView,
  useT,
} from '@photo/editor';
import type { LiveBend, Size } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  canPaint,
  lookUnder,
  useRetouchOn,
} from '../../../shared/model/stage/aim';
import { setBending } from '../../../shared/model/tools/bending';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { LineLoupe, type LoupeAt } from '../../../shared/ui/stage/loupe';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { bentBy, bentLayer, putBent } from '../model/bent';
import {
  type CornerAt,
  cornersWith,
  drawnPlane,
  isGood,
  isPlane,
  layCorner,
  moveCorner,
  nearCorner,
  type Planes,
  planesHand,
  planesIn,
  planeValues,
  type Quad,
  setPlanesHand,
  usePlanesHand,
  withoutPlane,
} from '../model/planes';

/** A corner is on another's this near it, in CSS px. */
const NEAR = 14;
/**
 * A plane drawn this near the side of another has it for its own; by a
 * finger from farther, its corners being larger to press.
 */
const MEETS = 36;
const MEETS_FINGER = 52;
/** A plane drawn smaller than this, in CSS px each way, is a press. */
const LEAST = 12;

const pathOf = (quad: Quad, { width, height }: Size) =>
  `M${quad.map(({ x, y }) => `${x * width} ${y * height}`).join('L')}Z`;

/** The photo with planes laid along its walls. */
export function PlanesStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Laying photo={photo} /> : null;
}

function Laying({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const on = useRetouchOn(photo);
  const step = bentLayer(photo, 'perspective-warp', on);
  const { phase, picked } = usePlanesHand((s) => planesHand(s, photoId));
  const finger = useFinger();
  const root = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<Planes | null>(null);
  const [drawn, setDrawn] = useState<Quad | null>(null);
  const [under, setUnder] = useState<LoupeAt | null>(null);
  const picture = useShownPicture(photoId, finger);
  const own = useMemo(() => planesIn(step), [step]);
  const planes = dragged ?? own;
  const lays = phase === 'lay';
  const shown = lays ? planes.laid : planes.moved;

  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  // While planes are laid, the photo is seen as it was: they lie on that.
  const bendOf = ({ laid, moved }: Planes): LiveBend => {
    const { planes: from, warped } = planeValues({
      laid,
      moved: lays ? laid : moved,
    });
    return { kind: 'planes', planes: from, warped };
  };
  const isMoved = own.laid.some((quad, p) =>
    quad.some(
      ({ x, y }, c) => own.moved[p][c].x !== x || own.moved[p][c].y !== y,
    ),
  );
  const { steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what of the photo it is told by
  const rest = useMemo(
    () =>
      bentBy(photo, step, on, bendOf(own), lays && isMoved ? 'rests' : null),
    [steps, groups, step, on.on, on.stepId, own, lays, isMoved],
  );
  useLayoutEffect(() => {
    if (!dragged) setBending(photoId, rest);
  }, [photoId, dragged, rest]);
  useLayoutEffect(() => () => setBending(photoId, null), [photoId]);

  const show = (next: Planes) => {
    setDragged(next);
    setBending(photoId, { ...rest, bend: bendOf(next), hand: 'moves' });
  };
  const put = (next: Planes, label: string, key?: string) => {
    setBending(photoId, { ...rest, bend: bendOf(next), hand: 'rests' });
    putBent(photoId, 'perspective-warp', planeValues(next), label, key);
  };

  /** How far two places are apart on the screen, in CSS px. */
  const apart = (box: DOMRect) => (a: XY, b: XY) =>
    Math.hypot((a.x - b.x) * box.width, (a.y - b.y) * box.height);
  const placeOf = (e: { clientX: number; clientY: number }, box: DOMRect) => ({
    x: (e.clientX - box.left) / box.width,
    y: (e.clientY - box.top) / box.height,
  });

  /** On empty ground: a plane from here to where the hand goes. */
  const draw = (event: ReactPointerEvent<HTMLElement>) => {
    const area = root.current;
    if (!area) return;
    setPlanesHand(photoId, { picked: null });
    if (!lays || !canPaint(photoId)) return;
    const box = area.getBoundingClientRect();
    const from = placeOf(event, box);
    const reach = finger ? MEETS_FINGER : MEETS;
    let quad: Quad | null = null;
    follow(event, {
      of: [],
      slop: 3,
      move: (e) => {
        const now = area.getBoundingClientRect();
        const to = placeOf(e, now);
        const large =
          Math.abs(to.x - from.x) * now.width >= LEAST &&
          Math.abs(to.y - from.y) * now.height >= LEAST;
        quad = large ? drawnPlane(own.laid, from, to, reach, apart(now)) : null;
        setDrawn(quad);
      },
      end: (done) => {
        setDrawn(null);
        if (!done || !quad || !isPlane(quad)) return;
        put(
          { laid: [...own.laid, quad], moved: [...own.moved, quad] },
          'Lay a plane',
        );
        setPlanesHand(photoId, { picked: own.laid.length });
      },
    });
  };

  const changed = (at: CornerAt, to: XY): Planes =>
    lays ? layCorner(own, at, to) : moveCorner(own, at, to);

  const onCorner = (at: CornerAt) => (event: ReactPointerEvent) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    setPlanesHand(photoId, { picked: at.plane });
    if (!canPaint(photoId)) return;
    const press = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== 'mouse';
    const was = shown[at.plane][at.corner];
    let next: Planes | null = null;
    follow(event, {
      of: [],
      slop: 2,
      move: (e) => {
        const box = area.getBoundingClientRect();
        let to = {
          x: was.x + (e.clientX - press.x) / box.width,
          y: was.y + (e.clientY - press.y) / box.height,
        };
        if (lays) {
          const near = nearCorner(own.laid, to, NEAR, apart(box), at.plane);
          const shared = cornersWith(own.laid, at).length > 1;
          if (near && !shared) to = own.laid[near.plane][near.corner];
        }
        const now = changed(at, to);
        // Not inside out: it stays as it was until the hand is back.
        if (!isGood(now)) return;
        next = now;
        show(now);
        if (touch) {
          setUnder({
            ...to,
            left: e.clientX,
            top: e.clientY,
            finger: true,
          });
        }
      },
      end: (done, moved) => {
        setUnder(null);
        if (done && moved && next) {
          put(next, lays ? 'Lay a plane' : 'Move a plane');
        }
        setDragged(null);
      },
    });
  };

  const onKey = (at: CornerAt) => (event: ReactKeyboardEvent) => {
    if (isTypingTarget(event.target)) return;
    const box = root.current?.getBoundingClientRect();
    const way = ARROWS[event.key];
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      event.stopPropagation();
      put(withoutPlane(own, at.plane), 'Remove a plane');
      setPlanesHand(photoId, { picked: null });
      return;
    }
    if (!way || !box || !canPaint(photoId)) return;
    event.preventDefault();
    event.stopPropagation();
    const by = event.shiftKey ? 10 : 1;
    const was = shown[at.plane][at.corner];
    const next = changed(at, {
      x: was.x + way.x * by * Math.max(1 / box.width, 1 / frame.width),
      y: was.y + way.y * by * Math.max(1 / box.height, 1 / frame.height),
    });
    if (!isGood(next)) return;
    put(
      next,
      lays ? 'Lay a plane' : 'Move a plane',
      `plane:${lays}:${at.plane}:${at.corner}`,
    );
  };

  const hit = finger ? 44 : 24;
  /** Of corners that share a place, one is there to press. */
  const isFirst = (at: CornerAt) => {
    const [first] = cornersWith(planes.laid, at).sort(
      (a, b) => a.plane - b.plane || a.corner - b.corner,
    );
    return first.plane === at.plane && first.corner === at.corner;
  };
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={lays ? 'crosshair' : 'default'}
      onPress={draw}
      onHover={() => {}}
      onEnter={
        lays
          ? (at) => {
              const { width, height } = frame;
              const [x, y] = [at.x / width, at.y / height];
              const quad = [
                { x: x - 0.1, y: y - 0.1 },
                { x: x + 0.1, y: y - 0.1 },
                { x: x + 0.1, y: y + 0.1 },
                { x: x - 0.1, y: y + 0.1 },
              ];
              if (!canPaint(photoId)) return;
              put(
                { laid: [...own.laid, quad], moved: [...own.moved, quad] },
                'Lay a plane',
              );
            }
          : undefined
      }
    >
      <div
        ref={root}
        data-planes={phase}
        className="pointer-events-none absolute inset-0 select-none"
      >
        <OnPicture frame={frame}>
          {[...shown, ...(drawn ? [drawn] : [])].map((quad, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a plane is told by its place among them
            <g key={index}>
              <path
                d={pathOf(quad, frame)}
                className="fill-none stroke-black/50 stroke-3 [vector-effect:non-scaling-stroke]"
              />
              <path
                d={pathOf(quad, frame)}
                data-plane={index}
                className={cn(
                  'stroke-white [vector-effect:non-scaling-stroke]',
                  picked === index ? 'fill-brand/15' : 'fill-white/5',
                )}
              />
            </g>
          ))}
        </OnPicture>
        {shown.flatMap((quad, plane) =>
          quad.map(({ x, y }, corner) => {
            const at = { plane, corner };
            if (!isFirst(at)) return null;
            return (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: a corner is told by its place
                key={`${plane} ${corner}`}
                type="button"
                data-plane-at={`${plane}.${corner}`}
                aria-label={t(
                  'Plane {plane}, corner {corner}. Arrow keys move it, Delete takes the plane out.',
                  { plane: plane + 1, corner: corner + 1 },
                )}
                aria-roledescription={t('movable corner')}
                onFocus={() => setPlanesHand(photoId, { picked: plane })}
                onPointerDown={onCorner(at)}
                onKeyDown={onKey(at)}
                style={{
                  left: `${x * 100}%`,
                  top: `${y * 100}%`,
                  width: hit,
                  height: hit,
                }}
                className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'block size-3 rounded-xs border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand',
                    !lays && 'rounded-full',
                  )}
                />
              </button>
            );
          }),
        )}
        {under && picture && lays ? (
          <LineLoupe
            picture={picture}
            at={under}
            line={{
              d: shown.map((quad) => pathOf(quad, frame)).join(''),
              frame,
            }}
          />
        ) : null}
      </div>
    </PhotoSurface>
  );
}
