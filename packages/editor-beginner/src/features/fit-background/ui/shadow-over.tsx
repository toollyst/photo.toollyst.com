'use client';

import { areaJob, fitsOf, layerToFit } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  PointHandles,
  photoPorts,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useEffect, useState } from 'react';

const RADIANS = Math.PI / 180;
/** As finely as its layer keeps it: the end stays under the hand. */
const tenth = (value: number) => Math.round(value * 10) / 10;
/** ⇧ turns by these. */
const TURN = 15;
/** The shortest and longest its layer draws, % of the picture's height on it. */
const [SHORTEST, LONGEST] = [5, 300];

/** The steps of a photo without what fits a layer to its background: what is drawn on it, and where. */
const unfitted = (photo: Photo, layerId: string) => {
  const fits = new Set(
    Object.values(fitsOf(photo, layerId)).map(({ id }) => id),
  );
  return photo.steps.filter(({ id }) => !fits.has(id));
};

/** The box of all that is drawn on a layer, 0–1 of the photo: as it was, until it is known where it is now. Null before that. */
function useCaster(photo: Photo, layerId: string | null): Rect | null {
  const [seen, setSeen] = useState<{ of: string; box: Rect | null } | null>(
    null,
  );
  const drawn = layerId
    ? JSON.stringify(
        unfitted(photo, layerId).filter(({ groupId }) => groupId === layerId),
      )
    : null;
  const photoId = photo.id;
  useEffect(() => {
    const now = usePhotoStore.getState().photos[photoId];
    if (!drawn || !layerId || !now) return;
    let live = true;
    const job = areaJob(
      { ...now, steps: unfitted(now, layerId) },
      {
        parts: [{ op: 'add', shape: { kind: 'layer', id: layerId } }],
        feather: 0,
        invert: false,
      },
    );
    void (job ? photoPorts(photoId).areaBounds(job) : Promise.resolve(null))
      .catch(() => null)
      .then((box) => {
        if (live) setSeen({ of: layerId, box });
      });
    return () => {
      live = false;
    };
  }, [photoId, layerId, drawn]);
  return seen && seen.of === layerId ? seen.box : null;
}

/**
 * Where the shadow of the picture selected falls, on the photo: by the end
 * of it, as far from the picture's foot as its top is laid down.
 */
export function ShadowOver({ photo }: { photo: Photo }) {
  const t = useT();
  const layerId = layerToFit(photo);
  const step = layerId ? fitsOf(photo, layerId)['cast-shadow'] : undefined;
  const on = step?.enabled ? step : null;
  const box = useCaster(photo, on ? layerId : null);
  if (!on || !box) return null;
  const frame = layerFrame(photo);
  const foot = { x: box.x + box.width / 2, y: box.y + box.height };
  const tall = box.height * frame.height;
  const angle = Number(on.values.angle ?? 60);
  const length = Number(on.values.length ?? 60);
  const far = (tall * length) / 100;
  const tip = {
    x: foot.x + (Math.cos(angle * RADIANS) * far) / frame.width,
    y: foot.y - (Math.sin(angle * RADIANS) * far) / frame.height,
  };
  return (
    <PointHandles
      image={frame}
      points={[
        { id: 'shadow', label: t('Where the shadow ends'), ...tip, line: foot },
      ]}
      onMove={(_, to, straight) => {
        const across = (to.x - foot.x) * frame.width;
        const up = (foot.y - to.y) * frame.height;
        const reach = Math.hypot(across, up);
        if (reach < 1) return;
        const way = Math.atan2(up, across) / RADIANS;
        const { editStepProps } = usePhotoStore.getState();
        editStepProps(photo.id, on.id, [
          [
            'layer.angle',
            straight ? Math.round(way / TURN) * TURN : tenth(way),
          ],
          [
            'layer.length',
            Math.min(LONGEST, Math.max(SHORTEST, tenth((reach / tall) * 100))),
          ],
        ]);
      }}
    />
  );
}
