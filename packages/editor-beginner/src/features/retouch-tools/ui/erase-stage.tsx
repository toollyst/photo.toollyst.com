'use client';

import {
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

import { useFrame } from '../../../shared/lib/use-frame';
import { pxBrush } from '../../../shared/model/px-brush';
import { paintLive } from '../../../shared/model/strokes';
import { followStroke } from '../lib/follow-stroke';
import { useBrushKeys } from '../lib/keys';
import { strokeOf } from '../lib/stroke';
import { lookUnder, useRetouchOn } from '../model/aim';
import { eraseStroke, erasing, holdRest, rest } from '../model/erase';
import { canPaint, watchSelection } from '../model/paint';
import { ERASE, takesBack, useRetouch } from '../model/settings';
import { BrushRing, type RingHandle } from './brush-ring';
import { HolesOver } from './holes-over';
import { type Over, overOf, PhotoSurface } from './photo-surface';

/** An eraser's edge is what it is: a model fills all it was on, and a margin past it. */
const WHOLE = { soft: 0, cover: 100, flow: 100 };

/** The photo under the eraser. */
export function EraseStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Erasing photo={photo} /> : null;
}

function Erasing({ photo }: { photo: Photo }) {
  const { id: photoId, area = null } = photo;
  const on = useRetouchOn(photo);
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const view = useStageView((s) => s.views[photoId]);
  const back = useRetouch((s) => takesBack(ERASE, s));
  const holes = useRetouch((s) => s.holes);
  const ring = useRef<RingHandle>(null);
  useBrushKeys(ERASE, short);
  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  useEffect(() => watchSelection(photoId, area), [photoId, area]);
  useLayoutEffect(() => () => paintLive(photoId, null), [photoId]);

  const put = (over: Over | null) =>
    ring.current?.put(over?.at ?? null, { cross: null });

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const first = overOf(event.currentTarget, frame, event);
    if (!canPaint(photoId)) return;
    holdRest(photoId);
    const px = pxBrush(ERASE, short);
    const takes = takesBack(ERASE, {
      ...useRetouch.getState(),
      turned: first.alt,
    });
    let made: Stroke | null = null;
    followStroke(event, {
      photoId,
      frame,
      px,
      scale: first.px,
      go: (way, at) => {
        const { pen } = useRetouch.getState();
        made = strokeOf(way, px, frame, WHOLE, {
          size: pen.size,
          cover: false,
        });
        paintLive(photoId, erasing(made, takes));
        ring.current?.put(at, { cross: null });
      },
      end: (done) => {
        paintLive(photoId, null);
        if (first.finger) put(null);
        if (done && made) eraseStroke(photoId, made, takes);
        else rest(photoId);
      },
    });
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      onPress={onPress}
      onHover={put}
    >
      {holes || back ? <HolesOver photo={photo} on={on} /> : null}
      <BrushRing ref={ring} tool={ERASE} frame={frame} back={back} />
    </PhotoSurface>
  );
}
