'use client';

import {
  cn,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';

import { useFrame } from '../../../shared/lib/use/use-frame';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { useCirclePress } from '../lib/circle-press';
import {
  pressRing,
  pressSkin,
  ringsOf,
  useBlemishes,
} from '../model/blemishes';

/** The photo whose blemishes are healed. */
export function BlemishStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Marks photo={photo} /> : null;
}

/** A ring for each mark: whole where it is healed, dashed where it is left. */
function Marks({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const looked = useBlemishes((s) => s.looked[photoId]);
  const sensitivity = useBlemishes((s) => s.sensitivity);
  const rings = ringsOf(photo, looked, sensitivity, frame);
  const { onPress, onEnter, drawn, across, placeOf } = useCirclePress(
    photoId,
    frame,
    ({ x, y }, r) =>
      pressSkin(photoId, { x: x / frame.width, y: y / frame.height }, r),
  );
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
        data-blemishes={rings.length}
        className="pointer-events-none absolute inset-0 select-none"
      >
        {rings.map((ring, i) => {
          const size = Math.max(12, across(ring));
          return (
            <button
              key={ring.key}
              type="button"
              data-blemish={ring.own ? 'own' : 'sore'}
              aria-pressed={ring.on}
              aria-label={
                ring.own
                  ? t('Mole or freckle {number}: healed', { number: i + 1 })
                  : t('Blemish {number}: healed', { number: i + 1 })
              }
              onClick={() => pressRing(photoId, ring)}
              style={placeOf(ring.at, size)}
              className="group pointer-events-auto absolute -translate-1/2 cursor-pointer appearance-none rounded-full bg-transparent outline-none before:absolute before:-inset-1 before:rounded-full pointer-coarse:before:-inset-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-0 rounded-full border group-focus-visible:ring-3 group-focus-visible:ring-ring group-hover:border-brand',
                  ring.on
                    ? 'border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45)]'
                    : 'border-dashed border-white/80 shadow-[0_0_2px_rgb(0_0_0/0.7)]',
                )}
              />
            </button>
          );
        })}
        {drawn ? (
          <span
            data-blemish-drawn
            aria-hidden="true"
            style={placeOf(drawn, across(drawn))}
            className="absolute -translate-1/2 rounded-full border-2 border-brand shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
          />
        ) : null}
      </div>
    </PhotoSurface>
  );
}
