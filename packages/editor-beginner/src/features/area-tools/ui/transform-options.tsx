'use client';

import { mapBetween, shapeSelection, usePhotoStore, useT } from '@photo/editor';

import { SettledNumber } from '../../../shared/ui/settled-number';
import { EdgeGroup } from './edge-group';
import { SelectFirst } from './select-first';
import { useTurnedBox } from './transform-stage';

/** The angle its box is at, to be typed. */
function Angle({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useTurnedBox(photoId);
  const angle = now ? Math.round(now.box.angle * 10) / 10 : null;
  return (
    <div className="flex h-9 items-center gap-2 pointer-coarse:h-11">
      <span className="flex-1 text-(length:--text-ui) whitespace-nowrap">
        {t('Angle')}
      </span>
      <SettledNumber
        label={t('Angle')}
        mark="°"
        value={angle}
        min={-360}
        max={360}
        onChange={(to) =>
          now &&
          shapeSelection(
            photoId,
            mapBetween(now.box, { ...now.box, angle: to }),
            {
              box: { ...now.box, angle: to },
            },
          )
        }
        className="w-20"
      />
    </div>
  );
}

/** How the edge of what is selected stands, in numbers: its size, its place and its angle. */
export function TransformOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-2">
      {photo.area ? null : <SelectFirst photoId={photoId} />}
      <Angle photoId={photoId} />
      <EdgeGroup photo={photo} />
    </div>
  );
}
