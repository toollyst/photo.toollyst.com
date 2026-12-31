'use client';

import { usePhotoStore, useStageView, useT } from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import {
  keysOf,
  pictureUnder,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { followStroke } from '../../../shared/lib/stage/follow-stroke';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { sprayOn, strokeOf } from '../model/run';
import { SPRAYER } from '../model/spray';

/** Copies of the layer selected laid along the hand's way, or those of its set changed under it, as it goes. */
export function SprayStage({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const ring = useRef<RingHandle>(null);
  const can = usePhotoStore((s) => !!sprayOn(s.photos[photoId]));
  const short = Math.min(frame.width, frame.height);
  useBrushKeys(SPRAYER, short, { turn: () => {}, swap: () => {} });

  const sizeOf = () => (100 * pxBrush(SPRAYER, short)) / short;
  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const stroke = strokeOf(photoId, frame, sizeOf());
    if (!stroke) return;
    const { alt } = keysOf(event);
    followStroke(event, {
      photoId,
      frame,
      px: pxBrush(SPRAYER, short),
      scale: frame.width / box.width,
      go: ({ points }, hand) => {
        ring.current?.put(hand, { cross: null });
        // Not in the press itself, whose edits are its own: the whole stroke is one.
        const way = [...points];
        queueMicrotask(() => stroke.go(way, alt));
      },
      end: (done) => {
        if (!done) stroke.off();
      },
    });
  };
  const onEnter = (at: XY) =>
    strokeOf(photoId, frame, sizeOf())?.go([at], false);
  const onHover = (over: Over | null) =>
    ring.current?.put(over ? over.at : null, { cross: null });

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={can ? 'none' : 'not-allowed'}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
      words={{
        label: t('Spray copies on the photo'),
        about: t(
          'Enter puts a cross on the photo and sprays there. The arrow keys move it.',
        ),
      }}
    >
      <BrushRing ref={ring} tool={SPRAYER} frame={frame} hidden={!can} />
    </PhotoSurface>
  );
}
