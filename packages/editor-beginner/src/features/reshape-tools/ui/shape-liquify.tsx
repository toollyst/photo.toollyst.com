'use client';

import {
  follow,
  layerFrame,
  type Photo,
  useStageView,
  useT,
} from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useBrushKeys } from '../../../shared/lib/use/use-brush-keys';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import {
  BrushRing,
  type RingHandle,
} from '../../../shared/ui/stage/brush-ring';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import {
  type Over,
  overOf,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { LIQUIFY } from '../model/settings';
import { shapeStroke } from '../model/shape-liquify';

/** A hand goes this far (CSS px) for another point of its way. */
const GAP = 2;

/** The shapes selected, under liquify's brush: moved as the hand goes. */
export function ShapeLiquifying({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const frame = useFrame(photo.id);
  const view = useStageView((s) => s.views[photo.id]);
  const short = Math.min(frame.width, frame.height);
  const ring = useRef<RingHandle>(null);
  useBrushKeys(LIQUIFY, short, { turn: () => {}, swap: () => {} });

  /** The brush pressed at places of the photo, one undo. */
  const press = (places: readonly XY[]) => {
    const stroke = shapeStroke(photo.id, ids, pxBrush(LIQUIFY, short));
    stroke?.go(places);
    stroke?.end();
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const surface = event.currentTarget;
    const finger = event.pointerType === 'touch';
    const size = pxBrush(LIQUIFY, short);
    const stroke = shapeStroke(photo.id, ids, size);
    if (!stroke) return;
    const points: XY[] = [];
    const to = (e: PointerEvent | ReactPointerEvent<HTMLElement>) => {
      const over = overOf(surface, frame, {
        clientX: e.clientX,
        clientY: e.clientY,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
      });
      const last = points.at(-1);
      const far =
        !last ||
        Math.hypot(over.at.x - last.x, over.at.y - last.y) >= GAP * over.px;
      if (far) {
        points.push(over.at);
        stroke.go(points);
      }
      ring.current?.put(over.at, { cross: null });
      if (!finger) return;
      const r = size / 2;
      showUnder(
        {
          at: over.at,
          client: { x: e.clientX, y: e.clientY },
          keys: { shift: false, alt: false },
          trail: [over.at],
          dragged: true,
          space: false,
        },
        `M${over.at.x - r} ${over.at.y}a${r} ${r} 0 1 0 ${size} 0a${r} ${r} 0 1 0 ${-size} 0Z`,
        frame,
      );
    };
    follow(event, {
      of: [],
      start: () => to(event),
      move: to,
      end: () => {
        if (finger) fingerGone();
        stroke.end();
      },
    });
  };

  return (
    <PhotoSurface
      photoId={photo.id}
      frame={frame}
      view={view}
      onPress={onPress}
      onHover={(over: Over | null) =>
        ring.current?.put(over?.at ?? null, { cross: null })
      }
      onEnter={(at) => press([at])}
      words={{
        label: t('Brush over the shape'),
        about: t('Enter puts the brush there, the arrow keys move it.'),
      }}
    >
      <BrushRing ref={ring} tool={LIQUIFY} frame={layerFrame(photo)} />
    </PhotoSurface>
  );
}
