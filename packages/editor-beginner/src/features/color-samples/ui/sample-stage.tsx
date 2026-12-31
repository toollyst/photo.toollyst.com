'use client';

import {
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  pictureUnder,
  pixelAt,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { dropSample, pinAt, putSample, sampleNear } from '../model/samples';

/** How near a sample (CSS px) a press takes it: by a mouse, by a finger. */
const REACH = { fine: 9, coarse: 22 };

/** Samples pinned one press at a time; one is dragged, and with ⌥ taken away. */
export function SampleStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const [near, setNear] = useState(false);
  const [away, setAway] = useState(false);
  if (!photo) return null;
  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const at = pixelAt(box, frame, { x: event.clientX, y: event.clientY });
    const reach = event.pointerType === 'touch' ? REACH.coarse : REACH.fine;
    const id = sampleNear(photo, at, (reach * frame.width) / box.width);
    if (id && event.altKey) {
      dropSample(photoId, id);
      return;
    }
    let to = at;
    dragOnStage(event, {
      photoId,
      frame,
      slop: 3,
      move: (now) => {
        to = now.at;
        if (id && now.dragged) putSample(photoId, id, to);
      },
      end: (done) => {
        const { width, height } = frame;
        const on = to.x >= 0 && to.y >= 0 && to.x <= width && to.y <= height;
        if (done && !id && on) pinAt(photoId, to);
      },
    });
  };
  const onHover = (over: Over | null) => {
    setNear(!!over && !!sampleNear(photo, over.at, REACH.fine * over.px));
    setAway(!!over?.alt);
  };
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={near && !away ? 'move' : crossCursor('')}
      onPress={onPress}
      onHover={onHover}
      onEnter={(at) => pinAt(photoId, at)}
      tellsKeys
      words={{
        label: t('Color samples on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter again pins a sample there.',
        ),
      }}
    />
  );
}
