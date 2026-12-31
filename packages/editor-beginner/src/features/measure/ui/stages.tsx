'use client';

import {
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';
import { withUnit } from '../../../shared/lib/lengths';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  pictureUnder,
  pixelAt,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { LineStage } from '../../../shared/ui/stage/line-stage';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import {
  countAt,
  countNear,
  dropCount,
  pixelsOfScreen,
  putCount,
  saidOf,
  setLine,
  useLineOn,
} from '../model/measure';

/** A line between two places of the photo, said beside it. */
export function MeasureStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const line = useLineOn(photoId);
  if (!photo) return null;
  const said = line && saidOf(photo, line);
  return (
    <>
      <LineStage
        photoId={photoId}
        image={frame}
        lines={line ? [line] : []}
        names={[t('What is measured')]}
        onDraw={(ends) => setLine(photoId, ends)}
        onMove={(_, ends) => setLine(photoId, ends)}
        onRemove={() => setLine(photoId, null)}
      />
      {line && said ? (
        <span
          data-measured={said.length}
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md bg-popover px-2 py-1 font-mono text-2xs whitespace-nowrap text-popover-foreground tabular-nums shadow-md ring-1 ring-border"
          style={{
            left: `clamp(4rem, ${((line.a.x + line.b.x) / 2) * 100}%, 100% - 4rem)`,
            top: `clamp(0px, ${((line.a.y + line.b.y) / 2) * 100}% + 12px, 100% - 2rem)`,
          }}
        >
          {withUnit(said.length, 'px').replace('px', said.unit)} · {said.angle}°
        </span>
      ) : null}
    </>
  );
}

/** How near a mark (CSS px) a press takes it: by a mouse, by a finger. */
const REACH = { fine: 8, coarse: 20 };

/** Marks put on the photo one press at a time, numbered on; one is dragged, and with ⌥ taken away. */
export function CountStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const [near, setNear] = useState(false);
  const [away, setAway] = useState(false);
  if (!photo) return null;
  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const picture = pictureUnder(event.currentTarget);
    const at = pixelAt(picture.getBoundingClientRect(), frame, {
      x: event.clientX,
      y: event.clientY,
    });
    const finger = event.pointerType === 'touch';
    const mark = countNear(
      photo,
      at,
      (finger ? REACH.coarse : REACH.fine) * pixelsOfScreen(picture, frame),
    );
    if (mark && event.altKey) {
      dropCount(photoId, mark.group, mark.number);
      return;
    }
    let to = at;
    dragOnStage(event, {
      photoId,
      frame,
      slop: 3,
      move: (now) => {
        to = now.at;
        if (mark && now.dragged) putCount(photoId, mark.group, mark.number, to);
      },
      end: (done) => {
        if (done && !mark) countAt(photoId, to);
      },
    });
  };
  const onHover = (over: Over | null) => {
    setNear(!!over && !!countNear(photo, over.at, REACH.fine * over.px));
    setAway(!!over?.alt);
  };
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={
        near
          ? away
            ? crossCursor(MINUS)
            : 'move'
          : crossCursor(away ? '' : PLUS)
      }
      onPress={onPress}
      onHover={onHover}
      onEnter={(at) => countAt(photoId, at)}
      tellsKeys
      words={{
        label: t('Count on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter again counts what is there.',
        ),
      }}
    />
  );
}
const PLUS = 'M18 22h7M21.5 18.5v7';
const MINUS = 'M18 22h7';
