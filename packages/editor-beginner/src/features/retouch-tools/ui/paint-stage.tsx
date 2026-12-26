'use client';

import { markedLayers } from '@photo/doc';
import {
  overStroke,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
} from '@photo/editor';
import type { Size, Stroke, StrokeOnScreen } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import type { XY } from '../../../shared/lib/drag-on-stage';
import { useFrame } from '../../../shared/lib/use-frame';
import { pxBrush } from '../../../shared/model/px-brush';
import { paintLive } from '../../../shared/model/strokes';
import { followStroke } from '../lib/follow-stroke';
import { useBrushKeys, useMarkKeys } from '../lib/keys';
import { type Dot, dotsOf, fromOf, nearest } from '../lib/marks';
import { say } from '../lib/say';
import { strokeOf } from '../lib/stroke';
import { atNow, lookUnder, useRetouchOn } from '../model/aim';
import { hearMarks } from '../model/mark-keys';
import { pickStroke, usePickedStroke } from '../model/marks';
import { dragSource, useMovingSource } from '../model/move-source';
import { canPaint, paintStroke, watchSelection } from '../model/paint';
import {
  CLONE,
  DODGE,
  HEAL,
  type PaintTool,
  takesBack,
  toneNow,
  useRetouch,
} from '../model/settings';
import {
  asksSource,
  beganAt,
  copiedFrom,
  putSource,
  sourceNow,
  useAsksSource,
  useSource,
} from '../model/source';
import { NO_SOURCE } from '../model/words';
import { BrushRing, type RingHandle } from './brush-ring';
import { type Over, overOf, PhotoSurface } from './photo-surface';
import { StrokeMarks } from './stroke-marks';

/** A mark is pressed within so many CSS px of it, by a finger farther. */
const REACH = { mouse: 9, finger: 22 } as const;

const inShares = ({ x, y }: XY, { width, height }: Size) => ({
  x: x / width,
  y: y / height,
});

/** The photo under a tool that heals, copies or dodges. */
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
  const asks = useAsksSource(photoId, tool);
  const { dots: marks, turned, aligned, peeks } = useRetouch();
  const back = useRetouch((s) => takesBack(tool, s));
  /** Whether the mouse is over the photo and the hand paints nothing. */
  const [near, setNear] = useState(true);
  const [paints, setPaints] = useState(false);
  const ring = useRef<RingHandle>(null);
  const over = useRef<Over | null>(null);

  const layers = tool === DODGE ? null : markedLayers(photo, tool, on);
  const dots = marks && layers ? dotsOf(layers, frame) : [];
  const mark = tool === picked?.kind && tool !== DODGE ? picked : null;
  const shown = mark && {
    ...mark.on,
    stroke: moving
      ? { ...mark.stroke, from: { x: moving.x, y: moving.y } }
      : mark.stroke,
  };

  useBrushKeys(tool, short);
  useMarkKeys(true, (event) => hearMarks(photoId, event));
  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  // What is selected is drawn before the first stroke.
  const { area } = photo;
  useEffect(() => watchSelection(photoId, area ?? null), [photoId, area]);

  /** Where a stroke that begins there copies from; null when it finds that itself, or has none. */
  const from = (at: XY): XY | null => {
    const put = tool === DODGE ? null : sourceNow(photoId, tool);
    return put && copiedFrom(put, inShares(at, frame), aligned);
  };
  const sets = tool !== DODGE && !back && (turned || asks);

  /** What a press would copy, in the brush. */
  const peek = (at: XY | null) => {
    const copies = at && peeks && !back && !sets && from(at);
    if (!at || !copies) return paintLive(photoId, null);
    const { brushes } = useRetouch.getState();
    const stroke = strokeOf(
      { points: [at], pressed: null },
      pxBrush(tool, short),
      frame,
      { ...brushes[tool], cover: 100, flow: 100 },
    );
    const shown = { ...stroke, from: copies };
    paintLive(photoId, {
      stroke: shown,
      look: { kind: 'copy' },
      under: overStroke(photo, tool, shown, atNow(photoId)),
      quiet: true,
    });
  };
  const hover = (now: Over | null) => {
    over.current = now;
    setNear(!!now);
    ring.current?.put(now?.at ?? null, {
      cross: now && !back && !sets ? from(now.at) : null,
    });
    peek(now?.at ?? null);
  };
  // Another brush, source or key: the same place shows another thing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as any of them changes
  useLayoutEffect(() => {
    if (!paints) hover(over.current);
  }, [sets, back, source, aligned, peeks, tool, paints]);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);

  /** Pressed on `dot`, the mark of a stroke: a drag paints all the same, a press alone picks it. */
  const paint = (
    event: ReactPointerEvent<HTMLElement>,
    first: Over,
    dot: Dot | null,
  ) => {
    const px = pxBrush(tool, short);
    const { brushes, pen, tone, range } = useRetouch.getState();
    const toned = { tone: toneNow(tone, first.alt), range };
    let copies: XY | null = null;
    let made: Stroke | null = null;
    /** What is laid over it: not covered by it on the way either. */
    let under: StrokeOnScreen['under'];
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: first.px,
      marked: !!dot,
      go: (way, at) => {
        const start = inShares(way.points[0], frame);
        if (!made) {
          copies = back ? null : from(way.points[0]);
          if (copies) beganAt(photoId, tool, start, copies);
          setPaints(true);
        }
        made = {
          ...strokeOf(way, px, frame, brushes[tool], pen),
          ...(copies ? { from: copies } : {}),
          ...(tool === DODGE && !back ? toned : {}),
        };
        under ??= back ? [] : overStroke(photo, tool, made, atNow(photoId));
        paintLive(photoId, {
          stroke: made,
          under,
          look:
            back || (tool !== DODGE && !copies)
              ? { kind: 'tint' }
              : tool === DODGE
                ? { kind: 'tone', ...toned }
                : { kind: 'copy' },
        });
        const now = inShares(at, frame);
        ring.current?.put(at, {
          cross: copies && {
            x: copies.x + now.x - start.x,
            y: copies.y + now.y - start.y,
          },
        });
      },
      end: (done) => {
        paintLive(photoId, null);
        setPaints(false);
        if (first.finger) ring.current?.put(null, { cross: null });
        if (!done) return;
        if (made) paintStroke(photoId, tool, made, back);
        else if (dot) {
          pickStroke(photoId, { stepId: dot.stepId, index: dot.index });
        }
      },
    });
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const now = overOf(event.currentTarget, frame, event);
    const reach = (now.finger ? REACH.finger : REACH.mouse) * now.px;
    if (tool !== DODGE && !back && (now.alt || asksSource(photoId, tool))) {
      putSource(photoId, tool, inShares(now.at, frame));
      return;
    }
    const at = mark && fromOf(mark.stroke, frame);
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
    >
      <StrokeMarks
        frame={frame}
        dots={dots}
        picked={shown}
        away={paints ? !moving : !near}
      />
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
export const DodgeStage = ({ photoId }: ToolStageProps) => (
  <PaintStage photoId={photoId} tool={DODGE} />
);
