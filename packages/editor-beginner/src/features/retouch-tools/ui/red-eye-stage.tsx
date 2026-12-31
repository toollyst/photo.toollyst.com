'use client';

import {
  cn,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import { eyeCircle } from '@photo/engine';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { useCirclePress } from '../lib/circle-press';
import { useMarkKeys } from '../lib/keys';
import { pressEye, removeEye, useEyes, useRedEye } from '../model/red-eye';

/** The photo whose red eyes are pressed. */
export function RedEyeStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Eyes photo={photo} /> : null;
}

function Eyes({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const { step, eyes, index } = useEyes(photo);
  const waits = useRedEye((s) => s.waits[photoId]) ?? [];
  useMarkKeys(index !== null, (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
    return event.repeat || removeEye(photoId);
  });

  const { onPress, onEnter, drawn, least, across, placeOf } = useCirclePress(
    photoId,
    frame,
    ({ x, y }, r) =>
      pressEye(photoId, {
        x: x / frame.width,
        y: y / frame.height,
        ...(r ? { r } : {}),
      }),
  );
  const ring =
    'absolute top-1/2 left-1/2 -translate-1/2 rounded-full border-2 shadow-[0_0_0_1px_rgb(0_0_0/0.5)]';

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor="crosshair"
      onPress={onPress}
      onHover={() => {}}
      onEnter={onEnter}
    >
      <div
        data-eyes={eyes.length}
        className="pointer-events-none absolute inset-0 select-none"
      >
        {eyes.map((eye, i) => {
          const circle = eyeCircle(eye, frame.width, frame.height);
          const size = Math.max(14, across(circle));
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: told by where they stand on their layer
              key={i}
              type="button"
              data-eye-mark={i}
              aria-pressed={i === index}
              aria-label={t('Eye {number}. Delete takes it off.', {
                number: i + 1,
              })}
              onClick={() =>
                step &&
                useRedEye.setState({
                  picked: { photoId, stepId: step.id, index: i },
                })
              }
              style={placeOf(circle, Math.max(least, size))}
              className="group pointer-events-auto absolute -translate-1/2 cursor-pointer appearance-none bg-transparent outline-none"
            >
              <span
                aria-hidden="true"
                style={{ width: size, height: size }}
                className={cn(
                  ring,
                  'group-focus-visible:ring-3 group-focus-visible:ring-ring',
                  i === index
                    ? 'border-brand'
                    : 'border-white/80 group-hover:border-brand',
                )}
              />
            </button>
          );
        })}
        {waits.map((each) => (
          <span
            key={`${each.x} ${each.y}`}
            data-eye-waits
            aria-hidden="true"
            style={placeOf(
              { x: each.x * frame.width, y: each.y * frame.height },
              Math.max(18, across({ r: each.r ?? 0 })),
            )}
            className="absolute -translate-1/2 animate-pulse rounded-full border-2 border-white/80 shadow-[0_0_0_1px_rgb(0_0_0/0.5)] motion-reduce:animate-none"
          />
        ))}
        {drawn ? (
          <span
            data-eye-drawn
            aria-hidden="true"
            style={placeOf(drawn, across(drawn))}
            className="absolute -translate-1/2 rounded-full border-2 border-brand shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
          />
        ) : null}
      </div>
    </PhotoSurface>
  );
}
