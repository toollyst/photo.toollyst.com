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
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { strokeOf } from '../../../shared/lib/stage/hand-stroke';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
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
import { useBrushKeys } from '../lib/keys';
import { eraseStroke, erasing, holdRest, rest } from '../model/erase';
import { ERASE, takesBack, useRetouch } from '../model/settings';
import { HolesOver } from './holes-over';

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
      joins: ERASE,
      go: (way, at) => {
        const pen = usePen.getState();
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
