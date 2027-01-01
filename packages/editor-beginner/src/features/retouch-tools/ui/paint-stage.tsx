'use client';

import { markedLayers } from '@photo/doc';
import {
  overStroke,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useShownPicture,
  useStageView,
} from '@photo/editor';
import {
  copiesFrom,
  type Size,
  type Stroke,
  type StrokeOnScreen,
} from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import {
  type Pen,
  strokeOf,
  type Way,
} from '../../../shared/lib/stage/hand-stroke';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  atNow,
  canPaint,
  lookUnder,
  useRetouchOn,
} from '../../../shared/model/stage/aim';
import { watchSelection } from '../../../shared/model/tools/inside';
import { usePen } from '../../../shared/model/tools/pen';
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
import { useBrushKeys, useMarkKeys } from '../lib/keys';
import { type Dot, dotsOf, fromOf, nearest } from '../lib/marks';
import { hearMarks } from '../model/mark-keys';
import { pickStroke, useChangedStroke, usePickedStroke } from '../model/marks';
import { dragSource, useMovingSource } from '../model/move-source';
import { type CopyingOf, lookOf, paintStroke } from '../model/paint';
import { planeNow, putPlane, usePlane } from '../model/plane';
import {
  CLONE,
  DODGE,
  HEAL,
  isCopyTool,
  type PaintTool,
  RUB,
  rubNow,
  takesBack,
  toneNow,
  useRetouch,
} from '../model/settings';
import {
  asksSource,
  beganAt,
  type Copied,
  copiedFrom,
  putSource,
  sourceNow,
  useAsksSource,
  useSource,
} from '../model/source';
import { NO_SOURCE } from '../model/words';
import { PlaneCorners } from './plane-corners';
import { StrokeMarks } from './stroke-marks';

/** A mark is pressed within so many CSS px of it, by a finger farther. */
const REACH = { mouse: 9, finger: 22 } as const;

/** A stroke of a tool along `way`, as it is set to paint; `back`: it takes back, `alt`: ⌥ is held. */
function strokeBy(
  tool: PaintTool,
  way: Way,
  px: number,
  frame: Size,
  { pen, back, alt }: { pen?: Pen; back: boolean; alt: boolean },
): Stroke {
  const now = useRetouch.getState();
  const brushing = now.brushes[tool];
  if (tool === RUB) {
    const full = { ...brushing, cover: 100, flow: 100 };
    return {
      ...strokeOf(way, px, frame, full, pen),
      ...(back ? {} : { strength: brushing.cover, ...rubNow(now, alt) }),
    };
  }
  return {
    ...strokeOf(way, px, frame, brushing, pen),
    ...(tool === DODGE && !back
      ? { tone: toneNow(now.tone, alt), range: now.range }
      : {}),
  };
}

const inShares = ({ x, y }: XY, { width, height }: Size) => ({
  x: x / width,
  y: y / height,
});

/** The photo under a tool that heals, copies, dodges or rubs. */
export function PaintStage({
  photoId,
  tool,
}: Pick<ToolStageProps, 'photoId'> & { tool: PaintTool }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Painting photo={photo} tool={tool} /> : null;
}

function Painting({ photo, tool }: { photo: Photo; tool: PaintTool }) {
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const on = useRetouchOn(photo);
  const picked = usePickedStroke(photo);
  const moving = useMovingSource((s) => s[photoId]);
  const source = useSource(photoId, tool);
  const { on: planar, corners } = usePlane(photoId);
  // On another photo, whose pixels are read for as long as they are copied.
  const of = source && source.photoId !== photoId ? source.photoId : null;
  const there = useShownPicture(of ?? photoId, !!of);
  const otherFrame = useFrame(of ?? photoId);
  const copying: CopyingOf = of
    ? {
        photoId: of,
        ...(there ? { other: { picture: there, size: otherFrame } } : {}),
      }
    : isCopyTool(tool)
      ? { plane: planeNow(photoId) }
      : {};
  const asks = useAsksSource(photoId, tool);
  const { dots: marks, turned, aligned, peeks } = useRetouch();
  const back = useRetouch((s) => takesBack(tool, s));
  /** Whether the mouse is over the photo and the hand paints nothing. */
  const [near, setNear] = useState(true);
  const [paints, setPaints] = useState(false);
  const ring = useRef<RingHandle>(null);
  const over = useRef<Over | null>(null);

  const layers = isCopyTool(tool) ? markedLayers(photo, tool, on) : null;
  const dots = marks && layers ? dotsOf(layers, frame) : [];
  const mark = tool === picked?.kind && isCopyTool(tool) ? picked : null;
  const changed = useChangedStroke(photo, tool);
  const marked = mark ?? changed;
  const shown = marked && {
    ...marked,
    ...marked.on,
    stroke: moving
      ? { ...marked.stroke, from: { x: moving.x, y: moving.y } }
      : marked.stroke,
  };

  useBrushKeys(tool, short);
  useMarkKeys(true, (event) => hearMarks(photoId, event));
  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  // What is selected is drawn before the first stroke.
  const { area } = photo;
  useEffect(() => watchSelection(photoId, area ?? null), [photoId, area]);

  /** What a stroke that begins there copies; null when it finds that itself, or has none. */
  const from = (at: XY): Copied | null => {
    const put = isCopyTool(tool) ? sourceNow(photoId, tool) : null;
    const { plane } = copying;
    return put && copiedFrom(put, photoId, at, { aligned, plane });
  };
  /** Where a stroke that copies has got to where it copies from, 0–1; null on another photo. */
  const crossAt = (stroke: Stroke | null, at: XY): XY | null => {
    if (!stroke || of) return null;
    const back = copiesFrom(stroke, frame, { plane: copying.plane });
    const now = back?.([at.x, at.y]);
    return now ? inShares({ x: now[0], y: now[1] }, frame) : null;
  };
  /** The picture isn't there yet to show what is copied. */
  const blind = !!of && !there;
  const sets = isCopyTool(tool) && !back && (turned || asks);

  const looking = { other: copying.other, plane: copying.plane };
  /** What a press would copy, in the brush. */
  const peek = (at: XY | null) => {
    const copies = at && peeks && !back && !sets && !blind && from(at);
    if (!at || !copies) return paintLive(photoId, null);
    const { brushes } = useRetouch.getState();
    const stroke = strokeOf(
      { points: [at], pressed: null },
      pxBrush(tool, short),
      frame,
      { ...brushes[tool], cover: 100, flow: 100 },
    );
    const shown = { ...stroke, ...copies };
    paintLive(photoId, {
      stroke: shown,
      look: { kind: 'copy', ...looking },
      under: overStroke(photo, tool, shown, atNow(photoId), copying),
      quiet: true,
    });
  };
  const hover = (now: Over | null) => {
    over.current = now;
    setNear(!!now);
    ring.current?.put(now?.at ?? null, {
      cross: now && !of && !back && !sets ? (from(now.at)?.from ?? null) : null,
    });
    peek(now?.at ?? null);
  };
  // Another brush, source or key: the same place shows another thing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as any of them changes
  useLayoutEffect(() => {
    if (!paints) hover(over.current);
  }, [
    sets,
    back,
    source,
    aligned,
    peeks,
    tool,
    paints,
    there,
    planar,
    corners,
  ]);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);

  /** What a stroke is put on the photo with: one that finds its place itself is of this one. */
  const copied = ({ from }: Stroke): CopyingOf =>
    from ? copying : { plane: copying.plane };

  /** Pressed on `dot`, the mark of a stroke: a drag paints all the same, a press alone picks it. */
  const paint = (
    event: ReactPointerEvent<HTMLElement>,
    first: Over,
    dot: Dot | null,
  ) => {
    const px = pxBrush(tool, short);
    const how = { pen: usePen.getState(), back, alt: first.alt };
    let copies: Copied | null = null;
    let made: Stroke | null = null;
    /** What is laid over it: not covered by it on the way either. */
    let under: StrokeOnScreen['under'];
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: first.px,
      marked: !!dot,
      joins: tool,
      go: (way, at) => {
        if (!made) {
          const [start] = way.points;
          copies = back ? null : from(start);
          if (copies && source) beganAt(photoId, source, start, copies);
          setPaints(true);
        }
        made = {
          ...strokeBy(tool, way, px, frame, how),
          ...copies,
        };
        under ??= back
          ? []
          : overStroke(photo, tool, made, atNow(photoId), copying);
        paintLive(photoId, {
          stroke: made,
          under,
          look:
            back || (isCopyTool(tool) && (!copies || blind))
              ? { kind: 'tint' }
              : isCopyTool(tool)
                ? { kind: 'copy', ...looking }
                : lookOf(tool, made, {}),
        });
        ring.current?.put(at, { cross: copies && crossAt(made, at) });
      },
      end: (done) => {
        paintLive(photoId, null);
        setPaints(false);
        if (first.finger) ring.current?.put(null, { cross: null });
        if (!done) return;
        if (made) paintStroke(photoId, tool, made, back, copied(made));
        else if (dot) {
          pickStroke(photoId, { stepId: dot.stepId, index: dot.index });
        }
      },
    });
  };

  /** Enter, at the keyboard's cross: says where to copy from, or paints a dab. */
  const onEnter = (at: XY) => {
    if (sets) {
      putSource(photoId, tool, inShares(at, frame));
      return;
    }
    if (!canPaint(photoId)) return;
    const copies = back ? null : from(at);
    if (tool === CLONE && !back && !copies) {
      say(...NO_SOURCE);
      return;
    }
    if (copies && source) beganAt(photoId, source, at, copies);
    const dab = { points: [at], pressed: null };
    const made: Stroke = {
      ...strokeBy(tool, dab, pxBrush(tool, short), frame, {
        back,
        alt: false,
      }),
      ...copies,
    };
    paintStroke(photoId, tool, made, back, copied(made));
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const now = overOf(event.currentTarget, frame, event);
    const reach = (now.finger ? REACH.finger : REACH.mouse) * now.px;
    if (isCopyTool(tool) && !back && (now.alt || asksSource(photoId, tool))) {
      putSource(photoId, tool, inShares(now.at, frame));
      return;
    }
    const at = mark && !mark.elsewhere && fromOf(mark.stroke, frame);
    // What is taken back is what is under the brush, marks and all.
    if (!back && at && nearest([{ at }], now.at, reach)) {
      paintLive(photoId, null);
      if (dragSource(event, photoId, frame)) return;
    }
    if (!canPaint(photoId)) return;
    if (tool === CLONE && !back && !from(now.at)) {
      say(...NO_SOURCE);
      return;
    }
    paint(event, now, back ? null : nearest(dots, now.at, reach));
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={sets ? 'crosshair' : 'none'}
      onPress={onPress}
      onHover={hover}
      onEnter={onEnter}
    >
      <StrokeMarks
        frame={frame}
        dots={dots}
        picked={shown}
        away={paints ? !moving : !near && !changed}
      />
      {planar && !of && isCopyTool(tool) ? (
        <PlaneCorners
          photoId={photoId}
          corners={corners}
          frame={frame}
          still={paints}
          onPut={(to) => putPlane(photoId, to)}
        />
      ) : null}
      <BrushRing
        ref={ring}
        tool={tool}
        frame={frame}
        hidden={sets}
        back={back}
      />
    </PhotoSurface>
  );
}

export const HealStage = ({ photoId }: ToolStageProps) => (
  <PaintStage photoId={photoId} tool={HEAL} />
);
export const CloneStage = ({ photoId }: ToolStageProps) => (
  <PaintStage photoId={photoId} tool={CLONE} />
);
export const RubStage = ({ photoId }: ToolStageProps) => (
  <PaintStage photoId={photoId} tool={RUB} />
);
export const DodgeStage = ({ photoId }: ToolStageProps) => (
  <PaintStage photoId={photoId} tool={DODGE} />
);
