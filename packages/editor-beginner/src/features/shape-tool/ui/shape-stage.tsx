'use client';

import { drawShape, shapeLines, snapSceneOf } from '@photo/doc';
import {
  boxOn,
  flatAt,
  SnapMarks,
  type SnapMarksState,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { snapPoint, type Touch, touchNear } from '@photo/engine';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';

import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  type Held,
  pictureUnder,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { touchablesOf } from '../../../shared/lib/stage/touching';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { type Ink, leaveInk } from '../../../shared/model/tools/ink';
import { InkOver } from '../../../shared/ui/ink';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { TouchMark } from '../../../shared/ui/stage/touch-mark';
import { endsAt, endsOf, inputOf, useShapes } from '../model/shape';

/** Shorter than this on the screen, it was a press. */
const LEAST = 3;
/** Screen px a place lands from. */
const SNAP = 6;

type Ends = readonly [XY, XY];

/** A shape drawn by a drag, seen as it will be; it lands on guides, the grid and what is there. */
export function ShapeStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const [live, setLive] = useState<Ink | null>(null);
  const [marks, setMarks] = useState<SnapMarksState | null>(null);
  /** What the line's end landed on. */
  const [touch, setTouch] = useState<Touch | null>(null);
  /** Where the keyboard began one. */
  const [from, setFrom] = useState<XY | null>(null);

  const inkOf = (ends: Ends): Ink | null => {
    const input = inputOf(ends, frame);
    const path = shapeLines(input, frame);
    if (!path) return null;
    const d = pathD(path);
    const { shape, filled, color, width } = input;
    return filled && shape !== 'line'
      ? { d, fill: color }
      : {
          d,
          stroke: color,
          width: (width / 100) * Math.min(frame.width, frame.height),
        };
  };
  const draw = (ends: Ends) => {
    const ink = inkOf(ends);
    if (!ink) return;
    const [a, b] = ends;
    const size = {
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    };
    useShapes.setState({ size });
    const left = leaveInk(photoId, ink);
    const made = usePhotoStore
      .getState()
      .edit(photoId, (now, others) =>
        drawShape(now, inputOf(ends, frame), frame, others),
      );
    if (made) left.made();
    else left.gone();
  };

  /** Where a place lands, unless ⌘ is held. */
  const landing = (scale: number) => {
    const photo = usePhotoStore.getState().photos[photoId];
    const scene = photo ? snapSceneOf(photo, frame) : null;
    const outlines =
      useShapes.getState().shape === 'line' ? touchablesOf(photo, frame) : [];
    return (at: XY, { free, shift }: Held, from?: XY | null): XY => {
      setTouch(null);
      if (!scene || free || shift) {
        setMarks(null);
        return at;
      }
      const met = from && touchNear(from, at, outlines, SNAP * scale);
      if (met) {
        setMarks(null);
        setTouch(met);
        return { x: met.x, y: met.y };
      }
      const { dx, dy, lines, gaps, slants } = snapPoint(
        at,
        scene,
        SNAP * scale,
      );
      setMarks({ lines, gaps, slants, frame });
      return { x: at.x + dx, y: at.y + dy };
    };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = boxOn(pictureUnder(event.currentTarget));
    const scale = frame.width / box.width;
    const land = landing(scale);
    const pressed = {
      x: (flatAt(event).x - box.left) * scale,
      y: (flatAt(event).y - box.top) * scale,
    };
    let start: XY | null = null;
    let hand: XY | null = null;
    let last = pressed;
    let ends: Ends | null = null;
    setFrom(null);
    dragOnStage(event, {
      photoId,
      frame,
      slop: LEAST,
      move: ({ at, keys, dragged, space }) => {
        if (!dragged) return;
        start ??= land(pressed, keys);
        if (space && hand) {
          // Held, what is drawn goes with the hand.
          const by = { x: at.x - last.x, y: at.y - last.y };
          start = { x: start.x + by.x, y: start.y + by.y };
          hand = { x: hand.x + by.x, y: hand.y + by.y };
        } else hand = land(at, keys, start);
        last = at;
        ends = endsOf(start, hand, keys);
        setLive(inkOf(ends));
      },
      end: (done) => {
        setLive(null);
        setMarks(null);
        setTouch(null);
        if (done) draw(ends ?? endsAt(pressed, frame));
      },
    });
  };
  const none = { shift: false, alt: false };
  const onEnter = (at: XY) => {
    if (!from) return setFrom(at);
    setFrom(null);
    setLive(null);
    const still = Math.hypot(at.x - from.x, at.y - from.y) < 1;
    draw(still ? endsAt(at, frame) : endsOf(from, at, none));
  };
  // What the cross would draw, as it goes.
  const onHover = (over: Over | null) => {
    if (from) setLive(over ? inkOf(endsOf(from, over.at, none)) : null);
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={crossCursor()}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
      words={{
        label: t('Draw shapes on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another is a drag between them.',
        ),
      }}
    >
      <InkOver photoId={photoId} frame={frame} live={live} />
      <SnapMarks marks={marks} />
      <TouchMark touch={touch} frame={frame} />
    </PhotoSurface>
  );
}
