'use client';

import type { Mockup } from '@photo/doc';
import {
  follow,
  layerFrame,
  msg,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  LAID_SIZE,
  type Laid,
  offSurface,
  onLaid,
  onSurface,
  type Size,
  type Surface,
  type SurfaceXY,
} from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { pictureUnder, pixelAt } from '../../../shared/lib/stage/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage/stage-places';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { ARROWS, useKeyCross } from '../../../shared/ui/key-cross';
import { DrawnLine, OnPicture } from '../../../shared/ui/stage/drawn-line';
import {
  faceOf,
  layBy,
  mockupOn,
  putFacePoint,
  putMockup,
  useMockupHand,
} from '../model/mockup';

/** How far (CSS px) a press goes before it is a drag. */
const SLOP = 4;
/** The face is drawn as a net of so many each way, its lines through so many places. */
const NET = 4;
const ALONG = 24;

const lineThrough = (points: readonly SurfaceXY[]) =>
  `M${points.map(([x, y]) => `${x} ${y}`).join('L')}`;
const steps = (count: number) =>
  Array.from({ length: count + 1 }, (_, i) => i / count);

/** The face as a net over the thing. */
function netOf(surface: Surface): string {
  const to = onSurface(surface);
  const ways = steps(NET).flatMap((at) => [
    steps(ALONG).map((t) => to(t, at)),
    steps(surface.round ? ALONG : 1).map((t) => to(at, t)),
  ]);
  return ways.map(lineThrough).join('');
}

/** The edge of the art where it lies. */
function edgeOf(surface: Surface, laid: Laid): string {
  const to = onLaid(laid, surface);
  const along = steps(ALONG);
  return `${lineThrough([
    ...along.map((t) => to(t, 0)),
    ...along.map((t) => to(1, t)),
    ...along.map((t) => to(1 - t, 1)),
    ...along.map((t) => to(0, 1 - t)),
  ])}Z`;
}

/** What is selected, pressed onto a thing in the photo, then slid over its face. */
export function MockupStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const mockup = photo && mockupOn(photo);
  const frame = photo && layerFrame(photo);
  const surface = mockup && frame && faceOf(mockup, frame);
  return mockup && surface ? (
    <OnTheFace photoId={photoId} mockup={mockup} surface={surface} />
  ) : (
    <Lay photoId={photoId} />
  );
}

/** Not laid yet: a press says on what. */
function Lay({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const root = useRef<HTMLButtonElement>(null);
  useStageFocus(root);
  const lay = ({ x, y }: { x: number; y: number }) =>
    void layBy(photoId, { at: { x: x / frame.width, y: y / frame.height } });
  const { onKeyDown, mark, drop } = useKeyCross({
    photoId,
    frame,
    onEnter: lay,
  });
  return (
    <>
      <button
        ref={root}
        type="button"
        data-mockup-stage="lay"
        aria-label={t(
          'Press the thing to lay it on. Enter puts a cross there, the arrow keys move it, Enter lays.',
        )}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drop();
          const box = pictureUnder(event.currentTarget).getBoundingClientRect();
          const at = pixelAt(box, frame, {
            x: event.clientX,
            y: event.clientY,
          });
          if (at.x < 0 || at.y < 0 || at.x > frame.width || at.y > frame.height)
            return;
          // A second finger moves the photo: the press is none then.
          follow(event, {
            slop: SLOP,
            of: [],
            move: () => {},
            end: (done, moved) => done && !moved && lay(at),
          });
        }}
        onKeyDown={onKeyDown}
        className="absolute inset-0 cursor-crosshair touch-none outline-none"
      />
      {mark}
    </>
  );
}

const FACE_NAMES = [
  msg('Top left of the face'),
  msg('Top right of the face'),
  msg('Bottom right of the face'),
  msg('Bottom left of the face'),
  msg('Front of its top edge'),
  msg('Front of its bottom edge'),
];
const ART_NAMES = [
  msg('Top left of what is laid'),
  msg('Top right of what is laid'),
  msg('Bottom right of what is laid'),
  msg('Bottom left of what is laid'),
];

function OnTheFace({
  photoId,
  mockup,
  surface,
}: {
  photoId: string;
  mockup: Mockup;
  surface: Surface;
}) {
  const t = useT();
  const { hand } = useMockupHand();
  const { laid, id } = mockup;
  const { frame } = surface;
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLButtonElement>(null);
  useStageFocus(body);
  const back = offSurface(surface);
  const to = onLaid(laid, surface);

  const placeOf = (e: { clientX: number; clientY: number }): SurfaceXY => {
    const area = root.current as HTMLElement;
    const box = pictureUnder(area).getBoundingClientRect();
    const { x, y } = pixelAt(box, frame, { x: e.clientX, y: e.clientY });
    return [x, y];
  };
  /** From the middle of the art, in widths of the face. */
  const fromMiddle = (at: SurfaceXY): SurfaceXY => {
    const [u, v] = back(at);
    return [u - laid.u, (v - laid.v) / laid.wide];
  };

  const drag =
    (move: (e: PointerEvent, was: SurfaceXY) => void, tap?: () => void) =>
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      const was = placeOf(event);
      follow(event, {
        slop: SLOP,
        of: [mockup.own.id],
        move: (e) => move(e, was),
        end: (done, moved) => done && !moved && tap?.(),
      });
    };

  /** The art slides over its face, as far as it stays on it. */
  const slide = drag((e, was) => {
    const [u0, v0] = back(was);
    const [u, v] = back(placeOf(e));
    slideTo(laid.u + u - u0, laid.v + v - v0, true);
  });
  const slideTo = (u: number, v: number, live = false) =>
    putMockup(photoId, id, { u: onIt(u), v: onIt(v) }, live);
  /** The face goes where a hand takes it. */
  const shift = drag((e, was) => {
    const [x, y] = placeOf(e);
    moveFace(x - was[0], y - was[1], true);
  });
  const moveFace = (x: number, y: number, live = false) =>
    putMockup(
      photoId,
      id,
      {
        face: laid.face.map(
          (n, i) => n + (i % 2 ? y / frame.height : x / frame.width),
        ),
      },
      live,
    );
  /** Outside its face, a press lays it on what is there. */
  const elsewhere = (event: ReactPointerEvent<HTMLElement>) => {
    const [x, y] = placeOf(event);
    const at = { x: x / frame.width, y: y / frame.height };
    const isOn = at.x >= 0 && at.y >= 0 && at.x <= 1 && at.y <= 1;
    drag(
      () => {},
      () => isOn && void layBy(photoId, { at }),
    )(event);
  };

  const resize = drag((e, was) => {
    const [from, now] = [fromMiddle(was), fromMiddle(placeOf(e))];
    const by = Math.hypot(...now) / Math.max(1e-6, Math.hypot(...from));
    sizeTo(laid.size * by, true);
  });
  const sizeTo = (size: number, live = false) =>
    putMockup(
      photoId,
      id,
      { size: Math.min(LAID_SIZE.most, Math.max(LAID_SIZE.least, size)) },
      live,
    );
  const turn = drag((e, was) => {
    const [from, now] = [fromMiddle(was), fromMiddle(placeOf(e))];
    const degrees =
      laid.turn +
      ((Math.atan2(now[1], now[0]) - Math.atan2(from[1], from[0])) * 180) /
        Math.PI;
    turnTo(e.shiftKey ? Math.round(degrees / 15) * 15 : degrees, true);
  });
  const turnTo = (degrees: number, live = false) =>
    putMockup(
      photoId,
      id,
      { turn: ((((degrees + 180) % 360) + 360) % 360) - 180 },
      live,
    );

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    const by = event.shiftKey ? 10 : 1;
    const turned = event.key === ']' ? by : event.key === '[' ? -by : 0;
    if (!way && !turned) return;
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (turned) turnTo(laid.turn + turned);
    else if (way && hand === 'face') moveFace(way.x * by, way.y * by);
    else if (way && event.altKey)
      sizeTo(laid.size + (way.x - way.y) * by * 0.005);
    else if (way)
      slideTo(
        laid.u + way.x * by * 0.005,
        laid.v + way.y * by * 0.005 * laid.wide,
      );
  };

  const net = netOf(surface);
  const edge = edgeOf(surface, laid);
  const artHandles = [to(0, 0), to(1, 0), to(1, 1), to(0, 1)];
  const top = to(0.5, 0);
  // Above the art as it lies, a finger's breadth of it.
  const turner = to(0.5, -Math.min(0.5, 0.18 * Math.max(1, laid.aspect)));
  const facePoints = [...surface.corners, ...(surface.round ?? [])];
  return (
    <div
      ref={root}
      data-mockup-stage={hand}
      className="pointer-events-none absolute inset-0 select-none"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-mockup-around
        onPointerDown={elsewhere}
        className="pointer-events-auto absolute -inset-[100vmax] touch-none cursor-crosshair"
      />
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${frame.width} ${frame.height}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        <path
          d={hand === 'face' ? faceLine(surface) : edge}
          fill="transparent"
          onPointerDown={
            (hand === 'face' ? shift : slide) as unknown as (
              event: ReactPointerEvent<SVGPathElement>,
            ) => void
          }
          className="pointer-events-auto cursor-move touch-none"
        />
      </svg>
      <OnPicture frame={frame}>
        <path
          data-mockup-net
          d={net}
          className="fill-none stroke-black/30 stroke-2 [vector-effect:non-scaling-stroke]"
        />
        <path
          d={net}
          className="fill-none stroke-white/70 [vector-effect:non-scaling-stroke]"
        />
        {hand === 'art' ? (
          <>
            <path
              d={lineThrough([top, turner])}
              className="fill-none stroke-white stroke-2 [vector-effect:non-scaling-stroke]"
            />
            <DrawnLine d={edge} />
          </>
        ) : null}
      </OnPicture>
      <button
        ref={body}
        type="button"
        data-mockup-body
        aria-label={
          hand === 'face'
            ? t('The face. Arrow keys move it, [ and ] turn what is laid.')
            : t(
                'What is laid. Arrow keys slide it, with Alt make it larger or smaller, [ and ] turn it.',
              )
        }
        aria-roledescription={t('movable')}
        onPointerDown={hand === 'face' ? shift : slide}
        onKeyDown={onKeyDown}
        style={at(
          hand === 'face' ? onSurface(surface)(0.5, 0.5) : to(0.5, 0.5),
          frame,
        )}
        className="pointer-events-auto absolute size-6 -translate-1/2 cursor-move touch-none rounded-full outline-none focus-visible:ring-3 focus-visible:ring-brand pointer-coarse:size-11"
      />
      {hand === 'art' ? (
        <>
          {artHandles.map((place, i) => (
            <Handle
              key={ART_NAMES[i]}
              place={place}
              frame={frame}
              name={t('{name}. Arrow keys make it larger or smaller.', {
                name: t(ART_NAMES[i]),
              })}
              data-mockup-corner={i}
              onPointerDown={resize}
              onArrow={(way, by) =>
                sizeTo(laid.size + (way.x - way.y) * by * 0.005)
              }
              className="cursor-nwse-resize"
            >
              <span className="block size-3 rounded-xs border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand" />
            </Handle>
          ))}
          <Handle
            place={turner}
            frame={frame}
            name={t('Turn. Arrow keys turn it.')}
            data-mockup-turn
            onPointerDown={turn}
            onArrow={(way, by) => turnTo(laid.turn + (way.x - way.y) * by)}
            className="cursor-grab"
          >
            <span className="block size-3 rounded-full border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand" />
          </Handle>
        </>
      ) : (
        facePoints.map((place, i) => (
          <Handle
            key={FACE_NAMES[i]}
            place={place}
            frame={frame}
            name={t('{name}. Arrow keys move it.', { name: t(FACE_NAMES[i]) })}
            data-mockup-point={i}
            onPointerDown={drag((e, was) => {
              const [x, y] = placeOf(e);
              putFacePoint(
                photoId,
                mockup,
                frame,
                i,
                [place[0] + x - was[0], place[1] + y - was[1]],
                true,
              );
            })}
            onArrow={(way, by) =>
              putFacePoint(photoId, mockup, frame, i, [
                place[0] + way.x * by,
                place[1] + way.y * by,
              ])
            }
            className="cursor-move"
          >
            <span className="block size-3.5 rounded-full border-2 border-white bg-brand shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand" />
          </Handle>
        ))
      )}
    </div>
  );
}

/** Its middle never leaves the face: there is always some of it to take hold of. */
const onIt = (n: number) => Math.min(1, Math.max(0, n));

const at = ([x, y]: SurfaceXY, frame: Size) => ({
  left: `${(x / frame.width) * 100}%`,
  top: `${(y / frame.height) * 100}%`,
});

/** All round the face, as the net's own edge. */
function faceLine(surface: Surface): string {
  const to = onSurface(surface);
  const along = steps(ALONG);
  return `${lineThrough([
    ...along.map((t) => to(t, 0)),
    ...along.map((t) => to(1 - t, 1)),
  ])}Z`;
}

function Handle({
  place,
  frame,
  name,
  onPointerDown,
  onArrow,
  className,
  children,
  ...data
}: {
  place: SurfaceXY;
  frame: Size;
  name: string;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onArrow: (way: { x: number; y: number }, by: number) => void;
  className: string;
  children: ReactNode;
} & Record<`data-${string}`, unknown>) {
  const t = useT();
  const finger = useFinger();
  const side = finger ? 44 : 24;
  return (
    <button
      type="button"
      aria-label={name}
      aria-roledescription={t('movable corner')}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        const way = ARROWS[event.key];
        if (!way || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        event.stopPropagation();
        onArrow(way, event.shiftKey ? 10 : 1);
      }}
      style={{ ...at(place, frame), width: side, height: side }}
      className={`group pointer-events-auto absolute grid -translate-1/2 touch-none place-items-center outline-none ${className}`}
      {...data}
    >
      {children}
    </button>
  );
}
