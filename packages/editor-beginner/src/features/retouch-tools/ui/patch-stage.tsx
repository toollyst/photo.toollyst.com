'use client';

import {
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  usePieces,
  useStageView,
} from '@photo/editor';
import type { Area, Stroke } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  dragOnStage,
  keysOf,
  type Moved,
  type XY,
} from '../../../shared/lib/drag-on-stage';
import { useFrame } from '../../../shared/lib/use-frame';
import { pxBrush } from '../../../shared/model/px-brush';
import { paintLive } from '../../../shared/model/strokes';
import { followStroke } from '../lib/follow-stroke';
import { useBrushKeys, useMarkKeys } from '../lib/keys';
import { nearest } from '../lib/marks';
import { strokeOf } from '../lib/stroke';
import { useCover } from '../lib/use-cover';
import { useInside } from '../lib/use-inside';
import { lookUnder } from '../model/aim';
import { arrowOf } from '../model/mark-keys';
import { canPaint } from '../model/paint';
import {
  areaOfPatch,
  areaOfPieces,
  byOf,
  type Cover,
  coveredFrom,
  goRound,
  letGo,
  nudgePatch,
  type OnPatch,
  overHand,
  patchIn,
  usePatches,
} from '../model/patch';
import { takePatchBack } from '../model/patch-back';
import { PATCH, takesBack, useRetouch } from '../model/settings';
import { BrushRing, type RingHandle } from './brush-ring';
import { CoverEdge } from './cover-edge';
import { type Over, overOf, PhotoSurface } from './photo-surface';

/** Pressed so near (CSS px) where it is taken from, that is dragged. */
const REACH = { mouse: 10, finger: 22 } as const;
/** So far (CSS px) before a press goes round something. */
const SLOP = 4;
/** What is gone round is this many pixels of the screen, or nothing. */
const LEAST = 30;

const WHOLE = { soft: 0, cover: 100, flow: 100 };

/** How much a line goes round, by its two ends joined. */
function sizeOf(points: readonly XY[]): number {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return Math.abs(sum) / 2;
}

/** What a press does as it goes on, and once it is let go of. */
type Hand = { move: (now: Moved) => void; end: (done: boolean) => void };

export function PatchStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Patching photo={photo} /> : null;
}

function Patching({ photo }: { photo: Photo }) {
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const back = useRetouch((s) => takesBack(PATCH, { ...s, turned: false }));
  const pieces = usePieces(photoId);
  const up = usePatches((s) => s.up[photoId]);
  const moving = usePatches((s) => s.by);
  const op = usePatches((s) => s.op);
  const selected = useInside(photo);
  const step = patchIn(photo, up);
  const area: Area | null = step
    ? areaOfPatch(step)
    : (areaOfPieces(pieces) ?? selected);
  const { cover, told } = useCover(photoId, area);
  /** What a press that began before is decided by, and what waits for it, let go of already. */
  const latest = useRef({ photo, on: { step, area } as OnPatch, cover, told });
  const waits = useRef<(() => void) | null>(null);
  const ring = useRef<RingHandle>(null);
  const line = useRef<SVGPathElement>(null);
  const [over, setOver] = useState(false);
  const by = moving ?? (step ? byOf(step, photo) : null);

  useBrushKeys(PATCH, short);
  useMarkKeys(true, (event) => {
    const way = arrowOf(event);
    return !!way && nudgePatch(photoId, way);
  });
  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);
  useLayoutEffect(() => {
    latest.current = { photo, on: { step, area }, cover, told };
    if (!told) return;
    const then = waits.current;
    waits.current = null;
    then?.();
  });

  /** Whether a pixel of the photo is in what is covered. */
  const covers = ({ x, y }: XY, cover: Cover | null) => {
    const context = cover?.canvas.getContext('2d');
    if (!cover || !context) return false;
    const at = [
      Math.floor((x / frame.width) * cover.canvas.width),
      Math.floor((y / frame.height) * cover.canvas.height),
    ];
    return context.getImageData(at[0], at[1], 1, 1).data[3] > 127;
  };
  const middle = cover && {
    x: (cover.box.x + cover.box.width / 2) * frame.width,
    y: (cover.box.y + cover.box.height / 2) * frame.height,
  };
  const onSource = ({ at, px, finger }: Over) =>
    !!step &&
    !!by &&
    !!middle &&
    !!nearest(
      [{ at: { x: middle.x + by.x, y: middle.y + by.y } }],
      at,
      (finger ? REACH.finger : REACH.mouse) * px,
    );

  const hover = (now: Over | null) => {
    ring.current?.put(back ? (now?.at ?? null) : null, { cross: null });
    setOver(!!now && !back && (onSource(now) || covers(now.at, cover)));
  };

  const rub = (event: ReactPointerEvent<HTMLElement>, first: Over) => {
    const px = pxBrush(PATCH, short);
    let made: Stroke | null = null;
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: first.px,
      go: (way, at) => {
        made = strokeOf(way, px, frame, WHOLE);
        paintLive(photoId, { stroke: made, look: { kind: 'tint' } });
        ring.current?.put(at, { cross: null });
      },
      end: (done) => {
        paintLive(photoId, null);
        if (done && made) void takePatchBack(photoId, made);
      },
    });
  };

  /** Drags where it is taken from. */
  const taking = (cover: Cover): Hand => {
    const { photo, on } = latest.current;
    const start = on.step ? byOf(on.step, photo) : { x: 0, y: 0 };
    const under = overHand(photo, on, start);
    // Pressed inside of what is covered, a patch taken up starts from there too.
    let press: XY | null = null;
    let to = start;
    return {
      move: ({ at }) => {
        press ??= at;
        to = { x: start.x + at.x - press.x, y: start.y + at.y - press.y };
        usePatches.setState({ by: to });
        paintLive(photoId, {
          ...coveredFrom(cover, to, photo),
          look: { kind: 'copy' },
          under,
        });
      },
      end: (done) => {
        paintLive(photoId, null);
        usePatches.setState({ by: null });
        const went = Math.hypot(to.x - start.x, to.y - start.y) >= 1;
        if (done && went) letGo(photo, on, cover, to);
      },
    };
  };

  const draw = (d: string) => line.current?.setAttribute('d', d);
  /** Goes round something. */
  const round = ({ px }: Over, how: typeof op): Hand => {
    const points: XY[] = [];
    return {
      move: ({ trail, dragged }) => {
        for (const point of trail) {
          const last = points.at(-1);
          if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= px) {
            points.push(point);
          }
        }
        if (dragged) {
          draw(
            points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''),
          );
        }
      },
      end: (done) => {
        draw('');
        const wide = sizeOf(points) / px ** 2 >= LEAST;
        if (!done || !wide) return;
        goRound(
          photoId,
          points.map(({ x, y }) => ({
            x: x / frame.width,
            y: y / frame.height,
          })),
          how,
          latest.current.on,
        );
      },
    };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const first = overOf(event.currentTarget, frame, event);
    if (!canPaint(photoId)) return;
    if (back) {
      rub(event, first);
      return;
    }
    const { shift, alt } = keysOf(event);
    const how = shift ? 'add' : alt ? 'subtract' : op;
    // Pressed again before what was gone round is told, it is only known
    // then whether that is dragged: until then it goes round.
    let hand = round(first, how);
    let decided = how !== 'replace';
    const gone: Moved[] = [];
    const decide = () => {
      if (decided || !latest.current.told) return;
      decided = true;
      const { cover } = latest.current;
      if (!cover || !(onSource(first) || covers(first.at, cover))) return;
      draw('');
      hand = taking(cover);
      for (const now of gone) hand.move(now);
    };
    decide();
    waits.current = null;
    dragOnStage(event, {
      photoId,
      frame,
      slop: SLOP,
      move: (now) => {
        if (!decided) gone.push(now);
        hand.move(now);
        decide();
      },
      end: (done) => {
        decide();
        if (decided || !done) hand.end(done);
        else {
          waits.current = () => {
            decide();
            hand.end(true);
          };
        }
      },
    });
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={back ? 'none' : over ? 'move' : 'crosshair'}
      onPress={onPress}
      onHover={hover}
    >
      {cover ? <CoverEdge cover={cover} frame={frame} by={by} /> : null}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${frame.width} ${frame.height}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        <path
          ref={line}
          data-patch-line
          fill="none"
          stroke="white"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          className="[filter:drop-shadow(0_0_1px_black)]"
        />
      </svg>
      <BrushRing
        ref={ring}
        tool={PATCH}
        frame={frame}
        back={back}
        hidden={!back}
      />
    </PhotoSurface>
  );
}
