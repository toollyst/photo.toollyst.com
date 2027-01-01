'use client';

import {
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
} from '@photo/editor';
import type { StrokeLook, StrokeOnScreen } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { strokeOf, type Way } from '../../../shared/lib/stage/hand-stroke';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  insideFor,
  insideNow,
  watchSelection,
} from '../../../shared/model/tools/inside';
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
import {
  originAt,
  pictureFrom,
  usePatternPicture,
} from '../lib/use-pattern-picture';
import { canTakeBack, paintWith } from '../model/paint';
import {
  PATTERN_BRUSH,
  takesBack,
  usePattern,
  usePatternBrush,
} from '../model/settings';

/** A pattern painted on the photo, seen as it is under the hand. */
export function PatternBrushStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Painting photo={photo} /> : null;
}

const shares = (of: 'soft' | 'cover') => ({
  get: () => usePatternBrush.getState()[of],
  set: (value: number) => usePatternBrush.setState({ [of]: value }),
});

function Painting({ photo }: { photo: Photo }) {
  const { id: photoId, area } = photo;
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const back = usePatternBrush(takesBack);
  const pattern = usePattern(photo);
  const picture = usePatternPicture(photo, pattern);
  const ring = useRef<RingHandle>(null);

  useBrushKeys(PATTERN_BRUSH, short, {
    turn: (turned) => usePatternBrush.setState({ turned }),
    swap: () => usePatternBrush.setState(({ back }) => ({ back: !back })),
    soft: shares('soft'),
    strength: shares('cover'),
  });
  // What is selected is drawn before the first stroke.
  useEffect(() => watchSelection(photoId, area ?? null), [photoId, area]);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);

  const painter = (from: XY) => {
    const { aligned, ...brushing } = usePatternBrush.getState();
    const px = pxBrush(PATTERN_BRUSH, short);
    const start = { x: from.x / frame.width, y: from.y / frame.height };
    const origin =
      picture && !aligned && !back ? originAt(start, picture.tile) : null;
    const look: StrokeLook =
      back || !picture
        ? { kind: 'tint' }
        : {
            kind: 'picture',
            picture: origin ? pictureFrom(picture, origin) : picture.canvas,
          };
    const selected = back ? null : insideNow(area);
    const inside = selected && insideFor(photoId, selected);
    const within =
      inside && 'inside' in inside ? inside.inside?.cover : undefined;
    const seen = (way: Way, pen?: { size: boolean; cover: boolean }) => {
      const stroke = {
        ...strokeOf(way, px, frame, brushing, pen),
        erase: back,
      };
      const shown: StrokeOnScreen = { stroke, look, within };
      return shown;
    };
    const done = (shown: StrokeOnScreen) =>
      paintWith(photoId, {
        stroke: shown.stroke,
        shown,
        pattern,
        origin,
        selected,
      });
    return { px, seen, done };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const now: Over = overOf(event.currentTarget, frame, event);
    if (back && !canTakeBack(photoId)) return;
    const { px, seen, done } = painter(now.at);
    const pen = usePen.getState();
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: now.px,
      joins: PATTERN_BRUSH,
      go: (way, at) => {
        paintLive(photoId, seen(way, pen));
        ring.current?.put(at, { cross: null });
      },
      end: (kept, way) => {
        paintLive(photoId, null);
        if (now.finger) ring.current?.put(null, { cross: null });
        if (kept && way) done(seen(way, pen));
      },
    });
  };

  /** Enter, at the keyboard's cross: a dab. */
  const onEnter = (at: XY) => {
    if (back && !canTakeBack(photoId)) return;
    const { seen, done } = painter(at);
    done(seen({ points: [at], pressed: null }));
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      onPress={onPress}
      onHover={(over) => ring.current?.put(over?.at ?? null, { cross: null })}
      onEnter={onEnter}
    >
      <BrushRing ref={ring} tool={PATTERN_BRUSH} frame={frame} back={back} />
    </PhotoSurface>
  );
}
