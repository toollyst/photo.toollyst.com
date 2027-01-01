'use client';

import { drawLines, linesPath } from '@photo/doc';
import {
  boxOn,
  flatAt,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  pictureUnder,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { type Ink, leaveInk } from '../../../shared/model/tools/ink';
import { usePaint } from '../../../shared/model/tools/paint';
import { inked, usePathLook } from '../../../shared/model/tools/path-look';
import { InkOver } from '../../../shared/ui/ink';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { endsOf, shapeOf } from '../model/ways';

/** Shorter than this on the screen, a drag drew nothing. */
const LEAST = 3;

/** Arcs, spirals and grids drawn by a drag, seen as they will be. */
export function LineStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const [live, setLive] = useState<Ink | null>(null);
  /** Where the keyboard began one. */
  const [from, setFrom] = useState<XY | null>(null);

  const inputOf = ([a, b]: [XY, XY]) => {
    const share = ({ x, y }: XY) => ({
      x: x / frame.width,
      y: y / frame.height,
    });
    const { look, width } = usePathLook.getState();
    const { color } = usePaint.getState();
    return {
      ...shapeOf(share(a), share(b)),
      color,
      width,
      ...(look === 'fill' ? { fill: color } : {}),
    };
  };
  const inkOf = (ends: [XY, XY]): Ink | null => {
    const path = linesPath(inputOf(ends), frame);
    if (!path) return null;
    const line = inked(
      { d: pathD(path), closed: false, frame },
      { ...usePathLook.getState() },
    );
    const { look } = usePathLook.getState();
    return look === 'fill'
      ? { ...line, fill: usePaint.getState().color }
      : line;
  };
  const draw = (ends: [XY, XY]) => {
    const ink = inkOf(ends);
    if (!ink) return;
    const left = leaveInk(photoId, ink);
    const made = usePhotoStore.getState().edit(photoId, (now, others) => {
      const edit = drawLines(now, inputOf(ends), frame, others);
      return edit && { ...edit, live: true };
    });
    if (made) left.made();
    else left.gone();
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = boxOn(pictureUnder(event.currentTarget));
    const scale = frame.width / box.width;
    const start = {
      x: (flatAt(event).x - box.left) * scale,
      y: (flatAt(event).y - box.top) * scale,
    };
    let ends: [XY, XY] | null = null;
    setFrom(null);
    dragOnStage(event, {
      photoId,
      frame,
      slop: LEAST,
      move: ({ at, keys, dragged }) => {
        if (!dragged) return;
        ends = endsOf(start, at, keys);
        setLive(inkOf(ends));
      },
      end: (done) => {
        setLive(null);
        if (done && ends) draw(ends);
      },
    });
  };
  const none = { shift: false, alt: false };
  const onEnter = (at: XY) => {
    if (!from) return setFrom(at);
    setFrom(null);
    setLive(null);
    draw(endsOf(from, at, none));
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
        label: t('Draw lines on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another is a drag between them.',
        ),
      }}
    >
      <InkOver photoId={photoId} frame={frame} live={live} />
    </PhotoSurface>
  );
}
