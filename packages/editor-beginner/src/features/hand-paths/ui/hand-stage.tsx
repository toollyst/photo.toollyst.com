'use client';

import { isStepLocked, pathOnPicture, pathStepOf } from '@photo/doc';
import {
  boxOn,
  EdgeFinder,
  flatAt,
  type Photo,
  shapeToolsHere,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { Magnet, openEnds, pressedStroke, type Size } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import { pictureUnder, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import type { Way } from '../../../shared/lib/stage/hand-stroke';
import { seenOf } from '../../../shared/lib/stage/seen-part';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useFrame } from '../../../shared/lib/use/use-frame';
import type { Ink } from '../../../shared/model/tools/ink';
import { usePaint } from '../../../shared/model/tools/paint';
import { inked, usePathLook } from '../../../shared/model/tools/path-look';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import { InkOver } from '../../../shared/ui/ink';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import { DrawnLine, OnPicture } from '../../../shared/ui/stage/drawn-line';
import { Dots } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { eraserOn, perform, type Stroke, shareOf } from '../model/run';
import { PATH_ERASER, PENCIL, useHandPaths } from '../model/ways';

/** An edge this faint, % of the strongest, draws no line. */
const CONTRAST = 10;
/** An open end takes a line begun this near (CSS px): a finger's place is 44 across. */
const NEAR = { mouse: 8, finger: 22 };

const lineD = (points: readonly XY[]) =>
  points.length
    ? `M${points.map(({ x, y }) => `${x} ${y}`).join('L')}${points.length < 2 ? 'h0' : ''}`
    : '';

/** The open ends of the path selected, which a line may go on from. */
function endsOf(photo: Photo | undefined, frame: Size) {
  if (photo?.selection.kind !== 'step') return [];
  const { stepId } = photo.selection;
  const step = photo.steps.find(({ id }) => id === stepId);
  if (!step || isStepLocked(photo, step) || !pathStepOf(photo, stepId)) {
    return [];
  }
  return openEnds(pathOnPicture(photo, stepId, frame) ?? []).map((end) => ({
    ...end,
    stepId,
  }));
}

/** The one of them that a line begins at. */
function endAt(photo: Photo | undefined, frame: Size, at: XY, reach: number) {
  const near = endsOf(photo, frame).find(
    ({ point }) => Math.hypot(point.x - at.x, point.y - at.y) <= reach,
  );
  if (!near) return null;
  const { stepId, subpath, end } = near;
  return { stepId, subpath, end };
}

/**
 * The pencil and the path eraser: what the hand draws shows as what it
 * becomes, and is an edit as it is let go of, one undo a stroke.
 */
export function HandStage({
  photoId,
  tool,
}: Pick<ToolStageProps, 'photoId'> & {
  tool: typeof PENCIL | typeof PATH_ERASER;
}) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const way = useHandPaths((s) => (tool === PENCIL ? s.pencil : s.eraser));
  const look = usePathLook();
  const { color } = usePaint();
  const ring = useRef<RingHandle>(null);
  const [live, setLive] = useState<Ink | null>(null);
  const short = Math.min(frame.width, frame.height);
  /** It has a size of its own: a ring, not a cross. */
  const sized = tool === PATH_ERASER || way === 'blob';

  /** It goes on with the path selected, from its ends. */
  const draws = tool === PENCIL && (way === 'line' || way === 'edge');

  // Brought as the tool is taken: the first stroke doesn't wait for it.
  useEffect(() => void shapeToolsHere(), []);
  useBrushKeys(tool, short, { turn: () => {}, swap: () => {} });

  const inkOf = ({ points, pressed }: Way): Ink => {
    const px = pxBrush(tool, short);
    if (tool === PATH_ERASER)
      return { d: lineD(points), width: px, takes: true };
    if (way !== 'blob') {
      return inked({ d: lineD(points), closed: false, frame }, look, { color });
    }
    if (!pressed) return { d: lineD(points), stroke: color, width: px };
    const line = points.map((point, i) => ({
      ...point,
      r: (px / 2) * pressed[i],
    }));
    return { d: pathD(pressedStroke(line, 0.5)), fill: color };
  };

  const letGo = (stroke: Pick<Stroke, 'from'>, done: Way) => {
    const { points, pressed } = done;
    perform(photoId, {
      tool,
      ...stroke,
      points: points.map(({ x, y }, i) => ({
        x: x / frame.width,
        y: y / frame.height,
        ...(pressed ? { pressure: pressed[i] } : {}),
      })),
      size: shareOf(pxBrush(tool, short), frame),
      ink: inkOf(done),
    });
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const surface = event.currentTarget;
    const box = boxOn(pictureUnder(surface));
    const scale = frame.width / box.width;
    const by = event.pointerType === 'touch' ? 'finger' : 'mouse';
    const at = {
      x: (flatAt(event).x - box.left) * scale,
      y: (flatAt(event).y - box.top) * scale,
    };
    const photo = usePhotoStore.getState().photos[photoId];
    const from = draws ? endAt(photo, frame, at, NEAR[by] * scale) : null;
    const magnet =
      way === 'edge'
        ? alongEdge(photoId, surface, frame, (points) =>
            setLive(inkOf({ points, pressed: null })),
          )
        : null;
    const begun = followStroke(event, {
      photoId,
      frame,
      px: sized ? pxBrush(tool, short) : 12 * scale,
      scale,
      go: (now, hand) => {
        ring.current?.put(hand, { cross: null });
        if (magnet) magnet.go(now.points);
        else setLive(inkOf(now));
      },
      end: (done, now) => {
        setLive(null);
        if (!magnet) {
          if (done && now) letGo({ from }, now);
          return;
        }
        if (!done || !now) return magnet.stop();
        magnet.end((points) => letGo({ from }, { points, pressed: null }));
      },
    });
    if (!begun) magnet?.stop();
  };

  const onHover = (over: Over | null) =>
    ring.current?.put(sized && over ? over.at : null, { cross: null });

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={sized ? 'none' : crossCursor()}
      onPress={onPress}
      onHover={onHover}
      words={{
        label: t('Draw a path on the photo'),
        about: t(
          'This tool is for a hand. The Pen (P) draws with the keyboard too.',
        ),
      }}
    >
      {tool === PATH_ERASER ? (
        <WorksOn photoId={photoId} frame={frame} />
      ) : null}
      {draws && !live ? <Ends photoId={photoId} frame={frame} /> : null}
      <InkOver photoId={photoId} frame={frame} live={live} />
      <BrushRing ref={ring} tool={tool} frame={frame} hidden={!sized} />
    </PhotoSurface>
  );
}

/** Where the path selected can be gone on with. */
function Ends({ photoId, frame }: { photoId: string; frame: Size }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const places = endsOf(photo, frame).map(({ point }) => point);
  return places.length ? (
    <OnPicture frame={frame}>
      <g data-open-ends={places.length}>
        <Dots places={places} shape="round" />
      </g>
    </OnPicture>
  ) : null;
}

/** The outline of the path or shape the eraser is on alone. */
function WorksOn({ photoId, frame }: { photoId: string; frame: Size }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const on = eraserOn(photo);
  const path = photo && on ? pathOnPicture(photo, on, frame) : null;
  if (!path) return null;
  return (
    <OnPicture frame={frame}>
      <g data-eraser-on={on}>
        <DrawnLine d={pathD(path)} />
      </g>
    </OnPicture>
  );
}

/** The hand's way laid on the edges near it, as far as they are found by then (`shown`), and all of it at the end. */
function alongEdge(
  photoId: string,
  surface: Element,
  frame: Size,
  shown: (points: XY[]) => void,
) {
  const points: XY[] = [];
  let ahead: XY[] = [];
  let seen = 0;
  let hand: XY = { x: 0, y: 0 };
  const finder = new EdgeFinder(photoId, () => {
    const part = seenOf(surface, frame);
    const { reach } = useHandPaths.getState();
    return part && { ...part, width: reach, contrast: CONTRAST };
  });
  const magnet = new Magnet(finder.find, {
    shown: (line) => {
      ahead = line ?? [];
      shown([...points, ...ahead]);
    },
    settled: (more) => {
      points.push(...more);
    },
  });
  const stop = () => {
    magnet.rest();
    finder.close();
  };
  return {
    go: (places: readonly XY[]) => {
      const more = places.slice(seen);
      if (!seen && more.length) magnet.put(more[0]);
      magnet.move(more);
      seen = places.length;
      hand = places[seen - 1] ?? hand;
    },
    /** Its end is put on the edge there; then all of it is told. */
    end: (done: (points: XY[]) => void) =>
      magnet.put(hand, {
        put: () => {
          done(points);
          finder.close();
        },
      }),
    stop,
  };
}
