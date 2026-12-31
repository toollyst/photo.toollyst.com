'use client';

import {
  type CoverOf,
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
} from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { strokeOf } from '../../../shared/lib/stage/hand-stroke';
import { useCover } from '../../../shared/lib/use/use-cover';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { useInside } from '../../../shared/lib/use/use-inside';
import { canPaint, lookUnder } from '../../../shared/model/stage/aim';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import { paintLive } from '../../../shared/model/tools/strokes';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import {
  type Over,
  overOf,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { goingRound, type Hand, SLOP } from '../lib/go-round';
import { useBrushKeys, useMarkKeys } from '../lib/keys';
import { nearest } from '../lib/marks';
import { usePatchMode } from '../model/lifted';
import { arrowOf } from '../model/mark-keys';
import {
  areaOfPatch,
  areaOfPieces,
  byOf,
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
import {
  edgesOf,
  planeNow,
  putPlane,
  setPatchPlane,
  usePlane,
  useStepPlane,
} from '../model/plane';
import { PATCH, takesBack, useRetouch } from '../model/settings';
import { CoverEdge } from './cover-edge';
import { LiftStage } from './lift-stage';
import { PlaneCorners } from './plane-corners';
import { RoundLine } from './round-line';

/** Pressed so near (CSS px) where it is taken from, that is dragged. */
const REACH = { mouse: 10, finger: 22 } as const;
const WHOLE = { soft: 0, cover: 100, flow: 100 };

export function PatchStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const mode = usePatchMode(photo);
  if (!photo) return null;
  return mode === 'patch' ? (
    <Patching photo={photo} />
  ) : (
    <LiftStage photo={photo} />
  );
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
  const { on: planar, corners } = usePlane(photoId);
  useStepPlane(photoId, step);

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
  const covers = ({ x, y }: XY, cover: CoverOf | null) => {
    const context = cover?.canvas.getContext('2d');
    if (!cover || !context) return false;
    const { canvas, box } = cover;
    const at = [
      Math.floor(((x / frame.width - box.x) / box.width) * canvas.width),
      Math.floor(((y / frame.height - box.y) / box.height) * canvas.height),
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
  const taking = (cover: CoverOf): Hand => {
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
          look: { kind: 'copy', plane: planeNow(photoId) },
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
  const round = (first: Over, how: typeof op): Hand =>
    goingRound(first, {
      frame,
      draw,
      done: (points) => goRound(photoId, points, how, latest.current.on),
    });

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
      {planar ? (
        <PlaneCorners
          photoId={photoId}
          corners={corners}
          frame={frame}
          still={!!moving}
          onPut={(to) => {
            putPlane(photoId, to);
            if (step) setPatchPlane(photo, step, edgesOf(to));
          }}
        />
      ) : null}
      <RoundLine frame={frame} line={line} />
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
